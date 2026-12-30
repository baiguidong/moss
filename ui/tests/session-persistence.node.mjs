import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { loadSessionStartupRows, prepareSessionStatements } from '../src/session-database.mjs';
import { createSessionSaveNotices, isTranscriptSavingOff } from '../src/session-save-notices.mjs';
import { createSessionPersistence } from '../src/session-persistence.mjs';
import { createSessionPaths } from '../src/session-paths.mjs';
import { createDesktopDataPaths } from '../src/desktop-data-layout.mjs';
import { createSessionSearchIndex } from '../src/session-search-index.mjs';
import { createRemoteSessionDeletionStore } from '../src/remote-session-reconcile.mjs';
import { createWorldRooms } from '../src/world-rooms.mjs';

test('only local Agent transcripts warn for a truthy inherited skip marker', () => {
  for (const value of ['1', 'yes', 'ON', ' True ']) {
    const env = { CLAUDE_CODE_SKIP_PROMPT_HISTORY: value };
    assert.equal(isTranscriptSavingOff({ agentMode: 'local' }, env), true);
    assert.equal(isTranscriptSavingOff({ agentMode: 'remote-direct' }, env), false);
  }
  for (const value of [undefined, '', '0', 'false', 'no', 'off', 'other']) {
    assert.equal(isTranscriptSavingOff({}, { CLAUDE_CODE_SKIP_PROMPT_HISTORY: value }), false);
  }
});

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'moss-session-persistence-'));
  const paths = createDesktopDataPaths(root);
  const sessionPaths = createSessionPaths({ DESKTOP_DATA_PATHS: paths });
  let db;
  let settings = { permissionMode: 'default' };
  let traceHost = null;
  const timers = new Set();
  t.after(() => {
    for (const record of timers) clearTimeout(record.persistTimer);
    db?.close();
    rmSync(root, { recursive: true, force: true });
  });
  function open(options = {}) {
    db?.close();
    db = new DatabaseSync(path.join(root, 'sessions.db'));
    const statements = prepareSessionStatements(db);
    const sessions = new Map();
    const subAgentSessions = new Map();
    const remoteSessionDeletions = createRemoteSessionDeletionStore(db);
    const searchIndex = createSessionSearchIndex(db);
    const indexed = [];
    const warnings = [];
    const saveEvents = [];
    const service = createSessionPersistence({
      ...options,
      statements, sessions, subAgentSessions, DESKTOP_DATA_PATHS: paths, sessionPaths,
      remoteSessionDeletions,
      sessionSearchIndex: {
        syncTitle: record => searchIndex.syncTitle(record),
        syncSession(record) { indexed.push(record.id); searchIndex.syncSession(record); },
        deleteSession: id => searchIndex.deleteSession(id),
      },
      getSettings: () => settings, getTraceHost: () => traceHost,
      getDesktopAgentMode: () => 'remote-direct',
      onSaveState: (record, label, error) => saveEvents.push([record.id, label, error?.message]),
      mossLog: (...args) => warnings.push(args),
    });
    return { db, statements, sessions, subAgentSessions, remoteSessionDeletions, indexed, warnings, saveEvents, ...service };
  }
  return {
    root, paths, sessionPaths, open, timers,
    setSettings: value => { settings = value; },
    setTraceHost: value => { traceHost = value; },
  };
}

function record(id, extra = {}) {
  return {
    id, title: 'Round trip', workspace: '/local/workspace', agentMode: 'local',
    createdAt: 10, updatedAt: 20, messageCount: 1, underlyingSessionId: 'engine',
    history: [{ type: 'user', uuid: 'u1', prompt: 'Preserve this conversation' }],
    ...extra,
  };
}

