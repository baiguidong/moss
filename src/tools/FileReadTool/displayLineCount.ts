export function displayLineCount(file: {
  content: string
  numLines: number
  startLine: number
  totalLines: number
}): number {
  // A page can end in a real blank line. Only discount the final split at EOF.
  const atEnd = file.startLine + file.numLines - 1 === file.totalLines
  return atEnd && file.numLines > 1 && file.content.endsWith('\n')
    ? file.numLines - 1
    : file.numLines
}
