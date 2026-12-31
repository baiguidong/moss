import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm, access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { asSessionId } from '../types/ids.js'
import {
  getSessionCronTasks,
  removeSessionCronTasks,
  setSessionPersistenceDisabled,
} from '../bootstrap/state.js'
import { runWithSessionIdContext, runWithSessionContextOverridesGenerator } from './sessionIdContext.js'
import { addCronTask, getCronFilePath, listAllCronTasks, markCronTasksFired, nextCronRunMs, removeCronTasks } from './cronTasks.js'
import { readCronTaskStore, readScheduledCronTasks, updateCronTaskStore } from '../../shared/cron-task-store.mjs'
import { CronListTool } from '../tools/ScheduleCronTool/CronListTool.js'
import { CronCreateTool } from '../tools/ScheduleCronTool/CronCreateTool.js'
import { CronDeleteTool } from '../tools/ScheduleCronTool/CronDeleteTool.js'
import { runWithCwdOverride } from './cwd.js'
import { cronToHuman } from './cron.js'
import { createCronScheduler } from './cronScheduler.js'
import { releaseSchedulerLock, tryAcquireSchedulerLock } from './cronTasksLock.js'
import * as cronTasks from './cronTasks.js'

test('cron descriptions do not promise intervals longer than the field cycle', () => {
  for (const cron of ['*/61 * * * *', '0 */25 * * *', '17 */48 * * *']) {
    expect(cronToHuman(cron)).toBe(cron)
  }
  expect(cronToHuman('*/60 * * * *')).toBe('Every 60 minutes')
  expect(cronToHuman('0 */24 * * *')).toBe('Every 24 hours')
  expect(cronToHuman('17 */6 * * *')).toBe('Every 6 hours at :17')
})

const roots: string[] = []
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }) })

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'moss-desktop-cron-'))
  roots.push(root)
  const file = join(root, 'cron_tasks.json')
  const scope = <T>(owner: string, fn: () => T, hostId = 'desktop-1') => runWithSessionIdContext(
    asSessionId(`runtime-${owner}`), null, fn,
    { kind: 'session', sessionId: owner }, { MOSS_CONFIG_DIR: root },
    { executionEnvironment: 'desktop', desktopCronHostId: hostId },
  )
  return { root, file, scope }
}

test('CLI restores only the originating project and session and never revives a cancelled job', async () => {
  const f = await setup()
  const scope = (id: string, root = f.root) => runWithCwdOverride(root, () =>
    runWithSessionIdContext(asSessionId(id), null, () => cronTasks.restoreSessionCronTasks(id),
      { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: f.root }), root)
  await runWithCwdOverride(f.root, () => runWithSessionIdContext(asSessionId('saved'), null, async () => {
    const id = await addCronTask('*/11 * * * *', 'sample', true, false)
    const agent = await addCronTask('*/11 * * * *', 'worker', true, false, 'worker')
    try {
      removeSessionCronTasks([id, agent])
      await scope('other')
      await scope('saved', join(f.root, 'unrelated'))
      expect(getSessionCronTasks()).toHaveLength(0)
      await scope('saved')
      await scope('saved')
      expect(getSessionCronTasks().map(t => t.id)).toEqual([id])
      expect(await readScheduledCronTasks(f.file)).toEqual([])
      await removeCronTasks([id])
      await scope('saved')
      expect(getSessionCronTasks()).toHaveLength(0)
    } finally {
      removeSessionCronTasks([id, agent])
    }
  }, { kind: 'session', sessionId: 'saved' }, { MOSS_CONFIG_DIR: f.root }), f.root)
})

