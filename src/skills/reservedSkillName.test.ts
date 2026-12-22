import { expect, test } from 'bun:test'
import { isReservedLocalSkillName } from './loadSkillsDir.js'

test('local skills and commands cannot claim the anthropic-skills namespace', () => {
  for (const name of ['anthropic-skills', 'Anthropic-Skills:test', 'anthropic-skills:x:y']) {
    expect(isReservedLocalSkillName(name)).toBe(true)
  }
  for (const name of ['anthropic-skills-extra:test', 'claude-ai', 'claude-ai:test', 'review']) {
    expect(isReservedLocalSkillName(name)).toBe(false)
  }
})
