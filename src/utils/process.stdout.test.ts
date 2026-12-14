import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

test('shutdown delivers the last JSON record to a pipe reader', async () => {
  const modulePath = fileURLToPath(new URL('./process.ts', import.meta.url))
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
