import { expect, test } from 'bun:test'
import { formatPrintSettingsErrors } from './printSettingsErrors.js'
import { filterSettingsForLoad } from './validation.js'

function report(pattern: string, behavior = 'allow') {
  const rule = 'Bash(' + pattern + ')'
  const permissions = { [behavior]: [rule] }
  const errors = filterSettingsForLoad({ permissions }, 'settings.json')
  expect(permissions[behavior]).toEqual([rule])
  return formatPrintSettingsErrors(errors)
}

test('print warns about options before a fixed Bash subcommand', () => {
  for (const pattern of ['git * main', 'git * --flag main', 'npm --id=* test']) {
    expect(report(pattern)).toContain('options')
    expect(report(pattern, 'deny')).toBe('')
    expect(report(pattern, 'ask')).toBe('')
  }
  for (const pattern of ['git status *', 'git *', 'git \\* main', 'git * | cat', 'git * 2> file', '* main', 'git:*']) {
    expect(report(pattern)).toBe('')
  }
  expect(report('node test:* value', 'ask')).toContain('literal colon')
  expect(report('git * main:*')).toContain('literal prefix')
  expect(report('git * main')).toContain('Bash(git status *)')
})

test('a rejected file does not warn about inactive allow rules', () => {
  const permissions = { allow: ['Bash(git * main)'] }
  const errors = filterSettingsForLoad({ permissions }, 'settings.json')
  const output = formatPrintSettingsErrors([
    ...errors,
    { file: 'settings.json', path: 'language', message: 'Expected string', fileRejected: true },
  ])
  expect(output).toContain('language')
  expect(output).not.toContain('git')
})
