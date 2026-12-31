import { expect, spyOn, test } from 'bun:test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import * as detection from '../shell/powershellDetection.js'
import { parsePowerShellCommand } from './parser.js'

test.skipIf(process.platform !== 'win32')('an invalid PowerShell reports only the spawn code and is retried', async () => {
  const root = mkdtempSync(join(tmpdir(), 'parser-spawn-'))
  const program = join(root, 'pwsh.exe')
  writeFileSync(program, 'invalid fixture')
  const lookup = spyOn(detection, 'getCachedPowerShellPath')
    .mockResolvedValue(program)
  try {
    const command = 'Write-Output PRIVATE_FIXTURE'
    for (let i = 0; i < 2; i++) {
      const result = await parsePowerShellCommand(command)
      expect(result.valid).toBe(false)
      expect(result.errors[0]).toMatchObject({
        errorId: 'PwshSpawnError',
        message: expect.stringMatching(/^Failed to spawn PowerShell: [A-Z0-9_]{1,32}$/),
      })
    }
    expect(lookup).toHaveBeenCalledTimes(2)
  } finally {
    lookup.mockRestore()
    unlinkSync(program)
    rmdirSync(root)
  }
})
