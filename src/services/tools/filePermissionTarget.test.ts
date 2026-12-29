import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureFilePermissionTarget } from './filePermissionTarget.js'

test('changing a directory link invalidates pending file approvals', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-target-'))
  try {
    const first = join(root, 'first')
    const second = join(root, 'second')
    const alias = join(root, 'alias')
    for (const dir of [first, second]) {
      await mkdir(dir)
      await writeFile(join(dir, 'existing.txt'), 'fixture')
    }
    const kind = process.platform === 'win32' ? 'junction' : 'dir'
    await symlink(first, alias, kind)
    const checks = ['existing.txt', 'new.txt', 'new/future.txt'].map(name => {
      const path = join(alias, name)
      const verify = captureFilePermissionTarget(path)
      verify(path)
      return () => verify(path)
    })
    await rename(alias, join(root, 'old'))
    await symlink(second, alias, kind)
    for (const check of checks) expect(check).toThrow(/changed/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
