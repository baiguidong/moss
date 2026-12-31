import { type StructuredPatchHunk, structuredPatch } from 'diff'
import { logEvent } from 'src/services/analytics/index.js'
import { getLocCounter } from '../bootstrap/state.js'
import { addToTotalLinesChanged } from '../cost-tracker.js'
import type { FileEdit } from '../tools/FileEditTool/types.js'
import { count } from './array.js'
import { convertLeadingTabsToSpaces } from './file.js'
import { countCharInString } from './stringUtils.js'

export const CONTEXT_LINES = 3
export const DIFF_TIMEOUT_MS = 5_000

export function isLargeDiff(
  hunks: readonly Pick<StructuredPatchHunk, 'lines'>[],
): boolean {
  let lineCount = 0
  for (const hunk of hunks) {
    lineCount += hunk.lines.length
    if (lineCount > 1000) return true
  }
  return false
}

export function formatLargeDiff(hunks: readonly StructuredPatchHunk[]): string {
  return hunks.map(hunk => {
    let oldLine = hunk.oldStart
    let newLine = hunk.newStart
    return hunk.lines.map(line => {
      if (line.startsWith('\\')) return line
      const number = line.startsWith('-') ? oldLine : newLine
      if (!line.startsWith('+')) oldLine++
      if (!line.startsWith('-')) newLine++
      return number + ' ' + line
    }).join('\n')
  }).join('\n...\n').replace(/(?![\n\t])\p{Cc}/gu, char =>
    '\\x' + char.charCodeAt(0).toString(16).padStart(2, '0'))
}

/**
 * Shifts hunk line numbers by offset. Use when getPatchForDisplay received
 * a slice of the file (e.g. readEditContext) rather than the whole file —
 * callers pass `ctx.lineOffset - 1` to convert slice-relative to file-relative.
 */
export function adjustHunkLineNumbers(
  hunks: StructuredPatchHunk[],
  offset: number,
): StructuredPatchHunk[] {
  if (offset === 0) return hunks
  return hunks.map(h => ({
    ...h,
    oldStart: h.oldStart + offset,
    newStart: h.newStart + offset,
  }))
}

// For some reason, & confuses the diff library, so we replace it with a token,
// then substitute it back in after the diff is computed.
const AMPERSAND_TOKEN = '<<:AMPERSAND_TOKEN:>>'

const DOLLAR_TOKEN = '<<:DOLLAR_TOKEN:>>'

function escapeForDiff(s: string): string {
  return s.replaceAll('&', AMPERSAND_TOKEN).replaceAll('$', DOLLAR_TOKEN)
}

function unescapeFromDiff(s: string): string {
  return s.replaceAll(AMPERSAND_TOKEN, '&').replaceAll(DOLLAR_TOKEN, '$')
}

/**
 * Count lines added and removed in a patch and update the total
 * When a full-file diff is omitted, count the new and replaced text directly.
 * @param patch Array of diff hunks
 * @param newFileContent Optional content string for new files
 * @param oldFileContent Optional replaced text for an update above the diff limit
 */
export function countLinesChanged(
  patch: StructuredPatchHunk[],
  newFileContent?: string,
  oldFileContent?: string,
): void {
  let numAdditions = 0
  let numRemovals = 0

  if (patch.length === 0 && (newFileContent || oldFileContent)) {
    numAdditions = newFileContent ? countCharInString(newFileContent, '\n') + 1 : 0
    numRemovals = oldFileContent ? countCharInString(oldFileContent, '\n') + 1 : 0
  } else {
    numAdditions = patch.reduce(
      (acc, hunk) => acc + count(hunk.lines, _ => _.startsWith('+')),
      0,
    )
    numRemovals = patch.reduce(
      (acc, hunk) => acc + count(hunk.lines, _ => _.startsWith('-')),
      0,
    )
  }

  addToTotalLinesChanged(numAdditions, numRemovals)

  getLocCounter()?.add(numAdditions, { type: 'added' })
  getLocCounter()?.add(numRemovals, { type: 'removed' })

  logEvent('tengu_file_changed', {
    lines_added: numAdditions,
    lines_removed: numRemovals,
  })
}

