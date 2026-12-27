import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import axios, { AxiosError, CanceledError } from 'axios'
import { readFile, unlink } from 'node:fs/promises'
import { WebFetchTool } from './WebFetchTool.js'
import { clearWebFetchCache, getMarkdownPage, getURLMarkdownContent } from './utils.js'

let originalMacro: PropertyDescriptor | undefined
beforeAll(() => {
  originalMacro = Object.getOwnPropertyDescriptor(globalThis, 'MACRO')
  if (Reflect.get(globalThis, 'MACRO') === undefined) {
    Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
  }
})
afterAll(() => {
  if (originalMacro) Object.defineProperty(globalThis, 'MACRO', originalMacro)
  else Reflect.deleteProperty(globalThis, 'MACRO')
})

const adapter = axios.defaults.adapter
const input = { url: 'https://docs.python.org/moss-fixture', prompt: 'Read the page' }
function fetchPage(offset?: number, abortController = new AbortController()) {
  const context = { options: { isNonInteractiveSession: true }, abortController }
  return WebFetchTool.call({ ...input, offset }, context as Parameters<typeof WebFetchTool.call>[1])
}
afterEach(() => {
  axios.defaults.adapter = adapter
  clearWebFetchCache()
})

test('cursor uses converted UTF-16 offsets and preserves surrogate pairs across three pages', () => {
  const source = '中'.repeat(99_999) + '😀' + '界'.repeat(99_998) + 'end'
  const first = getMarkdownPage(source, 0)
  const second = getMarkdownPage(source, first.end)
  const last = getMarkdownPage(source, second.end)
  expect(first.end).toBe(99_999)
  expect(second.text.startsWith('😀')).toBe(true)
  expect(last.text).toBe('end')
  expect(first.text + second.text + last.text).toBe(source)
  expect(getMarkdownPage('x'.repeat(100_000), 0).end).toBe(100_000)
  expect(getMarkdownPage(source, 100_000).text.startsWith('界')).toBe(true)
})

test('dotless hosts explain the refusal without sending a request or echoing credentials', async () => {
  let calls = 0
  axios.defaults.adapter = async () => {
    calls++
    throw new Error('unexpected request')
  }
  const read = (url: string) => getURLMarkdownContent(url, new AbortController())
  for (const host of ['localhost:8080', 'intranet', '[::1]', 'user:secret@localhost']) {
    await expect(read(`http://${host}/`)).rejects.toMatchObject({
      message: 'WebFetch cannot fetch localhost or other hostnames without a dot. To reach a local server, use Bash with curl instead.',
    })
  }
  await expect(read('http://user:secret@example.org')).rejects.toThrow('Invalid URL')
  await expect(read('https://')).rejects.toThrow('Invalid URL')
  expect(calls).toBe(0)
})

test('WebFetch checks the URL length before parsing it or requesting permission', () => {
  const parse = (url: string) => WebFetchTool.inputSchema.safeParse({ ...input, url })
  for (const char of ['a', '字']) {
    const url = input.url.padEnd(2000, char)
    expect(parse(url).success).toBe(true)
    expect(parse(url + char).error?.issues).toEqual([
      { code: 'custom', path: ['url'], message: 'URL is longer than 2000 characters' },
    ])
  }
  expect(parse('invalid').success).toBe(false)
  expect(parse('x'.repeat(2001)).error?.issues).toMatchObject([{ code: 'custom' }])
})

test('schema accepts the original call and rejects invalid offsets', () => {
  expect(WebFetchTool.inputSchema.safeParse(input).success).toBe(true)
  for (const offset of [-1, 1.5, Infinity]) {
    expect(WebFetchTool.inputSchema.safeParse({ ...input, offset }).success).toBe(false)
  }
})

test('cache hits retain one page version, cache misses disclose refetch, EOF skips the model', async () => {
  let calls = 0
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': 'text/markdown' },
    data: Buffer.from(++calls === 1 ? '版本甲abc' : '版本乙xyz'),
  })
  expect((await fetchPage()).data.result).toBe('版本甲abc')
  expect((await fetchPage(2)).data.result).toBe('甲abc')
  expect((await fetchPage(6)).data.result).toContain('Nothing left to read')
  expect(calls).toBe(1)
  const abort = new AbortController()
  abort.abort()
  await expect(fetchPage(2, abort)).rejects.toThrow()
  clearWebFetchCache()
  const refreshed = (await fetchPage(2)).data
  expect(refreshed.result).toContain('乙xyz')
  expect(refreshed.result).toContain('fetched again')
  expect(refreshed.bytes).toBe(Buffer.byteLength('版本乙xyz'))
  expect(calls).toBe(2)
})

