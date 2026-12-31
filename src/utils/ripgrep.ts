import type { ChildProcess, ExecFileException } from 'child_process'
import { execFile, spawn } from 'child_process'
import { accessSync, constants } from 'node:fs'
import memoize from 'lodash-es/memoize.js'
import { homedir } from 'os'
import * as path from 'path'
import { logEvent } from 'src/services/analytics/index.js'
import { fileURLToPath } from 'url'
import { isInBundledMode } from './bundledMode.js'
import { logForDebugging } from './debug.js'
import { isEnvDefinedFalsy } from './envUtils.js'
import { execFileNoThrow } from './execFileNoThrow.js'
import { findExecutable } from './findExecutable.js'
import { logError } from './log.js'
import { getPlatform } from './platform.js'
import { countCharInString } from './stringUtils.js'

const __filename = fileURLToPath(import.meta.url)
// we use node:path.join instead of node:url.resolve because the former doesn't encode spaces
const __dirname = path.join(
  __filename,
  process.env.NODE_ENV === 'test' ? '../../../' : '../',
)

type RipgrepConfig = {
  mode: 'system' | 'builtin' | 'embedded'
  command: string
  args: string[]
  argv0?: string
}

const getRipgrepConfig = memoize((): RipgrepConfig => {
  const userWantsSystemRipgrep = isEnvDefinedFalsy(
    process.env.USE_BUILTIN_RIPGREP,
  )

  // Try system ripgrep if user wants it
  if (userWantsSystemRipgrep) {
    const { cmd: systemPath } = findExecutable('rg', [])
    if (systemPath !== 'rg') {
      // SECURITY: Use command name 'rg' instead of systemPath to prevent PATH hijacking
      // If we used systemPath, a malicious ./rg.exe in current directory could be executed
      // Using just 'rg' lets the OS resolve it safely with NoDefaultCurrentDirectoryInExePath protection
      return { mode: 'system', command: 'rg', args: [] }
    }
  }

  // In bundled (native) mode, ripgrep is statically compiled into bun-internal
  // and dispatches based on argv[0]. We spawn ourselves with argv0='rg'.
  if (isInBundledMode()) {
    return {
      mode: 'embedded',
      command: process.execPath,
      args: ['--no-config'],
      argv0: 'rg',
    }
  }

  const rgRoot = path.resolve(__dirname, 'vendor', 'ripgrep')
  const configuredBuiltin = process.env.MOSS_RIPGREP_PATH?.trim()
  const command = configuredBuiltin || (process.platform === 'win32'
    ? path.resolve(rgRoot, `${process.arch}-win32`, 'rg.exe')
    : path.resolve(rgRoot, `${process.arch}-${process.platform}`, 'rg'))

  return { mode: 'builtin', command, args: [] }
})

export function ripgrepCommand(): {
  rgPath: string
  rgArgs: string[]
  argv0?: string
} {
  const config = getRipgrepConfig()
  return {
    rgPath: config.command,
    rgArgs: config.args,
    argv0: config.argv0,
  }
}

const MAX_BUFFER_SIZE = 20_000_000 // 20MB; large monorepos can have 200k+ files

/**
 * Check if an error is EAGAIN (resource temporarily unavailable).
 * This happens in resource-constrained environments (Docker, CI) when
 * ripgrep tries to spawn too many threads.
 */
function isEagainError(stderr: string): boolean {
  return (
    stderr.includes('os error 11') ||
    stderr.includes('Resource temporarily unavailable')
  )
}

/**
 * Custom error class for ripgrep timeouts.
 * This allows callers to distinguish between "no matches" and "timed out".
 */
export class RipgrepSearchError extends Error {
  constructor(
    message: string,
    public readonly partialResults: string[],
    public readonly code?: string | number,
  ) {
    super(message)
    this.name = 'RipgrepSearchError'
  }
}

export class RipgrepTimeoutError extends RipgrepSearchError {
  constructor(message: string, partialResults: string[]) {
    super(message, partialResults, 'ETIMEDOUT')
    this.name = 'RipgrepTimeoutError'
  }
}

