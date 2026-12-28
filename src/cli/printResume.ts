import { asSessionId } from '../types/ids.js'
import { ENTER_PLAN_MODE_TOOL_NAME } from '../tools/EnterPlanModeTool/constants.js'
import { EXIT_PLAN_MODE_TOOL_NAME } from '../tools/ExitPlanModeTool/constants.js'
import { runWithSessionIdContext } from '../utils/sessionIdContext.js'
import { validateUuid } from '../utils/uuid.js'

type ResumeMessage = {
  type: string
  permissionMode?: string
  message?: { content?: unknown }
}

export function endedInPlanMode(messages: readonly ResumeMessage[]): boolean {
  // The last prompt can be followed by a mode change in the same turn.
  const completed = new Set<string>()
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!
    const content = message.message?.content
    if (message.type === 'user') {
      if (message.permissionMode) return message.permissionMode === 'plan'
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === 'tool_result' && !block.is_error && typeof block.tool_use_id === 'string') {
            completed.add(block.tool_use_id)
          }
        }
      }
    } else if (message.type === 'assistant' && Array.isArray(content)) {
      for (let index = content.length - 1; index >= 0; index--) {
        const block = content[index]
        if (block?.type !== 'tool_use' || !completed.has(block.id)) continue
        if (block.name === EXIT_PLAN_MODE_TOOL_NAME) return false
        if (block.name === ENTER_PLAN_MODE_TOOL_NAME) return true
      }
    }
  }
  return false
}

export function withPrintResumeSession<T>(
  sessionId: string,
  engineDir: string | null,
  run: () => T,
): T {
  if (!validateUuid(sessionId)) throw new Error('Invalid session ID in transcript')
  return runWithSessionIdContext(asSessionId(sessionId), engineDir, run)
}
