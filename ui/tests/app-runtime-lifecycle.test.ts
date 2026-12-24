import { afterEach, describe, expect, it } from 'bun:test'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { AppRuntimeHost, defaultInstanceId, normalizeAppOwner, writePackageChecksums } from '../../packages/app-runtime/src/index.mjs'

const roots: string[] = []
const nodeExecutable = execFileSync('which', ['node'], { encoding: 'utf8' }).trim()
const fixtureRoot = [path.resolve('ui/tests/fixtures/apps'), path.resolve('tests/fixtures/apps')]
  .find((candidate) => fsSync.existsSync(candidate))!

async function createRuntime(fixture: string, processOptions = {}, mutate?: (source: string) => Promise<void>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-app-host-'))
  roots.push(root)
  const source = path.join(root, 'source')
  await fs.cp(path.join(fixtureRoot, fixture), source, { recursive: true })
  await mutate?.(source)
  await writePackageChecksums(source)
  const runtime = await new AppRuntimeHost({
    rootDir: root,
    nodeExecutable,
    processOptions: { handshakeTimeoutMs: 2000, shutdownTimeoutMs: 200, killTimeoutMs: 100, ...processOptions },
  }).initialize()
  await runtime.installFromDirectory(source)
  return runtime
}

async function installVersion(runtime: AppRuntimeHost, version: string, mutate: (manifest: any, source: string) => Promise<void> | void) {
  const source = path.join(runtime.rootDir, `source-${version}`)
  await fs.cp(path.join(runtime.rootDir, 'source'), source, { recursive: true })
  const manifestPath = path.join(source, 'app.moss.json')
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
  manifest.version = version
  await mutate(manifest, source)
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  await writePackageChecksums(source)
  await runtime.installFromDirectory(source)
  return source
}

async function configureBackend(runtime: AppRuntimeHost, appId: string, input: Record<string, any>) {
  const instanceId = defaultInstanceId(appId)
  await runtime.setInstanceEnabled(appId, instanceId, false)
  await runtime.updateInstance(appId, instanceId, input)
  if (input.enabled) await runtime.setInstanceEnabled(appId, instanceId, true)
  return runtime.instances.get(instanceId)
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })))
})