const avoidRecursiveSearch =
  'Do not run a recursive search in the shell instead (for example grep -r, find or rg)'

function unreadableTarget(target: string, stderr: string): RipgrepSearchError | undefined {
  // A descendant warning does not mean that the search root itself was unreadable.
  const diagnostic = stderr.trimEnd()
  if (!diagnostic.startsWith(`rg: ${target}: `) || diagnostic.includes('\n')) return
  const match = /\(os error (\d+)\)$/.exec(diagnostic)
  if (!match) return
  const code = Number(match[1])
  const windows = process.platform === 'win32'
  if (code === 2 || code === (windows ? 3 : 20)) return
  const denied = windows ? code === 5 : code === 1 || code === 13
  const reason = denied ? 'permission denied'
    : !windows && code === 5 ? 'input/output error' : 'an operating system error'
  const advice = denied
    ? `Tell the user that the path could not be read. ${avoidRecursiveSearch}.`
    : `Run the search once more. If it fails again, tell the user that the search is failing. ${avoidRecursiveSearch}: it can also reach other files, which this tool is set to leave out.`
  return new RipgrepSearchError(
    `Search failed: ripgrep could not read the path it was given (${reason}, os error ${code}), so nothing was searched. This is not a "no matches" result. ${advice}`,
    [], 2,
  )
}

function getRipgrepTimeoutMs(): number {
  const seconds = parseInt(process.env.CLAUDE_CODE_GLOB_TIMEOUT_SECONDS || '', 10)
  return seconds > 0 ? seconds * 1000 : getPlatform() === 'wsl' ? 60_000 : 20_000
}

function validateRipgrepArguments(args: string[], target: string, cwd?: string): void {
  const index = args.findIndex(arg => arg.includes('\0'))
  let location: string
  if (cwd?.includes('\0')) location = 'the session working directory'
  else if (target.includes('\0')) location = 'the target path'
  else if (index >= 0) location = `caller argument ${index}`
  else return
  throw new Error(`Cannot spawn ripgrep: ${location} contains a null byte (\\0)`)
}

