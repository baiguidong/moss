// ---------------------------------------------------------------------------
// readFileInRange — line-oriented file reader with two code paths
// ---------------------------------------------------------------------------
//
// Returns lines [offset, offset + maxLines) from a file.
//
// Fast path (regular files < 10 MB):
//   Opens the file, stats the fd, reads the whole file with readFile(),
//   then splits lines in memory.  This avoids the per-chunk async overhead
//   of createReadStream and is ~2x faster for typical source files.
//
// Streaming path (large files, pipes, devices, etc.):
//   Uses createReadStream with manual indexOf('\n') scanning.  Content is
//   only accumulated for lines inside the requested range — lines outside
//   the range are counted (for totalLines) but discarded, so reading line
//   1 of a 100 GB file won't balloon RSS.
//
//   All event handlers (streamOnOpen/Data/End) are module-level named
//   functions with zero closures.  State lives in a StreamState object;
//   handlers access it via `this`, bound at registration time.
//
//   Lifecycle: `open`, `end`, and `error` use .once() (auto-remove).
//   `data` fires until the stream ends or is destroyed — either way the
//   stream and state become unreachable together and are GC'd.
//
//   On error (including maxBytes exceeded), stream.destroy(err) emits
//   'error' → reject (passed directly to .once('error')).
//
// Both paths strip UTF-8 BOM and \r (CRLF → LF).
//
// mtime comes from fstat/stat on the already-open fd — no extra open().
//
// maxBytes behavior depends on options.truncateOnByteLimit:
//   false (default): legacy semantics — throws FileTooLargeError if the FILE
//     size exceeds maxBytes. Streams also enforce the limit as bytes arrive.
//   true: caps SELECTED OUTPUT at maxBytes.  Stops at the last complete line
//     that fits; sets truncatedByBytes in the result.  Never throws.
// ---------------------------------------------------------------------------

import { textFileEncoding } from './textFileEncoding.js'
import { getFsImplementation } from './fsOperations.js'
import { isUtf8 } from 'node:buffer'
import { constants, createReadStream, fstat } from 'fs'
import { stat as fsStat, open, readFile } from 'fs/promises'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { utf8Prefix } from './boundedToolOutput.js'
import { formatFileSize } from './format.js'
import { toError } from './errors.js'

const FAST_PATH_MAX_SIZE = 10 * 1024 * 1024 // 10 MB

export type ReadFileRangeResult = {
  content: string
  encodingIssue?: 'invalidUtf8' | 'oddUtf16'
  lineCount: number
  totalLines: number
  totalBytes: number
  readBytes: number
  mtimeMs: number
  /** true when output was clipped to maxBytes under truncate mode */
  truncatedByBytes?: boolean
  truncatedFirstLine?: boolean
}

