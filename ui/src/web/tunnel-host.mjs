import { randomBytes, randomUUID } from 'node:crypto';

function publicState(active) {
  return {
    hostId: active?.hostId || null,
    state: active?.state || 'stopped',
    port: active?.server?.address?.port || null,
    startedAt: active?.startedAt || null,
  };
}

export function createTunnelWebHost({ startServer, publish = () => {}, now = () => new Date().toISOString() }) {
  if (typeof startServer !== 'function') throw new TypeError('startServer is required');
  let active = null;
  let transition = Promise.resolve();
  const status = () => publicState(active);
  const emit = owner => publish(status(), owner);
  const matches = owner => active && active.owner.appId === owner.appId
    && (!owner.instanceId || active.owner.instanceId === owner.instanceId)
    && (owner.generation == null || owner.generation === active.owner.generation);
  function serialize(operation) {
    const result = transition.then(operation);
    transition = result.catch(() => {});
    return result;
  }

  async function start({ origin, owner, signal, assertCurrent } = {}) {
    if (!owner?.instanceId || owner.appId !== 'moss.frp') throw new Error('仅支持内网穿透 App。');
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin) throw new Error('请提供有效的 HTTPS 站点地址。');
    signal?.throwIfAborted();
    assertCurrent?.();
    if (active) {
      if (!matches(owner) || origin !== active.origin || active.state !== 'running') {
        throw new Error('已有其他内网穿透实例正在使用 Web Host。');
      }
      return { ...status(), token: active.token };
    }
    active = { owner, origin, hostId: randomUUID(), token: randomBytes(32).toString('base64url'),
      state: 'starting', startedAt: now() };
    emit(owner);
    try {
      active.server = await startServer({ origin, token: active.token, hostId: active.hostId });
      signal?.throwIfAborted();
      assertCurrent?.();
      active.state = 'running';
      emit(owner);
      return { ...status(), token: active.token };
    } catch (error) {
      active.state = 'error';
      emit(owner);
      await stop();
      throw error;
    }
  }

  async function stop({ hostId, owner } = {}) {
    if (!active) return { stopped: true };
    if (hostId && hostId !== active.hostId) throw new Error('Web Host 标识不匹配。');
    if (owner && !matches(owner)) throw new Error('当前 App 没有权限停止这个 Web Host。');
    const current = active;
    current.state = 'stopping';
    emit(current.owner);
    await current.server?.close();
    active = null;
    emit(current.owner);
    return { stopped: true };
  }

  return {
    start: options => serialize(() => start(options)),
    stop: options => serialize(() => stop(options)),
    status,
    ownerGone: owner => serialize(() => matches(owner) && stop()),
  };
}
