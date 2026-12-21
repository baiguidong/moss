import { expect, test } from 'bun:test'
import { homedir } from 'os'
import { prepareBashHookMatcher } from './bashCondition.js'

test('checks each command without requiring AST permissions to be enabled', async () => {
  for (const cmd of ['true && cat fixture', 'FOO=bar cat fixture', '(cat fixture)']) {
    const matches = await prepareBashHookMatcher(cmd)
    expect(matches('cat fixture')).toBe(true)
    expect(matches('cat:*')).toBe(true)
    expect(matches('echo *')).toBe(false)
  }
  expect((await prepareBashHookMatcher('echo fixture | xargs cat'))('cat *')).toBe(true)
})

test('distinguishes nested commands from literal text and other arguments', async () => {
  for (const cmd of ['echo $(cat fixture) ok', 'echo `cat fixture`', 'echo "$(echo $(cat fixture))"']) {
    const matches = await prepareBashHookMatcher(cmd)
    expect(matches('cat *')).toBe(true)
    expect(matches('echo:*')).toBe(true)
    expect(matches('wc *')).toBe(false)
    expect(matches('wc -c')).toBe(true)
  }
  for (const cmd of ['echo $(pwd) ok', 'echo `pwd` ok', "echo '$(cat fixture)'", 'echo $HOME', 'echo $FOO']) {
    expect((await prepareBashHookMatcher(cmd))('cat *')).toBe(false)
  }
})

test('resolves standalone HOME arguments without expanding arbitrary variables', async () => {
  for (const cmd of ['echo $HOME', 'echo "$HOME"']) {
    const matches = await prepareBashHookMatcher(cmd)
    expect(matches('echo ' + homedir())).toBe(true)
    expect(matches('echo $HOME')).toBe(false)
  }
  expect((await prepareBashHookMatcher('echo ${HOME}'))('other *')).toBe(true)
})

test('keeps hooks active on ambiguous expansion, wrappers and parser limits', async () => {
  for (const cmd of ['echo "$(echo ok && cat file)"', 'echo $(printf X)', 'echo $cmd$(pwd)', 'echo $(sh -c foo)', 'x'.repeat(10001)]) {
    expect((await prepareBashHookMatcher(cmd))('other *')).toBe(true)
  }
})