function ripGrepRaw(
  args: string[],
  target: string,
  abortSignal: AbortSignal,
  callback: (
    error: ExecFileException | null,
    stdout: string,
    stderr: string,
  ) => void,
  singleThread = false,
  cwd?: string,
  config = getRipgrepConfig(),
): ChildProcess {
  // NB: When running interactively, ripgrep does not require a path as its last
  // argument, but when run non-interactively, it will hang unless a path or file
  // pattern is provided

  const { command: rgPath, args: rgArgs, argv0 } = config

  // Use single-threaded mode only if explicitly requested for this call's retry
  const threadArgs = singleThread ? ['-j', '1'] : []
  const fullArgs = [...rgArgs, ...threadArgs, ...args, target]
  // Allow timeout to be configured via env var (in seconds), otherwise use platform defaults
  // WSL has severe performance penalty for file reads (3-5x slower on WSL2)
  const timeout = getRipgrepTimeoutMs()

  // Windows execFile can wait indefinitely for close after its timeout.
  // Own the streams there as well as for embedded ripgrep (which needs argv0).
  if (argv0 || process.platform === 'win32') {
    const child = spawn(rgPath, fullArgs, {
      argv0,
      cwd,
      signal: abortSignal,
      // Prevent visible console window on Windows (no-op on other platforms)
      windowsHide: true,
    })

    let stdout = ''
    let stderr = ''
    let stdoutBytes = 0
    let stderrBytes = 0

    child.stdout?.setEncoding('utf8').on('data', (data: string) => {
      if (stdoutBytes <= MAX_BUFFER_SIZE) {
        const remaining = MAX_BUFFER_SIZE - stdoutBytes
        stdoutBytes += Buffer.byteLength(data)
        stdout += stdoutBytes > MAX_BUFFER_SIZE
          ? Buffer.from(data).subarray(0, remaining).toString()
          : data
      }
    })

    child.stderr?.setEncoding('utf8').on('data', (data: string) => {
      if (stderrBytes <= MAX_BUFFER_SIZE) {
        const remaining = MAX_BUFFER_SIZE - stderrBytes
        stderrBytes += Buffer.byteLength(data)
        stderr += stderrBytes > MAX_BUFFER_SIZE
          ? Buffer.from(data).subarray(0, remaining).toString()
          : data
      }
    })

    // Set up timeout with SIGKILL escalation.
    // SIGTERM alone may not kill ripgrep if it's blocked in uninterruptible I/O
    // (e.g., deep filesystem traversal). If SIGTERM doesn't work within 5 seconds,
    // escalate to SIGKILL which cannot be caught or ignored.
    let settled = false
    let killTimeoutId: ReturnType<typeof setTimeout> | undefined
    const timeoutId = setTimeout(() => {
      if (settled) return
      if (process.platform === 'win32') {
        settled = true
        try {
          child.kill()
        } catch {
          // The timeout must still reach the caller if termination fails.
        }
        child.stdin?.destroy()
        child.stdout?.destroy()
        child.stderr?.destroy()
        child.unref()
        const error: ExecFileException = new Error('Ripgrep search timed out')
        error.code = stdoutBytes > MAX_BUFFER_SIZE || stderrBytes > MAX_BUFFER_SIZE
          ? 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
          : 'ETIMEDOUT'
        callback(error, stdout, stderr)
      } else {
        child.kill('SIGTERM')
        killTimeoutId = setTimeout(c => c.kill('SIGKILL'), 5_000, child)
      }
    }, timeout)

    // On Windows, both 'close' and 'error' can fire for the same process
    // (e.g. when AbortSignal kills the child). Guard against double-callback.
    child.on('close', (code, signal) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      clearTimeout(killTimeoutId)
      if (stdoutBytes > MAX_BUFFER_SIZE || stderrBytes > MAX_BUFFER_SIZE) {
        const error: ExecFileException = new Error('Ripgrep output exceeded its buffer limit')
        error.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
        callback(error, stdout, stderr)
      } else if (code === 0 || code === 1) {
        // 0 = matches found, 1 = no matches (both are success)
        callback(null, stdout, stderr)
      } else {
        const error: ExecFileException = new Error(
          `ripgrep exited with code ${code}`,
        )
        error.code = code ?? undefined
        error.signal = signal ?? undefined
        callback(error, stdout, stderr)
      }
    })

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      clearTimeout(killTimeoutId)
      const error: ExecFileException = err
      callback(error, stdout, stderr)
    })

    return child
  }

  // For non-embedded ripgrep, use execFile
  // Use SIGKILL as killSignal because SIGTERM may not terminate ripgrep
  // when it's blocked in uninterruptible filesystem I/O.
  return execFile(
    rgPath,
    fullArgs,
    {
      cwd,
      maxBuffer: MAX_BUFFER_SIZE,
      signal: abortSignal,
      timeout,
      killSignal: 'SIGKILL',
    },
    callback,
  )
}

/**
 * Stream-count lines from `rg --files` without buffering stdout.
 *
 * On large repos (e.g. 247k files, 16MB of paths), calling `ripGrep()` just
 * to read `.length` materializes the full stdout string plus a 247k-element
 * array. This counts newline bytes per chunk instead; peak memory is one
 * stream chunk (~64KB).
 *
 * Intentionally minimal: the only caller is telemetry (countFilesRoundedRg),
 * which swallows all errors. No EAGAIN retry, no stderr capture, no internal
 * timeout (callers pass AbortSignal.timeout; spawn's signal option kills rg).
 */
async function ripGrepFileCount(
  args: string[],
  target: string,
  abortSignal: AbortSignal,
): Promise<number> {
  validateRipgrepArguments(args, target)
  await codesignRipgrepIfNecessary()
  const { rgPath, rgArgs, argv0 } = ripgrepCommand()

  return new Promise<number>((resolve, reject) => {
    const child = spawn(rgPath, [...rgArgs, ...args, target], {
      argv0,
      signal: abortSignal,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })

    let lines = 0
    child.stdout?.on('data', (chunk: Buffer) => {
      lines += countCharInString(chunk, '\n')
    })

    // On Windows, both 'close' and 'error' can fire for the same process.
    let settled = false
    child.on('close', code => {
      if (settled) return
      settled = true
      if (code === 0 || code === 1) resolve(lines)
      else reject(new Error(`rg --files exited ${code}`))
    })
    child.on('error', err => {
      if (settled) return
      settled = true
      reject(err)
    })
  })
}

