import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { createMarketplaceDownloads } from '../../ui/src/apps/marketplace-downloads.mjs';
import { createMarketNotices } from '../../ui/src/apps/market-notices.mjs';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import test from 'node:test';
import Ajv from 'ajv/dist/2020.js';
import { createHostdClient } from '../../ui/src/resource-monitor/hostd-client.mjs';
import { buildHostd } from '../../ui/scripts/build-hostd.mjs';

const clientUrl = new URL('../../ui/src/resource-monitor/hostd-client.mjs', import.meta.url).href;
const contract = JSON.parse(await fs.readFile(new URL('openapi.json', import.meta.url), 'utf8'));
const validator = new Ajv().addKeyword("components");
validator.addSchema({ $id: 'urn:moss:hostd', components: contract.components }, 'urn:moss:hostd');

function verify(route, body) {
  const schema = contract.paths[route].get.responses['200'].content['application/json'].schema;
  const validate = validator.getSchema('urn:moss:hostd' + schema.$ref);
  assert.ok(validate(body), JSON.stringify(validate.errors));
}

test('managed shells retain orphaned writers, isolate sessions and confirm a single stop', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-shell-'));
  const options = { home, executable: buildHostd({ directory: path.join(home, 'bin') }), idle: '10s' };
  const client = createHostdClient(options);
  const health = await client.health();
  const started = [];
  t.after(async () => {
    for (const [owner, task] of started) {
      await client.shells(owner, 'stop', { id: task.id, instanceId: task.instanceId }).catch(() => {});
    }
    try { process.kill(health.pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 10 });
  });
  assert.ok(health.capabilities.includes('managedShells'));
  const writer = 'let ticks = 0; const timer = setInterval(() => { require("node:fs").appendFileSync(process.argv[1], "x"); if (++ticks > 200) clearInterval(timer) }, 40)';
  // On Windows libuv kills non-detached children when the parent exits.
  // A detached writer still belongs to hostd's job. On Unix it must stay
  // in the parent's process group so hostd can stop the entire group.
  const root = `const child = require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(writer)}, process.argv[1]], {
    stdio: "ignore", windowsHide: true, detached: process.platform === "win32"
  }); child.unref()`;
  const size = id => fs.stat(path.join(home, id)).then(stat => stat.size, () => 0);
  for (const id of ['first', 'second']) {
    const spec = {
      id, requestId: id, agentId: 'root', description: 'Slow writer', isBackgrounded: true,
      binary: process.execPath, args: ['-e', root, path.join(home, id)], cwd: home,
      outputPath: path.join(home, id + '.output'), env: { SystemRoot: process.env.SystemRoot },
      fingerprint: createHash('sha256').update(root).digest('hex'), timeoutMs: 15000, maxOutputBytes: 50000,
    };
    const { task } = await client.shells(id, 'start', spec);
    started.push([id, task]);
    if (process.platform === 'win32') assert.equal(task.unit, 'windows-job');
    else assert.ok(['process-group', 'cgroup-v2'].includes(task.unit));
    assert.equal((await client.shells(id, 'start', spec)).disposition, 'replay');
  }
  const deadline = Date.now() + 6000;
  while (await size('first') < 3 || await size('second') < 3) {
    if (Date.now() >= deadline) {
      const writers = [];
      for (const [id] of started) {
        const { tasks } = await client.shells(id, 'list', { history: true });
        const { status, exitCode, signal } = tasks.find(task => task.id === id) || {};
        const output = await fs.readFile(path.join(home, id + '.output'), 'utf8').catch(() => '');
        writers.push({ id, status, exitCode, signal, bytes: await size(id), error: output.match(/\b(?:ERR_[A-Z_]+|E[A-Z]{2,}|\w+Error)\b/)?.[0] });
      }
      assert.fail('writers never started: ' + JSON.stringify(writers));
    }
    await delay(40);
  }
  const reopened = createHostdClient(options);
  const view = await reopened.shells('first', 'list', { history: true });
  const valid = validator.getSchema('urn:moss:hostd#/components/schemas/ShellSnapshot');
  assert.ok(valid(view), JSON.stringify(valid.errors));
  assert.deepEqual(view.tasks.map(task => [task.id, task.status]), [['first', 'running']]);
  const target = { id: 'first', instanceId: health.instanceId };
  await assert.rejects(reopened.shells('second', 'stop', target), { code: 'unknown_shell' });
  const stopped = await Promise.all([client, reopened].map(c => c.shells('first', 'stop', target)));
  assert.deepEqual(stopped[0], stopped[1]);
  assert.ok(stopped[0].confirmed && stopped[0].status === 'stopped');
  const a = await size('first');
  const b = await size('second');
  await delay(220);
  assert.equal(await size('first'), a);
  assert.ok(await size('second') > b);
});

test('market changes reach one desktop prompt and survive ignore, refresh and reopen', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'market-notices-'));
  const client = createHostdClient({ home: root, executable: buildHostd({ directory: path.join(root, 'bin') }), idle: '3s' });
  const health = await client.health();
  assert.ok(health.capabilities.includes('appMarketNotices'));
  const events = [];
  const win = { isFocused: () => true, isDestroyed: () => false, webContents: { send: (_, data) => events.push(data) } };
  const errors = [];
  const options = { client, home: root, getWindow: () => win, getOwner: () => 'desktop',
    indexUrl: 'https://example.com/index.json', getMarket: () => ({ cachedCatalog: () => null }),
    getInstalled: async () => [{ id: 'notes', currentVersion: '1.0.0' }], log: error => errors.push(error) };
  const notices = createMarketNotices(options);
  t.after(async () => {
    notices.stop();
    try { process.kill(health.pid); } catch {}
    await fs.rm(root, { recursive: true, force: true, maxRetries: 10 });
  });
  notices.start();
  notices.list();
  const apps = ['notes', 'calendar'].map(appId => ({ appId, targetVersion: '1.1.0', compatible: true, displayName: appId }));
  const catalog = { catalogId: 'test', generatedAt: 1, apps };
  await notices.index(catalog, { ...catalog, apps: apps.slice(0, 1) });
  const initial = notices.list();
  assert.deepEqual(initial.notices.map(item => item.kind), ['update', 'new']);
  assert.deepEqual(events.filter(item => item.prompt).map(item => item.prompt.length), [2]);
  await notices.action({ mode: 'viewed', events: initial.notices.map(item => item.eventId) });
  assert.deepEqual(notices.list().notices.map(item => item.kind), ['update']);
  await notices.action({ mode: 'ignore', events: [initial.notices[0].eventId] });
  notices.stop();
  const reopened = createMarketNotices(options);
  reopened.list();
  await reopened.index(catalog, null);
  assert.equal(reopened.list().notices.length, 0);
  apps[0].targetVersion = '1.2.0';
  await reopened.index(catalog, null);
  assert.deepEqual(reopened.list().notices.map(item => item.targetVersion), ['1.2.0']);
  assert.deepEqual(events.filter(item => item.prompt).map(item => item.prompt.length), [2, 1]);
  assert.deepEqual(errors, []);
});

