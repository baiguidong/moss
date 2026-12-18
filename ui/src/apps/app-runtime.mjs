import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import yauzl from 'yauzl'
import {
  createCredentialCipher,
  createCredentialEncryptionHeader,
  createCredentialMasterKeyStore,
  getMossCredentialMasterKeyPaths,
  readPrivateFile,
  withPrivateFileLockSync,
  writePrivateFileAtomic,
} from '../../../shared/security/credential-crypto.mjs'
import { AppRuntimeHost, validateAppPackage } from '../../../packages/app-runtime/src/index.mjs'

const CREDENTIAL_VERSION = 1

function isObject(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value) }

export class AppCredentialAdapter {
  constructor(mossHome) {
    this.storagePath = path.join(mossHome, 'credentials', 'app-secrets.json')
    const keyPaths = getMossCredentialMasterKeyPaths(mossHome)
    this.keys = createCredentialMasterKeyStore({ primaryPath: keyPaths.primaryPath, backupPath: keyPaths.backupPath })
    this.identity = 'moss-app-credentials'
    this.scope = 'app-instance-secrets'
  }

  readDocument() {
    if (!fs.existsSync(this.storagePath)) return { values: {}, document: null, masterKey: null }
    const document = JSON.parse(readPrivateFile(this.storagePath).toString('utf8'))
    if (document.version !== CREDENTIAL_VERSION || !isObject(document.values)) throw new Error('Unsupported App credential file')
    const masterKey = this.keys.loadMatching((candidate) => {
      createCredentialCipher({ identity: this.identity, scope: this.scope, masterKey: candidate, header: document.encryption })
      return true
    })
    if (!masterKey) throw new Error('App credential master key is missing')
    const cipher = createCredentialCipher({ identity: this.identity, scope: this.scope, masterKey, header: document.encryption })
    const values = {}
    for (const [scopeKey, records] of Object.entries(document.values)) {
      values[scopeKey] = {}
      for (const [field, envelope] of Object.entries(records || {})) {
        values[scopeKey][field] = cipher.decryptString(envelope, JSON.stringify([scopeKey, field]))
      }
    }
    return { values, document, masterKey }
  }

  update(mutator) {
    return withPrivateFileLockSync(this.storagePath, () => {
      const current = this.readDocument()
      const values = mutator(structuredClone(current.values))
      const masterKey = current.masterKey || this.keys.loadOrCreate()
      const encryption = current.document?.encryption || createCredentialEncryptionHeader({ identity: this.identity, masterKey })
      const cipher = createCredentialCipher({ identity: this.identity, scope: this.scope, masterKey, header: encryption })
      const encrypted = {}
      for (const [scopeKey, records] of Object.entries(values || {})) {
        encrypted[scopeKey] = {}
        for (const [field, value] of Object.entries(records || {})) {
          encrypted[scopeKey][field] = cipher.encryptString(String(value), JSON.stringify([scopeKey, field]))
        }
      }
      writePrivateFileAtomic(this.storagePath, `${JSON.stringify({ version: CREDENTIAL_VERSION, encryption, values: encrypted }, null, 2)}\n`)
      return values
    })
  }

  scopeKey(appId, instanceId) { return `${appId}/${instanceId}` }
  async get(appId, instanceId) { return this.readDocument().values[this.scopeKey(appId, instanceId)] || {} }
  async set(appId, instanceId, values) {
    this.update((all) => { all[this.scopeKey(appId, instanceId)] = { ...(values || {}) }; return all })
  }
  async remove(appId, instanceId) {
    this.update((all) => { delete all[this.scopeKey(appId, instanceId)]; return all })
  }
  async removeApp(appId) {
    this.update((all) => {
      for (const key of Object.keys(all)) if (key.startsWith(`${appId}/`)) delete all[key]
      return all
    })
  }
}

function openZip(zipPath) {
  return new Promise((resolve, reject) => yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true }, (error, zip) => error ? reject(error) : resolve(zip)))
}

