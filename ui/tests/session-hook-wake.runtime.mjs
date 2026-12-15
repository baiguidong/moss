// Build first: bun run build:electron-direct. Uses only a local mock model API.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = await mkdtemp(path.join(tmpdir(), 'moss-wake-runtime-'));
process.env.MOSS_CONFIG_DIR = path.join(root, 'profile');
process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP = '2';
globalThis.MACRO = { VERSION: 'test', BUILD_TIME: '', PACKAGE_URL: 'moss', FEEDBACK_CHANNEL: '', ISSUES_EXPLAINER: '', VERSION_CHANGELOG: '' };
const requests = [];
const server = createServer(async (request, response) => {
  if (request.url?.startsWith('/v1/models')) {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ data: [{ id: 'gpt-5.5', context_window: 200000 }] }));
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  requests.push(body);
  const message = { id: `msg_${requests.length}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
  response.setHeader('Content-Type', 'text/event-stream');
  const events = [
    { type: 'message_start', message },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Verification complete.' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } },
    { type: 'message_stop' },
  ];
  response.end(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const sessions = [];
try {
  await mkdir(process.env.MOSS_CONFIG_DIR, { recursive: true });
  const hook = path.join(root, 'wake.cjs');
  const log = path.join(root, 'wakes.jsonl');
  await writeFile(hook, `
    const fs = require('node:fs');
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    const file = process.argv[2];
    fs.appendFileSync(file, JSON.stringify(input.stop_hook_active) + '\\n');
    const n = fs.readFileSync(file, 'utf8').trim().split('\\n').length;
    if (n <= 9) {
      console.error('WAKE_TEST_' + n);
      process.exitCode = 2;
    }
  `);
  const command = [process.execPath, hook, log].map(p => '"' + p.replaceAll('\\\\', '/') + '"').join(' ');
  const settings = { hooks: { Stop: [{ hooks: [{ type: 'command', asyncRewake: true, command }] }] } };
  await writeFile(path.join(process.env.MOSS_CONFIG_DIR, 'settings.json'), JSON.stringify(settings));
  const { ClaudeSession, getAuthDebugSnapshot } = await import('../electron-direct.mjs');
  getAuthDebugSnapshot();
  const options = {
    cwd: root, projectDir: path.join(root, 'engine'), model: 'gpt-5.5', effort: null,
    url: `http://127.0.0.1:${server.address().port}`, apiKey: 'mock-key',
    permissionMode: 'dontAsk', allowedTools: [], mcpServers: {}, addDirs: [],
    thinkingConfig: { type: 'disabled' },
    environment: { MOSS_RUNTIME_AUTO_MEMORY_SETTINGS: JSON.stringify({ enabled: false }), MOSS_RUNTIME_SESSION_MEMORY_SETTINGS: JSON.stringify({ enabled: false }) },
  };
  const active = new ClaudeSession(options);

  sessions.push(active);
  const receipts = [];
  let acks = 0;
  const taskInbox = {
    publish(uuid, value, taskId) {
      receipts.push({ uuid, value, taskId });
      return true;
    },
    peek() { return receipts[0]; },
    acknowledge(uuid) {
      assert.equal(receipts.shift()?.uuid, uuid);
      acks++;
    },
  };
  for (const prompt of ['first', 'second']) {
    for (let turn = 0; turn < 3; turn++) {
      const options = { taskInbox, notificationsOnly: turn > 0 };
      for await (const msg of active.send(turn ? '' : prompt, AbortSignal.timeout(12000), options)) {
        if (msg.type === 'result') assert.equal(msg.is_error, false, msg.result);
      }
      const deadline = Date.now() + (turn === 2 ? 700 : 4000);
      while (!receipts.length && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.equal(receipts.length, turn === 2 ? 0 : 1);
    }
  }
  const flags = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(flags, [false, true, true, false, true, true]);
  assert.equal(acks, 4);
  const seen = requests.map(r => JSON.stringify(r.messages).match(/WAKE_TEST_\d+/g) || []);
  const expected = Array.from({ length: 6 }, (_, i) =>
    Array.from({ length: i }, (_, n) => 'WAKE_TEST_' + (n + 1)));
  assert.deepEqual(seen, expected);
  console.log('Async hook wake limit passed for two desktop turns and four acknowledged notifications.');
} catch (error) {
  process.exitCode = 1;
  console.error(error);
} finally {
  for (const session of sessions) await session.dispose();
  server.closeAllConnections();
  server.close();
  await rm(root, { recursive: true, force: true });
}
