import { buildHostd } from './build-hostd.mjs';
import { buildScreenCapture } from './build-screen-capture.mjs';
import { buildWindowsLauncher } from './build-windows-launcher.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { RUNTIME_ARTIFACTS } from '../src/runtime/runtime-manifest.mjs';
import { installBob } from './download-bob.mjs';

const ELECTRON_BUILDER_ARCHES = Object.freeze([
  'ia32',
  'x64',
  'armv7l',
  'arm64',
  'universal',
]);

export function targetArch(context) {
  const arch = typeof context.arch === 'number'
    ? ELECTRON_BUILDER_ARCHES[context.arch]
    : String(context.arch || '');
  if (!arch) throw new Error(`Unknown electron-builder architecture: ${context.arch}`);
  return arch;
}

function resourcesDirectory(context) {
  return context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources');
}

async function requireFile(filePath, label) {
  const stat = await fsp.stat(filePath).catch(() => null);
  if (!stat?.isFile() || stat.size === 0) {
    throw new Error(`Packaged ${label} is missing or empty: ${filePath}`);
  }
}

const NODE_PTY_RUNTIME_FILES = Object.freeze({
  darwin: ['pty.node', 'spawn-helper'],
  win32: [
    'pty.node',
    'conpty.node',
    'conpty_console_list.node',
    'winpty-agent.exe',
    'winpty.dll',
    'conpty/conpty.dll',
    'conpty/OpenConsole.exe',
  ],
});

/**
 * Keep only the node-pty files loaded by the packaged target.  The npm package
 * contains native builds for every supported platform, PDBs, and build-only
 * sources.  None of those are needed once electron-builder has selected a
 * target platform and architecture.
 */
export async function pruneNodePtyPackage(resourcesDir, platform, arch) {
  const root = path.join(resourcesDir, 'app.asar.unpacked', 'node_modules', 'node-pty');
  const prebuildsDir = path.join(root, 'prebuilds');
  const target = `${platform}-${arch}`;
  const targetDir = path.join(prebuildsDir, target);
  const requiredFiles = NODE_PTY_RUNTIME_FILES[platform];
  if (!requiredFiles) throw new Error(`Unsupported node-pty platform: ${platform}`);

  await requireFile(path.join(root, 'package.json'), 'node-pty package');
  await requireFile(path.join(targetDir, requiredFiles[0]), `node-pty ${target} native module`);
  for (const entry of await fsp.readdir(prebuildsDir, { withFileTypes: true })) {
    if (entry.name !== target) {
      await fsp.rm(path.join(prebuildsDir, entry.name), { recursive: true, force: true });
    }
  }

  for (const entry of ['build', 'deps', 'node-addon-api', 'scripts', 'src', 'third_party', 'typings']) {
    await fsp.rm(path.join(root, entry), { recursive: true, force: true });
  }

  const pruneLibraryFiles = async (directory) => {
    for (const entry of await fsp.readdir(directory, { withFileTypes: true })) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await pruneLibraryFiles(entryPath);
      } else if (entry.name.endsWith('.map') || entry.name.endsWith('.test.js') || entry.name.endsWith('.ts')) {
        await fsp.rm(entryPath, { force: true });
      }
    }
  };
  await pruneLibraryFiles(path.join(root, 'lib'));

  for (const entry of await fsp.readdir(targetDir, { withFileTypes: true })) {
    if (entry.name.endsWith('.pdb')) {
      await fsp.rm(path.join(targetDir, entry.name), { force: true });
    }
  }
  for (const required of requiredFiles) {
    await requireFile(path.join(targetDir, required), `node-pty ${target}/${required}`);
  }
}

