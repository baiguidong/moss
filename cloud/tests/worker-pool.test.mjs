import test from 'node:test';
import { execFileSync } from 'node:child_process';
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
  await assert.rejects(pool.place(user('old')), /配额/);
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
  await assert.rejects(pool.place(user('old')), /配额/);
});

test('join tickets expire and reserve one worker across concurrent redemption and retries', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moss-join-'));
  const store = new EnvironmentStore(dir);
  store.acquire();
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const cert = path.join(dir, 'server.crt');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256',
    '-nodes', '-days', '1', '-subj', '/CN=test', '-addext', 'subjectAltName=IP:127.0.0.1',
    '-keyout', path.join(dir, 'server.key'), '-out', cert], { stdio: 'ignore' });
  const pool = new WorkerPool(store, dir, { MOSS_WEB_ORIGIN: 'https://controller.test', MOSS_WORKER_CONTROL_CERT: cert });
  const issue = () => JSON.parse(Buffer.from(pool.issueTicket().ticket, 'base64url'));
  const worker = { id: 'test', endpoint: 'https://127.0.0.1:9443', ca: fs.readFileSync(cert, 'utf8'), code: 'ab'.repeat(32) };
  const expired = issue();
  store.db.exec('UPDATE worker_join_tickets SET expires=0');
  await assert.rejects(pool.redeem(expired.secret, worker), { status: 403 });
  const { secret } = issue();
  let finish;
  let calls = 0;
  pool.json = () => {
    calls++;
    return new Promise(resolve => { finish = resolve; });
  };
  const pending = pool.redeem(secret, worker);
  await assert.rejects(pool.redeem(secret, { ...worker, id: 'second' }), { status: 403 });
  finish();
  assert.equal((await pending).capacity, 20);
  pool.configure(worker.id, 4, false);
  await pool.redeem(secret, worker);
  assert.equal(calls, 1);
  assert.equal(pool.get(worker.id).capacity, 4);
  assert.equal(pool.get(worker.id).accepting, 0);
  await assert.rejects(pool.redeem(secret, { ...worker, id: 'second' }), { status: 403 });
});

test('router uses only registered workers even with stale local records', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moss-router-'));
  const store = new EnvironmentStore(dir, { maxUsers: 2 });
  store.acquire();
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const pool = new WorkerPool(store, dir, {});
  const legacy = { user: { id: 'legacy' } };
  store.ensure(legacy);
  await assert.rejects(pool.place(legacy), /配额/);
  assert.deepEqual(await pool.status(), []);
  pool.credentials();
  pool.registerLocal(path.join(dir, 'worker-client.crt'), dir);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'controller.crt')), pool.credentials().cert);
  pool.json = async () => ({ body: { protocol: 1, capacity: 2 } });
  const placements = await Promise.all(Array.from({ length: 4 }, () => pool.place(legacy)));
  assert.ok(placements.every(n => n.endpoint === 'https://cloud-worker:9443'));
  pool.configure('local', 6, false);
  pool.registerLocal(path.join(dir, 'worker-client.crt'), dir);
  assert.deepEqual(pool.nodes().map(n => [n.assigned,n.accepting,n.capacity]), [[1,0,6]]);
  assert.equal((await pool.status()).length, 1);
  store.db.prepare('INSERT INTO workers VALUES(?,?,?,?,?)').run('remote', 'https://remote', 'CA', 2, 1);
  assert.equal((await pool.place({ user: { id: 'new' } })).id, 'remote');
  pool.json = async () => { throw new Error('offline'); };
  assert.equal((await pool.place(legacy)).id, 'local');
  await assert.rejects(pool.place({ user: { id: 'other' } }), /配额/);
});
