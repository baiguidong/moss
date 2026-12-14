export function firstReadPage(text: string, tokens: number, cap: number) {
  const lines = text.split('\n')
  const charsPerToken = Math.max(0.5, text.length / Math.max(1, tokens))
  let count = Math.max(1, Math.min(lines.length, Math.floor(lines.length * cap / tokens * 0.85)))
  let content = lines.slice(0, count).join('\n')
  for (let i = 0; i < 6 && count > 1 && content.length / charsPerToken > cap; i++) {
    count = Math.max(1, Math.floor(count * 0.7))
    content = lines.slice(0, count).join('\n')
  }
  if (content.length / charsPerToken <= cap && content.trim()) {
    return { content, count, byCharacters: false }
  }
  const length = Math.max(1, Math.floor(cap * charsPerToken * 0.85))
  content = text.slice(0, length)
  // The published size and cutoff use UTF-16 code units, including for emoji.
  if (/[\uD800-\uDBFF]$/.test(content)) content = content.slice(0, -1)
  return { content, count: content.split('\n').length, byCharacters: true }
}
