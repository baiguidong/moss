import { hasUncOrDevicePrefix } from '../../utils/uncPath.js'
import { assertWritableText, textFileEncoding } from '../../utils/textFileEncoding.js'
import { basename, dirname, isAbsolute } from 'path'
import { logEvent } from 'src/services/analytics/index.js'
import { withAutoMemoryWriteLock } from '../../memdir/writeQueue.js'
import { diagnosticTracker } from '../../services/diagnosticTracking.js'
import { clearDeliveredDiagnosticsForFile } from '../../services/lsp/LSPDiagnosticRegistry.js'
import { getLspServerManager } from '../../services/lsp/manager.js'
import { notifyVscodeFileUpdated } from '../../services/mcp/vscodeSdkMcp.js'
import {
  activateConditionalSkillsForPaths,
  addSkillDirectories,
  discoverSkillDirsForPaths,
} from '../../skills/loadSkillsDir.js'
import type { ToolUseContext } from '../../Tool.js'
import { buildTool, type ToolDef } from '../../Tool.js'
import { getCwd } from '../../utils/cwd.js'
import { logForDebugging } from '../../utils/debug.js'
import { countLinesChanged } from '../../utils/diff.js'
import { isEnvTruthy } from '../../utils/envUtils.js'
import { getErrnoCode, isENOENT } from '../../utils/errors.js'
import {
  FILE_NOT_FOUND_CWD_NOTE,
  findSimilarFile,
  getFileModificationTime,
  suggestPathUnderCwd,
  writeTextContent,
} from '../../utils/file.js'
import { writeWithFileHistory } from '../../utils/fileHistory.js'
import { logFileOperation } from '../../utils/fileOperationAnalytics.js'
import {
  type LineEndingType,
  readFileSyncWithMetadata,
} from '../../utils/fileRead.js'
import type { FileState } from '../../utils/fileStateCache.js'
import { formatFileSize } from '../../utils/format.js'
import { getFsImplementation, MAX_UNSIZED_FILE_BYTES } from '../../utils/fsOperations.js'
import { isInstructionFilename } from '../../utils/instructionFiles.js'
import { getPerforceReadonlyMessage } from '../../utils/perforceMode.js'
import { logError } from '../../utils/log.js'
import { canExpandToolPath, nullByteError } from '../fileToolPath.js'
import { expandPath } from '../../utils/path.js'
import {
  checkWritePermissionForTool,
  matchingRuleForInput,
} from '../../utils/permissions/filesystem.js'
import type { PermissionDecision } from '../../utils/permissions/PermissionResult.js'
import { prepareFileHookMatcher } from '../../utils/hooks/fileCondition.js'
import { validateInputForSettingsFileEdit } from '../../utils/settings/validateEditTool.js'
import { NOTEBOOK_EDIT_TOOL_NAME } from '../NotebookEditTool/constants.js'
import {
  FILE_EDIT_TOOL_NAME,
  FILE_UNEXPECTEDLY_MODIFIED_ERROR,
} from './constants.js'
import { getEditToolDescription } from './prompt.js'
import {
  type FileEditInput,
  type FileEditOutput,
  inputSchema,
  outputSchema,
} from './types.js'
import {
  getToolUseSummary,
  renderToolResultMessage,
  renderToolUseErrorMessage,
  renderToolUseMessage,
  renderToolUseRejectedMessage,
  userFacingName,
} from './UI.js'
import {
  areFileEditsInputsEquivalent,
  findActualString,
  getAmbiguousMatchMessage,
  getPatchForEdit,
  preserveMixedLineEndings,
  preserveQuoteStyle,
} from './utils.js'

