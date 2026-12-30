import { expect, test } from 'bun:test'
import { windowsBashHook } from './windowsBashHook.js'

test('only a directly invoked shell script needs a Bash prefix', () => {
  for (const command of [
    'fixture.sh arg',
    '"./two words/fixture.sh" arg',
    "'./two words/fixture.sh' arg",
    './two\\ words/fixture.sh arg',
    '"$CLAUDE_PROJECT_DIR"/fixture.sh arg',
  ]) {
    expect(windowsBashHook(command)).toBe('bash ' + command)
  }
})

test('explicit Windows hook interpreters and script arguments are preserved', () => {
  for (const command of [
    '/usr/bin/bash fixture.sh',
    'bash -e fixture.sh',
    '"/c/Program Files/Git/bin/bash.exe" "two words.sh"',
    'env bash fixture.sh',
    'sh fixture.sh',
    'node check.js fixture.sh',
    'echo fixture.sh',
    'echo ok && bash fixture.sh',
  ]) {
    expect(windowsBashHook(command)).toBe(command)
  }
})
