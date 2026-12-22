import { expect, test } from 'bun:test'
import { formatCompactSummary, getCompactPrompt, getPartialCompactPrompt } from './prompt.js'

test('full and partial compaction ask for the summary directly', () => {
  for (const prompt of [
    getCompactPrompt('focus on tests'),
    getPartialCompactPrompt('focus on tests', 'up_to'),
    getPartialCompactPrompt('focus on tests', 'from'),
  ]) {
    expect(prompt).not.toContain('<analysis>')
    expect(prompt).toContain('<summary>')
    expect(prompt).toContain('focus on tests')
    expect(prompt).toContain('Do NOT call any tools')
  }
})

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
