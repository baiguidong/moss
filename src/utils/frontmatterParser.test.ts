import { expect, test } from 'bun:test'
import { parseFrontmatter, splitPathInFrontmatter } from './frontmatterParser.js'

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
