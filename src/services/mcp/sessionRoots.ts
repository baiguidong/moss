import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { getAdditionalDirectoriesForMossMd, getOriginalCwd, getSessionId } from '../../bootstrap/state.js'
import { validateDirectoryForWorkspace } from '../../commands/add-dir/validation.js'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import { getSettings_DEPRECATED } from '../../utils/settings/settings.js'
import { hasUncOrDevicePrefix } from '../../utils/uncPath.js'

export function createRepoRootRegistry(cwd: string, launchDirs: string[]) {
  const registered = new Set<string>()
  const canonical = (path: string) => realpath(path).catch(() => null)
  const roots = [cwd, ...launchDirs].map(dir => {
    const path = resolve(cwd, dir)
    return { path, initial: canonical(path) }
  })
  const validRoots = async () => {
    const paths = await Promise.all(roots.map(async root => {
      const initial = await root.initial
      return initial && await canonical(root.path) === initial ? initial : null
    }))
    return paths.filter((path): path is string => path !== null)
  }
  const contains = (base: string, path: string) => {
    const rel = relative(base, path)
    return rel !== '' && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
  }
  return {
    async register(directory: string) {
      const invalid = { error: 'register_repo_root: target path could not be resolved' }
      if (!directory || typeof directory !== 'string' || directory.includes('\0') || hasUncOrDevicePrefix(directory)) {
        return invalid
      }
      const path = await canonical(resolve(cwd, directory))
      if (!path) return invalid
      if (!(await stat(path).catch(() => null))?.isDirectory()) {
        return { error: 'register_repo_root: target is not a directory' }
      }
      const current = await validRoots()
      if (current.includes(path) || registered.has(path)) {
        return { error: 'register_repo_root: already a registered working directory' }
      }
      if (!current.some(root => contains(root, path))) {
        return { error: 'register_repo_root: target is not under a launch working directory' }
      }
      registered.add(path)
      return { directory: path }
    },
    async list() {
      if (!registered.size) return []
      const current = await validRoots()
      const result: string[] = []
      for (const path of registered) {
        if (
          current.some(root => contains(root, path)) &&
          (await canonical(path)) === path &&
          (await stat(path).catch(() => null))?.isDirectory()
        ) result.push(path)
      }
      return result
    },
  }
}

// Headless CLI streams each own their launch roots. Embedded runtimes use
// their own workspace scopes and never see these additions.
let cliRegistry: { id: string; registry: ReturnType<typeof createRepoRootRegistry> } | undefined
export function startCliRootRegistration() {
  const registry = createRepoRootRegistry(getOriginalCwd(), getAdditionalDirectoriesForMossMd())
  cliRegistry = { id: getSessionId(), registry }
  return registry
}

export async function withRegisteredRoots(roots: { uri: string }[], id: string) {
  if (!cliRegistry || cliRegistry.id !== id || getSessionId() !== id) return roots
  const additions = await cliRegistry.registry.list()
  if (!additions.length) return roots
  const uris = new Set(roots.map(root => root.uri))
  for (const path of additions) uris.add(pathToFileURL(path).href)
  return [...uris].map(uri => ({ uri }))
}

export async function getSessionRoots(
  configured = getSettings_DEPRECATED()?.permissions?.additionalDirectories ?? [],
) {
  const paths = new Set([getOriginalCwd()])
  const context = getEmptyToolPermissionContext()
  // Embedded hosts also inject private App and connector skill directories.
  const cliDirs = getSessionRuntimeContext() ? [] : getAdditionalDirectoriesForMossMd()
  const candidates = new Set([...configured, ...cliDirs])
  const results = await Promise.all(
    [...candidates].map(path => validateDirectoryForWorkspace(path, context)),
  )
  for (const result of results) {
    if (result.resultType === 'success') paths.add(result.absolutePath)
  }
  return [...paths].map(path => ({ uri: pathToFileURL(path).href }))
}
