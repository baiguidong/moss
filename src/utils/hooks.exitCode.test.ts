import { expect, spyOn, test } from 'bun:test'
import * as state from '../bootstrap/state.js'
import type { ToolUseContext } from '../Tool.js'
import { executePreToolHooks } from './hooks.js'
import * as config from './hooks/hooksConfigSnapshot.js'

async function preTool(stdout: string, status: number, extra: string[] = []) {
  const commands = [`echo '${stdout}'; echo blocked-marker >&2; exit ${status}`, ...extra]
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
    PreToolUse: [{ matcher: 'Read', hooks: commands.map(command => ({ type: 'command' as const, command })) }],
  })
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  const results = []
  for await (const result of executePreToolHooks('Read', 'call', {}, context)) results.push(result)
  return results
}

test('exit 2 blocks even with an allow, additional context or invalid JSON', async () => {
  const allow = '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","additionalContext":"note"}}'
  for (const stdout of [allow, '{"continue":"invalid"}', '{broken}', 'plain']) {
    const results = await preTool(stdout, 2)
    expect(results.find(r => r.blockingError)?.blockingError?.blockingError).toContain('blocked-marker')
    expect(results.some(r => r.permissionBehavior === 'allow')).toBe(false)
    if (stdout === allow) expect(results.flatMap(r => r.additionalContexts ?? [])).toEqual(['note'])
  }
  const concurrent = await preTool('{}', 2, [`sleep 0.1; echo '${allow}'`])
  expect(concurrent.some(r => r.blockingError)).toBe(true)
  expect(concurrent.some(r => r.permissionBehavior === 'allow')).toBe(false)
  expect((await preTool(allow, 0)).some(r => r.permissionBehavior === 'allow')).toBe(true)
  expect((await preTool('{"continue":"invalid"}', 0)).some(r => r.blockingError)).toBe(false)
})

test('exit 2 keeps the explicit deny reason', async () => {
  const result = await preTool('{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"specific"}}', 2)
  expect(result.find(r => r.blockingError)?.blockingError?.blockingError).toBe('specific')
})

test('malformed hook objects report a parse error while plain logs stay readable', async () => {
  for (const text of ['{bad}', '{bad}\n{}', '{"systemMessage":"note"}\n{}']) {
    const results = await preTool(text, 0)
    const attachment = results.flatMap(r =>
      r.message?.type === 'attachment' ? [r.message.attachment] : [],
    ).find(a => a.type === 'hook_non_blocking_error')
    if (attachment?.type !== 'hook_non_blocking_error') throw Error('Missing parse error')
    expect(attachment.stderr).toContain('not valid JSON')
    expect(results.some(r => r.blockingError)).toBe(false)
  }
  for (const text of ['plain', '{open', '{"info":"a"}\n\n{"other":1}']) {
    const results = await preTool(text, 0)
    expect(results.some(r => r.message?.type === 'attachment' && r.message.attachment.type === 'hook_success')).toBe(true)
  }
})
