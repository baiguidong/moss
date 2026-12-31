import { expect, test } from 'bun:test'
import { createAbortedCommand, createFailedCommand } from '../ShellCommand.js'

test('a shell launch error is distinct from a user interrupt', async () => {
  const command = createFailedCommand('spawn UNKNOWN', 126)
  expect(command.status).toBe('completed')
  expect(await command.result).toMatchObject({
    code: 126,
    preSpawnError: 'spawn UNKNOWN',
    interrupted: false,
  })
  expect((await createAbortedCommand().result).interrupted).toBe(true)
})
