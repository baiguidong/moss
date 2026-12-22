import type { Tools } from '../Tool.js'
import { toolBelongsToMcpServer } from '../services/mcp/mcpStringUtils.js'
import type { MCPServerConnection } from '../services/mcp/types.js'
import type { DynamicMcpState } from './print.js'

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
