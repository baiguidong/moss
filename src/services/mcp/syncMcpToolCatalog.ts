import type { AppState } from '../../state/AppStateStore.js'
import type { Tool } from '../../Tool.js'
import type { MCPServerConnection } from './types.js'
import { onMcpToolCatalog } from './catalogUpdates.js'
import { areMcpConfigsEqual, fetchToolsForClient, getMcpToolCatalogState } from './client.js'
import { toolBelongsToMcpServer } from './mcpStringUtils.js'

// Sessions without the interactive connection manager still need live tools.
export function syncMcpToolCatalog(
  getAppState: () => AppState,
  setAppState: (update: (prev: AppState) => AppState) => void,
) {
  let active = true
  const unsubscribeCatalog = onMcpToolCatalog(async update => {
    if (!update.check.schemaRevision || update.check.catalogStale) return
    const connection = getAppState().mcp.clients.find(
      (c: MCPServerConnection) => c.name === update.name,
    )
    if (
      connection?.type !== 'connected' || connection.deferredTools ||
      connection.connectionStartedAt !== update.connectionStartedAt ||
      !areMcpConfigsEqual(connection.config, update.config)
    ) return
    const tools = await fetchToolsForClient(connection)
    setAppState(prev => {
      if (
        !active || !prev.mcp.clients.includes(connection) ||
        getMcpToolCatalogState(connection).revision !== update.check.schemaRevision
      ) return prev
      return {
        ...prev,
        mcp: {
          ...prev.mcp,
          tools: [
            ...prev.mcp.tools.filter((tool: Tool) => !toolBelongsToMcpServer(tool, update.name)),
            ...tools,
          ],
        },
      }
    })
  })
  return () => {
    active = false
    unsubscribeCatalog()
  }
}