test('independent Hosts reuse the lock, recover after a crash and expire after last use', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hostd-'));
  const home = path.join(root, 'long-profile-name-'.repeat(5));
  const executable = buildHostd({ directory: path.join(root, 'bin') });
  const options = { home, executable, idle: '3s' };
  const pids = new Set();
  t.after(async () => {
    for (const pid of pids) { try { process.kill(pid); } catch {} }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  // Each simulated Host starts in its own OS process, connects, then quits.
  const query = `import {createHostdClient} from ${JSON.stringify(clientUrl)};
    console.log(JSON.stringify(await createHostdClient(JSON.parse(process.argv[1])).health()));`;
  const probe = async () => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', query, JSON.stringify(options)]);
    const health = JSON.parse(stdout);
    pids.add(health.pid);
    return health;
  };
  const [first, second] = await Promise.all([probe(), probe()]);
  assert.deepEqual(first, second);
  verify('/v1/health', first);
  const client = createHostdClient(options);
  assert.equal((await client.inspectProcesses([{ pid: process.pid }]))[0].state, 'alive');
  assert.deepEqual(await client.inspectProcesses([]), []);
  await client.track([]);
  // Keep the UI closed throughout warm-up. Both samples must already exist.
  await delay(1700);
  const sample = await client.snapshot(0);
  assert.ok(sample.history.length > 0);
  assert.ok(sample.processes.find(p => p.pid === process.pid).cpuPercent !== null);
  assert.ok(!sample.processes.some(p => p.pid === process.ppid));
  verify('/v1/resources/snapshot', sample);
  assert.equal(sample.instanceId, first.instanceId);
  const current = sample.processes.find(p => p.pid === process.pid);
  assert.equal(current.ppid, process.ppid);
  assert.ok(current.started && current.memoryBytes > 0 && current.cpuSeconds >= 0 && current.cpuSeconds !== null);
  const other = createHostdClient({ ...options, home: path.join(root, 'other') });
  const isolated = await other.health();
  pids.add(isolated.pid);
  assert.notEqual(isolated.pid, first.pid);

  process.kill(first.pid, 'SIGKILL');
  // Wait until death, without letting the client discover a replacement.
  for (let i = 0; i < 100; i++) {
    try { process.kill(first.pid, 0); } catch { break; }
    await delay(20);
  }
  pids.delete(first.pid);
  const recovered = await client.snapshot();
  assert.notEqual(recovered.instanceId, sample.instanceId);
  const next = await client.health();
  pids.add(next.pid);
  assert.equal(next.instanceId, recovered.instanceId);

  const endpoint = path.join(home, 'hostd', 'endpoint');
  const deadline = Date.now() + 8000;
  while (await fs.stat(endpoint).then(() => true, () => false)) {
    assert.ok(Date.now() < deadline, 'service did not exit when idle');
    await delay(100);
  }
  assert.ok((await fs.stat(path.join(home, 'hostd', 'service.lock'))).isFile());
  pids.clear();
});

test('market downloads survive Host exit, reconcile on reopen, and recover after collector death', { timeout: 45_000 }, async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'hostd-jobs-'));
  const executable = buildHostd({ directory: path.join(home, 'bin') });
  const options = { executable, home, idle: '2s' };
  const client = createHostdClient(options);
  const hash = data => createHash('sha256').update(data).digest('hex');
  const owner = hash('local-owner');
  const content = Buffer.from('verified background download');
  const responses = [];
  const server = http.createServer((_req, res) => {
    responses.push(res);
    res.writeHead(200, { 'Content-Length': content.length });
    res.write(content.subarray(0, 1));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const health = await client.health();
  const pids = new Set([health.pid]);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    for (const pid of pids) { try { process.kill(pid); } catch {} }
    await fs.rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/market.zip';
  const artifact = { downloadUrl: url, size: content.length, sha256: hash(content) };
  const input = { appId: 'demo', version: '1.2', artifact, destination: path.join(home, 'installed.zip') };
  const catalog = url + '/index';
  const marketplaceUrl = new URL('../../ui/src/apps/marketplace-downloads.mjs', import.meta.url).href;
  // A separate Host exits while its transfer is still in flight. No Host renews its lease.
  const program = `import {createHostdClient} from ${JSON.stringify(clientUrl)};
    import {createMarketplaceDownloads} from ${JSON.stringify(marketplaceUrl)};
    const {options,input,catalog}=JSON.parse(process.argv[1]);
    const downloads=createMarketplaceDownloads({client:createHostdClient(options),home:options.home,catalog,getOwner:()=>'local-owner'});
    await downloads.acquire({...input,onStatus:status=>{if(status.receivedBytes>0) process.exit(0)}});`;
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e', program, JSON.stringify({ options, input, catalog })]);
  assert.equal(responses.length, 1);
  await delay(2500);
  assert.equal((await client.health()).instanceId, health.instanceId);
  const [running] = await client.jobs(owner);
  verify('/v1/jobs/{id}', running);
  assert.equal(running.state, 'running');
  assert.deepEqual(await client.jobs(hash('other-owner')), []);
  await assert.rejects(client.cancel(hash('other-owner'), running.jobId), { code: 'unknown_job' });
  responses[0].end(content.subarray(1));
  const eventually = async get => {
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) { const value = await get(); if (value) return value; await delay(30); }
    assert.fail('timed out waiting for job state');
  };
  await eventually(async () => (await client.job(owner, running.jobId)).state === 'succeeded');
  const downloads = createMarketplaceDownloads({ client, home, catalog, getOwner: () => 'local-owner' });
  const tag = downloads.tagFor(input.appId, input.version, artifact);
  assert.equal((await downloads.statuses()).get(tag).state, 'succeeded');
  const release = await downloads.acquire({ ...input, onStatus() {} });
  assert.equal(responses.length, 1);
  assert.deepEqual(await fs.readFile(input.destination), content);
  await release();
  assert.deepEqual(await client.jobs(owner), []);

  const spec = { kind: 'download', tag, requestKey: hash('retryable'), size: content.length, sha256: hash(content), url };
  const [a, b] = await Promise.all([client.submit(owner, spec), client.submit(owner, spec)]);
  assert.equal(a.jobId, b.jobId);
  await assert.rejects(client.submit(owner, { ...spec, size: 1 }), { code: 'request_conflict' });
  await eventually(() => responses.length === 2);
  process.kill(health.pid, 'SIGKILL');
  await eventually(() => { try { process.kill(health.pid, 0); } catch { return true; } });
  pids.delete(health.pid);
  const next = await client.health();
  pids.add(next.pid);
  const interrupted = await client.job(owner, a.jobId);
  assert.equal(interrupted.errorCode, 'interrupted');
  assert.ok(interrupted.revision > a.revision);
  await assert.rejects(fs.stat(path.join(home, 'hostd/jobs', a.jobId + '.part')), { code: 'ENOENT' });
  const retry = downloads.acquire({ ...input, onStatus() {} });
  await eventually(() => responses.length === 3);
  responses[2].end(content.subarray(1));
  await (await retry)();

  const cancelJob = await client.submit(owner, { ...spec, requestKey: hash('cancel') });
  await client.cancel(owner, cancelJob.jobId);
  await eventually(async () => (await client.job(owner, cancelJob.jobId)).state === 'canceled');
  assert.equal((await client.cancel(owner, cancelJob.jobId)).state, 'canceled');
  const endpoint = path.join(home, 'hostd/endpoint');
  await eventually(async () => !await fs.stat(endpoint).then(() => true, () => false));
  pids.delete(next.pid);
});

