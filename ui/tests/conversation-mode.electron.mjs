// Build the renderer and electron-direct bundle before running with Electron.
import { app, BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-conversation-mode-'));
process.env.MOSS_HOME = root;
process.env.MOSS_CONFIG_DIR = root;
process.env.MOSS_OPEN_DEVTOOLS = 'false';
app.setAppPath(fileURLToPath(new URL('..', import.meta.url)));
app.setPath('userData', path.join(root, 'electron'));
const ready = new Promise(resolve => app.once('browser-window-created', (_event, win) => {
  win.show = () => {};
  win.showInactive = () => {};
  win.webContents.setBackgroundThrottling(false);
  win.webContents.once('did-finish-load', () => resolve(win.webContents));
}));
const requests = [];
const server = createServer(async (req, res) => {
  if (req.method === 'GET') { res.end(JSON.stringify({ data: [{ id: 'gpt-5.5' }] })); return; }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks));
  requests.push(body);
  res.setHeader('Content-Type', 'text/event-stream');
  const emit = data => res.write('event: ' + data.type + '\ndata: ' + JSON.stringify(data) + '\n\n');
  emit({ type: 'message_start', message: { id: 'msg_' + requests.length, model: body.model,
    role: 'assistant', type: 'message', content: [], usage: { input_tokens: 19, output_tokens: 0 } } });
  if (body.messages.at(-1)?.content === 'wait for cancellation') return;
  emit({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  emit({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '你好！' } });
  emit({ type: 'content_block_stop', index: 0 });
  emit({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } });
  emit({ type: 'message_stop' });
  res.end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const endpoint = { model: 'gpt-5.5', baseUrl: 'http://127.0.0.1:' + server.address().port, apiKey: 'mock' };
await fs.writeFile(path.join(root, 'settings.json'), JSON.stringify({
  models: { text: { ...endpoint, thinking: { mode: 'disabled' } } }, localModelEnabled: true,
  managedRuntimes: { node: false, python: false, git: false }, appendSystemPrompt: 'work-mode-global-instruction',
}));
const later = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check) {
  for (let n = 0; n < 160; n++) { const result = await check(); if (result) return result; await later(100); }
  throw new Error('Timed out waiting for conversation mode test');
}
const deadline = setTimeout(() => { console.error('Desktop test timed out'); app.exit(1); }, 120_000);
async function run() {
  let success = false;
  try {
    await import('../src/main.mjs');
    const page = await ready;
    const js = script => page.executeJavaScript(script);
    const api = (method, payload) => js('window.agentDesktop.' + method + '(' + JSON.stringify(payload) + ')');
    const buttons = '[aria-label="工作模式"] button';
    const modes = () => js('Array.from(document.querySelectorAll(' + JSON.stringify(buttons) + '), b => [b.textContent,b.getAttribute("aria-pressed")])');
    await until(async () => (await modes()).length === 2);
    assert.deepEqual(await modes(), [['工作','true'], ['对话','false']]);
    const custom = await api('saveWorkMode', { name: '自定义', instructions: 'custom-mode-instruction' });
    await until(async () => (await modes()).length === 3);
    assert.deepEqual(await modes(), [['工作','true'], ['对话','false'], ['自定义','false']]);
    await js('document.querySelectorAll(' + JSON.stringify(buttons) + ')[1].click()');
    await until(async () => (await modes())[1]?.[1] === 'true');
    // Send through the actual composer so stale editor selections and intent are exercised.
    await js(`(() => { const t = document.querySelector('.new-session-landing textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '你好');
      t.dispatchEvent(new Event('input', {bubbles:true})); })()`);
    await until(() => js('!document.querySelector(".composer-home-send")?.disabled'));
    await js('document.querySelector(".composer-home-send").click()');
    await until(() => requests.length);
    const sessions = await api('listSessions');
    const chat = sessions.find(s => s.workModeId === 'conversation');
    assert.ok(chat);
    await until(async () => !(await api('getSession', { sessionId: chat.id })).busy);
    const send = (id, prompt) => api('send', { sessionId: id, prompt });
    const clean = (body, messages) => {
      assert.equal(body.system, undefined);
      assert.equal(body.tools, undefined);
      assert.deepEqual(body.messages, messages);
    };
    const greeting = { role: 'user', content: '你好' };
    const reply = { role: 'assistant', content: '你好！' };
    clean(requests.at(-1), [greeting]);
    const followup = { role: 'user', content: '!echo literal' };
    await send(chat.id, followup.content);
    clean(requests.at(-1), [greeting, reply, followup]);
    const fork = await api('forkSession', { sessionId: chat.id });
    assert.equal(fork.summary.workModeId, 'conversation');
    await send(fork.summary.id, '/help');
    clean(requests.at(-1), [greeting, reply, followup, reply, { role: 'user', content: '/help' }]);
    const pending = send(chat.id, 'wait for cancellation');
    await until(() => requests.at(-1)?.messages.at(-1)?.content === 'wait for cancellation');
    await api('abort', { sessionId: chat.id });
    await pending;
    await send(chat.id, '继续');
    assert.equal(requests.at(-1).messages.at(-1).content, '继续');
    assert.equal(requests.at(-1).tools, undefined);
    const before = requests.length;
    await assert.rejects(api('send', { sessionId: chat.id, prompt: '附件', files: ['/not-a-real-file'] }), /仅支持文本/);
    assert.equal(requests.length, before);
    for (const [input, expected] of [[{}, 'work'], [{ workModeId: custom.id }, custom.id]]) {
      const { summary } = await api('createSession', input);
      assert.equal(summary.workModeId, expected);
      await send(summary.id, '你好');
      assert.ok(requests.at(-1).tools.length > 0);
      assert.match(JSON.stringify(requests.at(-1).system), /work-mode-global-instruction/);
      assert.equal(JSON.stringify(requests.at(-1).system).includes('custom-mode-instruction'), expected === custom.id);
    }
    await api('deleteWorkMode', custom.id);
    const restored = (await api('listSessions')).find(s => s.workModeId === custom.id);
    await send(restored.id, '保留创建时的指令');
    assert.match(JSON.stringify(requests.at(-1).system), /custom-mode-instruction/);
    success = true;
    console.log('PASS home mode order/default, UI send, literal commands, wire payload, history, fork/resume, cancellation, work/custom compatibility');
  } catch (error) {
    console.error(error);
  } finally {
    clearTimeout(deadline);
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
    server.closeAllConnections();
    server.close();
    await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    app.exit(success ? 0 : 1);
  }
}
void run();
