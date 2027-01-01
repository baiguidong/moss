import type { ToolUseContext } from '../../Tool.js'

export function shouldForwardChildMessage(
  message: { type: string; message: { content: readonly { type: string }[] } },
  forwardText?: boolean,
): boolean {
  return message.message.content.some(block =>
    block.type === 'tool_use' || block.type === 'tool_result' ||
    (forwardText === true && message.type === 'assistant' && block.type === 'text'),
  )
}

export function nestedChildProgress(message: ToolUseContext['messages'][number]) {
  if (message.type !== 'progress' ||
      (message.data.type !== 'agent_progress' && message.data.type !== 'skill_progress')) {
    return
  }
  return {
    toolUseID: message.toolUseID,
    parentToolUseID: message.parentToolUseID,
    data: message.data,
  }
}