export class FileTooLargeError extends Error {
  constructor(
    public sizeInBytes: number,
    public maxSizeBytes: number,
    scope: 'file' | 'range' = 'file',
  ) {
    super(
      scope === 'range'
        ? `The requested line range contains over ${formatFileSize(maxSizeBytes)} of text, more than a read can return. Use a smaller limit or search for specific content if a single line is this large.`
        : `File content (${formatFileSize(sizeInBytes)}) exceeds maximum allowed size (${formatFileSize(maxSizeBytes)}). Use offset and limit parameters to read specific portions of the file, or search for specific content instead of reading the whole file.`,
    )
    this.name = 'FileTooLargeError'
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export async function readFileInRange(
  filePath: string,
  offset = 0,
  maxLines?: number,
  maxBytes?: number,
  signal?: AbortSignal,
  options?: { truncateOnByteLimit?: boolean; keepFirstLinePrefix?: boolean; regularFileOnly?: boolean },
): Promise<ReadFileRangeResult> {
  signal?.throwIfAborted()
  const truncateOnByteLimit = options?.truncateOnByteLimit ?? false

  // stat to decide the code path and guard against OOM.
  // For regular files under 10 MB: readFile + in-memory split (fast).
  // Everything else (large files, FIFOs, devices): streaming.
  const stats = await fsStat(filePath)

  if (stats.isDirectory()) {
    throw new Error(
      `EISDIR: illegal operation on a directory, read '${filePath}'`,
    )
  }

  if (stats.isFile() && !truncateOnByteLimit && maxBytes !== undefined && stats.size > maxBytes) {
    throw new FileTooLargeError(stats.size, maxBytes)
  }

  const boundedRefresh = options?.regularFileOnly
  if (boundedRefresh && (!stats.isFile() || maxBytes === undefined)) {
    throw new Error('Change detection requires a bounded regular file')
  }
  if (boundedRefresh || (stats.isFile() && stats.size < FAST_PATH_MAX_SIZE && !options?.keepFirstLinePrefix)) {
    // A file can be replaced between stat and open. Check the same descriptor we read.
    const bytes = boundedRefresh
      ? await getFsImplementation().readFileBytes(filePath, maxBytes, signal)
      : await readFile(filePath, { signal })
    const encoding = textFileEncoding(bytes)
    const result = readFileInRangeFast(
      bytes.toString(encoding),
      stats.mtimeMs,
      offset,
      maxLines,
      truncateOnByteLimit ? maxBytes : undefined,
    )
    if (encoding === 'utf16le' && bytes.length % 2 !== 0) result.encodingIssue = 'oddUtf16'
    if (encoding === 'utf8' && !isUtf8(bytes)) result.encodingIssue = 'invalidUtf8'
    return result
  }

  return readFileInRangeStreaming(
    filePath,
    offset,
    maxLines,
    maxBytes,
    truncateOnByteLimit,
    options?.keepFirstLinePrefix ?? false,
    signal,
    stats.isFIFO() && process.platform !== 'win32',
  )
}

// ---------------------------------------------------------------------------
// Fast path — readFile + in-memory split
// ---------------------------------------------------------------------------

function readFileInRangeFast(
  raw: string,
  mtimeMs: number,
  offset: number,
  maxLines: number | undefined,
  truncateAtBytes: number | undefined,
): ReadFileRangeResult {
  const endLine = maxLines !== undefined ? offset + maxLines : Infinity

  // Strip BOM.
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw

  // Split lines, strip \r, select range.
  const selectedLines: string[] = []
  let lineIndex = 0
  let startPos = 0
  let newlinePos: number
  let selectedBytes = 0
  let truncatedByBytes = false

  function tryPush(line: string): boolean {
    if (truncateAtBytes !== undefined) {
      const sep = selectedLines.length > 0 ? 1 : 0
      const nextBytes = selectedBytes + sep + Buffer.byteLength(line)
      if (nextBytes > truncateAtBytes) {
        truncatedByBytes = true
        return false
      }
      selectedBytes = nextBytes
    }
    selectedLines.push(line)
    return true
  }

  while ((newlinePos = text.indexOf('\n', startPos)) !== -1) {
    if (lineIndex >= offset && lineIndex < endLine && !truncatedByBytes) {
      let line = text.slice(startPos, newlinePos)
      if (line.endsWith('\r')) {
        line = line.slice(0, -1)
      }
      tryPush(line)
    }
    lineIndex++
    startPos = newlinePos + 1
  }

  // Final fragment (no trailing newline).
  if (lineIndex >= offset && lineIndex < endLine && !truncatedByBytes) {
    let line = text.slice(startPos)
    if (line.endsWith('\r')) {
      line = line.slice(0, -1)
    }
    tryPush(line)
  }
  lineIndex++

  const content = selectedLines.join('\n')
  return {
    content,
    lineCount: selectedLines.length,
    totalLines: lineIndex,
    totalBytes: Buffer.byteLength(text, 'utf8'),
    readBytes: Buffer.byteLength(content, 'utf8'),
    mtimeMs,
    ...(truncatedByBytes ? { truncatedByBytes: true } : {}),
  }
}

// ---------------------------------------------------------------------------
// Streaming path — createReadStream + event handlers
// ---------------------------------------------------------------------------

type StreamState = {
  stream: Readable
  offset: number
  endLine: number
  maxBytes: number | undefined
  truncateOnByteLimit: boolean
  resolve: (value: ReadFileRangeResult) => void
  totalBytesRead: number
  selectedBytes: number
  truncatedByBytes: boolean
  keepFirstLinePrefix: boolean
  truncatedFirstLine: boolean
  currentLineIndex: number
  selectedLines: string[]
  partial: string
  prefix?: Buffer
  encoding?: ReturnType<typeof textFileEncoding>
  decoder: TextDecoder
  validator?: TextDecoder
  isFirstChunk: boolean
  resolveMtime: (ms: number) => void
  mtimeReady: Promise<number>
}

function streamOnOpen(this: StreamState, fd: number): void {
  fstat(fd, (err, stats) => {
    this.resolveMtime(err ? 0 : stats.mtimeMs)
  })
}

function truncateSelection(state: StreamState, line: string, maxBytes: number): void {
  if (state.keepFirstLinePrefix && state.selectedLines.length === 0) {
    state.selectedLines.push(utf8Prefix(line, maxBytes))
    state.truncatedFirstLine = true
  }
  state.truncatedByBytes = true
  state.endLine = state.currentLineIndex
}

function streamOnData(this: StreamState, bytes: Buffer): void {
  this.totalBytesRead += bytes.length
  if (!this.encoding) {
    if (this.prefix) bytes = Buffer.concat([this.prefix, bytes])
    if (bytes.length === 1 && bytes[0] === 0xff) {
      this.prefix = bytes
      return
    }
    this.prefix = undefined
    this.encoding = textFileEncoding(bytes)
    if (this.encoding === 'utf16le') {
      this.decoder = new TextDecoder('utf-16le', { ignoreBOM: true })
      this.validator = undefined
    }
  }
  try {
    this.validator?.decode(bytes, { stream: true })
  } catch {
    this.validator = undefined
  }
  consumeText.call(this, this.decoder.decode(bytes, { stream: true }))
}

function consumeText(this: StreamState, chunk: string): void {
  if (this.isFirstChunk && chunk.length > 0) {
    this.isFirstChunk = false
    if (chunk.charCodeAt(0) === 0xfeff) {
      chunk = chunk.slice(1)
    }
  }

  if (
    !this.truncateOnByteLimit &&
    this.maxBytes !== undefined &&
    this.totalBytesRead > this.maxBytes
  ) {
    this.stream.destroy(
      new FileTooLargeError(this.totalBytesRead, this.maxBytes),
    )
    return
  }

  const data = this.partial.length > 0 ? this.partial + chunk : chunk
  this.partial = ''

  let startPos = 0
  let newlinePos: number
  while ((newlinePos = data.indexOf('\n', startPos)) !== -1) {
    if (
      this.currentLineIndex >= this.offset &&
      this.currentLineIndex < this.endLine
    ) {
      let line = data.slice(startPos, newlinePos)
      if (line.endsWith('\r')) {
        line = line.slice(0, -1)
      }
      if (this.truncateOnByteLimit && this.maxBytes !== undefined) {
        const sep = this.selectedLines.length > 0 ? 1 : 0
        const nextBytes = this.selectedBytes + sep + Buffer.byteLength(line)
        if (nextBytes > this.maxBytes) {
          // Cap hit — collapse the selection range so nothing more is
          // accumulated.  Stream continues (to count totalLines).
          truncateSelection(this, line, this.maxBytes)
        } else {
          this.selectedBytes = nextBytes
          this.selectedLines.push(line)
        }
      } else {
        this.selectedLines.push(line)
      }
    }
    this.currentLineIndex++
    startPos = newlinePos + 1
  }

  // Only keep the trailing fragment when inside the selected range.
  // Outside the range we just count newlines — discarding prevents
  // unbounded memory growth on huge single-line files.
  if (startPos < data.length) {
    if (
      this.currentLineIndex >= this.offset &&
      this.currentLineIndex < this.endLine
    ) {
      const fragment = data.slice(startPos)
      // In truncate mode, `partial` can grow unboundedly if the selected
      // range contains a huge single line (no newline across many chunks).
      // Once the fragment alone would overflow the remaining budget, we know
      // the completed line can never fit — set truncated, collapse the
      // selection range, and discard the fragment to stop accumulation.
      if (this.truncateOnByteLimit && this.maxBytes !== undefined) {
        const sep = this.selectedLines.length > 0 ? 1 : 0
        const fragBytes = this.selectedBytes + sep + Buffer.byteLength(fragment)
        if (fragBytes > this.maxBytes) {
          truncateSelection(this, fragment, this.maxBytes)
          return
        }
      }
      this.partial = fragment
    }
  }
}

function streamOnEnd(this: StreamState): void {
  if (this.prefix) {
    this.validator = undefined
    consumeText.call(this, this.decoder.decode(this.prefix, { stream: true }))
  }
  const oddUtf16 = this.encoding === 'utf16le' && this.totalBytesRead % 2 !== 0
  try {
    this.validator?.decode()
  } catch {
    this.validator = undefined
  }
  const tail = this.decoder.decode()
  consumeText.call(this, oddUtf16 ? tail.replace(/\uFFFD$/, '') : tail)
  let line = this.partial
  if (line.endsWith('\r')) {
    line = line.slice(0, -1)
  }
  if (
    this.currentLineIndex >= this.offset &&
    this.currentLineIndex < this.endLine
  ) {
    if (this.truncateOnByteLimit && this.maxBytes !== undefined) {
      const sep = this.selectedLines.length > 0 ? 1 : 0
      const nextBytes = this.selectedBytes + sep + Buffer.byteLength(line)
      if (nextBytes > this.maxBytes) {
        truncateSelection(this, line, this.maxBytes)
      } else {
        this.selectedLines.push(line)
      }
    } else {
      this.selectedLines.push(line)
    }
  }
  this.currentLineIndex++

  const content = this.selectedLines.join('\n')
  const truncated = this.truncatedByBytes
  this.mtimeReady.then(mtimeMs => {
    this.resolve({
      content,
      ...(oddUtf16 && { encodingIssue: 'oddUtf16' as const }),
      ...(this.encoding !== 'utf16le' && !this.validator && { encodingIssue: 'invalidUtf8' as const }),
      lineCount: this.selectedLines.length,
      totalLines: this.currentLineIndex,
      totalBytes: this.totalBytesRead,
      readBytes: Buffer.byteLength(content, 'utf8'),
      mtimeMs,
      ...(truncated ? { truncatedByBytes: true } : {}),
      ...(this.truncatedFirstLine ? { truncatedFirstLine: true } : {}),
    })
  })
}

// An unconnected FIFO returns zero bytes. Once a writer connects, EAGAIN
// means it has no data yet and a subsequent zero-byte read is a real EOF.
async function* readPipe(path: string, onStat: (mtime: number) => void, signal?: AbortSignal) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const stats = await handle.stat()
    onStat(stats.mtimeMs)
    const deadline = performance.now() + 20_000
    let connected = !stats.isFIFO()
    let waits = 0
    const buffer = Buffer.allocUnsafe(512 * 1024)
    while (true) {
      signal?.throwIfAborted()
      let count: number
      try {
        count = (await handle.read(buffer, 0, buffer.length, null)).bytesRead
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error
        connected = true
        await delay(++waits > 30_000 ? 50 : 1, undefined, { signal })
        continue
      }
      if (!count) {
        if (connected) return
        if (performance.now() >= deadline) {
          throw new Error('Nothing is writing to this pipe. Check that the app serving it is running and unlocked.')
        }
        await delay(1, undefined, { signal })
        continue
      }
      connected = true
      waits = 0
      yield Buffer.from(buffer.subarray(0, count))
    }
  } catch (error) {
    signal?.throwIfAborted()
    throw error
  } finally {
    await handle.close()
  }
}

