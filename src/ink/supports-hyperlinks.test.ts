import { expect, test } from 'bun:test'
import { supportsHyperlinks } from './supports-hyperlinks.js'

test('FORCE_HYPERLINK overrides detected terminal support', () => {
  expect(
    supportsHyperlinks({ env: { FORCE_HYPERLINK: '1' }, stdoutSupported: false }),
  ).toBe(true)
  expect(
    supportsHyperlinks({ env: { FORCE_HYPERLINK: '0' }, stdoutSupported: true }),
  ).toBe(false)
})
