import { setTimeout as delay } from 'node:timers/promises'
import { registerCleanup } from '../../utils/cleanupRegistry.js'
import { getMcpToolsCommandsAndResources, type McpConnectionResult } from './client.js'
import { filterMcpServersByPolicy, getMcpReconnectBlockReason } from './config.js'
import type { MCPServerConnection } from './types.js'

function canRetry(client: MCPServerConnection) {
  return client.type === 'failed' && client.config.type === 'http' &&
    [500, 502, 503, 504].includes(client.httpStatus ?? 0)
}

/** Retry only a failed handshake. Never close a newer connection or replay a tool call. */
export async function retryHeadlessMcpConnection(
  initial: MCPServerConnection,
  {
    current,
    publish,
    pendingChanges,
    connect = getMcpToolsCommandsAndResources,
    wait = (ms, signal) => delay(ms, undefined, { signal, ref: false }),
  }: {
    current: () => MCPServerConnection | undefined
    publish: (result: McpConnectionResult) => void
    pendingChanges?: () => Promise<unknown> | undefined
    connect?: typeof getMcpToolsCommandsAndResources
    wait?: (ms: number, signal: AbortSignal) => Promise<void>
  },
): Promise<void> {
  if (!canRetry(initial)) return
  const { name, config } = initial
  const controller = new AbortController()
  const unregister = registerCleanup(async () => controller.abort())
  let expected = initial
  const allowed = () => !controller.signal.aborted && current() === expected &&
    !getMcpReconnectBlockReason(name, config) &&
    (config.scope !== 'dynamic' || !filterMcpServersByPolicy({ [name]: config }).blocked.length)
  try {
    for (const ms of [500, 1500, 4000]) {
      await wait(ms, controller.signal)
      if (pendingChanges) await pendingChanges()
      if (!allowed()) return
      // The connection pool retires failed entries and shares concurrent handshakes.
      let result: McpConnectionResult | undefined
      await connect(value => { result = value }, { [name]: config })
      if (!result) return
      // A setMcpServers call may be replacing this client while we fetch its catalog.
      if (pendingChanges) await pendingChanges()
      if (!allowed()) {
        if (result.client.type === 'connected' && current() !== result.client) {
          await result.client.cleanup()
        }
        return
      }
      publish(result)
      expected = result.client
      if (!canRetry(expected)) return
    }
  } catch (error) {
    if (!controller.signal.aborted) throw error
  } finally {
    unregister()
  }
}
