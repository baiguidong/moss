import { expect, test } from 'bun:test'
import { hookJSONOutputSchema } from '../../types/hooks.js'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('PreToolUse accepts the defer permission decision', () => {
  const parsed = hookJSONOutputSchema().safeParse({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'defer',
      permissionDecisionReason: 'wait for resume',
    },
  })
  expect(parsed.success).toBe(true)
})

test('PreToolUse JSON output is converted to a defer signal', () => {
  const source = readFileSync(new URL('../../utils/hooks.ts', import.meta.url), 'utf8')
  const start = source.indexOf('function processHookJSONOutput(')
  const end = source.indexOf('\nexport function shouldBlockHookFailure(')
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    source.slice(start, end) + '\nglobalThis.process = processHookJSONOutput;',
  )
  const scope: any = { jsonStringify: JSON.stringify, createAttachmentMessage: () => ({ type: 'attachment' }), logForDebugging: () => {} }
  runInNewContext(code, scope)
  const result = scope.process({
    json: { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'defer' } },
    command: 'hook-command', hookName: 'PreToolUse:Bash', toolUseID: 'tool-use-id',
    hookEvent: 'PreToolUse', expectedHookEvent: 'PreToolUse',
  })
  expect(result.permissionBehavior).toBe('defer')
})
