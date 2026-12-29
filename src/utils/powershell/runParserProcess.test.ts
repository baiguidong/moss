import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { runParserProcess } from './runParserProcess.js'

test.skipIf(process.platform !== 'win32')('a parser timeout does not wait for an inherited output pipe', async () => {
  const script = `
    const child = require('node:child_process').spawn(process.execPath,
      ['-e', 'setTimeout(() => {}, 4500)'],
      { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, detached: true })
    child.on('spawn', () => console.log('inherited'))
    setTimeout(() => {}, 7000)
  `
  // Bun closes inherited pipes on exit. Reproduce the CLI's Node behavior.
  const moduleUrl = new URL('./runParserProcess.ts', import.meta.url).href
  const probe = `
    import { runParserProcess } from ${JSON.stringify(moduleUrl)}
    const start = performance.now()
    const { timedOut, stdout } = await runParserProcess(process.execPath, ['-e', ${JSON.stringify(script)}], undefined, 1000)
    console.log(JSON.stringify({ timedOut, stdout, elapsed: performance.now() - start }))
  `
  const result = JSON.parse(execFileSync('node', ['--experimental-strip-types', '--input-type=module', '-e', probe], {
    encoding: 'utf8', timeout: 10000, windowsHide: true,
  }))
  expect(result.timedOut).toBe(true)
  expect(result.stdout).toContain('inherited')
  expect(result.elapsed).toBeLessThan(3500)
}, 12000)

test('a completed parser retains its output and exit status', async () => {
  const result = await runParserProcess('node', ['-e', 'console.log("complete")'], undefined, 5000)
  expect(result.timedOut).toBe(false)
  expect(result.exitCode).toBe(0)
  expect(result.stdout).toBe('complete')
}, 10000)
