import { expect, test } from 'bun:test'
import { formatPrintSettingsErrors } from './printSettingsErrors.js'

test('print mode distinguishes skipped entries from rejected files', () => {
  const issue = { file: 'a.json', path: 'permissions.allow', message: 'Skipped entry' }
  const text = formatPrintSettingsErrors([
    issue,
    { file: 'a.json', path: 'language', message: 'Expected string', fileRejected: true },
    { ...issue, file: 'b.json', message: 'bad\nentry' },
    { ...issue, file: 'c.json', severity: 'warning' },
  ])
  expect(text).toContain('a.json (language)')
  expect(text).not.toContain('Skipped entry')
  expect(text).toContain('b.json (permissions.allow)')
  expect(text).not.toContain('bad\nentry')
  expect(text).not.toContain('c.json')
  expect(formatPrintSettingsErrors([])).toBe('')
})

test('print mode caps diagnostics per source', () => {
  const issues = Array.from({ length: 15 }, (_, i) => ({
    file: 'first', path: 'permissions.deny', message: 'invalid ' + i,
  }))
  const text = formatPrintSettingsErrors([...issues, { ...issues[0]!, file: 'second' }])
  expect(text).toContain('invalid 9')
  expect(text).not.toContain('invalid 10')
  expect(text).toContain('5 more in first')
  expect(text).toContain('second (permissions.deny)')
})
