import type { Tool } from '../../Tool.js'
import type { Message } from '../../types/message.js'
import { TOOL_SEARCH_TOOL_NAME } from '../../tools/ToolSearchTool/constants.js'
import { jsonStringify } from '../../utils/slowOperations.js'
import { zodToJsonSchema } from '../../utils/zodToJsonSchema.js'

export type DeferredToolPlaceholder = {
  type: 'deferred_tool_placeholder'
  name: string
  description: string
  schemaLoaded: false
}

export function createDeferredToolPlaceholder(
  tool: Pick<Tool, 'name'> & { description?: string },
): DeferredToolPlaceholder {
  return {
    type: 'deferred_tool_placeholder',
    name: tool.name,
    description: tool.description ?? 'Schema is loaded by ToolSearch before invocation.',
    schemaLoaded: false,
  }
}

// Responses from overlapping agent requests can have different schemas. Keep
// this dispatch detail on the response identity, outside the saved transcript.
const missingSchemasByResponse = new WeakMap<object, ReadonlySet<string>>()

export function omittedToolSchemas(
  deferred: ReadonlySet<string>,
  sent: readonly ({ name: string } | { type: string })[] | undefined,
): Set<string> {
  if (!deferred.size || !sent?.some(tool => 'name' in tool && tool.name === TOOL_SEARCH_TOOL_NAME)) {
    return new Set()
  }
  const missing = new Set(deferred)
  for (const tool of sent) {
    if ('name' in tool) missing.delete(tool.name)
  }
  return missing
}

export function recordOmittedToolSchemas(response: object, missing: ReadonlySet<string>): void {
  if (missing.size) missingSchemasByResponse.set(response, missing)
}

export function buildSchemaNotSentHint(tool: Pick<Tool, 'name' | 'inputSchema'>, response: object): string | null {
  if (!missingSchemasByResponse.get(response)?.has(tool.name)) return null
  let reference = ''
  try {
    reference = ` For reference, this tool's input schema is: ${jsonStringify(zodToJsonSchema(tool.inputSchema))}`
  } catch {
    // A Zod schema with an unrepresentable type can still be looked up by name.
  }
  return (
    `\n\nThis tool's schema was not sent to the API — it was not in the discovered-tool set derived from message history. ` +
    `Without the schema in your prompt, typed parameters (arrays, numbers, booleans) get emitted as strings and the client-side parser rejects them. ` +
    `Load the tool first: call ${TOOL_SEARCH_TOOL_NAME} with query "select:${tool.name}", then retry this call.${reference}`
  )
}

export function buildMcpSchemaErrorHint(
  tool: Pick<Tool, 'name' | 'inputJSONSchema'>,
  response: object,
  messages: readonly Message[],
): string | null {
  if (!missingSchemasByResponse.get(response)?.has(tool.name) || !tool.inputJSONSchema) return null

  const retry = `call ${TOOL_SEARCH_TOOL_NAME} with query "select:${tool.name}" to load the tool, then call it again.`
  if (messages.some(message => message.type === 'user' && Array.isArray(message.message.content) &&
    message.message.content.some((block: { type: string; content?: unknown }) =>
      block.type === 'tool_result' && typeof block.content === 'string' && block.content.endsWith(retry),
    ))) return null

  try {
    const schema = jsonStringify(tool.inputJSONSchema)
    const prefix = "\n\nThis tool's input schema was not in your prompt when you called it. "
    if (schema.length > 10_000) return prefix + `If the error above is about the input, ${retry}`
    return prefix + `The input schema is: ${schema}\nIf your input does not match this schema, correct it and call the tool again. If it matches, the error above has another cause. If the corrected call fails the same way, ${retry}`
  } catch {
    return null
  }
}
