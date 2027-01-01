import { expect, test } from 'bun:test'
import { DEFAULT_BINDINGS } from './defaultBindings.js'

test('confirmation keeps the interrupt and exit keys available for double-press cancellation', () => {
  const confirmation = DEFAULT_BINDINGS.find(block => block.context === 'Confirmation')!.bindings
  expect(confirmation['ctrl+c']).toBeUndefined()
  expect(confirmation['ctrl+d']).toBeUndefined()
  expect(confirmation['meta+d']).toBe('permission:toggleDebug')
})
