import type { ToolUseContext } from '../../Tool.js'
import { tryParseShellCommand } from '../../utils/bash/shellQuote.js'

export function usesEmbeddedBrowser(context: ToolUseContext) {
  return context.options?.mcpClients?.some(({ name, config }) =>
    /^moss_browser_use__playwright[-_]cdp$/.test(name) && config &&
    'args' in config && config.args?.includes('--moss-embedded'),
  ) ?? false
}

export const embeddedBrowserHint =
  '当前会话使用 Moss 内置浏览器。请通过 ToolSearch 查找 browser_navigate 并用它打开网址。遇到证书错误请暂停，让用户在内置浏览器手动核对证书。不要启动系统浏览器或电脑操控。'

// Match direct browser launches only. Local document and directory opens
// must remain available in sessions with Browser Use enabled.
export function opensExternalBrowser(command: string) {
  if (!/https?:\/\//i.test(command)) return false
  const parsed = tryParseShellCommand(command)
  if (!parsed.success) return false
  let launcher: boolean | undefined
  for (const token of parsed.tokens) {
    const word = typeof token === 'string' ? token : 'op' in token && token.op === 'glob' ? token.pattern : undefined
    if (word === undefined) {
      launcher = undefined
      continue
    }
    if (launcher === undefined) {
      if (/^\w+=/.test(word)) continue
      const name = word.split('/').pop() || ''
      launcher = /^(?:open|xdg-open|google-chrome|Google Chrome|chromium|firefox|safari)$/i.test(name)
    } else if (launcher && /^https?:\/\//i.test(word)) return true
  }
  return false
}