// An exception in an event listener escapes the read promise. Destroying
// the stream also routes decoder and join failures to its error listener.
function guardReadHandler<Args extends unknown[]>(
  handler: (this: StreamState, ...args: Args) => void,
) {
  return function (this: StreamState, ...args: Args): void {
    try {
      handler.apply(this, args)
    } catch (error) {
      this.stream.destroy(toError(error))
    }
  }
}

const guardedData = guardReadHandler(streamOnData)
const guardedEnd = guardReadHandler(streamOnEnd)

function readFileInRangeStreaming(
  filePath: string,
  offset: number,
  maxLines: number | undefined,
  maxBytes: number | undefined,
  truncateOnByteLimit: boolean,
  keepFirstLinePrefix: boolean,
  signal?: AbortSignal,
  pipe = false,
): Promise<ReadFileRangeResult> {
  return new Promise((resolve, reject) => {
    const state: StreamState = {
      stream: pipe ? Readable.from(readPipe(filePath, ms => state.resolveMtime(ms), signal), {
        objectMode: false,
      }) : createReadStream(filePath, {
        highWaterMark: 512 * 1024,
        ...(signal ? { signal } : undefined),
      }),
      offset,
      endLine: maxLines !== undefined ? offset + maxLines : Infinity,
      maxBytes,
      truncateOnByteLimit,
      keepFirstLinePrefix,
      truncatedFirstLine: false,
      resolve,
      totalBytesRead: 0,
      selectedBytes: 0,
      truncatedByBytes: false,
      currentLineIndex: 0,
      selectedLines: [],
      partial: '',
      decoder: new TextDecoder('utf-8', { ignoreBOM: true }),
      validator: new TextDecoder('utf-8', { fatal: true }),
      isFirstChunk: true,
      resolveMtime: () => {},
      mtimeReady: null as unknown as Promise<number>,
    }
    state.mtimeReady = new Promise<number>(r => {
      state.resolveMtime = r
    })

    state.stream.once('open', streamOnOpen.bind(state))
    state.stream.on('data', guardedData.bind(state))
    state.stream.once('end', guardedEnd.bind(state))
    state.stream.once('error', reject)
  })
}