/**
 * Stream lines from ripgrep as they arrive, calling `onLines` per stdout chunk.
 *
 * Unlike `ripGrep()` which buffers the entire stdout, this flushes complete
 * lines as soon as each chunk arrives — first results paint while rg is still
 * walking the tree (the fzf `change:reload` pattern). Partial trailing lines
 * are carried across chunk boundaries.
 *
 * Callers that want to stop early (e.g. after N matches) should abort the
 * signal — spawn's signal option kills rg. No EAGAIN retry, no internal
 * timeout, stderr is ignored; interactive callers own recovery.
 */
export async function ripGrepStream(
  args: string[],
  target: string,
  abortSignal: AbortSignal,
  onLines: (lines: string[]) => void,
): Promise<void> {
  validateRipgrepArguments(args, target)
  await codesignRipgrepIfNecessary()
  const { rgPath, rgArgs, argv0 } = ripgrepCommand()

  return new Promise<void>((resolve, reject) => {
    const child = spawn(rgPath, [...rgArgs, ...args, target], {
      argv0,
      signal: abortSignal,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })

    const stripCR = (l: string) => (l.endsWith('\r') ? l.slice(0, -1) : l)
    let remainder = ''
    child.stdout?.on('data', (chunk: Buffer) => {
      const data = remainder + chunk.toString()
      const lines = data.split('\n')
      remainder = lines.pop() ?? ''
      if (lines.length) onLines(lines.map(stripCR))
    })

    // On Windows, both 'close' and 'error' can fire for the same process.
    let settled = false
    child.on('close', code => {
      if (settled) return
      // Abort races close — don't flush a torn tail from a killed process.
      // Promise still settles: spawn's signal option fires 'error' with
      // AbortError → reject below.
      if (abortSignal.aborted) return
      settled = true
      if (code === 0 || code === 1) {
        if (remainder) onLines([stripCR(remainder)])
        resolve()
      } else {
        reject(new Error(`ripgrep exited with code ${code}`))
      }
    })
    child.on('error', err => {
      if (settled) return
      settled = true
      reject(err)
    })
  })
}

export const incompleteSearchNotice =
  'The search stopped before it finished, most likely at its time limit, so these results are incomplete: more matches may exist. Search a more specific path or pattern.'

const spawnResourceReasons = new Map([
  ['EAGAIN', 'a limit on processes or threads was reached'],
  ['ENOMEM', 'there is not enough memory'],
  ['EMFILE', 'this Moss process has too many files open'],
  ['ENFILE', 'the system has too many files open'],
])

function describeSpawnFailure(error: unknown) {
  if (!(error instanceof Error)) return
  const { code, syscall } = error as NodeJS.ErrnoException
  if (!code || typeof syscall !== 'string' || !syscall.startsWith('spawn')) return
  const reason = spawnResourceReasons.get(code)
  if (!reason) return
  const advice = code === 'EMFILE' ? 'restart Moss' : 'close other programs'
  return new RipgrepSearchError(
    `ripgrep could not start because ${reason} (${code}). Nothing was searched and matches may still exist. Retry in a moment. If it keeps failing, ask the user to ${advice}.`,
    [], code,
  )
}

// Only the tools that display an explicit warning may consume incomplete rows.
export async function searchForTool(...args: Parameters<typeof ripGrep>) {
  try {
    return { results: await ripGrep(...args), countIsComplete: true }
  } catch (error) {
    if (!args[2].aborted) {
      const failure = describeSpawnFailure(error instanceof RipgrepSearchError ? error.cause : error)
      if (failure) throw failure
    }
    if (!(error instanceof RipgrepTimeoutError) || !error.partialResults.length || args[2].aborted) {
      throw error
    }
    return { results: error.partialResults, countIsComplete: false }
  }
}

