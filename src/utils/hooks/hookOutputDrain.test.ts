import { expect, test } from 'bun:test'
import { PassThrough } from 'node:stream'
import { canUseIncompleteDocument, incompleteHookError, observeHookStreams } from './hookOutputDrain.js'

test('hook output distinguishes normal EOF and a stream closed without EOF', async () => {
  for (const closedEarly of [false, true]) {
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    const output = observeHookStreams(stdout, stderr)
    stdout.resume()
    stderr.resume()
    const drained = output.drain()
    stdout.end('last line')
    if (closedEarly) stderr.destroy()
    else stderr.end()
    expect(await drained).toEqual({ stdioIncomplete: closedEarly, closedWithoutEnd: closedEarly })
  }
})

test('quiet inherited pipes may return ordinary text, but cannot supply an unfinished document', () => {
  expect(incompleteHookError('notes', undefined, 'UserPromptSubmit', 0)).toBeUndefined()
  expect(incompleteHookError('  {"systemMessage":', undefined, 'UserPromptSubmit', 0)).toContain('never completed')
  expect(incompleteHookError('notes', undefined, 'PreCompact', 0, true)).toContain('before end-of-stream')
  expect(incompleteHookError('notes', undefined, 'PreCompact', 2, true)).toBeUndefined()
  const note = { hookSpecificOutput: { hookEventName: 'UserPromptSubmit' as const, additionalContext: 'notes' } }
  expect(canUseIncompleteDocument(note, 'UserPromptSubmit', 0)).toBe(true)
  expect(canUseIncompleteDocument(note, 'UserPromptSubmit', 1)).toBe(false)
  expect(canUseIncompleteDocument({ decision: 'block' }, 'Stop', 0)).toBe(false)
  expect(canUseIncompleteDocument({ decision: 'block' }, 'PreToolUse', 0)).toBe(true)
  expect(incompleteHookError('{}', { decision: 'approve' }, 'PreToolUse', 0)).toContain('suspect capture')
})
