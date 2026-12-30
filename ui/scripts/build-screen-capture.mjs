import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../build/mac/screen-capture.m', import.meta.url));

export function buildScreenCapture(directory = fileURLToPath(new URL('../dist/native', import.meta.url)), arch = process.arch) {
  if (process.platform !== 'darwin') return;
  const headers = path.resolve(process.execPath, '../../include/node');
  fs.mkdirSync(directory, { recursive: true });
  execFileSync('xcrun', [
    'clang', '-O2', '-arch', arch === 'arm64' ? 'arm64' : 'x86_64', '-mmacosx-version-min=14.0',
    '-fobjc-arc', '-bundle', '-undefined', 'dynamic_lookup', '-I', headers, '-DNAPI_VERSION=8',
    '-framework', 'AppKit', '-framework', 'CoreGraphics', '-framework', 'ScreenCaptureKit',
    source, '-o', path.join(directory, 'screen-capture.node'),
  ], { stdio: 'inherit' });
}
