export function historySearchKey(text: string) {
  const lower = text.toLowerCase()
  return { lower, normalized: lower.normalize('NFC') }
}

export function filterHistory<T extends ReturnType<typeof historySearchKey>>(
  items: T[],
  query: string,
): T[] {
  const q = historySearchKey(query.trim())
  if (!q.lower) return items
  const exact: T[] = []
  const fuzzy: T[] = []
  for (const item of items) {
    if (item.normalized.includes(q.normalized) || item.lower.includes(q.lower)) {
      exact.push(item)
    } else if (
      isSubsequence(item.lower, q.lower) ||
      ((item.lower !== item.normalized || q.lower !== q.normalized) &&
        isSubsequence(item.normalized, q.normalized))
    ) {
      fuzzy.push(item)
    }
  }
  return exact.concat(fuzzy)
}

function isSubsequence(text: string, query: string): boolean {
  let j = 0
  for (let i = 0; i < text.length && j < query.length; i++) {
    if (text[i] === query[j]) j++
  }
  return j === query.length
}
