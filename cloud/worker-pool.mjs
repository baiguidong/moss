import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { isIPv4 } from 'node:net';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';

function ownerKey(identity) {
  if (!identity.user?.id || typeof identity.user.id !== 'string') throw new Error('Invalid user identity');
  return JSON.stringify([identity.organization?.id || '', identity.user.id]);
}
export class WorkerPool {
  constructor(store, directory, env) {
    this.store = store;
    this.db = store.db;
    this.directory = directory;
    this.env = env;
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS workers(id TEXT PRIMARY KEY, endpoint TEXT UNIQUE NOT NULL, ca TEXT NOT NULL, capacity INTEGER NOT NULL, accepting INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS worker_join_tickets(hash TEXT PRIMARY KEY, expires INTEGER NOT NULL, claimant TEXT, completed INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS local_worker_settings(id INTEGER PRIMARY KEY CHECK(id=1),capacity INTEGER NOT NULL,accepting INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS worker_placements(owner TEXT PRIMARY KEY, worker TEXT NOT NULL REFERENCES workers(id));`);
  }
  nodes() {
    return this.db
      .prepare(
        'SELECT id,endpoint,capacity,accepting,(SELECT count(*) FROM worker_placements WHERE worker=workers.id) AS assigned FROM workers ORDER BY id'
      )
      .all();
  }
  local() {
    const configured = this.db.prepare('SELECT capacity,accepting FROM local_worker_settings WHERE id=1').get();
    const assigned = this.db.prepare('SELECT count(*) AS n FROM environments').get().n;
    return {
      id: 'local',
      endpoint: '',
      assigned,
      online: true,
      capacity: this.store.maxUsers,
      accepting: Number(this.env.MOSS_CLOUD_LOCAL_ACCEPTING !== '0'),
      ...configured
    };
  }
  async status() {
    const nodes = await Promise.all(
      this.nodes().map(async (n) => {
        try {
          await this.json(this.get(n.id), '/healthz', undefined, {}, 2000);
          return { ...n, online: true };
        } catch {
          return { ...n, online: false };
        }
      })
    );
    return [this.local(), ...nodes];
  }
  credentials() {
    if (this.clientIdentity) return this.clientIdentity;
    const key = path.join(this.directory, 'worker-client.key'),
      cert = path.join(this.directory, 'worker-client.crt');
    if (!fs.existsSync(cert)) {
      if (!fs.existsSync(key))
        execFileSync(
          'openssl',
          ['genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', key],
          { stdio: 'ignore' }
        );
      execFileSync(
        'openssl',
        [
          'req',
          '-new',
          '-x509',
          '-key',
          key,
          '-days',
          '730',
          '-subj',
          '/CN=moss-cloud-controller',
          '-out',
          cert + '.tmp'
        ],
        { stdio: 'ignore' }
      );
      fs.renameSync(cert + '.tmp', cert);
    }
    return (this.clientIdentity = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) });
  }
  request(node, route, options = {}) {
    const req = https.request(node.endpoint, {
      ...options,
      path: route,
      ...this.credentials(),
      ca: node.ca,
      agent: false
    });
    const timer = setTimeout(() => req.destroy(new Error('Worker connection timed out')), 3000);
    req.once('socket', (socket) => socket.once('secureConnect', () => clearTimeout(timer)));
    req.once('close', () => clearTimeout(timer));
    return req;
  }
  json(node, route, data, headers = {}, timeout = 5000) {
    return new Promise((resolve, reject) => {
      const req = this.request(node, route, {
        method: data === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', ...headers }
      });
      req.on('response', async (res) => {
        try {
          let body = '';
          for await (const chunk of res) {
            body += chunk;
            if (body.length > 131072) throw new Error('Worker response too large');
          }
          if (res.statusCode >= 300) throw new Error(`Worker ${node.id} returned ${res.statusCode}`);
          resolve({ body: body ? JSON.parse(body) : null, headers: res.headers });
        } catch (e) {
          reject(e);
        }
      });
      req.on('error', reject);
      req.setTimeout(timeout, () => req.destroy(new Error('Worker timed out')));
      req.end(data === undefined ? undefined : JSON.stringify(data));
    });
  }
  issueTicket() {
    this.store.assertLease();
    const origin = this.env.MOSS_CLOUD_PUBLIC_CONTROL || this.env.MOSS_WEB_ORIGIN;
    if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://'))
      throw new Error('请先配置控制端的 HTTPS 地址');
    const ca = this.controlCA();
    const secret = randomBytes(32).toString('base64url');
    const expires = Date.now() + 15 * 60_000;
    this.db.prepare('DELETE FROM worker_join_tickets WHERE expires <= ?').run(Date.now());
    this.db.prepare('INSERT INTO worker_join_tickets(hash,expires) VALUES(?,?)')
      .run(createHash('sha256').update(secret).digest('hex'), expires);
    const ticket = Buffer.from(JSON.stringify({ origin, ca, secret })).toString('base64url');
    return { ticket, expires };
  }
  controlCA() {
    return new X509Certificate(fs.readFileSync(this.env.MOSS_WORKER_CONTROL_CERT || '/run/moss-control.crt')).toString();
  }
  async redeem(secret, input) {
    const hash = createHash('sha256').update(secret).digest('hex');
    const ticket = this.db.prepare('SELECT expires,claimant,completed FROM worker_join_tickets WHERE hash=?').get(hash);
    const denied = () => Object.assign(new Error('加入凭据无效、已过期或已被其他节点使用'), { status: 403 });
    if (!ticket || ticket.expires <= Date.now()) throw denied();
    const { id, endpoint, ca, code } = input;
    const address = new URL(endpoint);
    if (!isIPv4(address.hostname) || endpoint !== `https://${address.hostname}:9443` ||
        typeof ca !== 'string' || !new X509Certificate(ca).checkIP(address.hostname) ||
        typeof code !== 'string' || !/^[a-f0-9]{64}$/.test(code))
      throw new Error('Invalid Worker address or identity');
    // Reserve before the callback. A retry may finish the same identity after a lost response.
    const claimant = createHash('sha256').update(JSON.stringify([id, endpoint, ca])).digest('hex');
    if (ticket.claimant !== null && ticket.claimant !== claimant) throw denied();
    if (ticket.completed) return { id, endpoint };
    this.db.prepare('UPDATE worker_join_tickets SET claimant=? WHERE hash=?').run(claimant, hash);
    const registered = await this.add({ id, endpoint, ca, code, capacity: 20 }, true);
    this.db.prepare('UPDATE worker_join_tickets SET completed=1 WHERE hash=?').run(hash);
    return registered;
  }
  async add(input, joining = false) {
    const { id, endpoint, ca, code, capacity } = input;
    if (
      typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(id) ||
      id === 'local' ||
      !Number.isSafeInteger(capacity) ||
      capacity < 1 ||
      capacity > 10000
    )
      throw new Error('Invalid Worker ID or capacity');
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.origin !== endpoint || !ca?.includes('BEGIN CERTIFICATE'))
      throw new Error('Invalid Worker endpoint or certificate');
    const existing = this.db.prepare('SELECT * FROM workers WHERE id=? OR endpoint=?').all(id, endpoint);
    if (existing.some((n) => n.id !== id || n.endpoint !== endpoint || n.ca !== ca))
      throw new Error('Worker identity already in use');
    const node = { id, endpoint, ca };
    // A lost pairing response is recoverable with the same persisted controller key.
    try {
      await this.json(node, joining ? '/v1/paired' : '/healthz');
    } catch {
      await this.json(node, '/v1/pair', {
        code,
        ...(joining ? { controlCA: this.controlCA() } : {}),
        certificate: this.credentials().cert.toString(),
        origin: this.env.MOSS_WEB_ORIGIN,
        control: this.env.MOSS_CLOUD_PUBLIC_CONTROL || this.env.MOSS_WEB_ORIGIN,
        preview: this.env.MOSS_WEB_PREVIEW_DOMAIN || ''
      });
      if (joining) await this.json(node, '/v1/paired');
    }
    this.store.assertLease();
    this.db.prepare('INSERT INTO workers VALUES(?,?,?,?,1) ON CONFLICT DO NOTHING').run(id, endpoint, ca, capacity);
    const registered = this.get(id);
    if (registered?.endpoint !== endpoint || registered.ca !== ca) throw new Error('Worker identity already in use');
    if (!joining) this.db.prepare('UPDATE workers SET capacity=? WHERE id=?').run(capacity, id);
    return { id, endpoint, capacity: joining ? registered.capacity : capacity };
  }
  configure(id, capacity, accepting) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 10000 || typeof accepting !== 'boolean')
      throw new Error('Invalid worker settings');
    if (id === 'local') {
      this.db
        .prepare('INSERT OR REPLACE INTO local_worker_settings VALUES(1,?,?)')
        .run(capacity, Number(accepting));
      this.store.maxUsers = capacity;
      return this.local();
    }
    if (
      !this.db.prepare('UPDATE workers SET capacity=?,accepting=? WHERE id=?').run(capacity, Number(accepting), id)
        .changes
    )
      throw new Error('Unknown Worker');
    return { id, capacity, accepting };
  }
  get(id) {
    return this.db.prepare('SELECT * FROM workers WHERE id=?').get(id);
  }
  async place(identity) {
    const owner = ownerKey(identity);
    const localId = 'env-' + createHash('sha256').update(owner).digest('hex').slice(0, 24);
    const existing = () =>
      this.db
        .prepare('SELECT workers.* FROM worker_placements JOIN workers ON workers.id=worker WHERE owner=?')
        .get(owner);
    if (this.store.get(localId)) return null;
    const pinned = existing();
    if (pinned) return pinned;
    const nodes = this.nodes().filter((n) => n.accepting && n.assigned < n.capacity);
    const live = new Map();
    await Promise.all(
      nodes.map(async (n) => {
        try {
          const { body } = await this.json(this.get(n.id), '/healthz', undefined, {}, 2000);
          if (body.protocol === 1 && Number.isSafeInteger(body.capacity)) live.set(n.id, body.capacity);
        } catch {}
      })
    );
    // No await between checking capacity and persisting the reservation. The
    // controller lease and the unique owner key serialize concurrent logins.
    this.store.assertLease();
    if (this.store.get(localId)) return null;
    const assigned = existing();
    if (assigned) return assigned;
    const local = this.local();
    this.store.maxUsers = local.capacity;
    const options = this.nodes()
      .map((n) => ({ ...n, capacity: Math.min(n.capacity, live.get(n.id) || 0) }))
      .filter((n) => n.accepting && n.assigned < n.capacity);
    if (local.accepting && local.assigned < local.capacity) options.push(local);
    options.sort((a, b) => a.assigned / a.capacity - b.assigned / b.capacity || a.id.localeCompare(b.id));
    if (!options.length) throw new Error('没有可用的云电脑节点或节点配额已满');
    if (options[0].id === 'local') {
      this.store.ensure(identity);
      return null;
    }
    this.db.prepare('INSERT INTO worker_placements VALUES(?,?)').run(owner, options[0].id);
    return this.get(options[0].id);
  }
  async login(node, accessToken, management) {
    const r = await this.json(
      node,
      '/api/desktop/login',
      { management },
      { Origin: this.env.MOSS_WEB_ORIGIN, Authorization: 'Bearer ' + accessToken },
      360000
    );
    const cookie = r.headers['set-cookie']?.map((s) => s.split(';')[0]).find((s) => /^moss_cloud=[\w-]+$/.test(s));
    if (!cookie) throw new Error('Worker did not establish a cloud session');
    return cookie;
  }
  forward(node, req, res, cookie, head) {
    const headers = { ...req.headers };
    delete headers.authorization;
    delete headers['proxy-authorization'];
    delete headers.cookie;
    for (const key of Object.keys(headers))
      if (key.startsWith('x-moss-') && key !== 'x-moss-generation') delete headers[key];
    if (cookie) headers.cookie = cookie;
    const up = this.request(node, req.url, { method: req.method, headers });
    res.on('close', () => up.destroy());
    up.on('error', () => {
      if (head !== undefined || res.headersSent) res.destroy();
      else {
        res.writeHead(503);
        res.end('Worker unavailable');
      }
    });
    if (head !== undefined) {
      up.on('upgrade', (r, peer, rest) => {
        res.write(
          'HTTP/1.1 101 Switching Protocols\r\n' +
            r.rawHeaders.reduce((acc, v, i) => acc + v + (i % 2 ? '\r\n' : ': '), '') +
            '\r\n'
        );
        if (rest.length) res.write(rest);
        if (head.length) peer.write(head);
        peer.on('error', () => res.destroy());
        res.on('error', () => peer.destroy());
        peer.on('close', () => res.destroy());
        res.on('close', () => peer.destroy());
        res.pipe(peer).pipe(res);
      });
      up.on('response', (r) => {
        r.resume();
        res.destroy();
      });
      up.end();
      return;
    }
    up.on('response', (r) => {
      const responseHeaders = { ...r.headers };
      delete responseHeaders['set-cookie'];
      res.writeHead(r.statusCode, responseHeaders);
      r.on('error', () => res.destroy());
      r.pipe(res);
    });
    req.on('aborted', () => up.destroy());
    req.pipe(up);
  }
  placements() {
    return this.db
      .prepare('SELECT owner,worker FROM worker_placements')
      .all()
      .map((row) => {
        const [orgId, userId] = JSON.parse(row.owner);
        const id = 'env-' + createHash('sha256').update(row.owner).digest('hex').slice(0, 24);
        return { id, userId, orgId, workerId: row.worker };
      });
  }
  async environments() {
    const placements = this.placements();
    const lists = await Promise.all(
      this.nodes().map(async ({ id }) => {
        try {
          const { body } = await this.json(this.get(id), '/v1/environments');
          return body.map((row) => ({ ...row, workerId: id }));
        } catch {
          return placements.filter((row) => row.workerId === id).map((row) => ({ ...row, state: 'unavailable' }));
        }
      })
    );
    return lists.flat();
  }
  async publicRoute(key, kind) {
    const results = await Promise.all(
      this.nodes().map(async ({ id }) => {
        const node = this.get(id);
        try {
          const r = await this.json(node, '/v1/route', { key, kind }, {}, 1500);
          return r.body.found ? node : null;
        } catch {
          return null;
        }
      })
    );
    return results.find(Boolean);
  }
}
