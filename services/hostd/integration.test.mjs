import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { createMarketplaceDownloads } from '../../ui/src/apps/marketplace-downloads.mjs';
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
