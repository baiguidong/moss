import { expect, spyOn, test } from 'bun:test'
import * as state from '../bootstrap/state.js'
import { executePreCompactHooks } from './hooks.js'
import * as config from './hooks/hooksConfigSnapshot.js'
import { checkPreCompactBlock, PreCompactBlock } from '../services/compact/preCompactBlock.js'

test('PreCompact bounds each instruction before joining hooks and displaying their output', async () => {
  const exact = 'a'.repeat(10_000)
  const prefix = 'b'.repeat(9_999)
  const messages = [' ' + exact + '\n', prefix + '🍎end', 'last']
  using registered = spyOn(state, 'getRegisteredHooks').mockReturnValue({
    PreCompact: [{ hooks: [...messages.map(systemMessage => ({
      type: 'callback' as const,
      callback: async () => ({ systemMessage }),
    })), { type: 'callback', callback: async () => ({ decision: 'block', systemMessage: 'blocked' }) }] }],
  })
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({})
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const result = await executePreCompactHooks({ trigger: 'manual', customInstructions: null })
  expect(result.blockedBy).toBe('[callback]: blocked')
  const clipped = prefix + '\n\n[PreCompact hook [callback] output cut: 10004 characters is over the 10000-character limit]'
  expect(result.newCustomInstructions).toBe([exact, clipped, 'last'].join('\n\n'))
  expect(result.userDisplayMessage).toBe([
    ...[exact, clipped, 'last'].map(text => 'PreCompact [callback] completed successfully: ' + text),
    'PreCompact [callback] failed: blocked',
  ].join('\n'))
})

test('a blocked auto compact preserves the callback reason and issues one warning', async () => {
  using registered = spyOn(state, 'getRegisteredHooks').mockReturnValue({
    PreCompact: [{ hooks: [{
      type: 'callback' as const,
      callback: async () => ({ decision: 'block' as const, reason: 'not ready' }),
    }] }],
  })
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({})
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const result = await executePreCompactHooks({ trigger: 'auto', customInstructions: null })
  expect(result.blockedBy).toBe('[callback]: not ready')
  const warnings: string[] = []
  expect(() => checkPreCompactBlock(result, {
    addNotification: notification => warnings.push(notification.key),
  })).toThrow(PreCompactBlock)
  expect(warnings).toEqual(['compaction-blocked-by-hook'])
  expect(() => checkPreCompactBlock({}, {})).not.toThrow()
})
