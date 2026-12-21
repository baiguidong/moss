import { expect, test } from 'bun:test'
import { truncateMcpDescription } from './client.js'

test('MCP descriptions preserve complete UTF-16 pairs at the limit', () => {
  const full = 'a'.repeat(4094) + '\u{1f642}'
  expect(truncateMcpDescription(full)).toBe(full)
  expect(truncateMcpDescription(full + 'b')).toBe(full + '… [truncated]')
  expect(truncateMcpDescription('a' + full)).toBe('a'.repeat(4095) + '… [truncated]')
})
