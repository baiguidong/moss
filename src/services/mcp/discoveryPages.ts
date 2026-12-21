export async function discoveryPages<T extends { nextCursor?: string }>(
  read: (cursor?: string) => Promise<T>,
): Promise<T[]> {
  const pages: T[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  while (pages.length < 100) {
    const page = await read(cursor)
    pages.push(page)
    cursor = page.nextCursor
    if (!cursor || seen.has(cursor)) break
    seen.add(cursor)
  }
  return pages
}
