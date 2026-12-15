import { getCwd } from '../utils/cwd.js'
import { isENOENT } from '../utils/errors.js'
import { FILE_NOT_FOUND_CWD_NOTE, suggestPathUnderCwd } from '../utils/file.js'
import { getFsImplementation } from '../utils/fsOperations.js'
import { expandPath } from '../utils/path.js'

// Only call from tool execution, after the read permission decision.
export async function checkSearchPath(path: string, directoryOnly: boolean) {
  const absolute = expandPath(path)
  if (absolute.startsWith('\\\\') || absolute.startsWith('//')) return

  let stats
  try {
    stats = await getFsImplementation().stat(absolute)
  } catch (error) {
    if (!isENOENT(error)) throw error
    const suggestion = await suggestPathUnderCwd(absolute)
    const kind = directoryOnly ? 'Directory' : 'Path'
    throw new Error(
      `${kind} does not exist: ${path}. ${FILE_NOT_FOUND_CWD_NOTE} ${getCwd()}.` +
      (suggestion ? ` Did you mean ${suggestion}?` : ''),
    )
  }
  if (directoryOnly && !stats.isDirectory()) {
    throw new Error(`Path is not a directory: ${path}`)
  }
  return stats
}
