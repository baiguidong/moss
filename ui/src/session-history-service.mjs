import { measureStage } from './resource-monitor/stall-stages.mjs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { preserveVisualizationAnnotations } from './apps/visualization-annotations.mjs';
import { preserveAppTaskHistory } from './apps/app-task-session.mjs';
import { preserveSessionRecaps } from './session-recap.mjs';
import { createLocalTranscriptSync, readTranscriptHistory } from './local-transcript-sync.mjs';
import { normalizeSessionDirName } from './session-paths.mjs';
import { applyRemoteSessionWorkspace } from './workspace-paths.mjs';
import { applyRemoteSessionHistoryTitle } from './remote-session-reconcile.mjs';
import { backfillVisibleUserMessageIds, isTopLevelUserMessage, truncateHistoryBeforeUserMessage } from './shared/turn-changes.mjs';
import { countSessionMessages } from './shared/session-message-count.mjs';
import { agentChannelTurnPrompts } from '../../packages/app-runtime/src/agent-channel/controller.mjs';
import { mergeInterruptedSessionHistory, shouldAdoptSessionHistory } from './shared/session-history-reconcile.mjs';
import { deriveSessionPreview, derivePendingPlanApproval, extractDisplayTextFromTranscriptEntry, historyCompletenessScore, isDisplayTranscriptEntry } from './shared/session-history-display.mjs';

// Engine JSONL is model input. Restore the Host's visible prompt on a copy,
// leaving the engine transcript and the App's conversation history intact.
export function restoreChannelPrompts(record, history, store) {
  if (!record.channelAppId || !record.channelInstanceId || !Array.isArray(history) || !history.length) return history;
  const byId = new Map();
  const legacyInputs = new Map();
  for (const turn of store.listSessionInputs(record.id, record.channelAppId, record.channelInstanceId)) {
    const { prompt, context } = agentChannelTurnPrompts(turn.input);
    if (!prompt) continue;
    byId.set(turn.id, prompt);
    if (!context) continue;
    const text = context + '\n\n' + prompt;
    if (!legacyInputs.has(text)) legacyInputs.set(text, []);
    legacyInputs.get(text).push({ prompt, start: turn.createdAt, end: turn.updatedAt });
  }
  return history.map(event => {
    if (!isTopLevelUserMessage(event)) return event;
    const text = extractDisplayTextFromTranscriptEntry(event).trim();
    let prompt = byId.get(event.uuid);
    if (prompt === undefined) {
      // Older turns have independent engine UUIDs. Require an exact match to
      // the recorded model input inside the corresponding channel turn.
      const time = new Date(event.timestamp).getTime();
      prompt = legacyInputs.get(text)?.find(turn => turn.start <= time && time <= turn.end)?.prompt;
    }
    if (prompt === undefined || text === prompt) return event;
    const content = event.message?.content;
    if (content === undefined) return { ...event, prompt };
    const visible = Array.isArray(content)
      ? [{ type: 'text', text: prompt }, ...content.filter(block => block.type !== 'text')]
      : prompt;
    return { ...event, prompt, message: { ...event.message, content: visible } };
  });
}

