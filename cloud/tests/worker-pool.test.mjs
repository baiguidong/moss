import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EnvironmentStore } from '../store.mjs';
import { WorkerPool } from '../worker-pool.mjs';

test('placement survives simultaneous logins, drain, offline nodes and controller restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moss-pool-'));
  let store = new EnvironmentStore(dir, { maxUsers: 1 });
  store.acquire();
  t.after(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  let pool = new WorkerPool(store, dir, {});
  const user = (id) => ({ organization: { id: 'org' }, user: { id } });
  assert.equal(await pool.place(user('old')), null);
  store.db.prepare('INSERT INTO workers VALUES(?,?,?,?,?)').run('w1', 'https://w1', 'CA', 1, 1);
  pool.json = async () => ({ body: { ok: true, protocol: 1, capacity: 20 } });
  const nodes = await Promise.all(Array.from({ length: 8 }, () => pool.place(user('new'))));
  assert.ok(nodes.every((node) => node.id === 'w1'));
  assert.equal(pool.nodes()[0].assigned, 1);
  await assert.rejects(pool.place(user('full')), /配额/);
  pool.configure('w1', 4, false);
  assert.equal((await pool.place(user('new'))).id, 'w1');
  await assert.rejects(pool.place(user('drained')), /配额/);
  pool.configure('w1', 4, true);
  pool.json = async () => {
    throw new Error('offline');
  };
  await assert.rejects(pool.place(user('offline')), /配额/);
  store.close();
  store = new EnvironmentStore(dir);
  store.acquire();
  pool = new WorkerPool(store, dir, {});
  assert.equal((await pool.place(user('new'))).id, 'w1');
  assert.equal(await pool.place(user('old')), null);
});