export async function extractAppArchive(zipPath, destination, limits = {}) {
  const maxFiles = limits.maxFiles || 10_000
  const maxFileBytes = limits.maxFileBytes || 128 * 1024 * 1024
  const maxArchiveBytes = limits.maxArchiveBytes || 512 * 1024 * 1024
  const zip = await openZip(zipPath)
  const seen = new Set()
  let count = 0
  let totalBytes = 0
  await fsp.mkdir(destination, { recursive: true })
  return new Promise((resolve, reject) => {
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      try { zip.close() } catch {}
      reject(error)
    }
    zip.on('error', fail)
    zip.on('entry', (entry) => {
      const normalized = path.posix.normalize(entry.fileName.replaceAll('\\', '/'))
      if (!normalized || normalized.startsWith('../') || normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized) || path.isAbsolute(normalized) || seen.has(normalized)) {
        fail(new Error(`Unsafe or duplicate App archive path: ${entry.fileName}`)); return
      }
      seen.add(normalized)
      count += 1
      totalBytes += entry.uncompressedSize
      const mode = (entry.externalFileAttributes >>> 16) & 0xffff
      if ((mode & 0o170000) === 0o120000) { fail(new Error(`Symbolic links are not allowed: ${entry.fileName}`)); return }
      if (count > maxFiles || entry.uncompressedSize > maxFileBytes || totalBytes > maxArchiveBytes) {
        fail(new Error('App archive exceeds installation limits')); return
      }
      const outputPath = path.resolve(destination, normalized)
      if (!outputPath.startsWith(`${path.resolve(destination)}${path.sep}`)) { fail(new Error(`Archive path escapes staging: ${entry.fileName}`)); return }
      if (normalized.endsWith('/')) {
        fsp.mkdir(outputPath, { recursive: true }).then(() => zip.readEntry(), fail)
        return
      }
      zip.openReadStream(entry, async (error, stream) => {
        if (error) { fail(error); return }
        try {
          await fsp.mkdir(path.dirname(outputPath), { recursive: true })
          const file = fs.createWriteStream(outputPath, { flags: 'wx', mode: mode & 0o111 ? 0o700 : 0o600 })
          stream.on('error', (streamError) => { file.destroy(); fail(streamError) })
          stream.pipe(file)
          file.on('finish', () => zip.readEntry())
          file.on('error', fail)
        } catch (writeError) { fail(writeError) }
      })
    })
    zip.on('end', () => {
      if (settled) return
      settled = true
      resolve(destination)
    })
    zip.readEntry()
  })
}

export async function installAppArchive(runtime, archivePath, options = {}) {
  const staging = await fsp.mkdtemp(path.join(os.tmpdir(), 'moss-app-install-'))
  try {
    options.onProgress?.({ phase: 'extracting' })
    if (!await runtime?.extractArchive?.(archivePath, staging)) await extractAppArchive(archivePath, staging)
    const install = options.installPackage || (packageRoot => runtime.installFromDirectory(packageRoot))
    let packageRoot = staging
    if (!fs.existsSync(path.join(packageRoot, 'app.moss.json'))) {
      const markerFile = path.join(staging, 'offline.json')
      const markerSize = (await fsp.stat(markerFile).catch(() => null))?.size
      if (markerSize && markerSize <= 64 * 1024) {
        const marker = JSON.parse(await fsp.readFile(markerFile, 'utf8'))
        if (marker?.format === 1 && marker.appArchive) return await installOfflineApp(runtime, staging, marker, install)
      }
      const entries = await fsp.readdir(staging, { withFileTypes: true })
      const candidates = entries.filter(entry => entry.isDirectory() && entry.name !== '__MACOSX'
        && fs.existsSync(path.join(staging, entry.name, 'app.moss.json')))
      if (candidates.length !== 1) {
        const reason = candidates.length > 1 ? '包含多个 App，无法确定要安装哪一个' : '根目录或单层目录中缺少 app.moss.json'
        throw new Error(`无法安装「${path.basename(archivePath)}」：${reason}。请选择单个 Moss App 的安装包。`)
      }
      packageRoot = path.join(staging, candidates[0].name)
    }
    return await install(packageRoot)
  } finally {
    await fsp.rm(staging, { recursive: true, force: true })
  }
}

