import { expect, test } from 'bun:test'
import { parseAgentsFromJson, validateAgentsFlag } from './loadAgentsDir.js'

test('agent CLI rejects invalid entries together and keeps empty prompts', () => {
  const valid = { description: 'fixture', prompt: '' }
  expect(validateAgentsFlag({ ok: valid })).toBeNull()
  expect(parseAgentsFromJson({ ok: valid })[0]?.agentType).toBe('ok')
  expect(validateAgentsFlag({ ok: valid, bad: { description: 'bad' } })).toContain('bad.prompt')
  expect(validateAgentsFlag({ '-name': valid })).toContain('must not start')
  expect(validateAgentsFlag({ ok: { ...valid, description: '' } })).toContain('ok.description')
  expect(validateAgentsFlag([])).toContain('record')
  expect(validateAgentsFlag(null)).toContain('invalid JSON')
  expect(validateAgentsFlag({})).toBeNull()
})

test('agent CLI bounds diagnostics and strips control characters', () => {
  const defs = Object.fromEntries(Array.from({ length: 24 }, (_, i) => ['a\n' + i, {}]))
  const error = validateAgentsFlag(defs)
  expect(error?.split('\n')).toHaveLength(21)
  expect(error).toContain('28 more')
})
