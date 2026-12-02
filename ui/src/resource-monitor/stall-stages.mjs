let begin;
export function setStageObserver(observer) { begin = observer; }

export async function measureStage(name, operation) {
  const finish = begin?.(name);
  try { return await operation(); } finally { finish?.(); }
}
