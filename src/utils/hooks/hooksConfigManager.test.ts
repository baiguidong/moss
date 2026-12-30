import { expect, test } from 'bun:test'
import { getSessionId } from '../../bootstrap/state.js'
import type { AppState } from '../../state/AppState.js'
import { groupHooksByEventAndMatcher } from './hooksConfigManager.js'

test('the hooks menu groups object property names as literal matchers', () => {
  const matchers = ['constructor', '__proto__', 'Read', '__proto__']
  const PreToolUse = matchers.map(matcher => ({
    matcher,
    hooks: [{ hook: { type: 'command', command: 'echo fixture' } }],
  }))
  const state = {
    sessionHooks: new Map([[getSessionId(), { hooks: { PreToolUse } }]]),
  } as AppState
  const groups = groupHooksByEventAndMatcher(state, ['Read']).PreToolUse
  for (const name of new Set(matchers)) {
    expect(groups[name]?.filter(hook => hook.source === 'sessionHook'))
      .toHaveLength(name === '__proto__' ? 2 : 1)
  }
})
