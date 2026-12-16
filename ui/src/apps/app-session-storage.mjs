import fs from 'node:fs/promises'
import path from 'node:path'
import { isCrossAppInvocation } from '../../../packages/app-runtime/src/app-capabilities/index.mjs'

const safe = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value)
const inside = (root, file) => { const rel = path.relative(root, file); return rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel) }
const cleanup = Symbol('session storage cleanup')
const mutations = new Set(['tasks.start', 'files.import', 'files.pick'])
const markerName = '.moss-session.json'
const missing = error => ['ENOENT', 'ENOTDIR'].includes(error.code)
const directories = async root => (await fs.readdir(root, { withFileTypes: true }).catch(error => {
  if (missing(error)) return []
  throw error
})).filter(entry => entry.isDirectory() && safe(entry.name)).map(entry => entry.name)

async function rewriteMetadata(directory, rewrite) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) await rewriteMetadata(file, rewrite)
    else if (entry.isFile() && entry.name.endsWith('.json')) {
      const content = await fs.readFile(file, 'utf8')
      let value
      try { value = JSON.parse(content) } catch { continue }
      const updated = JSON.stringify(rewrite(value))
      if (updated !== JSON.stringify(value)) await fs.writeFile(file, updated)
    }
  }
}

function rewriteReferences(value, replace, from, to) {
  if (typeof value === 'string') {
    value = replace(value)
    return from === to ? value : value.replace(/([?&]session=)([a-zA-Z0-9._-]+)/g, (match, prefix, id) => id === from ? prefix + to : match)
  }
  if (Array.isArray(value)) return value.map(item => rewriteReferences(item, replace, from, to))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'sessionId' && item === from ? to : rewriteReferences(item, replace, from, to)]))
  return value
}

function replaceDirectory(value, from, to) {
  return value === from ? to : value.replaceAll(from + path.sep, to + path.sep)
}