test('evicts idle histories by recency and bytes, including chunked histories', t => {
  const limits = { count: 1, bytes: 100000 };
  const service = fixture(t).open({ historyLimits: limits });
  const events = Array.from({ length: 130 }, (_, index) => ({ type: 'user', prompt: 'item ' + index }));
  const [first, second, third] = ['first', 'second', 'third'].map(id => {
    const entry = record(id, { history: structuredClone(events) });
    service.sessions.set(id, entry);
    service.persistSessionRecord(entry);
    return entry;
  });
  service.selectHistory(first.id);
  service.trimHistories();
  assert.equal(second.historyLoaded, false);
  assert.deepEqual(second.history, events);
  service.trimHistories();
  assert.equal(third.historyLoaded, false);
  limits.bytes = 10;
  service.trimHistories();
  assert.equal(second.historyLoaded, false);
  assert.deepEqual(second.history, events);
  second.history.push({ type: 'user', prompt: 'next' });
  service.persistSessionRecord(second, false, 130);
  service.trimHistories(true);
  assert.notEqual(first.historyLoaded, false);
  assert.equal(second.historyLoaded, false);
  assert.equal(second.history.at(-1).prompt, 'next');
  assert.deepEqual(second.history.slice(0, 130), events);
});

test('pressure preserves unsaved, pinned, busy and failed writes until safe', t => {
  const f = fixture(t);
  const service = f.open({ keepHistory: r => r.id === 'pinned' });
  for (const id of ['busy', 'dirty', 'pending', 'pinned', 'failed', 'runtime', 'idle']) {
    const item = record(id);
    service.sessions.set(id, item);
    service.persistSessionRecord(item);
  }
  const items = Object.fromEntries(service.sessions);
  items.busy.busy = true;
  items.dirty.history[0].prompt = 'not saved';
  items.runtime.runtime = {};
  service.schedulePersistSession(items.pending);
  f.timers.add(items.pending);
  service.db.exec("CREATE TRIGGER reject_write BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT,'save failed'); END");
  items.failed.title = 'changed';
  assert.throws(() => service.persistSessionRecord(items.failed), /save failed/);
  service.trimHistories(true);
  for (const [id, item] of service.sessions) assert.equal(item.historyLoaded === false, id === 'idle', id);
  assert.equal(items.dirty.history[0].prompt, 'not saved');
});

