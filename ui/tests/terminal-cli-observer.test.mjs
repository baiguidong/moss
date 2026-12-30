import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTerminalTrace, prepareTerminalRuntime } from '../src/terminal-runtime.mjs';
import { startTerminalConnection } from '../src/apps/app-terminal.mjs';

const launcher = path.join(import.meta.dirname, 'fixtures', 'terminal-cli-launcher.mjs');

for (const [command, mode] of [['codex', 'code'], ['opencode', 'code'], ['codex', 'missing'],
  ...(process.platform === 'win32' ? [] : [['codex', 'signal']])]) {
  test(command + ' reports the native ' + mode + ' even when its launcher exits with 1', async t => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'moss native cli-'));
    t.after(() => fs.rmSync(data, { recursive: true, force: true, maxRetries: 3 }));
    const bin = path.join(data, 'runtime', 'fixture', 'package', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    const target = path.join(bin, command + (process.platform === 'win32' ? '.exe' : ''));
    if (mode !== 'missing') {
      if (process.platform === 'win32') fs.copyFileSync(process.execPath, target);
      else fs.symlinkSync(process.execPath, target);
    }
    const trace = createTerminalTrace('builtin');
    const runtime = await prepareTerminalRuntime({
      action: command, shell: process.execPath, env: { ...process.env, MOSS_NODE_PATH: process.execPath },
      args: [launcher, command, mode], extensions: [{ command, data, launcher }],
    }, undefined, trace);
    t.after(runtime.cleanup);
    const child = spawn(runtime.shell, runtime.args, { cwd: data, env: runtime.env, stdio: 'ignore' });
    const [code, signal] = await once(child, 'exit');
    assert.equal(signal, null, 'unexpected launcher signal: ' + signal);
    assert.equal(code, 1);
    runtime.cleanup();
    assert.equal(fs.existsSync(fileURLToPath(runtime.args[1])), false);
    const snapshot = trace.snapshot();
    const events = snapshot.events.filter(event => event.event.startsWith('cli-'));
    if (mode === 'missing') assert.deepEqual(events.map(e => e.event), ['cli-spawn-failed']);
    else {
      assert.deepEqual(events.map(e => e.event), ['cli-started', 'cli-exit']);
      assert.equal(snapshot.firstFailure.event, 'cli-exit');
      if (mode === 'signal') assert.equal(snapshot.firstFailure.signal, 'SIGTERM');
      else assert.equal(snapshot.firstFailure.code, 73);
    }
    assert.doesNotMatch(JSON.stringify(snapshot), /private-argument|moss native cli|launcher\.mjs|TICKET/);
  });
}

test('process reports need a local ticket, a valid sequence and a single exit status', async t => {
  const events = [];
  const broker = await startTerminalConnection({ command: 'codex' }, undefined, (event, details) => events.push({ event, details }));
  t.after(broker.close);
  const { MOSS_CODEX_ENDPOINT: endpoint, MOSS_CODEX_TICKET: ticket } = broker.env;
  const send = async (event, extra = {}) => (await fetch(endpoint + '/cli-event', {
    method: 'POST', headers: { authorization: 'Bearer ' + ticket, 'x-moss-cli-event': event, ...extra },
  })).status;
  assert.equal(await send('started', { authorization: 'Bearer invalid' }), 403);
  assert.equal(await send('started', { origin: 'https://example.com' }), 403);
  assert.equal(await send('exit', { 'x-moss-cli-code': '1' }), 409);
  assert.equal(await send('started'), 204);
  assert.equal(await send('started'), 409);
  assert.equal(await send('exit', { 'x-moss-cli-signal': 'sensitive' }), 400);
  assert.equal(await send('exit', { 'x-moss-cli-signal': 'SIGINT', 'x-moss-cli-code': '1' }), 400);
  assert.equal(await send('exit', { 'x-moss-cli-code': '0' }), 204);
  assert.equal(await send('exit', { 'x-moss-cli-code': '1' }), 409);
  broker.close();
  assert.deepEqual(events, [{ event: 'cli-started', details: {} }, { event: 'cli-exit', details: { code: 0 } }]);
});
