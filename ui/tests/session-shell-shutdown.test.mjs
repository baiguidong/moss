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
    ...shell, id: 'finished', shellCommand: { stopForShutdown: () => false },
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
