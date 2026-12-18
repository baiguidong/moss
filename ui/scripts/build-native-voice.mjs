import { execFileSync } from 'node:child_process';
import { mkdirSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (process.platform === 'darwin') {
  const source = path.join(root, 'build', 'native-voice', 'macos', 'moss-speech.swift');
  const output = path.join(root, 'build', 'native-voice', 'macos', 'moss-speech');
  mkdirSync(path.dirname(output), { recursive: true });
  execFileSync('xcrun', [
    'swiftc', '-O', '-target', `${process.arch}-apple-macosx12.0`,
    '-framework', 'AVFoundation', '-framework', 'Speech', source, '-o', output,
  ], { stdio: 'inherit' });
  chmodSync(output, 0o755);
} else {
  console.log('Native voice helper build is handled by the Windows system runtime.');
}
