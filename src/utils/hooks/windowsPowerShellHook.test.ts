import { expect, test } from 'bun:test'
import { windowsPowerShellHook } from './windowsPowerShellHook.js'

test('default Windows guard hooks invoke quoted literal program paths', () => {
  for (const command of ['"node" "guard.cjs"', '"C:\\Tools Dir\\guard.exe"', "'guard.ps1' 'check me'"]) {
    expect(windowsPowerShellHook(command)).toBe('& ' + command)
  }
})

test('PowerShell expressions, data, and explicit calls stay untouched', () => {
  for (const command of [
    '"plain text"', "'{\"decision\":\"block\"}'", '"$env:PROBE.exe"',
    '"node" "$(Get-Date)"', '& "guard.exe"', 'Write-Output "yes"', '"tool.exe" | Out-Null',
  ]) {
    expect(windowsPowerShellHook(command)).toBe(command)
  }
})
