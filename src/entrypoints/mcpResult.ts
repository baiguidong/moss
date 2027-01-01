import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

/**
 * MCP clients that validate an advertised outputSchema require the matching
 * structuredContent field on successful tool calls. Keep the text fallback
 * while attaching the structured result when the tool returned an object.
 */
export function addStructuredContent(
  result: CallToolResult,
  data: unknown,
): CallToolResult {
  return data && typeof data === 'object' && !Array.isArray(data)
    ? { ...result, structuredContent: data as Record<string, unknown> }
    : result
}
