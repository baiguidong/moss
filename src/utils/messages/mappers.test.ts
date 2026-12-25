import { expect, test } from 'bun:test'
import { NO_CONTENT_MESSAGE } from '../../constants/messages.js'
import { createAssistantMessage, filterWhitespaceOnlyAssistantMessages } from '../messages.js'
import { toInternalMessages, toSDKMessages } from './mappers.js'

test('stream-json history accepts assistant text and preserves existing blocks', () => {
  const original = createAssistantMessage({ content: 'previous answer' })
  const sdk = toSDKMessages([original])[0]
  if (sdk?.type !== 'assistant') throw new Error('Expected an SDK assistant message')
  const [unchanged] = toInternalMessages([sdk])
  expect(unchanged?.type === 'assistant' && unchanged.message).toBe(sdk.message)

  for (const content of ['previous answer', '', ' ']) {
    // Older hosts send a string even though the SDK type specifies blocks.
    const replay = { ...sdk, message: { ...sdk.message, content } }
    const [result] = toInternalMessages([replay as unknown as typeof sdk])
    expect(result).toMatchObject({
      type: 'assistant',
      uuid: sdk.uuid,
      message: { ...sdk.message, content: [{ type: 'text', text: content || NO_CONTENT_MESSAGE }] },
    })
    expect(replay.message.content).toBe(content)
  }
})

test('stream-json assigns distinct transcript and response IDs to injected tool calls', () => {
  const sdk = toSDKMessages([createAssistantMessage({ content: 'previous answer' })])[0]
  if (sdk?.type !== 'assistant') throw new Error('Expected an SDK assistant message')
  const calls = ['first', 'second'].map(id => ({
    ...sdk,
    uuid: undefined,
    message: {
      ...sdk.message,
      id: undefined,
      content: [{ type: 'tool_use', name: 'Read', id, input: { file_path: id } }],
    },
  }))
  const imported = toInternalMessages(calls as unknown as typeof sdk[])
  expect(imported).toHaveLength(2)
  for (const [index, message] of imported.entries()) {
    if (message.type !== 'assistant') throw new Error('Expected an assistant message')
    expect(message.uuid).toBeTruthy()
    expect(message.message.id).toBeTruthy()
    expect(message.message.content).toEqual(calls[index]?.message.content)
    expect(calls[index]?.message.id).toBeUndefined()
    expect(calls[index]?.uuid).toBeUndefined()
  }
  expect(new Set(imported.map(m => m.uuid)).size).toBe(2)
  expect(new Set(imported.map(m => m.type === 'assistant' && m.message.id)).size).toBe(2)
})

test('history drops standalone placeholders and retains siblings of a substantive response', () => {
  const placeholder = createAssistantMessage({ content: '' })
  const removedText = createAssistantMessage({ content: ' [Empty text removed] ' })
  const answer = createAssistantMessage({ content: 'answer' })
  const sibling = { ...placeholder, message: { ...placeholder.message, id: answer.message.id } }
  const emptyArray = createAssistantMessage({ content: [] })
  const input = [placeholder, removedText, sibling, answer, emptyArray]
  expect(filterWhitespaceOnlyAssistantMessages(input)).toEqual([sibling, answer, emptyArray])
})
