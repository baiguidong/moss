import { sleep, withTimeout } from './sleep.js'

// A stream-json host can close its socket without sending EOF. Let the
// normal end-of-input path parse the last line and drain pending replies.
export async function* readStreamJsonStdin(input: AsyncIterable<string>) {
  try {
    yield* input
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code
    if (code !== 'ECONNRESET' && code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error
  }
}

function handleEPIPE(
  stream: NodeJS.WriteStream,
): (err: NodeJS.ErrnoException) => void {
  return (err: NodeJS.ErrnoException) => {
    if (err.code === 'EPIPE') {
      stream.destroy()
    }
  }
}

// Prevents memory leak when pipe is broken (e.g., `claude -p | head -1`)
export function registerProcessOutputErrorHandlers(localPrint = true): void {
  process.stdout.on('error', handleEPIPE(process.stdout))
  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (localPrint && (error.code === 'ENOSPC' || error.code === 'EDQUOT')) {
      stdoutDiskError ??= error.code
    }
    stdoutErrored = true
    checkFlushed?.()
  })
  process.stderr.on('error', handleEPIPE(process.stderr))
}

function writeOut(stream: NodeJS.WriteStream, data: string, callback?: () => void): boolean {
  if (stream.destroyed || stream.writableEnded) {
    return false
  }

  stream.write(data, callback)
  return true
}

const MIN_DRAIN_BYTES_PER_SECOND = 256 * 1024
const MAX_DRAIN_MS = 30_000
let stdoutErrored = false
let stdoutDiskError: 'ENOSPC' | 'EDQUOT' | undefined

export function hasStdoutDiskError(): boolean {
  return stdoutDiskError !== undefined
}

// Check after draining so an error from the final write is included.
export function reportStdoutDiskError(exitCode: number): number {
  if (!stdoutDiskError || exitCode > 1) return exitCode
  const cause = stdoutDiskError === 'EDQUOT'
    ? 'your disk quota is used up (EDQUOT). Free up space or request a larger quota'
    : 'the disk is full (ENOSPC). Free up space on that disk'
  try {
    writeToStderr(`Error: Moss could not save all of the output sent to a file because ${cause} before the next run.\n`)
  } catch {
    // A closed diagnostic stream must not hide the output failure.
  }
  return 1
}

let exitWasSignalled = false
let notifyExitSignal: () => void
const exitSignal = new Promise<void>(resolve => {
  notifyExitSignal = resolve
})
let stdoutUsed = false
let stdoutEnd: Promise<void> | undefined
let pendingStdoutBytes = 0
let checkFlushed: (() => void) | undefined

export function writeToStdout(data: string): void {
  stdoutUsed = true
  const bytes = Buffer.byteLength(data)
  const accepted = writeOut(process.stdout, data, () => {
    pendingStdoutBytes -= bytes
    checkFlushed?.()
  })
  if (accepted) pendingStdoutBytes += bytes
}

function outstandingStdoutBytes(): number {
  return process.stdout.destroyed || stdoutErrored ? 0 : pendingStdoutBytes
}

export function getStdoutDrainBudgetMs(minimumMs = 2000, isCleanExit = false): number {
  const bytes = outstandingStdoutBytes()
  if (isCleanExit && process.platform !== 'win32' && bytes > 0) return MAX_DRAIN_MS
  const transferMs = Math.ceil(bytes * 1000 / MIN_DRAIN_BYTES_PER_SECOND)
  return Math.min(MAX_DRAIN_MS, Math.max(minimumMs, transferMs))
}

export function markStdoutExitSignal(): void {
  exitWasSignalled = true
  notifyExitSignal()
}

