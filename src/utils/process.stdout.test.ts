import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

const modulePath = fileURLToPath(new URL('./process.ts', import.meta.url))

for (const [code, local, expected] of [
  ['ENOSPC', true, 1],
  ['EDQUOT', true, 1],
  ['EPIPE', true, 0],
  ['EIO', true, 0],
  ['ENOSPC', false, 0],
] as const) {
  test(`stdout error ${code} during shutdown (local print: ${local})`, async () => {
    const child = Bun.spawn([process.execPath, '-e', `
      import { registerProcessOutputErrorHandlers, reportStdoutDiskError } from ${JSON.stringify(modulePath)}
      registerProcessOutputErrorHandlers(${local})
      process.stdout.emit('error', Object.assign(new Error(), { code: '${code}' }))
      if (reportStdoutDiskError(143) !== 143) process.exit(2)
      process.exit(reportStdoutDiskError(0))
    `], { stdout: 'pipe', stderr: 'pipe' })
    const [error, status] = await Promise.all([new Response(child.stderr).text(), child.exited])
    expect(status).toBe(expected)
    if (expected) expect(error).toContain(code)
    else expect(error).toBe('')
  })
}

test('shutdown delivers the last JSON record to a pipe reader', async () => {
  const child = Bun.spawn([process.execPath, '-e', `
    import { writeToStdout, drainStdoutBeforeExit } from ${JSON.stringify(modulePath)}
    writeToStdout(JSON.stringify({ text: '界'.repeat(500_000) }) + '\\n')
    writeToStdout('{"type":"result"}\\n')
    await Promise.all([drainStdoutBeforeExit(), drainStdoutBeforeExit()])
    process.exit(0)
  `], { stdout: 'pipe', stderr: 'pipe' })
  const [output, error, code] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ])
  expect(code).toBe(0)
  expect(error).toBe('')
  const lines = output.split('\n')
  expect(lines.length).toBe(3)
  expect(JSON.parse(lines[0]!).text.length).toBe(500_000)
  expect(JSON.parse(lines[1]!)).toEqual({ type: 'result' })
})

test('stdout drain scales with unconfirmed UTF-8 bytes and caps at thirty seconds', async () => {
  const child = Bun.spawn([process.execPath, '-e', `
    import { writeToStdout, getStdoutDrainBudgetMs } from ${JSON.stringify(modulePath)}
    const callbacks = []
    process.stdout.write = (_chunk, cb) => { callbacks.push(cb); return false }
    const budgets = [getStdoutDrainBudgetMs()]
    writeToStdout('界'.repeat(262144))
    budgets.push(getStdoutDrainBudgetMs())
    budgets.push(getStdoutDrainBudgetMs(undefined, true))
    writeToStdout('x'.repeat(8 * 1024 * 1024))
    budgets.push(getStdoutDrainBudgetMs())
    for (const callback of callbacks) callback()
    budgets.push(getStdoutDrainBudgetMs())
    process.stderr.write(JSON.stringify(budgets))
  `], { stdout: 'ignore', stderr: 'pipe' })
  const [budgets, code] = await Promise.all([new Response(child.stderr).text(), child.exited])
  expect(code).toBe(0)
  expect(JSON.parse(budgets)).toEqual([
    2000, 3000, process.platform === 'win32' ? 3000 : 30000, 30000, 2000,
  ])
})
