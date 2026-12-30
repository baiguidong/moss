import { expect, test } from 'bun:test'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHostdClient } from '../../../ui/src/resource-monitor/hostd-client.mjs'
import { createSessionTaskService } from '../../../ui/src/session-task-service.mjs'
import { buildHostd } from '../../../ui/scripts/build-hostd.mjs'
import { runWithSessionIdContext } from '../sessionIdContext.js'
import { BackgroundTaskListTool } from '../../tools/BackgroundTaskListTool/BackgroundTaskListTool.js'
import { BackgroundTaskStopTool } from '../../tools/BackgroundTaskListTool/BackgroundTaskStopTool.js'
import { getShellSummaryAttachments } from '../attachments.js'
import { spawnShellTask } from '../../tasks/LocalShellTask/LocalShellTask.js'
import { killTask } from '../../tasks/LocalShellTask/killShellTasks.js'
import { stopTask } from '../../tasks/stopTask.js'
import { exec } from '../Shell.js'
import { shellIdentity } from './managedShell.js'

test('npm and direct Electron installs reserve the actual destination', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'shell-key-'))
  try {
    const target = join(dir, 'node_modules', 'electron')
    const initial = await shellIdentity('npm install', dir, '/bin/bash', {})
    await mkdir(target, { recursive: true })
    await writeFile(join(target, 'package.json'), JSON.stringify({ name: 'electron', version: '40.8.3' }))
    const key = (cmd: string, cwd = dir) => shellIdentity(cmd, cwd, '/bin/bash', {})
    const npm = await key('npm install')
    const direct = await key('node node_modules/electron/install.js')
    expect(npm.resource).toBeTruthy()
    expect(direct.resource).toBe(npm.resource)
    expect(initial.resource).toBe(npm.resource)
    expect((await key('cd node_modules/electron && node install.js')).resource).toBe(npm.resource)
    expect((await key('npm --prefix . install')).resource).toBe(npm.resource)
    expect((await key('node install.js', target)).resource).toBe(npm.resource)
    expect((await key('npm install', target)).resource).not.toBe(npm.resource)
    expect(direct.fingerprint).not.toBe(npm.fingerprint)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a shell without verification stays visible and concurrent stops share a retry', async () => {
  let count = 0
  const command: any = { kill() { throw new Error('unsafe') }, cleanup() {} }
  let state: any = { tasks: { a: { type: 'local_bash', status: 'running', id: 'a', shellCommand: command } } }
  const set = (update: Function) => { state = update(state) }
  const stop = () => killTask('a', set, () => state)
  expect(await stop()).toBe(false)
  expect(state.tasks.a.stopStatus).toBe('unknown')
  expect(state.tasks.a.shellCommand).toBe(command)
  command.stopForShutdown = async () => { count++; await Bun.sleep(20); return true }
  const a = stop()
  expect(state.tasks.a.stopRequested).toBe(true)
  expect(await Promise.all([a, stop()])).toEqual([true, true])
  expect(count).toBe(1)
  expect(state.tasks.a.status).toBe('killed')
})

test('bulk shell stop deduplicates IDs and checks ownership even for known task IDs', async () => {
  const seen: string[] = []
  const make = (agentId: string) => ({
    id: agentId, agentId, type: 'local_bash', isBackgrounded: true, status: 'running',
    shellCommand: { async stopForShutdown() { seen.push(agentId); return true }, cleanup() {} },
  })
  let state: any = { tasks: { first: make('first'), second: make('second') } }
  const context: any = { agentId:'first', getAppState: () => state, setAppState: (fn: Function) => { state = fn(state) } }
  const { data } = await BackgroundTaskStopTool.call({ task_ids:['second','first','first'] }, context)
  expect(data.results.map(result => result.status)).toEqual(['unavailable','stopped'])
  expect(seen).toEqual(['first'])
  expect(state.tasks.second.status).toBe('running')
})

