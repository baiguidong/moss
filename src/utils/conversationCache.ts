import { getCacheControl, getPromptCachingEnabled } from '../services/api/claude.js'
import { SYNTHETIC_MODEL } from './messages.js'
import type { EffortValue } from './effort.js'

export type CachedReply = {
  type: 'assistant'
  timestamp: string
  message: { model: string }
  isApiErrorMessage?: boolean
}
type CacheEvent = CachedReply | { type: string; subtype?: string }

// Acknowledging the cost once covers further choices until another reply.
const confirmed = new WeakSet<CachedReply>()

export function cachedReply(
  messages: readonly CacheEvent[],
  now = Date.now(),
  ttl = getCacheControl({ querySource: 'repl_main_thread', message: true }).ttl === '1h'
    ? 3_600_000 : 300_000,
): CachedReply | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.type === 'system' && m.subtype === 'compact_boundary') break
    if (m.type !== 'assistant' || !('message' in m) || m.isApiErrorMessage || m.message.model === SYNTHETIC_MODEL) continue
    const age = now - Date.parse(m.timestamp)
    if (age >= 0 && age < ttl && getPromptCachingEnabled(m.message.model)) return m
    break
  }
  return undefined
}

export function confirmCacheChange(reply?: CachedReply): void {
  if (reply) confirmed.add(reply)
}

export function needsModelWarning(reply: CachedReply | undefined, model: string): boolean {
  return !!reply && !confirmed.has(reply) && reply.message.model !== model
}

export function needsEffortWarning(
  reply: CachedReply | undefined,
  current: EffortValue | undefined,
  next: EffortValue | undefined,
): boolean {
  if (!reply || confirmed.has(reply) || current === next) return false
  // Only prompt for models known to invalidate the cache on effort changes.
  return /(?:^|\/)claude-(?:opus|sonnet)-4-6(?:$|-|\[)/i.test(reply.message.model)
}