test('reopens real SQLite records, manifests and read-only child sessions with metadata intact', async t => {
  const f = fixture(t);
  let service = f.open();
  const main = record('parent', {
    projectId: 'project', isCoordinatorMode: true, permissionMode: 'plan', effort: 'xhigh',
    modelOverride: 'model-a',
    projectDefaults: { version: 1, instructions: 'frozen rules', skillIds: ['skill'], agentTeamsEnabled: false },
    appIds: ['builder', 'mcp', 'builder'],
    appServiceIds: ['["customer.app","sales"]', '["customer.app","sales"]'],
    connectorIds: [' mail ', 'drive', 'mail'], sessionKind: 'cron', originChannel: 'cron',
    sourceSessionId: 'source', cronTaskId: 'cron-1', sessionRole: 'coordinator',
    assistantName: 'Expert', workerSummariesJson: '[{"status":"completed"}]',
    projectTaskStatus: 'waiting_for_user', projectTaskPrompt: 'Task', projectTaskError: 'detail',
    projectTaskCompletedAt: 42, toolDisplayMode: 'merged', rewindMessageId: 'u1', rewindCreatedAt: 35,
    channelAppId: 'app', channelInstanceId: 'instance', channelRuntimePolicy: { tools: ['Read'] },
    history: [
      ...record('unused').history,
      { type: 'app_plan_state', kind: 'plan', state: 'awaiting_approval', plan: 'Review me', timestamp: 30 },
    ],
  });
  service.sessions.set('source', { title: 'Source title' });
  service.persistSessionRecord(main);
  service.persistSessionRecord(record('child', { parentSessionId: 'parent', sessionRole: 'worker', workerName: 'reviewer', isSubAgent: true }), true);
  const manifest = JSON.parse(readFileSync(path.join(f.sessionPaths.getLocalSessionDir('parent'), 'session.json'), 'utf8'));
  assert.equal(manifest.sourceSessionTitle, 'Source title');
  assert.equal(manifest.layoutVersion, 3);
  assert.equal(manifest.toolDisplayMode, 'merged');
  assert.equal(manifest.effort, 'xhigh');
  assert.equal(manifest.modelOverride, 'model-a');
  service = f.open();
  f.setSettings({ permissionMode: 'default', model: 'model-b' });
  const startupRows = await loadSessionStartupRows(path.join(f.root, 'sessions.db'), service.statements);
  for (const statement of [service.statements.loadSessionsStmt, service.statements.loadSubAgentSessionsStmt, service.statements.loadSessionProjectionsStmt]) {
    statement.all = () => assert.fail('Hydration must reuse the worker snapshot');
  }
  service.hydratePersistedSessions(startupRows);
  const restored = service.sessions.get('parent');
  for (const key of ['title', 'workspace', 'createdAt', 'updatedAt', 'messageCount', 'underlyingSessionId',
    'history', 'projectId', 'isCoordinatorMode', 'permissionMode', 'effort', 'modelOverride', 'sessionKind', 'originChannel',
    'sourceSessionId', 'cronTaskId', 'sessionRole', 'assistantName', 'workerSummariesJson',
    'projectTaskStatus', 'projectTaskPrompt', 'projectTaskError', 'projectTaskCompletedAt',
    'toolDisplayMode', 'rewindMessageId', 'rewindCreatedAt', 'channelAppId', 'channelInstanceId', 'channelRuntimePolicy']) {
    assert.deepEqual(restored[key], main[key], key);
  }
  assert.deepEqual(restored.projectDefaults, { version: 1, skillIds: ['skill'], agentTeamsEnabled: false });
  assert.deepEqual(restored.connectorIds, ['mail', 'drive']);
  assert.deepEqual(restored.appIds, ['builder', 'mcp']);
  assert.deepEqual(restored.appServiceIds, ['["customer.app","sales"]']);
  assert.deepEqual(manifest.appServiceIds, restored.appServiceIds);
  assert.equal(restored.busy, false);
  assert.equal(restored.runtime, null);
  assert.equal(restored.workspaceWatcher, null);
  assert.equal(restored.persistTimer, null);
  assert.equal(restored.pendingPlanApproval.plan, 'Review me');
  assert.equal(service.sessions.has('child'), false);
  assert.equal(service.subAgentSessions.get('child').parentSessionId, 'parent');
  assert.equal(service.subAgentSessions.get('child').workerName, 'reviewer');
  assert.match(service.subAgentSessions.get('child').resumeReadOnlyReason, /只读/);
  assert.deepEqual(service.warnings, []);
});

test('uses current settings and late Trace Host while deferring search indexing of busy sessions', t => {
  const f = fixture(t);
  const service = f.open();
  const session = record('live', { busy: true, permissionMode: null });
  service.persistSessionRecord(session);
  assert.deepEqual(service.indexed, []);
  const traced = [];
  f.setSettings({ permissionMode: 'plan' });
  f.setTraceHost({ recordSession: async record => traced.push(record.id) });
  session.busy = false;
  service.persistSessionRecord(session);
  assert.equal(service.statements.loadSessionsStmt.all()[0].permission_mode, 'plan');
  const manifest = JSON.parse(readFileSync(path.join(f.sessionPaths.getLocalSessionDir('live'), 'session.json'), 'utf8'));
  assert.equal(manifest.permissionMode, 'plan');
  assert.deepEqual(service.indexed, ['live']);
  assert.deepEqual(traced, ['live']);
});

test('coalesces delayed saves and flushes the latest record immediately without a duplicate write', async t => {
  const f = fixture(t);
  const service = f.open();
  const session = record('debounced');
  f.timers.add(session);
  service.schedulePersistSession(session);
  const timer = session.persistTimer;
  session.title = 'Latest title';
  service.schedulePersistSession(session);
  assert.equal(session.persistTimer, timer);
  assert.equal(service.statements.loadSessionsStmt.all().length, 0);
  service.schedulePersistSession(session, true);
  assert.equal(session.persistTimer, null);
  assert.equal(service.statements.loadSessionsStmt.all()[0].title, 'Latest title');
  await delay(250);
  assert.deepEqual(service.indexed, ['debounced']);
});

