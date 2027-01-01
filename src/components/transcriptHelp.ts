export function transcriptHelpLines(rows: number, columns: number, shortcut: string) {
  const lines = [
    [`q/${shortcut} to exit`, 'g/G to go to top/bottom', 'v to open in editor'],
    ['? to close', '/ to search'],
    ['↑/↓/j/k to scroll', 'n/N to cycle matches'],
    ['ctrl+u/d to move half a page', 'ctrl+b/f to move a page'],
  ]

  // Keep the exit binding visible even when only one footer row fits.
  return lines.slice(0, Math.max(1, rows - 6)).map(([first, ...rest]) => {
    let line = first!
    for (const item of rest) {
      const expanded = line.padEnd(Math.max(32, line.length + 3)) + item
      if (expanded.length > columns - 4) break
      line = expanded
    }
    return line
  })
}
