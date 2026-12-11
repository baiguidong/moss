import { expect, test } from 'bun:test'
import type { ElicitRequestFormParams } from '@modelcontextprotocol/sdk/types.js'
import { validateFormContent } from './desktopForm'

const schema: ElicitRequestFormParams['requestedSchema'] = { type: 'object', required: ['flag', 'count'], properties: {
  flag: { type: 'boolean' }, count: { type: 'integer', minimum: 0, maximum: 2 },
  when: { type: 'string', format: 'date' }, color: { type: 'string', enum: ['red', 'blue'] },
  tags: { type: 'array', items: { type: 'string', enum: ['a', 'b'] }, minItems: 1, maxItems: 2 },
} }
test('local form accepts typed zero, false and omitted optional properties', () => {
  expect(() => validateFormContent(schema, { flag: false, count: 0 })).not.toThrow()
  expect(() => validateFormContent(schema, { flag: true, count: 2, tags: ['a', 'b'], when: '2026-12-11' })).not.toThrow()
})
test('local form rejects malformed, unknown, non-finite and out-of-schema values before settlement', () => {
  for (const invalid of [{}, { flag: false }, ...[{ count: 1.2 }, { count: NaN }, { count: 4 }, { count: '2' },
    { flag: 'false' }, { tags: [] }, { tags: ['a', 'a'] }, { when: '2026-31-11' }, { color: 'unknown' }, { extra: 1 },
    { ['__proto__']: 'test' }].map(fields => ({ flag: false, count: 1, ...fields }))]) {
    expect(() => validateFormContent(schema, invalid)).toThrow()
  }
})