test('WebFetch uses its configured lifetime for reads, its tool description and idle cache eviction', async () => {
  // Each host snapshots its URL cache lifetime on first use.
  const child = Bun.spawn([process.execPath, '-e', `
    import { strict as assert } from 'node:assert'
    import axios from 'axios'
    import { LRUCache } from 'lru-cache'
    import { WebFetchTool } from './src/tools/WebFetchTool/WebFetchTool.ts'
    import { getURLMarkdownContent } from './src/tools/WebFetchTool/utils.ts'
    globalThis.MACRO = { VERSION: 'test' }
    let requests = 0
    let pageCache
    const pageUrl = 'https://example.org/page'
    const originalSet = LRUCache.prototype.set
    LRUCache.prototype.set = function (key, entry, options) {
      if (key === pageUrl) pageCache = this
      return originalSet.call(this, key, entry, options)
    }
    axios.defaults.adapter = async config => ({
      config, status: 200, statusText: 'OK', headers: {}, data: Buffer.from(String(++requests)),
    })
    const read = () => getURLMarkdownContent(pageUrl, new AbortController())
    assert.match(await WebFetchTool.prompt({}), /cached for 1 minute per URL/)
    assert.equal((await read()).content, '1')
    assert.equal((await read()).fromCache, true)
    assert.equal(pageCache.size, 1)
    process.env.CLAUDE_CODE_WEBFETCH_CACHE_TTL_MS = '900000'
    await Bun.sleep(120)
    // Reading a stale key would evict it. Inspect occupancy first.
    assert.equal(pageCache.size, 0)
    assert.equal(pageCache.calculatedSize, 0)
    assert.equal((await read()).content, '2')
  `], {
    env: { ...process.env, CLAUDE_CODE_WEBFETCH_CACHE_TTL_MS: ' +75 ' },
    stdout: 'ignore', stderr: 'pipe',
  })
  const stderr = await new Response(child.stderr).text()
  expect(await child.exited, stderr).toBe(0)
})

test('cross-host redirects preserve the requested cursor for the next permission check', async () => {
  let calls = 0
  axios.defaults.adapter = async config => {
    calls++
    throw new AxiosError('Redirect', undefined, config, undefined, {
      config, status: 302, statusText: 'Found', data: '', headers: { location: 'https://example.org/page' },
    })
  }
  const { data } = await fetchPage(73)
  expect(data.code).toBe(302)
  expect(data.result).toContain('https://example.org/page')
  expect(data.result).toContain('offset: 73')
  expect(calls).toBe(1)
})

test('WebFetch shares one deadline across redirect hops and preserves caller cancellation', async () => {
  const previous = process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS
  const requests: AbortSignal[] = []
  axios.defaults.adapter = async config => {
    const signal = config.signal as AbortSignal
    requests.push(signal)
    if (config.url === input.url) {
      throw new AxiosError('Redirect', undefined, config, undefined, {
        config, status: 302, statusText: 'Found', headers: { location: '/delayed' }, data: '',
      })
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 125)
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new CanceledError())
      }, { once: true })
    })
    return { config, status: 200, statusText: 'OK', headers: {}, data: Buffer.from('ok') }
  }
  try {
    process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS = '35'
    await expect(getURLMarkdownContent(input.url, new AbortController())).rejects.toMatchObject({
      code: 'EDEADLINE', message: 'Fetch did not complete within the 0.035s deadline',
    })
    expect(requests).toHaveLength(2)
    expect(requests[0]).toBe(requests[1])

    for (const override of [' +0 ', '-1', '5ms']) {
      process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS = override
      clearWebFetchCache()
      expect(await getURLMarkdownContent(input.url, new AbortController())).toMatchObject({ content: 'ok' })
    }
    clearWebFetchCache()
    process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS = '500'
    const caller = new AbortController()
    const pending = getURLMarkdownContent(input.url, caller)
    setTimeout(() => caller.abort(), 10)
    await expect(pending).rejects.toMatchObject({ code: 'ERR_CANCELED' })
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS
    else process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS = previous
  }
})