test('a live owner blocks forks until it changes sessions and only one firing can be claimed', async () => {
  const f = await setup()
  await runWithCwdOverride(f.root, () => runWithSessionIdContext(asSessionId('fork'), null, async () => {
    const task = {
      id: '1234abcd', cron: '*/55 * * * *', prompt: 'delivery', createdAt: Date.now(),
      recurring: true, cliProject: f.root, cliSessionIds: ['original'], cliPid: process.ppid,
    }
    await updateCronTaskStore(f.file, tasks => tasks.push(task))
    try {
      await cronTasks.restoreSessionCronTasks('original')
      expect(getSessionCronTasks()).toHaveLength(0)
      await updateCronTaskStore(f.file, tasks => { tasks[0]!.cliPid = 0 })
      await cronTasks.restoreSessionCronTasks('original')
      const reminder = getSessionCronTasks()[0]!
      expect(reminder?.id).toBe(task.id)
      const now = Date.now()
      const claim = () => cronTasks.claimSessionCronTask(reminder, now, false)
      expect((await Promise.all([claim(), claim()])).filter(Boolean)).toHaveLength(1)
      await cronTasks.releaseSessionCronTasks()
      expect((await readCronTaskStore(f.file))[0]?.cliPid).toBe(0)
      removeSessionCronTasks([task.id])
      await cronTasks.restoreSessionCronTasks('fork')
      expect(getSessionCronTasks()[0]?.lastFiredAt).toBe(now)
      await removeCronTasks([task.id])
      await cronTasks.restoreSessionCronTasks('original')
      expect(getSessionCronTasks()).toHaveLength(0)
    } finally {
      removeSessionCronTasks([task.id])
    }
  }, { kind: 'session', sessionId: 'fork' }, { MOSS_CONFIG_DIR: f.root }), f.root)
})

test('CLI --no-session-persistence does not save the session prompt', async () => {
  const f = await setup()
  await runWithCwdOverride(f.root, () => runWithSessionIdContext(asSessionId('temporary'), null, async () => {
    setSessionPersistenceDisabled(true)
    try {
      const id = await addCronTask('* * * * *', 'private', false, false)
      expect(getSessionCronTasks().map(t => t.id)).toContain(id)
      removeSessionCronTasks([id])
      expect(await readCronTaskStore(f.file)).toEqual([])
    } finally {
      setSessionPersistenceDisabled(false)
    }
  }, { kind: 'session', sessionId: 'temporary' }, { MOSS_CONFIG_DIR: f.root }), f.root)
})

test('CLI announces the same jittered minute on creation and list, including a persisted fire', async () => {
  const { root } = await setup()
  await runWithCwdOverride(root, () => runWithSessionIdContext(asSessionId('cron-time'), null, async () => {
    const scheduled = await CronCreateTool.call({ cron: '0 9 * * *', prompt: 'daily', durable: true })
    const task = (await listAllCronTasks())[0]!
    const next = cronTasks.jitteredNextCronRunMs(task.cron, task.createdAt, task.id)!
    expect(scheduled.data.nextRunAt).toBe(next)
    const receipt = CronCreateTool.mapToolResultToToolResultBlockParam(scheduled.data, 'create')
    expect(receipt.content).toContain('Next run: ')
    const listed = await CronListTool.call()
    expect(listed.data.jobs[0]?.nextRunAt).toBe(next)
    expect(CronListTool.mapToolResultToToolResultBlockParam(listed.data, 'list').content)
      .toContain('next run ' + String(receipt.content).split('Next run: ')[1]!.split('. ')[0]!)
    await markCronTasksFired([task.id], next)
    expect((await CronListTool.call()).data.jobs[0]?.nextRunAt)
      .toBe(cronTasks.jitteredNextCronRunMs(task.cron, next, task.id)!)

    const createdAt = new Date(2026, 5, 9, 8, 0).getTime()
    await cronTasks.writeCronTasks([{ ...task, id: 'ffffffff', recurring: false, createdAt }])
    const early = (await CronListTool.call()).data.jobs[0]?.nextRunAt
    expect(early).toBe(cronTasks.oneShotJitteredNextCronRunMs(task.cron, createdAt, 'ffffffff'))
    expect(new Date(early!).getMinutes()).toBe(58)
  }, { kind: 'session', sessionId: 'cron-time' }, { MOSS_CONFIG_DIR: root }), root)
})

test('resuming a session cannot take or release a live process lock', async () => {
  const { root } = await setup()
  const opts = { dir: root, lockIdentity: 'shared-session' }
  const file = join(root, '.moss', 'scheduled_tasks.lock')
  await mkdir(join(root, '.moss'))
  const owner = { sessionId: opts.lockIdentity, pid: process.ppid, acquiredAt: 1 }
  await writeFile(file, JSON.stringify(owner))
  expect(await tryAcquireSchedulerLock(opts)).toBe(false)
  await releaseSchedulerLock(opts)
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(owner)
  await writeFile(file, JSON.stringify({ ...owner, pid: 0 }))
  expect(await tryAcquireSchedulerLock(opts)).toBe(true)
  expect(await tryAcquireSchedulerLock(opts)).toBe(true)
  await releaseSchedulerLock(opts)
  await expect(access(file)).rejects.toThrow()
})

