import { expect, test } from 'bun:test'
import { redactDebugJson } from './debugRedaction.js'

test('redacts quoted credentials after empty fields in a logged shell command', () => {
  const json = JSON.stringify({
    empty: '', password: 'mock"tail', api_key: 'key-test', token: 'token-test',
    label: 'visible', tokens: 12,
  })
  const message = "printf '%s' '" + json + "'"
  expect(redactDebugJson(message)).toBe(
    "printf '%s' '" + JSON.stringify({
      empty: '', password: '[REDACTED]', api_key: '[REDACTED]', token: '[REDACTED]',
      label: 'visible', tokens: 12,
    }) + "'",
  )
})

test('keeps unrelated log text and handles multiple JSON fragments', () => {
  const log = 'password prompts\n{"password":"","token": "mock"}\n{"apiKey":"mock2","count":2}'
  expect(redactDebugJson(log)).toBe(
    'password prompts\n{"password":"","token": "[REDACTED]"}\n{"apiKey":"[REDACTED]","count":2}',
  )
})
