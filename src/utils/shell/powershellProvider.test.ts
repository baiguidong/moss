import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { buildPowerShellArgs, createPowerShellProvider } from './powershellProvider.js'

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
