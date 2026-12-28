import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DiskTaskOutput, getTaskOutputPath } from '../../src/utils/task/diskOutput.js'

const limit = 16 * 1024 * 1024
const omitted = '\n[output omitted: it could not be written to disk]\n'

async function withBlockedOutput(
  run: (output: DiskTaskOutput, path: string, unblock: () => Promise<void>) => Promise<void>,
) {
  const id = join(randomUUID(), 'task')
  const path = getTaskOutputPath(id)
  const parent = dirname(path)
  const output = new DiskTaskOutput(id)
  // A file in place of the parent forces open() itself to fail even on Windows.
  await mkdir(dirname(parent), { recursive: true })
  await writeFile(parent, '', { flag: 'wx' })
  async function unblock() {
    await rm(parent)
    await mkdir(parent)
  }
  try {
    await run(output, path, unblock)
  } finally {
    output.cancel()
    await output.flush()
    await rm(parent, { force: true, recursive: true })
  }
}

test('large writable output and a temporarily blocked queue at the limit are preserved', async () => {
  await withBlockedOutput(async (output, path, unblock) => {
    output.append('x'.repeat(limit))
    await output.flush()
    await unblock()
    output.append('after')
    await output.flush()
    assert.equal((await stat(path)).size, limit + 5)
  })
})

test('repeated write failures discard oversized queues and mark the gap once', async () => {
  await withBlockedOutput(async (output, path, unblock) => {
    for (let i = 0; i < 2; i++) {
      output.append('x'.repeat(limit))
      output.append('!')
      await output.flush()
    }
    output.append('retained')
    await output.flush()
    await unblock()
    output.append('after')
    await output.flush()
    assert.equal((await stat(path)).size, omitted.length + 13)
    assert.equal(await readFile(path, 'utf8'), omitted + 'retainedafter')
  })
})

test('cancel clears pending failed output before reuse', async () => {
  await withBlockedOutput(async (output, path, unblock) => {
    output.append('x'.repeat(limit))
    await output.flush()
    output.cancel()
    output.append('retained')
    await output.flush()
    await unblock()
    output.append('after')
    await output.flush()
    assert.equal(await readFile(path, 'utf8'), 'retainedafter')
  })
})
