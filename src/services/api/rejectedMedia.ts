import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.mjs'
import type { Message } from '../../types/message.js'

// Gateway positions refer to the final wire request. Adjacent user messages
// are merged and some models lift images out of tool_result, so positions
// alone cannot be used to edit a saved conversation.
export function rejectedMediaKey(
  detail: string,
  wire: readonly BetaMessageParam[],
  history: readonly Message[],
): string | undefined {
  const match = /^messages\.(\d+)\.content\.(\d+)\.(image|document):/i.exec(detail)
  if (!match) return
  const message = wire[Number(match[1])]
  if (message?.role !== 'user' || !Array.isArray(message.content)) return
  const block = message.content[Number(match[2])]
  if (!block) return
  const kind = match[3]!.toLowerCase()
  const candidates = block.type === 'tool_result' && Array.isArray(block.content)
    ? block.content.filter(item => item.type === kind)
    : [block]
  const target = candidates[0]
  if (candidates.length !== 1 || !target || target.type !== kind ||
      (target.type !== 'image' && target.type !== 'document')) return

  // Normalization retains the source object even when the block gets a new
  // cache_control field. Do not match on bytes: two files can be identical.
  let found: string | undefined
  for (const original of history) {
    if (original.type !== 'user' || !Array.isArray(original.message.content)) continue
    for (const [index, outer] of original.message.content.entries()) {
      const items = outer.type === 'tool_result' && Array.isArray(outer.content)
        ? outer.content : [outer]
      for (const [inner, item] of items.entries()) {
        if ((item.type === 'image' || item.type === 'document') && item.source === target.source) {
          if (found) return
          found = `${original.uuid}:${index}:${inner}:${item.type}`
        }
      }
    }
  }
  return found
}

export function omitRejectedMedia(history: Message[], rejected: ReadonlySet<string>): Message[] {
  if (!rejected.size) return history
  return history.map(message => {
    if (message.type !== 'user' || !Array.isArray(message.message.content)) return message
    let changed = false
    const content = message.message.content.map((block, index) => {
      const replace = <T extends { type: string }>(item: T, inner: number) => {
        if ((item.type !== 'image' && item.type !== 'document') ||
            !rejected.has(`${message.uuid}:${index}:${inner}:${item.type}`)) return item
        changed = true
        const label = item.type === 'image' ? 'Image' : 'Document'
        return { type: 'text' as const, text: `[${label} removed because the API could not process it. Do not retry reading it.]` }
      }
      if (block.type === 'tool_result' && Array.isArray(block.content)) {
        return { ...block, content: block.content.map(replace) }
      }
      return replace(block, 0)
    })
    return changed ? { ...message, message: { ...message.message, content } } : message
  })
}