export async function drainStdoutBeforeExit(
  timeoutMs = 2000,
  { scaleBudgetToQueue = true, isCleanExit = false } = {},
): Promise<void> {
  if (!stdoutEnd) {
    const out = process.stdout
    if (!stdoutUsed || out.isTTY || out.destroyed || out.writableEnded) return
    // Some runtimes finish end() before the last pipe write's callback.
    const flushed = new Promise<void>(resolve => {
      const check = () => {
        if (outstandingStdoutBytes() > 0) return
        checkFlushed = undefined
        out.off('close', check)
        resolve()
      }
      checkFlushed = check
      out.once('close', check)
      check()
    })
    const ended = new Promise<void>(resolve => out.end(resolve))
    stdoutEnd = Promise.all([ended, flushed]).then(() => {})
  }
  let completion = stdoutEnd
  if (scaleBudgetToQueue) {
    // An external signal keeps the original short exit window, even mid-drain.
    completion = Promise.race([stdoutEnd, exitSignal.then(() => sleep(timeoutMs))])
  }
  const budget = scaleBudgetToQueue ? getStdoutDrainBudgetMs(timeoutMs, isCleanExit) : timeoutMs
  try {
    await withTimeout(completion, budget, 'stdout drain timeout (exit)')
  } catch {
    if (isCleanExit && !exitWasSignalled && outstandingStdoutBytes() > 0) {
      try {
        writeToStderr(`Warning: the end of the output was dropped, because the program reading it had not caught up after ${Math.round(budget / 1000)} seconds.\n`)
      } catch {
        // The diagnostic stream may also have closed during shutdown.
      }
    }
  }
}

export function writeToStderr(data: string): void {
  writeOut(process.stderr, data)
}

// Write error to stderr and exit with code 1. Consolidates the
// console.error + process.exit(1) pattern used in entrypoint fast-paths.
export function exitWithError(message: string): never {
  // biome-ignore lint/suspicious/noConsole:: intentional console output
  console.error(message)
  // eslint-disable-next-line custom-rules/no-process-exit
  process.exit(1)
}

export async function readPipedPrompt(stream: NodeJS.ReadableStream, ms: number) {
  const limit = 10 * 1024 * 1024
  let data = ''
  const onData = (chunk: string) => {
    if (data.length + chunk.length > limit) {
      stream.off('data', onData)
      exitWithError('Error: piped stdin input exceeds 10MB. Pass large content as a file path in your prompt instead.')
    }
    data += chunk
  }
  stream.setEncoding('utf8')
  try {
    const pending = peekForStdinData(stream, ms)
    stream.on('data', onData)
    const timedOut = await pending
    return { data, timedOut, errorCode: undefined }
  } catch (error) {
    // A partial prompt can change the user's intent.
    const errorCode = (error as NodeJS.ErrnoException)?.code ?? 'UNKNOWN'
    return { data: '', timedOut: false, errorCode }
  } finally {
    stream.off('data', onData)
  }
}

// Wait for a stdin-like stream to close, but give up after ms if no data ever
// arrives. First data chunk cancels the timeout — after that, wait for end
// unconditionally (caller's accumulator needs all chunks, not just the first).
// Returns true on timeout, false on end. Used by -p mode to distinguish a
// real pipe producer from an inherited-but-idle parent stdin.
export function peekForStdinData(
  stream: NodeJS.EventEmitter,
  ms: number,
): Promise<boolean> {
  return new Promise<boolean>((resolve, reject) => {
    const done = (timedOut: boolean, error?: Error) => {
      clearTimeout(peek)
      stream.off('end', onEnd)
      stream.off('data', onFirstData)
      stream.off('error', onError)
      if (error) reject(error)
      else resolve(timedOut)
    }
    const onEnd = () => done(false)
    const onError = (error: Error) => done(false, error)
    const onFirstData = () => clearTimeout(peek)
    // eslint-disable-next-line no-restricted-syntax -- not a sleep: races timeout against stream end/data events
    const peek = setTimeout(done, ms, true)
    stream.once('error', onError)
    stream.once('end', onEnd)
    stream.once('data', onFirstData)
  })
}
