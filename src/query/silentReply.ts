import { SYNTHETIC_OUTPUT_TOOL_NAME } from '../tools/SyntheticOutputTool/SyntheticOutputTool.js'
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages.mjs'
import { hasToolCallInCurrentTurn } from '../utils/messages.js'

const backgroundSources = new Set([
  'compact', 'prompt_suggestion', 'away_summary', 'agent_summary',
  'resume_cache_warm', 'hook_prompt', 'comparison_fork',
])

type Reply = {
  message: Pick<BetaMessage, 'content' | 'stop_reason'>
  isApiErrorMessage?: boolean
}

export function shouldRetryEmptyRefusal(
  source: string,
  request: Parameters<typeof hasToolCallInCurrentTurn>[0],
  reply: readonly Reply[],
): boolean {
  return !backgroundSources.has(source) &&
    reply.every(m => !m.isApiErrorMessage && m.message.content.every(b =>
      b.type === 'thinking' || b.type === 'redacted_thinking' ||
      (b.type === 'text' && !b.text.trim()),
    )) && !hasToolCallInCurrentTurn(request, SYNTHETIC_OUTPUT_TOOL_NAME)
}

export function shouldRetrySilentReply(
  source: string,
  request: Parameters<typeof hasToolCallInCurrentTurn>[0],
  reply: readonly Reply[],
  streamStopReason: string | null,
): boolean {
  const reason = reply.at(-1)?.message.stop_reason ?? streamStopReason
  if (reason !== 'end_turn' && reason !== 'stop_sequence') return false
  if (backgroundSources.has(source) || reply.at(-1)?.isApiErrorMessage) return false
  if (reply.some(m => m.message.content.some(b => b.type === 'text' && b.text.trim()))) {
    return false
  }

  // A StructuredOutput call already delivered the result for this user turn.
  return !hasToolCallInCurrentTurn(request, SYNTHETIC_OUTPUT_TOOL_NAME)
}