function sleepMs(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// The engine transcript omits UI delivery receipts. Keep them on the matching
// user UUID so reconnects can reconcile saved queues without matching text.
function preserveClientMessageIds(currentHistory, candidateHistory) {
  if (!Array.isArray(candidateHistory)) return candidateHistory;
  const receipts = new Map((currentHistory || [])
    .filter(event => isTopLevelUserMessage(event) && event.uuid && typeof event.clientMessageId === 'string')
    .map(event => [event.uuid, event.clientMessageId]));
  if (!receipts.size) return candidateHistory;
  return candidateHistory.map(event => isTopLevelUserMessage(event) && receipts.has(event.uuid)
    ? { ...event, clientMessageId: receipts.get(event.uuid) }
    : event);
}

// The local model transcript stores screenshot captions, but not the Host's
// visible file references. Rebuild those references for a test control session
// so evidence remains a file card after a Host restart or transcript refresh.
export async function restoreAppTestScreenshotAttachments(sessionRecord, history) {
  if (!sessionRecord?.workspace || !Array.isArray(history)) return history;
  const runDirectory = path.resolve(sessionRecord.workspace);
  const savedControlSession = sessionRecord.appIds?.includes('moss.self-test')
    && path.basename(path.dirname(runDirectory)) === 'runs'
    && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(path.basename(runDirectory));
  if (!sessionRecord.appTestRunId && !savedControlSession) return history;
  let evidenceRoot;
  try { evidenceRoot = await fsp.realpath(path.join(runDirectory, 'evidence')); }
  catch { return history; }
  for (const event of history) {
    if (event?.type !== 'user') continue;
    const content = event.prompt ?? event.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content)
      ? content.filter(block => block?.type === 'text').map(block => block.text).join('\n') : '';
    const lines = text.trimEnd().split('\n');
    const labels = [];
    for (let index = lines.length - 1; index >= 0; index--) {
      const match = /^截图：([^\n]+\.(?:png|jpe?g|webp))$/i.exec(lines[index]);
      if (!match) break;
      labels.unshift(match[1]);
    }
    if (!labels.length || labels.length > 60) continue;
    const files = [];
    for (const label of labels) {
      try {
        const file = await fsp.realpath(path.resolve(evidenceRoot, label));
        if (!file.startsWith(evidenceRoot + path.sep)) continue;
        const stat = await fsp.stat(file);
        if (stat.isFile() && stat.size <= 8 * 1024 * 1024) files.push(file);
      } catch { /* Evidence may have been removed with its run. */ }
    }
    if (files.length) {
      event.files = [...new Set([...(event.files || []), ...files])];
      event.images = [...new Set([...(event.images || []), ...files])];
    }
  }
  return history;
}

