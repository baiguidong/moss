// Run with an extracted platform-specific moss.codex App's dist/launcher.mjs.
// Only the upstream Responses endpoint is simulated.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { buildTerminalLaunch } from '../src/terminal-service.mjs';
import { createDesktopTerminalResolver } from '../src/desktop-terminal-launch.mjs';
import { createSystemTerminals } from '../src/system-terminal.mjs';
import { systemTerminalCommands } from '../src/system-terminal-command.mjs';

const launcher = path.resolve(process.argv[2]);
const answer = 'MOSS_TERMINAL_NATIVE_OK';

function respond(res) {
  const part = { type: 'output_text', text: answer, annotations: [] };
  const item = { id: 'msg_test', type: 'message', role: 'assistant', content: [part], status: 'completed', phase: 'final_answer' };
  const response = { id: 'resp_test', object: 'response', model: 'gpt-5', created_at: 1, status: 'completed', output: [item],
    usage: { input_tokens: 10, output_tokens: 10, total_tokens: 20 } };
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  let index = 0;
  function event(type, rest) {
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, sequence_number: index++, ...rest }) + '\n\n');
  }
  const position = { item_id: item.id, output_index: 0, content_index: 0 };
  event('response.created', { response: { ...response, status: 'in_progress', output: [] } });
  event('response.output_item.added', { item: { ...item, status: 'in_progress', content: [] }, output_index: 0 });
  event('response.content_part.added', { ...position, part: { ...part, text: '' } });
  event('response.output_text.delta', { ...position, delta: answer });
  event('response.output_text.done', { ...position, text: answer });
  event('response.content_part.done', { ...position, part });
  event('response.output_item.done', { item, output_index: 0 });
  event('response.completed', { response });
  res.end();
}

const hosts = process.platform === 'win32' ? ['console', 'wt'] : ['system'];
for (const host of hosts) {
  test(host + ' / native Codex via the managed launcher', { timeout: 120000 }, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'moss-native-'));
    let api, system;
    t.after(async () => {
      // Close listeners first. A locked Windows file must never keep CI alive.
      api?.close();
      api?.closeAllConnections();
      system?.dispose();
      await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });
    const workspace = path.join(root, "Moss ' & $");
    fs.mkdirSync(workspace);
    const output = path.join(workspace, 'reply.txt');
    let requests = 0;
    api = http.createServer((req, res) => {
      req.resume();
      if (req.method !== 'POST' || req.url !== '/v1/responses' || req.headers.authorization !== 'Bearer test-token') {
        res.writeHead(401).end();
        return;
      }
      requests++;
      req.on('end', () => respond(res));
    });
    api.listen(0, '127.0.0.1');
    await once(api, 'listening');
    const session = { id: 'fixture', agentMode: 'local', workspace, permissionMode: 'default' };
    const extension = { command: 'codex', launcher, bin: path.join(path.dirname(launcher), 'bin'), data: root,
      connection: () => ({ custom: true, apiKey: 'test-token', model: 'gpt-5', url: 'http://127.0.0.1:' + api.address().port }) };
    const resolve = createDesktopTerminalResolver({
      getSession: () => session, getSettings: () => ({}), isReadOnly: () => false,
      isAppSession: () => false, assertAllowed() {},
      resolveLaunch: ({ action }) => buildTerminalLaunch({ action, session, extensions: [extension], nodePath: process.execPath }),
    });
    const launch = await resolve({ action: 'codex', sessionId: 'fixture' });
    assert.deepEqual(launch.args, [launcher, '--no-alt-screen']);
    // Keep the fixture offline. Background plugin sync can hold a Git lock
    // under CODEX_HOME after the native CLI has exited on Windows.
    launch.args.push('--disable', 'plugins', 'exec', '--skip-git-repo-check', '--output-last-message', output, 'Say hello.');
    const events = [];
    system = createSystemTerminals({
      commands: options => {
        const commands = systemTerminalCommands(options);
        if (host === 'wt') assert.equal(commands.length, 2);
        return [host === 'console' ? commands.at(-1) : commands[0]];
      },
      report: event => events.push(event),
    });
    await system.open(launch);
    for (let i = 0; i < 900 && system.hasActive(); i++) await delay(100);
    const summary = JSON.stringify(events);
    assert.equal(system.hasActive(), false, summary);
    assert.equal(events.find(e => e.event === 'cli-exit')?.code, 0, summary);
    assert.equal(events.find(e => e.event === 'process-exit')?.code, 0, summary);
    assert.equal(events.at(-1).event, 'proxy-closed');
    assert.ok(requests >= 1);
    assert.equal(fs.readFileSync(output, 'utf8').trim(), answer);
    assert.doesNotMatch(summary, /test-token|MOSS_TERMINAL_NATIVE_OK|Say hello|reply\.txt|127\.0\.0\.1/);
  });
}
