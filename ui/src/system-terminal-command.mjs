import fs from 'node:fs';
import path from 'node:path';

const quotePowerShell = value => "'" + value.replaceAll("'", "''") + "'";
const encode = command => Buffer.from(command, 'utf16le').toString('base64');
const quoteShell = value => "'" + value.replaceAll("'", "'\\''") + "'";

export function terminalScript(node, helper) {
  return '#!/bin/sh\nunset NODE_OPTIONS NODE_PATH\nexec ' + quoteShell(node) + ' ' + quoteShell(helper) + '\n';
}

export function systemTerminalCommands({
  node, helper, script, host, env = process.env, platform = process.platform,
  executable = file => {
    try { fs.accessSync(file, fs.constants.X_OK); return !fs.statSync(file).isDirectory(); }
    catch { return false; }
  },
}) {
  if (platform === 'darwin') {
    const bundle = host === 'iterm2' ? 'com.googlecode.iterm2' : 'com.apple.Terminal';
    return [{ file: '/usr/bin/open', args: ['-b', bundle, script] }];
  }
  if (platform === 'win32') {
    const win = path.win32;
    const powershell = win.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const command = encode('Remove-Item Env:NODE_OPTIONS,Env:NODE_PATH -ErrorAction SilentlyContinue; & '
      + quotePowerShell(node) + ' ' + quotePowerShell(helper));
    const flags = ['-NoLogo', '-NoProfile', '-EncodedCommand'];
    const wt = [env.LOCALAPPDATA && win.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps'),
      ...(env.Path || env.PATH || '').split(';')].filter(dir => dir && win.isAbsolute(dir))
      .map(dir => win.join(dir, 'wt.exe')).find(executable);
    // A detached Node child on Windows can have no console. Start-Process
    // explicitly opens a new console for the interactive PowerShell.
    const fallback = encode("Start-Process -ErrorAction Stop -FilePath (Join-Path $PSHOME 'powershell.exe') "
      + "-ArgumentList '-NoLogo -NoProfile -EncodedCommand " + command + "'");
    return [
      ...(wt ? [{ file: wt, args: ['-w', 'new', 'new-tab', powershell, ...flags, command], retryHandshake: true }] : []),
      { file: powershell, args: [...flags, fallback], windowsHide: true },
    ];
  }
  if (platform !== 'linux') return [];
  const dirs = (env.PATH || '/usr/bin:/bin').split(':').filter(dir => path.posix.isAbsolute(dir));
  const commands = [];
  for (const [name, flag] of [
    ['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'],
    ['xfce4-terminal', '-x'], ['alacritty', '-e'], ['kitty', null], ['xterm', '-e'],
  ]) {
    const file = dirs.map(dir => path.posix.join(dir, name)).find(executable);
    if (file) commands.push({ file, args: [...(flag ? [flag] : []), node, helper] });
  }
  return commands;
}