test('native inspection matches legacy lease identities and marker checks',
  { timeout: 90_000 }, async t => {
    const { spawn } = await import('node:child_process');
    const { once } = await import('node:events');
    const { randomUUID } = await import('node:crypto');
    const { readProcessInfo, hasProcessMarker } = await import('../../packages/app-runtime/src/process/process-info.mjs');
    const { AppProcessLeases } = await import('../../packages/app-runtime/src/process/lease.mjs');
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-inspect-'));
    const executable = buildHostd({ directory: path.join(root, 'bin') });
    const client = createHostdClient({ executable, home: root, idle: '3s' });
    const id = randomUUID(), marker = '--moss-app-process=' + id;
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', marker], { stdio: 'ignore' });
    const exited = once(child, 'exit');
    await once(child, 'spawn');
    const pid = child.pid;
    t.after(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exited;
      await fs.rm(root, { recursive: true, force: true, maxRetries: 25, retryDelay: 100 });
    });
    const reference = new Map(await Promise.all([pid, process.pid].map(async id => [id, await readProcessInfo(id)])));
    const rows = await client.inspectProcesses([{ pid, marker }, { pid, marker: '--moss-app-process=' + randomUUID() }]);
    assert.equal(rows[0].state, 'alive');
    assert.equal(rows[0].started, reference.get(pid).started);
    assert.equal(rows[0].markerMatches, hasProcessMarker(reference.get(pid), marker));
    assert.equal(rows[0].markerMatches, true);
    assert.equal(rows[1].markerMatches, false);

    const directory = path.join(root, 'leases');
    const appId = 'test.lease', ownerKey = 'test-owner';
    const dir = path.join(directory, createHash('sha256').update(appId).digest('hex'));
    await fs.mkdir(dir, { recursive: true });
    const leases = new AppProcessLeases({ directory });
    const record = { schemaVersion: 1, appId, instanceId: 'default', id, marker, appOwner: { key: ownerKey },
      owner: { pid: process.pid, started: reference.get(process.pid).started } };
    const save = () => fs.writeFile(path.join(dir, id + '.json'), JSON.stringify(record));
    await save();
    await fs.writeFile(path.join(dir, id + '.child.json'), JSON.stringify({ pid, started: reference.get(pid).started }));
    const compare = async expected => {
      const old = await leases.listOccupants(ownerKey);
      const migrated = await leases.listOccupants(ownerKey, undefined, client.inspectProcesses);
      assert.deepEqual(migrated, old);
      assert.equal(migrated[0].state, expected);
    };
    await compare('owned');
    record.owner.started = '1';
    await save();
    await compare('orphan');
    child.kill();
    await exited;
    await compare('stale');
  });

test('lease display preserves the JS states for native batches and legacy fallback', async t => {
  const { randomUUID } = await import('node:crypto');
  const { AppProcessLeases } = await import('../../packages/app-runtime/src/process/lease.mjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-lease-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const leases = new AppProcessLeases({ directory: home });
  const ownerKey = 'owner', owner = { pid: process.pid, started: '638987654321000000' };
  const id = randomUUID(), marker = '--moss-app-process=' + id, appId = 'fixture.backend';
  const dir = path.join(home, createHash('sha256').update(appId).digest('hex'));
  const record = { id, appId, instanceId: 'one', marker, schemaVersion: 1, owner, appOwner: { key: ownerKey } };
  const child = { pid: process.pid, started: owner.started };
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, id + '.json'), JSON.stringify(record));
  await fs.writeFile(path.join(dir, id + '.child.json'), JSON.stringify(child));
  const inspectWith = (hostRow, childRow) => async queries => {
    assert.deepEqual(queries, [{ pid: owner.pid }, { pid: child.pid, marker }]);
    return [hostRow, childRow];
  };
  const alive = { ...owner, state: 'alive', markerMatches: false };
  const missing = { pid: owner.pid, state: 'missing', markerMatches: false };
  const denied = { ...missing, state: 'unavailable' };
  const reused = { ...alive, started: '638987654322000000' };
  const activeChild = { ...alive, markerMatches: true };
  for (const [hostRow, childRow, state, pid] of [
    [alive, activeChild, 'owned', child.pid], [reused, activeChild, 'orphan', child.pid],
    [missing, activeChild, 'orphan', child.pid], [alive, missing, 'stale', null],
    [alive, reused, 'owned', null], [alive, alive, 'owned', null],
  ]) {
    const [item] = await leases.listOccupants(ownerKey, undefined, inspectWith(hostRow, childRow));
    assert.equal(item.state, state);
    assert.equal(item.pid, pid);
  }
  for (const [hostRow, childRow] of [[denied, activeChild], [alive, denied]]) {
    assert.deepEqual(await leases.listOccupants(ownerKey, undefined, inspectWith(hostRow, childRow)), []);
  }
  const legacy = await leases.listOccupants(ownerKey);
  assert.deepEqual(await leases.listOccupants(ownerKey, undefined, async () => null), legacy);
  const ambiguous = { ...alive, started: '638987654321000100' };
  assert.deepEqual(await leases.listOccupants(ownerKey, undefined, inspectWith(ambiguous, activeChild)), legacy);
  assert.deepEqual(await leases.listOccupants(ownerKey, new Set([marker]), () => assert.fail('live lease queried')), []);
});

