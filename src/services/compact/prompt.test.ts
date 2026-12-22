import { expect, test } from 'bun:test'
import { formatCompactSummary } from './prompt.js'

test('compaction keeps dollar sequences in the summary literal', () => {
  const content = "keep $$ $& $` $' $1 end"
  expect(formatCompactSummary(`before<summary> ${content} </summary>after`))
    .toBe(`beforeSummary:\n${content}after`)
})

test('only an analysis block before the summary is a draft', () => {
  const example = '<analysis>example</analysis>'
  const body = `<summary>keep ${example} end</summary>`
  expect(formatCompactSummary(body)).toBe(`Summary:\nkeep ${example} end`)
  expect(formatCompactSummary(`<summary>keep</summary>${example}`))
    .toBe(`Summary:\nkeep${example}`)
  expect(formatCompactSummary('pre<analysis>notes</analysis><summary>keep</summary>'))
    .toBe('preSummary:\nkeep')
})

test('an unfinished leading draft needs a complete summary to be discarded', () => {
  const draft = '<analysis>notes'
  const summary = '<summary>keep</summary>'
  expect(formatCompactSummary('  ' + draft + summary)).toBe('Summary:\nkeep')
  expect(formatCompactSummary('pre' + draft + summary)).toBe('pre' + draft + 'Summary:\nkeep')
  expect(formatCompactSummary(draft + '<summary>keep')).toBe(draft + '<summary>keep')
})

test('repeated unclosed tags keep the summary or the entire incomplete reply', () => {
  const incomplete = '<summary>'.repeat(12000) + 'end'
  expect(formatCompactSummary(incomplete) === incomplete).toBe(true)
  const many = '<analysis>'.repeat(12000)
  expect(formatCompactSummary(many + '<summary>keep</summary>')).toBe('Summary:\nkeep')
})
