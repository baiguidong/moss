import { expect, test } from 'bun:test'
import { matchingRuleForInput } from './filesystem.js'

function match(path: string, behavior: 'allow' | 'deny' | 'ask') {
  const rules = { userSettings: ['Edit(./bad[/safe.txt)', 'Edit(./other.txt)'] }
  return matchingRuleForInput(path, {
    alwaysDenyRules: rules,
    alwaysAskRules: rules,
    alwaysAllowRules: rules,
  } as Parameters<typeof matchingRuleForInput>[1], 'edit', behavior)
}

test('a broken pattern only guards its literal path and cannot grant access', () => {
  for (const behavior of ['deny', 'ask'] as const) {
    expect(match('bad[/safe.txt', behavior)).not.toBeNull()
    expect(match('bad[/sibling.txt', behavior)).toBeNull()
  }
  expect(match('bad[/safe.txt', 'allow')).toBeNull()
})

test('a broken file pattern does not affect other rules', () => {
  for (const behavior of ['deny', 'allow', 'ask'] as const) {
    expect(match('other.txt', behavior)).not.toBeNull()
    expect(match('unrelated.txt', behavior)).toBeNull()
  }
})
