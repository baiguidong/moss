#!/usr/bin/env node
import { verifyWindowsUpdate } from './verify-windows-update.mjs';
import { readBuiltinManifest, verifyBuiltinArchive } from '../src/apps/builtin-apps.mjs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractFile, listPackage } from '@electron/asar';
import { load as parseYaml } from 'js-yaml';
import {
  MANAGED_RUNTIME_VERSIONS,
  RUNTIME_ARTIFACTS,
} from '../src/runtime/runtime-manifest.mjs';
import { sha256File } from './download-runtimes.mjs';

const __filename = fileURLToPath(import.meta.url);
const uiRoot = path.resolve(path.dirname(__filename), '..');

function argument(name, fallback = '') {
  const prefix = `--${name}=`;
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length) || fallback;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });
  if (result.error || result.status !== 0) {
    const detail = [result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`${command} ${args.join(' ')} failed${detail ? `:\n${detail}` : ''}`);
  }
  return `${result.stdout || ''}${result.stderr || ''}`.trim();
}

function requireFile(filePath, label) {
  const stat = fs.statSync(filePath, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size === 0) {
    throw new Error(`${label} is missing or empty: ${filePath}`);
  }
  return filePath;
}

function requireDirectory(dirPath, label) {
  if (!fs.statSync(dirPath, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`${label} directory is missing: ${dirPath}`);
  }
  return dirPath;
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

function verifyNodePtyPackage(resourcesDir, platform, arch) {
  const root = path.join(resourcesDir, 'app.asar.unpacked', 'node_modules', 'node-pty');
  const target = `${platform}-${arch}`;
  const targetDir = path.join(root, 'prebuilds', target);
  for (const file of NODE_PTY_RUNTIME_FILES[platform] || []) {
    requireFile(path.join(targetDir, file), `node-pty ${target}/${file}`);
  }
  const prebuilds = fs.readdirSync(path.join(root, 'prebuilds'));
  if (prebuilds.some((entry) => entry !== target)) {
    throw new Error(`Packaged node-pty contains foreign prebuilds: ${prebuilds.join(', ')}`);
  }
  for (const entry of ['build', 'deps', 'node-addon-api', 'scripts', 'src', 'third_party', 'typings']) {
    if (fs.existsSync(path.join(root, entry))) throw new Error(`Packaged node-pty contains build-only ${entry}`);
  }
  const libEntries = fs.readdirSync(path.join(root, 'lib'), { recursive: true });
  if (libEntries.some((entry) => entry.endsWith('.map') || entry.endsWith('.test.js') || entry.endsWith('.ts'))) {
    throw new Error('Packaged node-pty contains source maps or tests.');
  }
  if (fs.readdirSync(targetDir).some((entry) => entry.endsWith('.pdb'))) {
    throw new Error('Packaged node-pty contains PDB debug symbols.');
  }
}

export function normalizeAsarEntry(entry) {
  const normalized = String(entry).replaceAll('\\', '/');
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

export function indexAsarEntries(entries) {
  return new Map(entries.map((entry) => [
    normalizeAsarEntry(entry),
    String(entry).replace(/^[/\\]+/, ''),
  ]));
}

export function assertNoBundledVoiceEngine(entries) {
  for (const entry of entries) {
    const name = normalizeAsarEntry(entry).split('/').pop();
    if (/^(?:sherpa-onnx|lib(?:sherpa-onnx|onnxruntime)|onnxruntime)[._-]|\.onnx$|^sherpa-onnx$/i.test(name)) {
      throw new Error(`Offline voice files must be downloaded on demand: ${entry}`);
    }
  }
}

function digestFile(filePath, algorithm, encoding) {
  return new Promise((resolve, reject) => {
    const hash = createHash(algorithm);
    const input = fs.createReadStream(filePath);
    input.on('error', reject);
    input.on('data', (chunk) => hash.update(chunk));
    input.on('end', () => resolve(hash.digest(encoding)));
  });
}

async function verifySharpChild(resourcesDir) {
  const requireFromApp = createRequire(path.join(
    resourcesDir,
    'app.asar',
    'dist',
    'runtime',
    'electron-direct.mjs',
  ));
  const sharp = requireFromApp('sharp');
  const output = await sharp({
    create: { width: 2, height: 2, channels: 4, background: '#2f855a' },
  }).png().toBuffer();
  if (!Buffer.isBuffer(output) || output.length < 20) throw new Error('Sharp returned an invalid PNG.');
  process.stdout.write(`sharp ${sharp.versions.sharp} ok\n`);
}

if (process.argv.includes('--sharp-child')) {
  const resourcesDir = argument('resources');
  await verifySharpChild(resourcesDir);
  process.exit(0);
}

function packagePaths(platform, arch) {
  const installersDir = path.join(uiRoot, 'dist', 'installers');
  if (platform === 'darwin') {
    const appDir = argument('app', path.join(installersDir, `mac-${arch}`, 'Moss.app'));
    return {
      appDir,
      resourcesDir: path.join(appDir, 'Contents', 'Resources'),
      executable: path.join(appDir, 'Contents', 'MacOS', 'Moss'),
      installersDir,
    };
  }
  if (platform === 'win32') {
    const appDir = argument('app', path.join(installersDir, 'win-unpacked'));
    return {
      appDir,
      resourcesDir: path.join(appDir, 'resources'),
      executable: path.join(appDir, 'Moss.exe'),
      installersDir,
    };
  }
  throw new Error(`Unsupported package platform: ${platform}`);
}

async function extractAndVerifyRuntimes(resourcesDir, platform, arch) {
  const target = `${platform}-${arch}`;
  const artifacts = RUNTIME_ARTIFACTS[target];
  const runtimesDir = path.join(resourcesDir, 'runtimes');
  const temporary = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-package-runtimes-'));
  try {
    for (const artifact of Object.values(artifacts)) {
      const archivePath = requireFile(path.join(runtimesDir, artifact.filename), artifact.filename);
      const actualHash = await sha256File(archivePath);
      if (actualHash !== artifact.sha256) {
        throw new Error(`Packaged checksum mismatch for ${artifact.filename}: ${actualHash}`);
      }
    }

    const nodeDir = path.join(temporary, 'node');
    await fsp.mkdir(nodeDir);
    if (platform === 'win32') {
      // `Expand-Archive` can silently omit large executable entries on the
      // hosted Windows runner.  The runner's bsdtar handles the Node zip
      // archive consistently with the Unix verification path.
      run('tar', ['-xf', path.join(runtimesDir, artifacts.node.filename), '-C', nodeDir]);
    } else {
      run('tar', ['-xzf', path.join(runtimesDir, artifacts.node.filename), '-C', nodeDir]);
    }
    const nodeExecutable = platform === 'win32'
      ? path.join(nodeDir, `node-v${MANAGED_RUNTIME_VERSIONS.node}-win-x64`, 'node.exe')
      : path.join(nodeDir, `node-v${MANAGED_RUNTIME_VERSIONS.node}-darwin-${arch}`, 'bin', 'node');
    const nodeVersion = run(requireFile(nodeExecutable, 'managed Node.js'), ['--version']);
    if (nodeVersion !== `v${MANAGED_RUNTIME_VERSIONS.node}`) {
      throw new Error(`Managed Node.js version mismatch: ${nodeVersion}`);
    }

    const pythonDir = path.join(temporary, 'python');
    await fsp.mkdir(pythonDir);
    run('tar', ['-xzf', path.join(runtimesDir, artifacts.python.filename), '-C', pythonDir]);
    const pythonExecutable = platform === 'win32'
      ? path.join(pythonDir, 'python', 'python.exe')
      : path.join(pythonDir, 'python', 'bin', 'python3');
    const pythonVersion = run(requireFile(pythonExecutable, 'managed Python'), ['--version']);
    if (pythonVersion !== `Python ${MANAGED_RUNTIME_VERSIONS.python}`) {
      throw new Error(`Managed Python version mismatch: ${pythonVersion}`);
    }
    run(nodeExecutable, [
      '--no-warnings',
      '-e',
      "const{DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(':memory:');d.exec('CREATE VIRTUAL TABLE smoke USING fts5(content)');d.close()",
    ]);
    if (platform === 'win32') {
      const gitDir = path.join(temporary, 'MinGit');
      await fsp.mkdir(gitDir);
      run('tar', ['-xf', path.join(runtimesDir, artifacts.git.filename), '-C', gitDir]);
      const gitVersion = run(requireFile(path.join(gitDir, 'cmd', 'git.exe'), 'managed Git'), ['--version']);
      if (!gitVersion.includes('2.47.1.windows.1')) {
        throw new Error(`Managed Git version mismatch: ${gitVersion}`);
      }
    }

    return { nodeVersion, pythonVersion };
  } finally {
    await fsp.rm(temporary, { recursive: true, force: true });
  }
}

async function verifyInstalledHostd(executable, version) {
  const profile = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-hostd-package-'));
  try {
    run(executable, [path.join(uiRoot, 'scripts', 'verify-installed-hostd.mjs'), profile, version], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      timeout: 5 * 60_000,
    });
    if (await fsp.readFile(path.join(profile, 'verified'), 'utf8') !== version) {
      throw new Error('Installed hostd verification was incomplete.');
    }
    console.log(`Verified hostd ${version} and a live process sample from ${executable}`);
  } finally {
    await fsp.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

async function verifyWindowsInstallation(paths, installerName, builtins, version) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-setup-'));
  const home = path.join(root, 'profile');
  const runtimeHome = path.join(home, 'runtimes');
  const installDir = path.join(root, 'Moss Install');
  const logPath = path.join(home, 'logs', 'moss.log');
  try {
    run(path.join(paths.installersDir, installerName), ['/S', '/currentuser', `/D=${installDir}`], {
      // NSIS reads the last /D= argument verbatim, including any spaces.
      windowsVerbatimArguments: true,
      timeout: 8 * 60_000,
      env: { ...process.env, MOSS_HOME: home, MOSS_RUNTIME_HOME: runtimeHome, MOSS_DISABLE_AUTO_UPDATE: 'true' },
    });
    requireFile(path.join(installDir, 'Moss.exe'), 'Installed Moss');
    const log = await fsp.readFile(logPath, 'utf8');
    if (!log.includes('Desktop installation ready')) throw new Error('Setup did not complete desktop preparation.');
    const registry = JSON.parse(await fsp.readFile(path.join(runtimeHome, 'registry.json'), 'utf8'));
    for (const [name, version] of Object.entries(MANAGED_RUNTIME_VERSIONS)) {
      const entry = registry.runtimes?.[name]?.[version];
      if (!entry?.verified) throw new Error(`Setup did not verify ${name} ${version}.`);
      run(requireFile(entry.executablePath, `Installed ${name}`), ['--version']);
    }
    for (const { id, version } of builtins.apps) {
      const current = JSON.parse(await fsp.readFile(path.join(home, 'apps', id, 'current.json'), 'utf8'));
      if (current.version !== version) throw new Error(`Setup did not install ${id} ${version}.`);
    }
    await verifyInstalledHostd(path.join(installDir, 'versions', version, 'Moss.exe'), version);
    await verifyWindowsUpdate(installDir, path.join(paths.installersDir, installerName), home);
    console.log('Windows Setup verified runtimes and bundled Apps before exiting.');
  } catch (error) {
    const log = await fsp.readFile(logPath, 'utf8').catch(() => '');
    throw new Error([error.message, log].filter(Boolean).join('\n'), { cause: error });
  } finally {
    await fsp.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

function commandResult(command, args) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  return result;
}

export function assertUnsignedPe(filePath) {
  const file = fs.openSync(filePath, 'r');
  try {
    const dosHeader = Buffer.alloc(64);
    if (fs.readSync(file, dosHeader, 0, dosHeader.length, 0) !== dosHeader.length
      || dosHeader.readUInt16LE(0) !== 0x5a4d) {
      throw new Error(`Invalid PE DOS header: ${filePath}`);
    }
    const peOffset = dosHeader.readUInt32LE(0x3c);
    const coffHeader = Buffer.alloc(24);
    if (fs.readSync(file, coffHeader, 0, coffHeader.length, peOffset) !== coffHeader.length
      || coffHeader.readUInt32LE(0) !== 0x00004550) {
      throw new Error(`Invalid PE header: ${filePath}`);
    }
    const optionalHeaderSize = coffHeader.readUInt16LE(20);
    const optionalHeader = Buffer.alloc(optionalHeaderSize);
    if (fs.readSync(file, optionalHeader, 0, optionalHeader.length, peOffset + 24) !== optionalHeader.length) {
      throw new Error(`Truncated PE optional header: ${filePath}`);
    }
    const magic = optionalHeader.readUInt16LE(0);
    const dataDirectoryOffset = magic === 0x20b ? 112 : magic === 0x10b ? 96 : -1;
    const directoryCountOffset = magic === 0x20b ? 108 : magic === 0x10b ? 92 : -1;
    if (dataDirectoryOffset < 0 || optionalHeader.length < dataDirectoryOffset + 40) {
      throw new Error(`Unsupported PE optional header: ${filePath}`);
    }
    if (optionalHeader.readUInt32LE(directoryCountOffset) <= 4) {
      throw new Error(`PE optional header has no certificate table entry: ${filePath}`);
    }
    const certificateTableOffset = optionalHeader.readUInt32LE(dataDirectoryOffset + 32);
    const certificateTableSize = optionalHeader.readUInt32LE(dataDirectoryOffset + 36);
    if (certificateTableOffset !== 0 || certificateTableSize !== 0) {
      throw new Error(`Windows executable is unexpectedly Authenticode signed: ${filePath}`);
    }
  } finally {
    fs.closeSync(file);
  }
}

function verifyMacApp(appDir) {
  run('codesign', ['--verify', '--deep', '--strict', appDir]);
  const output = run('codesign', ['-dv', '--verbose=4', appDir]);
  const identity = process.env.MOSS_MAC_SIGNING_IDENTITY?.trim();
  if (identity && identity !== '-') {
    if (!output.includes(`Authority=${identity}`)) throw new Error('macOS package signing identity mismatch.');
    if (process.env.MOSS_MAC_NOTARIZE === 'true') run('xcrun', ['stapler', 'validate', appDir]);
  } else if (!/^Signature=adhoc$/m.test(output)) {
    throw new Error('Expected an ad-hoc signature on the packaged macOS app.');
  }
}

function verifyPackageSignatures(platform, paths, installerFiles) {
  if (platform === 'darwin') {
    verifyMacApp(paths.appDir);
    if (process.env.MOSS_MAC_SIGNING_IDENTITY?.trim()) return;
    for (const name of installerFiles.filter((entry) => entry.endsWith('.dmg'))) {
      const result = commandResult('codesign', ['-dv', path.join(paths.installersDir, name)]);
      const output = `${result.stdout || ''}${result.stderr || ''}`;
      if (!output.includes('code object is not signed at all')) {
        throw new Error(`DMG is unexpectedly code signed or could not be inspected: ${name}\n${output.trim()}`);
      }
    }
    return;
  }

  const executables = [
    paths.executable,
    ...installerFiles
      .filter((name) => name.toLowerCase().endsWith('.exe'))
      .map((name) => path.join(paths.installersDir, name)),
  ];
  for (const executable of executables) assertUnsignedPe(executable);
}

async function verifyUpdateMetadata(platform, paths, installerFiles, appVersion) {
  const manifestName = platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml';
  const manifestPath = requireFile(path.join(paths.installersDir, manifestName), manifestName);
  const manifest = parseYaml(await fsp.readFile(manifestPath, 'utf8'));
  if (!manifest || typeof manifest !== 'object' || manifest.version !== appVersion) {
    throw new Error(`${manifestName} has an invalid version.`);
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error(`${manifestName} does not list any update artifacts.`);
  }

  const listedNames = new Set();
  for (const entry of manifest.files) {
    if (!entry || typeof entry.url !== 'string' || typeof entry.sha512 !== 'string'
      || !Number.isSafeInteger(entry.size) || entry.size <= 0) {
      throw new Error(`${manifestName} contains an invalid file entry.`);
    }
    const artifactName = decodeURIComponent(path.basename(entry.url));
    const artifactPath = requireFile(path.join(paths.installersDir, artifactName), `${manifestName} artifact`);
    listedNames.add(artifactName);
    if (fs.statSync(artifactPath).size !== entry.size) {
      throw new Error(`${manifestName} size mismatch for ${artifactName}.`);
    }
    const actualSha512 = await digestFile(artifactPath, 'sha512', 'base64');
    if (actualSha512 !== entry.sha512) {
      throw new Error(`${manifestName} SHA-512 mismatch for ${artifactName}.`);
    }
    requireFile(`${artifactPath}.blockmap`, `${artifactName} blockmap`);
  }

  if (typeof manifest.path !== 'string' || !listedNames.has(decodeURIComponent(path.basename(manifest.path)))) {
    throw new Error(`${manifestName} primary update path is not present in its file list.`);
  }
  if (platform === 'darwin') {
    if (![...listedNames].some((name) => name.endsWith('.dmg'))
      || ![...listedNames].some((name) => name.endsWith('.zip'))) {
      throw new Error('latest-mac.yml must reference both DMG and ZIP artifacts.');
    }
  } else {
    const setupFiles = installerFiles.filter((name) => /^Moss-Setup-.+-x64\.exe$/i.test(name));
    const portableFiles = installerFiles.filter((name) => /^Moss-Portable-.+-x64\.exe$/i.test(name));
    if (setupFiles.length !== 1 || portableFiles.length !== 1 || !listedNames.has(setupFiles[0])) {
      throw new Error('Windows output must contain one NSIS installer, one portable executable, and update metadata for the installer.');
    }
    const checksums = await fsp.readFile(requireFile(path.join(paths.installersDir, 'SHA512SUMS'), 'Windows checksums'), 'utf8');
    for (const name of [...setupFiles, ...portableFiles]) {
      const digest = await digestFile(path.join(paths.installersDir, name), 'sha512', 'hex');
      if (checksums.split(/\r?\n/).filter(line => line === `${digest}  ${name}`).length !== 1) {
        throw new Error(`SHA512SUMS mismatch for ${name}.`);
      }
    }
  }
}

async function main() {
  const platform = argument('platform', process.platform);
  const arch = argument('arch', process.arch);
  const target = `${platform}-${arch}`;
  if (!RUNTIME_ARTIFACTS[target]) throw new Error(`Unsupported package target: ${target}`);
  const paths = packagePaths(platform, arch);
  requireDirectory(paths.appDir, 'packaged app');
  requireFile(paths.executable, 'packaged executable');
  const asarPath = requireFile(path.join(paths.resourcesDir, 'app.asar'), 'app.asar');
  const asarEntryIndex = indexAsarEntries(listPackage(asarPath));
  const asarEntries = new Set(asarEntryIndex.keys());
  assertNoBundledVoiceEngine(asarEntries);
  assertNoBundledVoiceEngine(fs.readdirSync(paths.resourcesDir, { recursive: true }));
  const extractAsarFile = (entry) => {
    const normalized = normalizeAsarEntry(entry);
    const archiveEntry = asarEntryIndex.get(normalized);
    if (!archiveEntry) throw new Error(`app.asar is missing ${normalized}`);
    return extractFile(asarPath, archiveEntry);
  };
  for (const entry of [
    '/dist/runtime/electron-direct.mjs',
    '/src/main.mjs',
    '/src/voice/x-asr-worker.cjs',
    '/src/voice/x-asr-controller.mjs',
    '/src/preload.mjs',
    '/src/screen-capture-preload.mjs',
    '/src/screen-capture-editor-preload.cjs',
    '/src/screen-capture-controller.mjs',
    '/src/screen-capture-output.mjs',
    '/src/shared/screen-capture-geometry.mjs',
    '/src/terminal-preload.mjs',
    '/src/terminal-service.mjs',
    '/src/terminal-runtime.mjs',
    '/src/terminal-cli-observer.mjs',
    '/src/desktop-terminal-launch.mjs',
    '/src/system-terminal.mjs',
    '/src/system-terminal-helper.mjs',
    '/src/system-terminal-command.mjs',
    '/dist/renderer/index.html',
    '/dist/renderer/screen-capture.html',
    '/dist/mcp-app/index.html',
    '/dist/mcp-app/main.js',
    '/dist/mcp-app/main.css',
    '/dist/renderer/build/icon.png',
  ]) {
    if (!asarEntries.has(entry)) throw new Error(`app.asar is missing ${entry}`);
  }

  const appPackage = JSON.parse(extractAsarFile('/package.json').toString('utf8'));
  if (appPackage.dependencies?.['@open-file-viewer/core'] !== '0.1.45') {
    throw new Error('Packaged app does not pin @open-file-viewer/core 0.1.45.');
  }
  const rendererScripts = [...asarEntries].filter(
    (entry) => entry.startsWith('/dist/renderer/assets/') && entry.endsWith('.js'),
  );
  let hasOfvArchive = false;
  let hasOfvModel = false;
  for (const entry of rendererScripts) {
    const source = extractAsarFile(entry).toString('utf8');
    hasOfvArchive ||= source.includes('ofv-archive');
    hasOfvModel ||= source.includes('ofv-model-stage');
    if (hasOfvArchive && hasOfvModel) break;
  }
  if (!hasOfvArchive || !hasOfvModel) {
    throw new Error('Packaged renderer is missing Open File Viewer plugin code.');
  }
  const rootPackage = JSON.parse(await fsp.readFile(path.resolve(uiRoot, '..', 'package.json'), 'utf8'));
  const expectedVersion = process.env.MOSS_PACKAGE_VERSION || rootPackage.version;
  if (appPackage.version !== expectedVersion) {
    throw new Error(`Desktop/expected version mismatch: ${appPackage.version} != ${expectedVersion}`);
  }
  const updateSource = extractAsarFile('/src/update-ipc.mjs').toString('utf8');
  if (!updateSource.includes("const DEFAULT_REPO = 'baiguidong/moss';")) {
    throw new Error('Packaged manual updater does not target baiguidong/moss.');
  }
  const updateConfig = await fsp.readFile(
    requireFile(path.join(paths.resourcesDir, 'app-update.yml'), 'app update configuration'),
    'utf8',
  );
  if (!/^owner: baiguidong$/m.test(updateConfig) || !/^repo: moss$/m.test(updateConfig)) {
    throw new Error('Packaged auto updater does not target baiguidong/moss.');
  }
  if (/^publisherName:/m.test(updateConfig)) {
    throw new Error('Unsigned Windows updates must not declare a publisherName.');
  }

  requireFile(path.join(paths.resourcesDir, 'app-market', 'catalog.json'), 'App marketplace configuration');
  requireFile(path.join(paths.resourcesDir, 'app-market', 'trusted-publishers.json'), 'App publisher trust configuration');
  for (const bundledPath of [
    path.join(paths.resourcesDir, 'apps'),
    path.join(paths.resourcesDir, 'connectors'),
    path.join(paths.resourcesDir, 'app-market', 'bundled-apps.lock.json'),
  ]) {
    if (fs.existsSync(bundledPath)) {
      throw new Error(`Packaged Moss includes retired App resource layout: ${bundledPath}`);
    }
  }
  const builtinDir = path.join(paths.resourcesDir, 'builtin-apps');
  requireFile(path.join(builtinDir, 'manifest.json'), 'Builtin App manifest');
  const builtins = await readBuiltinManifest(builtinDir, `${platform}-${arch}`);
  for (const entry of builtins.apps) await verifyBuiltinArchive(builtinDir, entry);
  requireFile(path.join(paths.resourcesDir, 'packages', 'host-contracts', 'src', 'generated-validators.mjs'), 'Host contracts');
  requireFile(path.join(paths.resourcesDir, 'packages', 'app-sdk', 'src', 'index.mjs'), 'App SDK');
  requireFile(path.join(paths.resourcesDir, 'packages', 'app-sdk', 'src', 'host', 'public-contracts.json'), 'public developer contracts');
  for (const file of ['skill-creator/SKILL.md', 'skill-creator/scripts/skill.py', 'skill-installer/SKILL.md', 'skill-installer/scripts/install.py', 'imagegen/SKILL.md', 'imagegen/references/prompting.md', 'bob/SKILL.md', 'bob/scenes.md']) {
    requireFile(path.join(paths.resourcesDir, 'skills', file), 'Builtin skill resource');
  }
  for (const retired of ['assistants/app-builder', 'skills/convert-skill-to-app']) {
    if (fs.existsSync(path.join(paths.resourcesDir, retired))) throw new Error(`Retired authoring resource is still packaged: ${retired}`);
  }
  requireFile(path.join(paths.resourcesDir, 'packages', 'app-runtime', 'src', 'index.mjs'), 'App runtime');
  for (const file of ['bootstrap.mjs', 'lease.mjs', 'process-info.mjs']) {
    requireFile(path.join(paths.resourcesDir, 'packages', 'app-runtime', 'src', 'process', file), 'App process recovery');
  }
  requireFile(path.join(paths.resourcesDir, 'shared', 'security', 'credential-crypto.mjs'), 'credential crypto');
  requireFile(path.join(paths.resourcesDir, 'shared', 'message-context.mjs'), 'message context');
  requireFile(path.join(paths.resourcesDir, 'shared', 'hostd-transport.mjs'), 'Moss host transport');
  run(paths.executable, ['--input-type=module', '-e',
    "import { pathToFileURL } from 'node:url'; await Promise.all(process.argv.slice(1).map(file => import(pathToFileURL(file).href)));",
    ...['session-history-display.mjs', 'session-search-messages.mjs'].map(name =>
      path.join(paths.resourcesDir, 'app.asar', 'src', 'shared', name)),
  ], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  const cronStorePath = requireFile(path.join(paths.resourcesDir, 'shared', 'cron-task-store.mjs'), 'cron task store');
  const cronStore = await import(pathToFileURL(cronStorePath).href);
  const cronTestRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-package-cron-'));
  try {
    const cronTestFile = path.join(cronTestRoot, 'cron_tasks.json');
    await cronStore.updateCronTaskStore(cronTestFile, tasks => tasks.push({ id: 'package-check' }));
    if ((await cronStore.readCronTaskStore(cronTestFile))[0]?.id !== 'package-check') {
      throw new Error('Packaged cron task store failed its write/read check.');
    }
  } finally {
    await fsp.rm(cronTestRoot, { recursive: true, force: true });
  }
  requireFile(path.join(paths.resourcesDir, 'licenses', 'open-file-viewer.LICENSE'), 'Open File Viewer license');
  requireFile(path.join(paths.resourcesDir, 'cli', 'cli.js'), 'Moss terminal CLI');
  requireFile(path.join(paths.resourcesDir, 'hostd', platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd'), 'Moss host service');
  requireFile(
    path.join(paths.resourcesDir, 'native-voice', platform === 'win32' ? 'windows/voice-input.ps1' : 'macos/moss-speech'),
    ...(platform === 'darwin' ? [path.join(paths.resourcesDir, 'native', 'screen-capture.node')] : []),
    'Native voice helper',
  );

  const ripgrepPath = requireFile(
    path.join(paths.resourcesDir, 'ripgrep', `${arch}-${platform}`, platform === 'win32' ? 'rg.exe' : 'rg'),
    'ripgrep',
  );
  const ripgrepVersion = run(ripgrepPath, ['--version']).split(/\r?\n/, 1)[0];

  verifyNodePtyPackage(paths.resourcesDir, platform, arch);
  requireFile(path.join(paths.resourcesDir, 'node_modules', 'sharp', 'package.json'), 'sharp package');
  const sharpPlatformDir = requireDirectory(path.join(paths.resourcesDir, 'node_modules', '@img'), 'sharp platform packages');
  requireFile(path.join(sharpPlatformDir, `sharp-${target}`, 'package.json'), 'sharp native package');
  const unexpectedSharpPackages = fs.readdirSync(sharpPlatformDir)
    .filter((name) => name.startsWith('sharp-'))
    .filter((name) => name !== `sharp-${target}` && name !== `sharp-libvips-${target}`);
  if (unexpectedSharpPackages.length > 0) {
    throw new Error(`Packaged foreign Sharp binaries: ${unexpectedSharpPackages.join(', ')}`);
  }
  const sharpOutput = run(paths.executable, [__filename, '--sharp-child', `--resources=${paths.resourcesDir}`], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  const bobDir = path.join(paths.resourcesDir, 'bob');
  const bob = requireFile(path.join(bobDir, platform === 'win32' ? 'bob.exe' : 'bob'), 'Bob');
  if ((await fsp.readdir(bobDir)).length !== 1) throw new Error('Only the Bob executable belongs in the Bob directory');
  const bobVersion = run(bob, ['--version']).split(/\r?\n/)[0];
  if (!/^bob \d+\.\d+(?:\.\d+)?$/.test(bobVersion)) throw new Error(`Unexpected Bob version: ${bobVersion}`);
  const runtimeVersions = await extractAndVerifyRuntimes(paths.resourcesDir, platform, arch);

  const installerFiles = fs.readdirSync(paths.installersDir)
    .filter((name) => fs.statSync(path.join(paths.installersDir, name)).isFile())
    .filter((name) => !name.startsWith('builder-'));
  if (platform === 'darwin' && (!installerFiles.some((name) => name.endsWith('.dmg')) || !installerFiles.some((name) => name.endsWith('.zip')))) {
    throw new Error('Expected both DMG and ZIP macOS artifacts.');
  }
  if (platform === 'darwin') {
    for (const name of installerFiles.filter((entry) => entry.endsWith('.dmg'))) {
      const dmg = path.join(paths.installersDir, name);
      run('hdiutil', ['verify', dmg]);
      const mount = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-dmg-'));
      try {
        run('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg]);
        try {
          const app = path.join(mount, path.basename(paths.appDir));
          verifyMacApp(app);
          await verifyInstalledHostd(path.join(app, 'Contents', 'MacOS', 'Moss'), appPackage.version);
        } finally {
          run('hdiutil', ['detach', mount]);
        }
      } finally {
        await fsp.rmdir(mount);
      }
    }
    for (const name of installerFiles.filter((entry) => entry.endsWith('.zip'))) {
      const extracted = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-update-zip-'));
      try {
        run('ditto', ['-x', '-k', path.join(paths.installersDir, name), extracted]);
        verifyMacApp(path.join(extracted, path.basename(paths.appDir)));
      } finally {
        await fsp.rm(extracted, { recursive: true, force: true });
      }
    }
  }
  if (platform === 'win32' && installerFiles.filter((name) => name.endsWith('.exe')).length < 2) {
    throw new Error('Expected both NSIS and portable Windows artifacts.');
  }
  await verifyUpdateMetadata(platform, paths, installerFiles, appPackage.version);
  verifyPackageSignatures(platform, paths, installerFiles);
  if (platform === 'win32' && process.env.GITHUB_ACTIONS === 'true') {
    await verifyWindowsInstallation(paths, `Moss-Setup-${appPackage.version}-${arch}.exe`, builtins, appPackage.version);
    await verifyInstalledHostd(path.join(paths.installersDir, `Moss-Portable-${appPackage.version}-${arch}.exe`), appPackage.version);
  }

  console.log(JSON.stringify({
    ok: true,
    target,
    appVersion: appPackage.version,
    ripgrepVersion,
    sharp: sharpOutput,
    ...runtimeVersions,
    bob: bobVersion,
    unsigned: platform === 'win32',
    installerFiles,
  }, null, 2));
}

const isMain = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack || error.message : error);
    process.exitCode = 1;
  });
}
