import { expect, test } from 'bun:test'
import { processUserInput, type ProcessUserInputContext } from './processUserInput.js'

test('non-interactive whitespace gets a local warning before attachments and prompt hooks', async () => {
  const context = {
    options: { isNonInteractiveSession: true },
    getAppState: () => ({ sessionHooks: new Map(), toolPermissionContext: { mode: 'default' } }),
  } as unknown as ProcessUserInputContext
  const result = await processUserInput({
    input: ' \t\n\u3000', mode: 'prompt', context, setToolJSX: () => {},
  })
  expect(result.shouldQuery).toBe(false)
  expect(result.resultText).toContain('only whitespace')
  expect(result.messages).toHaveLength(1)
  expect(result.messages[0]).toMatchObject({ type: 'system', content: result.resultText })
})
