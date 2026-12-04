// The Go supervisor schedules passes. The runtime owns the environment lease,
// Docker calls and admission of user traffic, so it also owns the cutover lock.
const digest = /^sha256:[a-f0-9]{64}$/;
const release = /^\d+\.\d+\.\d+$/;
const repo = ref => ref.split('@')[0].replace(/:[^/:]+$/, '');

function newer(target, current) {
  if (!release.test(current)) return false;
  const a = target.split('.').map(BigInt), b = current.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export class AutoUpgrade {
  constructor(computers, { idleMs, offline, now = Date.now }) {
    Object.assign(this, { computers, idleMs, offline, now });
    this.store = computers.store;
    this.repository = repo(computers.image);
    this.activity = new Map();
    this.started = now();
    this.store.db.exec('CREATE TABLE IF NOT EXISTS release_target (id INTEGER PRIMARY KEY CHECK(id=1), image TEXT NOT NULL, ref TEXT NOT NULL)');
    this.target = this.store.db.prepare('SELECT image,ref FROM release_target WHERE id=1').get();
    if (this.target) computers.image = this.target.image;
  }
  setTarget({ image, ref }) {
    if (!digest.test(image) || typeof ref !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9@._:/-]{0,254}$/.test(ref))
      throw new Error('Invalid release target');
    if (this.target?.image === image && this.target.ref === ref) return;
    this.store.db.prepare('INSERT OR REPLACE INTO release_target VALUES(1,?,?)').run(image, ref);
    this.target = { image, ref };
    this.computers.image = image;
    this.nextPull = 0;
  }
  state(id) {
    if (!this.activity.has(id)) this.activity.set(id, { last: this.started, open: 0, upgrading: false });
    return this.activity.get(id);
  }
  // Call before awaiting an upstream request. HTTP finish, aborted requests and
  // WebSocket close all release the same per-environment activity counter.
  enter(id, stream) {
    const state = this.state(id);
    if (state.upgrading) throw Object.assign(new Error('云电脑正在更新，请稍后重试'), { status: 503 });
    state.last = this.now();
    if (stream.destroyed || stream.writableEnded) return;
    state.open++;
    const done = () => {
      stream.off('close', done);
      stream.off('finish', done);
      state.open--;
      state.last = this.now();
    };
    stream.once('finish', done);
    stream.once('close', done);
  }
  report(row, target, status, reason) {
    if (row.autoUpgrade?.image === target.image && row.autoUpgrade.status === 'paused' && status === 'waiting') return;
    const value = { image: target.image, targetVersion: target.version, status, reason };
    if (JSON.stringify(row.autoUpgrade) !== JSON.stringify(value)) this.store.update(row.id, { autoUpgrade: value });
  }
  async resolve(target, { scheduled = false } = {}) {
    try { return await this.computers.docker.image(target.image); }
    catch (error) {
      const canPull = error.status === 404 && !this.offline && repo(target.ref) === this.repository;
      if (!canPull || (scheduled && this.now() < this.nextPull)) throw error;
      if (scheduled) this.nextPull = this.now() + 300000;
      await this.computers.docker.pull(target.ref);
      return this.computers.docker.image(target.image);
    }
  }
  async check(row, target, version) {
    const activity = this.state(row.id);
    const report = (status, reason) => this.report(row, target, status, reason);
    if (!row.containerId || row.desiredState !== 'running' || row.operation || row.upgrade || row.state !== 'ready') {
      activity.last = this.now();
      return report('waiting', '等待云电脑运行就绪');
    }
    if (activity.open && row.version !== version) {
      return report('waiting', '云电脑有活动连接');
    }
    const host = await this.computers.control(row, 'status', undefined, 5000);
    if (typeof host.version === 'string' && host.version !== row.version) this.store.update(row.id, { version: host.version });
    if (host.version === version) {
      return report('current', version);
    }
    if (row.autoUpgrade?.image === target.image && row.autoUpgrade.status === 'paused') return;
    if (!newer(version, host.version)) return report('waiting', '只自动升级到更高的正式版本');
    if (host.maintenance || !Array.isArray(host.blockers) || host.blockers.length) {
      activity.last = this.now();
      return report('waiting', Array.isArray(host.blockers) && host.blockers.length ? host.blockers.join('、') : '等待云电脑空闲');
    }
    if (activity.open || this.now() - activity.last < this.idleMs)
      return report('waiting', '等待连续空闲');
    if (this.target !== target || this.computers.locks.has(row.id)) return;
    activity.upgrading = true;
    try {
      await this.computers.upgrade(row.id, target.image, {
        eligible: status => this.target === target && newer(version, status.version) &&
          !status.maintenance && Array.isArray(status.blockers) && !status.blockers.length
      });
      report('current', version);
    } catch (error) {
      activity.last = this.now();
      report(error.pauseAutomatic ? 'paused' : 'waiting', error.message);
    } finally { activity.upgrading = false; }
  }
  async run() {
    const target = this.target;
    if (!target || this.running) return;
    this.running = true;
    try {
      let version;
      try {
        const image = await this.resolve(target, { scheduled: true });
        version = image.Config.Labels?.['org.opencontainers.image.version'];
        if (!release.test(version) || image.Os !== 'linux' || !image.Config.Labels?.['io.moss.web.runtime'] || !image.Config.Labels?.['io.moss.web.data-schema'])
          throw new Error('需要带 Moss 版本和运行时标签的 Linux 正式镜像');
        target.version = version;
      } catch (error) {
        if (this.target === target) for (const row of this.store.all()) {
          this.state(row.id).last = this.now();
          this.report(row, target, 'waiting', '等待目标镜像：' + target.ref);
        }
        throw error;
      }
      for (const row of this.store.all()) {
        if (this.target !== target) break;
        try { await this.check(row, target, version); }
        catch (error) {
          this.state(row.id).last = this.now();
          this.report(row, target, 'waiting', error.message);
        }
      }
    } finally { this.running = false; }
  }
}
