import { expect, spyOn, test } from 'bun:test'
import * as childProcess from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensurePrivateDirectory } from '../../../shared/security/credential-crypto.mjs'

test.skipIf(process.platform !== 'win32')('private directories retry a premature icacls timeout only once', () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-acl-timeout-'))
  const real = childProcess.execFileSync
  const timeout = () => {
    throw Object.assign(new Error('early timeout'), { code: 'ETIMEDOUT' })
  }
  const run = spyOn(childProcess, 'execFileSync')
  try {
    run.mockImplementationOnce(timeout).mockImplementation(real)
    ensurePrivateDirectory(join(root, 'transient'))
    expect(run.mock.calls[1]?.[1]).toEqual(run.mock.calls[0]?.[1])
    expect(run.mock.calls.at(-1)?.[1]).toEqual([join(root, 'transient')])

    run.mockClear().mockImplementation(timeout)
    expect(() => ensurePrivateDirectory(join(root, 'persistent'))).toThrow('early timeout')
    expect(run).toHaveBeenCalledTimes(2)

    run.mockClear().mockImplementation(() => {
      throw Object.assign(new Error('access denied'), { code: 'EACCES' })
    })
    expect(() => ensurePrivateDirectory(join(root, 'denied'))).toThrow('access denied')
    expect(run).toHaveBeenCalledTimes(1)
  } finally {
    run.mockRestore()
    rmSync(root, { recursive: true, force: true })
  }
}, 15000)
