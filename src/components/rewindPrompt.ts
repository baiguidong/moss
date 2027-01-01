import type { UserMessage } from '../types/message.js'

export function rewindPrompt(message: Pick<UserMessage, 'message' | 'imagePasteIds'>): string {
  const { content } = message.message
  if (typeof content === 'string') return content.trim()
  // Pasted images follow the original input, which already contains their
  // numbered references in the order the user typed them.
  const text = content.findLast(block => block.type === 'text')?.text.trim()
  if (text) return text
  const images = content.filter(block => block.type === 'image')
  if (!images.length) return text ?? '(no prompt)'
  return images.map((_, index) => {
    const id = message.imagePasteIds?.[index]
    return id === undefined ? '[Image]' : `[Image #${id}]`
  }).join(' ')
}
