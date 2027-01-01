import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { getOriginalCwd } from '../../bootstrap/state.js'
import { getDefaultAppState } from '../../state/AppStateStore.js'
import { asSessionId } from '../../types/ids.js'
import { runWithCwdOverride } from '../cwd.js'
import { runWithSessionIdContext } from '../sessionIdContext.js'
import { refreshSessionPermissions } from '../settings/applySettingsChange.js'
import { getManagedFilePath, getManagedSettingsDropInDir } from '../settings/managedPath.js'
import { getInitialSettings, updateSettingsForSource } from '../settings/settings.js'
import { discardSessionSettingsCache, resetSettingsCache } from '../settings/settingsCache.js'
import {
  initializeToolPermissionContext,
  initialPermissionModeFromCLI,
  isBypassPermissionsModeDisabled,
  syncWorkingDirectoriesFromSettings,
} from './permissionSetup.js'

const originalConfigDir = process.env.MOSS_CONFIG_DIR
let tempRoot: string

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'moss-permission-setting-'))
  process.env.MOSS_CONFIG_DIR = tempRoot
  resetSettingsCache()
})

afterEach(async () => {
  if (originalConfigDir === undefined) delete process.env.MOSS_CONFIG_DIR
  else process.env.MOSS_CONFIG_DIR = originalConfigDir
  resetSettingsCache()
  await rm(tempRoot, { recursive: true, force: true })
})

describe('workspace permission initialization', () => {
  test('managed-only reload revokes temporary grants but preserves CLI and session restrictions', async () => {
    const previous = getManagedFilePath.cache.get(undefined)
    try {
      getManagedFilePath.cache.set(undefined, tempRoot)
      getManagedSettingsDropInDir.cache.clear?.()
      const state = getDefaultAppState()
      const deny = { cliArg: ['Edit'], session: ['WebFetch'] }
      const ask = { cliArg: ['Read'], session: ['Grep'] }
      let current: typeof state = {
        ...state,
        toolPermissionContext: {
          ...state.toolPermissionContext,
          alwaysAllowRules: { cliArg: ['Write'], session: ['Bash'] },
          alwaysDenyRules: { ...deny, userSettings: ['Write'] },
          alwaysAskRules: ask,
        },
      }
      for (const tool of ['Glob', 'Bash']) {
        await writeFile(join(tempRoot, 'managed-settings.json'), JSON.stringify({
          allowManagedPermissionRulesOnly: true,
          permissions: { deny: [tool] },
        }))
        resetSettingsCache()
        const next = refreshSessionPermissions(current)
        expect(next.toolPermissionContext.alwaysDenyRules).toMatchObject({
          ...deny, userSettings: [], policySettings: [tool],
        })
        expect(next.toolPermissionContext.alwaysAskRules).toMatchObject(ask)
        expect(next.toolPermissionContext.alwaysAllowRules).toMatchObject({ cliArg: [], session: [] })
        current = next
      }
    } finally {
      if (previous === undefined) getManagedFilePath.cache.delete(undefined)
      else getManagedFilePath.cache.set(undefined, previous)
      getManagedSettingsDropInDir.cache.clear?.()
    }
  })

  test('managed allow rules are revoked immediately when the policy is cleared', async () => {
    const previous = getManagedFilePath.cache.get(undefined)
    try {
      getManagedFilePath.cache.set(undefined, tempRoot)
      getManagedSettingsDropInDir.cache.clear?.()
      let current = getDefaultAppState()
      await writeFile(join(tempRoot, 'managed-settings.json'), JSON.stringify({
        allowManagedPermissionRulesOnly: true,
        permissions: { allow: ['Bash(echo:*)'] },
      }))
      resetSettingsCache()
      current = refreshSessionPermissions(current)
      expect(current.toolPermissionContext.alwaysAllowRules.policySettings).toEqual(['Bash(echo:*)'])

      await writeFile(join(tempRoot, 'managed-settings.json'), JSON.stringify({
        allowManagedPermissionRulesOnly: true,
        permissions: { allow: [] },
      }))
      resetSettingsCache()
      const cleared = refreshSessionPermissions(current)
      expect(cleared.toolPermissionContext.alwaysAllowRules.policySettings).toEqual([])
    } finally {
      if (previous === undefined) getManagedFilePath.cache.delete(undefined)
      else getManagedFilePath.cache.set(undefined, previous)
      getManagedSettingsDropInDir.cache.clear?.()
    }
  })

  test('embedded refresh updates directory and deny together in just one session', async () => {
    const file = join(tempRoot, 'settings.json')
    await writeFile(file, '{}')
    const first = asSessionId('first')
    const second = asSessionId('second')
    try {
      const state = runWithSessionIdContext(first, null, getDefaultAppState)
      const other = runWithSessionIdContext(second, null, getInitialSettings)
      await writeFile(file, JSON.stringify({
        permissions: { additionalDirectories: [tempRoot], deny: ['Edit'] },
      }))
      runWithSessionIdContext(first, null, () => {
        const next = refreshSessionPermissions(state)
        expect(next.toolPermissionContext.additionalWorkingDirectories.has(tempRoot)).toBe(true)
        expect(next.toolPermissionContext.alwaysDenyRules.userSettings).toContain('Edit')
        expect(refreshSessionPermissions(next)).toBe(next)
      })
      expect(runWithSessionIdContext(second, null, getInitialSettings)).toBe(other)
    } finally {
      discardSessionSettingsCache(first)
      discardSessionSettingsCache(second)
    }
  })

  test('relative settings paths are revoked against their original base', () => {
    const context = getDefaultAppState().toolPermissionContext
    const paths = ['../outside']
    const initial = runWithCwdOverride(join(tempRoot, 'old', 'work'), () =>
      syncWorkingDirectoriesFromSettings(context, [], paths),
    )
    const moved = runWithCwdOverride(join(tempRoot, 'new', 'work'), () =>
      syncWorkingDirectoriesFromSettings(initial, paths, paths),
    )
    expect([...moved.additionalWorkingDirectories.keys()]).toEqual([join(tempRoot, 'new', 'outside')])
  })

  test('only settings-backed directories follow the settings list', async () => {
    const previous = [tempRoot]
    expect(updateSettingsForSource('userSettings', {
      permissions: { additionalDirectories: previous },
    }).error).toBeNull()
    const options = {
      allowedToolsCli: [],
      disallowedToolsCli: [],
      permissionMode: 'default' as const,
      allowDangerouslySkipPermissions: false,
      addDirs: [],
    }
    const { toolPermissionContext: context } = await initializeToolPermissionContext(options)
    expect(context.additionalWorkingDirectories.get(tempRoot)?.source).toBe('localSettings')
    const { toolPermissionContext: explicit } = await initializeToolPermissionContext({
      ...options,
      addDirs: [tempRoot + '/'],
    })
    expect(explicit.additionalWorkingDirectories.get(tempRoot)?.source).toBe('cliArg')
    const next = ['../new-directory/', tempRoot + '\0bad']
    const updated = syncWorkingDirectoriesFromSettings(context, previous, next)
    const added = join(getOriginalCwd(), '..', 'new-directory')
    expect(updated.additionalWorkingDirectories.has(tempRoot)).toBe(false)
    expect(updated.additionalWorkingDirectories.has(added)).toBe(true)
    expect(updated.additionalWorkingDirectories.has(next[1]!)).toBe(false)
    expect(context.additionalWorkingDirectories.has(tempRoot)).toBe(true)
    expect(syncWorkingDirectoriesFromSettings(explicit, previous, [])).toBe(explicit)
    expect(syncWorkingDirectoriesFromSettings(updated, next, []).additionalWorkingDirectories.has(added)).toBe(false)
    expect(syncWorkingDirectoriesFromSettings(context, next, next)).toBe(context)
  })

  test('initializes CLI permissions without desktop workspace directories', async () => {
    const { toolPermissionContext } = await initializeToolPermissionContext({
      allowedToolsCli: [],
      disallowedToolsCli: [],
      permissionMode: 'default',
      allowDangerouslySkipPermissions: false,
      addDirs: [],
    })

    expect(toolPermissionContext.mode).toBe('default')
    expect(toolPermissionContext.isBypassPermissionsModeAvailable).toBe(false)
  })

  test('preserves explicitly supplied desktop workspace directories', async () => {
    const { toolPermissionContext } = await initializeToolPermissionContext({
      allowedToolsCli: [],
      disallowedToolsCli: [],
      permissionMode: 'default',
      allowDangerouslySkipPermissions: false,
      addDirs: [],
      workspaceDirectories: [tempRoot],
    })

    expect(toolPermissionContext.additionalWorkingDirectories.get(tempRoot)).toEqual({
      path: tempRoot,
      source: 'session',
    })
    expect(syncWorkingDirectoriesFromSettings(toolPermissionContext, [tempRoot], [])).toBe(toolPermissionContext)
  })
})

