import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { createBashShellProvider } from './bashProvider.js'

const zsh = Bun.which('zsh')

test.skipIf(!zsh || process.platform === 'win32')('zsh passes leading equals signs literally in Bash tool commands', async () => {
  const provider = await createBashShellProvider(zsh!, { skipSnapshot: true })
  const { commandString, cwdFilePath } = await provider.buildExecCommand('echo ==== =ls', {
    id: randomUUID(),
    useSandbox: false,
  })
  try {
    const output = Bun.spawnSync([zsh!, '-f', '-c', commandString])
    expect(output.exitCode).toBe(0)
    expect(output.stdout.toString().trim()).toBe('==== =ls')
  } finally {
    await unlink(cwdFilePath).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
})
