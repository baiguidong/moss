import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ui = fileURLToPath(new URL('../', import.meta.url));
export function buildHostd({ directory = path.join(ui, 'dist/hostd'), platform = process.platform, arch = process.arch,
  version = JSON.parse(readFileSync(path.join(ui, 'package.json'), 'utf8')).version } = {}) {
  const goarch = { x64: 'amd64', arm64: 'arm64' }[arch];
  if (!goarch) throw new Error(`Unsupported hostd architecture: ${arch}`);
  mkdirSync(directory, { recursive: true });
  const output = path.join(directory, platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd');
  execFileSync('go', ['build', '-trimpath', '-buildvcs=false', '-ldflags', `-s -w -X main.version=${version}`, '-o', output, '.'], {
    cwd: path.resolve(ui, '../services/hostd'), stdio: 'inherit',
    env: { ...process.env, GOOS: platform === 'win32' ? 'windows' : platform, GOARCH: goarch, CGO_ENABLED: platform === 'darwin' ? '1' : '0' },
  });
  return output;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) buildHostd();
