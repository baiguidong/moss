import { expect, test } from 'bun:test'
import { retryMissingSummary } from './summaryRetry.js'
import { createAssistantMessage } from '../../utils/messages.js'

const reply = (content: string) => createAssistantMessage({ content })

test('accept complete summaries and standalone opening tags without retry', async () => {
  let calls = 0
  for (const content of [
    'prefix<summary>ok</summary>',
    '<summary>',
    'intro\n  <summary>ok',
    '<analysis>notes</analysis><summary>ok',
  ]) {
    const first = reply(content)
    expect(await retryMissingSummary(first, new AbortController().signal, async () => {
      calls++
      return reply('unexpected')
    })).toBe(first)
  }
  expect(calls).toBe(0)
})

test('a missing summary gets one chance to supply a tagged reply', async () => {
  for (const content of ['answer', 'prefix <summary>example', 'answer</summary>', '<SUMMARY>']) {
    const first = reply(content)
    const second = reply('<summary>replacement</summary>')
    let calls = 0
    expect(await retryMissingSummary(first, new AbortController().signal, async () => {
      calls++
      return second
    })).toBe(second)
    expect(calls).toBe(1)
  }
})

test('unsuccessful retries retain the original reply, except on cancellation', async () => {
  const first = reply('original')
  const controller = new AbortController()
  expect(await retryMissingSummary(first, controller.signal, async () => reply('invalid'))).toBe(first)
  expect(await retryMissingSummary(first, controller.signal, async () => {
    throw new Error('unavailable')
  })).toBe(first)
  await expect(retryMissingSummary(first, controller.signal, async () => {
    controller.abort()
    return reply('<summary>late</summary>')
  })).rejects.toThrow()
})
