import { expect, test } from 'bun:test'
import { matchesPattern } from '../hooks.js'

test('simple hook lists match exact tool names with mixed separators', () => {
  for (const pattern of ['Bash,PowerShell', 'Read, Bash', 'Read,Bash|Edit', ' Bash ', 'Bash,Power-Shell', 'Bash,,Read']) {
    expect(matchesPattern('Bash', pattern)).toBe(true)
  }
  for (const pattern of ['ash|Read,Edit', 'Read,BashX', 'bash,read', 'Read,\tBash']) {
    expect(matchesPattern('Bash', pattern)).toBe(false)
  }
  expect(matchesPattern('Agent', 'Read, Task')).toBe(true)
})

test('regex hook patterns keep commas, alternations and invalid pattern handling', () => {
  expect(matchesPattern('Bash', 'Bash{1,2}')).toBe(true)
  expect(matchesPattern('Bash', '^(Ba.*|Read)$')).toBe(true)
  expect(matchesPattern('Bash', '^Bash$,Read')).toBe(false)
  expect(matchesPattern('Bash', '[')).toBe(false)
})
