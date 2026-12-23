import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ui = fileURLToPath(new URL('../', import.meta.url));
const sha256 = 'be6ae8b80bbf98f040005b714af806f5738f293a4d7fa4203890bfcc9ec6c932';
const archiveUrl = 'https://github.com/eko5624/mpv-mac/releases/download/2026-12-21/libmpv-arm64-489823608d.zip';

function matches(file) {
  return fs.existsSync(file) && createHash('sha256').update(fs.readFileSync(file)).digest('hex') === sha256;
}

export function buildMacOSPlayer({ directory = path.join(ui, 'dist/native-player'), arch = process.arch } = {}) {
  if (process.platform !== 'darwin' || arch !== 'arm64') return;
  const source = path.join(ui, 'build/mac/video-surface.m');
  const nodeRoot = path.resolve(path.dirname(fs.realpathSync(process.execPath)), '..');
  const nodeHeaders = path.join(nodeRoot, 'include/node');
  if (!fs.existsSync(path.join(nodeHeaders, 'node_api.h'))) throw new Error('Missing Node.js headers for the macOS MPV renderer');
  const cache = path.join(os.homedir(), '.cache/moss-player');
  fs.mkdirSync(cache, { recursive: true });
  const archive = path.join(cache, sha256 + '.zip');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'moss-native-player-'));
  try {
    if (!matches(archive)) {
      const part = path.join(temporary, 'libmpv.zip');
      execFileSync('curl', ['-fLsS', '--retry', '3', archiveUrl, '-o', part], { stdio: 'inherit', timeout: 600000 });
      if (!matches(part)) throw new Error('macOS libmpv archive digest mismatch');
      fs.copyFileSync(part, archive);
    }
    execFileSync('/usr/bin/unzip', ['-q', archive, '-d', temporary]);
    const root = path.join(temporary, 'libmpv');
    const library = path.join(root, 'libmpv.2.dylib');
    const lua = path.join(root, 'libluajit-5.1.2.dylib');
    execFileSync('install_name_tool', ['-change',
      '/Users/runner/work/mpv-mac/mpv-mac/opt/lib/libluajit-5.1.2.dylib',
      '@loader_path/libluajit-5.1.2.dylib', library]);
    execFileSync('codesign', ['--force', '--sign', '-', library], { stdio: 'inherit' });
    const addon = path.join(root, 'video-surface.node');
    execFileSync('xcrun', ['clang', '-arch', arch, '-mmacosx-version-min=15.0',
      '-fobjc-arc', '-bundle', '-undefined', 'dynamic_lookup', '-Wno-deprecated-declarations',
      '-I', nodeHeaders, '-I', path.join(root, 'include'), '-framework', 'AppKit', '-framework', 'OpenGL',
      source, library, '-Wl,-rpath,@loader_path', '-o', addon], { stdio: 'inherit' });
    fs.mkdirSync(directory, { recursive: true });
    for (const file of [addon, library, lua]) fs.copyFileSync(file, path.join(directory, path.basename(file)));
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) buildMacOSPlayer();