describe('bypass permissions setting', () => {
  test('allows the CLI mode when the setting is absent', () => {
    expect(isBypassPermissionsModeDisabled()).toBe(false)
    expect(
      initialPermissionModeFromCLI({
        permissionModeCli: undefined,
        dangerouslySkipPermissions: true,
      }),
    ).toEqual({ mode: 'bypassPermissions', notification: undefined })
  })

  test('blocks the CLI mode when disabled in settings', () => {
    const result = updateSettingsForSource('userSettings', {
      permissions: { disableBypassPermissionsMode: 'disable' },
    })
    expect(result.error).toBeNull()
    expect(isBypassPermissionsModeDisabled()).toBe(true)
    expect(
      initialPermissionModeFromCLI({
        permissionModeCli: undefined,
        dangerouslySkipPermissions: true,
      }),
    ).toEqual({
      mode: 'default',
      notification: 'Bypass permissions mode was disabled by settings',
    })
  })

  test('downgrades direct bypass initialization when disabled', async () => {
    const result = updateSettingsForSource('userSettings', {
      permissions: { disableBypassPermissionsMode: 'disable' },
    })
    expect(result.error).toBeNull()

    const { toolPermissionContext } = await initializeToolPermissionContext({
      allowedToolsCli: [],
      disallowedToolsCli: [],
      permissionMode: 'bypassPermissions',
      allowDangerouslySkipPermissions: true,
      addDirs: [],
      workspaceDirectories: [],
    })

    expect(toolPermissionContext.mode).toBe('default')
    expect(toolPermissionContext.isBypassPermissionsModeAvailable).toBe(false)
  })
})