test('a pending timer and explicit flush cannot recreate a deleted record or manifest', async t => {
  const f = fixture(t);
  const service = f.open();
  const session = record('removed');
  f.timers.add(session);
  service.persistSessionRecord(session);
  service.schedulePersistSession(session);
  session.deleted = true;
  service.deletePersistedSession(session.id);
  rmSync(f.sessionPaths.getLocalSessionDir(session.id), { recursive: true });
  await delay(250);
  assert.equal(session.persistTimer, null);
  service.flushPendingSessionPersist(session);
  service.schedulePersistSession(session, true);
  assert.deepEqual(service.statements.loadSessionsStmt.all(), []);
  assert.throws(() => readFileSync(path.join(f.sessionPaths.getLocalSessionDir(session.id), 'session.json')), /ENOENT/);
  assert.deepEqual(service.indexed, ['removed']);
});

test('restores remote workspace/title mappings and honors durable remote tombstones', t => {
  const f = fixture(t);
  let service = f.open();
  for (const id of ['remote', 'removed-remote']) service.persistSessionRecord(record(id, {
    title: 'New Session', agentMode: 'remote-direct', remoteWorkspace: '/server/project',
    underlyingSessionId: `server-${id}`,
    history: [{ type: 'user', message: { content: 'Preserve this conversation' } }],
  }));
  service.remoteSessionDeletions.mark('server-removed-remote');
  service = f.open();
  service.hydratePersistedSessions();
  const remote = service.sessions.get('remote');
  assert.equal(remote.underlyingSessionId, 'server-remote');
  assert.equal(remote.remoteWorkspace, '/server/project');
  assert.equal(remote.workspace, '/server/project');
  assert.equal(remote.title, 'Preserve this conversation');
  assert.equal(service.sessions.has('removed-remote'), false);
});

test('infers legacy modes without parsing corrupt history and refuses to erase it', t => {
  const f = fixture(t);
  const service = f.open();
  for (const id of ['local', 'remote']) {
    service.persistSessionRecord(record(id));
    service.db.prepare("UPDATE sessions SET agent_mode = 'legacy', history_json = '{broken', connector_ids_json = 'bad', channel_runtime_policy_json = '[]' WHERE id = ?").run(id);
  }
  writeFileSync(f.paths.sessionTranscriptPath('local', 'engine'), '{}\n');
  service.hydratePersistedSessions();
  assert.equal(service.sessions.get('local').agentMode, 'local');
  assert.equal(service.sessions.get('remote').agentMode, 'remote-direct');
  assert.throws(() => service.sessions.get('local').history, SyntaxError);
  service.sessions.get('local').title = 'Renamed';
  service.persistSessionRecord(service.sessions.get('local'));
  assert.equal(service.statements.loadSessionHistoryStmt.get('local').history_json, '{broken');
  assert.deepEqual(service.sessions.get('local').connectorIds, []);
  assert.equal(service.sessions.get('local').channelRuntimePolicy, null);
});

test('metadata hydration and unchanged shutdown do not read history or write business records', t => {
  const f = fixture(t);
  let service = f.open();
  service.persistSessionRecord(record('lazy'));
  const manifestPath = path.join(f.sessionPaths.getLocalSessionDir('lazy'), 'session.json');
  const manifestTime = statSync(manifestPath).mtimeMs;
  service = f.open();
  let reads = 0;
  const load = service.statements.loadSessionHistoryStmt.get.bind(service.statements.loadSessionHistoryStmt);
  service.statements.loadSessionHistoryStmt.get = id => { reads++; return load(id); };
  const before = service.db.prepare('SELECT total_changes() AS count').get().count;
  service.hydratePersistedSessions();
  const session = service.sessions.get('lazy');
  assert.equal(session.historyLoaded, false);
  service.flushPendingSessionPersist(session);
  assert.equal(reads, 0);
  assert.equal(service.db.prepare('SELECT total_changes() AS count').get().count, before);
  assert.equal(statSync(manifestPath).mtimeMs, manifestTime);
  assert.deepEqual(service.indexed, []);
  assert.equal(session.history[0].prompt, 'Preserve this conversation');
  assert.equal(session.history.length, 1);
  assert.equal(reads, 1);
});

