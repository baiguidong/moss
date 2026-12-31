import { expect, spyOn, test } from 'bun:test'
import * as childProcess from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { ripGrep, RipgrepSearchError, RipgrepTimeoutError, searchForTool } from './ripgrep.js'

// Control process termination without creating a huge output file or waiting
// for the production timeout. Successful/no-match paths use real rg elsewhere.
async function withProcessResult(error: Partial<childProcess.ExecFileException>, stdout: string, run: () => Promise<void>, stderr = '') {
  const executionError = Object.assign(new Error('controlled process termination'), error)
  if (process.platform === 'win32') {
    const spawn = childProcess.spawn
    const spy = spyOn(childProcess, 'spawn').mockImplementation(((file: string, args: string[], options: childProcess.SpawnOptions) => {
      if (args?.at(-1) !== '/test') return spawn(file, args, options)
      const child = Object.assign(new EventEmitter(), {
        stdout: new PassThrough(),
        stderr: new PassThrough(),
      })
      queueMicrotask(() => {
        child.stdout.write(stdout)
        child.stderr.write(stderr)
        if (typeof error.code === 'string') child.emit('error', executionError)
        else child.emit('close', error.code ?? null, error.signal ?? null)
      })
      return child as unknown as childProcess.ChildProcess
    }) as typeof childProcess.spawn)
    try { await run() } finally { spy.mockRestore() }
    return
  }
  const spy = spyOn(childProcess, 'execFile').mockImplementation(((...args: any[]) => {
    const callback = args.at(-1)
    queueMicrotask(() => {
      if (typeof callback === 'function') {
        if (args[1]?.includes('--version')) callback(null, 'ripgrep 1\n', '')
        else callback(executionError, stdout, stderr)
      }
    })
    return new childProcess.ChildProcess()
  }) as typeof childProcess.execFile)
  try { await run() } finally { spy.mockRestore() }
}

test('tool searches distinguish spawn resource failures from empty results', async () => {
  for (const [code, reason] of [
    ['ENOMEM', 'not enough memory'], ['EAGAIN', 'processes or threads'],
    ['EMFILE', 'restart Moss'], ['ENFILE', 'system has too many files open'],
  ] as const) {
    await withProcessResult({ code, syscall: 'spawn rg' }, '', async () => {
      for (const args of [['pattern'], ['--files']]) {
        await expect(searchForTool(args, '/test', new AbortController().signal)).rejects.toMatchObject({
          code, partialResults: [], message: expect.stringContaining(reason),
        })
      }
    })
  }
})

test('other system errors and partial results do not claim the search never started', async () => {
  for (const [syscall, stdout] of [['read', ''], ['spawn rg', 'match\n']] as const) {
    await withProcessResult({ code: 'ENOMEM', syscall }, stdout, async () => {
      await expect(searchForTool(['pattern'], '/test', new AbortController().signal))
        .rejects.toThrow('did not complete')
    })
  }
})

test('an unreadable search root distinguishes permission failures from retryable errors', async () => {
  const denied = process.platform === 'win32' ? 5 : 13
  for (const [code, expected] of [[denied, 'Tell the user that the path could not be read'], [23, 'Run the search once more']] as const) {
    await withProcessResult({ code: 2 }, '', async () => {
      await expect(ripGrep(['x'], '/test', new AbortController().signal)).rejects.toThrow(expected)
    }, `rg: /test: error (os error ${code})\r\n`)
  }
})

test('other diagnostics do not imply an unreadable search root', async () => {
  for (const [stdout, diagnostic] of [
    ['', 'rg: /test: missing (os error 2)'],
    ['', 'rg: /test/child: error (os error 13)'],
    ['', 'rg: /test: error (os error 13)\nsecond warning'],
    ['match\n', 'rg: /test: error (os error 13)'],
  ] as const) {
    await withProcessResult({ code: 2 }, stdout, async () => {
      await expect(ripGrep(['x'], '/test', new AbortController().signal)).rejects.toThrow('did not complete')
    }, diagnostic)
  }
})

test('unexpected exit with no results requests a retry without quoting process diagnostics', async () => {
  await withProcessResult({ code: 37 }, '', async () => {
    await expect(ripGrep(['x'], '/test', new AbortController().signal)).rejects.toMatchObject({
      code: 37, partialResults: [],
      message: expect.stringMatching(/no results were read\. Run the search once more/),
    })
  }, 'unrelated diagnostic')
})

test('an unexpected exit after output does not claim no results were read', async () => {
  await withProcessResult({ code: 37 }, 'complete\n', async () => {
    await expect(ripGrep(['x'], '/test', new AbortController().signal)).rejects.toMatchObject({
      code: 37, partialResults: ['complete'],
      message: expect.stringContaining('did not complete'),
    })
  })
})

test('timeout with partial stdout is still an error, and preserves only complete lines', async () => {
  await withProcessResult({ signal: 'SIGKILL' }, 'complete\ntorn', async () => {
    try {
      await ripGrep(['pattern'], '/test', new AbortController().signal)
      throw new Error('should reject')
    } catch (error) {
      expect(error).toBeInstanceOf(RipgrepTimeoutError)
      expect((error as RipgrepTimeoutError).partialResults).toEqual(['complete'])
    }
  })
})

test('tool searches preserve only complete records and distinguish cancellation', async () => {
  const controller = new AbortController()
  await withProcessResult({ signal: 'SIGKILL' }, 'a\npartial', async () => {
    expect(await searchForTool(['x'], '/test', controller.signal)).toEqual({
      results: ['a'], countIsComplete: false,
    })
    controller.abort(new Error('cancelled'))
    await expect(searchForTool(['x'], '/test', controller.signal)).rejects.toThrow('cancelled')
  })
})

test('timeout without a complete line fails and partial count records use the normal parser', async () => {
  const signal = new AbortController().signal
  await withProcessResult({ signal: 'SIGKILL' }, 'partial', async () => {
    await expect(searchForTool(['x'], '/test', signal)).rejects.toBeInstanceOf(RipgrepTimeoutError)
  })
  await withProcessResult({ signal: 'SIGKILL' }, 'a\0' + '2\nb\0', async () => {
    expect(await searchForTool(['x'], '/test', signal, undefined, raw => [raw.replace('\0', ':').trim()]))
      .toEqual({ results: ['a:2'], countIsComplete: false })
  })
})

test('a buffer overflow with a kill signal does not turn into usable timeout results', async () => {
  await withProcessResult({ code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', signal: 'SIGKILL' }, 'first\n', async () => {
    await expect(searchForTool(['x'], '/test', new AbortController().signal)).rejects.toThrow('output limit')
  })
})

test('buffer exhaustion preserves a newline-terminated last row but never returns success', async () => {
  await withProcessResult({ code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }, 'first\nsecond\n', async () => {
    try {
      await ripGrep(['pattern'], '/test', new AbortController().signal)
      throw new Error('should reject')
    } catch (error) {
      expect(error).toBeInstanceOf(RipgrepSearchError)
      expect((error as RipgrepSearchError).partialResults).toEqual(['first', 'second'])
      expect((error as Error).message).toContain('output limit')
    }
  })
})
