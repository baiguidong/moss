import { constants } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setFlagAgentsFilePaths } from '../../bootstrap/state.js'
import { safeParseJSON } from '../../utils/json.js'
import { validateAgentsFlag } from './loadAgentsDir.js'

const maxBytes = 256 * 1024 * 1024

async function readAgentsFile(path: string): Promise<string> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await handle.stat({ bigint: true })
    if (!info.isFile()) throw new Error('expected a regular file')
    if (info.size > maxBytes) throw new Error('file is larger than 256 MiB')
    const resolved = await realpath(path)
    const actual = await stat(resolved, { bigint: true })
    if (actual.dev !== info.dev || actual.ino !== info.ino) {
      throw new Error('file changed while it was read')
    }
    // Bound reads even if a writer appends data after stat.
    const bytes = Buffer.allocUnsafe(Number(info.size) + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    if (offset !== Number(info.size)) throw new Error('file changed while it was read')
    setFlagAgentsFilePaths([path, resolved])
    return bytes.toString('utf8', 0, offset)
  } finally {
    await handle.close()
  }
}

export async function parseAgentsFlag(
  value: string,
  options: { print: boolean; resume: boolean },
): Promise<unknown> {
  if (!value) return undefined
  let parsed = safeParseJSON(value, false)
  let path: string | undefined
  if (parsed === null && !value.trimStart().startsWith('{')) {
    if (!options.print) throw new Error('--agents takes a file path only with --print (-p)')
    path = resolve(value)
    try {
      parsed = safeParseJSON(await readAgentsFile(path), false)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`--agents file not found: ${path}`)
      }
      throw new Error(`Error reading --agents file ${path}: ${String(error)}`)
    }
  }
  if (path || !options.resume) {
    const error = validateAgentsFlag(parsed)
    if (error) throw new Error(`Invalid --agents configuration:\n${error}${path ? '\n(read from ' + path + ')' : ''}`)
  }
  return parsed
}