export default async function afterPack(context) {
  const platform = context.electronPlatformName;
  const arch = targetArch(context);
  const target = `${platform}-${arch}`;
  const artifacts = RUNTIME_ARTIFACTS[target];
  if (!artifacts) throw new Error(`Unsupported package target: ${target}`);

  const resourcesDir = resourcesDirectory(context);
  await pruneNodePtyPackage(resourcesDir, platform, arch);
  await installBob(resourcesDir, target);
  buildHostd({ directory: path.join(resourcesDir, 'hostd'), platform, arch, version: context.packager.appInfo.version });
  await requireFile(path.join(resourcesDir, 'cli', 'cli.js'), 'Moss terminal CLI');
  if (platform === 'darwin') {
    buildScreenCapture(path.join(resourcesDir, 'native'), arch);
    const voiceRoot = path.join(resourcesDir, 'native-voice', 'macos');
    const voiceSource = path.join(voiceRoot, 'moss-speech.swift');
    const voiceHelper = path.join(voiceRoot, 'moss-speech');
    await fsp.mkdir(voiceRoot, { recursive: true });
    execFileSync('xcrun', [
      'swiftc', '-O', '-target', `${arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macosx12.0`,
      '-framework', 'AVFoundation', '-framework', 'Speech', voiceSource, '-o', voiceHelper,
    ]);
    await fsp.chmod(voiceHelper, 0o755);
    const helpersDir = path.resolve(resourcesDir, '../Helpers');
    await fsp.mkdir(helpersDir, { recursive: true });
    execFileSync('xcrun', ['clang', '-arch', arch === 'arm64' ? 'arm64' : 'x86_64',
      '-mmacosx-version-min=12.0', '-fobjc-arc', '-framework', 'AppKit',
      fileURLToPath(new URL('../build/mac/update-helper.m', import.meta.url)), '-o', path.join(helpersDir, 'MossUpdate')]);
    const ptyRoot = path.join(resourcesDir, 'app.asar.unpacked', 'node_modules', 'node-pty');
    const helpers = [
      path.join(ptyRoot, 'prebuilds', target, 'spawn-helper'),
      path.join(ptyRoot, 'build', 'Release', 'spawn-helper'),
    ].filter((helper) => fs.existsSync(helper));
    if (!helpers.length) throw new Error('Packaged terminal spawn-helper is missing.');
    for (const helper of helpers) {
      await requireFile(helper, 'terminal spawn-helper');
      await fsp.chmod(helper, 0o755);
    }
  }
  if (platform === 'win32') {
    await buildWindowsLauncher(context.appOutDir);
    await fsp.writeFile(path.join(resourcesDir, 'moss-layout-version'), context.packager.appInfo.version);
  }
  const runtimesDir = path.join(resourcesDir, 'runtimes');
  const allowedRuntimeFiles = new Set([
    'README.md',
    ...Object.values(artifacts).map((artifact) => artifact.filename),
  ]);
  for (const entry of await fsp.readdir(runtimesDir)) {
    if (!allowedRuntimeFiles.has(entry)) {
      await fsp.rm(path.join(runtimesDir, entry), { recursive: true, force: true });
    }
  }
  for (const artifact of Object.values(artifacts)) {
    await requireFile(path.join(runtimesDir, artifact.filename), artifact.filename);
  }

  const ripgrepDir = path.join(resourcesDir, 'ripgrep');
  const requiredRipgrepDir = `${arch}-${platform}`;
  for (const entry of await fsp.readdir(ripgrepDir)) {
    const entryPath = path.join(ripgrepDir, entry);
    if ((await fsp.stat(entryPath)).isDirectory() && entry !== requiredRipgrepDir) {
      await fsp.rm(entryPath, { recursive: true, force: true });
    }
  }
  const ripgrepPath = path.join(
    ripgrepDir,
    requiredRipgrepDir,
    platform === 'win32' ? 'rg.exe' : 'rg',
  );
  await requireFile(ripgrepPath, 'ripgrep');
  if (platform !== 'win32') await fsp.chmod(ripgrepPath, 0o755);

  const sharpPackage = path.join(resourcesDir, 'node_modules', '@img', `sharp-${target}`, 'package.json');
  const sharpPlatformDir = path.join(resourcesDir, 'node_modules', '@img');
  const allowedSharpPackages = new Set([
    'colour',
    `sharp-${target}`,
    `sharp-libvips-${target}`,
  ]);
  for (const entry of await fsp.readdir(sharpPlatformDir)) {
    if (!allowedSharpPackages.has(entry)) {
      await fsp.rm(path.join(sharpPlatformDir, entry), { recursive: true, force: true });
    }
  }
  await requireFile(sharpPackage, `sharp-${target}`);
  await requireFile(path.join(resourcesDir, 'node_modules', 'sharp', 'package.json'), 'sharp');
}
