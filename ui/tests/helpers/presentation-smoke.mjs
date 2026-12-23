// Disposable desktop test. No model calls, user data or external pages.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import electron from 'electron';

const root = process.env.MOSS_PRESENTATION_SMOKE_ROOT;
assert.ok(root && root === process.env.MOSS_HOME);
assert.equal(await readFile(path.join(root, '.presentation-smoke'), 'utf8'), 'isolated');
const { app, ipcMain } = electron, handlers = new Map();
// Isolate Chromium's profile and single-instance lock as well as MOSS_HOME.
// Otherwise a running development desktop prevents this test from opening.
const userData = path.join(root, 'chromium');
await mkdir(userData, { recursive: true });
app.setPath('userData', userData);
const originalHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, callback) => { handlers.set(name, callback); return originalHandle(name, callback); };
const windows = [];
const waitFor = async (read, message) => {
  const end = Date.now() + 10000;
  while (Date.now() < end) { const value = await read(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 60)); }
  throw new Error(message);
};
const run = (window, fn, ...args) => window.webContents.executeJavaScript(`(${fn.toString()})(...${JSON.stringify(args)})`);
let tested = false;
const timeout = setTimeout(() => { console.error('PRESENTATION_FAILED: timeout'); app.exit(1); }, 50000);
const fail = error => { console.error('PRESENTATION_FAILED:', error.stack || error); clearTimeout(timeout); app.exit(1); };
process.on('unhandledRejection', fail);
app.on('browser-window-created', (_event, window) => {
  windows.push(window); window.show = () => {}; window.showInactive = () => {};
  window.webContents.once('did-finish-load', async () => {
    if (tested) return; tested = true;
    try {
      const invoke = (name, payload, sender = window.webContents) => handlers.get(name)({ sender }, payload);
      const workspace = path.join(root, 'workspace'); await mkdir(workspace);
      const filePath = path.join(workspace, 'report.md'); await writeFile(filePath, '# Preview smoke\nOriginal content\n');
      const created = await invoke('agent:create-session', { workspace, title: 'Presentation smoke', agentMode: 'local' });
      const sessionId = created.summary.id;
      const tasksDir = path.join(root, 'tasks', sessionId); await mkdir(tasksDir, { recursive: true });
      await writeFile(path.join(tasksDir, '1.json'), JSON.stringify({ id: '1', subject: 'Preview regression', description: '', status: 'in_progress', blockedBy: [] }));
      await invoke('agent:list-session-tasks', { sessionId });
      await waitFor(() => run(window, () => { const title = [...document.querySelectorAll('span')].find(el => el.textContent === 'Presentation smoke'); if (title) { title.click(); return true; } return false; }), 'Session is missing from sidebar');
      const showTasks = async () => {
        await waitFor(() => run(window, () => {
          const button = document.querySelector('nav[aria-label="会话工具"] button[aria-label^="会话任务"]');
          button?.click();
          return Boolean(button);
        }), 'Missing task shortcut');
        await waitFor(() => run(window, () => document.querySelector('[data-session-tasks]')?.innerText.includes('Preview regression')), 'Task list did not mount');
      };
      await waitFor(() => run(window, () => Boolean(document.querySelector('nav[aria-label="会话工具"]'))), 'Session tools did not mount');
      await invoke('presentation:snapshot', { sessionId, activate: true });
      const server = createServer((_, response) => response.end('Native browser fixture'));
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      try {
        const url = 'http://127.0.0.1:' + server.address().port + '/';
        const checkBadge = count => waitFor(() => run(window, expected => {
          const button = document.querySelector('nav[aria-label="会话工具"] button[aria-label^="浏览器"]');
          return button && button.textContent.trim() === expected;
        }, count ? String(count) : ''), 'Unexpected browser tab count, expected ' + count);
        await checkBadge(0);
        await run(window, () => document.querySelector('nav[aria-label="会话工具"] button[aria-label="浏览器"]').click());
        await waitFor(() => run(window, () => Boolean(document.querySelector('button[aria-label="浏览器"][aria-pressed="true"]'))), 'Browser button did not activate');
        const { activeTabId } = await invoke('browser:get-state', { sessionId });
        await invoke('browser:navigate', { sessionId, tabId: activeTabId, url });
        await checkBadge(1);
        const second = await invoke('browser:open-tab', { sessionId, url });
        await checkBadge(2);
        await invoke('browser:close-tab', { sessionId, tabId: second.activeTabId });
        await checkBadge(1);
        const browser = await waitFor(() => window.contentView.children.find(view => view.webContents?.getURL() === url), 'Native browser was not attached');
        await showTasks();
        await waitFor(() => !window.contentView.children.includes(browser), 'Native browser still covers tasks');
        assert.equal(await run(window, () => document.querySelector('button[aria-label^="浏览器 "]')?.getAttribute('aria-pressed')), 'false');
        await run(window, () => document.querySelector('aside[aria-label="会话任务"] button[aria-label="返回上一个内容"]').click());
        await waitFor(() => window.contentView.children.includes(browser), 'Back did not restore the same native tab');
        await showTasks();
        await waitFor(() => !window.contentView.children.includes(browser), 'Native browser reappeared over tasks');
        await invoke('browser:close-tab', { sessionId, tabId: activeTabId });
        await checkBadge(0);
      } finally { server.close(); }
      const result = await invoke('presentation:open', { sessionId, input: { items: [{ path: filePath }] } });
      assert.equal(result.ok, true);
      await waitFor(() => run(window, () => document.body.innerText.includes('Preview smoke')), 'Markdown did not render');
      assert.equal(await run(window, () => Boolean(document.querySelector('[data-session-tasks]'))), false, 'Opening a file should exit tasks');
      await showTasks();
      await invoke('presentation:action', { sessionId, action: { type: 'follow', value: false } });
      assert.equal(await run(window, () => Boolean(document.querySelector('[data-session-tasks]'))), true, 'Follow toggle should preserve tasks');
      await invoke('presentation:open', { sessionId, input: { items: [{ path: filePath }] } });
      await waitFor(() => run(window, () => !document.querySelector('[data-session-tasks]') && document.body.innerText.includes('Preview smoke')), 'Reopening the same file stayed on tasks');
      if (process.env.MOSS_PRESENTATION_SMOKE_OUTPUT) { await mkdir(process.env.MOSS_PRESENTATION_SMOKE_OUTPUT, { recursive: true }); await writeFile(path.join(process.env.MOSS_PRESENTATION_SMOKE_OUTPUT, 'right-preview.png'), (await window.webContents.capturePage()).toPNG()); }
      await waitFor(() => run(window, () => { const button = [...document.querySelectorAll('button')].find(el => el.textContent?.trim() === '编辑' && !el.disabled); if (button) { button.click(); return true; } return false; }), 'Editable preview not ready');
      const draft = '# Preview smoke\nUnsaved handoff\n';
      await run(window, value => {
        const textarea = [...document.querySelectorAll('textarea')].find(el => el.value.includes('Original content'));
        if (!textarea) throw new Error('Editor missing');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, value);
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }, draft);
      await waitFor(async () => (await invoke('presentation:snapshot', { sessionId })).state.dirty, 'Draft was not registered');
      await invoke('presentation:popout', { sessionId, artifactId: result.items[0].artifact_id });
      const preview = await waitFor(() => windows.find(item => item !== window && !item.isDestroyed()), 'Preview window not created');
      await waitFor(() => run(preview, () => document.body.innerText.includes('Unsaved handoff')).catch(() => false), 'Popout lost unsaved content');
      await waitFor(() => run(preview, () => { const button = [...document.querySelectorAll('button')].find(el => el.textContent?.trim() === '保存' && !el.disabled); if (button) { button.click(); return true; } return false; }), 'Popout save is unavailable');
      await waitFor(async () => await readFile(filePath, 'utf8') === draft, 'Popout did not save the transferred draft');
      if (process.env.MOSS_PRESENTATION_SMOKE_OUTPUT) { await mkdir(process.env.MOSS_PRESENTATION_SMOKE_OUTPUT, { recursive: true }); await writeFile(path.join(process.env.MOSS_PRESENTATION_SMOKE_OUTPUT, 'editor-handoff.png'), (await preview.webContents.capturePage()).toPNG()); }
      await invoke('presentation:action', { sessionId, action: { type: 'select', id: 'workspace' } });
      await waitFor(() => run(window, () => document.body.innerText.includes('工作区版本') || document.body.innerText.includes('版本')), 'Workspace versions entry lost');
      await invoke('presentation:open', { sessionId, input: { items: [{ path: workspace }] } });
      await waitFor(() => run(window, () => Boolean(document.querySelector('[data-directory-entry]'))), 'Directory renderer is missing');
      if (process.env.MOSS_PRESENTATION_SMOKE_OUTPUT) {
        await mkdir(process.env.MOSS_PRESENTATION_SMOKE_OUTPUT, { recursive: true });
        await writeFile(path.join(process.env.MOSS_PRESENTATION_SMOKE_OUTPUT, 'desktop.png'), (await window.webContents.capturePage()).toPNG());
      }
      console.log('PRESENTATION_PASSED: actual desktop file preview, editor, dirty draft handoff, popout save, workspace versions and directory navigation');
      clearTimeout(timeout); app.exit(0);
    } catch (error) { console.error(await run(window, () => document.body.innerText.slice(-4000)).catch(() => '')); fail(error); }
  });
});
try { await import('../../src/main.mjs'); } catch (error) { fail(error); }