/** JSONL recovery and synchronization; the returned watcher is disposed by Main. */
export function createSessionHistoryService({
  DESKTOP_DATA_PATHS,
  agentChannelStore,
  sessionPaths: { getLocalSessionEngineDir, getLocalSessionTranscriptPath },
  disposeRuntime,
  emitSessionHistory,
  emitSessionMeta,
  fetchRemoteDirectSessionContext,
  getLoadClaudeSessionSnapshotFn,
  hasActiveAgentTeam,
  isRemoteDirectSessionNotFoundError,
  mossLog,
  resolveEnterpriseAccountConnection,
  schedulePersistSession,
}) {
  async function loadDisplayHistoryFromLocalTranscript(sessionRecord, { requireComplete = false } = {}) {
    const transcriptPath = getLocalSessionTranscriptPath(sessionRecord);
    if (!transcriptPath || sessionRecord.retryTranscriptSave) return null;
    const history = await measureStage('transcript.read', () => readTranscriptHistory(transcriptPath, { isDisplayEntry: isDisplayTranscriptEntry, requireComplete }));
    return restoreAppTestScreenshotAttachments(sessionRecord, preserveClientMessageIds(sessionRecord.history,
      preserveVisualizationAnnotations(sessionRecord.history, history)));
  }

  const localTranscriptSync = createLocalTranscriptSync({
    getPath: record => record.agentMode === 'remote-direct' || record.isSubAgent
      ? null : getLocalSessionTranscriptPath(record),
    readHistory: record => loadDisplayHistoryFromLocalTranscript(record, { requireComplete: true }),
    canSync: (record, duringPreparation) => !record.retryTranscriptSave && !record.busy && (!record.preparingPrompt || duringPreparation)
      && record.runtime?.getIdleRetirementBlocker?.() !== 'request-running'
      && !record.syncingLocalTranscript && !hasActiveAgentTeam(record)
      && !Object.values(record.runtime?.getAppState?.()?.tasks || {}).some(task => task?.status === 'running'),
    invalidateRuntime: record => disposeRuntime(record),
    applyHistory: (record, history, { modifiedAt }) => {
      // A metadata-only file cannot resume the agent. Keep any readable
      // desktop messages while waiting for a transcript or an explicit rewind.
      if (!history.length && !record.rewindMessageId && record.history?.some(isDisplayTranscriptEntry)) return;
      const filtered = applyPendingConversationRewind(record, history);
      syncSessionRecordHistory(record, filtered.history, { allowReplacement: true });
      record.updatedAt = Math.max(record.updatedAt || 0, modifiedAt);
      // The JSONL is already durable. Deliver the history before updating its SQLite cache.
      schedulePersistSession(record);
      emitSessionMeta(record);
      emitSessionHistory(record, { replaceHistory: true });
    },
    onError: (error, record) => mossLog('warn', 'session', 'Unable to synchronize local transcript', {
      sessionId: record.id, error: error.message,
    }),
  });

  async function findLatestLocalTranscriptSessionId(sessionRecord) {
    if (!sessionRecord?.id || sessionRecord.agentMode === 'remote-direct') return null;

    let entries;
    try {
      entries = await fsp.readdir(getLocalSessionEngineDir(sessionRecord.id, sessionRecord.storageRootSessionId), {
        withFileTypes: true,
      });
    } catch {
      return null;
    }

    const candidates = await Promise.all(entries
      .filter(entry => entry.isFile() && entry.name.endsWith('.jsonl'))
      .map(async (entry) => {
        const engineSessionId = entry.name.slice(0, -'.jsonl'.length);
        try {
          normalizeSessionDirName(engineSessionId);
          const transcriptPath = DESKTOP_DATA_PATHS.sessionTranscriptPath(
            normalizeSessionDirName(sessionRecord.id),
            engineSessionId,
            sessionRecord.storageRootSessionId,
          );
          const stats = await fsp.stat(transcriptPath);
          return { engineSessionId, modifiedAt: stats.mtimeMs };
        } catch {
          return null;
        }
      }));

    return candidates
      .filter(Boolean)
      .sort((left, right) => (
        right.modifiedAt - left.modifiedAt ||
        right.engineSessionId.localeCompare(left.engineSessionId)
      ))[0]?.engineSessionId || null;
  }

  async function recoverInterruptedLocalSession(sessionRecord) {
    if (
      !sessionRecord ||
      sessionRecord.agentMode === 'remote-direct' ||
      sessionRecord.underlyingSessionId
    ) {
      return false;
    }

    const recoveredSessionId = await findLatestLocalTranscriptSessionId(sessionRecord);
    if (!recoveredSessionId) return false;

    sessionRecord.underlyingSessionId = recoveredSessionId;
    const candidateHistory = await loadDisplayHistoryFromLocalTranscript(sessionRecord);
    if (!Array.isArray(candidateHistory) || candidateHistory.length === 0) {
      sessionRecord.underlyingSessionId = null;
      return false;
    }

    const mergedHistory = mergeInterruptedSessionHistory(
      sessionRecord.history,
      candidateHistory,
    );
    if (mergedHistory === sessionRecord.history) {
      sessionRecord.underlyingSessionId = null;
      return false;
    }

    syncSessionRecordHistory(sessionRecord, mergedHistory, {
      sessionId: recoveredSessionId,
    });
    schedulePersistSession(sessionRecord, true);
    emitSessionMeta(sessionRecord);
    mossLog('info', 'session', 'Recovered interrupted local session transcript', {
      sessionId: sessionRecord.id,
      underlyingSessionId: recoveredSessionId,
      recoveredEntries: candidateHistory.length,
    });
    return true;
  }

  function syncSessionRecordHistory(sessionRecord, history, metadata = {}) {
    history = restoreChannelPrompts(sessionRecord, history, agentChannelStore);
    const nextHistory = preserveSessionRecaps(sessionRecord.history, preserveClientMessageIds(sessionRecord.history,
      preserveAppTaskHistory(sessionRecord.history, preserveVisualizationAnnotations(sessionRecord.history, history))));
    if (!metadata.allowReplacement && !shouldAdoptSessionHistory(sessionRecord.history, nextHistory)) {
      const current = restoreChannelPrompts(sessionRecord, sessionRecord.history, agentChannelStore);
      const enrichedHistory = backfillVisibleUserMessageIds(current, nextHistory);
      if (enrichedHistory !== sessionRecord.history) {
        sessionRecord.history = enrichedHistory;
        sessionRecord.messageCount = countSessionMessages(enrichedHistory);
      }
      sessionRecord.historyLoadedFromSource = true;
      mossLog('warn', 'session', 'Ignored non-append-only session history refresh', {
        sessionId: sessionRecord.id,
        currentMessageCount: countSessionMessages(sessionRecord.history),
        candidateMessageCount: countSessionMessages(nextHistory),
        underlyingSessionId: sessionRecord.underlyingSessionId,
      });
      return false;
    }
    sessionRecord.history = nextHistory;
    sessionRecord.historyLoadedFromSource = true;
    sessionRecord.messageCount = countSessionMessages(nextHistory);
    sessionRecord.pendingPlanApproval = derivePendingPlanApproval(nextHistory);

    const derivedPreview = deriveSessionPreview(nextHistory);
    if (derivedPreview) {
      sessionRecord.preview = derivedPreview;
    }

    if (typeof metadata.sessionId === 'string' && metadata.sessionId.trim()) {
      sessionRecord.underlyingSessionId = metadata.sessionId.trim();
    }
    if (typeof metadata.customTitle === 'string' && metadata.customTitle.trim()) {
      sessionRecord.title = metadata.customTitle.trim();
    }
    if (sessionRecord.agentMode === 'remote-direct') {
      applyRemoteSessionHistoryTitle(sessionRecord);
    }
    if (typeof metadata.remoteWorkspace === 'string' && metadata.remoteWorkspace.trim()) {
      if (sessionRecord.agentMode === 'remote-direct') {
        applyRemoteSessionWorkspace(sessionRecord, metadata.remoteWorkspace);
      } else {
        sessionRecord.remoteWorkspace = metadata.remoteWorkspace.trim();
      }
    }
    return true;
  }

  function applyPendingConversationRewind(sessionRecord, history) {
    const userMessageId = typeof sessionRecord?.rewindMessageId === 'string'
      ? sessionRecord.rewindMessageId.trim()
      : '';
    if (!userMessageId) return { history, pending: false };

    const truncated = truncateHistoryBeforeUserMessage(history, userMessageId);
    if (truncated) return { history: truncated, pending: true };

    // The active transcript branch no longer contains the removed message,
    // which means a post-rewind turn has already been persisted.
    sessionRecord.rewindMessageId = null;
    sessionRecord.rewindCreatedAt = null;
    schedulePersistSession(sessionRecord, true);
    return { history, pending: false };
  }

  async function loadSessionHistoryFromSource(sessionRecord) {
    if (sessionRecord.retryTranscriptSave) return sessionRecord.history;
    if (!sessionRecord.historyLoadedFromSource && sessionRecord.channelAppId) {
      sessionRecord.history = restoreChannelPrompts(sessionRecord, sessionRecord.history, agentChannelStore);
    }
    if (sessionRecord?.isSubAgent) {
      sessionRecord.historyLoadedFromSource = true;
      return Array.isArray(sessionRecord.history) ? sessionRecord.history : [];
    }
    if (!sessionRecord?.underlyingSessionId) {
      if (!(await recoverInterruptedLocalSession(sessionRecord))) {
        return sessionRecord.history;
      }
    }

    if (sessionRecord.agentMode !== 'remote-direct' && await localTranscriptSync.refresh(sessionRecord)) {
      return sessionRecord.history;
    }

    if (sessionRecord.runtime) {
      return sessionRecord.history;
    }

    if (sessionRecord.historyLoadedFromSource) {
      return sessionRecord.history;
    }

    if (sessionRecord.busy && Array.isArray(sessionRecord.history) && sessionRecord.history.length > 0) {
      return sessionRecord.history;
    }

    if (sessionRecord.agentMode === 'remote-direct') {
      const { serverUrl, authToken } = await resolveEnterpriseAccountConnection();
      let context;
      try {
        context = await fetchRemoteDirectSessionContext({
          serverUrl,
          authToken,
          sessionId: sessionRecord.underlyingSessionId,
        });
      } catch (error) {
        if (!isRemoteDirectSessionNotFoundError(error)) {
          throw error;
        }
        mossLog('warn', 'session', 'Remote Direct session missing on server', {
          sessionId: sessionRecord.id,
          underlyingSessionId: sessionRecord.underlyingSessionId,
        });
        sessionRecord.underlyingSessionId = null;
        sessionRecord.historyLoadedFromSource = true;
        sessionRecord.resumeReadOnlyReason = null;
        schedulePersistSession(sessionRecord, true);
        emitSessionMeta(sessionRecord);
        return sessionRecord.history;
      }
      const history = Array.isArray(context?.context?.messages) ? context.context.messages : [];
      syncSessionRecordHistory(sessionRecord, history, {
        sessionId: typeof context?.session?.sessionId === 'string'
          ? context.session.sessionId
          : sessionRecord.underlyingSessionId,
        customTitle: typeof context?.context?.customTitle === 'string'
          ? context.context.customTitle
          : undefined,
        mode: typeof context?.context?.mode === 'string'
          ? context.context.mode
          : undefined,
        remoteWorkspace: typeof context?.session?.workDir === 'string'
          ? context.session.workDir
          : undefined,
      });
      schedulePersistSession(sessionRecord);
      emitSessionMeta(sessionRecord);
      return sessionRecord.history;
    }

    const displayHistory = await loadDisplayHistoryFromLocalTranscript(sessionRecord);
    if (Array.isArray(displayHistory)) {
      const filtered = applyPendingConversationRewind(sessionRecord, displayHistory);
      syncSessionRecordHistory(sessionRecord, filtered.history, {
        allowReplacement: filtered.pending,
      });
      schedulePersistSession(sessionRecord);
      emitSessionMeta(sessionRecord);
      return sessionRecord.history;
    }

    const loadClaudeSessionSnapshot = await getLoadClaudeSessionSnapshotFn();
    // The desktop JSONL was absent. Let the engine look up the ID in its project directories.
    const snapshot = await loadClaudeSessionSnapshot(sessionRecord.underlyingSessionId, {
      cwdHint: sessionRecord.workspace,
    });
    if (!snapshot) {
      return sessionRecord.history;
    }

    const filteredSnapshot = applyPendingConversationRewind(sessionRecord, snapshot.messages);
    syncSessionRecordHistory(sessionRecord, filteredSnapshot.history, {
      sessionId: snapshot.metadata.sourceSessionId || snapshot.metadata.sessionId,
      customTitle: snapshot.metadata.customTitle,
      mode: snapshot.metadata.mode,
      allowReplacement: filteredSnapshot.pending,
    });
    schedulePersistSession(sessionRecord);
    emitSessionMeta(sessionRecord);
    return sessionRecord.history;
  }

  async function refreshSessionHistoryFromTranscriptAfterTurn(sessionRecord) {
    if (!sessionRecord?.underlyingSessionId) return false;
    if ((sessionRecord.agentMode === 'remote-direct' ? 'remote-direct' : 'local') !== 'local') return false;

    const currentScore = historyCompletenessScore(sessionRecord.history);
    let bestHistory = null;
    let bestScore = -1;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const displayHistory = await loadDisplayHistoryFromLocalTranscript(sessionRecord);
      if (Array.isArray(displayHistory)) {
        const enrichedHistory = backfillVisibleUserMessageIds(sessionRecord.history, displayHistory);
        if (enrichedHistory !== sessionRecord.history) {
          sessionRecord.history = enrichedHistory;
          sessionRecord.messageCount = countSessionMessages(enrichedHistory);
        }
        const filtered = applyPendingConversationRewind(sessionRecord, displayHistory);
        const candidateHistory = filtered.history;
        const score = historyCompletenessScore(candidateHistory);
        if (score > bestScore) {
          bestHistory = candidateHistory;
          bestScore = score;
        }
        if (score >= currentScore) {
          break;
        }
      }
      if (attempt < 3) {
        await sleepMs(75);
      }
    }

    if (!Array.isArray(bestHistory)) return false;
    if (bestScore < currentScore) {
      return false;
    }

    if (!syncSessionRecordHistory(sessionRecord, bestHistory)) {
      return false;
    }
    schedulePersistSession(sessionRecord, true);
    return true;
  }

  return {
    localTranscriptSync,
    loadDisplayHistoryFromLocalTranscript,
    recoverInterruptedLocalSession,
    syncSessionRecordHistory,
    loadSessionHistoryFromSource,
    refreshSessionHistoryFromTranscriptAfterTurn,
  };
}
