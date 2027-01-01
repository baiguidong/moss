import type { UUID } from 'crypto'
import { relative } from 'path'
import { getCwd } from 'src/utils/cwd.js'
import { addInvokedSkill } from '../bootstrap/state.js'
import { asSessionId } from '../types/ids.js'
import type {
  AttributionSnapshotMessage,
  LogOption,
  PersistedWorktreeSession,
  SerializedMessage,
} from '../types/logs.js'
import type {
  Message,
  NormalizedMessage,
  NormalizedUserMessage,
} from '../types/message.js'
import { PERMISSION_MODES } from '../types/permissions.js'
import { isEnvTruthy } from './envUtils.js'
import {
  copyFileHistoryForResume,
  type FileHistorySnapshot,
} from './fileHistory.js'
import { logError } from './log.js'
import {
  assistantTextBlocks,
  createAssistantMessage,
  createUserMessage,
  filterOrphanedThinkingOnlyMessages,
  filterUnresolvedToolUses,
  filterWhitespaceOnlyAssistantMessages,
  INTERRUPT_MESSAGE,
  INTERRUPT_MESSAGE_FOR_TOOL_USE,
  isToolUseResultMessage,
  NO_RESPONSE_REQUESTED,
  normalizeMessages,
} from './messages.js'
import { copyPlanForResume } from './plans.js'
import { appendResumeHooks, processSessionStartHooks } from './sessionStart.js'
import {
  buildConversationChain,
  checkResumeConsistency,
  getLastSessionLog,
  getSessionIdFromLog,
  isLiteLog,
  loadFullLog,
  loadMessageLogs,
  loadTranscriptFromFile,
  loadTranscriptFile,
  removeExtraFields,
} from './sessionStorage.js'
import type { ContentReplacementRecord } from './toolResultStorage.js'
import { validateUuid } from './uuid.js'

function deltaStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

// Filter after following parent UUIDs so a broken attachment cannot sever the
// conversation. Unknown but well-formed types may belong to a newer client.
function hasUsableAttachment(message: Message): boolean {
  if (message.type !== 'attachment') return true
  const payload = message.attachment
  if (!payload || typeof payload !== 'object' || typeof payload.type !== 'string') {
    return false
  }
  // The editor and MCP connections provide fresh reports for this session.
  if (payload.type === 'diagnostics' || payload.type === 'mcp_dropped_tools_delta' ||
      payload.type === 'mcp_tool_list_status') {
    return false
  }
  if (payload.type === 'file') {
    return typeof payload.filename === 'string' && typeof payload.content?.type === 'string'
  }
  if (payload.type === 'invoked_skills') return Array.isArray(payload.skills)
  return true
}

function migrateLegacyMessage(message: Message): Message {
  if (message.type === 'user' && Array.isArray(message.message.content)) {
    // Older tools and hooks could persist arbitrary JSON as tool_result.content.
    // Normalize it before consumers iterate over content blocks during resume.
    let changed = false
    const content = message.message.content.map((block: { type: string; content?: unknown }) => {
      if (block?.type !== 'tool_result' || block.content == null ||
          typeof block.content === 'string' || Array.isArray(block.content)) {
        return block
      }
      changed = true
      return { ...block, content: JSON.stringify(block.content) }
    })
    return changed ? { ...message, message: { ...message.message, content } } : message
  }
  if (message.type === 'assistant' && typeof message.message.content === 'string') {
    return { ...message, message: { ...message.message, content: assistantTextBlocks(message.message.content) } }
  }
  if (message.type !== 'attachment') {
    return message
  }

  // Both prompt rendering and subsequent change detection consume these lists.
  const delta = message.attachment
  switch (delta.type) {
    case 'deferred_tools_delta':
      return { ...message, attachment: {
        ...delta,
        addedNames: deltaStrings(delta.addedNames),
        addedLines: deltaStrings(delta.addedLines),
        removedNames: deltaStrings(delta.removedNames),
      } }
    case 'agent_listing_delta':
      return { ...message, attachment: {
        ...delta,
        addedTypes: deltaStrings(delta.addedTypes),
        addedLines: deltaStrings(delta.addedLines),
        removedTypes: deltaStrings(delta.removedTypes),
      } }
    case 'mcp_instructions_delta':
      return { ...message, attachment: {
        ...delta,
        addedNames: deltaStrings(delta.addedNames),
        addedBlocks: deltaStrings(delta.addedBlocks),
        removedNames: deltaStrings(delta.removedNames),
      } }
  }

  const attachment = message.attachment as {
    type: string
    [key: string]: unknown
  } // Handle legacy types not in current type system

  // Transform legacy attachment types
  if (attachment.type === 'new_file') {
    return {
      ...message,
      attachment: {
        ...attachment,
        type: 'file',
        displayPath: relative(getCwd(), attachment.filename as string),
      },
    } as SerializedMessage // Cast entire message since we know the structure is correct
  }

  if (attachment.type === 'new_directory') {
    return {
      ...message,
      attachment: {
        ...attachment,
        type: 'directory',
        displayPath: relative(getCwd(), attachment.path as string),
      },
    } as SerializedMessage // Cast entire message since we know the structure is correct
  }

  // Backfill displayPath for attachments from old sessions
  if (!('displayPath' in attachment)) {
    const path =
      'filename' in attachment
        ? (attachment.filename as string)
        : 'path' in attachment
          ? (attachment.path as string)
          : 'skillDir' in attachment
            ? (attachment.skillDir as string)
            : undefined
    if (path) {
      return {
        ...message,
        attachment: {
          ...attachment,
          displayPath: relative(getCwd(), path),
        },
      } as Message
    }
  }

  return message
}