/** Workspace ownership comes from Main's session records, never from tool arguments. */
export function createAppSessionStorage({ getSession, getSessions = () => [], createSession, getRuntime }) {
  const closing = new Set(), bindings = new Map(), pendingBindings = new Map(), preparations = new Map(), migrations = new Map()
  function record(id, allowClosing = false) {
    const session = getSession(id)
    if (!session || session.agentMode === 'remote-direct' || (!allowClosing && (session.deleted || session.deleting || closing.has(id)))) throw new Error('会话已关闭或不可用于 App 创作')
    return session
  }
  async function resolveScope(appId, instanceId, sessionId, { create = false, allowClosing = false, privateStorage, mode } = {}) {
    if (![appId, instanceId, sessionId].every(safe)) throw new Error('会话存储标识无效')
    const session = record(sessionId, allowClosing)
    const workspace = session.workspace ? await fs.realpath(session.workspace) : null
    const runtime = getRuntime()
    if (privateStorage === undefined) {
      const manifest = (await runtime?.getActivePackage?.(appId))?.manifest
      privateStorage = manifest?.backend?.sessionDirectory === 'private'
    }
    if (privateStorage && !runtime?.appDataPath) throw new Error('App 私有会话存储不可用')
    const requestedRoot = privateStorage ? runtime.dataDir : workspace
    const privateDirectory = privateStorage && runtime.appDataPath(requestedRoot, appId, 'instances', instanceId, 'sessions', sessionId)
    const legacy = privateStorage && mode !== 'empty' && !await fs.lstat(privateDirectory).then(() => true, error => { if (missing(error)) return false; throw error })
      ? await resolveScope(appId, instanceId, sessionId, { allowClosing, privateStorage: false }).catch(error => { if (missing(error)) return null; throw error })
      : null
    if (privateStorage && (create || legacy)) await fs.mkdir(requestedRoot, { recursive: true, mode: 0o700 })
    const sessionRoot = await fs.realpath(requestedRoot)
    const parts = privateStorage ? path.relative(requestedRoot, privateDirectory).split(path.sep) : ['artifacts', appId, sessionId]
    let directory = sessionRoot
    for (const part of parts.slice(0, -1)) {
      directory = path.join(directory, part)
      if (create || legacy) await fs.mkdir(directory, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error })
      const resolved = await fs.realpath(directory)
      if (!inside(sessionRoot, resolved) || resolved !== directory) throw new Error('会话产物目录不能指向会话目录以外或符号链接')
    }
    const parent = directory
    directory = path.join(parent, parts.at(-1))
    const marker = path.join(directory, markerName)
    if (legacy) {
      if (!migrations.has(directory)) {
        const migration = (async () => {
          if (await fs.lstat(directory).then(() => true, error => { if (missing(error)) return false; throw error })) return
          const stage = await fs.mkdtemp(path.join(parent, '.migrate-'))
          try {
            await copyScope(legacy.directory, stage)
            await rewriteMetadata(stage, value => rewriteReferences(value, item => replaceDirectory(item, legacy.directory, directory), sessionId, sessionId))
            await fs.writeFile(path.join(stage, markerName), JSON.stringify({ sessionId, appId, instanceId }), { mode: 0o600 })
            await fs.rename(stage, directory)
          } finally { await fs.rm(stage, { recursive: true, force: true }) }
        })().finally(() => migrations.delete(directory))
        migrations.set(directory, migration)
      }
      await migrations.get(directory)
    }
    if (create) await fs.mkdir(directory, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error })
    if (await fs.realpath(directory) !== directory) throw new Error('会话产物目录不能指向符号链接')
    if (create) await fs.writeFile(marker, JSON.stringify({ sessionId, appId, instanceId }), { flag: 'wx', mode: 0o600 }).catch(error => { if (error.code !== 'EEXIST') throw error })
    const owner = JSON.parse(await fs.readFile(marker, 'utf8'))
    if (owner.sessionId !== sessionId || owner.appId !== appId || owner.instanceId !== instanceId) throw new Error('会话产物归属不匹配')
    record(sessionId, allowClosing)
    return { sessionId, workspace, directory }
  }
  function copyScope(source, destination) {
    return fs.cp(source, destination, { recursive: true, filter: async file => {
      if (path.basename(file) === markerName) return false
      if ((await fs.lstat(file)).isSymbolicLink()) throw new Error('创作产物包含符号链接，无法独立复制')
      return true
    } })
  }
  function scope(appId, instanceId, sessionId, options = {}) {
    const pending = resolveScope(appId, instanceId, sessionId, options)
    if (options.create || options.privateStorage !== false) {
      if (!preparations.has(sessionId)) preparations.set(sessionId, new Set())
      const group = preparations.get(sessionId)
      group.add(pending)
      void pending.finally(() => { group.delete(pending); if (!group.size) preparations.delete(sessionId) }).catch(() => {})
    }
    return pending
  }
  async function ownedScopes(session) {
    const found = []
    const runtime = getRuntime()
    if (runtime?.appDataPath) {
      // Include retained data even when the App has been uninstalled.
      const ownerRoot = runtime.appDataPath(runtime.dataDir, '.')
      for (const appId of await directories(ownerRoot)) {
        const instances = path.join(ownerRoot, appId, 'instances')
        for (const instanceId of await directories(instances)) {
          const directory = path.join(instances, instanceId, 'sessions', session.id)
          if (!await fs.lstat(directory).then(stat => stat.isDirectory(), error => { if (missing(error)) return false; throw error })) continue
          const storage = await scope(appId, instanceId, session.id, { privateStorage: true, allowClosing: true, mode: 'empty' }).catch(error => { if (missing(error)) return null; throw error })
          if (storage) found.push({ ...storage, appId, instanceId, private: true })
        }
      }
    }
    const parent = path.join(session.workspace, 'artifacts')
    if (await fs.lstat(parent).then(stat => stat.isSymbolicLink(), error => { if (missing(error)) return false; throw error })) return found
    for (const appId of await directories(parent)) {
      const marker = path.join(parent, appId, session.id, markerName)
      const owner = await fs.readFile(marker, 'utf8').then(JSON.parse).catch(error => { if (missing(error)) return null; throw error })
      if (!owner || owner.sessionId !== session.id || owner.appId !== appId || !safe(owner.instanceId)) continue
      const storage = await scope(appId, owner.instanceId, session.id, { privateStorage: false, allowClosing: true })
      found.push({ ...storage, appId, instanceId: owner.instanceId })
    }
    return found
  }
  return {
    scope,
    async forkSession(sourceId, targetId) {
      const source = record(sourceId), target = record(targetId)
      const [sourceWorkspace, targetWorkspace] = await Promise.all([fs.realpath(source.workspace), fs.realpath(target.workspace)])
      const pairs = []
      for (const original of await ownedScopes(source)) {
        const { appId, instanceId } = original
        const existing = pairs.find(pair => pair.appId === appId && pair.instanceId === instanceId)
        if (existing) {
          existing.legacyDirectory = original.directory
          continue
        }
        const pending = await fs.readdir(path.join(original.directory, 'jobs', '.pending')).catch(error => { if (missing(error)) return []; throw error })
        const state = await fs.readFile(path.join(original.directory, 'workspace.json'), 'utf8').then(JSON.parse).catch(error => { if (missing(error)) return null; throw error })
        if (pending.length || state?.tasks?.some(task => ['queued', 'running', 'canceling'].includes(task.status))) throw new Error('创作任务仍在运行，请完成后再分叉会话')
        const copy = await scope(appId, instanceId, targetId, { create: true, privateStorage: Boolean(original.private), mode: 'empty' })
        if ((await fs.readdir(copy.directory)).some(name => name !== markerName)) throw new Error('分叉会话的产物目录已存在')
        pairs.push({ original, copy, appId, instanceId })
      }
      const rewrite = value => pairs.length ? rewriteReferences(value, item => {
        for (const { original, copy, legacyDirectory } of pairs) {
          item = replaceDirectory(item, original.directory, copy.directory)
          if (legacyDirectory) item = replaceDirectory(item, legacyDirectory, copy.directory)
        }
        return replaceDirectory(item, sourceWorkspace, targetWorkspace)
      }, sourceId, targetId) : value
      for (const { original, copy, appId } of pairs) {
        await copyScope(original.directory, copy.directory)
        await rewriteMetadata(copy.directory, rewrite)
        const oldCopy = path.join(targetWorkspace, 'artifacts', appId, sourceId)
        if (sourceWorkspace !== targetWorkspace && await fs.realpath(oldCopy).catch(() => null) === oldCopy) {
          const oldOwner = await fs.readFile(path.join(oldCopy, markerName), 'utf8').then(JSON.parse).catch(() => null)
          if (oldOwner?.sessionId === sourceId && oldOwner.appId === appId) await fs.rm(oldCopy, { recursive: true, force: true })
        }
      }
      return rewrite
    },
    async pendingScopes(appId, instanceId) {
      const found = []
      for (const session of getSessions()) {
        if (session.deleted || session.deleting || closing.has(session.id) || session.agentMode === 'remote-direct') continue
        try {
          const storage = await scope(appId, instanceId, session.id)
          const pending = path.join(storage.directory, 'jobs', '.pending')
          const queue = await fs.lstat(pending).catch(() => null)
          const hasQueue = queue?.isDirectory() && (await fs.readdir(pending)).some(id => /^[a-f0-9-]{36}$/.test(id))
          const state = await fs.readFile(path.join(storage.directory, 'workspace.json'), 'utf8').then(JSON.parse).catch(() => null)
          if (hasQueue || state?.tasks?.some(task => ['queued', 'running', 'canceling'].includes(task.status))) found.push(storage)
        } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error }
      }
      return found
    },
    async removeSessionFiles(sessionId) {
      if (getSession(sessionId)?.agentMode === 'remote-direct') return
      for (const storage of await ownedScopes(record(sessionId, true))) {
        await fs.rm(storage.directory, { recursive: true, force: true })
      }
    },
    assertSession(sessionId) { record(sessionId) },
    async prepare({ appId, instanceId, actionName, input, options, manifest }) {
      if (manifest.backend?.storage !== 'session') return { input, options }
      const invocation = options.invocation || {}
      const background = isCrossAppInvocation(invocation)
      const runtime = background ? getRuntime() : null
      const binding = background ? JSON.stringify([
        'cross-app', options.principal?.key, appId, instanceId, runtime?.getInstallation(appId)?.incarnationId,
        invocation.callerAppId, invocation.callerInstanceId,
        runtime?.getInstallation(invocation.callerAppId)?.incarnationId,
        runtime?.instances.get(invocation.callerInstanceId)?.incarnationId,
        runtime?.instances.get(instanceId)?.incarnationId,
      ]) : `${appId}:${instanceId}:${options.sourceId || invocation.origin || 'ui'}`
      let sessionId = background ? bindings.get(binding) : invocation.sessionId
      if (input?.uri) {
        const uri = new URL(input.uri), owner = uri.searchParams.get('session')
        if (owner) {
          if ((background || sessionId) && sessionId !== owner) throw new Error('作品属于其他会话，请先显式导入文件')
          sessionId = owner; uri.searchParams.delete('session'); input = { ...input, uri: uri.href }
        }
      }
      if (!sessionId && invocation.surface === 'app') sessionId = bindings.get(binding)
      if (!sessionId && invocation.surface === 'app' && mutations.has(actionName)) {
        if (!pendingBindings.has(binding)) pendingBindings.set(binding, Promise.resolve().then(() => createSession(appId, manifest.displayName, { background })).then(session => {
          bindings.set(binding, session.id); return session.id
        }).finally(() => pendingBindings.delete(binding)))
        sessionId = await pendingBindings.get(binding)
      }
      const isCleanup = options[cleanup] === true
      if (actionName === 'session.close' && !isCleanup) throw new Error('会话清理由宿主管理')
      if (!sessionId) {
        if (mutations.has(actionName)) throw new Error('请在会话中调用创作工具')
        return { input, options: { ...options, invocation: { ...invocation, storage: null } } }
      }
      // Resource listings and other read-only calls happen whenever the chat
      // composer refreshes. They must be able to inspect an App without
      // provisioning a session workspace on disk. A session scope is created
      // only by actions that can actually mutate App state; existing scopes
      // remain available to read-only actions.
      let storage
      try {
        storage = await scope(appId, instanceId, sessionId, {
          create: !isCleanup && mutations.has(actionName),
          allowClosing: isCleanup,
          privateStorage: manifest.backend.sessionDirectory === 'private',
        })
      } catch (error) {
        if (!isCleanup && !mutations.has(actionName) && error?.code === 'ENOENT') {
          return { input, options: { ...options, invocation: { ...invocation, storage: null } } }
        }
        throw error
      }
      const authorize = options.authorizeDispatch
      return { input, options: { ...options, invocation: { ...invocation, sessionId, workspace: storage.workspace, storage },
        authorizeDispatch: () => { record(sessionId, isCleanup); authorize?.() } } }
    },
    async closeSession(sessionId) {
      if (getSession(sessionId)?.agentMode === 'remote-direct') return
      closing.add(sessionId)
      await Promise.allSettled([...(preparations.get(sessionId) || [])])
      const runtime = getRuntime()
      if (!runtime) return
      for (const installation of runtime.installations.list()) {
        const pkg = await runtime.getActivePackage(installation.appId).catch(() => null)
        if (pkg?.manifest.backend?.storage !== 'session') continue
        const instance = runtime.resolveContributionInstance(installation.appId)
        const runtimeRecord = runtime.runtimeForInstance(installation.appId, instance.id)
        const process = runtimeRecord && runtime.supervisor.processes.get(runtimeRecord.key)
        if (!process) continue
        if (!['running', 'starting'].includes(process.state)) { await runtime.supervisor.stop(runtimeRecord.key); continue }
        const exists = await scope(installation.appId, instance.id, sessionId, { allowClosing: true }).catch(error => { if (error.code === 'ENOENT') return null; throw error })
        if (!exists) continue
        try {
          await runtime.invoke(installation.appId, instance.id, 'session.close', {}, {
            [cleanup]: true, invocation: { surface: 'app', origin: 'session-cleanup', sessionId }, timeoutMs: 30000,
          })
        } catch (error) {
          // Stop/reap the process tree before allowing deletion after a failed acknowledgement.
          await runtime.supervisor.stop(runtimeRecord.key)
        }
      }
      for (const [key, id] of bindings) if (id === sessionId) bindings.delete(key)
    },
  }
}
