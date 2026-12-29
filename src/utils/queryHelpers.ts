import type { ToolUseBlock } from '@anthropic-ai/sdk/resources/index.mjs'
import { extname, isAbsolute } from 'node:path'
import last from 'lodash-es/last.js'
import { toolSourceMetadata } from '../../shared/tool-source.mjs'
import {
  getSessionId,
  isSessionPersistenceDisabled,
} from 'src/bootstrap/state.js'
import type { SDKMessage } from 'src/entrypoints/agentSdkTypes.js'
import type { CanUseToolFn } from '../hooks/useCanUseTool.js'
import { runTools } from '../services/tools/toolOrchestration.js'
import { findToolByName, type Tool, type Tools } from '../Tool.js'
import { BASH_TOOL_NAME } from '../tools/BashTool/toolName.js'
import { FILE_EDIT_TOOL_NAME } from '../tools/FileEditTool/constants.js'
import type { Input as FileReadInput } from '../tools/FileReadTool/FileReadTool.js'
import { readDecimal } from '../tools/FileReadTool/readRangeInput.js'
import {
  FILE_READ_TOOL_NAME,
  FILE_UNCHANGED_STUB,
  IMAGE_EXTENSIONS,
} from '../tools/FileReadTool/prompt.js'
import { NOTEBOOK_EDIT_TOOL_NAME } from '../tools/NotebookEditTool/constants.js'
import { FILE_WRITE_TOOL_NAME } from '../tools/FileWriteTool/prompt.js'
import type { AssistantMessage, Message } from '../types/message.js'
import type { OrphanedPermission } from '../types/textInputTypes.js'
import { logForDebugging } from './debug.js'
import { isFsInaccessible } from './errors.js'
import { getFileModificationTime, stripLineNumberPrefix } from './file.js'
import { readFileSyncWithMetadata } from './fileRead.js'
import {
  createFileStateCacheWithSizeLimit,
  type FileStateCache,
} from './fileStateCache.js'
import { isNotEmptyMessage, normalizeMessages } from './messages.js'
import { stripMemoryTags } from './displayTags.js'
import { expandPath } from './path.js'
import type {
  inputSchema as permissionToolInputSchema,
  outputSchema as permissionToolOutputSchema,
} from './permissions/PermissionPromptToolResultSchema.js'
import type { ProcessUserInputContext } from './processUserInput/processUserInput.js'
import type { PermissionMode } from '../types/permissions.js'
import { recordTranscript } from './sessionStorage.js'

export type PermissionPromptTool = Tool<
  ReturnType<typeof permissionToolInputSchema>,
  ReturnType<typeof permissionToolOutputSchema>
>

// Small cache size for ask operations which typically access few files
// during permission prompts or limited tool operations
const ASK_READ_FILE_STATE_CACHE_SIZE = 10

/**
 * Checks if the result should be considered successful based on the last message.
 * Returns true if:
 * - Last message is assistant with text/thinking content
 * - Last message is user with only tool_result blocks
 * - Last message is the user prompt but the API completed with end_turn
 *   (model chose to emit no content blocks)
 */
export function isResultSuccessful(
  message: Message | undefined,
  stopReason: string | null = null,
): message is Message {
  if (!message) return false

  if (message.type === 'assistant') {
    const lastContent = last(message.message.content)
    return (
      lastContent?.type === 'text' ||
      lastContent?.type === 'thinking' ||
      lastContent?.type === 'redacted_thinking'
    )
  }

  if (message.type === 'user') {
    // Check if all content blocks are tool_result type
    const content = message.message.content
    if (
      Array.isArray(content) &&
      content.length > 0 &&
      content.every(block => 'type' in block && block.type === 'tool_result')
    ) {
      return true
    }
  }

  // Carve-out: API completed (message_delta set stop_reason) but yielded
  // no assistant content — last(messages) is still this turn's prompt.
  // claude.ts:2026 recognizes end_turn-with-zero-content-blocks as
  // legitimate and passes through without throwing. Observed on
  // task_notification drain turns: model returns stop_reason=end_turn,
  // outputTokens=4, textContentLength=0 — it saw the subagent result
  // and decided nothing needed saying. Without this, QueryEngine emits
  // error_during_execution with errors[] = the entire process's
  // accumulated logError() buffer. Covers both string-content and
  // text-block-content user prompts, and any other non-passing shape.
  return stopReason === 'end_turn'
}

