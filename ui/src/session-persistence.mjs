import { hasFile } from './shared/file-path-utils.mjs';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { DESKTOP_SESSION_KIND, DESKTOP_SESSION_LAYOUT_VERSION } from './desktop-data-layout.mjs';
import { normalizePermissionMode } from './permission-modes.mjs';
import { applyRemoteSessionWorkspace } from './workspace-paths.mjs';
import { applyRemoteSessionHistoryTitle } from './remote-session-reconcile.mjs';
import { normalizeOptionalProjectId, PROJECT_TASK_STATUSES } from './shared/project-normalization.mjs';
import { normalizeStringList } from './shared/string-list.mjs';
import { normalizeSessionKind, normalizeOriginChannel, normalizeToolDisplayMode, normalizeSessionEffort } from './shared/session-normalization.mjs';
import { deriveSessionPreview, derivePendingPlanApproval } from './shared/session-history-display.mjs';

const HISTORY_CHUNK_SIZE = 64;
const hash = value => createHash('sha256').update(value).digest('hex');

/** Metadata/history caches; Main owns the database and session records.
 * Settings and Trace Host are read lazily because they can change after startup.
 */
export function createSessionPersistence({
  statements: { saveSession, deleteSessionStmt, loadSessionsStmt, loadSubAgentSessionsStmt, loadSessionHistoryStmt, loadSessionProjectionsStmt, deleteSessionProjectionStmt },
  sessions,
  subAgentSessions,
  DESKTOP_DATA_PATHS,
  sessionPaths: { getLocalSessionDir, getLocalSessionEngineDir },
  sessionSearchIndex,
  remoteSessionDeletions,
  getSettings,
  getTraceHost,
  getDesktopAgentMode,
  mossLog,
  onSaveState = () => {},
  historyLimits = { count: 8, bytes: 24 * 1024 * 1024 },
  keepHistory = () => false,
}) {
  const savedRows = new WeakMap();
  const savedChunks = new WeakMap();
  const pendingHistoryStarts = new WeakMap();
  const histories = new Map();
  let selectedId;
  let trimTimer;

  function selectHistory(id) {
    selectedId = id;
    const record = sessions.get(id) || subAgentSessions.get(id);
    const entry = histories.get(record);
    if (entry) rememberHistory(record, entry);
  }

  function rememberHistory(record, entry) {
    if (!loadSessionHistoryStmt) return;
    histories.delete(record);
    histories.set(record, entry);
    if (!trimTimer) {
      trimTimer = setTimeout(() => {
        trimTimer = null;
        trimHistories();
      }, 250);
      trimTimer.unref();
    }
  }

  // Only committed snapshots can be unloaded. Check the actual events too:
  // some callers edit an array in place before scheduling persistence.
  function trimHistories(pressure = false) {
    let bytes = 0, count = 0;
    const started = performance.now();
    for (const [record, entry] of [...histories].reverse()) {
      if (record.deleted || (record.isSubAgent ? subAgentSessions : sessions).get(record.id) !== record) {
        histories.delete(record);
        continue;
      }
      if (record.id === selectedId || record.busy || record.runtime || record.preparingPrompt ||
          record.persistTimer || record.syncingLocalTranscript || record.retryTranscriptSave ||
          record.deleting || record.desktopSaveNotice || record.transcriptSaveNotice ||
          !savedRows.has(record)) continue;
      if (!pressure && count < historyLimits.count && bytes + entry.bytes <= historyLimits.bytes) {
        count++;
        bytes += entry.bytes;
        continue;
      }
      try {
        if (keepHistory(record)) continue;
        const revision = entry.raw ? hash(JSON.stringify(record.history)) : prepareHistory(record, 0).revision;
        if (revision !== entry.revision) continue;
      } catch { continue; }
      histories.delete(record);
      savedChunks.delete(record);
      record.historyLength = record.history.length;
      installLazyHistory(record);
      if (performance.now() - started >= 8) {
        setImmediate(() => trimHistories(pressure)).unref();
        break;
      }
    }
  }

  function prepareHistory(record, unchangedPrefixLength, saved = []) {
    if (record.historyLoaded === false) return null;
    const events = record.history;
    if (events.length <= HISTORY_CHUNK_SIZE) {
      const inline = JSON.stringify(events);
      return { inline, bytes: Buffer.byteLength(inline), revision: hash(inline), hashes: [], writes: [] };
    }
    // Only complete, previously committed chunks can belong to the unchanged prefix.
    const reusable = Math.min(unchangedPrefixLength, record.historyLength || 0, events.length);
    const hashes = saved.slice(0, Math.floor(reusable / HISTORY_CHUNK_SIZE));
    const sizes = histories.get(record)?.sizes?.slice(0, hashes.length) || [];
    const writes = [];
    for (let start = hashes.length * HISTORY_CHUNK_SIZE; start < events.length; start += HISTORY_CHUNK_SIZE) {
      const index = hashes.length;
      const json = JSON.stringify(events.slice(start, start + HISTORY_CHUNK_SIZE));
      const digest = hash(json);
      sizes.push(Buffer.byteLength(json));
      hashes.push(digest);
      if (digest !== saved[index]) writes.push({ index, events: json.slice(1, -1) });
    }
    return { inline: '[]', bytes: sizes.reduce((a, b) => a + b, 0), sizes, revision: hash(hashes.join('')), hashes, writes };
  }

  function projectionFor(record, history) {
    return {
      ...(record.workMode ? { workMode: record.workMode, skillIds: record.skillIds || record.workMode.skillIds }
        : !record.projectId && record.skillIds?.length ? { skillIds: record.skillIds } : {}),
      pendingPlanApproval: record.pendingPlanApproval || null,
      sourceTranscriptSignature: record.sourceTranscriptSignature || null,
      sourceResourceManifestSignature: record.sourceResourceManifestSignature || null,
      sourceTranscriptFailed: record.sourceTranscriptFailed === true,
      sourceTranscriptTerminalStatus: record.sourceTranscriptTerminalStatus || null,
      ...(record.isSubAgent ? { workerName: record.workerName || null } : {}),
      historyLength: record.historyLoaded === false ? record.historyLength || 0 : record.history.length,
      historyRevision: history?.revision ?? record.historyRevision ?? null,
    };
  }

  function installLazyHistory(record) {
    record.historyLoaded = false;
    Object.defineProperty(record, 'history', {
      configurable: true,
      enumerable: true,
      get() {
        const row = loadSessionHistoryStmt.get(record.id);
        if (!row) throw new Error(`Session history is unavailable: ${record.id}`);
        const history = JSON.parse(row.history_json);
        if (!Array.isArray(history)) throw new Error(`Invalid session history: ${record.id}`);
        record.history = history;
        rememberHistory(record, { raw: true, bytes: Buffer.byteLength(row.history_json), revision: hash(row.history_json) });
        record.pendingPlanApproval = derivePendingPlanApproval(history);
        if (!record.preview) record.preview = deriveSessionPreview(history) || '';
        if (record.agentMode === 'remote-direct') applyRemoteSessionHistoryTitle(record);
        return history;
      },
      set(history) {
        if (!Array.isArray(history)) throw new Error('Session history must be an array');
        Object.defineProperty(record, 'history', { configurable: true, enumerable: true, writable: true, value: history });
        record.historyLoaded = true;
      },
    });
  }

  function toPersistedSessionRow(sessionRecord, isSubAgent = false) {
    return [
      sessionRecord.id,
      sessionRecord.title,
      sessionRecord.workspace,
      sessionRecord.createdAt,
      sessionRecord.updatedAt,
      sessionRecord.messageCount,
      sessionRecord.preview || '',
      sessionRecord.agentMode === 'remote-direct' ? 'remote-direct' : 'local',
      normalizePermissionMode(sessionRecord.permissionMode, getSettings().permissionMode),
      sessionRecord.isCoordinatorMode ? 1 : 0,
      sessionRecord.remoteWorkspace || null,
      sessionRecord.underlyingSessionId,
      '[]', // Filled after comparing the metadata and history revision.
      isSubAgent ? 1 : 0,
      sessionRecord.workerSummariesJson || null,
      sessionRecord.assistantName || null,
      sessionRecord.projectId || null,
      normalizeOriginChannel(sessionRecord.originChannel, sessionRecord.sessionKind),
      JSON.stringify(normalizeStringList(sessionRecord.connectorIds)),
      normalizeSessionKind(sessionRecord.sessionKind),
      sessionRecord.sourceSessionId || null,
      sessionRecord.cronTaskId || null,
      sessionRecord.parentSessionId || null,
      sessionRecord.sessionRole || 'chat',
      sessionRecord.subagentStatus || null,
      PROJECT_TASK_STATUSES.has(sessionRecord.projectTaskStatus) ? sessionRecord.projectTaskStatus : null,
      sessionRecord.projectTaskPrompt || null,
      sessionRecord.projectTaskError || null,
      Number.isFinite(sessionRecord.projectTaskCompletedAt) ? sessionRecord.projectTaskCompletedAt : null,
      typeof sessionRecord.autoCollapseToolCalls === 'boolean'
        ? (sessionRecord.autoCollapseToolCalls ? 1 : 0)
        : null,
      normalizeToolDisplayMode(sessionRecord.toolDisplayMode),
      sessionRecord.rewindMessageId || null,
      Number.isFinite(sessionRecord.rewindCreatedAt) ? sessionRecord.rewindCreatedAt : null,
      sessionRecord.channelAppId || null,
      sessionRecord.channelInstanceId || null,
      sessionRecord.channelRuntimePolicy && typeof sessionRecord.channelRuntimePolicy === 'object'
        ? JSON.stringify(sessionRecord.channelRuntimePolicy)
        : null,
      JSON.stringify(normalizeStringList(sessionRecord.appIds)),
      normalizeSessionEffort(sessionRecord.effort),
      JSON.stringify(normalizeStringList(sessionRecord.appServiceIds)),
      sessionRecord.projectDefaults ? JSON.stringify(sessionRecord.projectDefaults) : null,
      sessionRecord.projectCreationMode ? 1 : 0,
      sessionRecord.modelOverride || null,
      sessionRecord.workModeId || sessionRecord.workMode?.id || 'work',
      sessionRecord.historyLoaded === false ? 0 : 1,
    ];
  }

  function parsePersistedSessionHistory(value) {
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function parsePersistedStringList(value) {
    if (Array.isArray(value)) return normalizeStringList(value);
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
      return normalizeStringList(JSON.parse(value));
    } catch {
      return [];
    }
  }

  function readProjectDefaults(value) {
    const defaults = parsePersistedObject(value);
    if (defaults) delete defaults.instructions;
    return defaults;
  }

  function parsePersistedObject(value) {
    if (!value || typeof value !== 'string') return null;
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function toSessionManifest(sessionRecord, isSubAgent = false) {
    return {
      kind: DESKTOP_SESSION_KIND,
      layoutVersion: DESKTOP_SESSION_LAYOUT_VERSION,
      id: sessionRecord.id,
      storageRootSessionId: sessionRecord.storageRootSessionId || sessionRecord.id,
      title: sessionRecord.sessionKind === 'agent-mail' && sessionRecord.title === 'Agent Mail'
        ? '协作邮箱'
        : sessionRecord.title,
      workspace: sessionRecord.workspace,
      remoteWorkspace: sessionRecord.remoteWorkspace || null,
      agentMode: sessionRecord.agentMode === 'remote-direct' ? 'remote-direct' : 'local',
      permissionMode: normalizePermissionMode(sessionRecord.permissionMode, getSettings().permissionMode),
      isCoordinatorMode: Boolean(sessionRecord.isCoordinatorMode),
      createdAt: sessionRecord.createdAt,
      updatedAt: sessionRecord.updatedAt,
      messageCount: sessionRecord.messageCount,
      preview: sessionRecord.preview || '',
      underlyingSessionId: sessionRecord.underlyingSessionId || null,
      isSubAgent: Boolean(isSubAgent),
      assistantName: sessionRecord.assistantName || null,
      projectId: sessionRecord.projectId || null,
      projectDefaults: sessionRecord.projectDefaults || null,
      ...(sessionRecord.workMode ? { workMode: sessionRecord.workMode } : {}),
      projectCreationMode: Boolean(sessionRecord.projectCreationMode),
      connectorIds: normalizeStringList(sessionRecord.connectorIds),
      appIds: normalizeStringList(sessionRecord.appIds),
      appServiceIds: normalizeStringList(sessionRecord.appServiceIds),
      sessionKind: normalizeSessionKind(sessionRecord.sessionKind),
      originChannel: normalizeOriginChannel(sessionRecord.originChannel, sessionRecord.sessionKind),
      channelAppId: sessionRecord.channelAppId || null,
      channelInstanceId: sessionRecord.channelInstanceId || null,
      channelRuntimePolicy: sessionRecord.channelRuntimePolicy || null,
      effort: normalizeSessionEffort(sessionRecord.effort),
      modelOverride: sessionRecord.modelOverride || null,
      workModeId: sessionRecord.workModeId || 'work',
      sourceSessionId: sessionRecord.sourceSessionId || null,
      sourceSessionTitle: sessionRecord.sourceSessionId
        ? sessions.get(sessionRecord.sourceSessionId)?.title || null
        : null,
      cronTaskId: sessionRecord.cronTaskId || null,
      parentSessionId: sessionRecord.parentSessionId || null,
      sessionRole: sessionRecord.sessionRole || 'chat',
      subagentStatus: sessionRecord.subagentStatus || null,
      workerName: sessionRecord.workerName || null,
      projectTaskStatus: PROJECT_TASK_STATUSES.has(sessionRecord.projectTaskStatus)
        ? sessionRecord.projectTaskStatus
        : null,
      projectTaskPrompt: sessionRecord.projectTaskPrompt || '',
      projectTaskError: sessionRecord.projectTaskError || '',
      projectTaskCompletedAt: Number.isFinite(sessionRecord.projectTaskCompletedAt)
        ? sessionRecord.projectTaskCompletedAt
        : null,
      toolDisplayMode: normalizeToolDisplayMode(
        sessionRecord.toolDisplayMode,
        sessionRecord.autoCollapseToolCalls,
      ),
    };
  }

  function persistSessionManifest(sessionRecord, isSubAgent = false) {
    try {
      const rootSessionId = sessionRecord.storageRootSessionId || sessionRecord.id;
      const sessionDir = getLocalSessionDir(sessionRecord.id, rootSessionId);
      fs.mkdirSync(sessionDir, { recursive: true });
      fs.mkdirSync(getLocalSessionEngineDir(sessionRecord.id, rootSessionId), { recursive: true });
      const manifestPath = path.join(sessionDir, 'session.json');
      const contents = `${JSON.stringify(toSessionManifest(sessionRecord, isSubAgent), null, 2)}\n`;
      if (!fs.existsSync(manifestPath) || fs.readFileSync(manifestPath, 'utf8') !== contents) fs.writeFileSync(manifestPath, contents, 'utf8');
    } catch (error) {
      mossLog('warn', 'session', 'Failed to persist session manifest', {
        sessionId: sessionRecord?.id,
        error: error?.message || String(error),
      });
      return error;
    }
    return null;
  }

  function syncSessionSearchIndexBestEffort(sessionRecord) {
    try {
      sessionSearchIndex.syncSession(sessionRecord);
    } catch (error) {
      mossLog('warn', 'session-search', 'Failed to update session search index', {
        sessionId: sessionRecord?.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  function savedSignature(row, projection, busy) {
    return hash(JSON.stringify([row, projection, Boolean(busy)]));
  }

  function persistSessionRecord(sessionRecord, isSubAgent = false, unchangedPrefixLength = 0) {
    if (sessionRecord?.deleted) return;
    try {
      writeSessionRecord(sessionRecord, isSubAgent, unchangedPrefixLength);
    } catch (error) {
      savedRows.delete(sessionRecord);
      onSaveState(sessionRecord, '会话记录', error);
      throw error;
    }
  }

  function writeSessionRecord(sessionRecord, isSubAgent, unchangedPrefixLength) {
    if (sessionRecord.historyLoaded !== false) sessionRecord.pendingPlanApproval = derivePendingPlanApproval(sessionRecord.history);
    if (sessionRecord.agentMode === 'remote-direct' && sessionRecord.historyLoaded !== false) applyRemoteSessionHistoryTitle(sessionRecord);
    const saved = savedChunks.get(sessionRecord);
    // If preparing or committing fails, the next save must check every chunk.
    savedChunks.delete(sessionRecord);
    const history = prepareHistory(sessionRecord, unchangedPrefixLength, saved);
    const row = toPersistedSessionRow(sessionRecord, isSubAgent);
    const projection = projectionFor(sessionRecord, history);
    const signature = savedSignature(row, projection, sessionRecord.busy);
    if (savedRows.get(sessionRecord) === signature) {
      if (history) rememberCommittedHistory(sessionRecord, history);
      return;
    }
    if (history) row[12] = history.inline;
    const expectedRevision = saved?.length ? sessionRecord.historyRevision : undefined;
    if (!saveSession(row, projection, history, expectedRevision)) {
      savedRows.delete(sessionRecord);
      return writeSessionRecord(sessionRecord, isSubAgent, 0);
    }
    if (history) rememberCommittedHistory(sessionRecord, history);
    sessionRecord.historyLength = projection.historyLength;
    sessionRecord.historyRevision = projection.historyRevision;
    if (!sessionRecord.busy && sessionRecord.historyLoaded !== false) syncSessionSearchIndexBestEffort(sessionRecord);
    if (sessionRecord.historyLoaded === false) sessionSearchIndex.syncTitle?.(sessionRecord);
    const manifestError = persistSessionManifest(sessionRecord, isSubAgent);
    if (manifestError) {
      savedRows.delete(sessionRecord);
      onSaveState(sessionRecord, '会话清单', manifestError);
      return;
    }
    onSaveState(sessionRecord, null, null);
    if (history) void getTraceHost()?.recordSession(sessionRecord, unchangedPrefixLength).catch(error => mossLog('warn', 'trace', error.message));
    savedRows.set(sessionRecord, signature);
  }

  function rememberCommittedHistory(record, { revision, bytes, sizes, hashes }) {
    savedChunks.set(record, hashes);
    rememberHistory(record, { revision, bytes, sizes });
  }

  function flushPendingSessionPersist(sessionRecord) {
    if (sessionRecord.persistTimer) {
      clearTimeout(sessionRecord.persistTimer);
      sessionRecord.persistTimer = null;
    }
    pendingHistoryStarts.delete(sessionRecord);
    persistSessionRecord(sessionRecord, sessionRecord.isSubAgent);
  }

  function schedulePersistSession(sessionRecord, immediate = false, unchangedPrefixLength = 0) {
    if (sessionRecord?.deleted) return;
    if (immediate) {
      flushPendingSessionPersist(sessionRecord);
      return;
    }
    const previousStart = pendingHistoryStarts.get(sessionRecord) ?? unchangedPrefixLength;
    pendingHistoryStarts.set(sessionRecord, Math.min(previousStart, unchangedPrefixLength));
    if (sessionRecord.persistTimer) return;
    sessionRecord.persistTimer = setTimeout(() => {
      sessionRecord.persistTimer = null;
      const start = pendingHistoryStarts.get(sessionRecord);
      pendingHistoryStarts.delete(sessionRecord);
      try {
        persistSessionRecord(sessionRecord, sessionRecord.isSubAgent, start);
      } catch (error) {
        mossLog('error', 'session', 'Failed to persist session', { sessionId: sessionRecord.id, error: error.message });
      }
    }, 200);
  }

  function deletePersistedSession(sessionId) {
    for (const record of histories.keys()) {
      if (record.id === sessionId) histories.delete(record);
    }
    deleteSessionStmt.run(sessionId);
    deleteSessionProjectionStmt?.run(sessionId);
    try {
      sessionSearchIndex.deleteSession(sessionId);
    } catch (error) {
      mossLog('warn', 'session-search', 'Failed to delete session search index entry', {
        sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  function inferPersistedSessionAgentMode(row) {
    if (row?.agent_mode === 'remote-direct') {
      return 'remote-direct';
    }
    if (row?.agent_mode === 'local') {
      return 'local';
    }
    if (getDesktopAgentMode() !== 'remote-direct') {
      return 'local';
    }

    const sessionId = typeof row?.underlying_session_id === 'string'
      ? row.underlying_session_id.trim()
      : '';
    const uiSessionId = typeof row?.id === 'string' ? row.id.trim() : '';
    if (!uiSessionId || !sessionId) {
      return 'local';
    }

    const transcriptPath = DESKTOP_DATA_PATHS.sessionTranscriptPath(uiSessionId, sessionId);
    return transcriptPath && hasFile(transcriptPath) ? 'local' : 'remote-direct';
  }

  function hydratePersistedSessions({
    rows = loadSessionsStmt.all(),
    subAgentRows = loadSubAgentSessionsStmt.all(),
    projectionRows = loadSessionProjectionsStmt?.all() || [],
  } = {}) {
    const projections = new Map(projectionRows.map(row => [row.session_id, parsePersistedObject(row.projection_json)]));
    const allRows = [...rows, ...subAgentRows];
    const parentById = new Map(allRows.map(row => [row.id, row.parent_session_id || null]));
    const rootFor = id => {
      const seen = new Set(); let current = id;
      while (parentById.get(current) && !seen.has(current)) { seen.add(current); current = parentById.get(current); }
      return current || id;
    };
    for (const row of rows) {
      const agentMode = inferPersistedSessionAgentMode(row);
      if (agentMode === 'remote-direct' && remoteSessionDeletions.has(row.underlying_session_id)) continue;
      const history = loadSessionHistoryStmt ? [] : parsePersistedSessionHistory(row.history_json);
      const preview = row.preview || '';
      const messageCount = Number(row.message_count) || 0;
      const sessionRecord = {
        id: row.id,
        workModeId: row.work_mode_id || 'work',
        title: row.title,
        workspace: row.workspace,
        remoteWorkspace: agentMode === 'remote-direct'
          ? (typeof row.remote_workspace === 'string' && row.remote_workspace.trim()
            ? row.remote_workspace.trim()
            : null)
          : null,
        agentMode,
        permissionMode: normalizePermissionMode(row.permission_mode, getSettings().permissionMode),
        storageRootSessionId: rootFor(row.id),
        sessionDir: getLocalSessionDir(row.id, rootFor(row.id)),
        isCoordinatorMode: Boolean(row.is_coordinator_mode),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        busy: false,
        busyStartedAt: null,
        messageCount,
        preview,
        underlyingSessionId: row.underlying_session_id || null,
        pendingPlanApproval: derivePendingPlanApproval(history),
        history,
        historyLoadedFromSource: false,
        workerSummariesJson: row.worker_summaries_json || null,
        runtime: null,
        pendingMcpRuntimeReload: false,
        resumeReadOnlyReason: null,
        workspaceWatcher: null,
        workspaceWatcherSyncTimer: null,
        subagentDirWatcher: null,
        subagentDirWatcherPath: null,
        persistTimer: null,
        isSubAgent: false,
        assistantName: row.assistant_name || null,
        assistantSystemPrompt: '',
        projectId: normalizeOptionalProjectId(row.project_id),
        projectDefaults: readProjectDefaults(row.project_defaults_json),
        projectCreationMode: Boolean(row.project_creation_mode),
        connectorIds: parsePersistedStringList(row.connector_ids_json),
        appIds: parsePersistedStringList(row.app_ids_json),
        appServiceIds: parsePersistedStringList(row.app_service_ids_json),
        sessionKind: normalizeSessionKind(row.session_kind),
        originChannel: normalizeOriginChannel(row.origin_channel, row.session_kind),
        sourceSessionId: row.source_session_id || null,
        cronTaskId: row.cron_task_id || null,
        parentSessionId: row.parent_session_id || null,
        sessionRole: row.session_role || 'chat',
        subagentStatus: row.subagent_status || null,
        projectTaskStatus: PROJECT_TASK_STATUSES.has(row.project_task_status)
          ? row.project_task_status
          : row.project_id && !row.parent_session_id ? 'idle' : null,
        projectTaskPrompt: typeof row.project_task_prompt === 'string' ? row.project_task_prompt : '',
        projectTaskError: typeof row.project_task_error === 'string' ? row.project_task_error : '',
        projectTaskCompletedAt: Number.isFinite(row.project_task_completed_at)
          ? row.project_task_completed_at
          : null,
        toolDisplayMode: normalizeToolDisplayMode(
          row.tool_display_mode,
          row.auto_collapse_tool_calls == null ? null : Boolean(row.auto_collapse_tool_calls),
        ),
      modelOverride: typeof row.model_override === 'string' && row.model_override.trim()
        ? row.model_override.trim()
        : null,
        rewindMessageId: row.rewind_message_id || null,
        rewindCreatedAt: Number.isFinite(row.rewind_created_at) ? row.rewind_created_at : null,
        channelAppId: row.channel_app_id || null,
        channelInstanceId: row.channel_instance_id || null,
        channelRuntimePolicy: parsePersistedObject(row.channel_runtime_policy_json),
        effort: normalizeSessionEffort(row.effort),
      };
      if (agentMode === 'remote-direct') {
        applyRemoteSessionWorkspace(sessionRecord, sessionRecord.remoteWorkspace);
        applyRemoteSessionHistoryTitle(sessionRecord);
      }
      sessions.set(sessionRecord.id, sessionRecord);
      Object.assign(sessionRecord, projections.get(sessionRecord.id) || {});
      if (loadSessionHistoryStmt) installLazyHistory(sessionRecord);
      savedRows.set(sessionRecord, savedSignature(toPersistedSessionRow(sessionRecord), projectionFor(sessionRecord, null), false));
    }

    // Load sub-agent sessions
    for (const row of subAgentRows) {
      const agentMode = inferPersistedSessionAgentMode(row);
      const history = loadSessionHistoryStmt ? [] : parsePersistedSessionHistory(row.history_json);
      const preview = row.preview || '';
      const messageCount = Number(row.message_count) || 0;
      const sessionRecord = {
        id: row.id,
        workModeId: row.work_mode_id || 'work',
        title: row.title,
        workspace: row.workspace,
        remoteWorkspace: agentMode === 'remote-direct'
          ? (typeof row.remote_workspace === 'string' && row.remote_workspace.trim()
            ? row.remote_workspace.trim()
            : null)
          : null,
        agentMode,
        permissionMode: normalizePermissionMode(row.permission_mode, getSettings().permissionMode),
        storageRootSessionId: rootFor(row.id),
        sessionDir: getLocalSessionDir(row.id, rootFor(row.id)),
        isCoordinatorMode: false,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        busy: false,
        busyStartedAt: null,
        messageCount,
        preview,
        underlyingSessionId: row.underlying_session_id || null,
        pendingPlanApproval: derivePendingPlanApproval(history),
        history,
        historyLoadedFromSource: false,
        workerSummariesJson: row.worker_summaries_json || null,
        runtime: null,
        pendingMcpRuntimeReload: false,
        resumeReadOnlyReason: '子会话记录为只读，请返回主会话继续协调。',
        workerName: null,
        workspaceWatcher: null,
        workspaceWatcherSyncTimer: null,
        persistTimer: null,
        isSubAgent: true,
        assistantName: row.assistant_name || null,
        assistantSystemPrompt: '',
        projectId: normalizeOptionalProjectId(row.project_id),
        projectDefaults: readProjectDefaults(row.project_defaults_json),
        projectCreationMode: Boolean(row.project_creation_mode),
        connectorIds: parsePersistedStringList(row.connector_ids_json),
        appIds: parsePersistedStringList(row.app_ids_json),
        appServiceIds: parsePersistedStringList(row.app_service_ids_json),
        sessionKind: normalizeSessionKind(row.session_kind),
        originChannel: normalizeOriginChannel(row.origin_channel, row.session_kind),
        sourceSessionId: row.source_session_id || null,
        cronTaskId: row.cron_task_id || null,
        parentSessionId: row.parent_session_id || null,
        sessionRole: row.session_role || 'chat',
        subagentStatus: row.subagent_status || 'completed',
        projectTaskStatus: null,
        projectTaskPrompt: '',
        projectTaskError: '',
        projectTaskCompletedAt: null,
        toolDisplayMode: normalizeToolDisplayMode(
          row.tool_display_mode,
          row.auto_collapse_tool_calls == null ? null : Boolean(row.auto_collapse_tool_calls),
        ),
      modelOverride: typeof row.model_override === 'string' && row.model_override.trim()
        ? row.model_override.trim()
        : null,
        rewindMessageId: null,
        rewindCreatedAt: null,
        channelAppId: row.channel_app_id || null,
        channelInstanceId: row.channel_instance_id || null,
        channelRuntimePolicy: parsePersistedObject(row.channel_runtime_policy_json),
        effort: normalizeSessionEffort(row.effort),
      };
      if (agentMode === 'remote-direct') {
        applyRemoteSessionWorkspace(sessionRecord, sessionRecord.remoteWorkspace);
      }
      subAgentSessions.set(sessionRecord.id, sessionRecord);
      Object.assign(sessionRecord, projections.get(sessionRecord.id) || {});
      if (loadSessionHistoryStmt) installLazyHistory(sessionRecord);
      savedRows.set(sessionRecord, savedSignature(toPersistedSessionRow(sessionRecord, true), projectionFor(sessionRecord, null), false));
    }
  }


  return {
    selectHistory,
    isSelectedHistory: record => record.id === selectedId,
    trimHistories,
    persistSessionRecord,
    schedulePersistSession,
    flushPendingSessionPersist,
    deletePersistedSession,
    hydratePersistedSessions,
  };
}
