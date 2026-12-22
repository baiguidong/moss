import { expect, test } from 'bun:test'
import type { Command } from '../../types/command.js'
import { skillSuggestion } from './skillSuggestion.js'

const cmd = { name: 'review', type: 'prompt', loadedFrom: 'skills' } as Command
const name = 'anthropic-skills:review'

test('suggest only an available skill after one exact prefix', () => {
  expect(skillSuggestion(name, [cmd], [])).toBe('review')
  for (const prefix of ['other:', 'Anthropic-skills:', 'anthropic-skills:anthropic-skills:']) {
    expect(skillSuggestion(prefix + 'review', [cmd], [])).toBeUndefined()
  }
  expect(skillSuggestion(name, [], [])).toBeUndefined()
})

test('never suggest disabled or denied skills', () => {
  expect(skillSuggestion(name, [{ ...cmd, disableModelInvocation: true }], [])).toBeUndefined()
  for (const rule of ['review', 'rev *', 'rev:*']) {
    expect(skillSuggestion(name, [cmd], [rule])).toBeUndefined()
  }
})
