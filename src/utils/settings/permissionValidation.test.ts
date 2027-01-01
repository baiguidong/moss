import { test, expect } from 'bun:test'
import { validatePermissionRule } from './permissionValidation.js'
import { SettingsSchema } from './types.js'

test('App tool permissions retain their canonical lowercase name',()=>{
  for(const name of ['settings_apply','sequentialthinking','bash','app__moss_buddy__settings_apply','app__moss_buddy__*'])expect(validatePermissionRule(name).valid).toBe(true)
  expect(SettingsSchema().safeParse({permissions:{allow:['app__moss_buddy__settings_apply']},sessionMemory:{enabled:true}}).success).toBe(true)
  for(const name of ['app__moss_buddy__settings_apply(*)','app__moss_buddy__','settings_apply(*)'])expect(validatePermissionRule(name).valid).toBe(false)
})

test('settings accept the legacy auto default mode and runtime falls back to default', async () => {
  const parsed = SettingsSchema().safeParse({ permissions: { defaultMode: 'auto' } })
  expect(parsed.success).toBe(true)
  if (!parsed.success) return
  const { permissionModeFromString } = await import('../permissions/PermissionMode.js')
  expect(permissionModeFromString(parsed.data.permissions?.defaultMode ?? 'default')).toBe('default')
})