test('only the project scheduler owner announces and removes missed one-shots', async () => {
  const { root } = await setup()
  const opts = { dir: root, lockIdentity: 'first' }
  expect(await tryAcquireSchedulerLock(opts)).toBe(true)
  const task = { id: 'past', cron: '* * * * *', prompt: 'reminder', createdAt: Date.now() - 600_000 }
  const file = getCronFilePath(root)
  const body = JSON.stringify({ tasks: [task] })
  await writeFile(file, body)
  const notices: string[] = []
  const scheduler = createCronScheduler({
    dir: root, lockIdentity: 'second', isLoading: () => false,
    onFire: prompt => notices.push(prompt),
    onMissed: tasks => notices.push(...tasks.map(t => t.id)),
  })
  const timers = spyOn(globalThis, 'setInterval')
  try {
    scheduler.start()
    for (let i = 0; !timers.mock.calls.some(([fn]) => fn.name === 'check') && i < 200; i++) {
      await new Promise(resolve => setTimeout(resolve, 5))
    }
    expect(timers.mock.calls.some(([fn]) => fn.name === 'check')).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 25))
    expect(notices).toEqual([])
    expect(await readFile(file, 'utf8')).toBe(body)
  } finally {
    timers.mockRestore()
    scheduler.stop()
    await releaseSchedulerLock(opts)
  }
})

for (const fails of [false, true]) {
  test(`one-shot jobs do not repeat when delivery ${fails ? 'throws' : 'succeeds'} and the watcher stays silent`, async () => {
    const { root } = await setup()
    await mkdir(join(root, '.moss'))
    const task = { id: 'once', cron: '0 9 * * *', prompt: 'reminder', createdAt: Date.now() }
    const fired: string[] = []
    const scheduler = createCronScheduler({
      dir: root, lockIdentity: 'cron-test', isLoading: () => false,
      onFire: prompt => {
        fired.push(prompt)
        if (fails && prompt === task.prompt) throw new Error('private prompt')
      },
    })
    const timers = spyOn(globalThis, 'setInterval')
    const read = spyOn(cronTasks, 'readCronTasks').mockResolvedValue([
      task, { ...task, id: 'second', prompt: 'next' },
    ])
    const due = spyOn(cronTasks, 'nextCliCronRun').mockReturnValue(1)
    const removed = spyOn(cronTasks, 'removeCronTasks').mockResolvedValue(undefined)
    try {
      scheduler.start()
      for (let i = 0; !read.mock.calls.length && i < 200; i++) {
        await new Promise(resolve => setTimeout(resolve, 5))
      }
      const tick = timers.mock.calls.find(([fn]: [Function]) => fn.name === 'check')?.[0]
      expect(tick).toBeFunction()
      tick()
      await new Promise(resolve => setImmediate(resolve))
      tick()
      expect(fired).toEqual(['reminder', 'next'])
      expect(removed.mock.calls.map(([ids]: [string[]]) => ids)).toEqual(
        fails ? [['second']] : [['once'], ['second']],
      )
      expect(scheduler.getNextFireTime()).toBeNull()
    } finally {
      scheduler.stop()
      for (const spy of [timers, read, due, removed]) spy.mockRestore()
    }
  })
}

test('failed startup notification leaves missed jobs on disk', async () => {
  const { root } = await setup()
  await mkdir(join(root, '.moss'))
  const task = { id: 'past', cron: '* * * * *', prompt: 'reminder', createdAt: Date.now() - 600_000 }
  const file = getCronFilePath(root)
  const body = JSON.stringify({ tasks: [task] })
  await writeFile(file, body)
  const notices: string[] = []
  const scheduler = createCronScheduler({
    dir: root, lockIdentity: 'missed-test', isLoading: () => false,
    onFire: prompt => notices.push(prompt),
    onMissed: tasks => {
      notices.push(...tasks.map(t => t.id))
      throw new Error('delivery unavailable')
    },
  })
  try {
    scheduler.start()
    for (let i = 0; !notices.length && i < 200; i++) {
      await new Promise(resolve => setTimeout(resolve, 5))
    }
    expect(notices).toEqual(['past'])
    expect(scheduler.getNextFireTime()).toBeNull()
    expect(await readFile(file, 'utf8')).toBe(body)
  } finally {
    scheduler.stop()
  }
})

