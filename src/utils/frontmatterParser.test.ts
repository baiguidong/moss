import { expect, test } from 'bun:test'
import { parseFrontmatter } from './frontmatterParser.js'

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

test('leaves Markdown without a valid opening delimiter untouched', () => {
  for (const source of [' ' + markdown, '\uFEFF\uFEFF' + markdown, '\uFEFFbody']) {
    expect(parseFrontmatter(source)).toEqual({ frontmatter: {}, content: source })
  }
})