test('unopened metadata edits preserve history, approval, source signatures and searchable messages', t => {
  const f = fixture(t);
  let service = f.open();
  service.persistSessionRecord(record('metadata', {
    sourceTranscriptSignature: 'source-v1', sourceResourceManifestSignature: 'resources-v1',
    history: [...record('unused').history, { type: 'app_plan_state', kind: 'plan', state: 'awaiting_approval', plan: 'Keep this plan', timestamp: 30 }],
  }));
  const original = service.statements.loadSessionHistoryStmt.get('metadata').history_json;
  service = f.open();
  service.hydratePersistedSessions();
  const session = service.sessions.get('metadata');
  assert.equal(session.pendingPlanApproval.plan, 'Keep this plan');
  session.title = 'Changed title';
  let snapshots = 0;
  f.setTraceHost({ async recordSession() { snapshots++; } });
  service.persistSessionRecord(session);
  assert.equal(session.historyLoaded, false);
  assert.equal(service.statements.loadSessionHistoryStmt.get('metadata').history_json, original);
  assert.equal(session.sourceTranscriptSignature, 'source-v1');
  assert.equal(session.sourceResourceManifestSignature, 'resources-v1');
  assert.equal(snapshots, 0);
  const search = createSessionSearchIndex(service.db);
  assert.equal(search.search('conversation', { sessionIds: ['metadata'] }).length, 1);
  assert.equal(search.search('Changed title', { sessionIds: ['metadata'] }).length, 1);
});

test('appends to a legacy long history without rewriting or serializing its committed prefix', async t => {
  const f = fixture(t);
  let service = f.open();
  const events = Array.from({ length: 150 }, (_, index) => ({ type: 'user', uuid: String(index), prompt: '地图 🗺️ "\n' + index }));
  service.persistSessionRecord(record('large'));
  service.db.prepare('UPDATE sessions SET history_json = ? WHERE id = ?').run(JSON.stringify(events), 'large');
  service.hydratePersistedSessions();
  const session = service.sessions.get('large');
  assert.deepEqual(session.history, events);
  session.busy = true;
  service.persistSessionRecord(session);
  const traced = [];
  f.setTraceHost({ async recordSession(_record, unchangedPrefixLength) { traced.push(unchangedPrefixLength); } });
  service.db.exec(`CREATE TEMP TABLE changed (idx INTEGER);
    CREATE TEMP TRIGGER record_chunk_update AFTER UPDATE ON session_history_chunks BEGIN
      INSERT INTO changed VALUES (NEW.chunk_index); END`);
  let reads = 0;
  Object.defineProperty(session.history[0], 'toJSON', { value() { reads++; return events[0]; } });
  for (let index = 0; index < 2; index++) {
    const previous = session.history.length;
    session.history.push({ type: 'stream_event', index });
    service.schedulePersistSession(session, false, previous);
  }
  await delay(250);
  assert.equal(reads, 0);
  assert.deepEqual(traced, [150]);
  assert.deepEqual(service.db.prepare('SELECT idx FROM changed').all().map(row => row.idx), [2]);
  const expected = [...events, { type: 'stream_event', index: 0 }, { type: 'stream_event', index: 1 }];
  assert.equal(service.statements.loadSessionHistoryStmt.get('large').history_json, JSON.stringify(expected));
  session.history[5] = expected[5] = { type: 'assistant', message: { usage: { output_tokens: 54 } } };
  const finalDelta = { type: 'stream_event', event: { type: 'message_delta' } };
  session.history.push(finalDelta);
  expected.push(finalDelta);
  service.persistSessionRecord(session, false, 5);
  assert.deepEqual(traced, [150, 5]);
  service = f.open();
  service.hydratePersistedSessions();
  const reopened = service.sessions.get('large');
  reopened.title = 'Renamed';
  service.persistSessionRecord(reopened);
  assert.equal(reopened.historyLoaded, false);
  assert.deepEqual(reopened.history, expected);
  reopened.history = reopened.history.slice(0, 4);
  service.persistSessionRecord(reopened);
  assert.deepEqual(JSON.parse(service.statements.loadSessionHistoryStmt.get('large').history_json), expected.slice(0, 4));
  assert.equal(service.db.prepare('SELECT count(*) AS n FROM session_history_chunks').get().n, 0);
});