export type TurnInterruptionState =
  | { kind: 'none' }
  | { kind: 'interrupted_prompt'; message: NormalizedUserMessage }

export type DeserializeResult = {
  messages: Message[]
  turnInterruptionState: TurnInterruptionState
}

// A manual resume must preserve the last tool calls without suggesting that
// they should be run again. Parallel calls may already have some results.
function completeInterruptedTools(messages: Message[]): Message[] {
  const resolved = new Set<string>()
  const missing = new Map<string, UUID>()
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.type === 'user') {
      const content = m.message.content
      if (!Array.isArray(content) || !content.some(b => b.type === 'tool_result')) break
      for (const block of content) {
        if (block.type === 'tool_result') resolved.add(block.tool_use_id)
      }
    } else if (m.type === 'assistant') {
      for (const block of m.message.content) {
        if (block.type === 'tool_use' && !resolved.has(block.id)) {
          missing.set(block.id, m.uuid)
        }
      }
    }
  }
  if (!missing.size) return messages
  return [
    ...messages,
    ...Array.from(missing).reverse().map(([id, sourceToolAssistantUUID]) =>
      createUserMessage({
        isMeta: true,
        sourceToolAssistantUUID,
        content: [{
          type: 'tool_result',
          tool_use_id: id,
          is_error: true,
          content: 'The session was interrupted. The tool outcome is unknown. Verify before retrying.',
        }],
      }),
    ),
  ]
}

/**
 * Deserializes messages from a log file into the format expected by the REPL.
 * Filters unresolved tool uses, orphaned thinking messages, and appends a
 * synthetic assistant sentinel when the last message is from the user.
 * @internal Exported for testing - use loadConversationForResume instead
 */
export function deserializeMessages(serializedMessages: Message[]): Message[] {
  return deserializeMessagesWithInterruptDetection(serializedMessages).messages
}

/**
 * Like deserializeMessages, but also detects whether the session was
 * interrupted mid-turn. Used by the SDK resume path to auto-continue
 * interrupted turns after a gateway-triggered restart.
 * @internal Exported for testing
 */
