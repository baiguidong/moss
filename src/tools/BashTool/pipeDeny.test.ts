import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { resetCurrentSessionSettingsCache } from '../../utils/settings/settingsCache.js'
import { checkCommandOperatorPermissions } from './bashCommandHelpers.js'
import { bashToolHasPermission, isNormalizedCdCommand } from './bashPermissions.js'
import { checkReadGlobRestrictions, PATH_EXTRACTORS } from './pathValidation.js'
import { BashTool } from './BashTool.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'

test('working directory read restrictions precede Bash bypass permission', async () => {
  const original = process.env.MOSS_CONFIG_DIR
  const dir = await mkdtemp(join(tmpdir(), 'moss-read-block-'))
  const outside = join(dir, 'outside.txt').replaceAll('\\', '/')
  const check = async (command: string, roots?: string[]) => {
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      mode: 'bypassPermissions',
      workingDirectoriesOverride: roots,
      alwaysAllowRules: { session: ['Bash'] },
    }
    const result = await hasPermissionsToUseTool(BashTool, { command }, {
      abortController: new AbortController(),
      getAppState: () => ({ toolPermissionContext }),
    } as never)
    return result.behavior
  }
  try {
    process.env.MOSS_CONFIG_DIR = dir
    for (const enabled of [true, false]) {
      await writeFile(join(dir, 'settings.json'), JSON.stringify({
        permissions: { blockReadsOutsideWorkingDirectories: enabled },
      }))
      resetCurrentSessionSettingsCache()
      expect(await check('cat package.json')).toBe('allow')
      expect(await check('cat "' + outside + '"')).toBe(enabled ? 'deny' : 'allow')
      expect(await check('cat "' + outside + '"', [dir])).toBe('allow')
      for (const tool of ['grep', 'rg']) {
        expect(await check(tool + ' -f "' + outside + '" package.json'))
          .toBe(enabled ? 'deny' : 'allow')
      }
      for (const cmd of ['(cat package.json)', 'cd src && cd .. && pwd', 'cd src && git --version', 'cd src && cat ../package.json', 'cat "$(printf package.json)"']) {
        expect(await check(cmd)).toBe(enabled ? 'ask' : 'allow')
      }
    }
  } finally {
    if (original === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = original
    resetCurrentSessionSettingsCache()
    await rm(dir, { recursive: true, force: true })
  }
})

test('safe env prefixes preserve allow rules while arbitrary prefixes stay denied', async () => {
  const context = (rules: { allow?: string[]; deny?: string[] }) => ({
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        alwaysAllowRules: { session: rules.allow ?? [] },
        alwaysDenyRules: { session: rules.deny ?? [] },
      },
    }),
    options: { isNonInteractiveSession: true },
    abortController: new AbortController(),
  } as ToolUseContext)

  expect(
    (await bashToolHasPermission(
      { command: 'GOOS=linux go build ./...' },
      context({ allow: ['Bash(go build *)'] }),
    )).behavior,
  ).toBe('allow')
  expect(
    (await bashToolHasPermission(
      { command: 'LANG=C cat package.json' },
      context({ allow: ['Bash(cat *)'] }),
    )).behavior,
  ).toBe('allow')
  expect(
    (await bashToolHasPermission(
      { command: 'FOO=bar cat package.json' },
      context({ allow: ['Bash(cat *)'] }),
    )).behavior,
  ).not.toBe('allow')
  expect(
    (await bashToolHasPermission(
      { command: 'FOO=bar rm -rf tmp' },
      context({ deny: ['Bash(rm *)'] }),
    )).behavior,
  ).toBe('deny')
})

test('compound ask rules remain enforced in accept-edits and bypass modes', async () => {
  for (const mode of ['acceptEdits', 'bypassPermissions'] as const) {
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      mode,
      alwaysAskRules: { session: ['Bash(rm *)'] },
    }
    const result = await hasPermissionsToUseTool(
      BashTool,
      { command: 'echo ok && rm -rf /tmp/moss-compound-ask' },
      {
        getAppState: () => ({ toolPermissionContext }),
        options: { isNonInteractiveSession: true },
        abortController: new AbortController(),
      } as ToolUseContext,
    )
    expect(result.behavior).toBe('ask')
    expect(result.decisionReason?.type).toBe('rule')
  }
})

test('backslash-escaped flags cannot bypass read-only validation', async () => {
  const context = {
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
      },
    }),
    options: { isNonInteractiveSession: true },
    abortController: new AbortController(),
  } as ToolUseContext

  const result = await bashToolHasPermission(
    { command: String.raw`find . \-delete` },
    context,
  )
  expect(result.behavior).not.toBe('allow')
})

