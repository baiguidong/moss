import { expect, test } from 'bun:test'
import React from 'react'
import { TerminalSizeContext } from '../../ink/components/TerminalSizeContext.js'
import { renderToScreen } from '../../ink/render-to-screen.js'
import { cellAt } from '../../ink/screen.js'
import { TerminalWriteProvider } from '../../ink/useTerminalNotification.js'
import { ElicitationDialog } from './ElicitationDialog.js'

function prompt(url: string, columns = 45) {
  const event = {
    params: { mode: 'url', message: 'Sign in', elicitationId: 'sample', url },
    serverName: 'example', signal: new AbortController().signal,
  }
  const { screen, height } = renderToScreen(
    <TerminalWriteProvider value={() => {}}>
      <TerminalSizeContext.Provider value={{ columns, rows: 24 }}>
        <ElicitationDialog event={event} onResponse={() => {}} />
      </TerminalSizeContext.Provider>
    </TerminalWriteProvider>,
    columns,
  )
  expect(height).toBeGreaterThan(0)
  expect(height).toBeLessThan(24)
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: columns }, (_, x) => cellAt(screen, x, y)?.char).join('').trim(),
  ).join('\n')
}

test('MCP link prompts show the actual HTTP destination with room for a decision', () => {
  for (const columns of [45, 70, 114]) {
    for (const pathLength of [0, 4096, 33000]) {
      const body = prompt('https://EXAMPLE.test:8443/' + 'a'.repeat(pathLength), columns)
      expect(body).toContain('https://example.test:8443/')
      expect(body).toContain('Accept')
      expect(body).toContain('Decline')
    }
  }
})

test('MCP links that cannot be opened offer only decline or cancellation', () => {
  for (const url of ['file:///tmp/file', 'mailto:test@example.test', 'ftp://example.test', 'invalid']) {
    const body = prompt(url)
    expect(body).toContain('Only HTTP and HTTPS')
    expect(body).not.toContain('Accept')
    expect(body).toContain('Decline')
    expect(body).toContain('cancel')
  }
})
