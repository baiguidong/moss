import { describe, expect, it } from 'bun:test'
import { shouldBypassDesktopToolPermission } from '../permissions/desktopPermissionMode.js'
import { checkRuleBasedPermissions } from '../permissions/permissions.js'

describe('desktop bypass permission mode', () => {
  it('considers non-interactive tools for auto-approval in allow-all mode', () => {
    expect(shouldBypassDesktopToolPermission('allow-all', false)).toBe(true)
  })

  it('preserves tools that collect user input', () => {
    expect(shouldBypassDesktopToolPermission('allow-all', true)).toBe(false)
  })

  it('uses the normal permission pipeline in default mode', () => {
    expect(shouldBypassDesktopToolPermission('default', false)).toBe(false)
  })

  it('checks specific denials even when the whole tool normally prompts', async () => {
    const tool = {
      name: 'Read',
      inputSchema: { parse: (input: unknown) => input },
      checkPermissions: async ({ file_path }: { file_path: string }) =>
        file_path === 'blocked'
          ? { behavior: 'deny', message: 'blocked' }
          : { behavior: 'ask', message: 'confirm' },
    } as unknown as Parameters<typeof checkRuleBasedPermissions>[0]
    const rules = {
      alwaysAskRules: { userSettings: ['Read'] },
      alwaysDenyRules: { userSettings: [] as string[] },
    }
    const ctx = {
      getAppState: () => ({ toolPermissionContext: rules }),
    } as unknown as Parameters<typeof checkRuleBasedPermissions>[2]
    const check = (file_path: string, denyOnly = true) =>
      checkRuleBasedPermissions(tool, { file_path }, ctx, { denyOnly })
    expect((await check('blocked', false))?.behavior).toBe('ask')
    expect((await check('blocked'))?.behavior).toBe('deny')
    expect(await check('allowed')).toBeNull()
    rules.alwaysDenyRules.userSettings.push('Read')
    expect((await check('allowed'))?.behavior).toBe('deny')
  })
})
