import { expect, mock, spyOn, test } from 'bun:test'
import type { ToolUseContext } from '../Tool.js'

mock.module('color-diff-napi', () => ({
  ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}),
}))
const settings = await import('./settings/settings.js')
const { maskDisabledShellCommands, executeShellCommandsInPrompt } = await import('./promptShellExecution.js')
const disabled = '[shell command execution disabled by policy]'

test('mask blocks, repeated inline forms, and preserve literal Markdown', () => {
  const body = ['!`one` !`two`', '```!', 'three', '```', 'keep `text` foo!`example`'].join('\n')
  expect(maskDisabledShellCommands(body)).toBe(
    [disabled + ' ' + disabled, disabled, 'keep `text` foo!`example`'].join('\n'),
  )
})

test('managed disable wins before resolving shell permissions', async () => {
  using policy = spyOn(settings, 'getSettingsForSource').mockReturnValue({ disableSkillShellExecution: true })
  using merged = spyOn(settings, 'getInitialSettings').mockReturnValue({ disableSkillShellExecution: false })
  const text = await executeShellCommandsInPrompt('!`echo sample`', {} as ToolUseContext, '/sample', 'powershell')
  expect(text).toBe(disabled)
  expect(policy).toHaveBeenCalledWith('policySettings')
  expect(merged).not.toHaveBeenCalled()
})