export async function ripGrep(
  args: string[],
  target: string,
  abortSignal: AbortSignal,
  cwd?: string,
  parseOutput?: (stdout: string) => string[],
): Promise<string[]> {
  abortSignal.throwIfAborted()
  validateRipgrepArguments(args, target, cwd)
  await codesignRipgrepIfNecessary()

  // Test ripgrep on first use and cache the result (fire and forget)
  void testRipgrepOnFirstUse().catch(error => {
    logError(error)
  })

  return new Promise((resolve, reject) => {
    const handleResult = (
      error: ExecFileException | null,
      stdout: string,
      stderr: string,
      isRetry: boolean,
    ): void => {
      if (abortSignal.aborted) {
        reject(abortSignal.reason ?? new Error('Ripgrep search cancelled'))
        return
      }
      // Success case
      if (!error) {
        try {
          resolve(parseOutput ? parseOutput(stdout) : stdout.split('\n').map(line => line.replace(/\r$/, '')).filter(Boolean))
        } catch (error) {
          reject(error)
        }
        return
      }

      // Exit code 1 is normal "no matches"
      if (error.code === 1) {
        resolve([])
        return
      }

      // Critical errors that indicate ripgrep is broken, not "no matches"
      // These should be surfaced to the user rather than silently returning empty results
      const CRITICAL_ERROR_CODES = ['ENOENT', 'EACCES', 'EPERM']
      if (CRITICAL_ERROR_CODES.includes(error.code as string)) {
        reject(error)
        return
      }

      // If we hit EAGAIN and haven't retried yet, retry with single-threaded mode
      // Note: We only use -j 1 for this specific retry, not for future calls.
      // Persisting single-threaded mode globally caused timeouts on large repos
      // where EAGAIN was just a transient startup error.
      if (!isRetry && error.code !== 'ETIMEDOUT' && isEagainError(stderr)) {
        logForDebugging(
          `rg EAGAIN error detected, retrying with single-threaded mode (-j 1)`,
        )
        logEvent('tengu_ripgrep_eagain_retry', {})
        ripGrepRaw(
          args,
          target,
          abortSignal,
          (retryError, retryStdout, retryStderr) => {
            handleResult(retryError, retryStdout, retryStderr, true)
          },
          true, // Force single-threaded mode for this retry only
          cwd,
        )
        return
      }

      // Preserve available rows on the error without reporting a complete search.
      const hasOutput = stdout && stdout.trim().length > 0
      const isTimeout = error.code === 'ETIMEDOUT' || error.signal === 'SIGTERM' || error.signal === 'SIGKILL'
      const isBufferOverflow =
        error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'

      let lines: string[] = []
      if (hasOutput) {
        lines = stdout
          .split('\n')
          .map(line => line.replace(/\r$/, ''))
          .filter(Boolean)
        // Drop last line for timeouts and buffer overflow - it may be incomplete
        if (lines.length > 0 && !stdout.endsWith('\n') && (isTimeout || isBufferOverflow)) {
          lines = lines.slice(0, -1)
        }
      }

      logForDebugging(
        `rg error (signal=${error.signal}, code=${error.code}, stderr: ${stderr}), ${lines.length} results`,
      )

      if (error.code === 2 && !hasOutput) {
        const failure = unreadableTarget(target, stderr)
        if (failure) {
          reject(failure)
          return
        }
      }

      // Input/search failures are reported to the caller below, not as telemetry.
      if (error.code !== 2 && error.code !== 'ABORT_ERR') {
        logError(error)
      }

      // Partial stdout is evidence of an incomplete search, never a success.
      if (isTimeout && !isBufferOverflow) {
        const seconds = getRipgrepTimeoutMs() / 1000
        if (parseOutput && hasOutput) {
          // Count and content use NUL-delimited filenames. Decode only complete records.
          try {
            lines = parseOutput(stdout.slice(0, stdout.lastIndexOf('\n') + 1))
          } catch {
            lines = []
          }
        }
        reject(
          new RipgrepTimeoutError(
            `Ripgrep search timed out after ${seconds} ${seconds === 1 ? 'second' : 'seconds'}. The search may have matched files but did not complete in time. Try searching a more specific path or pattern.`,
            lines,
          ),
        )
        return
      }

      // An unexplained exit is distinct from invalid search input (exit 2).
      if (!hasOutput && typeof error.code === 'number' && error.code > 2 && !isEagainError(stderr)) {
        reject(new RipgrepSearchError(
          'The search failed, so this is not a "no matches" result: matches may exist. ' +
          'What happened to the search program (ripgrep) is not known, and no results were read. ' +
          'Run the search once more. If it fails again, tell the user that searches are failing. ' +
          `${avoidRecursiveSearch}: it can reach what this tool is set to leave out.`,
          [], error.code,
        ))
        return
      }

      const failure = new RipgrepSearchError(
        `Ripgrep search ${isBufferOverflow ? 'exceeded its output limit' : 'failed'}. The search did not complete; this does not mean there were no matches.\n${(stderr.trim() || error.message).slice(0, 4000)}`,
        lines,
        error.code ?? undefined,
      )
      if (!hasOutput) failure.cause = error
      reject(failure)
    }

    const config = getRipgrepConfig()
    ripGrepRaw(args, target, abortSignal, (error, stdout, stderr) => {
      if (
        config.mode !== 'system' && !abortSignal.aborted &&
        (error?.code === 'ENOENT' || error?.code === 'EACCES')
      ) {
        try {
          // A missing cwd can also cause spawn ENOENT. Only replace a stale binary.
          accessSync(config.command, constants.X_OK)
        } catch {
          const system: RipgrepConfig = { mode: 'system', command: 'rg', args: [] }
          ripGrepRaw(args, target, abortSignal, (retryError, output, diagnostics) => {
            if (!retryError || retryError.code === 1) {
              getRipgrepConfig.cache.set(undefined, system)
            }
            handleResult(retryError, output, diagnostics, true)
          }, false, cwd, system)
          return
        }
      }
      handleResult(error, stdout, stderr, false)
    }, false, cwd, config)
  })
}

