import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { powershellToolHasPermission } from './powershellPermissions.js'

test('cmd removal aliases cannot delete Windows roots in bypass mode', async () => {
  const context = {
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        mode: 'bypassPermissions',
      },
    }),
  } as never
  for (const command of [
    'cmd /c rd /s /q C:\\',
    'cmd /c rmdir /s /q C:\\Users',
    'cmd /c del /s /q C:\\Users',
    'cmd /c erase /s /q C:\\Users',
  ]) {
    const result = await powershellToolHasPermission({ command }, context)
    expect(result.behavior).toBe('deny')
  }
})
