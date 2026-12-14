import type { ToolUseContext } from '../../Tool.js'
import type { AssistantMessage } from '../../types/message.js'
import { getAutoCompactThreshold, getEffectiveContextWindowSize } from '../../services/compact/autoCompact.js'
import { utf8Prefix } from '../../utils/boundedToolOutput.js'
import { readFileInRange } from '../../utils/readFileInRange.js'
import { getTokenCountFromUsage, getTokenUsage, tokenCountWithEstimation } from '../../utils/tokens.js'

// Streamed tool calls from one assistant response share its id and file cache.
const responseUsage = new WeakMap<ToolUseContext['readFileState'], { id: string; spent: number }>()

function largeReadCapacity(
  normalTokens: number,
  context: ToolUseContext,
  parent?: AssistantMessage,
) {
  const model = context.options.mainLoopModel
  const usage = parent && getTokenUsage(parent)
  const used = Math.max(tokenCountWithEstimation(context.messages), usage ? getTokenCountFromUsage(usage) : 0)
  // The rendered result also carries the tool and continuation reminders.
  const available = getEffectiveContextWindowSize(model) - used - 256
  const expanded = Math.floor((getAutoCompactThreshold(model) - used) * 0.7)
  return Math.min(available, Math.max(expanded, normalTokens), context.fileReadingLimits?.maxTokens ?? Infinity)
}

export function largeReadHint(tokens: number, normalTokens: number, context: ToolUseContext, parent?: AssistantMessage) {
  if (!parent) return ''
  const turn = responseUsage.get(context.readFileState)
  const spent = turn && turn.id === parent.message.id ? turn.spent : 0
  if (largeReadCapacity(normalTokens, context, parent) - spent >= tokens) {
    return ' To read it anyway, up to what still fits in your context, call Read again with allow_large: true — only if you genuinely need all of it or the user asked for the whole file.'
  }
  return ' Even with allow_large, this is more than fits in the context you have left this turn (other large reads in the same turn share that room).'
}

export async function readLargeText(
  path: string,
  startLine: number,
  limit: number | undefined,
  normalTokens: number,
  context: ToolUseContext,
  parent?: AssistantMessage,
) {
  const capacity = largeReadCapacity(normalTokens, context, parent)
  const id = parent?.message.id
  let turn = responseUsage.get(context.readFileState)
  if (!id || turn?.id !== id) {
    turn = { id: id ?? '', spent: 0 }
    if (id) responseUsage.set(context.readFileState, turn)
  }
  const remaining = () => {
    const tokens = capacity - turn.spent
    if (tokens < 1) throw new Error('Too little context remains for this Read. Compact the conversation before retrying.')
    return tokens
  }
  // The upstream expanded-range estimate charges numbered text at about two
  // characters/token. Use UTF-8 bytes in Moss so dense Unicode also costs space.
  const initialBudget = remaining()
  const signal = context.abortController.signal
  const raw = await readFileInRange(path, startLine - 1, Math.min(limit ?? Infinity, initialBudget + 1),
    initialBudget * 2, signal, { truncateOnByteLimit: true, keepFirstLinePrefix: true })
  signal.throwIfAborted()

  // Other reads from the same response may have completed during file I/O.
  // Recheck and charge synchronously before publishing any content.
  const tokens = remaining()
  const lines = raw.lineCount ? raw.content.split('\n') : []
  const requestedLines = Math.max(0, Math.min(limit ?? Infinity, raw.totalLines - startLine + 1))
  const lineCost = (line: string, i: number) =>
    Buffer.byteLength(line) + String(startLine + i).length + 1 + (i > 0 ? 1 : 0)
  let bytes = lines.reduce((sum, line, i) => sum + lineCost(line, i), 0)
  const clipped = raw.truncatedByBytes || raw.lineCount < requestedLines || bytes > 2 * tokens
  if (!clipped) {
    turn.spent += Math.ceil(bytes / 2)
    return raw
  }
  if (limit !== undefined) {
    throw new Error(`The requested line range exceeds the available Read budget (${tokens} tokens). Reduce limit and continue with offset.`)
  }

  // Whole-file overflow returns a normal-sized page. Preserve line boundaries,
  // except when the first line alone is too long for even one page.
  const pageBytes = Math.floor(Math.min(tokens, normalTokens) * 2 * 0.85)
  // The release scales the raw first page by the cost of numbering the
  // entire file. Charging only the short line numbers at its beginning
  // consistently gives extra rows on large files.
  let prefixBytes = raw.totalLines // one tab per line
  for (let power = 1; power <= raw.totalLines; power *= 10) {
    prefixBytes += raw.totalLines - power + 1
  }
  const sourceBudget = Math.floor(pageBytes * raw.totalBytes / (raw.totalBytes + prefixBytes))
  let sourceBytes = 0
  let count = 0
  bytes = 0
  while (count < lines.length) {
    const line = lines[count]!
    const lineBytes = Buffer.byteLength(line) + (count > 0 ? 1 : 0)
    const cost = lineCost(line, count)
    if (sourceBytes + lineBytes > sourceBudget || bytes + cost > 2 * tokens) break
    sourceBytes += lineBytes
    bytes += cost
    count++
  }
  const partialLine = raw.truncatedFirstLine || count === 0
  let content: string
  if (count === 0) {
    content = utf8Prefix(lines[0] ?? '', Math.min(sourceBudget, Math.max(0, 2 * tokens - lineCost('', 0))))
    if (!content) throw new Error('Too little context remains for one line of this file. Compact the conversation before retrying.')
    count = 1
    bytes = lineCost(content, 0)
  } else {
    content = lines.slice(0, count).join('\n')
  }
  turn.spent += Math.ceil(bytes / 2) + 128
  return {
    ...raw, content, lineCount: count, readBytes: Buffer.byteLength(content),
    truncatedByBytes: true, truncatedFirstLine: partialLine,
  }
}