// V8/Bun string length limit is ~2^30 characters (~1 billion). For typical
// ASCII/Latin-1 files, 1 byte on disk = 1 character, so 1 GiB in stat bytes
// ≈ 1 billion characters ≈ the runtime string limit. Multi-byte UTF-8 files
// can be larger on disk per character, but 1 GiB is a safe byte-level guard
// that prevents OOM without being unnecessarily restrictive.
const MAX_EDIT_FILE_SIZE = 1024 * 1024 * 1024 // 1 GiB (stat bytes)

// Keep large pre-edit snapshots out of tool results and transcript/UI state.
// The edit still reads and writes the complete file, but a full diff is not
// useful once the previous content is larger than the display budget.
const MAX_PREVIOUS_CONTENT_FOR_DIFF = 10 * 1024 * 1024

function existingFileEditError(path: string, content: string, oldString: string) {
  if (oldString === '') {
    if (content.trim() !== '') return { message: 'Cannot create new file - file already exists.', errorCode: 3 }
  } else if (path.endsWith('.ipynb')) {
    return { message: `File is a Jupyter Notebook. Use the ${NOTEBOOK_EDIT_TOOL_NAME} to edit this file.`, errorCode: 5 }
  }
}

function coversCurrentFile(read: FileState, contents: string): boolean {
  if (read.isPartialView || (read.offset ?? 1) > 1 || read.limit !== undefined) return false
  // Read strips the encoding marker; previous Edit and Write entries may contain it.
  return read.content === contents ||
    (contents.startsWith('\uFEFF') && read.content === contents.slice(1))
}

function canApplyToChangedFile(contents: string, match: string | null, replaceAll: boolean): boolean {
  if (!match) return false
  const first = contents.indexOf(match)
  return first !== -1 && (replaceAll || contents.indexOf(match, first + match.length) === -1)
}

function hasMultipleMatches(contents: string, match: string | null): boolean {
  if (!match) return false
  const first = contents.indexOf(match)
  return first !== -1 && contents.indexOf(match, first + match.length) !== -1
}

