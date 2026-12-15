import assert from 'node:assert/strict';
import test from 'node:test';
import { createQueuedDelivery } from '../src/session-queued-delivery.mjs';
import { createSessionSendCancellation } from '../src/session-send-cancellation.mjs';
import { runInKeyedQueue } from '../src/shared/keyed-queue.mjs';

const item = (clientMessageId, extra = {}) => ({ sessionId: 'one', clientMessageId, prompt: '相同的文本', mode: 'chat', ...extra });
function fixture() {
  const queue = new Map();
  const sends = createSessionSendCancellation();
  const calls = [];
  let yields = 0;
  const record = { id: 'one', workspace: '/work', busy: true, agentMode: 'local', history: [], activeInputTurnId: 'turn',
    queuedHandoff: new AbortController() };
  record.queuedHandoff.signal.addEventListener('abort', () => yields++);
  const deliver = createQueuedDelivery({
    getRecord: () => record, blocked: record => record.pendingQuestion,
    schedule: (id, operation) => sends.run(id, (signal, accept) => runInKeyedQueue(queue, id, () => operation(signal, accept))),
    send: async (_event, last, options) => {
      options.onAccepted();
      const inputs = [...options.precedingInputs, last];
      calls.push(inputs);
      record.history.push(...inputs.map(({ clientMessageId }) => ({ type: 'user', clientMessageId })));
      return { ok: true };
    },
  });
  const entries = [item('a'), item('b')];
  const submit = (items = entries, payload = {}) => deliver(null, { sessionId: 'one', targetId: items.at(-1).clientMessageId,
    turnId: 'turn', workspace: '/work', items, ...payload });
  return { record, submit, sends, calls, queue, yields: () => yields };
}

test('accepts the original prefix once, retaining independent IDs even when text matches', async () => {
  const f = fixture();
  const first = f.submit();
  assert.equal((await f.submit()).status, 'nothing_waiting');
  assert.equal((await first).status, 'finished');
  assert.equal((await f.submit()).status, 'nothing_waiting');
  assert.deepEqual(f.calls.map(group => group.map(e => e.clientMessageId)), [['a', 'b']]);
  assert.equal(f.yields(), 1);
});

test('groups adjacent plain boss messages without crossing mode changes or commands', async () => {
  const f = fixture();
  const boss = (id, prompt = id) => item(id, { mode: 'boss', prompt });
  await f.submit([item('a'), boss('b'), boss('c'), boss('d', '/help'), boss('e'), item('f')]);
  assert.deepEqual(f.calls.map(group => group.map(e => e.clientMessageId)), [['a'], ['b', 'c'], ['d'], ['e'], ['f']]);
});

test('respects session, workspace, capability, target and confirmation before interrupting', async () => {
  const f = fixture();
  await assert.rejects(f.submit(undefined, { workspace: '/other' }), /工作区/);
  await assert.rejects(f.submit([item('a', { sessionId: 'other' })]), /队列/);
  await assert.rejects(f.submit([item('a'), item('a')]), /队列/);
  await assert.rejects(f.submit(undefined, { targetId: 'absent' }), /队列/);
  assert.equal((await f.submit(undefined, { turnId: 'stale' })).status, 'nothing_waiting');
  f.record.pendingQuestion = true;
  assert.equal((await f.submit()).status, 'blocked');
  f.record.pendingQuestion = false;
  f.record.stoppedInputTurnId = 'turn';
  assert.equal((await f.submit()).status, 'nothing_waiting');
  delete f.record.stoppedInputTurnId;
  delete f.record.queuedHandoff;
  assert.equal((await f.submit()).status, 'nothing_waiting');
  assert.equal(f.yields(), 0);
});

test('rechecks the workspace and decisions after a deferred handoff; Stop cancels registered delivery', async () => {
  for (const change of ['stop', 'workspace', 'question']) {
    const f = fixture();
    const gate = Promise.withResolvers();
    f.queue.set('one', gate.promise);
    const delivery = f.submit();
    if (change === 'stop') f.sends.abort('one');
    if (change === 'workspace') f.record.workspace = '/changed';
    if (change === 'question') f.record.pendingQuestion = true;
    gate.resolve();
    await assert.rejects(delivery);
    assert.equal(f.calls.length, 0);
  }
});

test('preserves per-item resources and skips already received IDs on retry', async () => {
  const f = fixture();
  f.record.history.push({ type: 'user', clientMessageId: 'a' });
  const attachment = item('file', { files: ['/work/report'], skills: [{ name: 'editing' }], appContext: { providerId: 'app', intent: 'read' } });
  const agent = item('agent', { agentType: 'reviewer', mode: 'boss' });
  await f.submit([item('a'), item('b'), attachment, agent, item('c'), item('d')]);
  assert.deepEqual(f.calls, [[item('b')], [attachment], [agent], [item('c'), item('d')]]);
});