// Track last sent time for tool progress messages per tool use ID
// Keep only the last 100 entries to prevent unbounded growth
const MAX_TOOL_PROGRESS_TRACKING_ENTRIES = 100
const TOOL_PROGRESS_THROTTLE_MS = 30000
const toolProgressLastSentTime = new Map<string, number>()

function displayAssistantReply(message: AssistantMessage['message']): AssistantMessage['message'] {
  if (!message.content.some(block => block.type === 'text' && /ccmemory/i.test(block.text))) {
    return message
  }
  return {
    ...message,
    content: message.content.map(block =>
      block.type === 'text' ? { ...block, text: stripMemoryTags(block.text) } : block,
    ),
  }
}

export function* normalizeMessage(message: Message): Generator<SDKMessage> {
  switch (message.type) {
    case 'assistant':
      for (const _ of normalizeMessages([message])) {
        // Skip empty messages (e.g., "(no content)") that shouldn't be output to SDK
        if (!isNotEmptyMessage(_)) {
          continue
        }
        yield {
          type: 'assistant',
          ...toolSourceMetadata(message),
          message: displayAssistantReply(_.message),
          parent_tool_use_id: null,
          session_id: getSessionId(),
          uuid: _.uuid,
          error: _.error,
        }
      }
      return
    case 'progress':
      if (
        message.data.type === 'agent_progress' ||
        message.data.type === 'skill_progress'
      ) {
        for (const _ of normalizeMessages([message.data.message])) {
          switch (_.type) {
            case 'assistant':
              // Skip empty messages (e.g., "(no content)") that shouldn't be output to SDK
              if (!isNotEmptyMessage(_)) {
                break
              }
              yield {
                type: 'assistant',
                ...toolSourceMetadata(message.data.message),
                message: displayAssistantReply(_.message),
                parent_tool_use_id: message.parentToolUseID,
                session_id: getSessionId(),
                uuid: _.uuid,
                error: _.error,
              }
              break
            case 'user':
              yield {
                type: 'user',
                message: _.message,
                parent_tool_use_id: message.parentToolUseID,
                session_id: getSessionId(),
                uuid: _.uuid,
                timestamp: _.timestamp,
                isSynthetic: _.isMeta || _.isVisibleInTranscriptOnly,
                tool_use_result: _.mcpMeta
                  ? { content: _.toolUseResult, ..._.mcpMeta }
                  : _.toolUseResult,
              }
              break
          }
        }
      } else if (
        message.data.type === 'bash_progress' ||
        message.data.type === 'powershell_progress'
      ) {
        // Filter bash progress to send only one per minute
        if (!process.env.CLAUDE_CODE_CONTAINER_ID) {
          break
        }

        // Use parentToolUseID as the key since toolUseID changes for each progress message
        const trackingKey = message.parentToolUseID
        const now = Date.now()
        const lastSent = toolProgressLastSentTime.get(trackingKey) || 0
        const timeSinceLastSent = now - lastSent

        // Send if at least 30 seconds have passed since last update
        if (timeSinceLastSent >= TOOL_PROGRESS_THROTTLE_MS) {
          // Remove oldest entry if we're at capacity (LRU eviction)
          if (
            toolProgressLastSentTime.size >= MAX_TOOL_PROGRESS_TRACKING_ENTRIES
          ) {
            const firstKey = toolProgressLastSentTime.keys().next().value
            if (firstKey !== undefined) {
              toolProgressLastSentTime.delete(firstKey)
            }
          }

          toolProgressLastSentTime.set(trackingKey, now)
          yield {
            type: 'tool_progress',
            tool_use_id: message.toolUseID,
            tool_name:
              message.data.type === 'bash_progress' ? 'Bash' : 'PowerShell',
            parent_tool_use_id: message.parentToolUseID,
            elapsed_time_seconds: message.data.elapsedTimeSeconds,
            task_id: message.data.taskId,
            session_id: getSessionId(),
            uuid: message.uuid,
          }
        }
      }
      break
    case 'user':
      for (const _ of normalizeMessages([message])) {
        yield {
          type: 'user',
          message: _.message,
          parent_tool_use_id: null,
          session_id: getSessionId(),
          uuid: _.uuid,
          timestamp: _.timestamp,
          isSynthetic: _.isMeta || _.isVisibleInTranscriptOnly,
          tool_use_result: _.mcpMeta
            ? { content: _.toolUseResult, ..._.mcpMeta }
            : _.toolUseResult,
        }
      }
      return
    default:
    // yield nothing
  }
}

