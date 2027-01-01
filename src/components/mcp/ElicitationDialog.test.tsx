import { expect, test } from 'bun:test'
import React from 'react'
import { TerminalSizeContext } from '../../ink/components/TerminalSizeContext.js'
import { renderToScreen } from '../../ink/render-to-screen.js'
import { cellAt } from '../../ink/screen.js'
import { TerminalWriteProvider } from '../../ink/useTerminalNotification.js'
import { ElicitationDialog } from './ElicitationDialog.js'
import { getSelectionError, validateElicitationTextField } from '../../utils/mcp/elicitationValidation.js'

test('MCP selections enforce both limits and allow an optional answer to be unset', () => {
  const schema = {
    type: 'array' as const,
    items: { type: 'string' as const, enum: ['Red', 'Blue'] },
    minItems: 1,
    maxItems: 1,
  }
  expect(getSelectionError(schema, [], true)).toBe('Select at least 1 item')
  expect(getSelectionError(schema, [], false)).toBeUndefined()
  expect(getSelectionError(schema, ['Blue'], true)).toBeUndefined()
  expect(getSelectionError(schema, ['Blue', 'Red'], false)).toBe('Select at most 1 item')
})

test('clearing an MCP field drops stale errors and preserves only valid explicit empty strings', () => {
  const plain = { type: 'string' } as const
  const limited = { ...plain, minLength: 3 }
  const unset = { isValid: true, value: undefined }
  expect(validateElicitationTextField('', plain, false)).toEqual(unset)
  expect(validateElicitationTextField('', plain, true)).toEqual({ isValid: true, value: '' })
  expect(validateElicitationTextField('', limited, true)).toEqual(unset)
  expect(validateElicitationTextField('  ', limited, true)).toEqual(unset)
  expect(validateElicitationTextField('', { type: 'integer' }, true)).toEqual(unset)
  expect(validateElicitationTextField('a', limited, true).isValid).toBe(false)
  expect(validateElicitationTextField('abc', limited, false)).toEqual({ isValid: true, value: 'abc' })
})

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
