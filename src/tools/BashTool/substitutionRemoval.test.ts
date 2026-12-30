import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { BashTool } from './BashTool.js'

async function decision(command: string, rule?: 'allow' | 'deny') {
  const permissions = getEmptyToolPermissionContext()
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({
      toolPermissionContext: {
        ...permissions,
        mode: 'bypassPermissions',
        alwaysAllowRules: rule === 'allow' ? { cliArg: ['Bash'] } : {},
        alwaysDenyRules: rule === 'deny' ? { session: ['Bash(rm:*)'] } : {},
      },
    }),
  } as never
  return hasPermissionsToUseTool(BashTool, { command }, context)
}

test('recursive rm with a computed target needs approval even with a Bash grant', async () => {
  for (const command of [
    'rm -rf "$(printf fixture)"',
    'rm --recursive -- `printf fixture`',
    'rm -R $(printf fixture)',
    'echo ok && rm -fr "$(printf fixture)"',
  ]) {
    const result = await decision(command, 'allow')
    expect(result.behavior).toBe('ask')
    expect(result.decisionReason?.type).toBe('safetyCheck')
  }
  expect((await decision('rm -r $(printf fixture)', 'deny')).behavior).toBe('deny')
  expect((await decision('echo ok && rm -r $(printf fixture)', 'deny')).behavior).toBe('deny')
})

test('static shell scripts keep recursive removal checks and deny rules', async () => {
  for (const shell of ['bash -c', 'sh -c', '/bin/bash -lc']) {
    const command = shell + ' \'rm -rf "$(printf fixture)"\''
    expect((await decision(command, 'allow')).behavior).toBe('ask')
    expect((await decision(command, 'deny')).behavior).toBe('deny')
  }
  expect((await decision("echo 'rm -rf $(printf fixture)'")).behavior).toBe('allow')
  expect((await decision("bash -c 'rm -rf fixture'")).behavior).toBe('allow')
})

test('literal and non-recursive arguments keep their existing bypass behavior', async () => {
  for (const command of [
    'rm -f "$(printf fixture)"',
    "rm -rf '$(printf fixture)'",
    'echo rm -rf "$(printf fixture)"',
    'rm -- -r "$(printf fixture)"',
  ]) expect((await decision(command)).behavior).toBe('allow')
})

test('the substitution prompt opt-out is scoped to this check', async () => {
  const previous = process.env.CLAUDE_CODE_DISABLE_SUBSTITUTION_RM_PROMPT
  try {
    process.env.CLAUDE_CODE_DISABLE_SUBSTITUTION_RM_PROMPT = '1'
    for (const target of ['./$(printf fixture)', './"$(printf fixture)"']) {
      expect((await decision('rm -rf ' + target)).behavior).toBe('ask')
    }
    expect((await decision('rm -rf sub/$(printf fixture)')).behavior).toBe('allow')
    expect((await decision('rm -rf ./fixture')).behavior).toBe('allow')
    expect((await decision('rm -rf "$(printf fixture)"')).behavior).toBe('allow')
    expect((await decision('rm -rf "$(printf fixture)"', 'deny')).behavior).toBe('deny')
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CODE_DISABLE_SUBSTITUTION_RM_PROMPT
    else process.env.CLAUDE_CODE_DISABLE_SUBSTITUTION_RM_PROMPT = previous
  }
})