export async function* handleOrphanedPermission(
  orphanedPermission: OrphanedPermission,
  tools: Tools,
  mutableMessages: Message[],
  processUserInputContext: ProcessUserInputContext,
  options: {
    canUseTool?: CanUseToolFn
    toolInput?: Record<string, unknown>
  } = {},
): AsyncGenerator<SDKMessage, void, unknown> {
  const persistSession = !isSessionPersistenceDisabled()
  const { permissionResult, assistantMessage } = orphanedPermission
  const { toolUseID } = permissionResult

  if (!toolUseID) {
    return
  }

  const content = assistantMessage.message.content
  let toolUseBlock: ToolUseBlock | undefined
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block.type === 'tool_use' && block.id === toolUseID) {
        toolUseBlock = block as ToolUseBlock
        break
      }
    }
  }

  if (!toolUseBlock) {
    return
  }

  const toolName = toolUseBlock.name
  const toolInput = options.toolInput ?? toolUseBlock.input

  const toolDefinition = findToolByName(tools, toolName)
  if (!toolDefinition) {
    return
  }

  // Create ToolUseBlock with the updated input if permission was allowed
  let finalInput = toolInput
  if (permissionResult.behavior === 'allow') {
    if (permissionResult.updatedInput !== undefined) {
      finalInput = permissionResult.updatedInput
    } else {
      logForDebugging(
        `Orphaned permission for ${toolName}: updatedInput is undefined, falling back to original tool input`,
        { level: 'warn' },
      )
    }
  }
  const finalToolUseBlock: ToolUseBlock = {
    ...toolUseBlock,
    input: finalInput,
  }

  const effectiveCanUseTool: CanUseToolFn =
    options.canUseTool ??
    (async () => ({
      ...permissionResult,
      decisionReason: {
        type: 'mode',
        mode: 'default' as const,
      },
    }))

  // Add the assistant message with tool_use to messages BEFORE executing
  // so the conversation history is complete (tool_use -> tool_result).
  //
  // On remote resume, mutableMessages is seeded from the transcript and may already
  // contain this tool_use. Pushing again would make normalizeMessagesForAPI merge
  // same-ID assistants (concatenating content) and produce a duplicate tool_use
  // ID, which the API rejects with "tool_use ids must be unique".
  //
  // Check for the specific tool_use_id rather than message.id: streaming yields
  // each content block as a separate AssistantMessage sharing one message.id, so
  // a [text, tool_use] response lands as two entries. filterUnresolvedToolUses may
  // strip the tool_use entry but keep the text one; an id-based check would then
  // wrongly skip the push while runTools below still executes, orphaning the result.
  const alreadyPresent = mutableMessages.some(
    m =>
      m.type === 'assistant' &&
      Array.isArray(m.message.content) &&
      m.message.content.some(
        b => b.type === 'tool_use' && 'id' in b && b.id === toolUseID,
      ),
  )
  if (!alreadyPresent) {
    mutableMessages.push(assistantMessage)
    if (persistSession) {
      await recordTranscript(mutableMessages)
    }
  }

  const sdkAssistantMessage: SDKMessage = {
    ...assistantMessage,
    session_id: getSessionId(),
    parent_tool_use_id: null,
  } as SDKMessage
  yield sdkAssistantMessage

  // Execute the tool - errors are handled internally by runToolUse
  for await (const update of runTools(
    [finalToolUseBlock],
    [assistantMessage],
    effectiveCanUseTool,
    processUserInputContext,
  )) {
    if (update.message) {
      mutableMessages.push(update.message)
      if (persistSession) {
        await recordTranscript(mutableMessages)
      }

      const sdkMessage: SDKMessage = {
        ...update.message,
        session_id: getSessionId(),
        parent_tool_use_id: null,
      } as SDKMessage

      yield sdkMessage
    }
  }
}

/**
 * Resume a persisted headless defer. The original permission result is only
 * used as a placeholder; the supplied canUseTool runs the complete current
 * PreToolUse and permission chain again.
 */
