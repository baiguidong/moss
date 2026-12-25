export function createSessionRecap({ getSessionRecord, getRuntime, timeoutMs = 120_000 }) {
  const active = new WeakMap();
  return async function sessionRecap({ sessionId, id, cancel = false, refresh = false }) {
    const record = getSessionRecord(sessionId);
    if (record.deleted || record.isSubAgent || record.agentMode === 'remote-direct') throw new Error('请选择本地对话或工作会话。');
    if (typeof id !== 'string' || !id || id.length > 100) throw new Error('无效的回顾标识。');
    const current = active.get(record);
    if (cancel) {
      if (current?.id === id) current.controller.abort();
      return null;
    }
    if (current?.id === id) return current.promise;
    if (current) throw new Error('正在生成回顾，请稍候。');
    if (!record.runtime && !record.underlyingSessionId) return { text: '', turns: 0 };
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    let onAbort;
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    const query = Promise.resolve().then(async () => {
      const runtime = await getRuntime(record);
      signal.throwIfAborted();
      if (record.deleted) throw new Error('会话已删除。');
      const result = await runtime.recap(signal, refresh === true);
      signal.throwIfAborted();
      return { ...result, incomplete: Boolean(record.incompleteHistory) };
    });
    const promise = Promise.race([query, aborted]).finally(() => {
      signal.removeEventListener('abort', onAbort);
      if (active.get(record)?.id === id) active.delete(record);
    });
    active.set(record, { id, controller, promise });
    return promise;
  };
}