test('disabled scheduling still permits cleanup of saved project tasks only', async () => {
  const f = await setup()
  const previous = process.env.CLAUDE_CODE_DISABLE_CRON
  try {
    process.env.CLAUDE_CODE_DISABLE_CRON = '1'
    await runWithCwdOverride(f.root, () => runWithSessionIdContext(asSessionId('cron-off'), null, async () => {
      const file = getCronFilePath()
      await mkdir(join(f.root, '.moss'))
      const enabled = () => [CronCreateTool.isEnabled(), CronListTool.isEnabled(), CronDeleteTool.isEnabled()]
      for (const body of ['{', '{"tasks":[]}']) {
        await writeFile(file, body)
        expect(enabled()).toEqual([false, false, false])
      }
      const task = { id: 'one', cron: '0 9 * * *', prompt: 'reminder', createdAt: 1 }
      await writeFile(file, JSON.stringify({ tasks: [task] }))
      expect(enabled()).toEqual([false, true, true])
      const { data } = await CronListTool.call()
      const result = CronListTool.mapToolResultToToolResultBlockParam(data, 'list')
      expect(result.content).toContain('will not run here')
      expect(result.content).toContain('reminder')
      expect(await CronDeleteTool.validateInput({ id: 'one' })).toEqual({ result: true })
      await CronDeleteTool.call({ id: 'one' })
      expect(JSON.parse(await readFile(file, 'utf8')).tasks).toEqual([])
      expect(enabled()).toEqual([false, false, false])
    }, { kind: 'session', sessionId: 'cron-off' }, { MOSS_CONFIG_DIR: f.root }), f.root)
    await writeFile(f.file, '{"tasks":[{"id":"another-session"}]}')
    expect(f.scope('other', () => CronListTool.isEnabled())).toBe(false)
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CODE_DISABLE_CRON
    else process.env.CLAUDE_CODE_DISABLE_CRON = previous
  }
})

test('a durable cron edit preserves an unreadable project file and session tasks still work', async () => {
  const f = await setup()
  await runWithCwdOverride(f.root, () => runWithSessionIdContext(asSessionId('cron-repair'), null, async () => {
    const file = getCronFilePath()
    await mkdir(join(f.root, '.moss'))
    await writeFile(file, '{"tasks":[')
    const create = (durable: boolean) => addCronTask('0 9 * * *', 'sample', false, durable)
    await expect(create(true)).rejects.toThrow('could not be read as a list of tasks')
    await expect(removeCronTasks(['unknown'])).rejects.toThrow('could not be read as a list of tasks')
    expect(await CronDeleteTool.validateInput({ id: 'unknown' })).toMatchObject({ result: false, errorCode: 3 })
    const id = await create(false)
    expect((await listAllCronTasks()).map(t => t.id)).toContain(id)
    expect(await CronDeleteTool.validateInput({ id })).toEqual({ result: true })
    await removeCronTasks([id])
    expect(await readFile(file, 'utf8')).toBe('{"tasks":[')

    await writeFile(file, '   \n')
    const durableId = await create(true)
    expect(JSON.parse(await readFile(file, 'utf8')).tasks.map((t: { id: string }) => t.id)).toEqual([durableId])
  }, { kind: 'session', sessionId: 'cron-repair' }, { MOSS_CONFIG_DIR: f.root }), f.root)
})

test('saving a project schedule keeps editable mistakes on disk without scheduling them', async () => {
  const f = await setup()
  const file = getCronFilePath(f.root)
  await mkdir(join(f.root, '.moss'))
  const task = { id: 'valid', cron: '0 9 * * *', prompt: 'reminder', createdAt: 1, plugin: 'reminders' }
  const typo = { ...task, id: 'repair', cron: '0 nine * * *', note: 'keep' }
  const skipped = [typo, null]
  await writeFile(file, JSON.stringify({ tasks: [typo, task, null] }))
  expect((await listAllCronTasks(f.root)).map(t => t.id)).toEqual(['valid'])
  await markCronTasksFired(['valid'], 10, f.root)
  expect(JSON.parse(await readFile(file, 'utf8')).tasks).toEqual([{ ...task, lastFiredAt: 10 }, ...skipped])
  await f.scope('one', () => removeCronTasks(['valid'], f.root))
  expect(JSON.parse(await readFile(file, 'utf8')).tasks).toEqual(skipped)
})

