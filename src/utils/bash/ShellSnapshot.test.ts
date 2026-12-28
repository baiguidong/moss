import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getUserSnapshotContent } from './ShellSnapshot.js'

function restoreInFreshBash(setup: string, inspect: string) {
  const home = mkdtempSync(join(tmpdir(), 'moss-bash-snapshot-'))
  const bash = (command: string) => execFileSync('/bin/bash', [
    '--noprofile', '--norc', '-c', command,
  ], {
    env: { HOME: home, PATH: '/bin:/usr/bin', SNAPSHOT_FILE: join(home, 'snapshot.sh') },
    encoding: 'utf8',
  })
  try {
    bash(setup + '\n' + getUserSnapshotContent('.bashrc'))
    return bash('source "$SNAPSHOT_FILE"\n' + inspect)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

test.skipIf(process.platform === 'win32')('Bash snapshot preserves complete alias definitions', () => {
  const setup = `alias multi='echo first
echo second'
alias -- -single="echo 'quoted'"
alias plain='echo plain'`
  expect(restoreInFreshBash(setup, 'multi\n-single\nplain')).toBe(
    'first\nsecond\nquoted\nplain\n',
  )
})
