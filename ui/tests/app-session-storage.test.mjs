import { test, expect } from 'bun:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createAppSessionStorage } from '../src/apps/app-session-storage.mjs'
import { createAppArtifactUrls } from '../src/apps/app-artifacts.mjs'
import { resolveAppSkills } from '../src/apps/app-skills.mjs'

test('session roots, artifact URLs and deletion are isolated even in a shared workspace', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'session-storage-'))
  const sessions = new Map(['one', 'two'].map(id => [id, { id, workspace: root }]))
  const storage = createAppSessionStorage({ getSession: id => sessions.get(id), getSessions: () => [...sessions.values()], getRuntime: () => null })
  const artifacts = createAppArtifactUrls({ sessionStorage: storage })
  try {
    const one = await storage.scope('test.creator', 'default', 'one', { create: true })
    const two = await storage.scope('test.creator', 'default', 'two', { create: true })
    await fs.writeFile(path.join(one.directory, 'result.pdf'), 'session one')
    await fs.writeFile(path.join(two.directory, 'result.pdf'), 'session two')
    const context = { appId: 'test.creator', instanceId: 'default', dataDir: path.join(root, 'private'), assertCurrent() {} }
    const first = await artifacts.url({ sessionId: 'one', relativePath: 'result.pdf' }, context)
    const second = await artifacts.url({ sessionId: 'two', relativePath: 'result.pdf' }, context)
    expect(await (await fetch(first.url)).text()).toBe('session one')
    expect(await (await fetch(second.url)).text()).toBe('session two')
    await fs.symlink(path.join(two.directory, 'result.pdf'), path.join(one.directory, 'escape.pdf'))
    await expect(artifacts.url({ sessionId: 'one', relativePath: 'escape.pdf' }, context)).rejects.toThrow('outside')
    await fs.mkdir(path.join(one.directory, 'jobs', '.pending'), { recursive: true })
    await fs.writeFile(path.join(one.directory, 'jobs', '.pending', '12345678-1234-1234-1234-123456789012'), '')
    expect((await storage.pendingScopes('test.creator', 'default')).map(scope => scope.sessionId)).toEqual(['one'])
    sessions.get('one').deleted = true
    await storage.closeSession('one')
    expect((await fetch(first.url)).status).toBe(404)
    expect((await fetch(second.url)).status).toBe(200)
    await storage.removeSessionFiles('one')
    expect(await fs.stat(one.directory).catch(() => null)).toBeNull()
    expect(await fs.readFile(path.join(two.directory, 'result.pdf'), 'utf8')).toBe('session two')
    await expect(storage.scope('test.creator', 'default', 'one', { create: true })).rejects.toThrow('关闭')
  } finally { await artifacts.close(); await fs.rm(root, { recursive: true, force: true }) }
})

