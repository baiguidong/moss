import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'
import { PassThrough } from 'node:stream'
import { readPipedPrompt } from './process.js'

const modulePath = fileURLToPath(new URL('./process.ts', import.meta.url))

test('a broken input pipe never submits a partial prompt', async () => {
  const stream = new PassThrough()
  const result = readPipedPrompt(stream, 1000)
  stream.write('unfinished')
  stream.destroy(Object.assign(new Error('broken pipe'), { code: 'UNKNOWN' }))
  expect(await result).toEqual({ data: '', timedOut: false, errorCode: 'UNKNOWN' })
  for (const event of ['data', 'error', 'end']) expect(stream.listenerCount(event)).toBe(0)
})

test('normal EOF and idle stdin remain distinct', async () => {
  const stream = new PassThrough()
  expect(await readPipedPrompt(stream, 10)).toMatchObject({ data: '', timedOut: true })
  stream.end()
  expect(await readPipedPrompt(stream, 1000)).toMatchObject({ data: '', timedOut: false })
})

for (const extra of [0, 1]) {
  test(`piped text limit counts decoded characters across chunks (extra: ${extra})`, async () => {
    const child = Bun.spawn([process.execPath, '-e', `
      import { readPipedPrompt } from ${JSON.stringify(modulePath)}
      import { Readable } from 'node:stream'
      const chunks = ['文'.repeat(10 * 1024 * 1024 - 1), 'x'.repeat(${extra + 1})]
      const { data } = await readPipedPrompt(Readable.from(chunks), 3000)
      console.log(data.length)
    `], { stdout: 'pipe', stderr: 'pipe' })
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    expect(code).toBe(extra)
    expect(out.trim()).toBe(extra ? '' : '10485760')
    if (extra) expect(err).toContain('piped stdin input exceeds 10MB')
    else expect(err).toBe('')
  })
}
