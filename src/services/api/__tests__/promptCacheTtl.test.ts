import { expect, spyOn, test } from 'bun:test'
import * as settings from '../../../utils/settings/settings.js'
import { SettingsSchema } from '../../../utils/settings/types.js'
import { getCacheControl } from '../claude.js'

test('main, subagent and message cache lifetimes follow explicit precedence', () => {
  const keys = ['FORCE_PROMPT_CACHING_5M', 'ENABLE_PROMPT_CACHING_1H',
    'CLAUDE_CODE_PROMPT_CACHE_TTL', 'CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL',
    'CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL']
  const saved = keys.map(key => process.env[key])
  const ttl = (querySource: string, message = false) =>
    getCacheControl({ querySource, message }).ttl ?? '5m'
  const config = SettingsSchema().parse({ promptCacheTtl: '1h', subagentPromptCacheTtl: '5m' })
  using initial = spyOn(settings, 'getInitialSettings').mockReturnValue(config)
  try {
    for (const key of keys) delete process.env[key]
    process.env.ENABLE_PROMPT_CACHING_1H = '1'
    for (const source of ['sdk', 'repl_main_thread', 'auto_mode', 'memdir_relevance']) {
      expect(ttl(source)).toBe('1h')
    }
    expect(ttl('agent:custom')).toBe('5m')
    process.env.CLAUDE_CODE_PROMPT_CACHE_TTL = '5m'
    process.env.CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL = '1h'
    expect(ttl('sdk')).toBe('5m')
    expect(ttl('agent:custom')).toBe('1h')
    process.env.CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL = '5m'
    expect(ttl('agent:custom', true)).toBe('5m')
    expect(ttl('agent:custom')).toBe('1h')
    process.env.FORCE_PROMPT_CACHING_5M = '1'
    expect(ttl('agent:custom')).toBe('5m')
    initial.mockReturnValue(SettingsSchema().parse({ promptCacheTtl: 'invalid', subagentPromptCacheTtl: '5m' }))
    for (const key of keys) delete process.env[key]
    process.env.ENABLE_PROMPT_CACHING_1H = '1'
    expect(ttl('sdk')).toBe('1h')
    expect(ttl('agent:custom')).toBe('5m')
  } finally {
    keys.forEach((key, i) => {
      if (saved[i] === undefined) delete process.env[key]
      else process.env[key] = saved[i]
    })
  }
})
