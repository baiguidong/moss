import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { type FileHandle, open, realpath, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ToolPermissionContext } from '../Tool.js'
import { FileReadTool } from '../tools/FileReadTool/FileReadTool.js'
import { getCwd } from '../utils/cwd.js'
import {
  checkReadPermissionForTool,
  pathInAllowedWorkingPath,
} from '../utils/permissions/filesystem.js'
import { hasUncOrDevicePrefix } from '../utils/uncPath.js'
import { getAskRuleForTool, getDenyRuleForTool } from '../utils/permissions/permissions.js'

type ReadOptions = { offset?: number; max_bytes?: number; encoding?: string }

export async function readControlFileBytes(
  file: FileHandle,
  size: number,
  options: ReadOptions,
) {
  const offset = options.offset ?? 0
  const start = offset < 0 ? Math.max(0, size + offset) : Math.min(offset, size)
  const requested = Math.trunc(options.max_bytes ?? 0)
  const limit = requested > 0 ? Math.min(requested, 10_000_000) : 1_000_000
  // A file can grow after stat. Read one extra byte to detect truncation.
  const buffer = Buffer.allocUnsafe(limit + 1)
  let used = 0
  while (used < buffer.length) {
    const { bytesRead } = await file.read(buffer, used, buffer.length - used, start + used)
    if (!bytesRead) break
    used += bytesRead
  }
  const bytes = buffer.subarray(0, Math.min(used, limit))
  const data = options.encoding === 'base64'
    ? { contents: bytes.toString('base64'), encoding: 'base64' }
    : { contents: bytes.toString('utf8'), lossy: !isUtf8(bytes) }
  return {
    ...data,
    ...(used > limit && { truncated: true }),
    ...(options.offset !== undefined && {
      offset: start,
      read_bytes: bytes.length,
      total_bytes: size,
    }),
  }
}

export async function readControlFile(
  request: ReadOptions & { path: string },
  permission: ToolPermissionContext,
) {
  const { path } = request
  if (typeof path !== 'string' || !path || path.includes('\0') || hasUncOrDevicePrefix(path)) {
    return null
  }
  if (request.offset !== undefined && !Number.isSafeInteger(request.offset)) return null
  if (request.max_bytes !== undefined && !Number.isFinite(request.max_bytes)) return null
  if (getDenyRuleForTool(permission, FileReadTool) || getAskRuleForTool(permission, FileReadTool)) {
    return null
  }

  const allowed = (name: string) =>
    pathInAllowedWorkingPath(name, permission) &&
    checkReadPermissionForTool(FileReadTool, { file_path: name }, permission).behavior === 'allow'

  try {
    const absPath = resolve(getCwd(), path)
    if (!allowed(absPath)) return null
    const target = await realpath(absPath)
    if (!allowed(target)) return null
    const expected = await stat(target, { bigint: true })
    if (!expected.isFile()) return null
    const file = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const opened = await file.stat({ bigint: true })
      if (
        !opened.isFile() ||
        opened.dev !== expected.dev ||
        opened.ino !== expected.ino ||
        (await realpath(absPath)) !== target ||
        !allowed(absPath)
      ) return null
      const data = await readControlFileBytes(file, Number(opened.size), request)
      const etag = request.offset === undefined ? undefined : createHash('sha256')
        .update([opened.dev, opened.ino, opened.size, opened.mtimeNs, opened.ctimeNs].join(':'))
        .digest('hex')
      return { ...data, absPath, requested_path: path, ...(etag && { etag }) }
    } finally {
      await file.close()
    }
  } catch {
    return null
  }
}
