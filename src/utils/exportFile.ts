import { randomUUID } from 'node:crypto'
import { link, lstat, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { expandPath } from './path.js'
import { getErrnoCode, isENOENT } from './errors.js'

export class ExportFileExistsError extends Error {
  constructor(readonly filepath: string) {
    super('The file already exists · run /export to overwrite it')
  }
}

export function getExportFilePath(filename: string): string {
  return expandPath(extname(filename) ? filename : filename + '.txt')
}

export async function saveConversationExport(filepath: string, content: string, overwrite = false): Promise<void> {
  await mkdir(dirname(filepath), { recursive: true })
  const existing = await lstat(filepath).catch(error => {
    if (!isENOENT(error)) throw error
    return undefined
  })
  if (existing?.isSymbolicLink()) throw new Error(`Refusing to write through symlink: ${filepath}`)

  const temporary = join(dirname(filepath), `.export-${randomUUID()}.tmp`)
  const handle = await open(temporary, 'wx', existing?.mode)
  try {
    try {
      await handle.writeFile(content, 'utf8')
      if (existing) await handle.chmod(existing.mode)
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (overwrite) {
      await rename(temporary, filepath)
      return
    }
    try {
      await link(temporary, filepath)
    } catch (error) {
      if (getErrnoCode(error) === 'EEXIST') throw new ExportFileExistsError(filepath)
      // Filesystems without hard links still support exclusive creation.
      try {
        await writeFile(filepath, content, { encoding: 'utf8', flag: 'wx', flush: true })
      } catch (fallbackError) {
        if (getErrnoCode(fallbackError) === 'EEXIST') throw new ExportFileExistsError(filepath)
        throw fallbackError
      }
    }
  } finally {
    await unlink(temporary).catch(error => { if (!isENOENT(error)) throw error })
  }
}
