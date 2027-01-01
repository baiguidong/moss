import { expect, spyOn, test } from 'bun:test'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { getFsImplementation } from './fsOperations.js'
import { tryReadImageFromPath } from './imagePaste.js'

test('dragged images check the path and its target before reading any bytes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-drop-'))
  const file = join(root, 'restricted.png')
  const link = join(root, 'link.png')
  const permissions = {
    ...getEmptyToolPermissionContext(),
    alwaysDenyRules: { session: ['Read(//**/restricted.png)'] },
  }
  try {
    writeFileSync(file, await sharp({ create: {
      width: 20, height: 10, channels: 3, background: 'blue',
    } }).png().toBuffer())
    using read = spyOn(getFsImplementation(), 'readFileBytesSync')
    expect(await tryReadImageFromPath(file, permissions)).toBeNull()
    if (process.platform !== 'win32') {
      symlinkSync(file, link)
      expect(await tryReadImageFromPath(link, permissions)).toBeNull()
    }
    expect(read).not.toHaveBeenCalled()
    expect(await tryReadImageFromPath(file, getEmptyToolPermissionContext())).toMatchObject({
      mediaType: 'image/png',
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
