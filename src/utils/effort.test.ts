import { expect, test } from 'bun:test'
import { getSessionEffortConfiguration } from './effort.js'

test('max is available for unrecognized and future model IDs without changing legacy mappings', () => {
  const saved = { ...process.env }
  try {
    delete process.env.CLAUDE_CODE_EFFORT_LEVEL
    delete process.env.CLAUDE_CODE_ALWAYS_ENABLE_EFFORT
    process.env.MOSS_MODEL_BASE_URL = 'http://127.0.0.1:1'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:1'
    process.env.ANTHROPIC_DEFAULT_OPUS_MODEL = 'pinned-test-route'
    process.env.ANTHROPIC_DEFAULT_OPUS_MODEL_SUPPORTED_CAPABILITIES = 'effort'
    for (const model of ['custom-new-486', 'claude-opus-9-8', 'vendor/claude-opus-4.8']) {
      const config = getSessionEffortConfiguration(model, 'max')
      expect(config.levels).toContain('max')
      expect(config.applied).toBe('max')
    }
    expect(getSessionEffortConfiguration('claude-haiku-4-5', 'max').levels).toEqual([])
    expect(getSessionEffortConfiguration('gpt-5.5', 'max').applied).toBe('xhigh')
    expect(getSessionEffortConfiguration('pinned-test-route', 'max').applied).toBe('high')
  } finally {
    for (const key of ['CLAUDE_CODE_EFFORT_LEVEL', 'CLAUDE_CODE_ALWAYS_ENABLE_EFFORT',
      'MOSS_MODEL_BASE_URL', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_DEFAULT_OPUS_MODEL',
      'ANTHROPIC_DEFAULT_OPUS_MODEL_SUPPORTED_CAPABILITIES']) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
})
