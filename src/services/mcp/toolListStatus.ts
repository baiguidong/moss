import type { MCPServerConnection } from './types.js'

export function failedToolLists(clients: readonly MCPServerConnection[]): string[] {
  return [...new Set(clients.flatMap(client =>
    client.type === 'connected' && client.toolListFailed ? [client.name] : [],
  ))].sort()
}

export function toolListFailureNotice(names: string[]): string {
  return 'These MCP servers are connected, but their tools failed to load. ' +
    'The tools are temporarily unavailable. Do not assume the servers have no tools. ' +
    'Server names: ' + JSON.stringify(names)
}