describe('App Runtime lifecycle', () => {
  it('exposes an enabled App package directory to another App at process launch', async () => {
    const runtime = await createRuntime('on-demand-single', {}, async (source) => {
      const entry = path.join(source, 'dist/backend/main.mjs')
      const script = await fs.readFile(entry, 'utf8')
      await fs.writeFile(entry, script.replace('input: message.payload.input', 'input: process.env.PATH || process.env.Path'))
    })
    try {
      const appId = 'fixture.dependencies'
      const source = path.join(runtime.rootDir, 'dependency-source')
      await fs.mkdir(path.join(source, 'bin'), { recursive: true })
      await fs.writeFile(path.join(source, 'bin/published-tool'), '#!/bin/sh\n', { mode: 0o755 })
      await fs.writeFile(path.join(source, 'SKILL.md'), 'Use the packaged tool.')
      await fs.writeFile(path.join(source, 'app.moss.json'), JSON.stringify({
        schemaVersion: 2, id: appId, version: '1.0.0', displayName: 'Fixture dependencies',
        hostApi: '^3.31.0', pathDirectories: ['bin'], permissions: [],
        contributes: { skills: [{ id: 'published-tool', title: 'Tool', description: 'A test tool', path: 'SKILL.md' }] },
      }))
      await writePackageChecksums(source)
      await runtime.installFromDirectory(source)
      const pkg = await runtime.getActivePackage(appId)
      const directory = path.join(await fs.realpath(pkg.root), 'bin')
      const consumer = 'fixture.on-demand-single'
      const instance = defaultInstanceId(consumer)
      const key = runtime.runtimeForInstance(consumer, instance).key
      const readPath = async () => String((await runtime.invoke(consumer, instance, 'echo', null)).input).split(path.delimiter)
      expect(await readPath()).toContain(directory)
      await runtime.supervisor.stop(key)
      await runtime.setAppEnabled(appId, false)
      expect(await readPath()).not.toContain(directory)
    } finally { await runtime.shutdown() }
  })

  it('can defer a UI-only App and restore it from its installation record', async () => {
    const installed = await createRuntime('ui-only')
    const root = installed.rootDir
    const appId = 'fixture.ui-only'
    await installed.shutdown()
    const restored = await new AppRuntimeHost({ rootDir: root, nodeExecutable }).initialize({ restore: false })
    try {
      await restored.restore({ shouldRestore: () => false })
      expect(restored.packageCache.has(`${appId}@1.0.0`)).toBe(false)
      expect((await restored.getActivePackage(appId)).manifest.id).toBe(appId)
    } finally { await restored.shutdown() }
  })

  it('prepares an on-demand Backend only when it is invoked after restoration', async () => {
    const installed = await createRuntime('on-demand-single')
    const root = installed.rootDir
    await installed.shutdown()
    const restored = await new AppRuntimeHost({ rootDir: root, nodeExecutable }).initialize()
    try {
      const appId = 'fixture.on-demand-single'
      const instanceId = defaultInstanceId(appId)
      const runtimeRecord = restored.runtimeForInstance(appId, instanceId)
      expect(runtimeRecord).toBeTruthy()
      expect(restored.supervisor.processes.has(runtimeRecord.key)).toBe(false)
      expect(await restored.invoke(appId, instanceId, 'echo', 'started on use')).toMatchObject({ input: 'started on use' })
      expect(restored.supervisor.status(runtimeRecord.key)?.state).toBe('running')
    } finally { await restored.shutdown() }
  })

  it('replaces a running old generation and rejects preparation from an old queued action', async () => {
    const runtime = await createRuntime('persistent-single')
    try {
      const appId = 'fixture.persistent-single', instanceId = defaultInstanceId(appId)
      const previous = runtime.runtimeForInstance(appId, instanceId)
      const oldPid = runtime.supervisor.status(previous.key).pid
      const current = await runtime.runtimes.bumpGeneration(previous.key)
      await runtime.prepareRuntime(current)
      // Registration must not pretend that the already-running process changed.
      expect(runtime.supervisor.status(previous.key).generation).toBe(previous.generation)
      await expect(runtime.prepareRuntime(previous)).rejects.toMatchObject({ code: 'APP_STALE_GENERATION' })
      await runtime.supervisor.start(current.key)
      expect(runtime.supervisor.status(current.key).pid).not.toBe(oldPid)
      expect(runtime.supervisor.processes.get(current.key).definition.generation).toBe(current.generation)
      expect((await runtime.invoke(appId, instanceId, 'echo', 'after-upgrade')).input).toBe('after-upgrade')
    } finally { await runtime.shutdown() }
  })

  it('supports status and reentrant Host events while a Backend is initializing', async () => {
    const runtime = await createRuntime('persistent-single', { hostRequestTimeoutMs: 10, maxHostTimeoutMs: 1_000 }, async (source) => {
      const manifestPath = path.join(source, 'app.moss.json')
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
      manifest.host = { protocols: ['moss.test/v1'] }
      manifest.permissions = ['test:request', 'test:event']
      await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
      await fs.writeFile(path.join(source, 'dist/backend/main.mjs'), `
const identity = { generation: Number(process.env.MOSS_APP_GENERATION), launchToken: process.env.MOSS_APP_LAUNCH_TOKEN }
const send = (type, payload = {}, id = crypto.randomUUID()) => process.send?.({ version: 1, id, type, timestamp: Date.now(), payload: { ...payload, ...identity } })
process.on('message', (message) => {
  if (message.type === 'service.init') {
    send('service.status', { state: 'starting' })
    send('host.request', { protocol: 'moss.test/v1', method: 'configure', input: {}, timeoutMs: 1000 }, 'configure')
  }
  if (message.type === 'host.event') send('host.event.response', { protocol: message.payload.protocol, eventId: message.payload.eventId, ok: true, result: {} }, message.id)
  if (message.type === 'host.response' && message.payload.requestId === 'configure') send('service.ready', {}, 'ready')
  if (message.type === 'service.ping') send('service.pong', {}, message.id)
  if (message.type === 'service.shutdown') process.exit(0)
})
send('service.hello', { appId: process.env.MOSS_APP_ID, version: process.env.MOSS_APP_VERSION, apiVersion: 1, instanceId: process.env.MOSS_APP_INSTANCE_ID })
`)
    })
    const appId = 'fixture.persistent-single'
    const instanceId = defaultInstanceId(appId)
    runtime.registerHostProtocol({
      protocol: 'moss.test/v1',
      methods: { configure: { permission: 'test:request' } },
      events: { changed: { permission: 'test:event' } },
    })
    runtime.registerHostHandler('moss.test/v1', 'configure', async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
      await runtime.publishHostEvent(appId, instanceId, 'moss.test/v1', 'changed', {})
      return { configured: true }
    })
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    expect(runtime.supervisor.listStatuses()).toContainEqual(expect.objectContaining({ state: 'running' }))
    await runtime.shutdown()
  })

  it('does not create a process or Backend instance for UI-only Apps', async () => {
    const runtime = await createRuntime('ui-only', {}, async (source) => {
      const manifestPath = path.join(source, 'app.moss.json')
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
      manifest.contributes = {
        views: [{ id: 'home', title: 'Home', route: '#/home' }],
      }
      await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    })
    expect(runtime.getInstallation('fixture.ui-only')?.activeVersion).toBe('1.0.0')
    const app = await runtime.getApp('fixture.ui-only')
    expect(app?.instances).toHaveLength(0)
    expect(runtime.supervisor.listStatuses()).toHaveLength(0)
    expect((await runtime.listContributions({ kinds: ['views'] })).views).toMatchObject([
      { id: 'fixture.ui-only/home', route: '#/home' },
    ])
    expect(runtime.supervisor.listStatuses()).toHaveLength(0)
    await runtime.setAppEnabled('fixture.ui-only', false)
    expect((await runtime.listContributions({ kinds: ['views'] })).views).toHaveLength(0)
    await runtime.shutdown()
  })

  it('shares one on-demand process and stops it after the idle timeout', async () => {
    const runtime = await createRuntime('on-demand-single', { idleTimeoutMs: 80 })
    const appId = 'fixture.on-demand-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    const [first, second] = await Promise.all([
      runtime.invoke(appId, instanceId, 'echo', { value: 1 }),
      runtime.invoke(appId, instanceId, 'echo', { value: 2 }),
    ])
    expect(first.instanceId).toBe(instanceId)
    expect(second.instanceId).toBe(instanceId)
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 180))
    expect(runtime.supervisor.status(runtime.runtimes.list(appId)[0].key).state).toBe('stopped')
    await runtime.shutdown()
  })

  it('runs one Backend per App and rejects additional Backend identities', async () => {
    const runtime = await createRuntime('persistent-configured')
    const appId = 'fixture.persistent-configured'
    const instanceId = defaultInstanceId(appId)
    await expect(runtime.instances.create(appId, { id: `${appId}--extra` })).rejects.toMatchObject({ code: 'APP_INVALID_ACTION_INPUT' })
    await expect(runtime.instances.create(appId, { id: '../../escape' })).rejects.toMatchObject({ code: 'APP_INVALID_ACTION_INPUT' })
    const existing = await runtime.instances.create(appId)
    expect(existing.id).toBe(instanceId)
    expect(runtime.instances.list(appId)).toHaveLength(1)
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    await runtime.setAppEnabled(appId, false)
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(0)
    await runtime.setAppEnabled(appId, true)
    expect(() => runtime.requireInstance('another.app', instanceId)).toThrow(/outside the caller scope/)
    expect((await runtime.invoke(appId, instanceId, 'echo', 'ok')).input).toBe('ok')
    await runtime.shutdown()
  })

  it.each([false, true])('rejects concurrent starts of a second Backend for the same App (different owner: %s)', async (differentOwner) => {
    const runtime = await createRuntime('persistent-single')
    try {
      const [definition] = runtime.supervisor.definitions.values()
      await runtime.supervisor.stop(definition.key)
      const otherKey = `${definition.key}-other`
      runtime.supervisor.register({
        ...definition, key: otherKey,
        ...(differentOwner ? { owner: normalizeAppOwner({ scope: 'user', orgId: 'org', userId: 'another-user' }) } : {}),
      })
      const results = await Promise.allSettled([
        runtime.supervisor.start(definition.key), runtime.supervisor.start(otherKey),
      ])
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      const failure = results.find((result) => result.status === 'rejected') as PromiseRejectedResult
      expect(failure.reason.message).toContain('already running')
      expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    } finally {
      await runtime.shutdown()
    }
  })

  it('reuses a running process and waits for its exit before starting a replacement', async () => {
    const runtime = await createRuntime('persistent-single', { shutdownTimeoutMs: 500 }, async (source) => {
      const entry = path.join(source, 'dist/backend/main.mjs')
      const contents = await fs.readFile(entry, 'utf8')
      await fs.writeFile(entry, contents.replace("if (message.type === 'service.shutdown') process.exit(0)", "if (message.type === 'service.shutdown') return"))
    })
    try {
      const [definition] = runtime.supervisor.definitions.values()
      const originalPid = runtime.supervisor.status(definition.key).pid
      const repeated = await Promise.all([
        runtime.supervisor.start(definition.key), runtime.supervisor.start(definition.key),
      ])
      expect(repeated.map((status) => status.pid)).toEqual([originalPid, originalPid])
      const otherKey = `${definition.key}-replacement`
      runtime.supervisor.register({ ...definition, key: otherKey })
      const stopped = runtime.supervisor.stop(definition.key)
      await Promise.resolve()
      expect(runtime.supervisor.status(definition.key).state).toBe('stopping')
      await expect(runtime.supervisor.start(otherKey)).rejects.toThrow(/already running/)
      await stopped
      expect(() => process.kill(originalPid, 0)).toThrow()
      expect((await runtime.supervisor.start(otherKey)).state).toBe('running')
    } finally {
      await runtime.shutdown()
    }
  })

  it('restores the App switch when its Backend cannot start', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-app-start-failure-'))
    roots.push(root)
    const source = path.join(root, 'source')
    await fs.cp(path.join(fixtureRoot, 'persistent-configured'), source, { recursive: true })
    await fs.writeFile(path.join(source, 'dist/backend/main.mjs'), 'process.exit(21)\n')
    await writePackageChecksums(source)
    const runtime = await new AppRuntimeHost({ rootDir: root, nodeExecutable, processOptions: { handshakeTimeoutMs: 200 } }).initialize()
    const appId = 'fixture.persistent-configured'
    await runtime.installFromDirectory(source, { enabled: false })
    await expect(runtime.setAppEnabled(appId, true)).rejects.toMatchObject({ code: 'APP_HANDSHAKE_FAILED' })
    expect(runtime.getInstallation(appId).enabled).toBe(false)
    expect((await runtime.getApp(appId)).instances.map((instance: any) => instance.id)).toEqual([defaultInstanceId(appId)])
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(0)
    await runtime.shutdown()
  })

  it('activates a newly registered version instead of leaving the old process alive', async () => {
    const runtime = await createRuntime('persistent-single')
    const appId = 'fixture.persistent-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    const key = runtime.runtimes.list(appId)[0].key
    const previousPid = runtime.supervisor.status(key).pid

    await installVersion(runtime, '2.0.0', () => {})
    expect(runtime.installations.get(appId)?.activeVersion).toBe('1.0.0')
    await runtime.registerInstalled(appId, '2.0.0')

    expect(runtime.installations.get(appId)?.activeVersion).toBe('2.0.0')
    expect(runtime.supervisor.status(key).state).toBe('running')
    expect(runtime.supervisor.status(key).pid).not.toBe(previousPid)
    await runtime.shutdown()
  })

  it('drops removed grants and does not auto-grant permissions added by an update', async () => {
    const runtime = await createRuntime('on-demand-single', {}, async (source) => {
      const manifestPath = path.join(source, 'app.moss.json')
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
      manifest.permissions = ['catalog:read', 'catalog:write']
      await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    })
    const appId = 'fixture.on-demand-single'
    expect(runtime.installations.get(appId)?.grants).toEqual(['catalog:read', 'catalog:write'])

    await installVersion(runtime, '2.0.0', (manifest) => {
      manifest.permissions = ['catalog:read', 'catalog:admin']
    })
    expect(runtime.installations.get(appId)?.grants).toEqual(['catalog:read', 'catalog:write'])
    const events: any[] = []
    runtime.events.on('event', (event) => events.push(event))
    await runtime.activateVersion(appId, '2.0.0')

    expect(runtime.installations.get(appId)?.grants).toEqual(['catalog:read'])
    expect(events).toContainEqual(expect.objectContaining({
      type: 'installation-changed',
      appId,
    }))
    await runtime.activateVersion(appId, '2.0.0', { grants: [] })
    expect(runtime.installations.get(appId)?.grants).toEqual([])
    await runtime.shutdown()
  })

  it('does not let manual restart bypass App and instance enable switches', async () => {
    const runtime = await createRuntime('persistent-single')
    const appId = 'fixture.persistent-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setAppEnabled(appId, false)
    await expect(runtime.restartInstance(appId, instanceId)).rejects.toMatchObject({ code: 'APP_DISABLED' })
    await runtime.setAppEnabled(appId, true)
    await runtime.setInstanceEnabled(appId, instanceId, false)
    await expect(runtime.restartInstance(appId, instanceId)).rejects.toMatchObject({ code: 'APP_INSTANCE_DISABLED' })
    await runtime.setInstanceEnabled(appId, instanceId, true)
    const key = runtime.runtimes.list(appId)[0].key
    const previousPid = runtime.supervisor.status(key).pid
    await runtime.restartInstance(appId, instanceId)
    expect(runtime.supervisor.status(key).pid).not.toBe(previousPid)
    await runtime.shutdown()
  })

  it('retires stale Backend records without deleting their saved data', async () => {
    const runtime = await createRuntime('persistent-configured')
    const appId = 'fixture.persistent-configured'
    const staleId = `${appId}--old`
    const stale = { ...runtime.instances.get(defaultInstanceId(appId)), id: staleId, config: { label: 'saved' } }
    await runtime.state.transaction((state) => { state.instances[staleId] = stale; return state })
    await runtime.runtimes.upsert({ ...runtime.runtimes.list(appId)[0], key: staleId, instanceId: staleId })
    const savedPath = path.join(runtime.dataDir, appId, 'instances', staleId, 'saved.txt')
    await fs.mkdir(path.dirname(savedPath), { recursive: true })
    await fs.writeFile(savedPath, 'saved')
    await runtime.reconcileApp(appId)
    expect((await runtime.getApp(appId))?.instances.map((instance: any) => instance.id)).toEqual([defaultInstanceId(appId)])
    expect(runtime.runtimes.list(appId).map((record) => record.instanceId)).toEqual([defaultInstanceId(appId)])
    expect(runtime.instances.get(staleId)?.config).toEqual({ label: 'saved' })
    expect(await fs.readFile(savedPath, 'utf8')).toBe('saved')
    expect(() => runtime.requireInstance(appId, staleId)).toThrow(/outside the caller scope/)
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)

    await installVersion(runtime, '3.0.0', async (manifest, source) => {
      delete manifest.backend
      manifest.ui = { entry: 'dist/ui/index.html' }
      await fs.mkdir(path.join(source, 'dist/ui'), { recursive: true })
      await fs.writeFile(path.join(source, 'dist/ui/index.html'), '<!doctype html><title>UI only</title>')
    })
    await runtime.activateVersion(appId, '3.0.0')
    expect((await runtime.getApp(appId))?.instances).toEqual([])
    expect(runtime.runtimes.list(appId)).toMatchObject([{ instanceId: defaultInstanceId(appId), desiredState: 'stopped' }])
    expect(runtime.supervisor.listStatuses()).toEqual([])
    await runtime.shutdown()
  })

  it('serializes concurrent version activations per App', async () => {
    const runtime = await createRuntime('persistent-single')
    const appId = 'fixture.persistent-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    await installVersion(runtime, '2.0.0', () => {})
    await installVersion(runtime, '3.0.0', () => {})
    await Promise.all([runtime.activateVersion(appId, '2.0.0'), runtime.activateVersion(appId, '3.0.0')])
    expect(runtime.installations.get(appId)?.activeVersion).toBe('3.0.0')
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    await runtime.shutdown()
  })

  it('validates action input and output and supports explicit cancellation', async () => {
    const runtime = await createRuntime('on-demand-single', {}, async (source) => {
      await fs.mkdir(path.join(source, 'schemas'), { recursive: true })
      await fs.writeFile(path.join(source, 'schemas/input.json'), JSON.stringify({
        type: 'object', required: ['value'], properties: { value: { type: 'number' } }, additionalProperties: false,
      }))
      await fs.writeFile(path.join(source, 'schemas/output.json'), JSON.stringify({
        type: 'object', required: ['instanceId'], properties: { instanceId: { type: 'integer' } },
      }))
      const manifestPath = path.join(source, 'app.moss.json')
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
      manifest.backend.actions[0] = { name: 'echo', inputSchema: 'schemas/input.json', outputSchema: 'schemas/output.json' }
      await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    })
    const appId = 'fixture.on-demand-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    await expect(runtime.invoke(appId, instanceId, 'echo', { value: 'invalid' })).rejects.toMatchObject({ code: 'APP_INVALID_ACTION_INPUT' })
    await expect(runtime.invoke(appId, instanceId, 'echo', { value: 1 })).rejects.toMatchObject({ code: 'APP_INVALID_ACTION_OUTPUT' })
    await runtime.shutdown()

    const slow = await createRuntime('slow-backend')
    const slowAppId = 'fixture.slow-backend'
    const slowInstanceId = defaultInstanceId(slowAppId)
    await slow.setInstanceEnabled(slowAppId, slowInstanceId, true)
    await slow.setAppEnabled(slowAppId, true)
    const pending = slow.invoke(slowAppId, slowInstanceId, 'wait', {}, { requestId: 'cancel-me', timeoutMs: 2000 })
    const deadline = Date.now() + 1000
    while (!slow.supervisor.listStatuses().some((item) => item.pendingActions === 1) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const queued = slow.invoke(slowAppId, slowInstanceId, 'wait', {}, { requestId: 'queued-cancel', timeoutMs: 2000 })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(slow.cancel(slowAppId, slowInstanceId, 'queued-cancel')).toBe(true)
    await expect(queued).rejects.toMatchObject({ code: 'APP_ACTION_CANCELED' })
    expect(slow.cancel(slowAppId, slowInstanceId, 'cancel-me')).toBe(true)
    await expect(pending).rejects.toMatchObject({ code: 'APP_ACTION_CANCELED' })
    await slow.shutdown()
  })

  it('does not restart a disabled instance to execute an already queued action', async () => {
    const runtime = await createRuntime('slow-backend')
    const appId = 'fixture.slow-backend'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    const running = runtime.invoke(appId, instanceId, 'wait', {}, { requestId: 'disable-running', timeoutMs: 2000 }).catch(error => error)
    const queued = runtime.invoke(appId, instanceId, 'wait', {}, { requestId: 'disable-queued', timeoutMs: 2000 }).catch(error => error)
    const deadline = Date.now() + 1000
    while (!runtime.supervisor.listStatuses().some((item) => item.pendingActions === 1) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await runtime.setInstanceEnabled(appId, instanceId, false)
    const codes = [(await running).code, (await queued).code].sort()
    expect(codes).toEqual(['APP_BACKEND_UNAVAILABLE', 'APP_INSTANCE_DISABLED'])
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(0)
    await runtime.shutdown()
  })

  it('rechecks App authorization after Backend startup before sending an Action', async () => {
    const runtime = await createRuntime('on-demand-single')
    const appId = 'fixture.on-demand-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true)
    const originalStart = runtime.supervisor.start.bind(runtime.supervisor)
    const originalStop = runtime.supervisor.stop.bind(runtime.supervisor)
    const originalSend = runtime.supervisor.send.bind(runtime.supervisor)
    let releaseStart!: () => void
    let releaseStop!: () => void
    let reportStarted!: () => void
    let reportStopping!: () => void
    const startGate = new Promise<void>(resolve => { releaseStart = resolve })
    const stopGate = new Promise<void>(resolve => { releaseStop = resolve })
    const started = new Promise<void>(resolve => { reportStarted = resolve })
    const stopping = new Promise<void>(resolve => { reportStopping = resolve })
    let actionMessages = 0
    runtime.supervisor.start = async (key, options) => {
      const status = await originalStart(key, options)
      reportStarted()
      await startGate
      return status
    }
    runtime.supervisor.stop = async key => {
      reportStopping()
      await stopGate
      return originalStop(key)
    }
    runtime.supervisor.send = (hosted, message, onError) => {
      if (message.type === 'action.invoke') actionMessages++
      return originalSend(hosted, message, onError)
    }
    let pending: Promise<any> | undefined
    let disabling: Promise<any> | undefined
    try {
      pending = runtime.invoke(appId, instanceId, 'echo', { value: 'stale' }).catch(error => error)
      await started
      disabling = runtime.setAppEnabled(appId, false)
      await stopping
      releaseStart()
      expect(await pending).toMatchObject({ code: 'APP_DISABLED' })
      expect(actionMessages).toBe(0)
      releaseStop()
      await disabling
    } finally {
      releaseStart()
      releaseStop()
      runtime.supervisor.start = originalStart
      runtime.supervisor.stop = originalStop
      runtime.supervisor.send = originalSend
      await pending?.catch(() => {})
      await disabling?.catch(() => {})
      await runtime.shutdown()
    }
  })

  it('preserves data, credentials, and instance configuration unless deletion is requested', async () => {
    const runtime = await createRuntime('persistent-configured', {}, async (source) => {
      const secretsPath = path.join(source, 'schemas/secrets.schema.json')
      const schema = JSON.parse(await fs.readFile(secretsPath, 'utf8'))
      schema.required = ['token']
      await fs.writeFile(secretsPath, `${JSON.stringify(schema, null, 2)}\n`)
    })
    const appId = 'fixture.persistent-configured'
    const instance = await configureBackend(runtime, appId, {
      displayName: 'Durable', config: { label: 'kept' }, secrets: { token: 'kept-secret' }, enabled: false,
    })
    const dataFile = path.join(runtime.dataDir, appId, 'instances', instance.id, 'value.txt')
    await fs.mkdir(path.dirname(dataFile), { recursive: true })
    await fs.writeFile(dataFile, 'kept')
    const source = path.join(runtime.rootDir, 'source')

    await runtime.uninstall(appId)
    expect(runtime.instances.get(instance.id)?.config).toEqual({ label: 'kept' })
    expect(await runtime.credentials.get(appId, instance.id)).toEqual({ token: 'kept-secret' })
    expect(await fs.readFile(dataFile, 'utf8')).toBe('kept')

    await runtime.installFromDirectory(source)
    expect((await runtime.getApp(appId))?.instances[0]?.displayName).toBe('Durable')
    await runtime.setInstanceEnabled(appId, instance.id, true)
    await expect(runtime.clearInstanceCredentials(appId, instance.id)).rejects.toThrow(/Disable the App/)
    await runtime.setAppEnabled(appId, false)
    await runtime.clearInstanceCredentials(appId, instance.id)
    expect(await runtime.credentials.get(appId, instance.id)).toEqual({})
    await runtime.setAppEnabled(appId, true)
    await expect(runtime.setInstanceEnabled(appId, instance.id, true)).rejects.toMatchObject({ code: 'APP_INVALID_ACTION_INPUT' })
    await runtime.uninstall(appId, { deleteData: true, deleteCredentials: true })
    expect(runtime.instances.get(instance.id)).toBeNull()
    expect(await runtime.credentials.get(appId, instance.id)).toEqual({})
    await expect(fs.stat(dataFile)).rejects.toMatchObject({ code: 'ENOENT' })
    await runtime.shutdown()
  })

  it('clears preserved secret markers when credentials are deleted without deleting data', async () => {
    const runtime = await createRuntime('persistent-configured')
    const appId = 'fixture.persistent-configured'
    const instance = await configureBackend(runtime, appId, {
      displayName: 'Credentials', secrets: { token: 'remove-me' }, enabled: false,
    })
    await runtime.uninstall(appId, { deleteCredentials: true })
    expect(await runtime.credentials.get(appId, instance.id)).toEqual({})
    expect(runtime.instances.get(instance.id)?.secretRefs).toEqual({})
    await runtime.shutdown()
  })

  it('rejects a Backend that sends ready before hello and init', async () => {
    await expect(createRuntime('persistent-single', { handshakeTimeoutMs: 300 }, async (source) => {
      await fs.writeFile(path.join(source, 'dist/backend/main.mjs'), `
const payload = { generation: Number(process.env.MOSS_APP_GENERATION), launchToken: process.env.MOSS_APP_LAUNCH_TOKEN }
process.send?.({ version: 1, id: 'early', type: 'service.ready', timestamp: Date.now(), payload })
setInterval(() => {}, 1000)
`)
    })).rejects.toMatchObject({ code: 'APP_HANDSHAKE_FAILED' })
  })

  it('does not mark a Backend running when it exits immediately after ready', async () => {
    const runtime = await createRuntime('persistent-single', { handshakeTimeoutMs: 300 }, async (source) => {
      await fs.writeFile(path.join(source, 'dist/backend/main.mjs'), `
const identity = { generation: Number(process.env.MOSS_APP_GENERATION), launchToken: process.env.MOSS_APP_LAUNCH_TOKEN }
const send = (type, payload, id = crypto.randomUUID()) => process.send?.({ version: 1, id, type, timestamp: Date.now(), payload: { ...payload, ...identity } })
process.on('message', (message) => {
  if (message.type === 'service.init') { send('service.ready', {}, message.id); process.exit(24) }
})
send('service.hello', { appId: process.env.MOSS_APP_ID, version: process.env.MOSS_APP_VERSION, apiVersion: 1, instanceId: process.env.MOSS_APP_INSTANCE_ID })
`)
    })
    const appId = 'fixture.persistent-single'
    const instanceId = defaultInstanceId(appId)
    await runtime.setInstanceEnabled(appId, instanceId, true)
    await runtime.setAppEnabled(appId, true).catch(() => {})
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(runtime.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(0)
    await runtime.shutdown()
  })

  it('restores enabled state independently of App windows', async () => {
    const first = await createRuntime('persistent-single')
    const appId = 'fixture.persistent-single'
    const instanceId = defaultInstanceId(appId)
    await first.setInstanceEnabled(appId, instanceId, true)
    await first.setAppEnabled(appId, true)
    expect(first.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    const root = first.rootDir
    await first.shutdown()

    const restored = await new AppRuntimeHost({
      rootDir: root,
      nodeExecutable,
      processOptions: { handshakeTimeoutMs: 2000, shutdownTimeoutMs: 200, killTimeoutMs: 100 },
    }).initialize()
    expect(restored.installations.get(appId)?.enabled).toBe(true)
    expect(restored.instances.get(instanceId)?.enabled).toBe(true)
    expect(restored.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    await restored.shutdown()
  })

  it('keeps Preview state and processes isolated from the published runtime', async () => {
    const published = await createRuntime('on-demand-single')
    const preview = await createRuntime('on-demand-single', { idleTimeoutMs: 500 })
    const appId = 'fixture.on-demand-single'
    const instanceId = defaultInstanceId(appId)
    await published.setInstanceEnabled(appId, instanceId, false)
    await published.setAppEnabled(appId, false)
    await preview.setInstanceEnabled(appId, instanceId, true)
    await preview.setAppEnabled(appId, true)
    await preview.invoke(appId, instanceId, 'echo', { preview: true })
    expect(preview.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(1)
    expect(published.installations.get(appId)?.enabled).toBe(false)
    expect(published.instances.get(instanceId)?.enabled).toBe(false)
    expect(published.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(0)
    await preview.shutdown()
    expect(preview.supervisor.listStatuses().filter((item) => item.state === 'running')).toHaveLength(0)
    await published.shutdown()
  })
})
