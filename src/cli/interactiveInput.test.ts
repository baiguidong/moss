import { expect, test } from 'bun:test'
import { interactiveInputError } from './interactiveInput.js'

test('Windows interactive sessions explain how to use redirected input', () => {
  for (const tty of [undefined, false]) {
    const message = interactiveInputError('win32', true, tty)
    expect(message).toContain('stdin')
    expect(message).toContain('moss -p')
  }
})

test('terminal input, print mode and Unix terminal fallback remain available', () => {
  expect(interactiveInputError('win32', true, true)).toBeUndefined()
  expect(interactiveInputError('win32', false, undefined)).toBeUndefined()
  expect(interactiveInputError('linux', true, false)).toBeUndefined()
  expect(interactiveInputError('darwin', true, undefined)).toBeUndefined()
})
