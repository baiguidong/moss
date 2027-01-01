import { expect, test } from 'bun:test'
import { nestedChildProgress, shouldForwardChildMessage } from './childProgress'

function message(type: string, block: string) {
  return { type, message: { content: [{ type: block }] } }
}

test('only assistant text is opt-in, with tool events always forwarded', () => {
  expect(shouldForwardChildMessage(message('assistant', 'text'))).toBe(false)
  expect(shouldForwardChildMessage(message('assistant', 'text'), true)).toBe(true)
  for (const forward of [false, true]) {
    expect(shouldForwardChildMessage(message('assistant', 'tool_use'), forward)).toBe(true)
    expect(shouldForwardChildMessage(message('user', 'tool_result'), forward)).toBe(true)
    expect(shouldForwardChildMessage(message('user', 'text'), forward)).toBe(false)
    expect(shouldForwardChildMessage(message('assistant', 'thinking'), forward)).toBe(false)
    expect(shouldForwardChildMessage(message('assistant', 'redacted_thinking'), forward)).toBe(false)
  }
})

test('nested skill and agent events keep the immediate parent without relaying other progress', () => {
  for (const type of ['skill_progress', 'agent_progress', 'bash_progress', 'hook_progress']) {
    const progress = { data: { type }, toolUseID: 'inner', parentToolUseID: 'parent' }
    const result = nestedChildProgress({ type: 'progress', ...progress } as Parameters<typeof nestedChildProgress>[0])
    expect(result).toEqual(['skill_progress', 'agent_progress'].includes(type) ? progress : undefined)
  }
})
