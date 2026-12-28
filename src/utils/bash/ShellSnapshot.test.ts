import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findGitBashPath } from '../windowsPaths.js'
import { getUserSnapshotContent } from './ShellSnapshot.js'

function restoreInFreshBash(setup: string, inspect: string) {
  const home = mkdtempSync(join(tmpdir(), 'moss-bash-snapshot-'))
  const shell = process.platform === 'win32' ? findGitBashPath() : '/bin/bash'
  const bash = (command: string) => execFileSync(shell, [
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

test('Git Bash batches function encoding and restores complete definitions', {
  skip: process.platform !== 'win32',
}, () => {
  const setup = `base64() { echo call >> "$SNAPSHOT_FILE.calls"; command base64 "$@"; }
function -first { echo 'one $two'; }
function __last { echo "three $1"; }
function _completion { echo skip; }
function middle { echo middle; }`
  const restored = restoreInFreshBash(setup,
    '-first\nmiddle\n__last four\nif type _completion >/dev/null 2>&1; then exit 1; fi\ncat "$SNAPSHOT_FILE.calls"')
  assert.equal(restored, 'one $two\nmiddle\nthree four\ncall\n')
})

test('Git Bash keeps functions when strict mode filters every alias', {
  skip: process.platform !== 'win32',
}, () => {
  for (const aliases of ['', "alias term='winpty term.exe'", "alias term='winpty term.exe'\nalias normal='echo ok'"]) {
    const setup = `set -eo pipefail
probe() { echo restored; }
${aliases}`
    const inspect = 'probe\nif alias term 2>/dev/null; then exit 1; fi\n' +
      (aliases.includes('normal') ? 'normal' : '')
    assert.equal(restoreInFreshBash(setup, inspect),
      aliases.includes('normal') ? 'restored\nok\n' : 'restored\n')
  }
})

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
