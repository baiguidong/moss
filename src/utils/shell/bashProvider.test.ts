import { expect, spyOn, test } from 'bun:test'
import * as files from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, realpath, rm, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../../types/ids.js'
import { discardSessionEnvCache, getHookEnvFilePath } from '../sessionEnvironment.js'
import { runWithSessionIdContext } from '../sessionIdContext.js'
import { windowsPathToPosixPath } from '../windowsPaths.js'
import { createBashShellProvider } from './bashProvider.js'

const zsh = Bun.which('zsh')

const bash = Bun.which('bash') ?? process.env.CLAUDE_CODE_GIT_BASH_PATH
const printCwd = process.platform === 'win32' ? 'pwd -W' : 'pwd'

test.skipIf(process.platform !== 'darwin' || !zsh)('zsh disables background renicing only inside the macOS sandbox', async () => {
  const provider = await createBashShellProvider(zsh!, { skipSnapshot: true })
  for (const useSandbox of [false, true, false]) {
    const { commandString } = await provider.buildExecCommand('echo one & wait', {
      id: randomUUID(),
      useSandbox,
      sandboxTmpDir: useSandbox ? tmpdir() : undefined,
    })
    expect(commandString.includes('NO_BG_NICE')).toBe(useSandbox)
  }
})

test('Bash uses the system temp directory outside the sandbox only when unset', async () => {
  const previous = process.env.TMPDIR
  const provider = await createBashShellProvider(bash ?? 'bash.exe', { skipSnapshot: true })
  try {
    delete process.env.TMPDIR
    await provider.buildExecCommand('echo ok', { id: 'inside', useSandbox: true, sandboxTmpDir: '/tmp/inside' })
    expect((await provider.getEnvironmentOverrides('echo ok')).TMPDIR).toBe('/tmp/inside')
    await provider.buildExecCommand('echo ok', { id: 'outside', useSandbox: false })
    const defaults = await provider.getEnvironmentOverrides('echo ok')
    expect(defaults.TMPDIR).toBe(process.platform === 'win32' ? windowsPathToPosixPath(tmpdir()) : tmpdir())
    expect(defaults.CLAUDE_CODE_TMPDIR).toBeUndefined()
    expect(process.env.TMPDIR).toBeUndefined()
    process.env.TMPDIR = '/c/custom temporary directory'
    expect((await provider.getEnvironmentOverrides('echo ok')).TMPDIR).toBeUndefined()
  } finally {
    if (previous === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = previous
  }
})

test('sandbox temp directory matches the permission-resolved temp root', async () => {
  const { getSandboxTempDir } = await import('../Shell.js')
  const { getClaudeTempDir } = await import('../permissions/filesystem.js')
  expect(getSandboxTempDir()).toBe(getClaudeTempDir().replace(/[\\/]+$/, ''))
})

test.skipIf(!bash)('a fast background command retains output during delayed descriptor close', async () => {
  const { exec } = await import('../Shell.js')
  const open = files.open
  const stub = spyOn(files, 'open').mockImplementation(async (...args: Parameters<typeof open>) => {
    const handle = await open(...args)
    if (String(args[0]).endsWith('.output')) {
      const close = handle.close.bind(handle)
      handle.close = async () => {
        await close()
        await new Promise(resolve => setTimeout(resolve, 350))
      }
    }
    return handle
  })
  try {
    const shell = await exec('echo FAST_BACKGROUND', new AbortController().signal, 'bash', {
      startInBackground: true,
    })
    try {
      const result = await shell.result
      expect(result.backgroundTaskId).toBe(shell.taskOutput.taskId)
      expect((await readFile(shell.taskOutput.path, 'utf8')).trim()).toBe('FAST_BACKGROUND')
    } finally {
      shell.cleanup()
      await rm(shell.taskOutput.path, { force: true })
    }
  } finally {
    stub.mockRestore()
  }
})

test.skipIf(!bash || process.platform !== 'win32')('stopped Windows background output keeps the last line and one closing marker', async () => {
  const { exec } = await import('../Shell.js')
  const shell = await exec('echo CHECK390; sleep 15', new AbortController().signal, 'bash', {
    startInBackground: true,
  })
  const read = () => readFile(shell.taskOutput.path, 'utf8')
  try {
    for (let i = 0; i < 50 && !(await read()).includes('CHECK390'); i++) await Bun.sleep(100)
    expect(await read()).toContain('CHECK390')
    shell.kill()
    await shell.result
    for (let i = 0; i < 65 && !(await read()).includes('[killed]'); i++) await Bun.sleep(100)
    expect((await read()).trim()).toMatch(/^CHECK390\s+\[killed\]$/)
  } finally {
    if (shell.status === 'backgrounded') shell.kill()
    shell.cleanup()
    await rm(shell.taskOutput.path, { force: true })
  }
}, 25000)

for (const method of ['mkdir', 'open'] as const) {
  test.skipIf(!bash)(`Bash reports a full disk before running the command on ${method}`, async () => {
    const { exec } = await import('../Shell.js')
    const { runWithCwdOverride } = await import('../cwd.js')
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-shell-full-')))
    const original = files[method] as (...args: unknown[]) => Promise<unknown>
    const stub = spyOn(files, method).mockImplementation((async (...args: unknown[]) => {
      const path = String(args[0]).replaceAll('\\', '/')
      if (method === 'mkdir' ? path.endsWith('/tasks') : path.endsWith('.output')) {
        throw Object.assign(new Error('ENOSPC private-file'), { code: 'ENOSPC' })
      }
      return original(...args)
    }) as typeof files[typeof method])
    try {
      await runWithCwdOverride(dir, async () => {
        const result = await (await exec('echo RAN > marker', new AbortController().signal, 'bash')).result
        expect(result.preSpawnError).toMatch(/disk is full/i)
        expect(result.preSpawnError).toContain('not run')
        expect(result.preSpawnError).not.toContain('private-file')
        await expect(realpath(join(dir, 'marker'))).rejects.toThrow()
      })
    } finally {
      stub.mockRestore()
      await rm(dir, { recursive: true, force: true })
    }
  })
}

test.skipIf(!bash || process.platform !== 'win32')('a usable Windows cwd does not require realpath support', async () => {
  const { exec } = await import('../Shell.js')
  const { runWithCwdOverride, setCurrentCwdOverride } = await import('../cwd.js')
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-lookup-')))
  const original = files.realpath
  const stub = spyOn(files, 'realpath').mockImplementation((async (path, options) => {
    if (path === dir) throw Object.assign(new Error('lookup unavailable'), { code: 'ENOSYS' })
    return original(path, options)
  }) as typeof files.realpath)
  try {
    await runWithCwdOverride(dir, async () => {
      const result = await (await exec('echo ran > marker', new AbortController().signal, 'bash')).result
      expect(result.code).toBe(0)
      expect((await readFile(join(dir, 'marker'), 'utf8')).trim()).toBe('ran')
      setCurrentCwdOverride(join(dir, 'marker'))
      const failed = await (await exec('echo unexpected > extra', new AbortController().signal, 'bash')).result
      expect(failed.preSpawnError).toContain('not run')
      await expect(readFile(join(dir, 'extra'))).rejects.toThrow()
    })
  } finally {
    stub.mockRestore()
    await rm(dir, { recursive: true, force: true })
  }
})

test.skipIf(!bash)('Bash refuses to replay a command in the launch directory after losing its cwd', async () => {
  const { exec } = await import('../Shell.js')
  const { runWithCwdOverride, setCurrentCwdOverride } = await import('../cwd.js')
  const launch = await realpath(await mkdtemp(join(tmpdir(), 'moss-shell-cwd-')))
  try {
    await runWithCwdOverride(launch, async () => {
      setCurrentCwdOverride(join(launch, 'gone'))
      const run = async (command: string) =>
        (await exec(command, new AbortController().signal, 'bash')).result
      const failed = await run('echo unexpected > marker')
      expect(await readFile(join(launch, 'marker'), 'utf8').catch(error => error.code)).toBe('ENOENT')
      expect(failed.preSpawnError).toContain('not run')
      expect(failed.preSpawnError).toContain(launch)
      expect(await realpath((await run(printCwd)).stdout.trim())).toBe(launch)
    })
  } finally {
    await rm(launch, { recursive: true, force: true })
  }
})

test.skipIf(!bash)('Bash recovers a missing launch directory without replaying the command or moving another session', async () => {
  const { exec } = await import('../Shell.js')
  const { getCwd, getSessionOriginalCwd, runWithCwdOverride } = await import('../cwd.js')
  const { resetCwdIfOutsideProject } = await import('../../tools/BashTool/utils.js')
  const { getEmptyToolPermissionContext } = await import('../../Tool.js')
  const root = await mkdtemp(join(tmpdir(), 'moss-shell-recovery-'))
  const launch = join(root, 'missing')
  const cleanup = new Set<string>()
  try {
    const locations = await Promise.all([0, 1].map(() =>
      runWithSessionIdContext(asSessionId(randomUUID()), root, () =>
        runWithCwdOverride(launch, async () => {
          const run = async (command: string) =>
            (await exec(command, new AbortController().signal, 'bash')).result
          const first = await run('echo SHOULD_NOT_RUN')
          expect(first.preSpawnError).toContain('not run')
          expect(first.stdout).not.toContain('SHOULD_NOT_RUN')
          resetCwdIfOutsideProject(getEmptyToolPermissionContext())
          const recovered = getCwd()
          cleanup.add(recovered)
          expect(getSessionOriginalCwd()).toBe(launch)
          expect(first.preSpawnError).toContain(recovered)
          const next = await run(printCwd)
          expect(next.code).toBe(0)
          expect(await realpath(next.stdout.trim())).toBe(await realpath(recovered))
          return recovered
        }),
      ),
    ))
    expect(locations[0]).not.toBe(locations[1])
  } finally {
    for (const dir of cleanup) await rmdir(dir)
    await rm(root, { recursive: true, force: true })
  }
})

for (const shell of ['bash', 'zsh']) {
  const executable = shell === 'bash' ? bash : zsh
  test.skipIf(!executable)(`${shell} runs the command after a trailing hook comment`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'moss-hook-env-'))
    const id = asSessionId(randomUUID())
    try {
      await runWithSessionIdContext(id, dir, async () => {
        const provider = await createBashShellProvider(executable!, { skipSnapshot: true })
        const hook = await getHookEnvFilePath('SessionStart', 0)
        for (const suffix of ['\n# end', ' # inline', ';', '\nfalse\n# end', '\r\n# end']) {
          await writeFile(hook, 'export TEST_HOOK_VALUE="x#y"' + suffix)
          discardSessionEnvCache(id)
          const { commandString, cwdFilePath } = await provider.buildExecCommand(
            'echo "$TEST_HOOK_VALUE"', { id: randomUUID(), useSandbox: false },
          )
          try {
            const output = Bun.spawnSync([executable!, '-c', commandString], { cwd: dir })
            expect(output.exitCode).toBe(0)
            expect(output.stdout.toString()).toBe('x#y\n')
            const recorded = (await readFile(cwdFilePath, 'utf8')).trim()
            expect(await realpath(recorded)).toBe(await realpath(dir))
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