describe('desktop cron storage', () => {
  test('always persists desktop tasks with exact ownership, including legacy durable:false calls', async () => {
    const f = await setup()
    const transient = await f.scope('one', () => addCronTask('*/5 * * * *', 'once', true, false))
    const durable = await f.scope('two', () => addCronTask('*/5 * * * *', 'persist', true, true))
    expect((await readCronTaskStore(f.file)).find(task => task.id === transient)).toMatchObject({ durable: true, ownerSessionId: 'one', desktopHostId: 'desktop-1' })
    expect((await readCronTaskStore(f.file)).find(task => task.id === durable)).toMatchObject({ durable: true, ownerSessionId: 'two' })
    expect(f.scope('one', () => getCronFilePath())).toBe(f.file)
    expect((await f.scope('one', () => listAllCronTasks())).map(task => task.id)).toEqual([transient])
    expect((await f.scope('one', () => listAllCronTasks(), 'desktop-2')).map(task => task.id)).toEqual([transient])
    expect((await f.scope('two', () => listAllCronTasks(), 'desktop-2')).map(task => task.id)).toEqual([durable])
    await expect(access(join(f.root, '.moss', 'scheduled_tasks.json'))).rejects.toThrow()
  })

  test.each([undefined, false, true])('CronCreate persists one task with its deadline when durable is %s', async durable => {
    const f = await setup()
    const expiresAt = Date.now() + 60 * 60_000
    await f.scope('one', async () => {
      const input = CronCreateTool.inputSchema.parse({ cron: '*/5 * * * *', prompt: '喝水提醒', expires_at: new Date(expiresAt).toISOString(), ...(durable === undefined ? {} : { durable }) })
      expect(await CronCreateTool.validateInput(input)).toEqual({ result: true })
      const result = await CronCreateTool.call(input)
      expect(result.data).toMatchObject({ durable: true, recurring: true, expiresAt })
      expect(CronCreateTool.mapToolResultToToolResultBlockParam(result.data, 'create').content).toContain('survives restarts')
      const tasks = await readCronTaskStore(f.file)
      expect(tasks).toHaveLength(1)
      expect(tasks[0]).toMatchObject({ id: result.data.id, prompt: '喝水提醒', expiresAt, durable: true })
    })
    const listed = await f.scope('one', () => CronListTool.call(), 'desktop-2')
    expect(listed.data.jobs).toHaveLength(1)
    expect(listed.data.jobs[0]).toMatchObject({ expiresAt, prompt: '喝水提醒' })
  })

  test('rejects invalid, past, or unreachable deadlines without writing a task', async () => {
    const f = await setup()
    const input = { cron: '*/5 * * * *', prompt: '喝水提醒' }
    expect(CronCreateTool.inputSchema.safeParse({ ...input, expires_at: '2026-11-05T00:00:00' }).success).toBe(false)
    expect(CronCreateTool.inputSchema.safeParse({ ...input, expires_at: 'not-a-date' }).success).toBe(false)
    await f.scope('one', async () => {
      for (const expiresAt of [Date.now() - 1, nextCronRunMs(input.cron, Date.now())!]) {
        expect(await CronCreateTool.validateInput({ ...input, expires_at: new Date(expiresAt).toISOString() })).toMatchObject({ result: false, errorCode: 6 })
        await expect(addCronTask(input.cron, input.prompt, true, false, undefined, undefined, expiresAt)).rejects.toThrow('before its future expiry')
      }
      await expect(addCronTask(input.cron, input.prompt, true, false, undefined, undefined, NaN)).rejects.toThrow()
    })
    expect(await readCronTaskStore(f.file)).toEqual([])
  })

  test('retained expired records do not consume the active job limit', async () => {
    const f = await setup()
    await updateCronTaskStore(f.file, tasks => tasks.push(...Array.from({ length: 50 }, (_, index) => ({ id: `expired-${index}`, ownerSessionId: 'one', cron: '* * * * *', expiresAt: Date.now() - 1 }))))
    expect(await f.scope('one', () => CronCreateTool.validateInput({ cron: '* * * * *', prompt: 'new reminder' }))).toEqual({ result: true })
  })

  test('lists legacy session-only tasks as persistent after a host restart', async () => {
    const f = await setup()
    await updateCronTaskStore(f.file, tasks => tasks.push({ id: 'legacy', ownerSessionId: 'one', desktopHostId: 'old-host', durable: false, cron: '* * * * *', prompt: 'legacy reminder' }))
    const listed = await f.scope('one', () => CronListTool.call(), 'new-host')
    expect(listed.data.jobs).toHaveLength(1)
    expect(CronListTool.mapToolResultToToolResultBlockParam(listed.data, 'list').content).not.toContain('session-only')
  })

  test('Agent list/delete and desktop use the same authoritative file', async () => {
    const f = await setup()
    const id = await f.scope('one', () => addCronTask('*/5 * * * *', 'report', true, true))
    await updateCronTaskStore(f.file, tasks => Object.assign(tasks[0], { enabled: false, status: 'failed', lastError: 'API failed' }))
    const result = await f.scope('one', () => CronListTool.call())
    expect(result.data.jobs[0]).toMatchObject({ enabled: false, status: 'failed', lastError: 'API failed' })
    await f.scope('two', () => removeCronTasks([id]))
    expect(await readCronTaskStore(f.file)).toHaveLength(1)
    await updateCronTaskStore(f.file, tasks => tasks.splice(0, 1))
    expect(await f.scope('one', () => listAllCronTasks())).toEqual([])
  })

  test('parallel creators cannot overwrite one another or mix owning sessions', async () => {
    const f = await setup()
    const ids = await Promise.all(Array.from({ length: 12 }, (_, index) =>
      f.scope(`owner-${index}`, () => addCronTask('* * * * *', `task-${index}`, true, true)),
    ))
    const tasks = await readCronTaskStore(f.file)
    expect(tasks).toHaveLength(12)
    for (let index = 0; index < ids.length; index++) expect(tasks.find(task => task.id === ids[index])?.ownerSessionId).toBe(`owner-${index}`)
  })

  test('worker environment overrides retain the desktop scheduler identity', async () => {
    const f = await setup()
    await f.scope('one', async () => {
      const stream = runWithSessionContextOverridesGenerator({ environment: { MOSS_CONFIG_DIR: f.root } }, async function* () {
        yield await addCronTask('* * * * *', 'worker reminder', true, false, 'worker-1')
      })
      for await (const id of stream) expect((await readCronTaskStore(f.file)).find(task => task.id === id)).toMatchObject({ ownerSessionId: 'one', desktopHostId: 'desktop-1', agentId: 'worker-1', durable: true })
    })
  })
})

