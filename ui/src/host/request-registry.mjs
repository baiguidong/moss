import { EventEmitter } from 'node:events';
import { AsyncLocalStorage } from 'node:async_hooks';

const requestContext = new AsyncLocalStorage();
export const runWithHostRequestContext = (context, operation) => requestContext.run(context, operation);
export const getHostRequestContext = () => requestContext.getStore();

export function createRequestRegistry(electronIpc) {
  const handlers = new Map();
  const pending = new Map();
  function dispatch(method, handler, context, args) {
    const input = args[0];
    const key = ['agent:send', 'agent:approve-plan', 'agent:reject-plan'].includes(method)
      ? 'turn:' + String(input?.sessionId || '').trim()
      : ['agent:answer-question', 'agent:reject-question'].includes(method) ? 'question:' + input?.requestId
      : method === 'host:confirmations-respond' ? 'confirmation:' + input?.id
      : method === 'workspace.write-file' ? 'write:' + input?.sessionId : null;
    if (!key) return handler(context, ...args);
    const web = context?.transport === 'web';
    const entry = pending.get(key) || { web, count: 0 };
    if (entry.count && (entry.web !== web || web || !key.startsWith('turn:'))) {
      throw new Error('另一项操作正在处理，请等待完成后再试。');
    }
    entry.count++;
    pending.set(key, entry);
    const release = () => { if (!--entry.count) pending.delete(key); };
    try {
      const result = handler(context, ...args);
      if (result && typeof result.then === 'function') return Promise.resolve(result).finally(release);
      release();
      return result;
    } catch (error) { release(); throw error; }
  }
  const events = new EventEmitter();
  events.setMaxListeners(100);
  let beginTiming;
  return {
    setTimingObserver(observer) { beginTiming = observer; },
    handle(method, handler) {
      const invoke = (context, ...args) => requestContext.run(context, () => {
        const finish = beginTiming?.(method);
        if (!finish) return dispatch(method, handler, context, args);
        try {
          const result = dispatch(method, handler, context, args);
          if (result && typeof result.then === 'function') return Promise.resolve(result).finally(finish);
          finish();
          return result;
        } catch (error) { finish(); throw error; }
      });
      handlers.set(method, invoke);
      electronIpc?.handle(method, invoke);
    },
    removeHandler(method) {
      handlers.delete(method);
      electronIpc?.removeHandler(method);
    },
    on: (...args) => electronIpc?.on(...args),
    has: method => handlers.has(method),
    async invoke(method, context, ...args) {
      const handler = handlers.get(method);
      if (!handler) throw new Error(`Unknown Host method: ${method}`);
      // A Web caller has an authenticated context, never a fabricated sender.
      return handler(context, ...args);
    },
    publish(method, payload) { events.emit('event', method, payload); },
    subscribe(listener) {
      events.on('event', listener);
      return () => events.off('event', listener);
    },
  };
}
