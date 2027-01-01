export type McpTimeoutReason = 'first_byte' | 'idle_progress' | 'total'

export function toolTimeoutMs(server: number | undefined, fallback: number): number {
  const value = server !== undefined && server >= 1000 ? server : fallback
  return Math.min(2147483647, Math.max(1000, value))
}

export type McpTimeoutPolicy = {
  firstByteTimeoutMs: number
  idleProgressTimeoutMs: number
  maxTotalTimeoutMs: number
}

function positive(value: string | undefined): number | undefined {
  const ms = Number(value)
  return Number.isSafeInteger(ms) && ms > 0 ? Math.min(ms, 2147483647) : undefined
}

export function configuredToolTimeoutMs(
  serverTimeout?: number,
  env: Record<string, string | undefined> = process.env,
): number | undefined {
  const configured = positive(env.MCP_TOOL_TIMEOUT)
  if (serverTimeout !== undefined && Number.isFinite(serverTimeout) && serverTimeout >= 1000) {
    return toolTimeoutMs(serverTimeout, 1000)
  }
  return configured === undefined ? undefined : toolTimeoutMs(undefined, configured)
}

export function getMcpToolTimeoutPolicy(
  serverTimeout?: number,
  env: Record<string, string | undefined> = process.env,
): McpTimeoutPolicy {
  const configured = configuredToolTimeoutMs(serverTimeout, env)
  return {
    firstByteTimeoutMs: positive(env.MCP_TOOL_FIRST_BYTE_TIMEOUT) ?? configured ?? 30_000,
    idleProgressTimeoutMs: positive(env.MCP_TOOL_IDLE_TIMEOUT) ?? configured ?? 30_000,
    maxTotalTimeoutMs: configured ?? 100_000_000,
  }
}

export type McpTimeoutState = {
  startedAt: number
  firstByteAt?: number
  lastProgressAt?: number
}

export function nextMcpTimeout(
  policy: McpTimeoutPolicy,
  state: McpTimeoutState,
  now: number,
): { at: number; reason: McpTimeoutReason } {
  const totalAt = state.startedAt + policy.maxTotalTimeoutMs
  if (now >= totalAt) return { at: totalAt, reason: 'total' }
  const at = state.firstByteAt === undefined
    ? state.startedAt + policy.firstByteTimeoutMs
    : (state.lastProgressAt ?? state.firstByteAt) + policy.idleProgressTimeoutMs
  if (totalAt <= at) return { at: totalAt, reason: 'total' }
  return { at, reason: state.firstByteAt === undefined ? 'first_byte' : 'idle_progress' }
}

export class McpToolTimeoutError extends Error {
  readonly reason: McpTimeoutReason

  constructor(serverName: string, toolName: string, reason: McpTimeoutReason, timeoutMs: number) {
    super(
      `MCP server "${serverName}" tool "${toolName}" timed out (${reason}) after ${Math.floor(timeoutMs / 1000)}s`,
    )
    this.name = 'McpToolTimeoutError'
    this.reason = reason
  }
}

export type ElicitationWaitResult<T> =
  | { kind: 'resolved'; value: T }
  | { kind: 'timeout' }
  | { kind: 'aborted' }

/** Race an elicitation response without conflating it with an MCP tool timeout. */
export async function waitForMcpElicitation<T>(params: {
  promise: Promise<T>
  signal: AbortSignal
  timeoutMs: number
}): Promise<ElicitationWaitResult<T>> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  let abortHandler: (() => void) | undefined
  try {
    return await new Promise<ElicitationWaitResult<T>>(resolve => {
      timeoutId = setTimeout(() => resolve({ kind: 'timeout' }), params.timeoutMs)
      abortHandler = () => resolve({ kind: 'aborted' })
      if (params.signal.aborted) {
        resolve({ kind: 'aborted' })
        return
      }
      params.signal.addEventListener('abort', abortHandler, { once: true })
      void params.promise.then(
        value => resolve({ kind: 'resolved', value }),
        () => resolve({ kind: 'aborted' }),
      )
    })
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
    if (abortHandler) params.signal.removeEventListener('abort', abortHandler)
  }
}
