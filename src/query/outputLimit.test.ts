import { expect, test } from 'bun:test'
import { outputLimitReminder } from './outputLimit.js'

test('only the final compaction recovery asks for a shorter complete summary', () => {
  expect(outputLimitReminder('compact', false)).toContain('Resume directly')
  expect(outputLimitReminder('sdk', true)).toContain('Resume directly')
  const final = outputLimitReminder('compact', true)
  expect(final).toContain('2,000 words')
  expect(final).toContain('<summary>')
})