test('the desktop update entry point returns the same results through hostd and JS', async t => {
  const { createReleaseService } = await import('../../ui/src/update-release-service.mjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-release-'));
  const client = createHostdClient({ home, executable: buildHostd({ directory: path.join(home, 'bin') }), idle: '5s' });
  const { pid, capabilities } = await client.health();
  t.after(async () => {
    try { process.kill(pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  assert.ok(capabilities.includes('updateDiscovery'));
  const repo = 'baiguidong/moss', version = '1.10.0', tag = 'v' + version;
  const base = `https://github.com/${repo}/releases/download/${tag}/`;
  const sum = createHash('sha512').update('ok').digest();
  for (const [platform, arch, packageType, name, manifest] of [
    ['darwin', 'arm64', 'zip', 'Moss-1.10.0-arm64-mac.zip', 'latest-mac.yml'],
    ['win32', 'x64', 'nsis', 'Moss-Setup-1.10.0-x64.exe', 'latest.yml'],
    ['win32', 'arm64', 'portable', 'Moss-Portable-1.10.0-arm64.exe', 'SHA512SUMS'],
  ]) {
    const assets = [name, manifest].map(name => ({ name, size: 2, browser_download_url: base + name }));
    const batch = Array.from({ length: 29 }, () => ({ tag_name: 'v2.0.0', prerelease: true }));
    batch.push({ tag_name: tag, assets });
    const opts = { repo, currentVersion: '1.0.0', capabilities: { platform, arch, packageType }, fetchImpl: async url => {
      if (url.startsWith('https://api.github.com/')) {
        return Response.json(url.endsWith('page=1') ? batch : [{ tag_name: 'v1.2.0', body: '上一个版本' }]);
      }
      assert.equal(url, base + manifest);
      return new Response(packageType === 'portable' ? sum.toString('hex') + '  ' + name :
        `version: ${version}\nfiles:\n  - url: ${name}\n    size: 2\n    sha512: ${sum.toString('base64')}\nmossWindowsStage: 1\n`);
    } };
    const compare = async options => {
      const reference = await createReleaseService(options).check();
      const migrated = await createReleaseService({ ...options, hostdClient: client }).check();
      assert.deepEqual(migrated, reference);
    };
    await compare(opts);
    await compare({ ...opts, currentVersion: '1.10.0' });
    await compare({ ...opts, capabilities: { ...opts.capabilities, arch: 'other' } });
    await assert.rejects(createReleaseService({ ...opts, hostdClient: client, currentVersion: 'bad' }).check(), /版本号无效/);
    for (const [body,status,want] of [
      [{assets},200,false],[{assets:[]},200,true],[{draft:true},200,true],[{},200,false],[{},404,true],[{},503,false],
    ]) {
      const options = { ...opts, fetchImpl: async () => Response.json(body, { status }) };
      const candidate = { tag, asset: assets[0] };
      assert.equal(await createReleaseService(options).withdrawn(candidate), want);
      assert.equal(await createReleaseService({ ...options, hostdClient: client }).withdrawn(candidate), want);
    }
  }
});

test('desktop update schedule survives hostd restart, throttles resume and releases its timer on exit', { timeout: 30_000 }, async t => {
  const { startUpdateSchedule } = await import('../../ui/src/update-schedule.mjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-schedule-'));
  const client = createHostdClient({ home, executable: buildHostd({ directory: path.join(home, 'bin') }), idle: '2s' });
  const first = await client.health();
  const pids = new Set([first.pid]);
  let checks = 0;
  const inputs = [];
  const schedule = startUpdateSchedule({ client: {
    waitForUpdateCheck(input, signal) {
      inputs.push(input);
      return client.waitForUpdateCheck(input, signal);
    },
  }, check: async () => { checks++; }, onError() {} });
  t.after(async () => {
    schedule.stop();
    for (const pid of pids) { try { process.kill(pid); } catch {} }
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const until = async predicate => {
    const end = Date.now() + 12_000;
    while (!await predicate()) { assert.ok(Date.now() < end, 'timed out'); await delay(30); }
  };

  await until(() => checks === 1);
  assert.ok(Date.now() - inputs[0].startedAt >= 5000);
  assert.equal(inputs.length, 2);
  schedule.resume();
  await until(() => inputs.some(input => input.resumedAt));
  await delay(120);
  process.kill(first.pid, 'SIGKILL');
  await until(() => inputs.length >= 4);
  const next = await client.health();
  pids.delete(first.pid);
  pids.add(next.pid);
  assert.notEqual(next.instanceId, first.instanceId);
  assert.equal(inputs.at(-1).lastCheckAt, inputs[1].lastCheckAt);
  schedule.resume();
  await delay(250);
  assert.equal(checks, 1);
  schedule.stop();
  await until(async () => !await fs.stat(path.join(home, 'hostd/endpoint')).then(() => true, () => false));
  pids.delete(next.pid);
});

test('desktop JS and hostd reconstruct identical packages, ranges and cache files', { timeout: 45_000 }, async t => {
  const { createDownloadService } = await import('../../ui/src/update-download-service.mjs');
  const { gzipSync } = await import('node:zlib');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-update-transfer-'));
  const client = createHostdClient({ home: root, executable: buildHostd({ directory: path.join(root, 'bin') }), idle: '30s' });
  const { pid, capabilities } = await client.health();
  t.after(async () => {
    try { process.kill(pid); } catch {}
    await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  assert.ok(capabilities.includes('updateTransfer'));
  const map = checksums => gzipSync(JSON.stringify({ version: '2', files: [{ name: 'file', offset: 0, sizes: [4, 4, 4], checksums }] }));
  const bytes = Buffer.from('CCCCnew!AAAA');
  const name = 'Moss-1.2.3-arm64-mac.zip';
  const candidate = { id: 'a'.repeat(64), version: '1.2.3', asset: { name, size: bytes.length,
    sha512: createHash('sha512').update(bytes).digest('base64'), url: 'https://github.com/baiguidong/moss/releases/download/v1.2.3/' + name } };
  const baseFile = path.join(root, 'base-arm64.zip');
  await fs.writeFile(baseFile, 'AAAABBBBCCCC');
  const results = [];
  for (const engine of ['js', 'go']) {
    const directory = path.join(root, engine);
    const requests = [];
    let failure;
    let abort;
    const service = createDownloadService({ directory, baseFile, baseVersion: '1.0.0', hostdClient: engine === 'go' ? client : undefined,
      fetchImpl: async (url, { headers }) => {
        requests.push(headers.Range || url);
        if (url.endsWith('.blockmap')) {
          if (failure === 'badMap') return new Response('bad gzip');
          return new Response(map(url.includes('/v1.0.0/') ? ['A','B','C'] : ['C','N','A']));
        }
        if (failure === 'range') return new Response('new!');
        if (failure === 'abort') abort.abort();
        if (headers.Range) return new Response(failure === 'digest' ? 'oops' : 'new!', { status: 206, headers: { 'content-range': 'bytes 4-7/12' } });
        return new Response(bytes);
      } });
    let progress;
    const file = await service.download(candidate, { deltaOnly: true, onProgress: p => { progress = p; } });
    assert.deepEqual(await fs.readFile(file), bytes);
    assert.equal(progress.transferred, 4);
    const initial = requests.slice();
    await service.download(candidate);
    assert.deepEqual(requests, initial);
    await fs.writeFile(file, Buffer.alloc(bytes.length));
    await assert.rejects(service.verify(file, candidate.asset));
    await fs.unlink(file);
    for (failure of ['badMap','range','digest','abort']) {
      abort = new AbortController();
      await assert.rejects(service.download(candidate, { signal: abort.signal, deltaOnly: true }));
      assert.deepEqual(await fs.readdir(path.dirname(file)), []);
    }
    failure = undefined;
    await service.download(candidate, { full: true });
    assert.deepEqual(await fs.readFile(file), bytes);
    results.push(initial);
  }
  assert.deepEqual(results[0],results[1]);
  assert.equal(results[1].at(-1), 'bytes=4-7');
  // Exercise backpressure with more than a pipe/socket buffer. Cancel after
  // the first bytes are written, then retry in the same destination.
  const chunk = Buffer.alloc(64 * 1024, 0x61);
  const count = 256;
  const hash = createHash('sha512');
  for (let i = 0; i < count; i++) hash.update(chunk);
  const large = { ...candidate, asset: { ...candidate.asset, size: chunk.length * count, sha512: hash.digest('base64') } };
  const directory = path.join(root, 'stream');
  const stream = () => {
    let emitted = 0;
    return new Response(new ReadableStream({
      pull(controller) { controller.enqueue(chunk); if (++emitted === count) controller.close(); },
    }));
  };
  const service = createDownloadService({ directory, hostdClient: client, fetchImpl: stream });
  const abort = new AbortController();
  await assert.rejects(service.download(large, { full: true, signal: abort.signal, onProgress: () => abort.abort() }));
  assert.deepEqual(await fs.readdir(path.join(directory, candidate.id)), []);
  const file = await service.download(large, { full: true });
  assert.equal((await fs.stat(file)).size, large.asset.size);
  await service.verify(file, large.asset);
  let canceledStream = false;
  const stalled = createDownloadService({ directory: path.join(root, 'stall'), hostdClient: client, idleTimeout: 250,
    fetchImpl: async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(chunk); },
      cancel() { canceledStream = true; } })) });
  await assert.rejects(stalled.download(large, { full: true }));
  assert.equal(canceledStream, true);
  assert.deepEqual(await fs.readdir(path.join(root, 'stall', candidate.id)), []);
});

test('macOS stage receipts are interchangeable with JS across restart and reject an invalid bundle', { skip: process.platform !== 'darwin', timeout: 90_000 }, async t => {
  const { createMacUpdateService } = await import('../../ui/src/mac-update-service.mjs');
  const { fileURLToPath } = await import('node:url');
  const run = promisify(execFile);
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-stage-'));
  const installed = path.join(temp, 'Installed.app'), next = path.join(temp, 'source', 'Moss.app');
  const executable = path.join(installed, 'Contents/MacOS/Moss');
  const data = path.join(temp, 'profile');
  const id = 'b'.repeat(64), name = 'Moss-1.2.3-arm64-mac.zip';
  const zip = path.join(data, 'updates', id, name);
  await fs.mkdir(path.dirname(zip), { recursive: true });
  const host = buildHostd({ directory: path.join(installed, 'Contents/Resources/hostd') });
  const client = createHostdClient({ home: temp, executable: host, idle: '30s' });
  const pids = new Set();
  t.after(async () => {
    for (const pid of pids) { try { process.kill(pid); } catch {} }
    await fs.rm(temp, { recursive: true, force: true });
  });
  for (const bundle of [installed, next]) {
    const contents = path.join(bundle, 'Contents');
    await fs.mkdir(path.join(contents, 'MacOS'), {recursive:true});
    await fs.copyFile('/usr/bin/true', path.join(contents, 'MacOS/Moss'));
    await fs.writeFile(path.join(contents, 'Info.plist'), `<plist version="1.0"><dict>
      <key>CFBundleIdentifier</key><string>com.moss.ai</string><key>CFBundlePackageType</key><string>APPL</string>
      <key>CFBundleExecutable</key><string>Moss</string><key>CFBundleShortVersionString</key><string>1.2.3</string>
      </dict></plist>`);
    if (bundle === installed) {
      await fs.mkdir(path.join(contents, 'Helpers'));
      const source = fileURLToPath(new URL('../../ui/build/mac/update-helper.m', import.meta.url));
      await run('/usr/bin/clang', ['-fobjc-arc', '-framework', 'AppKit', source, '-o', path.join(contents, 'Helpers/MossUpdate')]);
    }
    await run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', bundle]);
  }
  await run('/usr/bin/ditto', ['-c', '-k', '--keepParent', next, zip]);
  const archive = await fs.readFile(zip);
  const candidate = { id, version: '1.2.3', asset: { name, size: archive.length, sha512: createHash('sha512').update(archive).digest('base64') } };
  const options = { executable, downloader: {}, logPath: path.join(data, 'update-install.log') };
  const legacy = createMacUpdateService(options);
  const migrated = () => createMacUpdateService({ ...options, hostdClient: client });
  const marker = path.join(data, 'mac-update-stage.json');
  const health = await client.health(); pids.add(health.pid);
  assert.ok(health.capabilities.includes('updateStage'));
  await legacy.stage(candidate, zip);
  const fromJS = await fs.readFile(marker, 'utf8');
  const go = migrated();
  assert.equal(await go.prepared(candidate), true);
  await go.stage(candidate, zip);
  assert.equal(await fs.readFile(marker, 'utf8'), fromJS);
  await go.discard();
  await go.stage(candidate, zip);
  assert.equal(await legacy.prepared(candidate), true);
  const receipt = JSON.parse(await fs.readFile(marker, 'utf8'));
  assert.match(receipt.directory, /\.moss-update-[A-Za-z0-9]{6}$/);
  assert.equal(receipt.cdhash, JSON.parse(fromJS).cdhash);
  process.kill(health.pid, 'SIGKILL');
  assert.equal(await migrated().prepared(candidate), true);
  pids.add((await client.health()).pid);
  await assert.rejects(go.stage({ ...candidate, version:'2.0.0' }, zip), { code: 'INVALID_UPDATE_BUNDLE' });
  assert.equal((await fs.readdir(temp)).some(n => n.startsWith('.moss-update-')), false);
  await assert.rejects(fs.stat(marker), { code:'ENOENT' });
});

test('desktop upgrade releases the old lock and acknowledges only the paired service', { timeout: 60_000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-handoff-'));
  const home = path.join(root, 'profile');
  const oldExe = buildHostd({ directory: path.join(root, 'old'), version: '1.2.3' });
  const newExe = buildHostd({ directory: path.join(root, 'new'), version: '1.2.4' });
  const connect = executable => createHostdClient({ home, executable, idle: '15s' });
  const pids = new Set();
  t.after(async () => {
    for (const pid of pids) { try { process.kill(pid); } catch {} }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const journal = () => fs.readFile(path.join(home, 'hostd/update-handoff.json'), 'utf8').then(JSON.parse);
  const old = connect(oldExe), next = connect(newExe), id = 'a'.repeat(64);
  const first = await old.health();
  pids.add(first.pid);
  await assert.rejects(next.handoff({ id, version: '1.2.4' }), { code: 'update_binary_mismatch' });
  await old.handoff({ id, version: '1.2.4' });
  pids.delete(first.pid);
  assert.equal((await journal()).phase, 'switching');
  await assert.rejects(old.health(), /正在切换/);
  const second = await next.health(); pids.add(second.pid);
  assert.notEqual(first.instanceId, second.instanceId);
  await next.ensureUpdateHost('1.2.4');
  assert.equal((await journal()).phase, 'switching');
  const ready = await next.ensureUpdateHost('1.2.4', true);
  assert.equal(ready.phase, 'ready');
  assert.equal((await journal()).instanceId, second.instanceId);
  // A failed successor exits before acknowledging. The relaunched previous
  // desktop reconciles the same journal without scheduling another install.
  await next.handoff({ id: 'b'.repeat(64), version: '1.2.5' });
  pids.delete(second.pid);
  const rollback = connect(newExe);
  pids.add((await rollback.health()).pid);
  assert.equal((await rollback.ensureUpdateHost('1.2.4', true)).phase, 'rolledBack');
  assert.equal((await journal()).phase, 'rolledBack');
});

test('App bootstrap publishes a Go lease readable by previous Hosts', { timeout: 60000 }, async t => {
  const { AppProcessLeases } = await import('../../packages/app-runtime/src/process/lease.mjs');
  const { AppProcessSupervisor } = await import('../../packages/app-runtime/src/process/index.mjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-lease-host-'));
  const client = createHostdClient({ home, executable: buildHostd({ directory: path.join(home, 'resources/hostd') }), idle: '2s' });
  const directory = path.join(home, 'apps-runtime/processes');
  const bootstrapDir = path.join(home, 'resources/packages/app-runtime/src/process');
  await fs.mkdir(bootstrapDir, { recursive: true });
  for (const name of ['bootstrap.mjs', 'hostd-channel.mjs']) {
    await fs.copyFile(new URL('../../packages/app-runtime/src/process/' + name, import.meta.url), path.join(bootstrapDir, name));
  }
  const nodeExecutable = path.join(home, 'runtimes/node/versions/22.22.2', process.platform === 'win32' ? 'node.exe' : 'bin/node');
  await fs.mkdir(path.dirname(nodeExecutable), { recursive: true });
  await fs.copyFile(process.execPath, nodeExecutable, (await import('node:fs')).constants.COPYFILE_FICLONE);
  const supervisor = new AppProcessSupervisor({ nodeExecutable, restartBaseDelayMs: 100, crashLoopThreshold: 2, healthCheckIntervalMs: 100, healthCheckTimeoutMs: 15000, processesDir: directory, appLease: client.appLease, launchApp: client.launchApp });
  const pid = (await client.health()).pid;
  t.after(async () => {
    await supervisor.shutdown();
    try { process.kill(pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const owner = { key: 'fixture-owner' };
  const appId = 'fixture.lease';
  const app = path.join(home, 'apps', appId, 'versions/1.0.0');
  const data = path.join(home, 'apps-data', appId);
  await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'app.moss.json'), JSON.stringify({ id: appId, version: '1.0.0', backend: { entry: 'app.mjs' } }));
  await fs.writeFile(path.join(app, 'app.mjs'), `
    import fs from 'node:fs';
    import path from 'node:path';
    fs.writeFileSync(path.join(process.env.MOSS_APP_DATA_DIR, 'parent'), String(process.ppid));
    const identity = { generation: 1, launchToken: process.env.MOSS_APP_LAUNCH_TOKEN };
    const send = (type, payload, id = crypto.randomUUID()) =>
      process.send({ id, type, timestamp: Date.now(), version: 1, payload: { ...identity, ...payload } });
    process.on('message', m => {
      if (m.type === 'service.init') send('service.ready', {}, m.id);
      if (m.type === 'service.ping') send('service.pong', {}, m.id);
      if (m.type === 'action.invoke' && m.payload.name === 'echo') send('action.result', { result: m.payload.input }, m.id);
      if (m.type === 'action.cancel') send('action.result', { result: null }, m.payload.requestId);
      if (m.type === 'service.shutdown') process.exit(0);
    });
    send('service.hello', { appId: process.env.MOSS_APP_ID, version: '1.0.0', apiVersion: 1, instanceId: 'default' });
  `);
  const definition = { key: appId, appId, instanceId: 'default', version: '1.0.0', generation: 1, owner,
    packageRoot: app, entry: 'app.mjs', dataDir: data, runtimeDir: home, lifecycle: 'persistent' };
  supervisor.register(definition);
  const started = await supervisor.start(appId);
  assert.equal(Number(await fs.readFile(path.join(data, 'parent'), 'utf8')), pid);
  assert.deepEqual(await supervisor.invoke(appId, 'echo', { text: '你好' }), { text: '你好' });
  const controller = new AbortController();
  const pending = supervisor.invoke(appId, 'wait', {}, { signal: controller.signal });
  await delay(250);
  controller.abort();
  await assert.rejects(pending);
  assert.ok(supervisor.status(appId).lastHeartbeatAt > started.lastHeartbeatAt);
  const legacy = new AppProcessLeases({ directory });
  const [record] = await legacy.listOccupants(owner.key);
  assert.equal(record.state, 'owned');
  assert.equal(record.pid, started.pid);
  await assert.rejects(legacy.acquire(definition), /already running/);
  // Two unexpected exits must trigger a bounded restart followed by crash-loop.
  process.kill(started.pid);
  const deadline = Date.now() + 15000;
  let replacement;
  while (Date.now() < deadline) {
    replacement = supervisor.status(appId);
    if (replacement.state === 'running' && replacement.pid !== started.pid) break;
    await delay(40);
  }
  assert.equal(replacement.state, 'running');
  assert.notEqual(replacement.pid, started.pid);
  process.kill(replacement.pid);
  while (supervisor.status(appId).state !== 'crash-loop' && Date.now() < deadline) await delay(40);
  assert.equal(supervisor.status(appId).state, 'crash-loop');
  await supervisor.stop(appId);
  assert.deepEqual(await legacy.listOccupants(owner.key), []);
  if (process.platform !== 'win32') {
    supervisor.register({ ...definition, lifecycle: 'on-demand' });
    const active = await supervisor.start(appId, { clearCrashLoop: true });
    process.kill(pid, 'SIGTERM');
    const gone = value => {
      try { process.kill(value, 0); return false; }
      catch (error) { if (error.code === 'ESRCH') return true; throw error; }
    };
    const until = Date.now() + 8000;
    while ((!gone(pid) || !gone(active.pid)) && Date.now() < until) await delay(40);
    assert.ok(gone(active.pid) && gone(pid), 'service shutdown must reap the App before the HTTP shutdown timeout');
  }
});

test('native App checksum and storage results match the desktop readers', { timeout: 60000 }, async t => {
  const { createPackageChecksums } = await import('../../packages/app-runtime/src/packages/index.mjs');
  const { measureStorage } = await import('../../ui/src/storage-usage.mjs');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-files-'));
  const executable = buildHostd({ directory: path.join(home, 'bin') });
  const client = createHostdClient({ home, executable, idle: '30s' });
  const pid = (await client.health()).pid;
  t.after(async () => {
    try { process.kill(pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const root = path.join(home, 'apps', 'example');
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, '说明.txt'), 'bytes');
  await fs.link(path.join(root, '说明.txt'), path.join(root, 'hardlink'));
  await fs.writeFile(path.join(root, 'checksums.json'), '{}');
  assert.deepEqual(await client.packageChecksums(root), await createPackageChecksums(root));
  const sessionKinds = new Map([['chat', 'archived']]);
  const chat = path.join(home, 'sessions/chat');
  await fs.mkdir(chat, { recursive: true });
  await fs.writeFile(path.join(chat, 'record'), 'sample');
  assert.deepEqual(await measureStorage(home, { sessionKinds, scanProfile: client.storageUsage }), await measureStorage(home, { sessionKinds }));
});

test('Go stall retention and ZIP export preserve the allowlisted desktop format', { timeout: 60000 }, async t => {
  const { createStallDiagnostics } = await import('../../ui/src/resource-monitor/stall-diagnostics.mjs');
  const { default: JSZip } = await import('../../ui/node_modules/jszip/lib/index.js');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-stalls-'));
  const client = createHostdClient({ home, executable: buildHostd({ directory: path.join(home, 'bin') }), idle: '30s' });
  const pid = (await client.health()).pid;
  t.after(async () => {
    try { process.kill(pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const probe = createStallDiagnostics({ home, version: '1.2.3', hostdClient: client });
  assert.equal(probe.enabled, false);
  await probe.configure(true);
  probe.renderer(Date.now() - 200, 200);
  await probe.configure(false);
  const records = await probe.list();
  const id = records.find(r => r.kind === 'renderer').id;
  const file = path.join(home, 'stall-diagnostics', id);
  const record = JSON.parse(await fs.readFile(file, 'utf8'));
  await fs.writeFile(file, JSON.stringify({ ...record, privateField: 'private fixture' }));
  const zip = await JSZip.loadAsync(await probe.bundle([id]));
  assert.ok(!(await zip.file('events.json').async('string')).includes('private fixture'));
  assert.match(await zip.file('summary.txt').async('string'), /页面长任务 200 ms/);
  const directory = path.dirname(file);
  await Promise.all(Array.from({ length: 100 }, (_, n) => fs.writeFile(path.join(directory,
    String(1000000000000 + n) + '-00000000-0000-0000-0000-000000000000.json'), '{}')));
  await client.storeStall(id, record);
  assert.equal((await fs.readdir(directory)).length, 100);
});

test('desktop publication, conditional rollback and removal use the native installation journal', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'hostd-install-'));
  const executable = buildHostd({ directory: path.join(home, 'bin') });
  const options = { home, executable, idle: '30s' };
  const health = await createHostdClient(options).health();
  t.after(async () => {
    try { process.kill(health.pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  if (!health.capabilities.includes('appInstallation')) return t.skip('requires Go 1.25');
  const platformUrl = new URL('../../ui/src/app-platform.mjs', import.meta.url).href;
  const packagesUrl = new URL('../../packages/app-runtime/src/packages/index.mjs', import.meta.url).href;
  const script = `
    import assert from 'node:assert/strict';
    import fs from 'node:fs/promises';
    import path from 'node:path';
    import { createHostdClient } from ${JSON.stringify(clientUrl)};
    import { writePackageChecksums } from ${JSON.stringify(packagesUrl)};
    import { publishAppFromBuild, getAppInstallationRevision, readAppRegistry,
      refreshAppRegistryFromCurrent, rollbackAppInstallationIfCurrent, deleteApp, setAppInstallationHost } from ${JSON.stringify(platformUrl)};
    const client = createHostdClient(JSON.parse(process.argv[1]));
    setAppInstallationHost(client);
    const appId = 'fixture.native-install';
    const stage = path.join(process.env.MOSS_HOME, 'source');
    await fs.mkdir(stage);
    await fs.writeFile(path.join(stage, 'index.html'), '<p>fixture</p>');
    for (const version of ['1.0.0', '2.0.0']) {
      await fs.writeFile(path.join(stage, 'app.moss.json'), JSON.stringify({
        schemaVersion: 2, id: appId, version, displayName: 'Fixture', hostApi: '^3.0.0', ui: { entry: 'index.html' }, permissions: [],
      }));
      await writePackageChecksums(stage);
      if (version === '2.0.0') {
        await assert.rejects(publishAppFromBuild(stage, { requireTrustedPublisher: true }));
        await assert.rejects(publishAppFromBuild(stage, { validateCommit() { throw new Error('permission changed'); } }), /permission changed/);
        assert.equal(getAppInstallationRevision(appId), 1);
      }
      await publishAppFromBuild(stage, { note: 'approved', sourceRoot: stage });
    }
    assert.equal((await refreshAppRegistryFromCurrent(appId)).currentVersion, '2.0.0');
    assert.equal(getAppInstallationRevision(appId), 2);
    const root = path.join(process.env.MOSS_HOME, 'apps', appId);
    const metadata = path.join(root, 'version-metadata/2.0.0.json');
    const archive = path.join(root, 'sources/2.0.0.tar.gz');
    const original = await fs.readFile(archive);
    assert.equal(JSON.parse(await fs.readFile(metadata)).note, 'approved');
    const otherSource = path.join(process.env.MOSS_HOME, 'other-source');
    await fs.mkdir(otherSource);
    await fs.writeFile(path.join(otherSource, 'different'), 'different');
    await assert.rejects(publishAppFromBuild(stage, { expectedInstallationRevision: 1, expectedBaseVersion: '1.0.0',
      note: 'stale', sourceRoot: otherSource }), { code: 'MOSS_APP_INSTALLATION_CHANGED' });
    assert.equal(JSON.parse(await fs.readFile(metadata)).note, 'approved');
    assert.deepEqual(await fs.readFile(archive), original);
    assert.deepEqual((await fs.readdir(path.dirname(archive))).sort(), ['1.0.0.tar.gz', '2.0.0.tar.gz']);
    assert.equal(await rollbackAppInstallationIfCurrent(appId, { expectedVersion: '2.0.0', expectedInstallationRevision: 2, previousVersion: '1.0.0' }), true);
    assert.equal(readAppRegistry().apps[0].currentVersion, '1.0.0');
    await deleteApp(appId);
    assert.deepEqual(readAppRegistry().apps, []);
    assert.equal(JSON.parse(await fs.readFile(path.join(process.env.MOSS_HOME, 'hostd/app-install-receipts', appId + '.json'))).installationRevision, 4);
  `;
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(options)], {
    env: { ...process.env, MOSS_HOME: home },
  });
});

test('native App ZIP staging and session cleanup preserve desktop file behavior', async t => {
  const { extractAppArchive } = await import('../../ui/src/apps/app-runtime.mjs');
  const { createStorageService } = await import('../../ui/src/storage-service.mjs');
  const { default: JSZip } = await import('../../ui/node_modules/jszip/lib/index.js');
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-app-install-'));
  const client = createHostdClient({ home, executable: buildHostd({ directory: path.join(home, 'bin') }), idle: '30s' });
  const health = await client.health();
  t.after(async () => {
    try { process.kill(health.pid); } catch {}
    await fs.rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  if (!health.capabilities.includes('appArchive')) return t.skip('requires Go 1.25');
  const archive = path.join(home, 'test.zip');
  const zip = new JSZip().file('tools/run', 'sample', { unixPermissions: 0o100755 });
  await fs.writeFile(archive, await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' }));
  const legacy = path.join(home, 'js');
  const native = path.join(home, 'app');
  await extractAppArchive(archive, legacy);
  assert.equal(await client.extractArchive(archive, native), true);
  for (const property of ['size', 'mode']) {
    assert.equal((await fs.stat(path.join(legacy, 'tools/run')))[property], (await fs.stat(path.join(native, 'tools/run')))[property]);
  }
  await assert.rejects(client.extractArchive(archive, native), { code: 'app_archive_failed' });

  const chat = path.join(home, 'sessions/chat');
  await fs.mkdir(path.join(chat, 'children/sub'), { recursive: true });
  await fs.writeFile(path.join(chat, 'children/sub/log'), 'old');
  const records = [{ id: 'chat', updatedAt: 1 }, { id: 'sub', parentSessionId: 'chat', updatedAt: 1 }];
  const service = createStorageService({ root: home, fingerprintSessions: client.fingerprintSessions,
    getRecords: () => records, isBusy: () => false, isArchived: () => true,
    removeSession: (id, guard) => guard() && client.removeSessionFiles(id),
  });
  const preview = await service.review({ days: 90 });
  assert.equal(preview.items[0].bytes, 3);
  await fs.writeFile(path.join(chat, 'children/sub/log'), 'changed');
  assert.deepEqual(await service.remove({ token: preview.token, ids: ['chat'] }), { skipped: 1, deleted: 0, failed: 0 });
  assert.ok(await client.removeSessionFiles('sub', 'chat'));
  assert.ok((await fs.stat(chat)).isDirectory());
  const next = await service.review({ days: 90 });
  assert.deepEqual(await service.remove({ token: next.token, ids: ['chat'] }), { skipped: 0, deleted: 1, failed: 0 });
});
