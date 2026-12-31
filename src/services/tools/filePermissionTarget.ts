import { getPathsForPermissionCheck } from '../../utils/fsOperations.js'
import { expandPath } from '../../utils/path.js'

// The permission prompt can stay open while a directory link is replaced.
// Include the resolved ancestor for writes to files that do not exist yet.
export function captureFilePermissionTarget(filePath: string) {
  const before = getPathsForPermissionCheck(expandPath(filePath))
  return (path: string): void => {
    const after = getPathsForPermissionCheck(expandPath(path))
    if (before.length !== after.length || before.some((part, i) => part !== after[i])) {
      throw new Error('The file path or its symlink target changed during permission review. Check the path and retry.')
    }
  }
}