export function deserializeMessagesWithInterruptDetection(
  serializedMessages: Message[],
): DeserializeResult {
  try {
    const migratedMessages = serializedMessages.filter(hasUsableAttachment).map(migrateLegacyMessage)

    // Strip invalid permissionMode values from deserialized user messages.
    // The field is unvalidated JSON from disk and may contain modes from a different build.
    const validModes = new Set<string>(PERMISSION_MODES)
    for (const msg of migratedMessages) {
      if (
        msg.type === 'user' &&
        msg.permissionMode !== undefined &&
        !validModes.has(msg.permissionMode)
      ) {
        msg.permissionMode = undefined
      }
    }

    // Filter out unresolved tool uses and any synthetic messages that follow them
    const filteredToolUses = filterUnresolvedToolUses(
      migratedMessages,
    ) as NormalizedMessage[]

    // Filter out orphaned thinking-only assistant messages that can cause API errors
    // during resume. These occur when streaming yields separate messages per content
    // block and interleaved user messages prevent proper merging by message.id.
    const filteredThinking = filterOrphanedThinkingOnlyMessages(
      filteredToolUses,
    ) as NormalizedMessage[]

    // Filter out assistant messages with only whitespace text content.
    // This can happen when model outputs "\n\n" before thinking, user cancels mid-stream.
    const filteredMessages = filterWhitespaceOnlyAssistantMessages(
      filteredThinking,
    ) as NormalizedMessage[]

    const internalState = detectTurnInterruption(filteredMessages)

    // Transform mid-turn interruptions into interrupted_prompt by appending
    // a synthetic continuation message. This unifies both interruption kinds
    // so the consumer only needs to handle interrupted_prompt.
    let turnInterruptionState: TurnInterruptionState
    if (internalState.kind === 'interrupted_turn') {
      const [continuationMessage] = normalizeMessages([
        createUserMessage({
          content: 'Continue from where you left off.',
          isMeta: true,
        }),
      ])
      filteredMessages.push(continuationMessage!)
      turnInterruptionState = {
        kind: 'interrupted_prompt',
        message: continuationMessage!,
      }
    } else {
      turnInterruptionState = internalState
    }

    // Append a synthetic assistant sentinel after the last user message so
    // the conversation is API-valid if no resume action is taken. Skip past
    // trailing system/progress messages and insert right after the user
    // message so removeInterruptedMessage's splice(idx, 2) removes the
    // correct pair.
    const lastRelevantIdx = filteredMessages.findLastIndex(
      m => m.type !== 'system' && m.type !== 'progress',
    )
    if (
      lastRelevantIdx !== -1 &&
      filteredMessages[lastRelevantIdx]!.type === 'user'
    ) {
      filteredMessages.splice(
        lastRelevantIdx + 1,
        0,
        createAssistantMessage({
          content: NO_RESPONSE_REQUESTED,
        }) as NormalizedMessage,
      )
    }

    return { messages: filteredMessages, turnInterruptionState }
  } catch (error) {
    logError(error as Error)
    throw error
  }
}

/**
 * Internal 3-way result from detection, before transforming interrupted_turn
 * into interrupted_prompt with a synthetic continuation message.
 */
type InternalInterruptionState =
  | TurnInterruptionState
  | { kind: 'interrupted_turn' }

/**
 * Determines whether the conversation was interrupted mid-turn based on the
 * last message after filtering. An assistant as last message (after filtering
 * unresolved tool_uses) is treated as a completed turn because stop_reason is
 * always null on persisted messages in the streaming path.
 *
 * System and progress messages are skipped when finding the last turn-relevant
 * message — they are bookkeeping artifacts that should not mask a genuine
 * interruption. Attachments are kept as part of the turn.
 */
function detectTurnInterruption(
  messages: NormalizedMessage[],
): InternalInterruptionState {
  if (messages.length === 0) {
    return { kind: 'none' }
  }

  // A recorded API failure ends that request. Replaying its prompt on
  // restart could run it again ahead of newer input.
  const lastMessageIdx = messages.findLastIndex(
    m => m.type !== 'system' && m.type !== 'progress',
  )
  const lastMessage =
    lastMessageIdx !== -1 ? messages[lastMessageIdx] : undefined

  if (!lastMessage) {
    return { kind: 'none' }
  }

  if (lastMessage.type === 'assistant') {
    // In the streaming path, stop_reason is always null on persisted messages
    // because messages are recorded at content_block_stop time, before
    // message_delta delivers the stop_reason. After filterUnresolvedToolUses
    // has removed assistant messages with unmatched tool_uses, an assistant as
    // the last message means the turn most likely completed normally.
    return { kind: 'none' }
  }

  if (lastMessage.type === 'user') {
    if (lastMessage.isMeta || lastMessage.isCompactSummary) {
      return { kind: 'none' }
    }
    const content = lastMessage.message.content
    const text = typeof content === 'string' ? content
      : content.length === 1 && content[0]?.type === 'text' ? content[0].text : undefined
    if (text === INTERRUPT_MESSAGE || text === INTERRUPT_MESSAGE_FOR_TOOL_USE) {
      return { kind: 'none' }
    }
    if (isToolUseResultMessage(lastMessage)) {
      return { kind: 'interrupted_turn' }
    }
    // Plain text user prompt — CC hadn't started responding
    return { kind: 'interrupted_prompt', message: lastMessage }
  }

  if (lastMessage.type === 'attachment') {
    // Reaching the configured turn limit ends the turn, even after a tool.
    if (lastMessage.attachment.type === 'max_turns_reached') return { kind: 'none' }
    // Attachments are part of the user turn — the user provided context but
    // the assistant never responded.
    return { kind: 'interrupted_turn' }
  }

  return { kind: 'none' }
}

