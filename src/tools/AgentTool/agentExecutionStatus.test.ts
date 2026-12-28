import { describe, expect, test } from 'bun:test'
import type { Message } from '../../types/message.js'
import { AgentExecutionError, getAgentExecutionFailure } from './agentExecutionStatus.js'

describe('agent execution status', () => {
  test('returns interrupted work with the original failure code', () => {
    for (const [code, message] of [
      ['rate_limit', 'Limit reached'],
      ['server_error', 'Server unavailable'],
      ['unknown', 'API Error: 429 Retry later'],
      ['api_error', 'API Error: 503 Unavailable'],
    ] as const) {
      const error = new AgentExecutionError({ code, message })
      const result = error.withPartialResult('first finding')
      expect(result).toBeInstanceOf(AgentExecutionError)
      expect(result.code).toBe(code)
      expect(result.message).toBe(message + '\n\nPartial agent output (incomplete):\nfirst finding')
      expect(result.withPartialResult('first finding')).toBe(result)
    }
  })

  test('leaves unrelated or empty failures unchanged and bounds long output', () => {
    for (const code of ['invalid_request', 'unknown', 'authentication_failed', 'prompt_too_long']) {
      const error = new AgentExecutionError({ code, message: 'API Error: 400 expected 500 tokens' })
      expect(error.withPartialResult('partial')).toBe(error)
    }
    const error = new AgentExecutionError({ code: 'server_error', message: 'failed' })
    expect(error.withPartialResult(undefined)).toBe(error)
    expect(error.withPartialResult('  ')).toBe(error)
    const long = error.withPartialResult('x'.repeat(9000))
    expect(long.message).toEndWith('[truncated]')
    expect(long.message.length).toBeLessThan(8100)
  })

  test('classifies prompt-too-long API messages as failures', () => {
    const message = {
      type: 'assistant',
      isApiErrorMessage: true,
      error: 'invalid_request',
      message: {
        content: [{ type: 'text', text: 'Prompt is too long' }],
      },
    } as unknown as Message
    expect(getAgentExecutionFailure(message)).toEqual({
      code: 'prompt_too_long',
      message: 'Prompt is too long',
    })
  })

  test('classifies prompt-too-long messages that include token details', () => {
    const message = {
      type: 'assistant',
      isApiErrorMessage: true,
      message: {
        content: [{ type: 'text', text: 'Prompt is too long: 210000 tokens > 200000 maximum' }],
      },
    } as unknown as Message
    const failure = getAgentExecutionFailure(message)

    expect(failure?.code).toBe('prompt_too_long')
  })

  test('keeps normal assistant output successful', () => {
    const message = {
      type: 'assistant',
      message: { content: [{ type: 'text', text: 'done' }] },
    } as unknown as Message
    expect(getAgentExecutionFailure(message)).toBeNull()
  })

  test('classifies other API errors with their structured code', () => {
    const message = {
      type: 'assistant',
      isApiErrorMessage: true,
      apiError: 'authentication_failed',
      message: { content: [{ type: 'text', text: 'Authentication failed' }] },
    } as unknown as Message
    expect(getAgentExecutionFailure(message)).toEqual({
      code: 'authentication_failed',
      message: 'Authentication failed',
    })
  })
})
