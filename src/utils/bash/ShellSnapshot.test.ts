import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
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

const bashTest = process.platform === 'win32' ? test.skip : test

bashTest('Bash snapshot preserves complete alias definitions', () => {
  const setup = `alias multi='echo first
echo second'
alias -- -single="echo 'quoted'"
alias plain='echo plain'`
  assert.equal(restoreInFreshBash(setup, 'multi\n-single\nplain'),
    'first\nsecond\nquoted\nplain\n',
  )
})

bashTest('Bash snapshot restores functions with a leading dash', () => {
  const setup = `function -dash293 { echo dash
}
function regular293 { echo regular
}`
  assert.equal(restoreInFreshBash(setup, '-dash293\nregular293'), 'dash\nregular\n')
})
