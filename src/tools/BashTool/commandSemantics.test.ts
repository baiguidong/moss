import { expect, test } from 'bun:test'
import { interpretCommandResult } from './commandSemantics.js'

test('distinguishes a killed process from an ordinary search exit code', () => {
  for (const command of ['grep missing fixture', 'diff a b']) {
    expect(interpretCommandResult(command, 1, '', '', 'SIGKILL')).toEqual({ isError: true })
    expect(interpretCommandResult(command, 1, '', '').isError).toBe(false)
  }
})

test('interprets simple assignment prefixes for search and diff commands', () => {
  for (const command of [
    'LC_ALL=C grep missing file', 'A= B=/tmp/a rg missing file', 'LC_ALL=C diff a b',
    'LC_ALL=C git diff --exit-code', 'git -C . diff --quiet', 'true | LC_ALL=C grep missing',
    'A=foo#bar grep missing', 'A=中文 grep missing', 'true; LC_ALL=C grep missing', 'false || LC_ALL=C grep missing',
  ]) {
    expect(interpretCommandResult(command, 1, '', '').isError).toBe(false)
    expect(interpretCommandResult(command, 2, '', '').isError).toBe(true)
  }
  for (const command of [
    'true && LC_ALL=C grep missing', 'LC_ALL=C grep missing && echo done', 'A=1 false',
    "A='x y' grep missing", 'A=$PWD grep missing', 'A=x\\y grep missing', 'env A=1 grep missing', 'git config --get diff',
  ]) expect(interpretCommandResult(command, 1, '', '').isError).toBe(true)
})
