import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createSessionRecap } from '../src/session-recap.mjs';

test('empty, remote and child sessions never start a model', async () => {
  const record = {};
  const recap = createSessionRecap({ getSessionRecord: () => record, getRuntime: assert.fail });
  assert.deepEqual(await recap({ id: 'r' }), { text: '', turns: 0 });
  for (const patch of [{ agentMode: 'remote-direct' }, { agentMode: 'local', isSubAgent: true }]) {
    Object.assign(record, patch);
    await assert.rejects(recap({ id: 'r' }), /本地/);
  }
});

test('deduplicates by session and id, and cancels only the matching request', async () => {
  let calls = 0;
  const records = [{ runtime: {}, incompleteHistory: true }, { runtime: {} }];
  const recap = createSessionRecap({ getSessionRecord: id => records[id], getRuntime: () => ({
    async recap(signal) { calls++; await delay(20, undefined, { signal }); return { text: '等待批准', turns: 2 }; },
  }) });
  const first = recap({ sessionId: 0, id: 'a' });
  const repeat = recap({ sessionId: 0, id: 'a' });
  const second = recap({ sessionId: 1, id: 'a' });
  await assert.rejects(recap({ sessionId: 0, id: 'b' }), /正在/);
  await recap({ sessionId: 0, id: 'b', cancel: true });
  await recap({ sessionId: 1, id: 'a', cancel: true });
  await assert.rejects(second, { name: 'AbortError' });
  assert.deepEqual(await first, { text: '等待批准', turns: 2, incomplete: true });
  assert.deepEqual(await repeat, await first);
  assert.equal(calls, 2);
});

test('times out even during restoration and allows a retry without a late query', async () => {
  let release;
  const record = { underlyingSessionId: 'old' };
  const runtime = { recap: () => ({ text: '恢复', turns: 1 }) };
  const recap = createSessionRecap({ timeoutMs: 10, getSessionRecord: () => record,
    getRuntime: () => record.runtime || new Promise(resolve => { release = resolve; }) });
  const keepAlive = delay(30);
  await assert.rejects(recap({ id: 'r' }), { name: 'TimeoutError' });
  release({ recap: assert.fail });
  record.runtime = runtime;
  assert.equal((await recap({ id: 'retry' })).text, '恢复');
  await keepAlive;
});
