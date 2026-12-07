// Exercise the released Worker image against Docker Engine and the personal
// WebUI image. Use a fresh node identity, state volume, and environment owner.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const docker = async (...args) => (await execute('docker', args)).stdout.trim();
const [workerImage, webImage] = process.argv.slice(2);
if (!workerImage || !webImage) throw new Error('Expected Worker and personal WebUI image references');
const name = 'moss-worker-test-' + randomUUID();
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-worker-test-'));
let control, installation, port, credentials, cookie;
const volumes = ['state', 'snapshots'].map(kind => name + '-' + kind);

async function certificate(label, cn, san) {
  const key = path.join(dir, label + '.key'), cert = path.join(dir, label + '.crt');
  await execute('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', '/CN=' + cn, '-addext', 'subjectAltName=' + san]);
  return { key: await fs.readFile(key), cert: await fs.readFile(cert) };
}

function request(route, body, auth = false) {
  return new Promise((resolve, reject) => {
    const req = https.request({ ...credentials, port, hostname: '127.0.0.1', path: route,
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: 'https://cloud.test', 'Content-Type': 'application/json',
        ...(auth ? { Authorization: 'Bearer test-user' } : {}), ...(cookie ? { Cookie: cookie } : {}) } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk)); res.on('error', reject);
      res.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString();
          if (res.statusCode !== 200) throw new Error(route + ' ' + res.statusCode + ' ' + text);
          if (res.headers['set-cookie']) cookie = res.headers['set-cookie'][0].split(';')[0];
          resolve(JSON.parse(text));
        } catch (error) { reject(error); }
      });
    });
    req.setTimeout(150000, () => req.destroy(new Error('Worker request timed out')));
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
async function ready() {
  // Docker can allocate a new published port when the container restarts.
  port = Number((await docker('port', name, '9443/tcp')).split(':').at(-1));
  for (let i = 0; i < 60; i++) {
    try { if ((await request('/healthz')).releaseProtocol === 1) return; } catch {}
    await delay(1000);
  }
  throw new Error('Worker did not become ready');
}

try {
  const server = await certificate('server', 'worker', 'IP:127.0.0.1');
  const controller = await certificate('controller', 'control', 'DNS:host.docker.internal');
  control = https.createServer(controller, (req, res) => {
    const endpoints = { '/api/v1/auth/me': { user: { id: name, name: 'Worker CI' } }, '/api/v1/hosts': { hosts: [] } };
    res.writeHead(endpoints[req.url] ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(endpoints[req.url] || {}));
  });
  await new Promise(resolve => control.listen(0, '0.0.0.0', resolve));
  const binding = { origin: 'https://cloud.test', control: 'https://host.docker.internal:' + control.address().port,
    certificate: controller.cert.toString(), controlCA: controller.cert.toString() };
  await fs.writeFile(path.join(dir, 'binding.json'), JSON.stringify(binding));
  // The container drops DAC_OVERRIDE. Its uid 0 needs read access to the
  // runner-owned, read-only bind mount while the parent temp dir stays 0700.
  await fs.chmod(path.join(dir, 'server.key'), 0o644);
  credentials = { cert: controller.cert, key: controller.key, ca: server.cert };
  for (const volume of volumes) await docker('volume', 'create', volume);
  await docker('run', '-d', '--name', name, '--read-only', '--cap-drop=ALL', '--add-host', 'host.docker.internal:host-gateway',
    '--sysctl', 'net.ipv4.ip_forward=0', '-p', '127.0.0.1::9443', '-v', '/var/run/docker.sock:/var/run/docker.sock',
    '-v', volumes[0] + ':/state', '-v', volumes[1] + ':/snapshots',
    ...['server.crt', 'server.key', 'binding.json'].flatMap(file => ['-v', path.join(dir, file) + ':/worker/' + file + ':ro']),
    '-e', 'MOSS_WEB_IMAGE=' + webImage, '-e', 'MOSS_CLOUD_STARTUP_TIMEOUT_SECONDS=120', workerImage, 'worker');
  await ready();
  assert.deepEqual(await request('/v1/environments'), []);
  await request('/api/desktop/login', {}, true);
  const [row] = await request('/v1/environments');
  // Capture the installation label before asserting ready, so failed launches
  // are cleaned up alongside successful ones.
  if (row.containerId) installation = (JSON.parse(await docker('inspect', row.containerId)))[0].Config.Labels['io.moss.installation'];
  assert.equal(row.state, 'ready', JSON.stringify(row));
  assert.equal(row.userId, name);
  assert.equal((await request('/api/auth')).authenticated, true);
  const status = await request('/api/cloud/environment');
  assert.equal(status.capabilities.snapshots, true);
  await request('/v1/stop', { id: row.id });
  assert.equal(await docker('inspect', '-f', '{{.State.Running}}', row.containerId), 'false');
  await docker('restart', name); await ready();
  await request('/api/desktop/login', {}, true);
  const [after] = await request('/v1/environments');
  assert.equal(after.containerId, row.containerId); assert.equal(after.state, 'ready');
  await docker('exec', name, 'sh', '-ec', 'test -s /etc/alpine-release && ! command -v node && test "$(readlink /proc/1/exe)" = /opt/moss/app/bin/moss-cloud-worker');
  console.log('Alpine Worker passed mTLS, login, Host readiness, stop and same-container restart.');
} finally {
  control?.closeAllConnections(); control?.close();
  await docker('rm', '-f', name).catch(() => {});
  const label = installation ? 'io.moss.installation=' + installation : 'io.moss.user=' + name;
  for (const [kind, ls] of [['container','ps'], ['network','ls'], ['volume','ls']]) {
    const args = kind === 'container' ? ['ps','-aq'] : [kind,ls,'-q'];
    const owned = (await docker(...args, '--filter', 'label=' + label)).split('\n').filter(Boolean);
    if (owned.length) await docker(kind, 'rm', ...(kind === 'container' ? ['-f'] : []), ...owned);
  }
  for (const volume of volumes) await docker('volume', 'rm', volume).catch(() => {});
  await fs.rm(dir, { recursive: true, force: true });
}