/**
 * Restores skill state from invoked_skills attachments in messages.
 * This ensures that skills are preserved across resume after compaction.
 * Without this, if another compaction happens after resume, the skills would be lost
 * because STATE.invokedSkills would be empty.
 * @internal Exported for testing - use loadConversationForResume instead
 */
export function restoreSkillStateFromMessages(messages: Message[]): void {
  for (const message of messages) {
    if (message.type !== 'attachment' || !hasUsableAttachment(message)) {
      continue
    }
    if (message.attachment.type === 'invoked_skills') {
      for (const skill of message.attachment.skills) {
        if (skill?.name && skill.path && skill.content) {
          // Resume only happens for the main session, so agentId is null
          addInvokedSkill(skill.name, skill.path, skill.content, null)
        }
      }
    }
  }
}

/**
 * Chain-walk a transcript jsonl by path.  Same sequence loadFullLog
 * runs internally — loadTranscriptFile → find newest non-sidechain
 * leaf → buildConversationChain → removeExtraFields — just starting
 * from an arbitrary path instead of the sid-derived one.
 *
 * leafUuids is populated by loadTranscriptFile as "uuids that no
 * other message's parentUuid points at" — the chain tips.  There can
 * be several (sidechains, orphans); newest non-sidechain is the main
 * conversation's end.
 */
export async function loadMessagesFromJsonlPath(path: string): Promise<{
  messages: SerializedMessage[]
  sessionId: UUID | undefined
}> {
  const { messages: byUuid, leafUuids } = await loadTranscriptFile(path)
  let tip: (typeof byUuid extends Map<UUID, infer T> ? T : never) | null = null
  let tipTs = 0
  for (const m of byUuid.values()) {
    if (m.isSidechain || !leafUuids.has(m.uuid)) continue
    const ts = new Date(m.timestamp).getTime()
    if (ts > tipTs) {
      tipTs = ts
      tip = m
    }
  }
  if (!tip) return { messages: [], sessionId: undefined }
  const chain = buildConversationChain(byUuid, tip)
  return {
    messages: removeExtraFields(chain),
    // Leaf's sessionId — forked sessions copy chain[0] from the source
    // transcript, so the root retains the source session's ID. Matches
    // loadFullLog's mostRecentLeaf.sessionId.
    sessionId: tip.sessionId as UUID | undefined,
  }
}

/**
 * Loads a conversation for resume from various sources.
 * This is the centralized function for loading and deserializing conversations.
 *
 * @param source - The source to load from:
 *   - undefined: load most recent conversation
 *   - string: session ID to load
 *   - LogOption: already loaded conversation
 * @param sourceJsonlFile - Alternate: path to a transcript jsonl.
 *   Used when --resume receives a .jsonl path (cli/print.ts routes
 *   on suffix), typically for cross-directory resume where the
 *   transcript lives outside the current project dir.
 * @returns Object containing the deserialized messages and the original log, or null if not found
 */
