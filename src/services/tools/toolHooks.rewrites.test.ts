import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod/v4'
import { validateRewrittenInput } from './validateRewrittenInput'

// Execute the actual resolver, isolating only its rule/permission dependencies.
const source = readFileSync(process.env.MOSS_TEST_TOOL_HOOKS_SOURCE ?? new URL('./toolHooks.ts', import.meta.url), 'utf8')
const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source.slice(
  source.indexOf('export async function resolveHookPermissionDecision('),
  source.indexOf('export async function* runPreToolUseHooks('),
).replace('export async function', 'async function') + '\nglobalThis.resolve = resolveHookPermissionDecision;')
function fixture(rule: (input: any) => any = () => null) {
  const scope: any = { structuredClone, isDeepStrictEqual, validateRewrittenInput, logForDebugging: () => {},
    checkRuleBasedPermissions: async (_tool: any, input: any) => rule(input) }
  runInNewContext(code, scope)
  const context: any = { abortController: new AbortController() }
  const tool: any = { name: 'fixture', inputSchema: z.strictObject({ path: z.string(), count: z.number().min(1).optional(), answers: z.record(z.string(), z.string()).optional() }),
    validateInput: async (input: any) => ({ result: input.path !== '/invalid', message: 'invalid path' }) }
  return { tool, context, run: (hook: any, permission: any, input = { path: '/original' }) => scope.resolve(hook, tool, input, context, permission, {}, 'id') }
}
test('plan approval echoes are not edits and real edits stay validated', async () => {
  const f = fixture()
  f.tool.name = 'ExitPlanMode'
  f.tool.inputSchema = z.strictObject({}).passthrough()
  const shown = { plan: 'preview', planFilePath: '/fixture/plan.md' }
  const approve = (updatedInput: unknown) => f.run(undefined,
    async () => ({ behavior: 'allow', updatedInput }), shown as never)
  for (const response of [undefined, {}, shown, { ...shown }]) {
    const result = await approve(response)
    expect(result.decision.updatedInput.plan).toBeUndefined()
    expect(result.input.plan).toBeUndefined()
  }
  expect((await approve({ ...shown, plan: 'edited' })).input.plan).toBe('edited')
  expect(shown.plan).toBe('preview')
  await expect(approve({ ...shown, plan: 1 })).rejects.toThrow()
  await expect(approve({ ...shown, extra: true })).rejects.toThrow()
})

test('hook rewrites are checked before permission approval, including value constraints', async () => {
  for (const input of [{ path: 5, extra: 1 }, { path: '/invalid' }]) {
    const f = fixture(); let approvals = 0
    await expect(f.run({ behavior: 'allow', updatedInput: input }, async () => { approvals++; return { behavior: 'allow' } })).rejects.toThrow('InputValidationError')
    expect(approvals).toBe(0)
  }
})
test('only hook answers drop unknown fields, including inside arrays', async () => {
  const f = fixture()
  f.tool.inputSchema = z.strictObject({
    path: z.string(),
    items: z.array(z.strictObject({ n: z.number() })),
    options: z.record(z.string(), z.string()),
  })
  const updatedInput = { path: '/ok', items: [{ n: 1, extra: true }], options: { keep: 'yes' }, extra: 1 }
  const expected = { path: '/ok', items: [{ n: 1 }], options: { keep: 'yes' } }
  const allow = { behavior: 'allow', updatedInput }
  const hook = { ...allow, decisionReason: { type: 'hook', hookName: 'PermissionRequest' } }
  expect((await f.run(allow, async () => allow)).input).toEqual(expected)
  expect((await f.run(undefined, async () => hook)).input).toEqual(expected)
  expect(updatedInput.items[0]?.extra).toBe(true)
  await expect(f.run(undefined, async () => allow)).rejects.toThrow('InputValidationError')
  await expect(f.run({ ...allow, updatedInput: { ...updatedInput, __ArtifactFoo: true } }, async () => allow)).rejects.toThrow('reserved')
})
test('a hook ask respects deny on the effective input without opening a prompt', async () => {
  const f = fixture(input => input.path === '/denied' ? { behavior: 'deny', message: 'blocked' } : null)
  const reports: unknown[] = []
  f.context.reportPermissionDenial = (...args: unknown[]) => reports.push(args)
  let prompts = 0
  const confirm = async () => { prompts++; return { behavior: 'allow' } }
  const hook = { behavior: 'ask', updatedInput: { path: '/denied' } }
  expect((await f.run(hook, confirm)).decision.behavior).toBe('deny')
  expect(prompts).toBe(0)
  expect(reports).toEqual([['fixture', 'id', hook.updatedInput]])
  expect((await f.run({ behavior: 'ask' }, confirm)).decision.behavior).toBe('allow')
  expect(prompts).toBe(1)
})

test('permission rewrites and in-place mutation cannot bypass final validation', async () => {
  for (const mutate of [false, true]) {
    const f = fixture()
    await expect(f.run(undefined, async (_tool: any, input: any) => {
      if (mutate) input.path = '/invalid'
      return { behavior: 'allow', ...(mutate ? {} : { updatedInput: { path: '/invalid' } }) }
    })).rejects.toThrow('invalid path')
  }
})
test('final arguments are checked against deny rules and newly applicable ask rules', async () => {
  const denied = fixture(input => input.path === '/denied' ? { behavior: 'deny', message: 'denied path' } : null)
  expect((await denied.run(undefined, async () => ({ behavior: 'allow', updatedInput: { path: '/denied' } }))).decision.behavior).toBe('deny')
  const asked = fixture(input => input.path !== '/original' ? { behavior: 'ask', message: 'confirm edited path' } : null)
  let calls = 0
  const result = await asked.run(undefined, async (_tool: any, input: any) => {
    calls++
    return { behavior: 'allow', updatedInput: calls === 1 ? { path: '/edited' } : input }
  })
  expect(calls).toBe(2); expect(result.input.path).toBe('/edited')
})
test('a second approval rewrite is rejected instead of looping or executing a different action', async () => {
  const f = fixture(() => ({ behavior: 'ask', message: 'confirm' })); let calls = 0
  const result = await f.run(undefined, async () => ({ behavior: 'allow', updatedInput: { path: `/edit-${++calls}` } }))
  expect(calls).toBe(2); expect(result.decision.behavior).toBe('deny')
})
test('valid collected answers survive, and reserved sed edits only enter through permission callbacks', async () => {
  const f = fixture(); f.tool.requiresUserInteraction = () => true
  const answers = { question: 'chosen' }
  const result = await f.run({ behavior: 'allow', updatedInput: { path: '/ok', answers } }, async () => { throw new Error('unnecessary prompt') })
  expect(result.input.answers).toEqual(answers)
  f.tool.name = 'Bash'; f.tool.requiresUserInteraction = () => false
  const input = { path: '/ok', _simulatedSedEdit: { filePath: '/ok', newContent: 'text' } }
  await expect(f.run({ behavior: 'allow', updatedInput: input }, async () => ({ behavior: 'allow' }))).rejects.toThrow('reserved')
  expect((await f.run(undefined, async () => ({ behavior: 'allow', updatedInput: input }))).input).toEqual(input)
})
test('cancel during permission preparation prevents an allowed result from reaching execution', async () => {
  const f = fixture()
  await expect(f.run(undefined, async () => { f.context.abortController.abort(new Error('stopped')); return { behavior: 'allow' } })).rejects.toThrow('stopped')
})