// A bounded search can give up on a large rewrite. Describe the changed
// region directly so the patch still applies and its line counts survive.
function replacementPatch(before: string, after: string, context: number): StructuredPatchHunk[] {
  if (before === after) return []
  const oldLines = before.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const newLines = after.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const common = Math.min(oldLines.length, newLines.length)
  let start = 0
  while (start < common && oldLines[start] === newLines[start]) start++
  let end = 0
  while (end < common - start &&
    oldLines[oldLines.length - 1 - end] === newLines[newLines.length - 1 - end]) end++
  const first = Math.max(0, start - context)
  const skip = Math.max(0, end - context)
  const lines: string[] = []
  function append(source: string[], from: number, to: number, marker: string) {
    for (let i = from; i < to; i++) {
      const line = source[i]!
      if (line.endsWith('\n')) lines.push(marker + line.slice(0, -1))
      else lines.push(marker + line, '\\ No newline at end of file')
    }
  }
  append(oldLines, first, start, ' ')
  let run = start
  if (oldLines.length === newLines.length) {
    for (let i = start; i < oldLines.length - end; i++) {
      if (oldLines[i] !== newLines[i]) continue
      append(oldLines, run, i, '-')
      append(newLines, run, i, '+')
      append(oldLines, i, i + 1, ' ')
      run = i + 1
    }
  }
  append(oldLines, run, oldLines.length - end, '-')
  append(newLines, run, newLines.length - end, '+')
  append(newLines, newLines.length - end, newLines.length - skip, ' ')
  return [{
    oldStart: first + 1, oldLines: oldLines.length - first - skip,
    newStart: first + 1, newLines: newLines.length - first - skip,
    lines,
  }]
}

export function getPatchFromContents({
  filePath,
  oldContent,
  newContent,
  ignoreWhitespace = false,
  singleHunk = false,
  convertTabs = false,
}: {
  filePath: string
  oldContent: string
  newContent: string
  ignoreWhitespace?: boolean
  singleHunk?: boolean
  convertTabs?: boolean
}): StructuredPatchHunk[] {
  const prepare = convertTabs
    ? (content: string) => escapeForDiff(convertLeadingTabsToSpaces(content))
    : escapeForDiff
  return preparedPatch(filePath, prepare(oldContent), prepare(newContent),
    ignoreWhitespace, singleHunk ? 100_000 : CONTEXT_LINES)
}

function preparedPatch(
  filePath: string,
  before: string,
  after: string,
  ignoreWhitespace: boolean,
  context = CONTEXT_LINES,
): StructuredPatchHunk[] {
  const result = structuredPatch(
    filePath,
    filePath,
    before,
    after,
    undefined,
    undefined,
    {
      ignoreWhitespace,
      context,
      timeout: 150,
      maxEditLength: 1024,
    },
  )
  const hunks = result?.hunks ?? replacementPatch(before, after, context)
  return hunks.map(_ => ({
    ..._,
    lines: _.lines.map(unescapeFromDiff),
  }))
}

/**
 * Get a patch for display with edits applied
 * @param filePath The path to the file
 * @param fileContents The contents of the file
 * @param edits An array of edits to apply to the file
 * @param ignoreWhitespace Whether to ignore whitespace changes
 * @returns An array of hunks representing the diff
 *
 * NOTE: This function will return the diff with all leading tabs
 * rendered as spaces for display
 */

export function getPatchForDisplay({
  filePath,
  fileContents,
  edits,
  ignoreWhitespace = false,
}: {
  filePath: string
  fileContents: string
  edits: FileEdit[]
  ignoreWhitespace?: boolean
}): StructuredPatchHunk[] {
  const preparedFileContents = escapeForDiff(
    convertLeadingTabsToSpaces(fileContents),
  )
  return preparedPatch(
    filePath,
    preparedFileContents,
    edits.reduce((p, edit) => {
      const { old_string, new_string } = edit
      const replace_all = 'replace_all' in edit ? edit.replace_all : false
      const escapedOldString = escapeForDiff(
        convertLeadingTabsToSpaces(old_string),
      )
      const escapedNewString = escapeForDiff(
        convertLeadingTabsToSpaces(new_string),
      )

      if (replace_all) {
        return p.replaceAll(escapedOldString, () => escapedNewString)
      } else {
        return p.replace(escapedOldString, () => escapedNewString)
      }
    }, preparedFileContents),
    ignoreWhitespace,
  )
}
