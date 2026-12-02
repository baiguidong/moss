// Invoked by the Electron executable from the mounted, installed or portable payload.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createHostdClient } from '../src/resource-monitor/hostd-client.mjs';

const [profile, version] = process.argv.slice(2);
const resources = path.resolve(path.dirname(process.execPath), process.platform === 'darwin' ? '../Resources' : 'resources');
const executable = path.join(resources, 'hostd', process.platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd');
const client = createHostdClient({ home: profile, executable, idle: '3s' });
const health = await client.health();
assert.equal(health.version, version);
assert.equal(health.apiVersion, 1);
await client.track([]);
const snapshot = await client.snapshot(0);
assert.equal(snapshot.instanceId, health.instanceId);
assert.ok(snapshot.processes.some(row => row.pid === process.pid && row.memoryBytes > 0), 'Missing Electron process sample');

// Let the service release its executable before NSIS removes the portable payload.
const endpoint = path.join(profile, 'hostd', 'endpoint');
const deadline = Date.now() + 15_000;
while (await fs.stat(endpoint).catch(error => { if (error.code !== 'ENOENT') throw error; })) {
  assert.ok(Date.now() < deadline, 'Packaged hostd did not exit after idle timeout');
  await delay(100);
}
await fs.writeFile(path.join(profile, 'verified'), version);
