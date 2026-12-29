import type { Tools } from '../Tool.js'
import type { Command } from '../commands.js'
import { commandBelongsToServer } from '../services/mcp/utils.js'
import { toolBelongsToMcpServer } from '../services/mcp/mcpStringUtils.js'
import type { MCPServerConnection, ScopedMcpServerConfig } from '../services/mcp/types.js'
import type { DynamicMcpState } from './print.js'

export function resolveMcpControlConfig(
  name: string,
  active: ScopedMcpServerConfig | undefined,
  readSettings: (name: string) => ScopedMcpServerConfig | null,
) {
  if (active?.scope === 'dynamic') return active
  return readSettings(name) ?? active ?? null
}

export function updateDynamicMcpCommands(
  existing: readonly Command[],
  changedServers: string[],
  discovered: Command[],
): Command[] {
  return [
    ...existing.filter(command => !changedServers.some(name => commandBelongsToServer(command, name))),
    ...discovered,
  ]
}

/** Compare raw query keys stably. URLSearchParams would also rewrite escapes and bare keys. */
export function dynamicMcpComparisonConfig(config: ScopedMcpServerConfig): ScopedMcpServerConfig {
  if (config.type !== 'http') return config
  const { url } = config
  const start = url.indexOf('?')
  const hash = url.indexOf('#')
  const end = hash < 0 ? url.length : hash
  if (start < 0 || start >= end) return config
  const parts = url.slice(start + 1, end).split('&')
  if (parts.length < 2) return config
  const sorted = parts.map(raw => ({ raw, key: raw.split('=', 1)[0]! }))
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    .map(part => part.raw).join('&')
  return { ...config, url: url.slice(0, start + 1) + sorted + url.slice(end) }
}

export function updateDynamicMcpServer(
  state: DynamicMcpState,
  client: MCPServerConnection,
  tools: Tools,
): DynamicMcpState {
  if (!Object.hasOwn(state.configs, client.name)) return state
  return {
    ...state,
    clients: state.clients.map(c => c.name === client.name ? client : c),
    tools: [
      ...state.tools.filter(t => !toolBelongsToMcpServer(t, client.name)),
      ...tools,
    ],
  }
}
