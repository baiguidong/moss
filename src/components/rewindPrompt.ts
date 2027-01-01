import type { MessageParam } from '@anthropic-ai/sdk/resources/index.mjs'

export function rewindPrompt(message: { message: MessageParam; imagePasteIds?: readonly number[] }): string {
  const { content } = message.message
  if (typeof content === 'string') return content.trim()
  // Pasted images follow the original input, which already contains their
  // numbered references in the order the user typed them.
  let text: string | undefined
  for (let i = content.length - 1; i >= 0; i--) {
    const block = content[i]!
    if (block.type === 'text') {
      text = block.text.trim()
      break
    }
  }
  if (text) return text
  const images = content.filter(block => block.type === 'image')
  if (!images.length) return text ?? '(no prompt)'
  return images.map((_, index) => {
    const id = message.imagePasteIds?.[index]
    return id === undefined ? '[Image]' : `[Image #${id}]`
  }).join(' ')
}
