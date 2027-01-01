import { expect, test } from 'bun:test'
import { getEffortNotificationText } from '../../components/EffortIndicator.js'
import { showCurrentEffort } from './effort.js'

test('automatic overrides do not report an effort that was never sent', () => {
  const model = 'claude-sonnet-4-6'
  const saved = process.env.CLAUDE_CODE_EFFORT_LEVEL
  try {
    for (const value of ['auto', 'unset', 'AUTO']) {
      process.env.CLAUDE_CODE_EFFORT_LEVEL = value
      expect(showCurrentEffort('low', model).message).toBe('Effort level: auto')
      expect(getEffortNotificationText('low', model)).toBeUndefined()
    }
    process.env.CLAUDE_CODE_EFFORT_LEVEL = 'high'
    expect(showCurrentEffort('low', model).message).toContain('level: high')
    expect(getEffortNotificationText('low', model)).toContain('高强度')
  } finally {
    if (saved === undefined) delete process.env.CLAUDE_CODE_EFFORT_LEVEL
    else process.env.CLAUDE_CODE_EFFORT_LEVEL = saved
  }
})
