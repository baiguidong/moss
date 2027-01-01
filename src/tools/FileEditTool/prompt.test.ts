import { expect, test } from 'bun:test'
import { getEditToolDescription } from './prompt.js'

test('edit prompt recommends short unique old_string anchors', () => {
  const description = getEditToolDescription()
  expect(description).toContain('Use the smallest old_string that\'s clearly unique')
  expect(description).toContain('usually 2-4 adjacent lines is sufficient')
  expect(description).toContain('Avoid including 10+ lines of context')
})
