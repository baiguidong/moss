import { expect, test } from 'bun:test'
import { getQuickLaunchShortcut } from './ide.js'

test('IDE welcome dialog uses the editor default for each platform', () => {
  expect(getQuickLaunchShortcut('vscode', 'win32')).toBe('Alt+Y')
  expect(getQuickLaunchShortcut('intellij', 'win32')).toBe('Ctrl+Esc')
  for (const ide of ['vscode', 'intellij'] as const) {
    expect(getQuickLaunchShortcut(ide, 'linux')).toBe('Ctrl+Esc')
    expect(getQuickLaunchShortcut(ide, 'darwin')).toBe('Cmd+Esc')
  }
})