test.skipIf(process.platform === 'win32')('hostd, runtime, summary and desktop share task identity across reconnection', async () => {
  const home = await mkdtemp(join(tmpdir(), 'moss-shell-test-'))
  const executable = buildHostd({ directory: join(home, 'bin') })
  const client = createHostdClient({ home, executable, idle: '30s' })
  const session = 'shell-' + Date.now()
  let { pid } = await client.health()
  let loseReply = true
  let launches = 0
  const transport = async (sessionId: string, operation: string, body: any) => {
    const result = await client.shells(sessionId, operation, body)
    if (operation === 'start') {
      launches++
      if (loseReply) {
        loseReply = false
        throw new Error('Simulated lost launch response')
      }
    }
    return result
  }
  const controllers = []
  try {
    await runWithSessionIdContext(session as any, undefined, async () => {
      let state: any = { tasks: {}, speculation: { status: 'inactive' } }
      const context: any = { getAppState: () => state, setAppState: (f: Function) => { state = f(state) },
        options: { tools: [BackgroundTaskListTool] } }
      const start = async (key: string, command: string) => {
        const shellCommand = await exec(command, new AbortController().signal, 'bash',
          { startInBackground: true, owner: { toolUseId: key } })
        if (!shellCommand.managed) throw new Error(JSON.stringify(await shellCommand.result))
        controllers.push(shellCommand.managed)
        return (await spawnShellTask({ command, description: key, shellCommand }, context)).taskId
      }
      const a = await start('a', 'sleep 12 &')
      const b = await start('b', 'sleep 13')
      expect(launches).toBe(2)
      await Bun.sleep(200)
      const list = async (ctx = context) => (await BackgroundTaskListTool.call({}, ctx)).data
      expect((await list()).counts.running).toBe(2)
      expect((await list({ ...context, agentId: 'other' })).tasks).toHaveLength(0)
      expect(JSON.stringify(await getShellSummaryAttachments(context))).toContain(a)
      await expect(start('b2', 'sleep 13')).rejects.toThrow('Existing shell task')
      const record: any = { id:session, runtime:{...context, stopTask: (id: string) => stopTask(id,context)} }
      const handlers = new Map()
      const stopped: string[] = []
      let online = true
      createSessionTaskService({ MOSS_HOME: home, db: undefined,
        emitToRenderer() {}, scheduleSubAgentSessionSync() {}, sessions: new Map(), subAgentSessions: new Map(),
        getSessionRecord: () => record, onTaskStopped: (_: any,id: string) => stopped.push(id),
        shellTransport: (...args: any[]) => {
          if (!online) throw new Error('offline')
          return client.shells(...args)
        } }).registerIpc({ handle: (name: string,fn: Function) => handlers.set(name,fn) })
      const ui = async () => (await handlers.get('agent:list-background-tasks')(null, { sessionId: session })).tasks
      const stop = (taskId: string) => handlers.get('agent:kill-task')(null,{sessionId:session,taskId})
      expect((await ui()).map((t: any) => t.id).sort()).toEqual([a,b].sort())
      expect(await Promise.all([stop(a), stop(a)])).toEqual([{ok:true}, {ok:true}])
      expect((await list()).tasks.map(t => t.id)).toEqual([b])
      record.runtime = undefined
      online = false
      expect((await ui()).find((t: any) => t.id===b).status).toBe('unknown')
      online = true
      expect((await ui()).find((t: any) => t.id===b).status).toBe('running')
      expect(await Promise.all([stop(b), stop(b)])).toEqual([{ok:true}, {ok:true}])
      expect(await stop(b)).toEqual({ok:true})
      expect(stopped).toEqual([a,b])
      expect((await ui()).every((t: any) => t.status==='killed')).toBe(true)
      const events: string[] = []
      const monitor = await exec("printf abc; printf diagnostic >&2; sleep .15; printf def",
        new AbortController().signal, 'bash', {
          owner: { toolUseId: 'monitor' }, timeout: 5000, onStdout: data => events.push(data),
        })
      expect(monitor.managed?.row.monitor).toBe(true)
      const result = await monitor.result
      expect(events.join('')).toBe('abcdef')
      expect(result.stderr).toContain('diagnostic')
      expect(result.code).toBe(0)
      monitor.cleanup()

      const foreground = await exec('sleep 1.5', new AbortController().signal, 'bash', { owner: { toolUseId: 'fg' } })
      const background = await start('lost', 'sleep 1.75')
      const oldInstance = foreground.managed?.row.instanceId
      process.kill(pid, 'SIGKILL')
      pid = undefined
      // Independent of whether these short-lived children are still alive,
      // a new daemon cannot prove their exit from the old numeric PID.
      await Bun.sleep(100)
      pid = (await client.health()).pid
      expect((await foreground.result).unconfirmed).toBe(true)
      expect(foreground.managed?.row.orphaned).toBe(true)
      expect(foreground.managed?.row.instanceId).toBe(oldInstance)
      await state.tasks[background].shellCommand.result
      const unknown = await list()
      expect(unknown.counts.unknown).toBe(2)
      expect(state.tasks[background].stopStatus).toBe('unknown')
      expect(state.tasks[background].notified).toBeFalsy()
      expect((await stop(background)).ok).toBe(false)
      await expect(start('retry-lost', 'sleep 1.75')).rejects.toThrow('Existing shell task')
      foreground.cleanup()
    }, undefined, undefined, {executionEnvironment:'desktop', shellTransport:transport})
  } finally {
    for (const controller of controllers) await controller.stop()
    if (pid) process.kill(pid, 'SIGTERM')
    await Bun.sleep(200)
    await rm(home,{recursive:true,force:true})
  }
}, 30000)
