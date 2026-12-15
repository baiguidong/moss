import { expect, test } from 'bun:test'
import { listChangeHandler } from './listChangeHandler.js'

function fixture() {
  let now = 0
  const queued: { run: () => void; delay: number }[] = []
  const client = { transport: {} as NonNullable<Parameters<typeof listChangeHandler>[0]['transport']> }
  const clock = {
    now: () => now,
    schedule(run: () => void, delay: number) { queued.push({ run, delay }) },
  }
  return {
    client, clock, queued,
    advance(ms: number) { now += ms },
    tick(delay: number) {
      expect(queued).toHaveLength(1)
      const task = queued.shift()!
      expect(task.delay).toBe(delay)
      now += delay
      task.run()
    },
  }
}

test('list changes during requests back off to 30 seconds, then reset after a quiet refresh', async () => {
  const f = fixture()
  let calls = 0
  const notify = listChangeHandler(f.client, async () => { calls++ }, f.clock)
  let done = notify()
  expect(calls).toBe(1)
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
    const next = notify()
    for (let i = 0; i < 50; i++) expect(notify()).toBe(next)
    f.advance(200)
    await done
    expect(notify()).toBe(next)
    f.tick(delay)
    done = next
  }
  await done
  expect(calls).toBe(8)
  f.advance(650)
  const reset = notify()
  f.tick(350)
  await reset
  expect(calls).toBe(9)
  expect(f.queued).toHaveLength(0)
})

test('a failed request releases the slot and stale timers never refresh a replacement transport', async () => {
  const f = fixture()
  let calls = 0
  const notify = listChangeHandler(f.client, async () => {
    if (++calls === 1) throw new Error('fixture')
  }, f.clock)
  await expect(notify()).rejects.toThrow('fixture')
  const retry = notify()
  f.tick(1000)
  await retry
  const stale = notify()
  f.client.transport = { ...f.client.transport }
  f.tick(1000)
  await stale
  expect(calls).toBe(2)
})

test('separate list kinds do not block one another', async () => {
  const f = fixture()
  const gate = Promise.withResolvers<void>()
  const tools = listChangeHandler(f.client, () => gate.promise, f.clock)
  const resources = listChangeHandler(f.client, async () => {}, f.clock)
  const pending = tools()
  await resources()
  expect(f.queued).toHaveLength(0)
  gate.resolve()
  await pending
})
