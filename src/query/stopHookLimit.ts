export function stopHookBlockLimit(value: string | undefined): number {
  const raw = value?.trim() ?? ''
  let limit = Number.parseInt(raw, 10)
  // The upstream integer reader recognizes grouped and scientific notation
  // for short values, falling back to a decimal prefix for other inputs.
  if (raw.length <= 32) {
    if (/^[+-]?(\d+(\.\d*)?|\.\d+)[eE][+-]?\d+$/.test(raw)) {
      limit = Number(raw)
    } else if (/^[+-]?\d{1,3}([_,\u00a0\u202f ])\d{3}(?:\1\d{3})*$/.test(raw)) {
      limit = Number(raw.replace(/[_,\u00a0\u202f ]/g, ''))
    }
  }
  return Number.isInteger(limit)
    ? Math.max(Number.MIN_SAFE_INTEGER, Math.min(limit, Number.MAX_SAFE_INTEGER))
    : 8
}

const goalTools = new Set(['SetGoal', 'ProposeGoal', 'PauseGoal', 'GetGoal'])

export function countAfterTools(count: number, tools: readonly { name: string }[]): number {
  // Goal bookkeeping alone does not break a sequence of blocked stops.
  return tools.length && tools.every(tool => goalTools.has(tool.name)) ? count : 0
}
