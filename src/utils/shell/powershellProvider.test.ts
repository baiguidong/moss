import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../../types/ids.js'
import { discardSessionEnvCache, getHookEnvFilePath } from '../sessionEnvironment.js'
import { runWithSessionIdContext } from '../sessionIdContext.js'
import { deleteSessionEnvVar, getSessionEnvVars, setSessionEnvVar } from '../sessionEnvVars.js'
import { buildPowerShellArgs, createPowerShellProvider } from './powershellProvider.js'

test('PowerShell accepts only complete sets of literal hook assignments', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-ps-env-'))
  const id = asSessionId(randomUUID())
  const provider = createPowerShellProvider('powershell.exe')
  try {
    await runWithSessionIdContext(id, dir, async () => {
      const hook = await getHookEnvFilePath('SessionStart', 0)
      const fromHook = async (script: string) => {
        await writeFile(hook, script)
        discardSessionEnvCache(id)
        return provider.getEnvironmentOverrides('echo hello')
      }
      const env = await fromHook([
        '# comment', 'TEST365=one', 'export QUOTED365="two words"',
        "SINGLE365='value=3'", 'TEST365=last',
      ].join('\r\n'))
      expect(env).toMatchObject({ TEST365: 'last', QUOTED365: 'two words', SINGLE365: 'value=3' })
      expect(process.env.TEST365).toBeUndefined()
      for (const line of ['echo other', 'REF=$HOME', 'RUN=$(echo hi)', 'BAD=no; echo hi']) {
        expect((await fromHook('TEST365=first\n' + line)).TEST365).toBeUndefined()
      }
    })
  } finally {
    discardSessionEnvCache(id)
    await rm(dir, { recursive: true, force: true })
  }
})

test.skipIf(process.platform !== 'win32')('PowerShell provides a default Python pipe encoding only when unset', async () => {
  const key = 'PYTHONIOENCODING'
  const inherited = process.env[key]
  const session = getSessionEnvVars().get(key)
  const provider = createPowerShellProvider('powershell.exe')
  const overrides = () => provider.getEnvironmentOverrides('python example.py')
  try {
    delete process.env[key]
    deleteSessionEnvVar(key)
    expect((await overrides())[key]).toBe('utf-8:surrogateescape')
    expect(process.env[key]).toBeUndefined()
    process.env[key] = 'utf-8:replace'
    expect((await overrides())[key]).toBeUndefined()
    setSessionEnvVar(key, 'ascii')
    expect((await overrides())[key]).toBe('ascii')
    delete process.env[key]
    expect((await overrides())[key]).toBe('ascii')
  } finally {
    if (inherited === undefined) delete process.env[key]
    else process.env[key] = inherited
    if (session === undefined) deleteSessionEnvVar(key)
    else setSessionEnvVar(key, session)
  }
})

test.skipIf(process.platform !== 'win32')('PowerShell children see EOF when the tool has no input', async () => {
  const { exec } = await import('../Shell.js')
  for (const stream of [false, true]) {
    const command = "node -e 'setTimeout(()=>process.exit(9),2000);process.stdin.on(`end`,()=>{console.log(`EOF`);process.exit(0)}).resume()'"
    let output = ''
    const shell = await exec(command, new AbortController().signal, 'powershell', {
      onStdout: stream ? chunk => { output += chunk } : undefined,
      timeout: 10000,
    })
    try {
      const result = await shell.result
      expect(result.code).toBe(0)
      expect((stream ? output : result.stdout).trim()).toBe('EOF')
    } finally {
      shell.cleanup()
    }
  }
}, 30000)

test.skipIf(process.platform !== 'win32')('PowerShell returns UTF-8 text and warnings from a non-UTF console', async () => {
  const provider = createPowerShellProvider('powershell.exe')
  const { commandString, cwdFilePath } = await provider.buildExecCommand(
    "Write-Output '中文 日本語 한글'; Write-Warning '警告 注意 경고'",
    { id: randomUUID(), useSandbox: false },
  )
  try {
    const script = '[Console]::OutputEncoding = [Text.Encoding]::GetEncoding(936)\n' + commandString
    const result = spawnSync(provider.shellPath, provider.getSpawnArgs(script), { encoding: 'utf8' })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('中文 日本語 한글')
    expect(result.stdout).toContain('警告 注意 경고')
  } finally {
    rmSync(cwdFilePath, { force: true })
  }
}, 20000)

