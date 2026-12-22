import { expect, test } from 'bun:test'
import { formatCompactSummary } from './prompt.js'

test('compaction keeps dollar sequences in the summary literal', () => {
  const content = "keep $$ $& $` $' $1 end"
  expect(formatCompactSummary(`before<summary> ${content} </summary>after`))
    .toBe(`beforeSummary:\n${content}after`)
})
