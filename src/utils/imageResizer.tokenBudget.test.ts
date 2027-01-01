import { describe, expect, it } from 'bun:test'
import sharp from 'sharp'
import { maybeResizeAndDownsampleImageBlock } from './imageResizer.js'

describe('image input token budget', () => {
  it('compresses pasted image blocks using the Read token budget when requested', async () => {
    const source = await sharp({
      create: { width: 1200, height: 1200, channels: 3, background: { r: 80, g: 140, b: 210 } },
    }).png().toBuffer()
    const result = await maybeResizeAndDownsampleImageBlock({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: source.toString('base64') },
    }, { maxTokens: 500 })
    expect(Math.ceil(result.block.source.type === 'base64' ? result.block.source.data.length * 0.125 : 0)).toBeLessThanOrEqual(500)
  })
})
