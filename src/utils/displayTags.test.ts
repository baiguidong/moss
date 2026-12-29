import { expect, test } from 'bun:test'
import { stripMemoryTags } from './displayTags.js'

test('remove memory wrappers without removing the answer or unrelated markup', () => {
  expect(stripMemoryTags('before<ccmemory id="1">answer</CCMEMORY>after')).toBe('beforeanswerafter')
  expect(stripMemoryTags('ok</ccmemory>  ')).toBe('ok  ')
  expect(stripMemoryTags('one</ccmemory >two</ccmemory>')).toBe('onetwo')
  expect(stripMemoryTags('<ccmemoryX>ok</ccmemoryX>')).toBe('<ccmemoryX>ok</ccmemoryX>')
  expect(stripMemoryTags('hello</ccmemory:foo>')).toBe('hello</ccmemory:foo>')
})
