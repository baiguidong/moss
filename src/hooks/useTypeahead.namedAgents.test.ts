import { expect, test } from 'bun:test'
import { getNamedAgentMentionSuggestions } from './useTypeahead.js'

test('includes configured named subagents in @ mention suggestions', () => {
  const suggestions = getNamedAgentMentionSuggestions([
    { agentType: 'reviewer', whenToUse: 'Reviews code' } as never,
    { agentType: 'writer', whenToUse: 'Writes docs' } as never,
  ], 'rev')
  expect(suggestions).toEqual([{
    id: 'dm-reviewer',
    displayText: '@reviewer',
    description: 'named subagent',
  }])
})

test('does not duplicate an already visible teammate name', () => {
  expect(getNamedAgentMentionSuggestions(
    [{ agentType: 'reviewer' } as never],
    '',
    new Set(['reviewer']),
  )).toEqual([])
})

test('deduplicates configured agents case-insensitively', () => {
  expect(getNamedAgentMentionSuggestions(
    [{ agentType: 'Reviewer' } as never],
    '',
    new Set(['reviewer']),
  )).toEqual([])
})
