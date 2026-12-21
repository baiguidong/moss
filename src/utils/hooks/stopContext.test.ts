import { expect, test } from 'bun:test'
import { SyncHookJSONOutputSchema } from '../../entrypoints/sdk/coreSchemas.js'
import { syncHookResponseSchema } from '../../types/hooks.js'

for (const event of ['Stop', 'SubagentStop']) {
  test(`${event} accepts feedback with or without an explicit stop decision`, () => {
    for (const schema of [syncHookResponseSchema(), SyncHookJSONOutputSchema()]) {
      const hookSpecificOutput = { hookEventName: event, additionalContext: 'check again' }
      for (const extra of [{}, { continue: false }, { decision: 'block', reason: 'blocked' }]) {
        const payload = { ...extra, hookSpecificOutput }
        expect(schema.safeParse(payload).success).toBe(true)
        expect(schema.parse(payload).hookSpecificOutput).toMatchObject(hookSpecificOutput)
      }
      expect(schema.safeParse({
        hookSpecificOutput: { ...hookSpecificOutput, additionalContext: 42 },
      }).success).toBe(false)
    }
  })
}
