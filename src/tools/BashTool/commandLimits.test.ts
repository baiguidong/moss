import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { BashTool } from './BashTool.js'

async function decision(command: string, deny = false) {
  const toolPermissionContext = {
    ...getEmptyToolPermissionContext(),
    alwaysDenyRules: deny ? { session: ['Bash(echo:*)'] } : {},
  }
  return hasPermissionsToUseTool(BashTool, { command }, {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext }),
  } as never)
}

test('commands exceeding the parser length limit need review', async () => {
  const limit = 'echo ' + 'x'.repeat(9995)
  expect((await decision(limit)).behavior).toBe('allow')
  expect((await decision(limit + 'x')).behavior).toBe('ask')
  expect((await decision(limit + 'x', true)).behavior).toBe('deny')
})
