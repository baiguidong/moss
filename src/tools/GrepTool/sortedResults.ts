import { resolve } from 'node:path'
import { toRelativePath } from '../../utils/path.js'

// rg --null terminates each filename with NUL, including filenames containing
// colons or newlines. Numbered content records then start with N: or N-.
export function sortedGrepResults(stdout: string, root: string, count: boolean, showNumbers: boolean): string[] {
  const groups = new Map<string, Array<string | null>>()
  let lastPath: string | undefined
  let separateFiles = false
  const notice = /([^\0]*?): (?:binary file matches|WARNING: stopped searching binary file after match) (\(found "\\0" byte around offset \d+\))\r?(?:\n|$)/y
  let offset = 0
  while (offset < stdout.length) {
    const separator = stdout.startsWith('--\n', offset) || stdout.startsWith('--\r\n', offset)
    if (separator) offset = stdout.indexOf('\n', offset) + 1
    // With a NUL late in a file rg may print an unnumbered binary notice
    // after its text matches, using a colon even with --null.
    notice.lastIndex = offset
    const binary = notice.exec(stdout)
    const nul = binary ? -1 : stdout.indexOf('\0', offset)
    if (!binary && nul < 0) throw new Error('Incomplete ripgrep filename record')
    const file = binary ? binary[1]! : stdout.slice(offset, nul)
    const newline = binary ? -1 : stdout.indexOf('\n', nul + 1)
    const value = binary ? 'binary file matches ' + binary[2] : stdout.slice(nul + 1, newline < 0 ? stdout.length : newline).replace(/\r$/, '')
    offset = binary ? notice.lastIndex : newline < 0 ? stdout.length : newline + 1
    let group = groups.get(file)
    if (!group) {
      group = []
      groups.set(file, group)
    }
    if (separator && file === lastPath) group.push(null)
    if (separator && file !== lastPath) separateFiles = true
    lastPath = file
    if (count || binary) {
      group.push(':' + value)
    } else {
      const prefix = /^(\d+)([:-])/.exec(value)
      if (!prefix) throw new Error('Incomplete ripgrep line number record')
      group.push(prefix[2] + (showNumbers ? value : value.slice(prefix[0].length)))
    }
  }

  const result: string[] = []
  for (const file of [...groups.keys()].sort()) {
    if (separateFiles && result.length) result.push('--')
    const name = toRelativePath(resolve(root, file))
    for (const line of groups.get(file)!) result.push(line === null ? '--' : name + line)
  }
  return result
}
