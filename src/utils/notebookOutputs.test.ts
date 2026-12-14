import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mapNotebookCellsToToolResult, readNotebook } from './notebook.js'

async function readOutputs(outputs: unknown[]) {
  const dir = await mkdtemp(join(tmpdir(), 'moss-notebook-output-'))
  const file = join(dir, 'example.ipynb')
  try {
    await writeFile(file, JSON.stringify({
      metadata: {}, cells: [{ cell_type: 'code', id: 'example', source: 'example()', outputs }],
    }))
    const cells = await readNotebook(file)
    const block = mapNotebookCellsToToolResult(cells, 'read')
    if (!Array.isArray(block.content)) throw new Error('Expected notebook blocks')
    return { cells, blocks: block.content }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('unknown notebook outputs retain known output and add one notice per affected cell', async () => {
  const { blocks } = await readOutputs([
    { output_type: 'future' }, { output_type: 'stream', text: 'known' }, { output_type: 'vendor' },
  ])
  expect(blocks).toHaveLength(1)
  expect(blocks[0]).toMatchObject({
    type: 'text', text: '<cell id="example">example()</cell id="example">\n\nknown\n\nOutputs of an unknown type are not shown.',
  })
})

test('null output preserves adjacent results and errors render with or without a traceback', async () => {
  const { blocks } = await readOutputs([
    null, { output_type: 'error', ename: 'Error', evalue: 'first' },
    { output_type: 'error', ename: 'Error', evalue: 'second', traceback: ['one', 'two'] },
  ])
  expect(blocks[0]).toMatchObject({
    type: 'text', text: expect.stringContaining('Error: first\n\nError: second\none\ntwo\n\nOutputs of an unknown type are not shown.'),
  })
})

test('notebook image blocks use the signature, preserve the payload, and skip unrecognized data', async () => {
  for (const [hex, mime] of [
    ['ffd8ff00', 'image/jpeg'], ['89504e47', 'image/png'], ['474946383961', 'image/gif'],
    ['524946460000000057454250', 'image/webp'], ['474946387878', undefined], ['00000000', undefined],
  ] as const) {
    const payload = Buffer.from(hex, 'hex').toString('base64')
    const { blocks } = await readOutputs([{ output_type: 'display_data', data: { 'image/png': '\n' + payload } }])
    const images = blocks.filter(block => block.type === 'image')
    if (mime) expect(images).toMatchObject([{ source: { media_type: mime, data: payload } }])
    else expect(images).toHaveLength(0)
  }
})
