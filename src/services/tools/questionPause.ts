import type { ToolUseBlock } from '@anthropic-ai/sdk/resources/index.mjs'
import { QUESTION_PAUSE_RESULT } from '../../../shared/question-pause.js'
import type { AssistantMessage, Message } from '../../types/message.js'
import { createUserMessage } from '../../utils/messages.js'

export function answeredQuestion(block: ToolUseBlock, message: Message) {
  return block.name === 'AskUserQuestion' && message.type === 'user' &&
    Array.isArray(message.message.content) && message.message.content.some(result =>
      result.type === 'tool_result' && result.tool_use_id === block.id && !result.is_error)
}

export function skippedAfterQuestion(block: ToolUseBlock, assistant: AssistantMessage) {
  return createUserMessage({
    content: [{ type: 'tool_result', tool_use_id: block.id, is_error: true, content: QUESTION_PAUSE_RESULT }],
    toolUseResult: QUESTION_PAUSE_RESULT,
    sourceToolAssistantUUID: assistant.uuid,
  })
}
