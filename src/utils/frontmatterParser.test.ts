import { expect, test } from 'bun:test'
import { parseFrontmatter, splitPathInFrontmatter } from './frontmatterParser.js'

test('path expansion bounds nested scans and large intermediate strings', () => {
  for (const pattern of [
    '{a,b}'.repeat(64),
    '{'.repeat(10000) + 'x' + '}'.repeat(10000),
    'p'.repeat(10000) + '{a,b}'.repeat(9),
  ]) {
    expect(splitPathInFrontmatter(pattern)).toEqual([pattern])
  }
})

test('path expansion falls back to the literal pattern beyond 1000 alternatives', () => {
  const names = Array.from({ length: 1000 }, (_, i) => 'file' + i)
  expect(splitPathInFrontmatter('{' + names.join(',') + '}')).toEqual(names)
  const overflow = '{' + names.join(',') + ',extra}'
  expect(splitPathInFrontmatter(overflow)).toHaveLength(1)
  expect(splitPathInFrontmatter([overflow, 'x.{ts,js}'])).toEqual([overflow, 'x.ts', 'x.js'])
  expect(splitPathInFrontmatter('{a,b}'.repeat(9))).toHaveLength(512)
  const product = '{a,b}'.repeat(10)
  expect(splitPathInFrontmatter(product + ',docs')).toEqual([product, 'docs'])
})

test('path expansion respects nested alternatives and independent suffixes', () => {
  expect(splitPathInFrontmatter('src/{a,b/{c,d}}/*.ts')).toEqual([
    'src/a/*.ts', 'src/b/c/*.ts', 'src/b/d/*.ts',
  ])
  expect(splitPathInFrontmatter(['{{a,b}, c}/x.{ts,js}, test', 'docs'])).toEqual([
    'a/x.ts', 'a/x.js', 'b/x.ts', 'b/x.js', 'c/x.ts', 'c/x.js', 'test', 'docs',
  ])
  expect(splitPathInFrontmatter('a/{b,{c,d}')).toEqual(['a/{b,{c,d}'])
})

const markdown = '---\nname: sample\ndescription: Example\n---\nBody\uFEFFtext\n'

test('recognizes a single UTF-8 BOM before Markdown frontmatter', () => {
  for (const newline of ['\n', '\r\n']) {
    const source = markdown.replaceAll('\n', newline)
    expect(parseFrontmatter('\uFEFF' + source)).toEqual({
      frontmatter: { name: 'sample', description: 'Example' },
      content: 'Body\uFEFFtext' + newline,
    })
  }
})

test('recovers unquoted colons and globs in CRLF headers without changing the body', () => {
  const body = 'First\r\nSecond\n'
  for (const newline of ['\n', '\r\n']) {
    const header = ['---', 'name: example', 'description: Check: files', 'paths: **/*.{ts,tsx}', '---', ''].join(newline)
    expect(parseFrontmatter(header + body)).toEqual({
      frontmatter: { name: 'example', description: 'Check: files', paths: '**/*.{ts,tsx}' },
      content: body,
    })
  }
})

test('leaves Markdown without a valid opening delimiter untouched', () => {
  for (const source of [' ' + markdown, '\uFEFF\uFEFF' + markdown, '\uFEFFbody']) {
    expect(parseFrontmatter(source)).toEqual({ frontmatter: {}, content: source })
  }
})
