// Model history and the execution schema accept decimal literals. The repair
// step only interprets integer strings when deciding to omit or replace a key.
export function readDecimal(value: unknown): unknown {
  if (typeof value !== 'string' || !/^[-+]?\d+(\.\d+)?$/.test(value.trim())) return value
  const number = Number(value)
  return Number.isFinite(number) ? number : value
}

function rangeNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && /^[-+]?\d+$/.test(value.trim())) return Number(value)
  return undefined
}

export function normalizeReadRange(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const args: Record<string, unknown> = { ...input }
  for (const key of ['offset', 'limit'] as const) {
    const value = args[key]
    if (Array.isArray(value) && value.length === 1) args[key] = value[0]
  }
  const offset = rangeNumber(args.offset)
  const limit = rangeNumber(args.limit)
  if (offset !== undefined && offset < 0) delete args.offset
  if (limit !== undefined && limit <= 0) delete args.limit
  if (Object.hasOwn(args, 'length')) {
    const length = rangeNumber(args.length)
    if (!Object.hasOwn(args, 'limit') && length !== undefined && length > 0) args.limit = length
    delete args.length
  }
  delete args.description
  return args
}
