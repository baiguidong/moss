import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { constants } from 'node:fs'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { FileTooLargeError, readFileInRange } from './readFileInRange.js'

const fifoTest = test.skipIf(process.platform === 'win32')

async function withPipe(run: (path: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'moss-pipe-'))
  const path = join(root, 'input')
  try {
    execFileSync('mkfifo', [path])
    await run(path)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function connect(path: string) {
  for (let i = 0; ; i++) {
    try {
      return await open(path, constants.O_WRONLY | constants.O_NONBLOCK)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENXIO' || i >= 100) throw error
      await delay(5)
    }
  }
}

fifoTest('aborting a FIFO read closes the reader even without a writer', async () => {
  await withPipe(async path => {
    const controller = new AbortController()
    const pending = readFileInRange(path, 0, undefined, 100, controller.signal)
    await delay(40)
    controller.abort(new Error('cancel FIFO'))
    await expect(pending).rejects.toThrow('cancel FIFO')
    await expect(open(path, constants.O_WRONLY | constants.O_NONBLOCK)).rejects.toMatchObject({ code: 'ENXIO' })
  })
})

fifoTest('a FIFO can connect later and pause before writing, respecting range and byte limits', async () => {
  for (const maxBytes of [100, 3]) {
    await withPipe(async path => {
      const result = readFileInRange(path, 1, 1, maxBytes, AbortSignal.timeout(2000))
      const checked = result.catch(error => error)
      const writer = await connect(path)
      try {
        await delay(30)
        await writer.writeFile('first\r\nsecond\nlast')
      } finally {
        await writer.close()
      }
      if (maxBytes === 3) expect(await checked).toBeInstanceOf(FileTooLargeError)
      else expect(await checked).toMatchObject({ content: 'second', lineCount: 1 })
    })
  }
})
