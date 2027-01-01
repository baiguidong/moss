import { expect, test } from 'bun:test'
import { builtInCommandNames } from './commands.js'

test('vim mode is configured through /config instead of a /vim command', () => {
  expect(builtInCommandNames()).not.toContain('vim')
  expect(builtInCommandNames()).toContain('config')
})
