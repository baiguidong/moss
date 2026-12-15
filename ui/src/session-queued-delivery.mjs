// The renderer owns ordinary waiting rows. One IPC transfers a fixed prefix
// to the same per-session send queue used by ordinary foreground sends.
export function createQueuedDelivery({ getRecord, blocked, schedule, send }) {
  const active = new WeakMap();
  return async function deliver(event, { sessionId, workspace, turnId, targetId, items }) {
    const record = getRecord(sessionId);
    if (record.deleted || record.isSubAgent || record.workModeId === 'conversation' || record.agentMode !== 'local') {
      throw new Error('请选择本地工作会话。');
    }
    if (!Array.isArray(items) || !items.length || items.at(-1)?.clientMessageId !== targetId ||
      items.some(item => item?.sessionId !== sessionId || typeof item.prompt !== 'string' ||
        typeof item.clientMessageId !== 'string' || !item.clientMessageId) ||
      new Set(items.map(item => item.clientMessageId)).size !== items.length) throw new Error('队列已变化。');
    const received = () => new Set(record.history.filter(e => e.type === 'user' && e.clientMessageId).map(e => e.clientMessageId));
    const checkWorkspace = () => {
      if (record.workspace !== workspace || record.deleted) throw new Error('会话或工作区已变化。');
    };
    checkWorkspace();
    const before = received();
    const waiting = items.filter(item => !before.has(item.clientMessageId));
    const handoff = record.queuedHandoff;
    if (waiting.at(-1)?.clientMessageId !== targetId || !turnId || turnId !== record.activeInputTurnId ||
      turnId === record.stoppedInputTurnId || !handoff || handoff.signal.aborted || !record.busy || active.has(record)) {
      return { status: 'nothing_waiting' };
    }
    if (blocked(record)) return { status: 'blocked' };

    const completedCommands = [];
    const release = () => { if (active.get(record) === handoff) active.delete(record); };
    active.set(record, handoff);
    try {
      const delivery = schedule(sessionId, async (signal, accept) => {
        for (let i = 0; i < waiting.length;) {
          signal.throwIfAborted();
          if (blocked(record)) throw new Error('会话正在等待确认。');
          checkWorkspace();
          const group = [waiting[i++]];
          // Plain adjacent chat messages share a model request. Other inputs
          // go through the full foreground command/resource preparation path.
          if (canGroup(group[0])) {
            while (i < waiting.length && waiting[i].mode === group[0].mode && canGroup(waiting[i])) {
              group.push(waiting[i++]);
            }
          }
          const existing = received();
          const pending = group.filter(item => !existing.has(item.clientMessageId));
          if (!pending.length) continue;
          const last = pending.pop();
          const result = await send(event, last, {
            controllerSignal: signal,
            precedingInputs: pending,
            onAccepted: () => {
              accept();
              // The new foreground turn can itself yield once its entire prefix is received.
              if (i === waiting.length) release();
            },
          });
          if (result?.interrupted || !result?.ok) throw new Error('队列发送已停止。');
          if (/^[!/]/.test(last.prompt.trim())) completedCommands.push(last.clientMessageId);
        }
      });
      handoff.abort();
      await delivery;
      return { status: 'finished', completedCommands };
    } finally { release(); }
  };
}

function canGroup(item) {
  return (item.mode === 'chat' || item.mode === 'boss') && item.prompt.trim() && item.prompt.length < 10_000 && !/^[!/@#]/.test(item.prompt.trim()) &&
    !item.prompt.includes('@') && !item.files?.length && !item.resources?.length && !item.skills?.length &&
    !item.agentType && !item.appContext && !item.visualizationAnnotation;
}
