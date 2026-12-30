import { expect, spyOn, test } from 'bun:test'
import * as cp from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as managedPath from '../managedPath.js'
import { decodeRegistryOutput } from './rawRead.js'
import { parseRegQueryStdout, refreshMdmSettings } from './settings.js'

test('registry output keeps UTF-8 and decodes legacy Windows policy paths', async () => {
  const rows = [
    { bytes: Buffer.from([0xb2, 0xe2, 0xca, 0xd4]), page: '936', expected: '测试' },
    { bytes: Buffer.from([0x93, 0xfa, 0x96, 0x7b]), page: '932', expected: '日本' },
    { bytes: Buffer.from('测试日本'), page: '936', expected: '测试日本' },
  ]
  for (const { bytes, page, expected } of rows) {
    const row = Buffer.concat([
      Buffer.from('    Settings    REG_SZ    {"permissions":{"deny":["Read(./'),
      bytes,
      Buffer.from('.txt)"]}}\r\n'),
    ])
    let queries = 0
    const output = await decodeRegistryOutput(row, async () => {
      queries++
      return page
    })
    expect(JSON.parse(parseRegQueryStdout(output)!)).toEqual({
      permissions: { deny: ['Read(./' + expected + '.txt)'] },
    })
    expect(queries).toBe(expected === '测试日本' ? 0 : 1)
  }
})

test.skipIf(process.platform !== 'win32')('registry reads share one code page and preserve machine, file and user precedence', async () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-mdm-'))
  const base = spyOn(managedPath, 'getManagedFilePath').mockReturnValue(root)
  const dropIns = spyOn(managedPath, 'getManagedSettingsDropInDir').mockReturnValue(join(root, 'empty'))
  let machine = true
  let queries = 0
  const execute = spyOn(cp, 'execFile').mockImplementation(((file: string, args: string[], _options: unknown, callback: Function) => {
    expect(file).toMatch(/System32[\\/]reg\.exe$/i)
    if (args.at(-1) === 'OEMCP') {
      queries++
      callback(null, '    OEMCP    REG_SZ    936\r\n')
    } else {
      const isMachine = args[1]?.startsWith('HKLM')
      const suffix = isMachine ? 'machine' : 'user'
      const row = Buffer.concat([
        Buffer.from('    Settings    REG_SZ    {"permissions":{"deny":["Read(./'),
        Buffer.from([0xb2, 0xe2, 0xca, 0xd4]),
        Buffer.from(suffix + '.txt)"]}}\r\n'),
      ])
      callback(isMachine && !machine ? new Error('absent') : null, row)
    }
    return new cp.ChildProcess()
  }) as typeof cp.execFile)
  try {
    const first = await refreshMdmSettings()
    expect(first.mdm.settings.permissions?.deny).toEqual(['Read(./测试machine.txt)'])
    expect(first.hkcu.settings).toEqual({})
    expect(queries).toBe(1)
    machine = false
    const second = await refreshMdmSettings()
    expect(second.mdm.settings).toEqual({})
    expect(second.hkcu.settings.permissions?.deny).toEqual(['Read(./测试user.txt)'])
    writeFileSync(join(root, 'managed-settings.json'), '{"language":"English"}')
    expect((await refreshMdmSettings()).hkcu.settings).toEqual({})
  } finally {
    execute.mockRestore()
    dropIns.mockRestore()
    base.mockRestore()
    rmSync(root, { recursive: true, force: true })
  }
})
