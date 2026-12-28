import {
  APIConnectionError,
  APIError,
} from '@anthropic-ai/sdk'
import { describe, expect, test } from 'bun:test'
import { getAssistantMessageFromError } from '../errors.js'
import { RetryBudget, RetryBudgetExceededError } from '../retryBudget.js'
import { formatAPIError } from '../errorUtils.js'

function providerError(status: number, message: string): APIError {
  return APIError.generate(
    status,
    { error: { message, type: 'invalid_request_error' } },
    undefined,
    new Headers(),
  )
}

function assistantText(message: ReturnType<typeof getAssistantMessageFromError>): string {
  const block = message.message.content[0]
  if (!block || block.type !== 'text') throw new Error('Expected a text block')
  return block.text
}

describe('model API error formatting', () => {
  test('shows only a reported many-image pixel limit', () => {
    const show = (suffix: string) => assistantText(getAssistantMessageFromError(
      providerError(400, 'messages.3: image dimensions exceed max allowed size for many-image requests' + suffix),
      'configured-model',
    ))
    expect(show(': 1568 pixels')).toContain('(1568px)')
    expect(show(': 2000 pixels')).toContain('(2000px)')
    expect(show('')).not.toContain('px')
    expect(show(': 2600 > 2048')).not.toContain('px')
  })

  test('shows the underlying transport reason for connection errors', () => {
    const cause = Object.assign(new Error('invalid request path'), {
      code: 'UND_ERR_INVALID_ARG',
    })
    const error = new APIConnectionError({ cause })

    expect(formatAPIError(error)).toBe(
      'No response received from model API. Transport error: invalid request path (UND_ERR_INVALID_ARG). Check the configured model API URL and proxy settings.',
    )
  })

  test('extracts the original provider message from a nested response', () => {
    const error = providerError(
      429,
      'Insufficient balance for this API key',
    )

    expect(formatAPIError(error)).toBe(
      '429 Insufficient balance for this API key',
    )
    expect(assistantText(getAssistantMessageFromError(error, 'configured-model'))).toBe(
      'API Error: 429 Insufficient balance for this API key',
    )
  })

  test('keeps an upstream 404 visible when suggesting URL or model changes', () => {
    const message = getAssistantMessageFromError(
      providerError(404, 'Invalid URL (POST /v1/v1/messages)'),
      'configured-model',
    )

    expect(assistantText(message)).toContain(
      'API Error: 404 Invalid URL (POST /v1/v1/messages)',
    )
    expect(assistantText(message)).toContain(
      'Check the configured API URL and model name.',
    )
  })
})

test('marks only actionable final model failures for the desktop', () => {
  const reason = (status: number, text: string) =>
    getAssistantMessageFromError(providerError(status, text), 'configured-model').error
  expect(reason(503, 'down')).toBe('server_error')
  expect(reason(529, 'overloaded')).toBe('server_error')
  expect(reason(404, 'model configured-model not found')).toBe('model_not_found')
  expect(reason(404, 'model: configured-model')).toBe('model_not_found')
  expect(reason(404, 'model endpoint not found')).toBe('invalid_request')
  expect(reason(403, 'model configured-model not found')).toBe('authentication_failed')
  expect(reason(429, 'quota exhausted')).not.toBe('server_error')
  const budget = new RetryBudget({maxAttempts:1})
  budget.acquireAttempt()
  for (const cause of [providerError(503, 'down'), providerError(429, 'quota')]) {
    try {
      budget.checkWait(0, cause)
      throw new Error('Expected exhausted budget')
    } catch (limit) {
      expect(limit).toBeInstanceOf(RetryBudgetExceededError)
      const message = getAssistantMessageFromError(limit, 'configured-model')
      expect(message.error).toBe(cause.status === 503 ? 'server_error' : 'unknown')
      expect(assistantText(message)).toContain('重试已停止')
    }
  }
})
