// Run after build:renderer with `./node_modules/.bin/electron tests/terminal-window.electron.mjs` from ui/.
import { app, BrowserWindow, ipcMain } from 'electron';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { registerTerminalIpc } from '../src/terminal-service.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'moss-terminal-window-'));
app.setPath('userData', root);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
const timeout = setTimeout(() => {
  console.error('Terminal test timed out', events.map(item => item.event));
  if (terminal && !terminal.isDestroyed()) terminal.destroy();
  manager?.dispose();
  app.exit(1);
}, 45000);
let terminal;
let manager;
let exitCode = 0;
const events = [];
class TestWindow extends BrowserWindow {
  constructor(options) {
    super({ ...options, show: false });
    terminal = this;
  }
}
const evaluate = code => terminal.webContents.executeJavaScript(code);
async function until(code) {
  for (let i = 0; i < 150; i++) {
    if (await evaluate(code)) return;
    await delay(100);
  }
  throw new Error('Desktop terminal failed to reach ' + code + ': ' + await evaluate('document.body.innerText.slice(0,300)'));
}

app.whenReady().then(async () => {
  manager = registerTerminalIpc({
    ipcMain, app, BrowserWindow: TestWindow,
    preloadPath: path.resolve(import.meta.dirname, '../src/terminal-preload.mjs'),
    rendererHtml: path.resolve(import.meta.dirname, '../dist/renderer/index.html'),
    report: event => events.push(event),
    confirm: async () => ({ response: 0 }),
  });
  const launch = {
    action: 'codex', title: 'Codex · 终端测试', shell: process.execPath,
    cwd: process.platform === 'darwin' ? '/tmp' : root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    args: ['-e', 'for(let i=1;i<=150;i++) console.log("TERMINAL_ROW_"+i);setInterval(()=>{},1000)'],
  };
  const renewals = [];
  await manager.openWindow(launch, async mode => {
    renewals.push(mode);
    return launch;
  });
  const atBottom = 'document.querySelector(".xterm-rows")?.textContent.includes("TERMINAL_ROW_150")';
  await until(atBottom);
  const originalId = manager.diagnostics(terminal.webContents).terminalId;
  const loaded = once(terminal.webContents, 'did-finish-load');
  terminal.reload();
  await loaded;
  await until(atBottom);
  assert.equal(manager.diagnostics(terminal.webContents).terminalId, originalId);
  assert.equal(events.filter(item => item.event === 'process-started').length, 1);
  assert.equal(events.filter(item => item.event === 'attach').length, 2);
  const recovered = once(terminal.webContents, 'did-finish-load');
  terminal.webContents.forcefullyCrashRenderer();
  await recovered;
  await until(atBottom);
  assert.equal(events.filter(item => item.event === 'attach').length, 3);
  assert.equal(events.filter(item => item.event === 'process-started').length, 1);
  assert.deepEqual(renewals, []);
  const diagnostic = await evaluate('window.mossTerminal.diagnostics()');
  assert.equal(diagnostic.terminalId, originalId);
  assert.equal(diagnostic.firstFailure.event, 'renderer-gone');
  assert.doesNotMatch(JSON.stringify(diagnostic), /TERMINAL_ROW|ELECTRON_RUN_AS_NODE|moss-terminal-window-/);
  await evaluate('document.querySelector("button[title=终止终端]").click()');
  await until('document.body.innerText.includes("已主动停止")');
  await until(atBottom);
  assert.ok(events.some(item => item.event === 'user-stop'));
  await until('document.body.innerText.includes("恢复会话")');
  if (process.argv[2]) {
    const image = await terminal.webContents.capturePage({ x: 0, y: 0, width: 1080, height: 180 }, { stayAwake: true });
    fs.writeFileSync(process.argv[2], image.resize({ width: 1080 }).toPNG());
  }
  await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("恢复会话")).click()');
  await until(atBottom);
  assert.deepEqual(renewals, ['resume']);
  assert.notEqual(manager.diagnostics(terminal.webContents).terminalId, originalId);
  assert.equal(events.filter(item => item.event === 'process-started').length, 2);
  const destroyed = once(terminal.webContents, 'destroyed');
  terminal.destroy();
  await destroyed;
  assert.equal(events.filter(item => item.event === 'window-closed').length, 1);
  console.log('PASS Reload and renderer crash reattach, retained output, explicit stop, recovery and window close.');
}).catch(error => {
  console.error(error);
  exitCode = 1;
}).finally(() => {
  clearTimeout(timeout);
  if (terminal && !terminal.isDestroyed()) terminal.destroy();
  manager?.dispose();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 2 });
  app.exit(exitCode);
});
