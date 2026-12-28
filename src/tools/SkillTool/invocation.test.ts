import { expect, test } from 'bun:test'
import { SkillTool, formatForkedSkillResult } from './SkillTool.js'

test('forked skill reports a missing named agent and preserves its replacement result', () => {
  const fallback = formatForkedSkillResult('report', 'missing', 'general-purpose')
  expect(fallback).toContain("'missing'")
  expect(fallback).toContain("'general-purpose'")
  expect(fallback).toEndWith('\nreport')
  expect(formatForkedSkillResult('report', 'actual', 'actual')).toBe('report')
  expect(formatForkedSkillResult('report', undefined, 'general-purpose')).toBe('report')
})

test('a forked skill that exhausted its turn budget has no final report', () => {
  const result = formatForkedSkillResult('Skill execution completed', 'bot', 'bot', 1)
  expect(result).toContain('1-turn limit')
  expect(result).toContain('no final report')
  expect(result).not.toContain('Skill execution completed')
  const fallback = formatForkedSkillResult('partial', 'missing', 'general-purpose', 2)
  expect(fallback).toContain('general-purpose')
  expect(fallback).toContain('2-turn limit')
})

test('manual-only skills direct the model to ask the user to run the command', async () => {
  const command = {
    name: 'manual-only-fixture',
    type: 'prompt',
    loadedFrom: 'mcp',
    disableModelInvocation: true,
  }
  const validate = SkillTool.validateInput!
  const context = {
    getAppState: () => ({ mcp: { commands: [command] } }),
  } as Parameters<typeof validate>[1]
  for (const skill of [command.name, '/' + command.name]) {
    const result = await validate({ skill }, context)
    expect(result).toMatchObject({ result: false, errorCode: 4 })
    if (!result.result) {
      expect(result.message).toContain('Ask the user to run /manual-only-fixture')
      expect(result.message).toContain('Do not replicate')
    }
  }
})