async function installOfflineApp(runtime, staging, marker, install) {
  const platform = `${process.platform}-${process.arch}`
  if (marker.platform !== platform) throw new Error(`离线包的平台为 ${marker.platform}，当前平台为 ${platform}。`)
  if (typeof marker.appArchive !== 'string' || !/^[\w.+-]+\.zip$/.test(marker.appArchive)
    || !Array.isArray(marker.resources) || !marker.resources.length
    || new Set(marker.resources).size !== marker.resources.length
    || marker.resources.some(name => typeof name !== 'string' || !/^[\w.+-]+$/.test(name) || name === marker.appArchive || name === 'offline.json' || name === '.' || name === '..')) {
    throw new Error('离线包清单无效。')
  }
  const packageRoot = path.join(staging, 'app')
  const archive = path.join(staging, marker.appArchive)
  if (!await runtime?.extractArchive?.(archive, packageRoot)) await extractAppArchive(archive, packageRoot)
  const { manifest } = await validateAppPackage(packageRoot)
  if (marker.appId !== manifest.id || marker.version !== manifest.version) throw new Error('离线包与内含 App 的标识或版本不匹配。')

  const directory = path.join(runtime.appsDir, manifest.id, 'offline-kits')
  await fsp.mkdir(directory, { recursive: true })
  const temporary = await fsp.mkdtemp(path.join(directory, '.staging-'))
  const destination = path.join(directory, `${manifest.version}-${randomUUID()}`)
  let published = false
  try {
    for (const name of ['offline.json', ...marker.resources]) {
      const file = path.join(staging, name)
      if (!(await fsp.stat(file)).isFile()) throw new Error(`离线包资源无效：${name}`)
      await fsp.copyFile(file, path.join(temporary, name))
    }
    await fsp.rename(temporary, destination)
    published = true
    return await install(packageRoot)
  } catch (error) {
    if (published) await fsp.rm(destination, { recursive: true, force: true })
    throw error
  } finally {
    await fsp.rm(temporary, { recursive: true, force: true })
  }
}

export async function createAppRuntime(options) {
  const runtime = new AppRuntimeHost({
    automaticStartAllowed: options.automaticStartAllowed,
    getManifestMetadata: options.getManifestMetadata,
    prepareBackend: options.prepareBackend,
    prepareAppInvocation: options.prepareAppInvocation,
    pendingSessionScopes: options.pendingSessionScopes,
    shouldRestoreInstance: options.shouldRestoreInstance,
    rootDir: options.mossHome,
    beforeAppDeactivation: options.beforeAppDeactivation,
    nativeAdapterHost: options.nativeAdapterHost,
    nativePublishers: options.nativePublishers,
    allowUnsignedNative: options.allowUnsignedNative ?? Boolean(options.confirmUnsignedNative),
    confirmUnsignedNative: options.confirmUnsignedNative,
    capabilityAvailability: options.capabilityAvailability,
    appsDir: options.appsDir,
    dataDir: path.join(options.mossHome, 'apps-data'),
    runtimeDir: path.join(options.mossHome, 'apps-runtime'),
    nodeExecutable: options.nodeExecutable,
    packageChecksums: options.packageChecksums,
    stagePackage: options.stagePackage,
    processOptions: { appLease: options.appLease, launchApp: options.launchApp },
    trustedPublishers: options.trustedPublishers,
    requireTrustedPublisher: options.requireTrustedPublisher,
    credentialAdapter: new AppCredentialAdapter(options.mossHome),
    hostCapabilityOptions: {
      ...(options.hostCapabilityOptions || {}),
      protocols: options.hostProtocols || options.hostCapabilityOptions?.protocols || [],
    },
  })
  runtime.extractArchive = options.extractArchive
  for (const [protocol, handlers] of Object.entries(options.hostHandlers || {})) {
    for (const [method, handler] of Object.entries(handlers || {})) {
      runtime.registerHostHandler(protocol, method, handler)
    }
  }
  runtime.events.on('event', (event) => options.onEvent?.(event))
  // Host handlers need this runtime before initialize restores persistent Backends.
  await options.onCreated?.(runtime)
  await runtime.initialize({ restore: !options.deferRestore })
  return runtime
}
