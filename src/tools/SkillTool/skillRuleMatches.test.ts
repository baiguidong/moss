import { expect, test } from 'bun:test'
import { skillRuleMatches } from './skillRuleMatches.js'

test('skill wildcard rules match the start of the normalized skill name', () => {
  for (const rule of ['review *', 'review:*', '/review *']) {
    expect(skillRuleMatches(rule, 'review')).toBe(true)
    expect(skillRuleMatches(rule, 'review-extra')).toBe(true)
    expect(skillRuleMatches(rule, 'other-review')).toBe(false)
    expect(skillRuleMatches(rule, 'Review')).toBe(false)
  }
  expect(skillRuleMatches('review', 'review')).toBe(true)
  expect(skillRuleMatches('review', 'review-extra')).toBe(false)
  expect(skillRuleMatches('review  *', 'review')).toBe(false)
  expect(skillRuleMatches(' *', 'review')).toBe(false)
})