export async function* handleDeferredPermission(
  record: {
    toolUseID: string
    toolName: string
    toolInput: Record<string, unknown>
    permissionMode: string
    message?: string
  },
  assistantMessage: AssistantMessage,
  tools: Tools,
  mutableMessages: Message[],
  processUserInputContext: ProcessUserInputContext,
  canUseTool: CanUseToolFn,
): AsyncGenerator<SDKMessage, void, unknown> {
  const toolUse = Array.isArray(assistantMessage.message.content)
    ? assistantMessage.message.content.find(
        block => block.type === 'tool_use' && block.id === record.toolUseID,
      )
    : undefined
  if (!toolUse || toolUse.type !== 'tool_use' || toolUse.name !== record.toolName) {
    return
  }

  const permissionResult: OrphanedPermission['permissionResult'] = {
    behavior: 'ask',
    message:
      record.message ??
      'Permission was deferred and is being re-evaluated after session resume.',
    decisionReason: {
      type: 'mode',
      mode: record.permissionMode as PermissionMode,
    },
    toolUseID: record.toolUseID,
  }
  yield* handleOrphanedPermission(
    { permissionResult, assistantMessage },
    tools,
    mutableMessages,
    processUserInputContext,
    { canUseTool, toolInput: record.toolInput },
  )
}

// The model loses the removed tool calls and attachments, even when a file
// they mention also appeared earlier. Keep tracking unrelated retained files.
export function evictRewoundFileTracking(
  removed: readonly Message[],
  cache: FileStateCache,
  loadedNestedMemoryPaths: Set<string>,
  cwd?: string,
): void {
  let remainingPaths = 10_000
  let remainingChars = 4 * 1024 * 1024
  let pastLimits = false

  function forget(path: unknown, source: 'path' | 'read' | 'nested' | 'memory') {
    if (typeof path !== 'string') return
    if (path.length > 4096 || path.length > remainingChars || remainingPaths === 0) {
      pastLimits = true
      return
    }
    remainingPaths--
    remainingChars -= path.length
    if (source === 'read') {
      const ext = extname(path).toLowerCase().slice(1)
      if (ext === 'pdf' || IMAGE_EXTENSIONS.has(ext)) return
    }
    if (source === 'nested' || source === 'memory') {
      cache.delete(path)
      if (source === 'nested') loadedNestedMemoryPaths.delete(path)
      return
    }
    try {
      cache.delete(expandPath(path, cwd))
    } catch {
      // Malformed persisted paths do not prevent the rest of the rewind.
    }
  }

  for (let i = removed.length - 1; i >= 0; i--) {
    const message = removed[i]!
    if (message.type === 'assistant' && Array.isArray(message.message.content)) {
      const blocks = message.message.content
      for (let j = blocks.length - 1; j >= 0; j--) {
        const block = blocks[j]
        if (block?.type !== 'tool_use' || !block.input || typeof block.input !== 'object') continue
        const input = block.input as Record<string, unknown>
        const host = typeof input._host === 'string' ? input._host.trim() : ''
        if (host && host !== 'this-machine' && host !== 'container') continue
        switch (block.name) {
          case FILE_READ_TOOL_NAME:
            forget(input.file_path, 'read')
            break
          case FILE_EDIT_TOOL_NAME:
          case FILE_WRITE_TOOL_NAME:
            forget(input.file_path, 'path')
            break
          case NOTEBOOK_EDIT_TOOL_NAME:
            forget(input.notebook_path, 'path')
            break
        }
      }
    } else if (message.type === 'attachment') {
      const attachment = message.attachment
      switch (attachment.type) {
        case 'file':
          if (!['image', 'pdf', 'parts'].includes(attachment.content?.type)) {
            forget(attachment.filename, 'path')
          }
          break
        case 'edited_text_file':
          forget(attachment.filename, 'path')
          break
        case 'nested_memory':
          forget(attachment.path, 'nested')
          break
        case 'relevant_memories':
          if (Array.isArray(attachment.memories) && attachment.fromTools === undefined) {
            for (let j = attachment.memories.length - 1; j >= 0; j--) {
              forget(attachment.memories[j]?.path, 'memory')
            }
          }
          break
      }
    }
  }
  if (pastLimits) {
    // The removed history exceeded the path budget. Only startup instructions
    // can be assumed to remain in context independently of those messages.
    for (const [path, state] of Array.from(cache.entries())) {
      if (!state.startupMemorySeed) cache.delete(path)
    }
    loadedNestedMemoryPaths.clear()
  }
}

