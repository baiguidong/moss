import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { matchingRuleForInput, toPosixPath } from './filesystem.js'

function match(path: string, behavior: 'allow' | 'deny' | 'ask') {
  const rules = { userSettings: ['Edit(./bad[/safe.txt)', 'Edit(./other.txt)'] }
  return matchingRuleForInput(path, {
    alwaysDenyRules: rules,
    alwaysAskRules: rules,
    alwaysAllowRules: rules,
  } as Parameters<typeof matchingRuleForInput>[1], 'edit', behavior)
}

test('relative restrictions also cover additional roots without extending allows', () => {
  const extra = join(tmpdir(), 'extra-rules')
  const rules = { userSettings: ['Read(./sample.txt)', 'Edit(./sample.txt)'] }
  const context = {
    alwaysDenyRules: rules,
    alwaysAskRules: rules,
    alwaysAllowRules: rules,
    additionalWorkingDirectories: new Map([[extra, { path: extra, source: 'cliArg' }]]),
  } as Parameters<typeof matchingRuleForInput>[1]
  for (const tool of ['edit', 'read'] as const) {
    const file = join(extra, 'sample.txt')
    expect(matchingRuleForInput(file, context, tool, 'deny')).not.toBeNull()
    expect(matchingRuleForInput(file, context, tool, 'ask')).not.toBeNull()
    expect(matchingRuleForInput(file, context, tool, 'allow')).toBeNull()
    expect(matchingRuleForInput(join(extra, 'other.txt'), context, tool, 'deny')).toBeNull()
  }
})

test('a single directory allow glob only authorizes the top-level path', () => {
  const rule = 'Edit(src/**)'
  const matchAllow = (path: string, pattern = rule) => matchingRuleForInput(path, {
    alwaysAllowRules: { userSettings: [pattern] },
    alwaysDenyRules: {},
    alwaysAskRules: {},
  } as Parameters<typeof matchingRuleForInput>[1], 'edit', 'allow')
  for (const path of ['src', 'src/example.txt', 'src/deep/item.txt']) {
    expect(matchAllow(path)?.ruleValue.ruleContent).toBe('src/**')
    expect(matchAllow('sub/' + path)).toBeNull()
  }
  expect(matchAllow('sub/src', 'Edit(src)')).not.toBeNull()
})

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

test('rooted restrictions follow directory links without granting access', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'moss-rules-')))
  const alias = join(root, 'alias')
  const target = join(root, 'actual[1]')
  try {
    mkdirSync(target)
    symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir')
    const check = (name: string, suffix: string, behavior: 'deny' | 'ask' | 'allow') => {
      const rules = { userSettings: ['Edit(/' + toPosixPath(alias) + suffix + ')'] }
      return matchingRuleForInput(name, {
        alwaysDenyRules: rules,
        alwaysAskRules: rules,
        alwaysAllowRules: rules,
      } as Parameters<typeof matchingRuleForInput>[1], 'edit', behavior)
    }
    for (const behavior of ['deny', 'ask'] as const) {
      for (const suffix of ['', '/**', '/new.txt', '/*.txt']) {
        const physical = check(join(target, 'new.txt'), suffix, behavior)
        // Claude Code 2.1.346 on Windows scopes a drive rule to its named path.
        if (process.platform === 'win32') expect(physical).toBeNull()
        else expect(physical?.source).toBe('userSettings')
        expect(check(join(root, 'actual1/new.txt'), suffix, behavior)).toBeNull()
        expect(check(join(alias, 'new.txt'), suffix, behavior)).not.toBeNull()
      }
      expect(check(join(target, 'new.log'), '/*.txt', behavior)).toBeNull()
    }
    expect(check(join(target, 'new.txt'), '/**', 'allow')).toBeNull()
    expect(check(join(alias, 'new.txt'), '/**', 'allow')).not.toBeNull()
    // Windows does not permit these literal path endings.
    if (process.platform === 'win32') return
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
