import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createSessionTaskService } from '../src/session-task-service.mjs';

test('quit retries an unconfirmed shell and restores only confirmed stops in the owning session', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY); INSERT INTO sessions VALUES ('chat')");
  const notifications = [];
  const options = { db, onTaskStopped: (_, id) => notifications.push(id) };
  const service = createSessionTaskService(options);
  let attempts = 0;
  const shell = {
    id: 'shell', toolUseId: 'call', type: 'local_bash', status: 'running',
    shellCommand: { stopForShutdown() {
      if (++attempts === 1) throw new Error('still running');
      return true;
    } },
  };
  const tasks = { shell, finished: {
    ...shell, id: 'finished', status: 'completed', shellCommand: { stopForShutdown: () => false },
  } };
  const record = { id: 'chat', runtime: { getAppState: () => ({ tasks }) } };
  await service.stopShellsForShutdown({ ...record, agentMode: 'remote-direct' });
  assert.equal(attempts, 0);

  await assert.rejects(service.stopShellsForShutdown(record), /still running/);
  assert.deepEqual(notifications, []);
  // The shell can exit before its last child. Keep the original handle for verification.
  delete tasks.shell;
  await service.stopShellsForShutdown(record);
  assert.equal(attempts, 2);
  assert.deepEqual(notifications, ['shell']);

  const restored = createSessionTaskService(options);
  const [stop] = restored.snapshotBackgroundTasks({ id: 'chat' });
  assert.equal(stop.id, 'shell');
  assert.equal(stop.toolUseId, 'call');
  assert.equal(stop.stopReason, 'client-quit');
  assert.ok(stop.endTime > 0);
  assert.equal(restored.snapshotBackgroundTasks({ id: 'chat' }).length, 1);
  assert.deepEqual(restored.snapshotBackgroundTasks({ id: 'other' }), []);
  db.exec("DELETE FROM sessions WHERE id = 'chat'");
  assert.deepEqual(restored.snapshotBackgroundTasks({ id: 'chat' }), []);
});

test('a negative shutdown result retains the original command for verification', async () => {
  let confirmed = false;
  const notifications = [];
  const service = createSessionTaskService({ onTaskStopped: (_, id) => notifications.push(id) });
  const tasks = { a: { type: 'local_bash', status: 'running', id: 'a',
    shellCommand: { stopForShutdown: () => confirmed } } };
  const record = { id: 'chat', runtime: { getAppState: () => ({ tasks }) } };
  await assert.rejects(service.stopShellsForShutdown(record), /未能确认/);
  assert.deepEqual(notifications, []);
  delete tasks.a;
  confirmed = true;
  await service.stopShellsForShutdown(record);
  assert.deepEqual(notifications, ['a']);
});

test('desktop quit preserves a session shell and explicit deletion verifies the recovered unit', async () => {
  const notifications = [];
  const row = { id: 'download', sessionId: 'chat', agentId: 'root', isBackgrounded: true,
    instanceId: 'host', version: 1, status: 'running', confirmed: false };
  const tasks = { download: { type: 'local_bash', id: row.id, status: 'running', isBackgrounded: true,
    shellCommand: { managed: { row }, stopForShutdown() { assert.fail('Session shell interrupted on desktop quit'); } } } };
  const service = createSessionTaskService({ onTaskStopped: (_, id) => notifications.push(id) });
  await service.stopShellsForShutdown({ id: 'chat', runtime: { getAppState: () => ({ tasks }) } });
  const reopened = { id: 'chat' };
  let online = false;
  let attempts = 0;
  const afterRestart = createSessionTaskService({
    onTaskStopped: (_, id) => notifications.push(id),
    shellTransport: async (session, operation, target) => {
      assert.equal(session, row.sessionId);
      if (!online) throw new Error('offline');
      if (operation === 'list') return { instanceId: 'host', version: row.version, tasks: [{ ...row }] };
      assert.equal(operation, 'stop');
      assert.deepEqual(target, { id: 'download', agentId: 'root', instanceId: 'host' });
      if (++attempts === 1) return { ...row, status: 'stop_failed', error: 'denied' };
      Object.assign(row, { version: 2, status: 'stopped', confirmed: true, endTime: Date.now() });
      return row;
    },
  });
  const remove = () => afterRestart.stopShellsForShutdown(reopened, { remember: false });
  await assert.rejects(remove(), /无法确认/);
  online = true;
  await assert.rejects(remove(), /denied/);
  assert.deepEqual(notifications, []);
  await remove();
  await remove();
  assert.equal(attempts, 2);
  assert.deepEqual(notifications, ['download']);
  assert.equal(afterRestart.snapshotBackgroundTasks(reopened)[0].status, 'killed');
});
