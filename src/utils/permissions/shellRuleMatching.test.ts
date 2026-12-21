import { expect, test } from 'bun:test'
import { matchWildcardPattern as matches } from './shellRuleMatching.js'

test('rejects NUL in rules before interpreting internal escape markers', () => {
  for (const insensitive of [false, true]) {
    expect(matches('echo \0ESCAPED_STAR\0 *', 'echo * ok', insensitive)).toBe(false)
    expect(matches('echo \0ESCAPED_BACKSLASH\0 *', 'echo \\ ok', insensitive)).toBe(false)
    expect(matches('a\0*', 'a\0b', insensitive)).toBe(false)
    expect(matches('echo \\* *', 'echo * ok', insensitive)).toBe(true)
  }
})

test('many wildcard segments finish even when the final word differs', () => {
  const pattern = 'echo *word *word *word *word *word *END'
  const cmd = 'echo ' + 'word '.repeat(160)
  expect(matches(pattern, cmd + 'OK')).toBe(false)
  expect(matches(pattern, cmd + 'END')).toBe(true)
})

test('anchors both ends and consumes each segment once', () => {
  expect(matches('ab*bc', 'abc')).toBe(false)
  expect(matches('*abc*bc', 'abc')).toBe(false)
  expect(matches('*abc*bc', 'abcbc')).toBe(true)
  expect(matches('a**b*c', 'abc')).toBe(true)
  expect(matches('a*b*c', 'zabc')).toBe(false)
  expect(matches('a*b*c', 'abcz')).toBe(false)
  expect(matches('a*b*c', 'a\nb\nc')).toBe(true)
  expect(matches('echo *', 'echo')).toBe(true)
  expect(matches('* echo *', 'foo echo')).toBe(false)
})

test('retains escaped literals and case insensitive comparisons', () => {
  expect(matches('a\\**B*C', 'a*bbc', true)).toBe(true)
  expect(matches('a\\**B*C', 'aXbbc', true)).toBe(false)
  expect(matches('c:\\\\*\\**', 'C:\\logs*ok', true)).toBe(true)
  expect(matches('[a]*.*$', '[a]x.y$')).toBe(true)
  expect(matches('a*b*C', 'abc')).toBe(false)
})
