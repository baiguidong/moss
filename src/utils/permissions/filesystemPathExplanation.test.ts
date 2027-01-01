import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { FileWriteTool } from '../../tools/FileWriteTool/FileWriteTool.js'
import { FileReadTool } from '../../tools/FileReadTool/FileReadTool.js'
import { hasPermissionsToUseTool } from './permissions.js'
import {
  getPathsForPermissionCheck,
} from '../fsOperations.js'
import {
  allWorkingDirectories,
  checkReadPermissionForTool,
  checkPathSafetyForAutoEdit,
  isMossSettingsPath,
  pathForPermissionMessage,
  permissionPathDetails,
  toPosixPath,
} from './filesystem.js'

const originalConfigDir = process.env.MOSS_CONFIG_DIR
afterEach(() => {
  if (originalConfigDir === undefined) delete process.env.MOSS_CONFIG_DIR
  else process.env.MOSS_CONFIG_DIR = originalConfigDir
})

test('symlink permission explanations expose the canonical target', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-permission-path-'))
  const target = await mkdtemp(join(tmpdir(), 'moss-permission-target-'))
  const link = join(root, 'linked.txt')
  await symlink(join(target, 'target.txt'), link)
  const paths = getPathsForPermissionCheck(link)

  expect(paths[0]).toBe(link)
  expect(paths.some(path => path.includes('moss-permission-target-'))).toBe(true)
  expect(pathForPermissionMessage(link, paths)).toContain('resolves to')
  expect(permissionPathDetails(link, paths, paths.at(-1))).toEqual({
    displayPath: link,
    resolvedPath: paths.at(-1),
    decisionPath: paths.at(-1),
  })
})

test('a settings symlink protects its target path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-settings-link-'))
  const target = join(root, 'settings-target.json')
  const config = join(root, 'config')
  await mkdir(config, { recursive: true })
  await writeFile(target, '{}')
  process.env.MOSS_CONFIG_DIR = config
  await symlink(target, join(config, 'settings.json'))

  expect(isMossSettingsPath(join(config, 'settings.json'))).toBe(true)
  expect(isMossSettingsPath(target)).toBe(true)
  expect(isMossSettingsPath(join(root, 'other.json'))).toBe(false)
})

test('acceptEdits protects project hooks from automatic writes', () => {
  const result = checkPathSafetyForAutoEdit('/tmp/moss-project/.husky/pre-commit')
  expect(result.safe).toBe(false)
})

test('symlinked writes outside the workspace remain prompts under auto-edit and tool-wide allow', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-symlink-write-'))
  const outside = await mkdtemp(join(tmpdir(), 'moss-symlink-write-target-'))
  const alias = join(root, 'alias')
  const file = join(alias, 'new.txt')
  await symlink(outside, alias, 'dir')

  const permission = {
    ...getEmptyToolPermissionContext(),
    mode: 'acceptEdits' as const,
    workingDirectoriesOverride: [root],
    alwaysAllowRules: { session: ['Write'] },
  }
  const direct = FileWriteTool.checkPermissions
    ? await FileWriteTool.checkPermissions({ file_path: file, content: 'x' }, {
      getAppState: () => ({ toolPermissionContext: permission }),
    } as any)
    : null
  expect(direct).toMatchObject({
    behavior: 'ask',
    decisionReason: { type: 'safetyCheck' },
  })
  expect(direct?.message).toContain(outside)

  const context = {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: permission }),
  } as any
  expect(await hasPermissionsToUseTool(
    FileWriteTool,
    { file_path: file, content: 'x' },
    context,
    undefined as never,
    'cc280-test',
  )).toMatchObject({ behavior: 'ask', decisionReason: { type: 'safetyCheck' } })
})

test('a path read grant cannot authorize an outside link target on its own', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-read-grant-')))
  const outside = await realpath(await mkdtemp(join(tmpdir(), 'moss-read-outside-')))
  const link = join(root, 'linked')
  await symlink(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
  await writeFile(join(outside, 'sample.txt'), 'fixture')
  const rule = (dir: string) => 'Read(/' + toPosixPath(dir) + '/**)'
  const check = (allow: string[], deny: string[] = []) =>
    checkReadPermissionForTool(FileReadTool, { file_path: join(link, 'sample.txt') }, {
      ...getEmptyToolPermissionContext(),
      workingDirectoriesOverride: [root],
      alwaysAllowRules: { userSettings: allow },
      alwaysDenyRules: { userSettings: deny },
    })
  const macro = Object.getOwnPropertyDescriptor(globalThis, 'MACRO')
  try {
    if (!macro) Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
    expect(check([rule(root)]).behavior).toBe('ask')
    expect(check([rule(root), rule(outside)]).behavior).toBe('allow')
    expect(check([rule(root), rule(outside)], [rule(outside)]).behavior).toBe('deny')
  } finally {
    if (!macro) Reflect.deleteProperty(globalThis, 'MACRO')
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('isolated workers can replace inherited working directories with a hard scope', () => {
  const context = {
    mode: 'acceptEdits',
    additionalWorkingDirectories: new Map(),
    alwaysAllowRules: {},
    alwaysDenyRules: {},
    alwaysAskRules: {},
    isBypassPermissionsModeAvailable: false,
    workingDirectoriesOverride: ['/tmp/moss-isolated-worker'],
  } as any
  expect(allWorkingDirectories(context)).toEqual(new Set(['/tmp/moss-isolated-worker']))
})