export const FileEditTool = buildTool({
  name: FILE_EDIT_TOOL_NAME,
  searchHint: 'modify file contents in place',
  maxResultSizeChars: 100_000,
  strict: true,
  async description() {
    return 'A tool for editing files'
  },
  async prompt() {
    return getEditToolDescription()
  },
  userFacingName,
  getToolUseSummary,
  getActivityDescription(input) {
    const summary = getToolUseSummary(input)
    return summary ? `Editing ${summary}` : 'Editing file'
  },
  get inputSchema() {
    return inputSchema()
  },
  get outputSchema() {
    return outputSchema()
  },
  getPath(input): string {
    return input.file_path
  },
  backfillObservableInput(input) {
    // hooks.mdx documents file_path as absolute; expand so hook allowlists
    // can't be bypassed via ~ or relative paths.
    if (canExpandToolPath(input.file_path)) {
      input.file_path = expandPath(input.file_path)
    }
  },
  async preparePermissionMatcher({ file_path }) {
    return prepareFileHookMatcher(file_path)
  },
  async checkPermissions(input, context): Promise<PermissionDecision> {
    const appState = context.getAppState()
    return checkWritePermissionForTool(
      FileEditTool,
      input,
      appState.toolPermissionContext,
    )
  },
  renderToolUseMessage,
  renderToolResultMessage,
  renderToolUseRejectedMessage,
  renderToolUseErrorMessage,
  async validateInput(input: FileEditInput, toolUseContext: ToolUseContext) {
    const { file_path, old_string, new_string, replace_all = false } = input
    const invalidPath = nullByteError(FILE_EDIT_TOOL_NAME, 'file_path', file_path)
    if (invalidPath) return invalidPath
    // Use expandPath for consistent path normalization (especially on Windows
    // where "/" vs "\" can cause readFileState lookup mismatches)
    const fullFilePath = expandPath(file_path)

    if (old_string === new_string) {
      return {
        result: false,
        behavior: 'ask',
        message:
          'No changes to make: old_string and new_string are exactly the same.',
        errorCode: 1,
      }
    }

    // Check if path should be ignored based on permission settings
    const appState = toolUseContext.getAppState()
    const denyRule = matchingRuleForInput(
      fullFilePath,
      appState.toolPermissionContext,
      'edit',
      'deny',
    )
    if (denyRule !== null) {
      return {
        result: false,
        deniedByPermissionRule: true,
        behavior: 'ask',
        message:
          'File is in a directory that is denied by your permission settings.',
        errorCode: 2,
      }
    }

    // SECURITY: Skip filesystem operations for UNC paths to prevent NTLM credential leaks.
    // On Windows, fs.existsSync() on UNC paths triggers SMB authentication which could
    // leak credentials to malicious servers. Let the permission check handle UNC paths.
    if (hasUncOrDevicePrefix(fullFilePath)) {
      return { result: true }
    }

    const fs = getFsImplementation()

    // Prevent OOM on multi-GB files.
    const specialTarget = {
      result: false as const,
      message: `${file_path} exists but is not a regular file (a device, FIFO or socket). Edit only changes regular files.`,
      errorCode: 16,
    }
    let unsized = true
    try {
      const stats = await fs.stat(fullFilePath)
      const { size } = stats
      unsized = size === 0
      if (size > MAX_EDIT_FILE_SIZE) {
        return {
          result: false,
          behavior: 'ask',
          message: `File is too large to edit (${formatFileSize(size)}). Maximum editable file size is ${formatFileSize(MAX_EDIT_FILE_SIZE)}.`,
          errorCode: 10,
        }
      }
      if (!stats.isFile() && !stats.isDirectory()) return specialTarget
      if (stats.isFile()) {
        const perforceMessage = getPerforceReadonlyMessage(fullFilePath, stats.mode)
        if (perforceMessage) {
          return { result: false, behavior: 'ask', message: perforceMessage, errorCode: 20 }
        }
      }
    } catch (e) {
      if (!isENOENT(e)) {
        throw e
      }
    }

    // Read the file as bytes first so we can detect encoding from the buffer
    // instead of calling detectFileEncoding (which does its own sync readSync
    // and would fail with a wasted ENOENT when the file doesn't exist).
    let fileContent: string | null
    try {
      const fileBuffer = unsized
        ? await fs.readFileBytes(fullFilePath, MAX_EDIT_FILE_SIZE, undefined, { limitUnsized: true })
        : await fs.readFileBytes(fullFilePath)
      const encoding = textFileEncoding(fileBuffer)
      assertWritableText(fileBuffer, encoding)
      fileContent = fileBuffer.toString(encoding).replaceAll('\r\n', '\n')
    } catch (e) {
      if (getErrnoCode(e) === 'ERR_NOT_REGULAR_FILE') return specialTarget
      if (getErrnoCode(e) === 'ERR_FILE_TOO_LARGE') {
        const zeroSize = e instanceof Error && 'maxBytes' in e && e.maxBytes === MAX_UNSIZED_FILE_BYTES
        return {
          result: false,
          message: zeroSize
            ? `File is too large to edit: it reports a size of 0 bytes and holds more than ${formatFileSize(MAX_UNSIZED_FILE_BYTES)}.`
            : `File is too large to edit. Maximum editable file size is ${formatFileSize(MAX_EDIT_FILE_SIZE)}.`,
          errorCode: 10,
        }
      }
      if (isENOENT(e)) {
        fileContent = null
      } else {
        throw e
      }
    }

    // File doesn't exist
    if (fileContent === null) {
      // Empty old_string on nonexistent file means new file creation — valid
      if (old_string === '') {
        return { result: true }
      }
      // Try to find a similar file with a different extension
      const similarFilename = findSimilarFile(fullFilePath)
      const cwdSuggestion = await suggestPathUnderCwd(fullFilePath)
      let message = `File does not exist. ${FILE_NOT_FOUND_CWD_NOTE} ${getCwd()}.`

      if (cwdSuggestion) {
        message += ` Did you mean ${cwdSuggestion}?`
      } else if (similarFilename) {
        message += ` Did you mean ${similarFilename}?`
      }

      return {
        result: false,
        behavior: 'ask',
        message,
        errorCode: 4,
      }
    }

    const invalidTarget = existingFileEditError(fullFilePath, fileContent, old_string)
    if (invalidTarget) return { result: false, behavior: 'ask', ...invalidTarget }
    if (old_string === '') return { result: true }

    const readTimestamp = toolUseContext.readFileState.get(fullFilePath)
    if (!readTimestamp || readTimestamp.isPartialView) {
      return {
        result: false,
        behavior: 'ask',
        message:
          'File has not been read yet. Read it first before writing to it.',
        meta: {
          isFilePathAbsolute: String(isAbsolute(file_path)),
        },
        errorCode: 6,
      }
    }

    const file = fileContent
    const actualOldString = findActualString(file, old_string)
    if (!coversCurrentFile(readTimestamp, file) &&
        !canApplyToChangedFile(file, actualOldString, replace_all) &&
        (!hasMultipleMatches(file, actualOldString) || getFileModificationTime(fullFilePath) > readTimestamp.timestamp)) {
      return { result: false, behavior: 'ask', message: FILE_UNEXPECTEDLY_MODIFIED_ERROR, errorCode: 7 }
    }
    if (!actualOldString) {
      return {
        result: false,
        behavior: 'ask',
        message: `String to replace not found in file.\nString: ${old_string}`,
        meta: {
          isFilePathAbsolute: String(isAbsolute(file_path)),
        },
        errorCode: 8,
      }
    }

    const ambiguous = getAmbiguousMatchMessage(file, actualOldString, replace_all, old_string)
    if (ambiguous) {
      return {
        result: false,
        behavior: 'ask',
        message: ambiguous,
        meta: {
          isFilePathAbsolute: String(isAbsolute(file_path)),
          actualOldString,
        },
        errorCode: 9,
      }
    }

    // Additional validation for Claude settings files
    const settingsValidationResult = validateInputForSettingsFileEdit(
      fullFilePath,
      file,
      () => {
        // Simulate the edit to get the final content using the exact same logic as the tool
        return replace_all
          ? file.replaceAll(actualOldString, new_string)
          : file.replace(actualOldString, new_string)
      },
    )

    if (settingsValidationResult !== null) {
      return settingsValidationResult
    }

    return { result: true, meta: { actualOldString } }
  },
  inputsEquivalent(input1, input2) {
    return areFileEditsInputsEquivalent(
      {
        file_path: input1.file_path,
        edits: [
          {
            old_string: input1.old_string,
            new_string: input1.new_string,
            replace_all: input1.replace_all ?? false,
          },
        ],
      },
      {
        file_path: input2.file_path,
        edits: [
          {
            old_string: input2.old_string,
            new_string: input2.new_string,
            replace_all: input2.replace_all ?? false,
          },
        ],
      },
    )
  },
  async call(
    input: FileEditInput,
    {
      readFileState,
      userModified,
      updateFileHistoryState,
      dynamicSkillDirTriggers,
      nestedMemoryAttachmentTriggers,
    },
    _,
    parentMessage,
  ) {
    const { file_path, old_string, new_string, replace_all = false } = input

    // 1. Get current state
    const fs = getFsImplementation()
    const absoluteFilePath = expandPath(file_path)

    // Discover skills from this file's path (fire-and-forget, non-blocking)
    // Skip in simple mode - no skills available
    const cwd = getCwd()
    if (!isEnvTruthy(process.env.CLAUDE_CODE_SIMPLE)) {
      const newSkillDirs = await discoverSkillDirsForPaths(
        [absoluteFilePath],
        cwd,
      )
      if (newSkillDirs.length > 0) {
        // Store discovered dirs for attachment display
        for (const dir of newSkillDirs) {
          dynamicSkillDirTriggers?.add(dir)
        }
        // Don't await - let skill loading happen in the background
        addSkillDirectories(newSkillDirs).catch(() => {})
      }

      // Activate conditional skills whose path patterns match this file
      activateConditionalSkillsForPaths([absoluteFilePath], cwd)
    }

    await diagnosticTracker.beforeFileEdited(absoluteFilePath)

    // Ensure parent directory exists before the atomic read-modify-write section.
    // These awaits must stay OUTSIDE the critical section below — a yield between
    // the staleness check and writeTextContent lets concurrent edits interleave.
    await fs.mkdir(dirname(absoluteFilePath))

    return withAutoMemoryWriteLock(absoluteFilePath, async () => {
      // 2. Load current state and confirm no changes since last read
      // Keep validation synchronous up to writeWithFileHistory, which rechecks after backup.
      const {
        content: originalFileContents,
        fileExists,
        encoding,
        lineEndings: endings,
        mixedLineSource,
      } = readFileForEdit(absoluteFilePath)

      const match = findActualString(originalFileContents, old_string)
      let staleRecovered = false
      let contentNotInModelContext = false
      if (fileExists) {
        const lastRead = readFileState.get(absoluteFilePath)
        if (!lastRead || lastRead.isPartialView) throw new Error(FILE_UNEXPECTEDLY_MODIFIED_ERROR)
        const matchesRead = coversCurrentFile(lastRead, originalFileContents)
        contentNotInModelContext = Boolean(lastRead.contentNotInModelContext) || !matchesRead
        const invalidTarget = existingFileEditError(absoluteFilePath, originalFileContents, old_string)
        if (invalidTarget) throw new Error(invalidTarget.message)
        if (!matchesRead &&
            (!hasMultipleMatches(originalFileContents, match) ||
             getFileModificationTime(absoluteFilePath) > lastRead.timestamp)) {
          if (!canApplyToChangedFile(originalFileContents, match, replace_all)) {
            throw new Error(FILE_UNEXPECTEDLY_MODIFIED_ERROR)
          }
          staleRecovered = true
        }
      }
      const actualOldString = match ?? old_string

      // Preserve curly quotes in new_string when the file uses them
      const actualNewString = preserveQuoteStyle(
        old_string,
        actualOldString,
        new_string,
      )

      // 4. Generate patch
      const { patch: fullPatch, updatedFile } = getPatchForEdit({
        filePath: absoluteFilePath,
        fileContents: originalFileContents,
        oldString: actualOldString,
        newString: actualNewString,
        replaceAll: replace_all,
      })
      const skipDiff = originalFileContents.length > MAX_PREVIOUS_CONTENT_FOR_DIFF
      const patch = skipDiff ? [] : fullPatch

      if (staleRecovered) {
        const invalid = validateInputForSettingsFileEdit(absoluteFilePath, originalFileContents, () => updatedFile)
        if (invalid) throw new Error(invalid.message)
      }

      // 5. Write to disk
      const diskContent = mixedLineSource
        ? preserveMixedLineEndings(mixedLineSource, originalFileContents, updatedFile)
        : updatedFile
      await writeWithFileHistory(updateFileHistoryState, absoluteFilePath, parentMessage.uuid, old_string === '', () => {
        const timestamp = writeTextContent(absoluteFilePath, diskContent, encoding, mixedLineSource ? 'LF' : endings)
        readFileState.set(absoluteFilePath, {
          content: updatedFile,
          ...(contentNotInModelContext && { contentNotInModelContext }),
          timestamp,
          offset: undefined,
          limit: undefined,
        })
      })

      nestedMemoryAttachmentTriggers?.add(absoluteFilePath)

      // Notify LSP servers about file modification (didChange) and save (didSave)
      const lspManager = getLspServerManager()
      if (lspManager) {
        // Clear previously delivered diagnostics so new ones will be shown
        clearDeliveredDiagnosticsForFile(`file://${absoluteFilePath}`)
        // didChange: Content has been modified
        lspManager
          .changeFile(absoluteFilePath, updatedFile)
          .catch((err: Error) => {
            logForDebugging(
              `LSP: Failed to notify server of file change for ${absoluteFilePath}: ${err.message}`,
            )
            logError(err)
          })
        // didSave: File has been saved to disk (triggers diagnostics in TypeScript server)
        lspManager.saveFile(absoluteFilePath).catch((err: Error) => {
          logForDebugging(
            `LSP: Failed to notify server of file save for ${absoluteFilePath}: ${err.message}`,
          )
          logError(err)
        })
      }

      // Notify VSCode about the file change for diff view
      notifyVscodeFileUpdated(
        absoluteFilePath,
        skipDiff ? null : originalFileContents,
        updatedFile,
      )

      // 7. Log events
      if (isInstructionFilename(basename(absoluteFilePath))) {
        logEvent('tengu_write_mossmd', {})
      }
      countLinesChanged(
        patch,
        skipDiff ? updatedFile : undefined,
        skipDiff ? originalFileContents : undefined,
      )

      logFileOperation({
        operation: 'edit',
        tool: 'FileEditTool',
        filePath: absoluteFilePath,
      })

      logEvent('tengu_edit_string_lengths', {
        oldStringBytes: Buffer.byteLength(old_string, 'utf8'),
        newStringBytes: Buffer.byteLength(new_string, 'utf8'),
        replaceAll: replace_all,
      })

      const gitDiff = undefined

      // 8. Yield result
      const data = {
        filePath: file_path,
        oldString: actualOldString,
        newString: new_string,
        originalFile: skipDiff ? null : originalFileContents,
        ...(staleRecovered && { staleRecovered }),
        ...(contentNotInModelContext && { contentNotInModelContext }),
        structuredPatch: patch,
        userModified: userModified ?? false,
        replaceAll: replace_all,
        ...(gitDiff && { gitDiff }),
      }
      return {
        data,
      }
    })
  },
  mapToolResultToToolResultBlockParam(data: FileEditOutput, toolUseID) {
    const { filePath, userModified, replaceAll } = data
    const modifiedNote = userModified
      ? '.  The user modified your proposed changes before accepting them. '
      : ''

    const staleNote = data.staleRecovered
      ? ' (note: the file had been modified on disk since you last read it — the edit applied cleanly, but the file contains other changes not in your context. Read it before edits that depend on surrounding content.)'
      : ''
    if (replaceAll) {
      return {
        tool_use_id: toolUseID,
        type: 'tool_result',
        content: `The file ${filePath} has been updated${modifiedNote}. All occurrences were successfully replaced.${staleNote}`,
      }
    }

    return {
      tool_use_id: toolUseID,
      type: 'tool_result',
      content: `The file ${filePath} has been updated successfully${modifiedNote}.${staleNote}`,
    }
  },
} satisfies ToolDef<ReturnType<typeof inputSchema>, FileEditOutput>)

// --

function readFileForEdit(absoluteFilePath: string): {
  content: string
  mixedLineSource?: string
  fileExists: boolean
  encoding: BufferEncoding
  lineEndings: LineEndingType
} {
  try {
    // eslint-disable-next-line custom-rules/no-sync-fs
    const meta = readFileSyncWithMetadata(absoluteFilePath, 'edit')
    return {
      content: meta.content,
      mixedLineSource: meta.mixedLineSource,
      fileExists: true,
      encoding: meta.encoding,
      lineEndings: meta.lineEndings,
    }
  } catch (e) {
    if (isENOENT(e)) {
      return {
        content: '',
        fileExists: false,
        encoding: 'utf8',
        lineEndings: 'LF',
      }
    }
    throw e
  }
}