test.each(['server', 'cli'])('does not silently ignore a desktop deadline in %s', async environment => {
  const f = await setup()
  const calls: unknown[] = []
  const cron = environment === 'server' ? {
    create: async (input: unknown) => { calls.push(input); return { id: 'server-job' } },
    list: async () => [], remove: async () => {},
  } : undefined
  await runWithSessionIdContext(asSessionId('other-host'), null, async () => {
    const expiresAt = Date.now() + 60 * 60_000
    expect(await CronCreateTool.validateInput({ cron: '* * * * *', prompt: 'test', expires_at: new Date(expiresAt).toISOString() })).toMatchObject({ result: false, errorCode: 5 })
    await expect(addCronTask('* * * * *', 'test', true, true, undefined, undefined, expiresAt)).rejects.toThrow('Moss Desktop')
  }, { kind: 'session', sessionId: 'other-host' }, { MOSS_CONFIG_DIR: f.root }, environment === 'server' ? { executionEnvironment: 'server', cron } : undefined)
  expect(calls).toEqual([])
  expect(await readCronTaskStore(f.file)).toEqual([])
})

test('server host provider owns cloud persistence without desktop storage', async () => {
  const f = await setup()
  const calls: unknown[] = []
  const cron = {
    create: async (input: unknown) => { calls.push(input); return { id: 'server-job' } },
    list: async () => [{ id: 'server-job', cron: '* * * * *', prompt: 'cloud', createdAt: 1, durable: true }],
    remove: async (ids: string[]) => { calls.push(ids) },
  }
  await runWithSessionIdContext(asSessionId('server'), null, async () => {
    expect(await addCronTask('* * * * *', 'cloud', true, false, undefined, 'Asia/Shanghai')).toBe('server-job')
    expect((await listAllCronTasks())[0].id).toBe('server-job')
    await removeCronTasks(['server-job'])
  }, { kind: 'session', sessionId: 'server' }, { MOSS_CONFIG_DIR: f.root }, { executionEnvironment: 'server', cron })
  expect(calls).toEqual([{ cron:'* * * * *', prompt:'cloud', recurring:true, agentId:undefined, timezone:'Asia/Shanghai' }, ['server-job']])
  await expect(access(f.file)).rejects.toThrow()
})
