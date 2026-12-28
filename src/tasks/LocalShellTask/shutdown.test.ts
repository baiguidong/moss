import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

test.skipIf(process.platform === 'win32')('shell shutdown waits for the process group and forgets completed jobs', async () => {
  // Keep the process-wide cleanup registry isolated from other tests.
  const child = Bun.spawn([process.execPath, '-e', `
    import { registerForeground } from './src/tasks/LocalShellTask/LocalShellTask.tsx'
    import { runCleanupFunctions } from './src/utils/cleanupRegistry.ts'
    let state = { tasks: {} }
    let stopped = []
    const setState = update => { state = update(state) }
    for (const id of ['live', 'finished']) {
      const shellCommand = {
        taskOutput: { taskId: id },
        status: id === 'live' ? 'backgrounded' : 'completed',
        result: id === 'live' ? new Promise(() => {}) : Promise.resolve({code: 0}),
        async stopForShutdown() { await Bun.sleep(20); stopped.push(id); return true },
        kill() { stopped.push('unexpected kill') },
        cleanup() {},
      }
      registerForeground({command: 'pwd', description: id, shellCommand}, setState)
    }
    await Bun.sleep(0)
    await runCleanupFunctions()
    console.log(JSON.stringify(stopped))
  `], {
    cwd: fileURLToPath(new URL('../../..', import.meta.url)),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ])
  expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
  expect(JSON.parse(stdout.trim().split('\n').at(-1)!)).toEqual(['live'])
})
