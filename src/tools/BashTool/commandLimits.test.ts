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

test('a trailing logical operator cannot authorize only the left side', async () => {
  for (const command of ['echo ok &&', 'echo ok ||', 'echo ok && # missing command']) {
    expect((await decision(command)).behavior).toBe('ask')
  }
  expect((await decision('echo ok &&', true)).behavior).toBe('deny')
  expect((await decision('echo ok && echo yes')).behavior).toBe('allow')
  expect((await decision("echo 'ok &&'")).behavior).toBe('allow')
})
