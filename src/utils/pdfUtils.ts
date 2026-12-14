import { getMainLoopModel } from './model/model.js'

// Document extensions that are handled specially
export const DOCUMENT_EXTENSIONS = new Set(['pdf'])

export type PDFPageRange = { firstPage: number; lastPage: number }

/** Accept ascending non-overlapping page selections; keep open-ended ranges for limit validation. */
export function parsePDFPageRanges(pages: string): PDFPageRange[] | null {
  const ranges: PDFPageRange[] = []
  let previousEnd = 0
  for (const item of pages.split(',')) {
    const match = /^(\d+)(?:\s*-\s*(\d*))?$/.exec(item.trim())
    if (!match) return null
    const firstPage = Number(match[1])
    const lastPage = match[2] === '' ? Infinity : Number(match[2] ?? match[1])
    if (!Number.isSafeInteger(firstPage) || firstPage <= previousEnd ||
        (lastPage !== Infinity && !Number.isSafeInteger(lastPage)) || lastPage < firstPage) return null
    ranges.push({ firstPage, lastPage })
    previousEnd = lastPage
  }
  return ranges
}

/**
 * Check if PDF reading is supported with the current model.
 * PDF document blocks work on all providers (1P, Vertex, Bedrock, Foundry).
 * Haiku 3 is the only remaining model that predates PDF support; users on
 * it fall back to the page-extraction path (poppler-utils). Substring match
 * covers all provider ID formats (Bedrock prefixes, Vertex @-dates).
 */
export function isPDFSupported(): boolean {
  return !getMainLoopModel().toLowerCase().includes('claude-3-haiku')
}

/**
 * Check if a file extension is a PDF document.
 * @param ext File extension (with or without leading dot)
 */
export function isPDFExtension(ext: string): boolean {
  const normalized = ext.startsWith('.') ? ext.slice(1) : ext
  return DOCUMENT_EXTENSIONS.has(normalized.toLowerCase())
}
