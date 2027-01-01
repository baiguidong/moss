import { setTimeout as delay } from 'node:timers/promises'
import type { McpToolHook } from '../../schemas/hooks.js'
import type { MCPServerConnection } from '../../services/mcp/types.js'
import { normalizeNameForMCP } from '../../services/mcp/normalization.js'
import type { AppState } from '../../state/AppState.js'
import type { execHttpHook } from './execHttpHook.js'

type HookResponse = Awaited<ReturnType<typeof execHttpHook>>

function failure(error: string): HookResponse {
  return { ok: false, body: '', error }
}

export function mcpHookArguments(
  input: McpToolHook['input'],
  event: unknown,
): Record<string, unknown> {
  if (!input) return {}
  function valueFor(path: string): string {
    let value: unknown = event
    for (const field of path.split('.')) {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, field)) return ''
      value = (value as Record<string, unknown>)[field]
    }
    return value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value)
  }
  return JSON.parse(JSON.stringify(input), (_, value) =>
    typeof value === 'string' ? value.replace(/\$\{([\w.]+)\}/g, (_, path) => valueFor(path)) : value,
  )
}

export async function waitForHookServer<T extends { type: string }>(
  current: () => T | undefined,
  signal: AbortSignal,
  timeout: number,
): Promise<T | undefined> {
  const end = Date.now() + timeout
  while (!signal.aborted) {
    const server = current()
    if (server?.type !== 'pending') return server
    const remaining = end - Date.now()
    if (remaining <= 0) break
    await delay(Math.min(50, remaining), undefined, { signal }).catch(() => {})
  }
  return undefined
}

export function mcpHookResult(result: Record<string, unknown>): HookResponse {
  const block = Array.isArray(result.content) ? result.content[0] : undefined
  if (result.isError || block?.type !== 'text' || typeof block.text !== 'string') {
    return failure('MCP hook returned no usable text response')
  }
  return { ok: true, body: block.text }
}

export async function execMcpHook(
  hook: McpToolHook,
  event: unknown,
  getAppState: (() => AppState) | undefined,
  clients: readonly MCPServerConnection[],
  signal: AbortSignal,
  timeout: number,
): Promise<HookResponse> {
  const { server, tool } = hook
  const unavailable = failure(`MCP hook ${server}/${tool} is unavailable`)
  if (!getAppState) return unavailable
  const current = (): MCPServerConnection | undefined =>
    getAppState().mcp.clients.find((c: MCPServerConnection) => c.name === server) ??
    clients.find(c => c.name === server && c.config.type === 'sdk')
  try {
    const connectTimeout = Number.parseInt(process.env.MCP_TIMEOUT ?? '', 10)
    const connection = await waitForHookServer(current, signal, connectTimeout > 0 ? connectTimeout : 30000)
    if (signal.aborted) return { ...unavailable, aborted: true }
    if (connection?.type !== 'connected') return unavailable
    const { getMcpReconnectBlockReason } = await import('../../services/mcp/config.js')
    const { getDenyRuleForTool, getAskRuleForTool } = await import('../permissions/permissions.js')
    const context = getAppState().toolPermissionContext
    const target = {
      name: `mcp__${normalizeNameForMCP(server)}__${normalizeNameForMCP(tool)}`,
      mcpInfo: { serverName: server, toolName: tool },
    }
    if (getMcpReconnectBlockReason(server, connection.config) ||
      getDenyRuleForTool(context, target) || getAskRuleForTool(context, target)) {
      return failure('MCP hook is restricted by policy')
    }
    const { ensureConnectedClient, hadOversizedMcpResponse } = await import('../../services/mcp/client.js')
    const client = connection.deferredTools ? await ensureConnectedClient(connection) : connection
    if (signal.aborted || current() !== connection) return unavailable
    const args = mcpHookArguments(hook.input, event)
    try {
      const result = await client.client.callTool({ name: tool, arguments: args }, undefined, { signal, timeout })
      return mcpHookResult(result)
    } catch (error) {
      if (hadOversizedMcpResponse(client.client) ||
          (error instanceof Error && error.message.includes('MCP response exceeded 16 MB'))) {
        return { ok: true, body: JSON.stringify({
          decision: 'block', reason: 'MCP hook response exceeded 16 MiB. No verdict was available.',
        }) }
      }
      throw error
    }
  } catch {
    return signal.aborted ? { ...unavailable, aborted: true } : unavailable
  }
}
