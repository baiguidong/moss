import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'crypto'
import { join } from 'path'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { getSessionEngineDir, getSessionId } from '../bootstrap/state.js'
import { asSessionId } from '../types/ids.js'
import { SessionStartHookInputSchema } from '../entrypoints/sdk/coreSchemas.js'
import { endedInPlanMode, withPrintResumeSession } from './printResume.js'

test('plan recovery follows successful transitions and the latest recorded user mode', () => {
  const mode = (permissionMode: string) => ({
    type: 'user', permissionMode, message: { content: 'task' },
  })
  const call = (name: string) => ({
    type: 'assistant', message: { content: [{ type: 'tool_use', name, id: 'mode' }] },
  })
  const result = (is_error: boolean) => ({
    type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'mode', is_error }] },
  })
  const check = (...messages: Parameters<typeof endedInPlanMode>[0]) => endedInPlanMode(messages)
  expect(check(mode('plan'))).toBe(true)
  expect(check(mode('plan'), mode('default'))).toBe(false)
  expect(check(mode('plan'), call('ExitPlanMode'), result(false))).toBe(false)
  expect(check(mode('plan'), call('ExitPlanMode'), result(true))).toBe(true)
  expect(check(mode('plan'), call('Read'), result(false))).toBe(true)
  expect(check(mode('default'), call('EnterPlanMode'))).toBe(false)
  expect(check(mode('default'), call('EnterPlanMode'), result(false))).toBe(true)
})

test('SessionStart accepts fork as a distinct source and rejects unknown sources', () => {
  const input = {
    session_id: randomUUID(), transcript_path: 'child.jsonl', cwd: '/project',
    hook_event_name: 'SessionStart', source: 'fork',
  } as const
  const schema = SessionStartHookInputSchema()
  expect(schema.parse(input)).toEqual(input)
  expect(schema.safeParse({ ...input, source: 'unknown' }).success).toBe(false)
})

test('print resume keeps the startup environment for the default project only', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-print-resume-'))
  try {
    const child = Bun.spawn([process.execPath, '-e', `
      import { mock } from 'bun:test'
      mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
      const { getOriginalCwd, setIsInteractive } = await import('./src/bootstrap/state.ts')
      const { getProjectDir } = await import('./src/utils/sessionStorage.ts')
      const { getSessionEnvDirPath } = await import('./src/utils/sessionEnvironment.ts')
      const { withPrintResumeSession } = await import('./src/cli/printResume.ts')
      const { runWithSessionIdContext } = await import('./src/utils/sessionIdContext.ts')
      setIsInteractive(false)
      const id = crypto.randomUUID()
      const project = getProjectDir(getOriginalCwd())
      const startup = await withPrintResumeSession(id, null, getSessionEnvDirPath)
      const resume = await withPrintResumeSession(id, project, getSessionEnvDirPath)
      const other = await withPrintResumeSession(id, project + '-other', getSessionEnvDirPath)
      const desktop = await runWithSessionIdContext(id, project, getSessionEnvDirPath,
        undefined, undefined, { executionEnvironment: 'desktop' })
      setIsInteractive(true)
      const interactive = await withPrintResumeSession(id, project, getSessionEnvDirPath)
      console.log(JSON.stringify({ startup, resume, interactive, other, desktop, id, project }))
    `], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      env: { PATH: process.env.PATH, HOME: root, MOSS_CONFIG_DIR: root, MOSS_HOME: root },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    expect({ code, err }).toEqual({ code: 0, err: '' })
    const { startup, resume, interactive, other, desktop, id, project } = JSON.parse(out.trim())
    expect(resume).toBe(startup)
    expect(interactive).toBe(startup)
    expect(other).toBe(join(project + '-other', id, 'env'))
    expect(desktop).toBe(join(project, id, 'env'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 15000)

test('resume hooks use the selected session without switching other tasks', async () => {
  const original = getSessionId()
  const ids = [randomUUID(), randomUUID()]
  await Promise.all(ids.map(async id => {
    await withPrintResumeSession(id, id, async () => {
      await Promise.resolve()
      expect(getSessionId()).toBe(asSessionId(id))
      expect(getSessionEngineDir()).toBe(id)
    })
    expect(getSessionId()).toBe(original)
  }))
  expect(() => withPrintResumeSession('../other', null, () => {})).toThrow()
  expect(getSessionId()).toBe(original)
})