// Create a function to extract read files from messages
export function extractReadFilesFromMessages(
  messages: Message[],
  cwd: string,
  maxSize: number = ASK_READ_FILE_STATE_CACHE_SIZE,
  options?: { maxSizeBytes?: number; confirmedReadsOnly?: boolean },
): FileStateCache {
  const cache = createFileStateCacheWithSizeLimit(maxSize, options?.maxSizeBytes)

  // First pass: find all FileReadTool/FileWriteTool/FileEditTool uses in assistant messages
  const fileReadToolUseIds = new Map<string, FileReadInput>()
  const fileWriteToolUseIds = new Map<
    string,
    { filePath: string; content: string }
  >() // toolUseId -> { filePath, content }
  const fileEditToolUseIds = new Map<string, string>() // toolUseId -> filePath
  let boundary: Message | undefined
  let summaryId: string | undefined

  for (const message of messages) {
    if (message.type === 'system' && message.subtype === 'compact_boundary') {
      boundary = message
      summaryId = undefined
    } else if (message.type === 'user' && message.isCompactSummary) {
      summaryId = message.uuid
    }
    if (
      message.type === 'assistant' &&
      Array.isArray(message.message.content)
    ) {
      for (const content of message.message.content) {
        if (
          content.type === 'tool_use' &&
          content.name === FILE_READ_TOOL_NAME
        ) {
          // Extract file_path from the tool use input
          const input = content.input as FileReadInput | undefined
          if (typeof input?.file_path === 'string' && input.file_path) {
            const offset = readDecimal(input.offset)
            const limit = readDecimal(input.limit)
            if (offset !== undefined && (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0)) continue
            if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1)) continue
            fileReadToolUseIds.set(content.id, {
              ...input,
              file_path: expandPath(input.file_path, cwd),
              offset,
              limit,
            })
          }
        } else if (
          content.type === 'tool_use' &&
          content.name === FILE_WRITE_TOOL_NAME
        ) {
          // Extract file_path and content from the Write tool use input
          const input = content.input as
            | { file_path?: string; content?: string }
            | undefined
          if (typeof input?.file_path === 'string' && input.file_path &&
              typeof input.content === 'string' && (options?.confirmedReadsOnly || input.content)) {
            // Normalize to absolute path for consistent cache lookups
            const absolutePath = expandPath(input.file_path, cwd)
            fileWriteToolUseIds.set(content.id, {
              filePath: absolutePath,
              content: input.content,
            })
          }
        } else if (
          content.type === 'tool_use' &&
          content.name === FILE_EDIT_TOOL_NAME
        ) {
          // Edit's input has old_string/new_string, not the resulting content.
          // Track the path so the second pass can read current disk state.
          const input = content.input as { file_path?: string } | undefined
          if (typeof input?.file_path === 'string' && input.file_path) {
            const absolutePath = expandPath(input.file_path, cwd)
            fileEditToolUseIds.set(content.id, absolutePath)
          }
        }
      }
    }
  }

  // Second pass: find corresponding tool results and extract content
  for (const message of messages) {
    if (message === boundary && message.type === 'system' && message.subtype === 'compact_boundary') {
      const context = message.compactMetadata?.context
      const timestamp = Date.parse(message.timestamp)
      if (context?.version !== 1 || !Array.isArray(context.entries) || !Number.isFinite(timestamp)) continue
      if (!summaryId || !context.entries.some((entry: { kind?: string; id?: string }) =>
        entry?.kind === 'summary' && entry.id === summaryId)) continue
      // Compaction retains a snapshot but sends only a file reference on resume.
      // A reference alone or an incomplete preview cannot establish a full read.
      for (const entry of context.entries) {
        if (entry?.kind !== 'attachment' || entry.content?.type !== 'file') continue
        const { filename, content } = entry.content
        const file = content?.file
        if (typeof filename !== 'string' || !isAbsolute(filename) ||
            content?.type !== 'text' || file?.filePath !== filename ||
            typeof file.content !== 'string' || file.truncatedByTokenCap ||
            file.startLine !== 1 || !Number.isInteger(file.numLines) ||
            file.numLines < 0 || file.numLines !== file.totalLines) continue
        cache.set(filename, {
          content: file.content, timestamp, offset: undefined, limit: undefined,
          contentNotInModelContext: true,
        })
      }
      continue
    }
    if (message.type === 'user' && Array.isArray(message.message.content)) {
      for (const content of message.message.content) {
        if (content.type === 'tool_result' && content.tool_use_id) {
          // Handle Read tool results
          const read = fileReadToolUseIds.get(content.tool_use_id)
          if (
            read && !content.is_error &&
            typeof content.content === 'string' &&
            // Dedup stubs contain no file content — the earlier real Read
            // already cached it. Chronological last-wins would otherwise
            // overwrite the real entry with stub text.
            !content.content.startsWith(FILE_UNCHANGED_STUB)
          ) {
            let fileContent: string
            const { file_path: readFilePath, offset, limit, allow_large } = read
            if (options?.confirmedReadsOnly || allow_large || offset !== undefined || limit !== undefined) {
              // Transcripts without a structured result cannot establish that
              // the entire selection was returned before the session stopped.
              const result = message.toolUseResult as {
                type?: string
                file?: { content?: string; truncatedByTokenCap?: boolean }
              } | undefined
              if (result?.type !== 'text' || result.file?.truncatedByTokenCap ||
                  typeof result.file?.content !== 'string') {
                cache.delete(readFilePath)
                continue
              }
              fileContent = result.file.content
            } else {
              fileContent = content.content
                .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
                .split('\n')
                .map(stripLineNumberPrefix)
                .join('\n')
                .trim()
            }

            // Cache the file content with the message timestamp
            if (message.timestamp) {
              const timestamp = new Date(message.timestamp).getTime()
              if (!Number.isFinite(timestamp)) continue
              cache.set(readFilePath, {
                content: fileContent,
                timestamp,
                offset,
                limit,
                ...(allow_large && { allowLarge: true }),
              })
            }
          }

          // Handle Write tool results - use content from the tool input
          const writeToolData = fileWriteToolUseIds.get(content.tool_use_id)
          const editFilePath = fileEditToolUseIds.get(content.tool_use_id)
          if (options?.confirmedReadsOnly) {
            // A successful mutation invalidates older snapshots. Never seed
            // a desktop session by reading today's disk contents as history.
            const changedPath = writeToolData?.filePath ?? editFilePath
            if (changedPath && !content.is_error) cache.delete(changedPath)
            continue
          }
          if (writeToolData && message.timestamp) {
            const timestamp = new Date(message.timestamp).getTime()
            cache.set(writeToolData.filePath, {
              content: writeToolData.content,
              timestamp,
              offset: undefined,
              limit: undefined,
            })
          }

          // Handle Edit tool results — post-edit content isn't in the
          // tool_use input (only old_string/new_string) nor fully in the
          // result (only a snippet). Read from disk now, using actual mtime
          // so getChangedFiles's mtime check passes on the next turn.
          //
          // Callers seed the cache once at process start (print.ts --resume,
          // Cowork cold-restart per turn), so disk content at extraction time
          // IS the post-edit state. No dedup: processing every Edit preserves
          // last-wins semantics when Read/Write interleave (Edit→Read→Edit).
          if (editFilePath && content.is_error !== true) {
            try {
              const { content: diskContent } =
                readFileSyncWithMetadata(editFilePath)
              cache.set(editFilePath, {
                content: diskContent,
                timestamp: getFileModificationTime(editFilePath),
                offset: undefined,
                limit: undefined,
              })
            } catch (e: unknown) {
              if (!isFsInaccessible(e)) {
                throw e
              }
              // File deleted or inaccessible since the Edit — skip
            }
          }
        }
      }
    }
  }

  return cache
}

