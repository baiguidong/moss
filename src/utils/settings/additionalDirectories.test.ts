import { expect, test } from 'bun:test'
import { PermissionsSchema } from './types.js'

test('ignore only directories containing a null byte without changing other permissions', () => {
  const input = {
    additionalDirectories: ['./allowed', 'bad\0path', '../also-allowed'],
    deny: ['Bash(printf *)'],
  }
  const parsed = PermissionsSchema().parse(input)
  expect(parsed.additionalDirectories).toEqual(['./allowed', '../also-allowed'])
  expect(parsed.deny).toEqual(input.deny)
  expect(input.additionalDirectories).toHaveLength(3)
  expect(PermissionsSchema().parse({ additionalDirectories: ['\0'] }).additionalDirectories).toEqual([])
  expect(PermissionsSchema().parse({})).not.toHaveProperty('additionalDirectories')
})