test('Host binds UI creation once, rejects forged session roots, and refuses cross-session versions', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'session-binding-'))
  const sessions = new Map(); let created = 0
  const storage = createAppSessionStorage({ getSession: id => sessions.get(id), getRuntime: () => null,
    createSession: async () => { const session = { id: 'new-' + ++created, workspace: root }; sessions.set(session.id, session); return session } })
  const request = { appId: 'test.creator', instanceId: 'default', manifest: { backend: { storage: 'session' } }, actionName: 'tasks.start', input: {},
    options: { sourceId: 42, invocation: { surface: 'app', origin: 'ui', workspace: '/untrusted', storage: { directory: '/untrusted' } } } }
  try {
    const [first, second] = await Promise.all([storage.prepare(request), storage.prepare(request)])
    expect(created).toBe(1)
    expect(first.options.invocation.storage).toEqual(second.options.invocation.storage)
    expect(first.options.invocation.workspace).toBe(await fs.realpath(root))
    await expect(storage.prepare({ ...request, actionName: 'composer.resolve', input: { uri: 'moss-test://works/task?session=another' }, options: first.options })).rejects.toThrow('其他会话')
    await expect(storage.prepare({ ...request, actionName: 'session.close' })).rejects.toThrow('宿主管理')
    const record = sessions.get('new-1'); record.deleted = true
    expect(() => first.options.authorizeDispatch()).toThrow('关闭')
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('read-only App inspection does not provision an unused session scope', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'session-storage-readonly-'))
  const sessions = new Map([['one', { id: 'one', workspace: root, sessionDir: path.join(root, 'session-data') }]])
  const storage = createAppSessionStorage({ getSession: id => sessions.get(id), getRuntime: () => null })
  const request = {
    appId: 'test.creator', instanceId: 'default',
    manifest: { backend: { storage: 'session' } }, actionName: 'composer.list', input: {},
    options: { invocation: { surface: 'app', origin: 'composer', sessionId: 'one', workspace: root } },
  }
  try {
    const listed = await storage.prepare(request)
    expect(listed.options.invocation.storage).toBeNull()
    expect(await fs.stat(path.join(root, 'artifacts')).catch(() => null)).toBeNull()

    const started = await storage.prepare({ ...request, actionName: 'tasks.start' })
    expect(started.options.invocation.storage.directory).toBe(path.join(await fs.realpath(root), 'artifacts', 'test.creator', 'one'))
    expect(await fs.stat(path.join(root, 'session-data')).catch(() => null)).toBeNull()

    const listedAgain = await storage.prepare(request)
    expect(listedAgain.options.invocation.storage.directory).toBe(started.options.invocation.storage.directory)
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('upgraded session Apps retain legacy references in private storage', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'session-upgrade-')))
  const session = { id: 'one', workspace: path.join(root, 'workspace') }
  const appId = 'test.creator', instanceId = 'default', taskId = '12345678-1234-1234-1234-123456789012'
  const dataDir = path.join(root, 'apps-data')
  const manifest = { backend: { storage: 'session' } }
  const storage = createAppSessionStorage({ getSession: () => session, getRuntime: () => ({ dataDir, appDataPath: path.join, getActivePackage: async () => ({ manifest }) }) })
  await fs.mkdir(session.workspace)
  try {
    const legacy = await storage.scope(appId, instanceId, session.id, { create: true })
    const relative = `jobs/${taskId}/report.docx`
    const original = path.join(legacy.directory, relative)
    await fs.mkdir(path.dirname(original), { recursive: true })
    await fs.writeFile(original, 'report')
    await fs.writeFile(path.join(path.dirname(original), 'task.json'), JSON.stringify({ artifacts: [{ path: original }] }))
    manifest.backend.sessionDirectory = 'private'
    const [upgraded, sameScope] = await Promise.all([storage.scope(appId, instanceId, session.id), storage.scope(appId, instanceId, session.id)])
    expect(upgraded).toEqual(sameScope)
    expect(upgraded.directory).toBe(path.join(dataDir, appId, 'instances', instanceId, 'sessions', 'one'))
    const finalSource = path.join(upgraded.directory, relative)
    const task = JSON.parse(await fs.readFile(path.join(path.dirname(finalSource), 'task.json'), 'utf8'))
    expect(task.artifacts[0].path).toBe(finalSource)
    expect(await fs.readFile(original, 'utf8')).toBe('report')
    expect(await fs.readFile(finalSource, 'utf8')).toBe('report')
    await storage.removeSessionFiles(session.id)
    expect(await fs.stat(upgraded.directory).catch(() => null)).toBeNull()
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('private session forks and cleanup respect instance and owner boundaries', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'session-instances-')))
  const sessions = new Map(['one', 'two'].map(id => [id, { id, workspace: path.join(root, id) }]))
  let owner = 'alice'
  const runtime = {
    dataDir: path.join(root, 'apps-data'),
    appDataPath: (base, ...parts) => path.join(base, 'owners', owner, ...parts),
    getActivePackage: async () => ({ manifest: { backend: { storage: 'session', sessionDirectory: 'private' } } }),
  }
  const storage = createAppSessionStorage({ getSession: id => sessions.get(id), getRuntime: () => runtime })
  const appId = 'test.creator'
  try {
    for (const { workspace } of sessions.values()) await fs.mkdir(workspace)
    await expect(storage.scope(appId, 'default', 'one')).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await fs.stat(runtime.dataDir).catch(() => null)).toBeNull()
    for (const instance of ['default', 'second']) {
      const original = await storage.scope(appId, instance, 'one', { create: true })
      expect(original.directory).toBe(runtime.appDataPath(runtime.dataDir, appId, 'instances', instance, 'sessions', 'one'))
      await fs.writeFile(path.join(original.directory, 'result.txt'), instance)
    }
    owner = 'bob'
    const other = await storage.scope(appId, 'default', 'one', { create: true })
    owner = 'alice'
    const rewrite = await storage.forkSession('one', 'two')
    await storage.removeSessionFiles('one')
    for (const instance of ['default', 'second']) {
      const parent = runtime.appDataPath(runtime.dataDir, appId, 'instances', instance, 'sessions')
      expect(await fs.readdir(parent)).toEqual(['two'])
      const result = rewrite(path.join(parent, 'one', 'result.txt'))
      expect(await fs.readFile(result, 'utf8')).toBe(instance)
    }
    expect((await fs.stat(other.directory)).isDirectory()).toBe(true)
    expect(await fs.readdir(sessions.get('one').workspace)).toEqual([])
    const link = runtime.appDataPath(runtime.dataDir, appId, 'instances', 'linked')
    await fs.symlink(path.dirname(path.dirname(other.directory)), link)
    await expect(storage.scope(appId, 'linked', 'two', { create: true })).rejects.toThrow('符号链接')
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('background App calls reuse their own session scope without sharing it with the UI', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'session-background-scope-'))
  const sessions = new Map(), backgrounds = []
  const storage = createAppSessionStorage({ getSession: id => sessions.get(id), getRuntime: () => null,
    createSession: async (_appId, _title, { background }) => {
      const session = { id: 'scope-' + (sessions.size + 1), workspace: root }
      sessions.set(session.id, session)
      backgrounds.push(background)
      return session
    } })
  const request = { appId: 'test.creator', instanceId: 'creator-default', actionName: 'files.import', input: {},
    manifest: { backend: { storage: 'session' } } }
  const first = { invocation: { surface: 'app', callerAppId: 'test.consumer', callerInstanceId: 'consumer-one' } }
  const second = { invocation: { ...first.invocation, callerInstanceId: 'consumer-two' } }
  try {
    const imported = await storage.prepare({ ...request, options: first })
    const inspected = await storage.prepare({ ...request, actionName: 'tasks.get', options: first })
    expect(inspected.options.invocation.storage).toEqual(imported.options.invocation.storage)
    const other = await storage.prepare({ ...request, options: second })
    expect(other.options.invocation.storage.directory).not.toBe(imported.options.invocation.storage.directory)
    const foreground = await storage.prepare({ ...request, options: { sourceId: 12, invocation: { surface: 'app', origin: 'ui' } } })
    expect(foreground.options.invocation.storage.directory).not.toBe(imported.options.invocation.storage.directory)
    expect(backgrounds).toEqual([true, true, false])
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('creation skills grant only resource reads and expose no private data or CLI mutation path', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'session-skills-'))
  try {
    await fs.writeFile(path.join(root, 'SKILL.md'), 'Use the native tool')
    await fs.writeFile(path.join(root, 'cli.mjs'), '')
    const runtime = { installations: { list: () => [{ appId: 'test.creator', enabled: true }] },
      getActivePackage: async () => ({ root, manifest: { toolScope: 'global', backend: { storage: 'session' }, contributes: { skills: [{ id: 'creator', path: 'SKILL.md', cli: 'cli.mjs' }] } } }),
      getToolScope: () => 'global', ensureDefaultInstance: async () => ({ id: 'default', enabled: true }), dataDir: '/private/app-data', appDataPath: path.join }
    const result = await resolveAppSkills(runtime)
    expect(result.directories).toEqual([])
    expect(result.readDirectories).toEqual([await fs.realpath(root)])
    expect(result.skills[0].execution).toBe('tools')
    expect(result.skills[0].dataDir).toBeUndefined()
    expect(result.skills[0].cliPath).toBeUndefined()
    expect(result.prompt).not.toContain('/private/app-data')
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('forked session artifacts and persisted references survive deleting their source session', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'session-storage-fork-')))
  const sessions = new Map(['original', 'fork'].map(id => [id, { id, workspace: path.join(root, id) }]))
  const storage = createAppSessionStorage({ getSession: id => sessions.get(id), getRuntime: () => null })
  try {
    for (const session of sessions.values()) await fs.mkdir(session.workspace)
    const original = await storage.scope('test.creator', 'default', 'original', { create: true })
    const result = path.join(original.directory, 'result.txt')
    await fs.writeFile(result, 'independent result')
    await fs.writeFile(path.join(original.directory, 'task.json'), JSON.stringify({ sessionId: 'original', artifacts: [{ path: result }], result: { resourceUri: 'moss-test://works/task?session=original' } }))
    await fs.cp(sessions.get('original').workspace, sessions.get('fork').workspace, { recursive: true })
    const rewrite = await storage.forkSession('original', 'fork')
    const copy = await storage.scope('test.creator', 'default', 'fork')
    const task = JSON.parse(await fs.readFile(path.join(copy.directory, 'task.json'), 'utf8'))
    expect(task.sessionId).toBe('fork')
    expect(task.artifacts[0].path).toBe(path.join(copy.directory, 'result.txt'))
    expect(task.result.resourceUri).toBe('moss-test://works/task?session=fork')
    expect(rewrite('[result](moss-test://works/task?session=original)')).toBe('[result](moss-test://works/task?session=fork)')
    sessions.get('original').deleted = true
    await storage.closeSession('original'); await storage.removeSessionFiles('original')
    expect(await fs.readFile(task.artifacts[0].path, 'utf8')).toBe('independent result')
    expect(await fs.stat(path.join(sessions.get('fork').workspace, 'artifacts', 'test.creator', 'original')).catch(() => null)).toBeNull()
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})