/**
 * Extract the top-level CLI tools used in BashTool calls from message history.
 * Returns a deduplicated set of command names (e.g. 'vercel', 'aws', 'git').
 */
export function extractBashToolsFromMessages(messages: Message[]): Set<string> {
  const tools = new Set<string>()
  for (const message of messages) {
    if (
      message.type === 'assistant' &&
      Array.isArray(message.message.content)
    ) {
      for (const content of message.message.content) {
        if (content.type === 'tool_use' && content.name === BASH_TOOL_NAME) {
          const { input } = content
          if (
            typeof input !== 'object' ||
            input === null ||
            !('command' in input)
          )
            continue
          const cmd = extractCliName(
            typeof input.command === 'string' ? input.command : undefined,
          )
          if (cmd) {
            tools.add(cmd)
          }
        }
      }
    }
  }
  return tools
}

const STRIPPED_COMMANDS = new Set(['sudo'])

/**
 * Extract the actual CLI name from a bash command string, skipping
 * env var assignments (e.g. `FOO=bar vercel` → `vercel`) and prefixes
 * in STRIPPED_COMMANDS.
 */
function extractCliName(command: string | undefined): string | undefined {
  if (!command) return undefined
  const tokens = command.trim().split(/\s+/)
  for (const token of tokens) {
    if (/^[A-Za-z_]\w*=/.test(token)) continue
    if (STRIPPED_COMMANDS.has(token)) continue
    return token
  }
  return undefined
}
