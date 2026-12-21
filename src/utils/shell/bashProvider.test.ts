import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, realpath, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../../types/ids.js'
import { discardSessionEnvCache, getHookEnvFilePath } from '../sessionEnvironment.js'
import { runWithSessionIdContext } from '../sessionIdContext.js'
import { createBashShellProvider } from './bashProvider.js'

const zsh = Bun.which('zsh')

for (const shell of ['bash', 'zsh']) {
  const executable = Bun.which(shell)
  test.skipIf(!executable || process.platform === 'win32')(`${shell} runs the command after a trailing hook comment`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'moss-hook-env-'))
    const id = asSessionId(randomUUID())
    try {
      await runWithSessionIdContext(id, dir, async () => {
        const provider = await createBashShellProvider(executable!, { skipSnapshot: true })
        const hook = await getHookEnvFilePath('SessionStart', 0)
        for (const suffix of ['\n# end', ' # inline', ';', '\nfalse\n# end']) {
          await writeFile(hook, 'export TEST_HOOK_VALUE="x#y"' + suffix)
          discardSessionEnvCache(id)
          const { commandString, cwdFilePath } = await provider.buildExecCommand(
            'echo "$TEST_HOOK_VALUE"', { id: randomUUID(), useSandbox: false },
          )
          try {
            const output = Bun.spawnSync([executable!, '-c', commandString], { cwd: dir })
            expect(output.exitCode).toBe(0)
            expect(output.stdout.toString()).toBe('x#y\n')
            expect((await readFile(cwdFilePath, 'utf8')).trim()).toBe(await realpath(dir))
          } finally {
            await rm(cwdFilePath, { force: true })
          }
        }
      })
    } finally {
      discardSessionEnvCache(id)
      await rm(dir, { recursive: true, force: true })
    }
  })
}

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
