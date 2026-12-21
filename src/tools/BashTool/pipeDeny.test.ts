import { expect, test } from 'bun:test'
import { checkCommandOperatorPermissions } from './bashCommandHelpers.js'

const checkers = {
  isNormalizedCdCommand: (cmd: string) => cmd.startsWith('cd '),
  isNormalizedGitCommand: (cmd: string) => cmd.startsWith('git '),
}

for (const command of ['cd sub | cd sub | echo ok', 'cd sub | git --version']) {
  test('pipeline deny precedes the directory change prompt for ' + command, async () => {
    const evaluate = (deny: boolean) => checkCommandOperatorPermissions(
      { command },
      async input => deny && !input.command.startsWith('cd ')
        ? { behavior: 'deny', message: 'denied segment', decisionReason: { type: 'other', reason: 'fixture' } }
        : { behavior: 'allow', updatedInput: input },
      checkers,
      null,
    )
    expect(await evaluate(true)).toMatchObject({ behavior: 'deny', message: 'denied segment' })
    expect((await evaluate(false)).behavior).toBe('ask')
  })
}