export async function loadConversationForResume(
  source: string | LogOption | undefined,
  sourceJsonlFile: string | undefined,
  runResumeHooks?: (sessionId: UUID, fullPath?: string) => ReturnType<typeof processSessionStartHooks>,
  onContinueReadError?: (error: unknown) => void,
): Promise<{
  incompleteHistory?: boolean
  messages: Message[]
  turnInterruptionState: TurnInterruptionState
  fileHistorySnapshots?: FileHistorySnapshot[]
  attributionSnapshots?: AttributionSnapshotMessage[]
  contentReplacements?: ContentReplacementRecord[]
  sessionId: UUID | undefined
  // Session metadata for restoring agent context
  agentName?: string
  agentColor?: string
  agentSetting?: string
  customTitle?: string
  tag?: string
  mode?: 'coordinator' | 'normal'
  worktreeSession?: PersistedWorktreeSession | null
  prNumber?: number
  prUrl?: string
  prRepository?: string
  // Full path to the session file (for cross-directory resume)
  fullPath?: string
} | null> {
  try {
    let log: LogOption | null = null
    let messages: Message[] | null = null
    let sessionId: UUID | undefined

    if (sourceJsonlFile) {
      // --resume with an explicit .jsonl path takes precedence over --continue.
      // Load the standard transcript into a full LogOption so the rest of
      // the resume pipeline sees the same metadata as the normal log path.
      log = await loadTranscriptFromFile(sourceJsonlFile)
    } else if (source === undefined) {
      // An empty REPL can leave a mode-only file. Lite entries don't have
      // messages until loaded, so check each candidate before selecting it.
      // An unreadable transcript is not evidence of an empty session.
      // In print mode don't silently send a different conversation instead.
      let readFailed = false
      const report = onContinueReadError && ((error: unknown) => {
        if (!readFailed) onContinueReadError(error)
        readFailed = true
      })
      const candidates = await loadMessageLogs(undefined, report)
      if (readFailed) return null
      for (const candidate of candidates) {
        const full = await loadFullLog(candidate, report)
        if (readFailed) return null
        if (!full.messages.length) continue
        log = full
        break
      }
    } else if (typeof source === 'string') {
      // Load specific session by ID
      log = await getLastSessionLog(source as UUID)
      sessionId = source as UUID
    } else {
      // Already have a LogOption
      log = source
    }

    if (!log && !messages) {
      return null
    }

    if (log) {
      // Load full messages for lite logs
      if (isLiteLog(log)) {
        log = await loadFullLog(log)
      }

      // Determine sessionId first so we can pass it to copy functions
      if (!sessionId) {
        const recordedId = getSessionIdFromLog(log)
        // Keep the fresh session when importing history with a malformed ID.
        sessionId = sourceJsonlFile ? validateUuid(recordedId) ?? undefined : recordedId
      }
      // Pass the original session ID to ensure the plan slug is associated with
      // the session we're resuming, not the temporary session ID before resume
      if (sessionId) {
        await copyPlanForResume(log, asSessionId(sessionId))
      }

      // Copy file history for resume
      void copyFileHistoryForResume(log)

      messages = log.messages
      checkResumeConsistency(messages)
    }

    // Restore skill state from invoked_skills attachments before deserialization.
    // This ensures skills survive multiple compaction cycles after resume.
    restoreSkillStateFromMessages(messages!)

    // Deserialize messages to handle unresolved tool uses and ensure proper format
    const deserialized = deserializeMessagesWithInterruptDetection(
      isEnvTruthy(process.env.CLAUDE_CODE_RESUME_INTERRUPTED_TURN)
        ? messages!
        : completeInterruptedTools(messages!),
    )
    messages = deserialized.messages

    // Process session start hooks for resume
    const hookMessages = await (runResumeHooks && sessionId
      ? runResumeHooks(sessionId, log?.fullPath)
      : processSessionStartHooks('resume', { sessionId }))

    appendResumeHooks(messages, hookMessages)

    return {
      messages,
      incompleteHistory: log?.incompleteHistory,
      turnInterruptionState: deserialized.turnInterruptionState,
      fileHistorySnapshots: log?.fileHistorySnapshots,
      attributionSnapshots: log?.attributionSnapshots,
      contentReplacements: log?.contentReplacements,
      sessionId,
      // Include session metadata for restoring agent context on resume
      agentName: log?.agentName,
      agentColor: log?.agentColor,
      agentSetting: log?.agentSetting,
      customTitle: log?.customTitle,
      tag: log?.tag,
      mode: log?.mode,
      worktreeSession: log?.worktreeSession,
      prNumber: log?.prNumber,
      prUrl: log?.prUrl,
      prRepository: log?.prRepository,
      // Include full path for cross-directory resume
      fullPath: log?.fullPath,
    }
  } catch (error) {
    logError(error as Error)
    throw error
  }
}
