import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

test('exceptions to restrictions only apply to their own source', () => {
  const block = 'Edit(actual/*.txt)'
  const except = 'Edit(!actual/sample.txt)'
  for (const behavior of ['deny', 'ask'] as const) {
    const matchRules = (rules: Record<string, string[]>) =>
      matchingRuleForInput('actual/sample.txt', {
        alwaysDenyRules: rules,
        alwaysAskRules: rules,
        alwaysAllowRules: {},
      } as Parameters<typeof matchingRuleForInput>[1], 'edit', behavior)
    expect(matchRules({ userSettings: [block], projectSettings: [except] })?.source).toBe('userSettings')
    expect(matchRules({ userSettings: [block], projectSettings: [block, except] })?.source).toBe('userSettings')
    expect(matchRules({ policySettings: [block], localSettings: [except] })?.source).toBe('policySettings')
    expect(matchRules({ projectSettings: [block, except] })).toBeNull()
    expect(matchRules({ projectSettings: [block, 'Edit(!)'] })?.source).toBe('projectSettings')
    expect(matchRules({ projectSettings: ['Edit(!)'] })).toBeNull()
    expect(matchRules({ projectSettings: [block, except, block] })?.source).toBe('projectSettings')
  }
})

test.skipIf(process.platform === 'win32')('rooted restrictions follow directory links without granting access', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'moss-rules-')))
  const alias = join(root, 'alias')
  const target = join(root, 'actual[1]')
  try {
    mkdirSync(target)
    symlinkSync(target, alias, 'dir')
    const check = (name: string, suffix: string, behavior: 'deny' | 'ask' | 'allow') => {
      const rules = { userSettings: ['Edit(/' + alias + suffix + ')'] }
      return matchingRuleForInput(name, {
        alwaysDenyRules: rules,
        alwaysAskRules: rules,
        alwaysAllowRules: rules,
      } as Parameters<typeof matchingRuleForInput>[1], 'edit', behavior)
    }
    for (const behavior of ['deny', 'ask'] as const) {
      for (const suffix of ['', '/**', '/new.txt', '/*.txt']) {
        expect(check(join(target, 'new.txt'), suffix, behavior)?.source).toBe('userSettings')
        expect(check(join(root, 'actual1/new.txt'), suffix, behavior)).toBeNull()
        expect(check(join(alias, 'new.txt'), suffix, behavior)).not.toBeNull()
      }
      expect(check(join(target, 'new.log'), '/*.txt', behavior)).toBeNull()
    }
    expect(check(join(target, 'new.txt'), '/**', 'allow')).toBeNull()
    expect(check(join(alias, 'new.txt'), '/**', 'allow')).not.toBeNull()
    for (const ending of ['?', '*', ' ']) {
      const next = join(root, 'actual' + ending)
      mkdirSync(next)
      unlinkSync(alias)
      symlinkSync(next, alias, 'dir')
      expect(check(join(next, 'new.txt'), '/**', 'deny')).not.toBeNull()
      expect(check(join(root, 'actual1/new.txt'), '/**', 'deny') !== null).toBe(ending !== ' ')
      expect(check(join(next, 'new.txt'), '/**', 'allow')).toBeNull()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
