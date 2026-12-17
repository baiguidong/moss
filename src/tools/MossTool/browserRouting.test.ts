import { expect, test } from 'bun:test'
import type { ToolUseContext } from '../../Tool.js'
import { opensExternalBrowser, usesEmbeddedBrowser } from './browserRouting.js'
import { MossBrowserOpenTool } from './MossTool.js'

const context = (mode: string) => ({
  options: { mcpClients: [{ name: 'moss_browser_use__playwright-cdp', config: { args: ['cli.cjs', mode] } }] },
  abortController: new AbortController(),
}) as unknown as ToolUseContext

test('embedded browser uses the configured Playwright service for web navigation', async () => {
  const ctx = context('--moss-embedded')
  expect(usesEmbeddedBrowser(ctx)).toBe(true)
  expect(usesEmbeddedBrowser(context('--extension'))).toBe(false)
  const result = await MossBrowserOpenTool.call({ url: 'https://example.test' }, ctx)
  expect(result.data.error).toContain('browser_navigate')
})

test('detects direct browser commands without intercepting local files or HTTP clients', () => {
  expect(opensExternalBrowser('open -a "Google Chrome" "https://10.0.1.181"')).toBe(true)
  expect(opensExternalBrowser('/usr/bin/open https://example.test/?q=1')).toBe(true)
  expect(opensExternalBrowser('open -a "Google Chrome" ./local.html')).toBe(false)
  expect(opensExternalBrowser('curl https://example.test/?q=1')).toBe(false)
  expect(opensExternalBrowser('echo open https://example.test')).toBe(false)
})