test('a binary response retains the complete attachment on a continuation request', async () => {
  const bytes = Buffer.from('%PDF-1.4\nfixture')
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': 'application/pdf' }, data: bytes,
  })
  const { data } = await fetchPage(3)
  const path = /also saved to (.+)\]$/.exec(data.result)?.[1]
  expect(path).toBeDefined()
  try {
    expect(await readFile(path!)).toEqual(bytes)
    expect(data.result).not.toContain('same url and offset')
  } finally {
    await unlink(path!)
  }
})

test('untyped PDF responses persist with a readable suffix and unchanged bytes', async () => {
  const bytes = Buffer.from('%PDF-1.7\nfixture\n%%EOF')
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': 'application/octet-stream' },
    data: bytes,
  })
  const page = await getURLMarkdownContent(input.url, new AbortController())
  if (!('persistedPath' in page) || !page.persistedPath) throw new Error('Missing PDF')
  try {
    expect(page.persistedPath).toEndWith('.pdf')
    expect(await readFile(page.persistedPath)).toEqual(bytes)
  } finally {
    await unlink(page.persistedPath)
  }
})

test('offsets address converted HTML text using the original URL cache key', async () => {
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' },
    data: Buffer.from('<p>第一段</p><p>第二段</p>'),
  })
  const url = 'http://example.org/fixture'
  const response = await getURLMarkdownContent(url, new AbortController())
  if (!('content' in response)) throw new Error('Unexpected redirect')
  expect(getMarkdownPage(response.content, 5).text).toBe('第二段')
  const cached = await getURLMarkdownContent(url, new AbortController())
  expect('fromCache' in cached && cached.fromCache).toBe(true)
})

test('keeps connection failures from all addresses when Axios wraps an empty aggregate', async () => {
  const failures = [new Error('connect ECONNREFUSED ::1'), new Error('connect ECONNREFUSED 127.0.0.1')]
  const error = new Error('', { cause: new AggregateError(failures) })
  axios.defaults.adapter = async () => { throw error }
  await expect(getURLMarkdownContent(input.url, new AbortController()))
    .rejects.toThrow('connect ECONNREFUSED ::1; connect ECONNREFUSED 127.0.0.1')
})

test('HTML conversion accepts mixed-case MIME types without rewriting the header', async () => {
  const contentType = 'Text/Html; Charset=UTF-8'
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': contentType },
    data: Buffer.from('<p>Check <b>this</b></p>'),
  })
  const response = await getURLMarkdownContent(input.url, new AbortController())
  expect(response).toMatchObject({ contentType, content: 'Check **this**' })
})

test('HTML conversion omits style, script, noscript and iframe content before pagination', async () => {
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' },
    data: Buffer.from('<p>First</p><style>.hidden{}</style><script type="application/json">"metadata"</script>'
      + '<noscript>fallback</noscript><iframe>embedded content</iframe><p>Next</p>'),
  })
  const response = await getURLMarkdownContent(input.url, new AbortController())
  expect(response).toMatchObject({ content: 'First\n\nNext' })
})

test('HTML conversion limits the parser input in UTF-16 units and reports the full download size', async () => {
  const limit = 1_048_576
  const html = '<p>开始</p><!--'.padEnd(limit - 3, '界') + '-->'
  for (const [suffix, expected] of [
    ['', '开始'],
    ['<p>after cutoff</p>', '开始\n\n[Content truncated due to length...]'],
  ]) {
    const data = Buffer.from(html + suffix)
    axios.defaults.adapter = async config => ({
      config, status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' }, data,
    })
    clearWebFetchCache()
    const response = await getURLMarkdownContent(input.url, new AbortController())
    expect(response).toMatchObject({ content: expected, bytes: data.length })
  }
})

test('table rows keep empty columns, inline breaks and literal pipes', async () => {
  const html = '<table><tr><th>Key</th><th>Unit</th><th>Value</th></tr>'
    + '<tr><td>a|b</td><td></td><td>first<br>second</td></tr>'
    + '<tr><td></td><td>kg</td><td></td></tr><tr><td></td><td></td><td></td></tr></table>'
  axios.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' }, data: Buffer.from(html),
  })
  const page = await getURLMarkdownContent(input.url, new AbortController())
  expect(page).toMatchObject({
    content: '| Key | Unit | Value |\n| a\\|b |  | first<br>second |\n|  | kg |  |',
  })
})
