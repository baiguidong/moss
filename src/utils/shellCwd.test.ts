import { expect, test } from 'bun:test'
import { sameWindowsShellCwd } from './windowsPaths.js'

test('Git Bash can report the same directory with an uppercase drive', () => {
  expect(sameWindowsShellCwd('c:\\Work', 'C:\\Work')).toBe(true)
  expect(sameWindowsShellCwd('D:\\', 'd:\\')).toBe(true)
  expect(sameWindowsShellCwd('C:\\Work', 'C:\\Work')).toBe(true)
})

test('drive, directory and UNC path changes still trigger cwd hooks', () => {
  expect(sameWindowsShellCwd('C:\\Work', 'D:\\Work')).toBe(false)
  expect(sameWindowsShellCwd('c:\\Work', 'C:\\work')).toBe(false)
  expect(sameWindowsShellCwd('c:\\Work', 'C:\\Work\\sub')).toBe(false)
  expect(sameWindowsShellCwd('\\\\host\\a', '\\\\host\\b')).toBe(false)
})