test.skipIf(process.platform !== 'win32')('PowerShell suppresses progress by default but allows explicit overrides', async () => {
  const provider = createPowerShellProvider('powershell.exe')
  const { commandString, cwdFilePath } = await provider.buildExecCommand(
    "$ProgressPreference; $ProgressPreference = 'Continue'; $ProgressPreference",
    { id: randomUUID(), useSandbox: false },
  )
  try {
    const result = spawnSync(provider.shellPath, provider.getSpawnArgs(commandString), { encoding: 'utf8' })
    expect(result.status).toBe(0)
    expect(result.stdout.trim().split(/\r?\n/)).toEqual(['SilentlyContinue', 'Continue'])
  } finally {
    rmSync(cwdFilePath, { force: true })
  }
}, 20000)

test.skipIf(process.platform !== 'win32')('Windows PowerShell redirects and appends UTF-8 but honors explicit encodings', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-ps-redirect-'))
  const provider = createPowerShellProvider('powershell.exe')
  const { commandString, cwdFilePath } = await provider.buildExecCommand([
    "'中文' > result.txt",
    "'APPEND' >> result.txt",
    "'中文' | Out-File explicit.txt -Encoding Unicode",
    "$PSDefaultParameterValues['Out-File:Encoding'] = 'ascii'",
    "'ASCII' > override.txt",
  ].join('\n'), { id: randomUUID(), useSandbox: false })
  try {
    const result = spawnSync(provider.shellPath, provider.getSpawnArgs(commandString), {
      cwd: dir, encoding: 'utf8', windowsHide: true,
    })
    expect(result.status, result.stderr).toBe(0)
    expect(readFileSync(join(dir, 'result.txt'), 'utf8')).toBe('\uFEFF中文\r\nAPPEND\r\n')
    expect(readFileSync(join(dir, 'explicit.txt'), 'utf16le')).toBe('\uFEFF中文\r\n')
    expect(readFileSync(join(dir, 'override.txt'), 'utf8')).toBe('ASCII\r\n')
  } finally {
    rmSync(cwdFilePath, { force: true })
    await rm(dir, { recursive: true, force: true })
  }
}, 20000)

test('pwsh and hooks preserve the original command', async () => {
  const command = 'Write-Output ok'
  for (const path of ['pwsh.exe', '/usr/bin/pwsh']) {
    const { commandString } = await createPowerShellProvider(path).buildExecCommand(
      command, { id: 1, useSandbox: false },
    )
    expect(commandString.startsWith(command)).toBe(true)
  }
  expect(buildPowerShellArgs(command).at(-1)).toBe(command)
})

test.skipIf(process.platform !== 'win32')('PowerShell flushes object tables before exiting with the native status', async () => {
  const provider = createPowerShellProvider('powershell.exe')
  const { commandString, cwdFilePath } = await provider.buildExecCommand(
    "[pscustomobject]@{Label='example';Count=7}; cmd.exe /c exit 7",
    { id: randomUUID(), useSandbox: false },
  )
  try {
    const result = spawnSync(provider.shellPath, provider.getSpawnArgs(commandString), { encoding: 'utf8' })
    expect(result.status).toBe(7)
    expect(readFileSync(cwdFilePath, 'utf8').trim()).toBe(process.cwd())
    expect(result.stdout).toMatch(/Label\s+Count/)
    expect(result.stdout).toMatch(/example\s+7/)
  } finally {
    rmSync(cwdFilePath, { force: true })
  }
}, 20000)

test.skipIf(process.platform !== 'win32')('Windows PowerShell pipes UTF-8 without a BOM and respects script overrides', async () => {
  const provider = createPowerShellProvider('powershell.exe')
  const pipe = "'中文' | node -e 'console.log(require(`fs`).readFileSync(0).toString(`hex`))'"
  const command = [
    pipe,
    '$OutputEncoding = [Text.Encoding]::ASCII',
    pipe,
    'cmd.exe /c exit 7',
  ].join('\n')
  const { commandString, cwdFilePath } = await provider.buildExecCommand(
    command, { id: randomUUID(), useSandbox: false },
  )
  try {
    const result = spawnSync(provider.shellPath, provider.getSpawnArgs(commandString), { encoding: 'utf8' })
    expect(result.status).toBe(7)
    expect(result.stdout.trim().split(/\r?\n/)).toEqual(['e4b8ade696870d0a', '3f3f0d0a'])
  } finally {
    rmSync(cwdFilePath, { force: true })
  }
}, 20000)
