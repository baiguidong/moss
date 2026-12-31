import { expect, test } from 'bun:test'
import { substituteArguments } from '../../utils/argumentSubstitution.js'
import { SkillTool, formatForkedSkillResult } from './SkillTool.js'

test('skill arguments preserve both forms of unmatched positional placeholders', () => {
  const template = '$0|$1|$2|$12|$ARGUMENTS[1]|$ARGUMENTS[2]|$ARGUMENTS'
  expect(substituteArguments(template, '')).toBe('$0|$1|$2|$12|$ARGUMENTS[1]|$ARGUMENTS[2]|')
  expect(substituteArguments(template, 'one')).toBe('one|$1|$2|$12|$ARGUMENTS[1]|$ARGUMENTS[2]|one')
  expect(substituteArguments(template, 'one two three')).toBe('one|two|three|$12|two|three|one two three')
  expect(substituteArguments('$2.', 'hello')).toBe('$2.\n\nARGUMENTS: hello')
})

test('named arguments stop at 64 eligible names without shifting positional values', () => {
  const names = Array.from({ length: 66 }, (_, i) => 'name' + (i + 1))
  const args = names.map((_, i) => 'v' + (i + 1)).join(' ')
  const tail = '$name64|$name65|$name66|$64'
  expect(substituteArguments(tail, args, true, names)).toBe('v64|$name65|$name66|v65')
  names[0] = 'x'.repeat(64)
  names[1] = 'y'.repeat(65)
  expect(substituteArguments('$' + names[0] + '|$' + names[1] + '|$name3|' + tail, args, true, names))
    .toBe('v1|$' + names[1] + '|v3|v64|v65|$name66|v65')
})

test('skill argument values remain literal even when they contain template markers', () => {
  const args = "'$second' '$0' '$ARGUMENTS[2]' '$&' 'plain'"
  const template = '$first|$second|$third|$fourth|$fifth|$ARGUMENTS[0]|$1|$ARGUMENTS[2]'
  expect(substituteArguments(template, args, true, ['first', 'second', 'third', 'fourth', 'fifth']))
    .toBe('$second|$0|$ARGUMENTS[2]|$&|plain|$second|$0|$ARGUMENTS[2]')
  expect(substituteArguments('$ARGUMENTS[0] $0', "'$ARGUMENTS' x")).toBe('$ARGUMENTS $ARGUMENTS')
  expect(substituteArguments('$first', "'$first'", true, ['first'])).toBe('$first')
})

test('named arguments match literal punctuation', () => {
  expect(substituteArguments('$a.b|$axb|$plus+|$[', 'one two three', true, ['a.b', 'plus+', '[']))
    .toBe('one|$axb|two|three')
})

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

test('a forked skill cannot start itself again in the same context', async () => {
  const command = { name: 'current', type: 'prompt', context: 'fork', loadedFrom: 'mcp' }
  const validate = SkillTool.validateInput!
  const context = {
    forkedSkillNames: ['current'],
    getAppState: () => ({ mcp: { commands: [command, { ...command, name: 'other' }] } }),
  } as unknown as Parameters<typeof validate>[1]
  for (const skill of ['current', '/current']) {
    expect(await validate({ skill }, context)).toMatchObject({ result: false, errorCode: 6 })
  }
  expect(await validate({ skill: 'other' }, context)).toMatchObject({ result: true })
  expect(await validate({ skill: 'current' }, { ...context, forkedSkillNames: [] })).toMatchObject({ result: true })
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
