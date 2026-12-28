import type { Message } from '../../types/message.js'
import { isPromptTooLongMessage } from '../../services/api/errors.js'

export type AgentExecutionFailure = {
  code: string
  message: string
}

function assistantText(message: Message): string {
  if (message.type !== 'assistant' || !Array.isArray(message.message.content)) {
    return ''
  }
  return message.message.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('\n')
    .trim()
}

export function getAgentExecutionFailure(
  message: Message,
): AgentExecutionFailure | null {
  if (message.type !== 'assistant' || !message.isApiErrorMessage) {
    return null
  }

  const record = message as Message & {
    apiError?: string
    error?: string
  }
  const text = assistantText(message) || 'Agent API request failed.'
  const code = isPromptTooLongMessage(message)
    ? 'prompt_too_long'
    : record.apiError || record.error || 'api_error'

  return { code, message: text }
}

export class AgentExecutionError extends Error {
  readonly code: string

  constructor(failure: AgentExecutionFailure) {
    super(failure.message)
    this.name = 'AgentExecutionError'
    this.code = failure.code
  }

  withPartialResult(text: string | undefined): AgentExecutionError {
    // Some gateways only expose the HTTP status in the formatted API error.
    const interrupted =
      this.code === 'rate_limit' ||
      this.code === 'server_error' ||
      ((this.code === 'unknown' || this.code === 'api_error') &&
        /^API Error: (?:429|5\d\d)\b/.test(this.message))
    const partial = text?.trim()
    if (!interrupted || !partial || this.message.includes(partial)) return this

    const limit = 8000
    const excerpt = partial.length > limit
      ? partial.slice(0, limit) + '\n[truncated]'
      : partial
    return new AgentExecutionError({
      code: this.code,
      message: `${this.message}\n\nPartial agent output (incomplete):\n${excerpt}`,
    })
  }
}
