import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { bashToolCheckExactMatchPermission } from './bashPermissions.js'

test('exact allow rules require the original horizontal spacing', () => {
  const rule = 'Bash(node ./local.cjs word ok)'
  const base = getEmptyToolPermissionContext()
  const allow = { ...base, alwaysAllowRules: { session: [rule] } }
  const deny = { ...base, alwaysDenyRules: { session: [rule] } }
  const input = { command: 'node ./local.cjs word ok' }
  expect(bashToolCheckExactMatchPermission(input, allow).behavior).toBe('allow')
  for (const command of ['node ./local.cjs  word ok', 'node ./local.cjs\tword ok']) {
    expect(bashToolCheckExactMatchPermission({ command }, allow).behavior).toBe('passthrough')
    expect(bashToolCheckExactMatchPermission({ command }, deny).behavior).toBe('deny')
  }
})
