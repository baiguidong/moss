import { expect, test } from 'bun:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

test.skipIf(process.platform !== 'win32')('search reports a timeout without waiting for an unresponsive process', async () => {
  // Isolate the configured search executable and the simulated failed kill.
  const probe = `
    import { ChildProcess } from 'node:child_process'
    import { ripGrep } from './src/utils/ripgrep.ts'
    process.env.MOSS_RIPGREP_PATH = process.execPath
    process.env.USE_BUILTIN_RIPGREP = '1'
    process.env.CLAUDE_CODE_GLOB_TIMEOUT_SECONDS = '1'
    const kill = ChildProcess.prototype.kill
    let attempts = 0
    ChildProcess.prototype.kill = function (...args) {
      if (this.spawnargs?.includes('late-search')) {
        attempts++
        return false
      }
      return kill.apply(this, args)
    }
    const script = "console.log('complete'); process.stdout.write('partial'); setTimeout(() => process.exit(1), 4500)"
    const start = performance.now()
    const result = await ripGrep(['-e', script], 'late-search', new AbortController().signal)
      .then(() => ({ code: 'success' }), e => ({ code: e.code, rows: e.partialResults }))
    console.log(JSON.stringify({ ...result, attempts, elapsed: performance.now() - start }))
  `
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', probe], {
    timeout: 20000, windowsHide: true,
  })
  const result = JSON.parse(stdout.trim())
  expect(result.attempts).toBe(1)
  expect(result.code).toBe('ETIMEDOUT')
  expect(result.rows).toEqual(['complete'])
  expect(result.elapsed).toBeLessThan(3500)
}, 25000)