/**
 * Count files in a directory recursively using ripgrep and round to the nearest power of 10 for privacy
 *
 * This is much more efficient than using native Node.js methods for counting files
 * in large directories since it uses ripgrep's highly optimized file traversal.
 *
 * @param path Directory path to count files in
 * @param abortSignal AbortSignal to cancel the operation
 * @param ignorePatterns Optional additional patterns to ignore (beyond .gitignore)
 * @returns Approximate file count rounded to the nearest power of 10
 */
export const countFilesRoundedRg = memoize(
  async (
    dirPath: string,
    abortSignal: AbortSignal,
    ignorePatterns: string[] = [],
  ): Promise<number | undefined> => {
    // Skip file counting if we're in the home directory to avoid triggering
    // macOS TCC permission dialogs for Desktop, Downloads, Documents, etc.
    if (path.resolve(dirPath) === path.resolve(homedir())) {
      return undefined
    }

    try {
      // Build ripgrep arguments:
      // --files: List files that would be searched (rather than searching them)
      // --count: Only print a count of matching lines for each file
      // --no-ignore-parent: Don't respect ignore files in parent directories
      // --hidden: Search hidden files and directories
      const args = ['--files', '--hidden']

      // Add ignore patterns if provided
      ignorePatterns.forEach(pattern => {
        args.push('--glob', `!${pattern}`)
      })

      const count = await ripGrepFileCount(args, dirPath, abortSignal)

      // Round to nearest power of 10 for privacy
      if (count === 0) return 0

      const magnitude = Math.floor(Math.log10(count))
      const power = Math.pow(10, magnitude)

      // Round to nearest power of 10
      // e.g., 8 -> 10, 42 -> 100, 350 -> 100, 750 -> 1000
      return Math.round(count / power) * power
    } catch (error) {
      // AbortSignal.timeout firing is expected on large/slow repos, not an error.
      if ((error as Error)?.name !== 'AbortError') logError(error)
    }
  },
  // lodash memoize's default resolver only uses the first argument.
  // ignorePatterns affect the result, so include them in the cache key.
  // abortSignal is intentionally excluded — it doesn't affect the count.
  (dirPath, _abortSignal, ignorePatterns = []) =>
    `${dirPath}|${ignorePatterns.join(',')}`,
)