test('redirects outside the working directory still require approval', async () => {
  const result = await bashToolHasPermission(
    { command: 'printf ok > ../outside-from-bash-permission-test.txt' },
    {
      getAppState: () => ({
        toolPermissionContext: {
          ...getEmptyToolPermissionContext(),
          alwaysAllowRules: { session: ['Bash(printf *)'] },
        },
      }),
      options: { isNonInteractiveSession: true },
      abortController: new AbortController(),
    } as ToolUseContext,
  )
  expect(result.behavior).not.toBe('allow')
  expect(result.message).toContain('redirection')

  for (const target of ['/dev/tcp/127.0.0.1/1', '/dev/udp/127.0.0.1/1']) {
    const networkRedirect = await bashToolHasPermission(
      { command: `printf ok > ${target}` },
      {
        getAppState: () => ({
          toolPermissionContext: {
            ...getEmptyToolPermissionContext(),
            alwaysAllowRules: { session: ['Bash(printf *)'] },
          },
        }),
        options: { isNonInteractiveSession: true },
        abortController: new AbortController(),
      } as ToolUseContext,
    )
    expect(networkRedirect.behavior).toBe('ask')
    expect(networkRedirect.message).toContain('redirection')
  }
})

const checkers = {
  isNormalizedCdCommand: (cmd: string) => cmd.startsWith('cd '),
  isNormalizedGitCommand: (cmd: string) => cmd.startsWith('git '),
}

test('explicit mkdir and touch grants apply only to safe workspace operands', async () => {
  const check = async (command: string, granted = true) => {
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      alwaysAllowRules: granted ? { session: ['Bash(mkdir *)', 'Bash(touch *)'] } : {},
      alwaysDenyRules: { session: ['Edit(./rules/**)', 'Read(./private/**)'] },
      alwaysAskRules: { session: ['Bash(touch ask.txt)', 'Edit(./review/**)'] },
    }
    const result = await bashToolHasPermission({ command }, {
      getAppState: () => ({ toolPermissionContext }),
      options: { isNonInteractiveSession: true },
      abortController: new AbortController(),
    } as ToolUseContext)
    return result.behavior
  }
  expect(await check('mkdir project-dir')).toBe('allow')
  expect(await check('touch project-dir/item.txt')).toBe('allow')
  expect(await check('touch project-dir/item.txt', false)).not.toBe('allow')
  expect(await check('touch rules/file.txt')).toBe('deny')
  expect(await check('touch private/file.txt')).not.toBe('allow')
  expect(await check('touch review/file.txt')).toBe('ask')
  for (const command of [
    'mkdir ../outside', 'touch ../outside', 'touch .git/config', 'touch ask.txt',
    'touch ok > ../outside', 'touch ok ../outside', 'cd src && touch item.txt',
  ]) {
    expect(await check(command), command).not.toBe('allow')
  }
})

test('granting builtin cd does not grant a following git command in the new directory', async () => {
  const context = {
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        alwaysAllowRules: { session: ['Bash(builtin cd *)'] },
      },
    }),
    options: { isNonInteractiveSession: true },
    abortController: new AbortController(),
  } as ToolUseContext
  const result = await bashToolHasPermission(
    { command: 'builtin cd src && git status --short' }, context,
  )
  expect(result.behavior).toBe('ask')
  expect(isNormalizedCdCommand('builtin cd src')).toBe(true)
  expect(isNormalizedCdCommand('echo builtin cd src')).toBe(false)
})

for (const command of ['cd sub | cd sub | echo ok', 'cd sub | git --version']) {
  test('pipeline deny precedes the directory change prompt for ' + command, async () => {
    const evaluate = (deny: boolean) => checkCommandOperatorPermissions(
      { command },
      async input => deny && !input.command.startsWith('cd ')
        ? { behavior: 'deny', message: 'denied segment', decisionReason: { type: 'other', reason: 'fixture' } }
        : { behavior: 'allow', updatedInput: input },
      checkers,
      null,
    )
    expect(await evaluate(true)).toMatchObject({ behavior: 'deny', message: 'denied segment' })
    expect((await evaluate(false)).behavior).toBe('ask')
  })
}

async function checkGlobPermission(command: string, rule = 'Read(./rules/**)') {
  const toolPermissionContext = {
    ...getEmptyToolPermissionContext(),
    alwaysDenyRules: { session: [rule] },
  }
  return bashToolHasPermission(
    { command },
    {
      getAppState: () => ({ toolPermissionContext }),
      options: { isNonInteractiveSession: true },
      abortController: new AbortController(),
    } as ToolUseContext,
  )
}

