import { expect, test } from 'bun:test'
import stripAnsi from 'strip-ansi'
import { applyMarkdown } from './markdown.js'

test('Windows path separators survive Markdown escapes in prose', () => {
  const path = 'C:\\notes\\.claude\\_build\\settings.json'
  const root = 'd:\\_build\\test'
  const text = stripAnsi(applyMarkdown('**Files** ' + path + ' and ' + root + ' \\_literal\\_', 'dark'))
  expect(text).toContain(path)
  expect(text).toContain(root)
  expect(text).toContain(' _literal_')
})

test('repeated paths in a long Markdown message retain their separators', () => {
  const path = 'C:\\notes\\.claude\\_build\\settings.json'
  const message = ('**File** ' + path + '\n\n').repeat(128)
  expect(stripAnsi(applyMarkdown(message, 'dark')).split(path)).toHaveLength(129)
})

test('Windows paths in code are already literal', () => {
  const path = 'C:\\notes\\.claude\\_build\\settings.json'
  const code = String.fromCharCode(96)
  const fence = code.repeat(3)
  const raw = code + path + code + '\n\n' + fence + '\n' + path + '\n' + fence
  expect(stripAnsi(applyMarkdown(raw, 'dark')).split(path)).toHaveLength(3)
})
