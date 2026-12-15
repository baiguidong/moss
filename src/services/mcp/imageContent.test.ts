import { expect, spyOn, test } from 'bun:test'
import * as storage from '../../utils/mcpOutputStorage.js'
import { transformResultContent } from './client.js'

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('unsupported MCP images are saved intact with a text reference', async () => {
  const save = spyOn(storage, 'persistBinaryContent').mockResolvedValue({
    filepath: '/results/saved.svg', size: svg.length, ext: 'svg',
  })
  try {
    const blocks = await transformResultContent({
      type: 'image', data: svg.toString('base64'), mimeType: 'image/svg+xml',
    }, 'local')
    expect(save).toHaveBeenCalledWith(svg, 'image/svg+xml', expect.any(String))
    expect(blocks).toMatchObject([{ type: 'text', text: expect.stringContaining('/results/saved.svg') }])
  } finally {
    save.mockRestore()
  }
})

test('valid image bytes take precedence over an unrecognized MIME label', async () => {
  const blocks = await transformResultContent({ type: 'image', data: png, mimeType: 'image/x-test' }, 'local')
  expect(blocks).toMatchObject([{ type: 'image', source: { media_type: 'image/png' } }])
})

test('unsupported bytes claiming to be PNG never become an invalid API image', async () => {
  const blocks = await transformResultContent({
    type: 'image', data: svg.toString('base64'), mimeType: 'image/png',
  }, 'local')
  expect(blocks).toMatchObject([{ type: 'text', text: expect.stringContaining('Image could not be processed') }])
})
