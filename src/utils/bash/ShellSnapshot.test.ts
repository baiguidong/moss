import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findGitBashPath } from '../windowsPaths.js'
import { createAndSaveSnapshot, getUserSnapshotContent } from './ShellSnapshot.js'

const shell = process.platform === 'win32' ? findGitBashPath() : '/bin/bash'
// Bun 1.3.10 ignores node:test's options.skip. Select the runner explicitly.
const gitBashTest = process.platform === 'win32' && shell ? test : test.skip

gitBashTest('Windows snapshots preserve the PATH converted by each Git Bash process', {
  timeout: 20000,
}, async () => {
  assert.ok(shell)
  const home = mkdtempSync(join(tmpdir(), 'moss snapshot path-'))
  const env = { HOME: home, USERPROFILE: home, MOSS_CONFIG_DIR: home }
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, MOSS_CONFIG_DIR: process.env.MOSS_CONFIG_DIR }
  try {
    Object.assign(process.env, env)
    const snapshot = await createAndSaveSnapshot(shell)
    assert.ok(snapshot)
    assert.doesNotMatch(readFileSync(snapshot, 'utf8'), /^export PATH=/m)
    writeFileSync(join(home, 'snapshot-path-test'), '#!/bin/sh\necho ready\n')
    const output = execFileSync(shell, [
      '--noprofile', '--norc', '-c', 'source "$SNAPSHOT_FILE" && snapshot-path-test',
    ], {
      env: { ...process.env, SNAPSHOT_FILE: snapshot, PATH: home + ';' + process.env.PATH },
      encoding: 'utf8', windowsHide: true,
    })
    assert.equal(output.trim(), 'ready')
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(home, { recursive: true, force: true })
  }
})

function restoreInFreshBash(setup: string, inspect: string) {
  assert.ok(shell)
  const home = mkdtempSync(join(tmpdir(), 'moss-bash-snapshot-'))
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

const shellTest = shell ? test : test.skip

shellTest('exported SHELLOPTS preserve enabled options without enabling onecmd', () => {
  const result = restoreInFreshBash(
    `set -o pipefail
printf '%s\\n' 'echo first' 'echo second' > "$SNAPSHOT_FILE.child"`,
    `export SHELLOPTS
[[ :$SHELLOPTS: == *:pipefail:* ]] || exit 1
"$BASH" "$SNAPSHOT_FILE.child"`,
  )
  assert.equal(result, 'first\nsecond\n')
})

gitBashTest('Git Bash batches function encoding and restores complete definitions', () => {
  const setup = `base64() { echo call >> "$SNAPSHOT_FILE.calls"; command base64 "$@"; }
function -first { echo 'one $two'; }
function __last { echo "three $1"; }
function _completion { echo skip; }
function middle { echo middle; }`
  const restored = restoreInFreshBash(setup,
    '-first\nmiddle\n__last four\nif type _completion >/dev/null 2>&1; then exit 1; fi\ncat "$SNAPSHOT_FILE.calls"')
  assert.equal(restored, 'one $two\nmiddle\nthree four\ncall\n')
})

gitBashTest('Git Bash keeps functions when strict mode filters every alias', () => {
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
