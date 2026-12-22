import { pathToFileURL } from 'node:url'
import { getAdditionalDirectoriesForMossMd, getOriginalCwd } from '../../bootstrap/state.js'
import { validateDirectoryForWorkspace } from '../../commands/add-dir/validation.js'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import { getSettings_DEPRECATED } from '../../utils/settings/settings.js'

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
