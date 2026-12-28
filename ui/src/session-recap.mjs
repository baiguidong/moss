import { randomUUID } from 'node:crypto';
import { isTopLevelUserMessage } from './shared/turn-changes.mjs';

const idleDelay = 30 * 60_000;
const isRecap = event => event.type === 'system' && event.subtype === 'away_summary' && !event.isSidechain && !event.parent_tool_use_id;
const lastTurn = record => record.history?.findLast(isTopLevelUserMessage)?.uuid;

// Model transcripts omit desktop-only recaps. Restore them only for surviving turns.
export function preserveSessionRecaps(current, incoming) {
  if (!current || !incoming || current === incoming) return incoming;
  const saved = new Map();
  for (const event of current) {
    if (isRecap(event) && event.recapTurnId) saved.set(event.recapTurnId, event);
  }
  if (!saved.size) return incoming;
  const merged = [];
  let turn;
  for (const event of incoming) {
    if (isTopLevelUserMessage(event)) {
      if (saved.has(turn)) merged.push(saved.get(turn));
      turn = event.uuid;
    }
    if (!isRecap(event) || !saved.has(turn)) merged.push(event);
  }
  if (saved.has(turn)) merged.push(saved.get(turn));
  return merged;
}

export function createSessionRecap({ getSessionRecord, getRuntime, timeoutMs = 120_000,
  enabled = () => true, blocked = () => false, publish = () => {} }) {
  const active = new WeakMap();
  const timers = new WeakMap();
  function interrupt(record) {
    clearTimeout(timers.get(record));
    timers.delete(record);
    active.get(record)?.controller.abort();
  }

  function schedule(record) {
    const runtime = record.runtime;
    if (!enabled() || record.deleted || record.isSubAgent || record.agentMode === 'remote-direct' ||
        !(runtime?.recapCacheExpiresAt > Date.now() + idleDelay + timeoutMs)) return;
    const turn = lastTurn(record);
    if (!turn) return;
    clearTimeout(timers.get(record));
    const timer = setTimeout(() => {
      timers.delete(record);
      if (record.runtime !== runtime || record.deleted || record.archivedAt || record.busy || record.pendingPlanApproval ||
          !enabled() || blocked(record) || active.has(record) || lastTurn(record) !== turn ||
          !(runtime.recapCacheExpiresAt > Date.now() + timeoutMs) ||
          isRecap(record.history.findLast(event => isTopLevelUserMessage(event) || isRecap(event)))) return;
      void generate(record, randomUUID(), false, runtime).catch(() => {});
    }, idleDelay);
    timer.unref();
    timers.set(record, timer);
  }

  async function sessionRecap({ sessionId, id, cancel = false, refresh = false, dismiss = false }) {
    const record = getSessionRecord(sessionId);
    if (record.deleted || record.isSubAgent || record.agentMode === 'remote-direct') throw new Error('请选择本地对话或工作会话。');
    if (typeof id !== 'string' || !id || id.length > 100) throw new Error('无效的回顾标识。');
    const current = active.get(record);
    if (dismiss) {
      const event = record.history.find(item => isRecap(item) && item.uuid === id);
      if (event && !event.dismissed) {
        const index = record.history.indexOf(event);
        const turn = record.history.slice(0, index).findLast(isTopLevelUserMessage);
        record.history[index] = { ...event, dismissed: true, recapTurnId: event.recapTurnId || turn?.uuid };
        publish(record, index);
      }
      return null;
    }
    if (cancel) {
      if (current?.id === id) current.controller.abort();
      return null;
    }
    if (current?.id === id) return current.promise;
    if (current) throw new Error('正在生成回顾，请稍候。');
    if (!record.runtime && !record.underlyingSessionId) return { text: '', turns: 0 };
    return generate(record, id, refresh);
  }

  function generate(record, id, refresh, liveRuntime) {
    const turn = lastTurn(record);
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    let onAbort;
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    const query = Promise.resolve().then(async () => {
      const runtime = liveRuntime || await getRuntime(record);
      signal.throwIfAborted();
      if (record.deleted) throw new Error('会话已删除。');
      const result = await runtime.recap(signal, refresh === true);
      signal.throwIfAborted();
      const reply = { ...result, incomplete: Boolean(record.incompleteHistory) };
      if (record.deleted || (liveRuntime && (!enabled() || record.runtime !== liveRuntime || record.busy))) return null;
      if (turn && result.text && lastTurn(record) === turn) {
        const previous = record.history.findLastIndex(event => isTopLevelUserMessage(event) || isRecap(event));
        const index = isRecap(record.history[previous]) ? previous : record.history.length;
        record.history[index] = { type: 'system', subtype: 'away_summary', uuid: randomUUID(), recapTurnId: turn,
          timestamp: new Date().toISOString(), content: reply.text, turns: reply.turns, incomplete: reply.incomplete };
        publish(record, index);
      }
      return reply;
    });
    const promise = Promise.race([query, aborted]).finally(() => {
      signal.removeEventListener('abort', onAbort);
      if (active.get(record)?.id === id) active.delete(record);
    });
    active.set(record, { id, controller, promise });
    return promise;
  }
  return Object.assign(sessionRecap, { schedule, interrupt });
}
