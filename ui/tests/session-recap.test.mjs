import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createSessionRecap, preserveSessionRecaps } from '../src/session-recap.mjs';

const minute = 60_000;
const user = uuid => ({ type: 'user', uuid, message: { content: uuid } });

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const runtime = { recapCacheExpiresAt: Date.now() + 60 * minute,
    recap: t.mock.fn(async () => ({ text: '等待批准', turns: 1 })) };
  const record = { runtime, history: [user('a'), { type: 'assistant', uuid: 'reply' }], updatedAt: 1000 };
  const publish = t.mock.fn();
  const recap = createSessionRecap({ getSessionRecord: () => record, getRuntime: () => runtime,
    enabled: () => !record.disabled, blocked: () => record.blocked, publish });
  return { record, runtime, recap, publish };
}

test('a completed turn gets one background recap at 30 minutes without loading a runtime', async t => {
  const { record, runtime, recap, publish } = fixture(t);
  recap.schedule(record);
  t.mock.timers.tick(30 * minute - 1);
  assert.equal(runtime.recap.mock.callCount(), 0);
  t.mock.timers.tick(1);
  await delay(0);
  assert.equal(record.history.at(-1).subtype, 'away_summary');
  assert.equal(record.history.at(-1).recapTurnId, 'a');
  assert.equal(record.updatedAt, 1000);
  assert.equal(publish.mock.callCount(), 1);
  runtime.recapCacheExpiresAt += 60 * minute;
  recap.schedule(record);
  t.mock.timers.tick(30 * minute);
  await delay(0);
  assert.equal(runtime.recap.mock.callCount(), 1);
});

test('skip expired, cold, busy and superseded sessions without restoring the runtime', async t => {
  const { record, runtime, recap } = fixture(t);
  for (const patch of [{ disabled: true }, { deleted: true }, { busy: true }, { blocked: true },
    { pendingPlanApproval: {} }, { runtime: null }, { history: [user('b')] }]) {
    runtime.recapCacheExpiresAt = Date.now() + 60 * minute;
    const before = { ...record };
    recap.schedule(record);
    Object.assign(record, patch);
    t.mock.timers.tick(30 * minute);
    await delay(0);
    assert.equal(runtime.recap.mock.callCount(), 0, Object.keys(patch)[0]);
    for (const key of Object.keys(patch)) record[key] = before[key];
  }
  for (const ttl of [0, 5, 60]) {
    runtime.recapCacheExpiresAt = Date.now() + ttl * minute;
    recap.schedule(record);
    t.mock.timers.tick(61 * minute);
    await delay(0);
  }
  assert.equal(runtime.recap.mock.callCount(), 0);
});

test('new work interrupts both scheduled and in-flight recaps', async t => {
  const { record, runtime, recap, publish } = fixture(t);
  recap.schedule(record);
  recap.interrupt(record);
  t.mock.timers.tick(30 * minute);
  await delay(0);
  assert.equal(runtime.recap.mock.callCount(), 0);
  runtime.recapCacheExpiresAt += 60 * minute;
  recap.schedule(record);
  t.mock.timers.tick(30 * minute);
  await Promise.resolve();
  recap.interrupt(record);
  await delay(0);
  assert.equal(runtime.recap.mock.calls[0].arguments[0].aborted, true);
  assert.equal(publish.mock.callCount(), 0);
});

test('manual refresh replaces the recap, dismissal survives reload and rewind drops removed turns', async t => {
  const { record, recap } = fixture(t);
  const source = record.history.slice();
  await recap({ id: 'first' });
  await recap({ id: 'refresh', refresh: true });
  assert.equal(record.history.length, 3);
  await recap({ id: record.history.at(-1).uuid, dismiss: true });
  const second = user('b');
  record.history.push(second);
  await recap({ id: 'second' });
  const restored = preserveSessionRecaps(structuredClone(record.history), [...source, second]);
  assert.equal(restored[2].dismissed, true);
  assert.equal(restored[4].recapTurnId, 'b');
  assert.deepEqual(preserveSessionRecaps(restored, source), restored.slice(0, 3));
});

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
