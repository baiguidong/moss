import assert from 'node:assert/strict';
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
