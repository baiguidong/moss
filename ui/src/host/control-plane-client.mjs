import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID, createHash } from 'node:crypto';

export function createHostControlClient({ home, db, kind, environmentId, version, getConnection, fetchImpl = fetch,
  getStatus, execute, applyPolicy, applyAccess = () => {}, applyAutomation = async () => [], onAccountChange = () => {}, onError = () => {} }) {
  const filename = path.join(home, 'control-plane.json');
  let state, stateError;
  try {
    state = JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (!state || typeof state !== 'object' || Array.isArray(state)
      || typeof state.deviceId !== 'string' || !state.deviceId
      || (state.accounts !== undefined && (!state.accounts || typeof state.accounts !== 'object' || Array.isArray(state.accounts)))) {
      throw new Error('Invalid control-plane state');
    }
  }
  catch (error) {
    // Unreadable or corrupt state must not silently register a new computer.
    if (error.code !== 'ENOENT') stateError = new Error('无法读取电脑登记信息，请检查 control-plane.json。', { cause: error });
    state = {};
  }
  state.deviceId ||= randomUUID();
  state.accounts ||= {};
  db.exec('CREATE TABLE IF NOT EXISTS control_usage_owners (event_id TEXT PRIMARY KEY, account_key TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS control_session_owners (session_id TEXT PRIMARY KEY, account_key TEXT NOT NULL)');
  let activeAccount, activeConnection;
  let generation = 0;
  const epoch = randomUUID();
  let timer, busy, busyGeneration, stopped = false;
  const save = () => {
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename + '.tmp', JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(filename + '.tmp', filename);
  };
  if (!stateError) save();
  function ownsSession(account, sessionId) {
    return Boolean(account && db.prepare('SELECT 1 FROM control_session_owners WHERE session_id=? AND account_key=?').get(sessionId, account));
  }
  function applyAccountAccess(access, account) {
    return applyAccess(access, sessionId => kind === 'cloud' || ownsSession(account, sessionId));
  }
  function denyActiveAccount(reason) {
    const account = activeAccount;
    activeAccount = null;
    activeConnection = null;
    onAccountChange(null);
    return applyAccountAccess({ allowed: false, reason }, account);
  }
  async function tick() {
    if (stateError) throw stateError;
    const current = generation;
    let connection;
    try { connection = await getConnection(); }
    catch (error) {
      if (current === generation && !stopped && [401, 403].includes(error.status)) {
        // A stale Moss token must not leave the previous account's model key
        // active while the UI already reports that the user is logged out.
        await denyActiveAccount('企业账号已停用或凭据失效。');
      }
      throw error;
    }
    if (current !== generation || stopped) return;
    if (!connection?.serverUrl) { activeAccount = null; activeConnection = null; onAccountChange(null); return; }
    const accountKey = createHash('sha256').update(`${connection.serverUrl}:${connection.accountId || ''}`).digest('hex');
    activeAccount = accountKey;
    activeConnection = connection;
    onAccountChange(accountKey);
    const account = state.accounts[accountKey] ||= {};
    const id = environmentId || `desktop-${state.deviceId}-${accountKey.slice(0, 12)}`;
    const request = async (route, body, token = account.token) => {
      const response = await fetchImpl(`${connection.serverUrl}${route}`, { method: 'POST', redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...connection.headers },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        if (current === generation && !stopped && [401, 403].includes(response.status)) {
          await denyActiveAccount('企业身份验证失败，请重新登录或联系管理员。');
          if (response.status === 401) { delete account.token; save(); }
        }
        const details = await response.json().catch(() => null);
        if (response.status === 503 && details?.error === 'New API 没有返回可用模型，请先配置渠道') {
          throw new Error('Moss Server 暂未提供可用的文本模型，请检查 Router 渠道。');
        }
        throw new Error(`控制平面请求失败 (${response.status})，请重试。`);
      }
      return response.json();
    };
    const heartbeat = { id, epoch, kind, name: kind === 'cloud' ? '我的云电脑' : os.hostname(), platform: process.platform, version, status: await getStatus(), schedules: account.scheduleReports || [] };
    if (!account.token && !connection.authToken) return;
    const response = await request(account.token ? '/api/v1/hosts/heartbeat' : '/api/v1/hosts/enroll', heartbeat, account.token || connection.authToken);
    if (response.token) { account.token = response.token; save(); }
    if (current !== generation || stopped) return;
    await applyAccountAccess(response.access || { allowed: true }, accountKey);
    if (response.access?.allowed === false || current !== generation || stopped) return;
    await applyPolicy(response.policy, response.modelConfig || null);
    if (current !== generation || stopped) return;
    account.mailbox = response.mailbox === true;
    account.scheduleReports = await applyAutomation(response.schedules || [], accountKey, () => current === generation && !stopped);
    save();
    // Persist an acknowledgement before sending it. Network failures retry the
    // acknowledgement, never the already accepted command's side effect.
    account.acks ||= [];
    for (const command of response.commands || []) {
      if (current !== generation || stopped) return;
      let error;
      try { await execute(command); } catch (cause) { error = cause instanceof Error ? cause.message : String(cause); }
      account.acks.push({ id: command.id, epoch, state: error ? 'failed' : 'succeeded', error }); save();
    }
    while (account.acks.length) {
      if (current !== generation || stopped) return;
      const ack = account.acks[0];
      await request(`/api/v1/hosts/${id}/commands/${ack.id}`, ack);
      account.acks.shift(); save();
    }
    const events = db.prepare(`SELECT id,event_id AS eventId,occurred_at AS occurredAt,session_id AS sessionId,model,
      input_tokens AS inputTokens,output_tokens AS outputTokens,cache_read_tokens AS cacheReadTokens,cache_write_tokens AS cacheWriteTokens
      FROM usage_events WHERE id>? AND event_id IN (SELECT event_id FROM control_usage_owners WHERE account_key=?) ORDER BY id LIMIT 200`).all(account.usageCursor || 0, accountKey);
    if (events.length && current === generation && !stopped) {
      await request(`/api/v1/hosts/${id}/usage`, { events });
      account.usageCursor = events.at(-1).id; save();
    }
  }
  const refresh = async ({ throwOnError = false } = {}) => {
    if (stopped) return;
    if (busy && busyGeneration !== generation) {
      await busy;
      return refresh({ throwOnError });
    }
    if (!busy) {
      busyGeneration = generation;
      busy = tick().catch(error => { onError(error); return error; }).finally(() => { busy = null; });
    }
    const error = await busy;
    if (throwOnError && error) throw error;
  };
  return {
    attributeSession(sessionId) {
      if (activeAccount) db.prepare('INSERT OR IGNORE INTO control_session_owners(session_id,account_key) VALUES(?,?)').run(sessionId, activeAccount);
    },
    ownsSession: sessionId => ownsSession(activeAccount, sessionId),
    getServiceConnection() {
      const token = activeAccount && state.accounts[activeAccount]?.token;
      return token && activeConnection ? { ...activeConnection, authToken: token, deviceToken: token } : null;
    },
    getDeviceCredential() { return activeAccount ? state.accounts[activeAccount]?.token : null; },
    isMailboxAssigned() { return activeAccount && state.accounts[activeAccount]?.mailbox === true; },
    attributeUsage(eventId) {
      if (activeAccount) db.prepare('INSERT OR IGNORE INTO control_usage_owners(event_id,account_key) VALUES(?,?)').run(eventId, activeAccount);
    },
    invalidate() { generation++; activeAccount = null; activeConnection = null; onAccountChange(null); if (busy) void busy.finally(refresh); },
    start() { stopped = false; void refresh(); timer ||= setInterval(() => void refresh(), 30000); timer.unref?.(); },
    refresh,
    async stop() { stopped = true; clearInterval(timer); timer = null; await busy; },
  };
}
