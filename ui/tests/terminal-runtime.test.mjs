import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createTerminalTrace, prepareTerminalRuntime } from '../src/terminal-runtime.mjs';

function extension(command) {
  return { command, data: '/private/workspace', allowed: true,
    validate() { if (!this.allowed) throw new Error('disabled'); },
    connection: async () => ({ model: 'model-private', url: 'http://localhost', custom: true }),
  };
}

const info = (env, prefix) => fetch(env[prefix + 'ENDPOINT'] + '/connection', {
  headers: { authorization: 'Bearer ' + env[prefix + 'TICKET'] },
});

test('a regular shell keeps other App proxies after one grant is revoked', async t => {
  const codex = extension('codex');
  const claude = extension('claude');
  const runtime = await prepareTerminalRuntime({ action: 'terminal', extensions: [codex, claude] });
  t.after(runtime.cleanup);
  assert.equal((await info(runtime.env, 'MOSS_CODEX_')).status, 200);
  codex.allowed = false;
  runtime.revalidate();
  await assert.rejects(info(runtime.env, 'MOSS_CODEX_'));
  assert.equal((await info(runtime.env, 'MOSS_CLAUDE_')).status, 200);
  runtime.cleanup();
  await assert.rejects(info(runtime.env, 'MOSS_CLAUDE_'));
});

test('distinguishes a rejected model request, an interrupted stream and proxy cleanup without recording content', async t => {
  let reject = true;
  const upstream = http.createServer((request, response) => {
    request.resume();
    if (reject) {
      response.writeHead(401);
      return response.end('sensitive upstream error');
    }
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write('data: sensitive response\n\n');
    setTimeout(() => response.destroy(), 35);
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => { upstream.close(); upstream.closeAllConnections(); });
  const trace = createTerminalTrace('builtin');
  const codex = extension('codex');
  codex.connection = async () => ({
    custom: true, model: 'model-private', url: 'http://127.0.0.1:' + upstream.address().port, apiKey: 'secret-upstream',
  });
  const runtime = await prepareTerminalRuntime({ action: 'codex', extensions: [codex] },
    (event, details) => trace.record(event, details, true));
  t.after(runtime.cleanup);
  const env = runtime.env;
  const { token } = await (await info(env, 'MOSS_CODEX_')).json();
  const call = () => fetch(env.MOSS_CODEX_ENDPOINT + '/v1/responses', {
    method: 'POST', headers: { authorization: 'Bearer ' + token }, body: 'private question',
  });
  const denied = await call();
  assert.equal(denied.status, 401);
  await denied.text();
  reject = false;
  const stream = await call();
  assert.equal(stream.status, 200);
  await assert.rejects(stream.text());
  runtime.cleanup();
  const snapshot = trace.snapshot();
  assert.equal(snapshot.firstFailure.event, 'model-http-error');
  assert.equal(snapshot.firstFailure.code, 401);
  assert.equal(snapshot.events.filter(event => event.event === 'model-interrupted').length, 1);
  assert.ok(snapshot.events.some(event => event.event === 'proxy-closed'));
  const raw = JSON.stringify(snapshot);
  assert.doesNotMatch(raw, /private|secret|sensitive|127\.0\.0\.1|workspace/);
  for (const value of [env.MOSS_CODEX_TICKET, token]) assert.ok(!raw.includes(value));
});
