import { expect, test } from 'bun:test'
import { assertWritableText, textFileEncoding } from './textFileEncoding.js'

test('edits validate every UTF-8 byte and allow a literal replacement character', () => {
  const invalid = Buffer.concat([Buffer.alloc(8192, 65), Buffer.from([0xe9])])
  expect(() => assertWritableText(invalid, textFileEncoding(invalid))).toThrow('not valid UTF-8')
  const valid = Buffer.from('上海 �')
  expect(() => assertWritableText(valid, textFileEncoding(valid))).not.toThrow()
})
