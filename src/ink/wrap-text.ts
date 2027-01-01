import sliceAnsi from '../utils/sliceAnsi.js'
import { stringWidth } from './stringWidth.js'
import type { Styles } from './styles.js'
import { wrapAnsi } from './wrapAnsi.js'
import { getGraphemeSegmenter } from '../utils/intl.js'

const ELLIPSIS = '…'

const COMBINING_MARK_RE = /\p{M}/u

/** Keep Indic and other combining-mark graphemes intact while hard-wrapping. */
function wrapCombiningText(text: string, maxWidth: number, trim: boolean): string {
  const lines: string[] = []
  for (const originalLine of text.split('\n')) {
    if (originalLine === '') {
      lines.push('')
      continue
    }
    let line = ''
    let width = 0
    for (const { segment } of getGraphemeSegmenter().segment(originalLine)) {
      const segmentWidth = stringWidth(segment)
      if (line && segmentWidth > 0 && width + segmentWidth > maxWidth) {
        lines.push(trim ? line.trimEnd() : line)
        line = ''
        width = 0
      }
      line += segment
      width += segmentWidth
    }
    lines.push(trim ? line.trimEnd() : line)
  }
  return lines.join('\n')
}

// sliceAnsi may include a boundary-spanning wide char (e.g. CJK at position
// end-1 with width 2 overshoots by 1). Retry with a tighter bound once.
function sliceFit(text: string, start: number, end: number): string {
  const s = sliceAnsi(text, start, end)
  return stringWidth(s) > end - start ? sliceAnsi(text, start, end - 1) : s
}

function truncate(
  text: string,
  columns: number,
  position: 'start' | 'middle' | 'end',
): string {
  if (columns < 1) return ''
  if (columns === 1) return ELLIPSIS

  const length = stringWidth(text)
  if (length <= columns) return text

  if (position === 'start') {
    return ELLIPSIS + sliceFit(text, length - columns + 1, length)
  }
  if (position === 'middle') {
    const half = Math.floor(columns / 2)
    return (
      sliceFit(text, 0, half) +
      ELLIPSIS +
      sliceFit(text, length - (columns - half) + 1, length)
    )
  }
  return sliceFit(text, 0, columns - 1) + ELLIPSIS
}

export default function wrapText(
  text: string,
  maxWidth: number,
  wrapType: Styles['textWrap'],
): string {
  if (wrapType === 'wrap') {
    if (COMBINING_MARK_RE.test(text)) {
      return wrapCombiningText(text, maxWidth, false)
    }
    return wrapAnsi(text, maxWidth, {
      trim: false,
      hard: true,
    })
  }

  if (wrapType === 'wrap-trim') {
    if (COMBINING_MARK_RE.test(text)) {
      return wrapCombiningText(text, maxWidth, true)
    }
    return wrapAnsi(text, maxWidth, {
      trim: true,
      hard: true,
    })
  }

  if (wrapType!.startsWith('truncate')) {
    let position: 'end' | 'middle' | 'start' = 'end'

    if (wrapType === 'truncate-middle') {
      position = 'middle'
    }

    if (wrapType === 'truncate-start') {
      position = 'start'
    }

    return truncate(text, maxWidth, position)
  }

  return text
}
