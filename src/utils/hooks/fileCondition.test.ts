import { expect, test } from 'bun:test'
import { homedir } from 'os'
import { join } from 'path'
import { prepareFileHookMatcher } from './fileCondition.js'

test('directory globs are relative to the hook cwd unless recursion is explicit', () => {
  const cwd = join(homedir(), 'project')
  const direct = prepareFileHookMatcher('src/a/file.txt', cwd)
  const nested = prepareFileHookMatcher('lib/src/file.txt', cwd)
  for (const pattern of ['src/**', '/src/**', './src/**']) {
    expect(direct(pattern)).toBe(true)
    expect(nested(pattern)).toBe(false)
  }
  expect(nested('**/src/**')).toBe(true)
  expect(nested('file.txt')).toBe(true)
  expect(nested('lib/*/file.txt')).toBe(true)
  expect(prepareFileHookMatcher('src2/file.txt', cwd)('src/**')).toBe(false)
})

test('file hooks respect the home root and keep absolute and dotfile patterns', () => {
  const cwd = join(homedir(), 'project')
  const file = join(homedir(), 'fixtures', 'example')
  const outside = prepareFileHookMatcher(file, cwd)
  expect(outside('~/fixtures/**')).toBe(true)
  expect(outside('fixtures/**')).toBe(false)
  expect(outside('example')).toBe(false)
  expect(outside(file)).toBe(true)
  expect(prepareFileHookMatcher('sub/.env', cwd)('.env')).toBe(true)
})
