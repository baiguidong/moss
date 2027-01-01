import { expect, test } from 'bun:test'
import { allCommandsExcluded } from './shouldUseSandbox.js'

test('every command must be excluded, including pipeline stages and lists', () => {
  const patterns = ['git *', 'pwd']
  for (const separator of [' && ', ' || ', ' | ', '; ', '\n']) {
    expect(allCommandsExcluded('git status' + separator + 'pwd', patterns)).toBe(true)
    expect(allCommandsExcluded('git status' + separator + 'whoami', patterns)).toBe(false)
    expect(allCommandsExcluded('whoami' + separator + 'git status', patterns)).toBe(false)
  }
})

test('unresolved commands never gain an exemption from the surrounding text', () => {
  for (const text of ['', '   ', 'git status', 'git add file']) {
    expect(allCommandsExcluded(text, [])).toBe(false)
  }
  expect(allCommandsExcluded('git status', ['gitx:*'])).toBe(false)
  expect(allCommandsExcluded('git commit -m "$(whoami)"', ['git *'])).toBe(false)
  expect(allCommandsExcluded('git status &&', ['git *'])).toBe(false)
  expect(allCommandsExcluded('git status', ['git:*'])).toBe(true)
})

test('ordinary Git arguments and quoted punctuation keep their exclusions', () => {
  for (const command of [
    'git rev-parse --git-dir', 'git clone -b main repo', 'git clone --branch main repo',
    'git commit -m "[WIP] text && comment"', "git commit -m 'message\n# second line'",
  ]) {
    expect(allCommandsExcluded(command, ['git *'])).toBe(true)
  }
  expect(allCommandsExcluded('git rev-parse --git-dir', ['git rev-parse --git-dir'])).toBe(true)
  expect(allCommandsExcluded('printf hello', ['printf:*'])).toBe(true)
})