test('coalesces earlier edits with stream appends and atomically retries a failed save', async t => {
  const f = fixture(t);
  const service = f.open();
  const events = Array.from({ length: 130 }, (_, index) => ({ type: 'user', uuid: String(index), prompt: String(index) }));
  const session = record('retry', { history: events, busy: true });
  service.persistSessionRecord(session);
  const original = service.statements.loadSessionHistoryStmt.get('retry').history_json;
  const originalRevision = session.historyRevision;
  session.history[1].prompt = 'updated';
  service.schedulePersistSession(session);
  session.history.push({ type: 'stream_event' });
  service.schedulePersistSession(session, false, 130);
  service.db.exec(`CREATE TEMP TRIGGER fail_save BEFORE UPDATE ON session_projections BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  await delay(250);
  assert.equal(service.statements.loadSessionHistoryStmt.get('retry').history_json, original);
  assert.equal(session.historyRevision, originalRevision);
  assert.match(service.warnings.at(-1)[3].error, /test failure/);
  service.db.exec('DROP TRIGGER fail_save');
  session.history.push({ type: 'result' });
  service.schedulePersistSession(session, false, 131);
  await delay(250);
  assert.equal(service.statements.loadSessionHistoryStmt.get('retry').history_json, JSON.stringify(session.history));
  assert.notEqual(session.historyRevision, originalRevision);
  service.deletePersistedSession(session.id);
  assert.equal(service.db.prepare('SELECT count(*) AS n FROM session_history_chunks').get().n, 0);
});

test('overlapping session records cannot combine chunks from different committed histories', t => {
  const service = fixture(t).open();
  const original = record('overlap', { busy: true, history: Array.from({ length: 131 }, (_, index) => ({ index })) });
  service.persistSessionRecord(original);
  const replacement = { ...original, history: structuredClone(original.history) };
  replacement.history[0].index = -1;
  service.persistSessionRecord(replacement);
  original.history.push({ index: 131 });
  service.persistSessionRecord(original, false, 131);
  assert.equal(service.statements.loadSessionHistoryStmt.get('overlap').history_json, JSON.stringify(original.history));
});

test('cold opening an unchanged chunked history only saves the updated metadata', t => {
  const f = fixture(t);
  let service = f.open();
  const events = Array.from({ length: 150 }, (_, index) => ({ type: 'user', prompt: 'message ' + index }));
  service.persistSessionRecord(record('cold', { history: events }));
  service = f.open();
  service.hydratePersistedSessions();
  const session = service.sessions.get('cold');
  session.history = structuredClone(events);
  session.updatedAt++;
  service.db.exec(`CREATE TEMP TRIGGER unexpected_chunk BEFORE INSERT ON session_history_chunks
    BEGIN SELECT RAISE(ABORT, 'redundant cold-open chunk write'); END`);
  service.persistSessionRecord(session);
  assert.equal(service.statements.loadSessionsStmt.all()[0].updated_at, session.updatedAt);
  assert.deepEqual(JSON.parse(service.statements.loadSessionHistoryStmt.get('cold').history_json), events);
});

test('room tools survive reopening an ordinary chat, independently of other Bob chats', async t => {
  const f = fixture(t);
  const rooms = () => createWorldRooms({ root: path.join(f.root, 'rooms'), owner: () => 'local' });
  const initial = f.open();
  const id = 'room-chat';
  await rooms().bind({ id, sessionDir: f.sessionPaths.getLocalSessionDir(id) },
    { roomId: 'skyline', version: 0, focused: 'salon' });
  initial.persistSessionRecord(record(id, { skillIds: ['bob'] }));
  initial.persistSessionRecord(record('other', { skillIds: ['bob'] }));
  const restored = f.open();
  restored.hydratePersistedSessions();
  const chat = restored.sessions.get(id);
  assert.equal(chat.workModeId, 'work');
  assert.deepEqual(chat.skillIds, ['bob']);
  const host = rooms();
  assert.equal(host.context(chat).focused, 'salon');
  assert.equal((await host.tools(chat).call('WorldList', {})).current, 'skyline');
  assert.equal(host.tools(restored.sessions.get('other')), null);
});

test('work mode IDs migrate from legacy presets and survive a database reopen', t => {
  const f = fixture(t);
  let service = f.open();
  service.persistSessionRecord(record('legacy-work'));
  const custom = { id: 'custom-id', name: '周报', skillIds: ['report'] };
  service.persistSessionRecord(record('legacy-custom', { workMode: custom }));
  service.db.exec('ALTER TABLE sessions DROP COLUMN work_mode_id');
  service = f.open();
  service.hydratePersistedSessions();
  assert.equal(service.sessions.get('legacy-work').workModeId, 'work');
  assert.equal(service.sessions.get('legacy-custom').workModeId, custom.id);
  assert.deepEqual(service.sessions.get('legacy-custom').workMode, custom);
  service.persistSessionRecord(record('chat', { workModeId: 'conversation' }));
  service = f.open();
  service.hydratePersistedSessions();
  assert.equal(service.sessions.get('chat').workModeId, 'conversation');
  assert.equal(service.db.prepare('SELECT work_mode_id FROM sessions WHERE id = ?').get('legacy-custom').work_mode_id, custom.id);
});


test('immediate and delayed SQLite failures keep all changes for a subsequent retry', async t => {
  const f = fixture(t);
  const service = f.open();
  const session = record('failed-save');
  service.persistSessionRecord(session);
  service.db.exec("CREATE TRIGGER failed_update BEFORE UPDATE ON sessions BEGIN SELECT RAISE(ABORT,'database or disk is full'); END");
  session.history.push({ type: 'assistant', uuid: 'two', message: { content: 'answer' } });
  session.messageCount++;
  assert.throws(() => service.schedulePersistSession(session, true), /disk is full/);
  service.schedulePersistSession(session);
  await delay(300);
  assert.deepEqual(service.saveEvents.slice(-2), Array(2).fill([session.id, '会话记录', 'database or disk is full']));
  service.db.exec('DROP TRIGGER failed_update');
  service.schedulePersistSession(session, true);
  assert.deepEqual(service.saveEvents.at(-1), [session.id, null, undefined]);
  const reopened = f.open();
  reopened.hydratePersistedSessions();
  assert.deepEqual(reopened.sessions.get(session.id).history, session.history);
});

test('manifest write failure can be retried after SQLite has committed', t => {
  const f = fixture(t);
  const service = f.open();
  const session = record('manifest');
  service.persistSessionRecord(session);
  const file = path.join(f.sessionPaths.getLocalSessionDir(session.id), 'session.json');
  rmSync(file);
  mkdirSync(file);
  session.title = 'Updated';
  service.persistSessionRecord(session);
  assert.equal(service.saveEvents.at(-1)[1], '会话清单');
  rmSync(file, { recursive: true });
  service.persistSessionRecord(session);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).title, session.title);
  assert.equal(service.saveEvents.at(-1)[1], null);
});

test('independent save warnings clear only their own source and belong to the affected session', async () => {
  const events = [];
  const notices = createSessionSaveNotices(record => events.push(record.id));
  const a = record('one');
  const b = record('two');
  const listener = notices.transcriptListener(a);
  notices.onSaveState(b, '会话记录', new Error('SQLITE_FULL'));
  const retry = async () => listener(null);
  listener(new Error('EACCES'), retry);
  notices.onSaveState(a, '会话清单', new Error('EROFS'));
  notices.onSaveState(a, '会话清单', new Error('EROFS'));
  assert.equal(events.length, 3);
  assert.match(a.transcriptSaveNotice, /写入权限/);
  assert.match(b.desktopSaveNotice, /磁盘空间/);
  await a.retryTranscriptSave();
  assert.equal(a.transcriptSaveNotice, null);
  assert.match(a.desktopSaveNotice, /会话清单/);
  notices.onSaveState(a, null, null);
  assert.equal(a.desktopSaveNotice, null);
  assert.match(b.desktopSaveNotice, /磁盘空间/);
  let discarded = false;
  a.discardedTranscript = true;
  listener(new Error('late failure'), retry, async () => { discarded = true; });
  assert.ok(discarded);
  assert.equal(a.transcriptSaveNotice, null);
});
