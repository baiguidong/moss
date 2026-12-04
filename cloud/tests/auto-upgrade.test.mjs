import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { AutoUpgrade } from '../auto-upgrade.mjs';

const target = { image: 'sha256:' + '2'.repeat(64), ref: 'registry.example/moss:0.2.0' };
function fixture(t) {
  let time = 0;
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const row = { id: 'env', containerId: 'original', state: 'ready', desiredState: 'running', version: '0.1.0' };
  const host = { version: row.version, maintenance: false, blockers: [] };
  const store = { db, all: () => [{ ...row }], update: (_, patch) => Object.assign(row, patch) };
  const docker = { image: async () => ({ Id: target.image, Os: 'linux', Config: { Labels: {
    'org.opencontainers.image.version': '0.2.0', 'io.moss.web.runtime': 'test', 'io.moss.web.data-schema': '1' } } }) };
  const computers = { store, docker, image: target.ref, locks: new Map(), control: async () => host };
  const start = () => new AutoUpgrade(computers, { now: () => time, idleMs: 1000, offline: true });
  const auto = start();
  auto.setTarget(target);
  return { auto, host, row, computers, start, advance: ms => { time += ms; } };
}

test('activity, final admission fence and task blockers defer automatic upgrades without a deadline', async t => {
  const { auto, host, row, computers, advance } = fixture(t);
  let calls = 0;
  computers.upgrade = async (id, image, guard) => {
    calls++;
    assert.equal(image, target.image);
    assert.equal(guard.eligible(host), true);
    assert.throws(() => auto.enter(id, new EventEmitter()), /更新/);
    host.version = row.version = '0.2.0';
  };
  const socket = new EventEmitter();
  auto.enter(row.id, socket);
  advance(86400000);
  await auto.run();
  assert.match(row.autoUpgrade.reason, /连接/);
  socket.emit('close');
  advance(1200);
  host.blockers.push('正在运行的任务');
  await auto.run();
  assert.match(row.autoUpgrade.reason, /正在运行/);
  host.blockers = [];
  advance(999);
  await auto.run();
  assert.equal(calls, 0);
  advance(1);
  await Promise.all([auto.run(), auto.run()]);
  await auto.run();
  assert.equal(calls, 1);
  assert.equal(row.autoUpgrade.status, 'current');
});

test('offline target, stop, rollback and worker restart preserve desired state', async t => {
  const { auto, row, host, computers, advance, start } = fixture(t);
  const inspect = computers.docker.image;
  computers.docker.image = async () => { throw Object.assign(new Error('missing'), { status: 404 }); };
  computers.docker.pull = () => assert.fail('offline pull');
  await assert.rejects(auto.run(), /missing/);
  assert.match(row.autoUpgrade.reason, /目标镜像/);
  computers.docker.image = inspect;
  row.desiredState = 'stopped';
  await auto.run();
  row.desiredState = 'running';
  let attempts = 0;
  computers.upgrade = async () => { attempts++; throw Object.assign(new Error('rolled back'), { pauseAutomatic: true }); };
  advance(2000);
  await auto.run();
  assert.equal(row.autoUpgrade.status, 'paused');
  const restarted = start();
  assert.equal(restarted.target.image, target.image);
  advance(2000);
  await restarted.run();
  assert.equal(attempts, 1);
  host.version = '0.2.0';
  await restarted.run();
  assert.equal(row.autoUpgrade.status, 'current');
  host.version = '0.3.0';
  await restarted.run();
  assert.equal(attempts, 1);
});

test('a target change during the host probe cancels the stale release', async t => {
  const { auto, computers, host, advance } = fixture(t);
  advance(2000);
  computers.control = async () => {
    auto.setTarget({ ...target, image: 'sha256:' + '3'.repeat(64) });
    return host;
  };
  computers.upgrade = () => assert.fail('obsolete release');
  await auto.run();
});
