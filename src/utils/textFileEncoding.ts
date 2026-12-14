import { isUtf8 } from 'node:buffer'

export function textFileEncoding(bytes: Uint8Array): 'utf8' | 'utf16le' {
  return bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8'
}

export const invalidUtf8Message =
  'File is not valid UTF-8. It may use a legacy encoding such as Windows-1252, Shift-JIS or GBK. Nothing was written. Edit it in its original encoding, or ask before converting it to UTF-8.'

export function assertWritableText(bytes: Buffer, encoding: BufferEncoding, intent: 'edit' | 'write' = 'edit') {
  if (encoding === 'utf16le' && intent === 'edit' && bytes.length % 2 !== 0) {
    throw new Error('File starts with the UTF-16LE byte-order mark but has an odd number of bytes. Saving the edit would drop its last byte. Nothing was written.')
  }
  if (encoding === 'utf8' && !isUtf8(bytes)) throw new Error(invalidUtf8Message)
}
