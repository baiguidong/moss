import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { syncHookResponseSchema } from '../../types/hooks.js'
import { z } from 'zod/v4'
import { validateRewrittenOutput } from './validateRewrittenOutput.js'

test('built-in rewrites require the output shape and retain extra fields', () => {
  const tool = { outputSchema: z.object({ stdout: z.string(), interrupted: z.boolean() }) }
  const original = { stdout: 'original', interrupted: false }
  const replacement = { stdout: 'changed', interrupted: false, extra: 1 }
  expect(validateRewrittenOutput(tool, original, replacement)).toBe(replacement)
  for (const value of [null, false, '', { stdout: 'changed' }, { ...replacement, interrupted: 'false' }]) {
    expect(validateRewrittenOutput(tool, original, value)).toBe(original)
  }
  expect(validateRewrittenOutput({}, original, replacement)).toBe(original)
  expect(validateRewrittenOutput({ outputSchema: z.boolean() }, true, false)).toBe(false)
})

test('PostToolUse accepts updatedToolOutput for any tool output value', () => {
  for (const updatedToolOutput of [null, false, '', { rewritten: true }]) {
    const parsed = syncHookResponseSchema().safeParse({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        updatedToolOutput,
      },
    })
    expect(parsed.success).toBe(true)
  }
})

test('PostToolUse replaces output for built-in tools, including falsy values', async () => {
  const source = readFileSync(
    new URL('./toolHooks.ts', import.meta.url),
    'utf8',
  )
  const start = source.indexOf('export async function* runPostToolUseHooks')
  const end = source.indexOf('export async function* runPostToolUseFailureHooks')
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    source
      .slice(start, end)
      .replace('export async function*', 'async function*') +
      '\nglobalThis.run = runPostToolUseHooks;',
  )

  async function* executePostToolHooks() {
    yield { updatedToolOutput: null, updatedMCPToolOutput: 'ignored' }
    yield { updatedMCPToolOutput: false }
    yield { updatedMCPToolOutput: 'legacy' }
  }

  const scope: any = {
    executePostToolHooks,
    isMcpTool: (tool: { isMcp?: boolean }) => tool.isMcp,
    createAttachmentMessage: () => ({ type: 'attachment' }),
    formatError: String,
    logError: () => {},
    logEvent: () => {},
    sanitizeToolNameForAnalytics: (name: string) => name,
  }
  runInNewContext(code, scope)

  const context: any = {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: { mode: 'default' } }),
  }
  const result: any[] = []
  for await (const update of scope.run(
    context,
    { name: 'Bash' },
    'tool-use-id',
    'message-id',
    {},
    { original: true },
    undefined,
    undefined,
    undefined,
  )) {
    result.push(update)
  }
  expect(result).toEqual([{ updatedToolOutput: null }])
  const mcp = []
  for await (const update of scope.run(
    context, { name: 'mcp__local__probe', isMcp: true }, 'tool-use-id',
    'message-id', {}, {}, undefined, undefined, undefined,
  )) mcp.push(update)
  expect(mcp).toEqual([{ updatedToolOutput: null }, { updatedToolOutput: 'legacy' }])
})
