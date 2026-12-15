import { expect, test } from 'bun:test'
import {
  createAssistantAPIErrorMessage,
  createAssistantMessage,
  createUserMessage,
} from '../utils/messages.js'
import { shouldRetrySilentReply } from './silentReply.js'

test('only completed replies without visible text can be nudged', () => {
  for (const reason of ['end_turn', 'stop_sequence']) {
    expect(shouldRetrySilentReply('sdk', [], [], reason)).toBe(true)
  }
  for (const reason of [null, 'tool_use', 'refusal', 'max_tokens']) {
    expect(shouldRetrySilentReply('sdk', [], [], reason)).toBe(false)
  }
  const thinking = createAssistantMessage({
    content: [{ type: 'thinking', thinking: 'fixture', signature: 'fixture' }],
  })
  thinking.message.stop_reason = 'end_turn'
  expect(shouldRetrySilentReply('sdk', [], [thinking], null)).toBe(true)
  const visible = createAssistantMessage({ content: 'Done' })
  expect(shouldRetrySilentReply('sdk', [], [visible, thinking], null)).toBe(false)
  const error = createAssistantAPIErrorMessage({ content: ' ' })
  expect(shouldRetrySilentReply('sdk', [], [error], 'end_turn')).toBe(false)
})

test('background requests do not need a visible reply', () => {
  for (const source of ['compact', 'prompt_suggestion', 'away_summary', 'agent_summary',
    'resume_cache_warm', 'hook_prompt', 'comparison_fork']) {
    expect(shouldRetrySilentReply(source, [], [], 'end_turn')).toBe(false)
  }
})

test('a structured result suppresses nudges only until the next user request', () => {
  const call = createAssistantMessage({
    content: [{ type: 'tool_use', id: 'x', name: 'StructuredOutput', input: {} }],
  })
  const result = createUserMessage({
    content: [{ type: 'tool_result', tool_use_id: 'x', content: 'OK' }],
  })
  const meta = createUserMessage({ content: 'context', isMeta: true })
  const request = [call, result, meta]
  expect(shouldRetrySilentReply('sdk', request, [], 'end_turn')).toBe(false)
  request.push(createUserMessage({ content: 'next' }))
  expect(shouldRetrySilentReply('sdk', request, [], 'end_turn')).toBe(true)
})