test('separator options are not paths, while file operands still require approval', async () => {
  for (const [tool, flag] of [['cut', '-d'], ['paste', '-d'], ['column', '-s']] as const) {
    expect(PATH_EXTRACTORS[tool]([flag, '/', 'data'])).toEqual(['data'])
    expect(PATH_EXTRACTORS[tool](['--', flag, '/'])).toEqual([flag, '/'])
    expect((await checkGlobPermission(tool + ' ' + flag + ' / rules/file')).behavior).toBe('deny')
  }
  expect(PATH_EXTRACTORS.cut(['-d', '/', '-f', '1', 'in.txt'])).toEqual(['in.txt'])
  expect(PATH_EXTRACTORS.paste(['--delimiters', '/', 'first', 'second'])).toEqual(['first', 'second'])
})

test('grep pattern files and search paths both participate in read checks', async () => {
  for (const tool of ['grep', 'rg'] as const) {
    for (const args of ['-f rules/a', '-frules/a', '--file=rules/a', '--file rules/a', '-if rules/a']) {
      expect((await checkGlobPermission(tool + ' ' + args + ' example.txt')).behavior).toBe('deny')
    }
    expect(PATH_EXTRACTORS[tool](['-f', 'a', '--file=b', 'data'])).toEqual(['a', 'b', 'data'])
    expect(PATH_EXTRACTORS[tool](['--', '-f', 'data'])).toEqual(['data'])
    expect(PATH_EXTRACTORS[tool](['-e', '-f', 'data'])).toEqual(['data'])
  }
  expect(PATH_EXTRACTORS.grep(['-r', '-f', 'a'])).toEqual(['a', '.'])
  expect(PATH_EXTRACTORS.rg(['-f', 'a'])).toEqual(['a', '.'])
})

for (const command of [
  'find . -name rules/*.txt',
  'grep -v rules/* example.txt',
  'grep -e rules/one.t?t example.txt',
  'rg -g rules/one.[t]xt HELLO example.txt',
  'grep -f rules/*.missing example.txt',
  'git grep -e rules/*.txt -- example.txt',
  'grep -e "rules"/*.txt example.txt',
  'grep -e rules/*.txt example.txt | wc -l',
]) {
  test('Read deny takes precedence over approval for ' + command, async () => {
    expect(await checkGlobPermission(command)).toMatchObject({
      behavior: 'deny',
      decisionReason: { type: 'rule' },
    })
  })
}

test('quoted and escaped patterns stay literal, including beside a separate glob', async () => {
  for (const pattern of ["'rules/*'", '"rules/?.txt"', 'rules/\\*', 'rules/one.txt']) {
    expect((await checkGlobPermission('grep -e ' + pattern + ' *.txt')).behavior).not.toBe('deny')
  }
})

test('a glob checks its directory without enumerating files or inferring approval', async () => {
  const input = 'grep -e rules/*.txt example.txt'
  expect((await checkGlobPermission(input, 'Read(./rules/one.txt)')).behavior).not.toBe('deny')
  expect((await checkGlobPermission(input, 'Read(./other/**)')).behavior).not.toBe('allow')
})

test('outside-directory blocking follows current settings and explicit workspace roots', async () => {
  const original = process.env.MOSS_CONFIG_DIR
  const dir = await mkdtemp(join(tmpdir(), 'moss-read-glob-'))
  const workspace = join(dir, 'project')
  const extra = join(dir, 'extra')
  const glob = join(extra, '*.txt')
  const evaluate = (roots: string[]) =>
    checkReadGlobRestrictions(
      [{
        argv: ['find', '.', '-name', glob],
        globArgs: [glob],
        envVars: [],
        redirects: [],
        text: 'find . -name ' + glob,
      }],
      workspace,
      { ...getEmptyToolPermissionContext(), workingDirectoriesOverride: roots },
    )
  try {
    process.env.MOSS_CONFIG_DIR = dir
    for (const enabled of [true, false]) {
      await writeFile(
        join(dir, 'settings.json'),
        JSON.stringify({ permissions: { blockReadsOutsideWorkingDirectories: enabled } }),
      )
      resetCurrentSessionSettingsCache()
      expect(evaluate([workspace])?.behavior).toBe(enabled ? 'deny' : undefined)
      expect(evaluate([workspace, extra])).toBeUndefined()
    }
  } finally {
    if (original === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = original
    resetCurrentSessionSettingsCache()
    await rm(dir, { recursive: true, force: true })
  }
})
