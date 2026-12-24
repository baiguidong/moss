import { createHash } from 'node:crypto'

// The watcher may coalesce an internal write with a subsequent external edit.
const writes = new Map<string, { time: number; hash: string }>()

function contentHash(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

export function markInternalWrite(path: string, content: string): void {
  writes.set(path, { time: Date.now(), hash: contentHash(content) })
}

export function forgetInternalWrite(path: string): void {
  writes.delete(path)
}

export function consumeInternalWrite(path: string, windowMs: number): string | undefined {
  const write = writes.get(path)
  if (!write) return
  writes.delete(path)
  return Date.now() - write.time < windowMs ? write.hash : undefined
}

export function matchesInternalWrite(hash: string, content: Buffer): boolean {
  return contentHash(content) === hash
}

export function clearInternalWrites(): void {
  writes.clear()
}
