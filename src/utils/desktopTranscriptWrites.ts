import { constants } from 'node:fs'
import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import { appendFlag, createFlag } from './fileOpenFlags.js'

export type TranscriptSaveListener = (
  error: Error | null,
  retry?: () => Promise<void>,
  discard?: () => Promise<void>,
) => void

async function openTranscript(path: string, continuing: boolean) {
  const flags = appendFlag | constants.O_WRONLY | (continuing ? 0 : createFlag)
  try {
    return await open(path, flags, 0o600)
  } catch (error) {
    if (continuing || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    return open(path, flags, 0o600)
  }
}

// One queue per main transcript. Keep the exact remaining UTF-8 bytes in
// memory while the desktop offers retry. Other sessions can keep writing.
export class DesktopTranscriptWrites {
  private pending: Buffer[] = []
  private chunk?: Buffer
  private offset = 0
  private start?: { dev: number; ino: number; size: number }
  private active?: Promise<void>
  private failed = false

  constructor(
    private path: string,
    private notify: TranscriptSaveListener,
    private onEmpty: () => void,
    private openFile = openTranscript,
  ) {}

  append(line: string) {
    this.pending.push(Buffer.from(line))
    if (!this.failed) void this.flush()
  }

  flush(retry = false): Promise<void> {
    if (this.active) return this.active
    if (this.failed && !retry) return Promise.resolve()
    this.active = this.write().then(() => {
      if (this.failed) this.notify(null)
      this.failed = false
    }, error => {
      this.failed = true
      this.notify(error, () => this.flush(true), async () => {
        await this.active
        if (this.failed) this.onEmpty()
      })
    }).finally(() => {
      this.active = undefined
      if (!this.failed) {
        if (this.pending.length || this.chunk) return this.flush()
        this.onEmpty()
      }
    })
    return this.active
  }

  private async write() {
    const file = await this.openFile(this.path, this.offset > 0)
    try {
      while (this.chunk || this.pending.length) {
        if (!this.chunk) {
          // A failed file may have buffered many turns. Limit the extra copy
          // when the user retries; a single large line already has its buffer.
          let size = 0
          let count = 0
          while (count < this.pending.length && size < 1024 * 1024) {
            size += this.pending[count++]!.length
          }
          const batch = this.pending.splice(0, count)
          this.chunk = count === 1 ? batch[0]! : Buffer.concat(batch, size)
        }
        const info = await file.stat()
        if (this.offset && this.start && (this.start.dev !== info.dev ||
          this.start.ino !== info.ino || this.start.size + this.offset !== info.size)) {
          throw new Error('会话文件在部分写入后发生变化，请先恢复原文件。')
        }
        if (!this.offset) this.start = { dev: info.dev, ino: info.ino, size: info.size }
        while (this.offset < this.chunk.length) {
          const { bytesWritten } = await file.write(this.chunk.subarray(this.offset))
          if (!bytesWritten) throw new Error('会话文件写入未取得进展。')
          this.offset += bytesWritten
        }
        this.chunk = undefined
        this.start = undefined
        this.offset = 0
      }
    } finally {
      await file.close()
    }
  }
}