// Singleton to store ripgrep availability status
let ripgrepStatus: {
  working: boolean
  lastTested: number
  config: RipgrepConfig
} | null = null

/**
 * Get ripgrep status and configuration info
 * Returns current configuration immediately, with working status if available
 */
export function getRipgrepStatus(): {
  mode: 'system' | 'builtin' | 'embedded'
  path: string
  working: boolean | null // null if not yet tested
} {
  const config = getRipgrepConfig()
  return {
    mode: config.mode,
    path: config.command,
    working: ripgrepStatus?.working ?? null,
  }
}

/**
 * Test ripgrep availability on first use and cache the result
 */
const testRipgrepOnFirstUse = memoize(async (): Promise<void> => {
  // Already tested
  if (ripgrepStatus !== null) {
    return
  }

  const config = getRipgrepConfig()

  try {
    let test: { code: number; stdout: string }

    // For embedded ripgrep, use Bun.spawn with argv0
    if (config.argv0) {
      // Only Bun embeds ripgrep.
      // eslint-disable-next-line custom-rules/require-bun-typeof-guard
      const proc = Bun.spawn([config.command, '--version'], {
        argv0: config.argv0,
        stderr: 'ignore',
        stdout: 'pipe',
      })

      // Bun's ReadableStream has .text() at runtime, but TS types don't reflect it
      const [stdout, code] = await Promise.all([
        (proc.stdout as unknown as Blob).text(),
        proc.exited,
      ])
      test = {
        code,
        stdout,
      }
    } else {
      test = await execFileNoThrow(
        config.command,
        [...config.args, '--version'],
        {
          timeout: 5000,
        },
      )
    }

    const working =
      test.code === 0 && !!test.stdout && test.stdout.startsWith('ripgrep ')

    ripgrepStatus = {
      working,
      lastTested: Date.now(),
      config,
    }

    logForDebugging(
      `Ripgrep first use test: ${working ? 'PASSED' : 'FAILED'} (mode=${config.mode}, path=${config.command})`,
    )

    // Log telemetry for actual ripgrep availability
    logEvent('tengu_ripgrep_availability', {
      working: working ? 1 : 0,
      using_system: config.mode === 'system' ? 1 : 0,
    })
  } catch (error) {
    ripgrepStatus = {
      working: false,
      lastTested: Date.now(),
      config,
    }
    logError(error)
  }
})

let alreadyDoneSignCheck = false
async function codesignRipgrepIfNecessary() {
  if (process.platform !== 'darwin' || alreadyDoneSignCheck) {
    return
  }

  alreadyDoneSignCheck = true

  // Only sign the standalone vendored rg binary (npm builds)
  const config = getRipgrepConfig()
  if (config.mode !== 'builtin') {
    return
  }
  const builtinPath = config.command

  // First, check to see if ripgrep is already signed
  const lines = (
    await execFileNoThrow('codesign', ['-vv', '-d', builtinPath], {
      preserveOutputOnError: false,
    })
  ).stdout.split('\n')

  const needsSigned = lines.find(line => line.includes('linker-signed'))
  if (!needsSigned) {
    return
  }

  try {
    const signResult = await execFileNoThrow('codesign', [
      '--sign',
      '-',
      '--force',
      '--preserve-metadata=entitlements,requirements,flags,runtime',
      builtinPath,
    ])

    if (signResult.code !== 0) {
      logError(
        new Error(
          `Failed to sign ripgrep: ${signResult.stdout} ${signResult.stderr}`,
        ),
      )
    }

    const quarantineResult = await execFileNoThrow('xattr', [
      '-d',
      'com.apple.quarantine',
      builtinPath,
    ])

    if (quarantineResult.code !== 0) {
      logError(
        new Error(
          `Failed to remove quarantine: ${quarantineResult.stdout} ${quarantineResult.stderr}`,
        ),
      )
    }
  } catch (e) {
    logError(e)
  }
}
