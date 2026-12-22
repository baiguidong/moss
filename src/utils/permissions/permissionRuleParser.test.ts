import { expect, test } from 'bun:test'
import {
  normalizeLegacyToolName,
  permissionRuleValueFromString,
} from './permissionRuleParser.js'

test('permission rules preserve names inherited from Object.prototype', () => {
  for (const name of Object.getOwnPropertyNames(Object.prototype)) {
    expect(permissionRuleValueFromString(name)).toEqual({ toolName: name })
    expect(permissionRuleValueFromString(name + '(path)')).toEqual({
      toolName: name,
      ruleContent: 'path',
    })
  }
})

test('legacy tool aliases still resolve to canonical names', () => {
  expect(normalizeLegacyToolName('Task')).toBe('Agent')
  expect(normalizeLegacyToolName('KillShell')).toBe('TaskStop')
  expect(normalizeLegacyToolName('AgentOutputTool')).toBe('TaskOutput')
  expect(normalizeLegacyToolName('BashOutputTool')).toBe('TaskOutput')
})
