import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { compareTaskIds, normalizeSessionTask, snapshotRemoteSessionTasks } from './session-tasks.mjs';

function recoveredShellLabel(task) {
  const label = task.monitor ? '监控任务'
    : task.description === 'Electron installation' ? 'Electron 安装'
    : task.description === 'Dependency installation' ? '依赖安装'
    : '后台命令';
  return label + ' · ' + task.id;
}

function shellStatusError(task, unavailable) {
  if (task.orphaned) return '原托管服务已退出，无法核验此任务。未向旧进程号发送停止信号。';
  if (unavailable) return '暂时无法连接进程托管服务';
  if (task.status === 'unknown') return '暂时无法核验受管进程是否已退出';
  if (task.error === 'OS denied process termination') return '系统拒绝停止任务，请检查进程权限';
  if (task.error === 'Timed out waiting for managed processes') return '等待进程退出超时，请重试';
  return task.error;
}

export function createSessionTaskService({
  MOSS_HOME,
  db,
  getAppTasks = () => [],
  getAppTaskHistory = getAppTasks,
  cancelAppTask = () => false,
  onTaskStopped = (_record, _id) => {},
  shellTransport,
  emitToRenderer,
  getSessionRecord,
  scheduleSubAgentSessionSync,
  sessions,
  subAgentSessions,
}) {
  const BACKGROUND_TASK_EMIT_DELAY_MS = 500;
  const SESSION_TASK_EMIT_DELAY_MS = 150;

  db?.exec(`CREATE TABLE IF NOT EXISTS session_shell_stops (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY (session_id, task_id)
  )`);
  const saveStop = db?.prepare('INSERT OR REPLACE INTO session_shell_stops VALUES (?, ?, ?)');
  const readStops = db?.prepare('SELECT snapshot FROM session_shell_stops WHERE session_id = ?');
  const pendingStops = new WeakMap();
  const ipcStops = new WeakMap();
  const hostViews = new WeakMap();

  async function refreshShells(record) {
    if (!shellTransport || record.agentMode === 'remote-direct' || record.isSubAgent) return;
    const old = hostViews.get(record);
    const token = {};
    hostViews.set(record, { ...old, token });
    try {
      const view = await shellTransport(record.id, 'list', { history: true });
      if (hostViews.get(record)?.token !== token) return;
      if (!view && !old?.tasks) return;
      if (!view) throw new Error('hostd 无法核验任务状态');
      if (old?.instanceId === view.instanceId && old.version > view.version) return;
      hostViews.set(record, { ...view, token });
    } catch {
      if (hostViews.get(record)?.token !== token) return;
      hostViews.set(record, { ...old, token, unavailable: true });
    }
  }

  async function stopHosted(record, task) {
    if (task.confirmed) return;
    const row = await shellTransport(record.id, 'stop', {
      id: task.id, agentId: task.agentId, instanceId: task.instanceId,
    });
    if (!row?.confirmed || row.id !== task.id || row.instanceId !== task.instanceId ||
        row.agentId !== task.agentId || row.sessionId !== record.id) {
      throw new Error(row?.error || '未能确认受管进程已退出');
    }
    await refreshShells(record);
    if (row.status === 'stopped') onTaskStopped(record, task.id);
  }

  async function stopShellsForShutdown(record, { remember = true } = {}) {
    if (record.agentMode === 'remote-direct') return;
    await record.runtime?.prepareForShutdown?.();
    if (!remember && shellTransport) {
      await refreshShells(record);
      const view = hostViews.get(record);
      if (view?.unavailable) throw new Error('无法确认后台任务状态，请重试');
      for (const row of view?.tasks || []) {
        if (!row.confirmed && !record.runtime?.getAppState?.()?.tasks?.[row.id]) await stopHosted(record, row);
      }
    }
    if (!record.runtime) return;
    const pending = pendingStops.get(record) || new Map();
    pendingStops.set(record, pending);
    for (const task of Object.values(record.runtime.getAppState?.()?.tasks || {})) {
      if (task.type !== 'local_bash' || task.status !== 'running' || pending.has(task.id)) continue;
      const command = task.shellCommand;
      if (remember && command?.managed && task.isBackgrounded && !task.agentId) continue;
      if (!command?.stopForShutdown) throw new Error(`无法确认后台任务 ${task.id} 已结束`);
      pending.set(task.id, { task, command });
    }
    for (const [id, entry] of pending) {
      const { task, command } = entry;
      if (!entry.stopped) entry.stopped = await command.stopForShutdown();
      if (!entry.stopped) throw new Error(`未能确认后台任务 ${id} 已结束`);
      if (!command.managed || command.managed.row.status === 'stopped') {
        onTaskStopped(record, id);
        if (remember && !command.managed) saveStop?.run(record.id, id, JSON.stringify({
          id, toolUseId: task.toolUseId, description: task.description, command: task.command,
          kind: task.kind === 'monitor' ? 'monitor' : 'shell', status: 'killed', stopReason: 'client-quit',
          isBackgrounded: true, startTime: task.startTime, endTime: Date.now(), exitCode: null,
        }));
      }
      pending.delete(id);
    }
  }

  function snapshotBackgroundTasks(sessionRecord, appTasks = getAppTasks(sessionRecord.id)) {
    try {
      const state = sessionRecord.runtime?.getAppState?.();
      const liveTasks = state?.tasks ? Object.values(state.tasks)
        .filter((t) => t && t.type === 'local_bash')
        .map((t) => {
          const managed = t.shellCommand?.managed?.row;
          return {
            id: t.id,
            description: t.description || '',
            command: typeof t.command === 'string' ? t.command : '',
            kind: t.kind === 'monitor' ? 'monitor' : 'shell',
            agentId: t.agentId || 'root',
            status: t.stopRequested ? 'stopping' : t.stopStatus || managed?.status || t.status,
            error: t.stopError || managed?.error,
            ...(managed && { managed: true, version: managed.version, instanceId: managed.instanceId }),
            isBackgrounded: t.isBackgrounded !== false,
            startTime: t.startTime ?? null,
            endTime: t.endTime ?? null,
            exitCode: t.result?.code ?? null,
          };
        }) : [];
      const merged = new Map(liveTasks.map(task => [task.id, task]));
      const view = hostViews.get(sessionRecord);
      for (const task of view?.tasks || []) {
        if (!task.isBackgrounded || task.sessionId !== sessionRecord.id) continue;
        const local = merged.get(task.id);
        if (local && !task.confirmed && (!['starting', 'running', 'stopping', 'unknown', 'stop_failed'].includes(local.status) ||
            local.instanceId === task.instanceId && local.version > task.version)) continue;
        const unknown = view.unavailable && !task.confirmed;
        merged.set(task.id, {
          ...local, id: task.id, agentId: task.agentId, kind: task.monitor ? 'monitor' : 'shell',
          description: local?.description || recoveredShellLabel(task), command: local?.command || '',
          isBackgrounded: true, managed: true, orphaned: task.orphaned, version: task.version, instanceId: task.instanceId,
          status: unknown ? 'unknown' : task.status === 'stopped' ? 'killed' : task.status,
          startTime: task.startTime, endTime: task.endTime ?? null, exitCode: task.exitCode ?? null,
          error: shellStatusError(task, unknown),
        });
      }
      for (const row of readStops?.all(sessionRecord.id) || []) {
        const stopped = JSON.parse(row.snapshot);
        if (!merged.has(stopped.id)) merged.set(stopped.id, stopped);
      }
      for (const task of appTasks) merged.set(task.id, {
        id: task.id, kind: 'app', appId: task.appId, route: task.route,
        description: task.title, command: task.summary || '', status: task.status,
        isBackgrounded: true, startTime: task.createdAt, endTime: task.status === 'running' ? null : task.updatedAt,
        exitCode: null, totalTokens: task.tokens, error: task.error, result: task.result,
      });
      const snapshot = [...merged.values()].sort(
        (left, right) => (left.startTime ?? 0) - (right.startTime ?? 0),
      );
      return snapshot;
    } catch (error) {
      throw new Error('无法读取后台任务状态', { cause: error });
    }
  }

  function attachBackgroundTaskWatcher(sessionRecord) {
    const runtime = sessionRecord?.runtime;
    if (!runtime || typeof runtime.subscribe !== 'function') return;
    if (sessionRecord.backgroundTaskWatcherRuntime === runtime) return;
    sessionRecord.backgroundTaskUnsubscribe?.();

    let lastJson = '';
    let timer = null;
    let revision = 0;
    const emitSnapshot = async () => {
      timer = null;
      const current = ++revision;
      if (sessionRecord.runtime !== runtime) return;
      let appTasks;
      try {
        appTasks = await getAppTaskHistory(sessionRecord.id);
        await refreshShells(sessionRecord);
      } catch { return; }
      if (current !== revision || sessionRecord.runtime !== runtime || sessionRecord.backgroundTaskWatcherRuntime !== runtime) return;
      let tasks;
      try { tasks = snapshotBackgroundTasks(sessionRecord, appTasks); } catch { return; }
      const unavailable = hostViews.get(sessionRecord)?.unavailable;
      const json = JSON.stringify({ tasks, unavailable });
      if (json === lastJson) return;
      lastJson = json;
      emitToRenderer('agent:background-tasks', { sessionId: sessionRecord.id, tasks, unavailable });
    };
    const unsubscribe = runtime.subscribe(() => {
      scheduleSubAgentSessionSync(sessionRecord);
      if (!timer) timer = setTimeout(emitSnapshot, BACKGROUND_TASK_EMIT_DELAY_MS);
    });
    sessionRecord.backgroundTaskWatcherRuntime = runtime;
    sessionRecord.backgroundTaskUnsubscribe = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      try {
        unsubscribe?.();
      } catch {}
      sessionRecord.backgroundTaskWatcherRuntime = null;
      sessionRecord.backgroundTaskUnsubscribe = null;
    };
  }

  function sanitizeTaskPathComponent(input) {
    return String(input || '').replace(/[^a-zA-Z0-9_-]/g, '-');
  }

  function resolveTaskScopeOwnerSession(sessionRecord) {
    // Sub-agents inherit their root session's taskScope, so task files live under
    // the owning root session id. Walk up parentSessionId to that root.
    let current = sessionRecord;
    const seen = new Set();
    while (current?.parentSessionId && !seen.has(current.id)) {
      seen.add(current.id);
      const parent =
        sessions.get(current.parentSessionId) ||
        subAgentSessions.get(current.parentSessionId);
      if (!parent) break;
      current = parent;
    }
    return current;
  }

  function getSessionTaskListId(sessionRecord) {
    try {
      const runtimeTaskListId = sessionRecord.runtime?.getTaskListId?.();
      if (typeof runtimeTaskListId === 'string' && runtimeTaskListId.trim()) {
        return runtimeTaskListId.trim();
      }
    } catch {}
    // Tasks are keyed by taskScope (buildClaudeSessionConfig), derived from the
    // moss session id / project id — never underlyingSessionId. Project sessions
    // are session-scoped (`project-<projectId>__session-<rootSessionId>`) so
    // sibling sessions don't share one checklist. Mirror the engine's
    // getTaskListIdForScope so reads without a live runtime hit the same directory
    // the writes used.
    const owner = resolveTaskScopeOwnerSession(sessionRecord);
    if (owner.projectId) {
      return `project-${owner.projectId}__session-${owner.id}`;
    }
    return owner.id;
  }

  function getSessionTasksDir(sessionRecord) {
    return path.join(
      MOSS_HOME,
      'tasks',
      sanitizeTaskPathComponent(getSessionTaskListId(sessionRecord)),
    );
  }

  function snapshotSessionTasks(sessionRecord) {
    if (sessionRecord.agentMode === 'remote-direct') {
      return snapshotRemoteSessionTasks(sessionRecord);
    }
    const dir = getSessionTasksDir(sessionRecord);
    let files = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      return [];
    }

    const tasks = [];
    for (const file of files) {
      if (!file.endsWith('.json') || file.startsWith('.')) continue;
      const filePath = path.join(dir, file);
      try {
        const rawTask = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (rawTask?.metadata?._internal) continue;
        const task = normalizeSessionTask(rawTask);
        if (task) tasks.push(task);
      } catch {}
    }
    return tasks.sort(compareTaskIds);
  }

  function attachSessionTaskWatcher(sessionRecord) {
    if (sessionRecord?.agentMode === 'remote-direct') return;
    const runtime = sessionRecord?.runtime;
    if (!runtime || typeof runtime.subscribe !== 'function') return;
    if (sessionRecord.sessionTaskWatcherRuntime === runtime) return;
    sessionRecord.sessionTaskUnsubscribe?.();

    let lastJson = JSON.stringify(snapshotSessionTasks(sessionRecord));
    let watchedDir = null;
    let fsWatcher = null;
    let timer = null;

    const scheduleSnapshot = () => {
      if (!timer) {
        timer = setTimeout(emitSnapshot, SESSION_TASK_EMIT_DELAY_MS);
      }
    };

    const syncFileWatcher = () => {
      const nextDir = getSessionTasksDir(sessionRecord);
      if (nextDir === watchedDir && fsWatcher) return;
      try {
        fsWatcher?.close();
      } catch {}
      fsWatcher = null;
      watchedDir = nextDir;
      if (!fs.existsSync(nextDir)) return;
      try {
        fsWatcher = fs.watch(nextDir, scheduleSnapshot);
        fsWatcher.unref?.();
      } catch {
        fsWatcher = null;
      }
    };

    function emitSnapshot() {
      timer = null;
      if (sessionRecord.runtime !== runtime) return;
      syncFileWatcher();
      const tasks = snapshotSessionTasks(sessionRecord);
      const json = JSON.stringify(tasks);
      if (json === lastJson) return;
      lastJson = json;
      emitToRenderer('agent:state', { sessionId: sessionRecord.id, tasks });
    }

    const unsubscribe = runtime.subscribe(scheduleSnapshot);
    syncFileWatcher();
    sessionRecord.sessionTaskWatcherRuntime = runtime;
    sessionRecord.sessionTaskUnsubscribe = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      try {
        fsWatcher?.close();
      } catch {}
      fsWatcher = null;
      watchedDir = null;
      try {
        unsubscribe?.();
      } catch {}
      sessionRecord.sessionTaskWatcherRuntime = null;
      sessionRecord.sessionTaskUnsubscribe = null;
    };
  }

  // Task output files live at <claudeTmp>/<sanitized-cwd>/<engineSessionId>/tasks/<taskId>.output.
  // The sanitized-cwd segment is version-dependent, so locate it by scanning the
  // project dirs for the known engine session id instead of reconstructing it.
  const taskOutputPathCache = new Map();

  function getClaudeTempDirForLookup() {
    if (process.platform === 'win32') {
      return path.join(process.env.CLAUDE_CODE_TMPDIR || os.tmpdir(), 'claude');
    }
    let base = process.env.CLAUDE_CODE_TMPDIR || '/tmp';
    try {
      base = fs.realpathSync(base);
    } catch {}
    return path.join(base, `claude-${process.getuid?.() ?? 0}`);
  }

  function findTaskOutputPath(sessionRecord, taskId) {
    if (!/^[\w.-]+$/.test(String(taskId))) return null;
    const cacheKey = sessionRecord.id + ':' + taskId;
    const hosted = hostViews.get(sessionRecord)?.tasks?.find(t => t.id === taskId && t.sessionId === sessionRecord.id);
    if (hosted && path.basename(hosted.outputPath) === taskId + '.output') return hosted.outputPath;
    const cached = taskOutputPathCache.get(cacheKey);
    if (cached && fs.existsSync(cached)) return cached;

    const engineSessionIds = [
      sessionRecord.runtime?.sessionId,
      sessionRecord.underlyingSessionId,
    ].filter(Boolean);
    const claudeTmp = getClaudeTempDirForLookup();
    let projectDirs = [];
    try {
      projectDirs = fs.readdirSync(claudeTmp);
    } catch {
      return null;
    }
    for (const dir of projectDirs) {
      for (const sid of engineSessionIds) {
        const candidate = path.join(claudeTmp, dir, sid, 'tasks', `${taskId}.output`);
        if (fs.existsSync(candidate)) {
          taskOutputPathCache.set(cacheKey, candidate);
          return candidate;
        }
      }
    }
    return null;
  }

  async function readTaskOutputTail(filePath, maxBytes = 16 * 1024) {
    const handle = await fsp.open(filePath, 'r');
    try {
      const { size } = await handle.stat();
      const start = Math.max(0, size - maxBytes);
      const length = size - start;
      if (length === 0) return { content: '', truncated: false, size };
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, start);
      return { content: buffer.toString('utf8'), truncated: start > 0, size };
    } finally {
      await handle.close();
    }
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('agent:list-background-tasks', async (_event, { sessionId }) => {
      const sessionRecord = getSessionRecord(sessionId);
      await refreshShells(sessionRecord);
      return { tasks: snapshotBackgroundTasks(sessionRecord, await getAppTaskHistory(sessionRecord.id)),
        unavailable: hostViews.get(sessionRecord)?.unavailable };
    });

    ipcMain.handle('agent:task-output', async (_event, { sessionId, taskId, maxBytes }) => {
      const sessionRecord = getSessionRecord(sessionId);
      const filePath = findTaskOutputPath(sessionRecord, taskId);
      if (!filePath) return { content: '', truncated: false };
      try {
        return await readTaskOutputTail(filePath, Number(maxBytes) > 0 ? Number(maxBytes) : undefined);
      } catch {
        return { content: '', truncated: false };
      }
    });

    ipcMain.handle('agent:kill-task', async (_event, { sessionId, taskId }) => {
      if (cancelAppTask(sessionId, taskId)) return { ok: true };
      const sessionRecord = getSessionRecord(sessionId);
      const pending = ipcStops.get(sessionRecord) || new Map();
      ipcStops.set(sessionRecord, pending);
      if (!pending.has(taskId)) {
        const result = stopSessionTask(sessionRecord, taskId).finally(() => pending.delete(taskId));
        pending.set(taskId, result);
      }
      return pending.get(taskId);
    });

    async function stopSessionTask(sessionRecord, taskId) {
      const state = sessionRecord.runtime?.getAppState?.();
      const task = state?.tasks?.[taskId];
      if (!task && shellTransport && sessionRecord.agentMode !== 'remote-direct') {
        try {
          await refreshShells(sessionRecord);
          const hosted = hostViews.get(sessionRecord)?.tasks?.find(t =>
            t.id === taskId && t.sessionId === sessionRecord.id && t.isBackgrounded);
          if (hosted) {
            await stopHosted(sessionRecord, hosted);
            return { ok: true };
          }
        } catch (error) { return { ok: false, error: error.message }; }
      }
      if (task?.type === 'local_bash' && task.status === 'killed') return { ok: true };
      if (!task || task.status !== 'running') {
        return { ok: false, error: 'Task is not running.' };
      }
      try {
        if (typeof sessionRecord.runtime?.stopTask === 'function') {
          const result = await sessionRecord.runtime.stopTask(taskId);
          await refreshShells(sessionRecord);
          const status = result?.status || task.shellCommand?.managed?.row.status;
          if (result === false || (task.shellCommand?.managed && !task.shellCommand.managed.row.confirmed)) {
            return { ok: false, error: '未能确认受管进程已退出' };
          }
          if (status !== 'completed' && status !== 'failed') onTaskStopped(sessionRecord, taskId);
          return { ok: true };
        }
        if (task.type !== 'local_bash') {
          return { ok: false, error: 'Task cannot be stopped here.' };
        }
        if (typeof task.shellCommand?.stopForShutdown !== 'function') {
          return { ok: false, error: 'Unable to confirm that the task stopped.' };
        }
        const stopped = await task.shellCommand.stopForShutdown();
        if (!stopped) {
          return { ok: false, error: 'Unable to confirm that the task stopped.' };
        }
        task.shellCommand?.cleanup?.();
        onTaskStopped(sessionRecord, taskId);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    }
  }

  return {
    stopShellsForShutdown,
    attachBackgroundTaskWatcher,
    attachSessionTaskWatcher,
    getClaudeTempDirForLookup,
    snapshotBackgroundTasks,
    snapshotSessionTasks,
    registerIpc,
  };
}
