import path from 'node:path';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export async function buildWindowsLauncher(appOutDir) {
  const build = fileURLToPath(new URL('../build/', import.meta.url));
  const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  const launcher = path.join(appOutDir, 'resources', 'MossLauncher.exe');
  execFileSync(compiler, ['/nologo', '/target:winexe', '/optimize+', '/platform:x64',
    '/win32icon:' + path.join(build, 'icon.ico'), '/out:' + launcher,
    path.join(build, 'windows', 'MossLauncher.cs')], { stdio: 'inherit' });
  // Only move entries shipped in our payload, including Electron's versioned DLLs.
  const entries = await fs.readdir(appOutDir);
  const moves = entries.map(entry => {
    if (!/^[\w. -]+$/.test(entry)) throw Error('Unexpected package entry: ' + entry);
    return 'Rename "$INSTDIR\\' + entry + '" "$INSTDIR\\versions\\${VERSION}\\' + entry + '"\nIfErrors moss_layout_failed';
  });
  await fs.writeFile(path.join(build, 'windows', 'payload.nsh'), moves.join('\n'));
}
