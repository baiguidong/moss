import { expect, test } from 'bun:test'
import { anchorDotGlob, splitGrepGlobs } from './glob.js'

test('dot-relative patterns are rooted, including exclusions', () => {
  expect(anchorDotGlob('././src/*.ts')).toBe('/src/*.ts')
  expect(anchorDotGlob('!./*.js')).toBe('!/*.js')
  expect(anchorDotGlob('*.ts')).toBe('*.ts')
})

test('Grep splits comma and whitespace lists but preserves brace alternatives', () => {
  expect(splitGrepGlobs('*.{ts,tsx},*.js !./skip')).toEqual(['*.{ts,tsx}', '*.js', '!/skip'])
  expect(splitGrepGlobs('')).toEqual([])
})
