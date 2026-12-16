import { expect, test } from 'bun:test'
import { PostToolUseHookInputSchema, PostToolUseFailureHookInputSchema } from '../entrypoints/sdk/coreSchemas.js'

test('post-tool hook schemas preserve zero duration and accept callers without timings', () => {
  const base = {
    session_id: 's', transcript_path: '/session', cwd: '/',
    tool_name: 'Read', tool_input: {}, tool_use_id: 'call',
  }
  for (const [schema, event] of [
    [PostToolUseHookInputSchema(), { hook_event_name: 'PostToolUse', tool_response: {} }],
    [PostToolUseFailureHookInputSchema(), { hook_event_name: 'PostToolUseFailure', error: 'missing' }],
  ] as const) {
    const input = { ...base, ...event }
    expect(schema.parse(input)).not.toHaveProperty('duration_ms')
    expect(schema.parse({ ...input, duration_ms: 0 }).duration_ms).toBe(0)
    expect(schema.parse({ ...input, duration_ms: 47 }).duration_ms).toBe(47)
  }
})
