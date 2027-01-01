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
  test('a gateway permission refusal keeps its reason without suggesting a credential failure', () => {
    const refusal = (status: number, type: string) => getAssistantMessageFromError(
      APIError.generate(status, { error: { type, message: 'IP not allowed' } }, undefined, new Headers()),
      'configured-model',
    )
    const denied = refusal(403, 'permission_error')
    expect(assistantText(denied)).toBe('API Error: 403 IP not allowed')
    expect(denied.error).toBe('authentication_failed')
    expect(assistantText(refusal(403, 'authentication_error'))).toMatch(/credentials|authenticate/)
    expect(assistantText(refusal(401, 'permission_error'))).toMatch(/credentials|authenticate/)
  })

  test.each([
    [400, '400 Bad Request'],
    [403, '403 Forbidden'],
    [429, '429 Too Many Requests'],
    [502, '502 Bad Gateway'],
  ] as const)('replaces a titleless HTML page with HTTP status %i', (status, expected) => {
    const error = APIError.generate(status, undefined,
      '<!doctype html><html><body>proxy page</body></html>', new Headers())
    expect(formatAPIError(error)).toBe(expected)
    const message = getAssistantMessageFromError(error, 'configured-model')
    expect(assistantText(message)).toContain(expected)
    expect(message.errorDetails).not.toContain('proxy page')
  })

  test('keeps a gateway title without duplicating the status or including its body', () => {
    const page = '<HTML><TITLE>502 Proxy busy</TITLE><BODY>proxy page</BODY></HTML>'
    expect(formatAPIError(APIError.generate(502, undefined, page, new Headers()))).toBe('502 Proxy busy')
  })

  test('trims trailing newlines from text and JSON without flattening provider details', () => {
    const detail = 'one\ntwo\r\n'
    const error = providerError(400, detail)
    expect(formatAPIError(error)).toBe('400 one\ntwo')
    expect(getAssistantMessageFromError(error, 'configured-model').errorDetails).toBe(error.message)
    expect(formatAPIError(APIError.generate(400, undefined, detail, new Headers()))).toBe('400 one\ntwo')
  })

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

test('server errors name only the gateway host and give an actionable retry hint', () => {
  const old = process.env.MOSS_MODEL_BASE_URL
  try {
    process.env.MOSS_MODEL_BASE_URL = 'https://user:private@gateway.test:8081/private?key=secret'
    const text = assistantText(getAssistantMessageFromError(providerError(500, 'Failure'), 'configured-model'))
    expect(text).toContain('gateway.test:8081')
    expect(text).not.toMatch(/user|private|secret/)
    expect(text).toMatch(/try again/i)
    const missing = assistantText(getAssistantMessageFromError(providerError(404, 'model: configured-model'), 'configured-model'))
    expect(missing).toContain('configured-model')
    expect(missing).toContain('access')
    expect(missing).not.toContain('gateway.test')
  } finally {
    if (old === undefined) delete process.env.MOSS_MODEL_BASE_URL
    else process.env.MOSS_MODEL_BASE_URL = old
  }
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
