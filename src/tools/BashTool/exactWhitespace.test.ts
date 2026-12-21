import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { prepareBashHookMatcher } from '../../utils/hooks/bashCondition.js'
import { bashToolCheckExactMatchPermission, bashToolCheckPermission } from './bashPermissions.js'

test('Bash prefix and wildcard rules honor horizontal whitespace and word boundaries', async () => {
  const base = getEmptyToolPermissionContext()
  const command = 'node ./local.cjs\tword ok'
  const matches = await prepareBashHookMatcher(command)
  for (const pattern of ['node ./local.cjs   word:*', 'node ./local.cjs   word *']) {
    const deny = { ...base, alwaysDenyRules: { session: ['Bash(' + pattern + ')'] } }
    expect(bashToolCheckPermission({ command }, deny).behavior).toBe('deny')
    expect(matches(pattern)).toBe(true)
    expect(matches(pattern.replace('word', 'wordz'))).toBe(false)
    expect(matches(pattern.replace('   ', '\n'))).toBe(false)
  }
})

test('wildcard rules keep the original quote style when matching whitespace', () => {
  const deny = {
    ...getEmptyToolPermissionContext(),
    alwaysDenyRules: { session: ['Bash(echo "word X" *)'] },
  }
  expect(bashToolCheckPermission({ command: 'echo "word   X" ok' }, deny).behavior).toBe('deny')
})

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
