import fs from 'node:fs/promises'
import path from 'node:path'

export async function resolveAppDependencies(runtime) {
  const installations = runtime?.installations.list().filter(item => item.enabled) || []
  const directories = await Promise.all(installations.map(async ({ appId }) => {
    try {
      const pkg = await runtime.getActivePackage(appId)
      if (!pkg.manifest.pathDirectories?.length) return []
      const root = await fs.realpath(pkg.root)
      const paths = await Promise.all(pkg.manifest.pathDirectories.map(async relative => {
        const directory = path.join(root, relative)
        if (directory.includes(path.delimiter)) return null
        return await fs.realpath(directory) === directory && (await fs.stat(directory)).isDirectory() ? directory : null
      }))
      const latest = runtime.getInstallation(appId)
      return latest?.enabled && latest.activeVersion === pkg.manifest.version ? paths.filter(Boolean) : []
    } catch {
      return []
    }
  }))
  return [...new Set(directories.flat())]
}

export function dependencyPathEnv(directories, env = process.env) {
  if (!directories?.length) return {}
  const key = Object.keys(env).find(name => name.toUpperCase() === 'PATH') || 'PATH'
  const current = env[key] || ''
  const entries = new Set(current.split(path.delimiter))
  const additions = directories.filter(directory => !entries.has(directory))
  return { [key]: [...(current ? [current] : []), ...additions].join(path.delimiter) }
}
