import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import { DiskTaskOutput, getTaskOutputPath } from './diskOutput.js'

const limit = 16 * 1024 * 1024
const omitted = '\n[output omitted: it could not be written to disk]\n'

async function withOutput(run: (output: DiskTaskOutput, path: string) => Promise<void>) {
  const id = randomUUID()
  const path = getTaskOutputPath(id)
  const output = new DiskTaskOutput(id)
  try {
    await run(output, path)
  } finally {
    output.cancel()
    await output.flush()
    await rm(path, { force: true, recursive: true })
  }
}

test('large writable output and a temporarily blocked queue at the limit are preserved', async () => {
  await withOutput(async (output, path) => {
    await mkdir(path, { recursive: true })
    output.append('x'.repeat(limit))
    await output.flush()
    await rm(path, { recursive: true })
    output.append('after')
    await output.flush()
    assert.equal((await stat(path)).size, limit + 5)
  })
})

test('repeated write failures discard oversized queues and mark the gap once', async () => {
  await withOutput(async (output, path) => {
    await mkdir(path, { recursive: true })
    for (let i = 0; i < 2; i++) {
      output.append('x'.repeat(limit))
      output.append('!')
      await output.flush()
    }
    output.append('retained')
    await output.flush()
    await rm(path, { recursive: true })
    output.append('after')
    await output.flush()
    assert.equal((await stat(path)).size, omitted.length + 13)
    assert.equal(await readFile(path, 'utf8'), omitted + 'retainedafter')
  })
})

test('cancel clears pending failed output before reuse', async () => {
  await withOutput(async (output, path) => {
    await mkdir(path, { recursive: true })
    output.append('x'.repeat(limit))
    await output.flush()
    output.cancel()
    output.append('retained')
    await output.flush()
    await rm(path, { recursive: true })
    output.append('after')
    await output.flush()
    assert.equal(await readFile(path, 'utf8'), 'retainedafter')
  })
})
