import fs, { constants, type BigIntStats } from 'node:fs'
import { createFlag } from './fileOpenFlags.js'
import {
  getErrnoCode,
  TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
} from './errors.js'

const maxRecoveryBytes = 64 * 1024 * 1024
const unsupportedSync = new Set(['EINVAL', 'ENOTSUP', 'EPERM', 'ENOSYS', 'EBADF'])

function readAtStart(fd: number, length: number): Buffer {
  const data = Buffer.allocUnsafe(length)
  let offset = 0
  while (offset < length) {
    const count = fs.readSync(fd, data, offset, length - offset, offset)
    if (count === 0) break
    offset += count
  }
  return data.subarray(0, offset)
}

function syncFile(fd: number): void {
  try {
    fs.fsyncSync(fd)
  } catch (error) {
    if (!unsupportedSync.has(getErrnoCode(error) ?? '')) throw error
  }
}

function snapshot(fd: number, info: BigIntStats): Buffer | undefined {
  if (!info.isFile() || info.size > BigInt(maxRecoveryBytes)) return
  try {
    return readAtStart(fd, Number(info.size))
  } catch {
    // Write-only handles cannot supply a recovery copy.
    return undefined
  }
}

type Recovery = 'clear' | 'replaced' | 'torn' | 'unflushed'

function restoreBytes(fd: number, original: Buffer, intended: Buffer): Recovery {
  let current: Buffer | undefined
  try {
    current = readAtStart(fd, Math.max(original.length, intended.length) + 1)
  } catch {
    // The first read succeeded. Recovery may still succeed after a transient read error.
  }
  if (current?.equals(original)) return 'clear'
  // Bytes belonging to neither version indicate another writer.
  if (current?.some((byte, i) => byte !== 0 && byte !== original[i] && byte !== intended[i])) {
    return 'torn'
  }

  let offset = 0
  while (offset < original.length) {
    const count = fs.writeSync(fd, original, offset, original.length - offset, offset)
    if (!count) throw new Error('write made no progress')
    offset += count
  }
  if (!current || current.length > original.length) fs.ftruncateSync(fd, original.length)
  try {
    syncFile(fd)
    return 'clear'
  } catch {
    return 'unflushed'
  }
}

function recover(
  path: string,
  fd: number | undefined,
  info: BigIntStats,
  original: Buffer | undefined,
  intended: Buffer,
  created: boolean,
): Recovery {
  if (!info.isFile()) return 'clear'
  try {
    const current = fs.lstatSync(path, { bigint: true })
    if (current.dev !== info.dev || current.ino !== info.ino) return 'replaced'
    if (created) {
      fs.unlinkSync(path)
      return 'clear'
    }
    if (!original) return 'torn'
    if (fd !== undefined) {
      try {
        return restoreBytes(fd, original, intended)
      } catch {
        // Retry through a fresh handle after an I/O or close failure.
      }
    }
    const reopened = fs.openSync(path, constants.O_RDWR | constants.O_NOFOLLOW)
    try {
      const again = fs.fstatSync(reopened, { bigint: true })
      if (again.ino !== info.ino || again.dev !== info.dev) return 'replaced'
      return restoreBytes(reopened, original, intended)
    } finally {
      fs.closeSync(reopened)
    }
  } catch {
    return 'torn'
  }
}

const recoveryMessages = {
  replaced: 'another writer has replaced the file',
  torn: "the file may be damaged, or hold another writer's save",
  unflushed: 'its old content is back but may not have reached the disk',
}

export function writeInPlace(
  path: string,
  intended: Buffer,
  existed: boolean,
  mode: number | undefined,
  stagedPath: string | undefined,
): void {
  const flags = createFlag | constants.O_NOFOLLOW
  let fd: number | undefined
  try {
    fd = fs.openSync(path, flags | constants.O_RDWR, mode)
  } catch {
    fd = fs.openSync(path, flags | constants.O_WRONLY, mode)
  }

  try {
    const info = fs.fstatSync(fd, { bigint: true })
    const created = !existed && info.size === 0n
    const original = snapshot(fd, info)
    if (info.isFile() && !original && !created) fs.ftruncateSync(fd, 0)
    try {
      fs.writeFileSync(fd, intended)
      if (original && fs.fstatSync(fd).size > intended.length) {
        fs.ftruncateSync(fd, intended.length)
      }
      syncFile(fd)
      const completed = fd
      fd = undefined
      fs.closeSync(completed)
    } catch (error) {
      const state = recover(path, fd, info, original, intended, created)
      if (state === 'clear' || !stagedPath) throw error
      const code = getErrnoCode(error)
      throw Object.assign(new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
        `Write to ${path} failed (${code ?? error}). ${recoveryMessages[state]}. The new content was preserved at ${stagedPath}.`,
        'writeFileSyncAndFlush: in-place fallback write failed, content preserved at temp path',
      ), { code, preservedPath: stagedPath })
    }
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        // Preserve the first operation's error.
      }
    }
  }
}
