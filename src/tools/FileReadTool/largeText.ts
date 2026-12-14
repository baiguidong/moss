import type { ToolUseContext } from '../../Tool.js'
import type { AssistantMessage } from '../../types/message.js'
import { getAutoCompactThreshold, getEffectiveContextWindowSize } from '../../services/compact/autoCompact.js'
import { countTokensWithAPI } from '../../services/tokenEstimation.js'
import { addLineNumbers } from '../../utils/file.js'
import { normalizeModelStringForAPI } from '../../utils/model/model.js'
import { getSessionMossBaseUrl } from '../../utils/sessionApiOverrides.js'
import { firstReadPage } from './firstReadPage.js'
import { getDefaultFileReadingLimits, MaxFileReadTokenExceededError } from './limits.js'
import { FileTooLargeError, readFileInRange } from '../../utils/readFileInRange.js'
import { getTokenCountFromUsage, getTokenUsage, tokenCountWithEstimation } from '../../utils/tokens.js'

// Streamed tool calls from one assistant response share its id and file cache.
const sharedRoomHint = ' Even with allow_large, this is more than fits in the context you have left this turn (other large reads in the same turn share that room).'
const responseUsage = new WeakMap<ToolUseContext['readFileState'], { id: string; spent: number }>()
const fourByteModels = new Set([
  'claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku', 'claude-3-5-sonnet', 'claude-3-5-haiku', 'claude-3-7-sonnet',
  'claude-opus-4-0', 'claude-opus-4-1', 'claude-opus-4-5', 'claude-opus-4-6',
  'claude-sonnet-4-0', 'claude-sonnet-4-5', 'claude-sonnet-4-6', 'claude-haiku-4-5',
])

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
  return sharedRoomHint
}

export async function readLargeText(
  path: string,
  startLine: number,
  limit: number | undefined,
  normalTokens: number,
  context: ToolUseContext,
  parent?: AssistantMessage,
  pages?: string,
) {
  const capacity = largeReadCapacity(normalTokens, context, parent)
  const id = parent?.message.id
  let turn = responseUsage.get(context.readFileState)
  if (!turn || !id || turn.id !== id) {
    turn = { id: id ?? '', spent: 0 }
    if (id) responseUsage.set(context.readFileState, turn)
  }
  const remaining = () => {
    const tokens = capacity - turn.spent
    if (tokens < 1) throw new Error('Too little context remains for this Read. Compact the conversation before retrying.')
    return tokens
  }
  const initialRoom = remaining()
  const signal = context.abortController.signal
  const defaultBytes = context.fileReadingLimits?.maxSizeBytes ?? getDefaultFileReadingLimits().maxSizeBytes
  // The read bound is separate from the token charge. Allow enough bytes to
  // measure the numbered selection, including for a targeted range in a larger file.
  const model = normalizeModelStringForAPI(context.options.mainLoopModel)
    .toLowerCase().replace(/[._]/g, '-').replace(/-\d{8}$/, '')
  const bytesPerToken = !model || fourByteModels.has(model) ? 4 : 3
  const raisedBytes = Math.max(defaultBytes, initialRoom * bytesPerToken * 3)
  const maxBytes = limit === undefined ? raisedBytes : Math.max(normalTokens * 128, raisedBytes)
  const raw = await readFileInRange(path, startLine - 1, limit, maxBytes, signal, {
    truncateOnByteLimit: true, keepFirstLinePrefix: true,
  })
  signal.throwIfAborted()
  if (raw.truncatedByBytes) {
    if (limit === undefined) throw new FileTooLargeError(raw.totalBytes, maxBytes)
    throw new Error('The requested line range exceeds the available Read budget. Reduce limit and continue with offset.')
  }

  const numbered = addLineNumbers({ content: raw.content, startLine })
  const estimate = Math.ceil(Buffer.byteLength(numbered) / 2)
  const wholeFile = startLine === 1 && limit === undefined && pages === undefined
  let tokens = estimate
  const endpoint = getSessionMossBaseUrl() || process.env.MOSS_MODEL_BASE_URL
  if (endpoint && estimate > initialRoom / 4 && (wholeFile || numbered.length <= initialRoom * 128)) {
    tokens = await countTokensWithAPI(numbered, signal) ?? estimate
  }
  signal.throwIfAborted()
  // Another read in the same response may have claimed room during the count.
  const room = remaining()
  if (tokens <= room) {
    turn.spent += tokens
    return raw
  }
  if (!wholeFile) {
    throw new MaxFileReadTokenExceededError(tokens, room, sharedRoomHint)
  }
  const cap = Math.min(normalTokens, room)
  const page = firstReadPage(raw.content, tokens, cap)
  const fraction = page.content.length / Math.max(1, raw.content.length)
  turn.spent += Math.min(room, Math.ceil(tokens * fraction) + 128)
  return {
    ...raw, content: page.content, lineCount: page.count, readBytes: Buffer.byteLength(page.content),
    truncatedByBytes: true, truncatedFirstLine: page.byCharacters,
  }
}
