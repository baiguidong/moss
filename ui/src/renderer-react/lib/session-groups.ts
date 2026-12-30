export type SessionGroupId = 'apps' | 'chat' | 'cron' | 'project' | 'world';

export type GroupableSession = {
  id: string;
  updatedAt?: number;
  isPinned?: boolean;
  projectId?: string | null;
  projectName?: string | null;
  worldRoomId?: string;
  parentSessionId?: string | null;
  isSubAgent?: boolean;
  sessionKind?: 'chat' | 'cron' | 'agent-mail';
  originChannel?: string;
};

export type SessionNode<T> = {
  session: T;
  children: T[];
};

export type ProjectSessionNode<T> = SessionNode<T>;

export type ProjectSessionTree<T> = {
  id: string;
  label: string;
  sessions: ProjectSessionNode<T>[];
};

export type SessionGroup<T> = {
  id: SessionGroupId;
  label: string;
  sessions: T[];
};

export const SIDEBAR_SESSION_GROUP_PREVIEW_LIMIT = 4;

function isAppSession(session: GroupableSession) {
  const origin = String(session.originChannel || '');
  return origin.startsWith('app:')
    || Boolean(origin && !['desktop', 'cron', 'agent-mail'].includes(origin));
}

function prioritizePinned<T extends GroupableSession>(sessions: T[]) {
  const ordered = sessions
    .map((session, index) => ({ session, index }))
    .sort((left, right) => (right.session.updatedAt ?? 0) - (left.session.updatedAt ?? 0) || left.index - right.index)
    .map(({ session }) => session);
  return [
    ...ordered.filter((session) => session.isPinned),
    ...ordered.filter((session) => !session.isPinned),
  ];
}

function getGroupingSession<T extends GroupableSession>(
  session: T,
  sessionsById: Map<string, T>,
) {
  let current = session;
  const visited = new Set([session.id]);
  while (current.isSubAgent && current.parentSessionId) {
    const parent = sessionsById.get(current.parentSessionId);
    if (!parent || visited.has(parent.id)) break;
    visited.add(parent.id);
    current = parent;
  }
  return current;
}

export function getSidebarActiveSessionId<T extends GroupableSession>(sessions: T[], activeSessionId?: string | null) {
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const active = activeSessionId ? sessionsById.get(activeSessionId) : null;
  return active ? getGroupingSession(active, sessionsById).id : activeSessionId;
}

export function groupSessionNodes<T extends GroupableSession>(sessions: T[]): SessionNode<T>[] {
  const entryIds = new Set(sessions.map((entry) => entry.id));
  const roots = prioritizePinned(sessions.filter(
    (entry) => !entry.parentSessionId || !entryIds.has(entry.parentSessionId),
  ));
  return roots.map((session) => ({
    session,
    children: sessions.filter((entry) => entry.parentSessionId === session.id),
  }));
}

function getSessionGroupId(session: GroupableSession): SessionGroupId {
  if (session.sessionKind === 'cron') return 'cron';
  if (session.sessionKind === 'agent-mail' || isAppSession(session)) return 'apps';
  if (session.worldRoomId) return 'world';
  return session.projectId ? 'project' : 'chat';
}

export function groupSidebarSessions<T extends GroupableSession>(sessions: T[]) {
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const ordered = prioritizePinned(sessions);
  const recent: T[] = [];
  const groups: Record<SessionGroupId, SessionGroup<T>> = {
    chat: { id: 'chat', label: '普通会话', sessions: [] },
    project: { id: 'project', label: '项目会话', sessions: [] },
    apps: { id: 'apps', label: '功能会话', sessions: [] },
    world: { id: 'world', label: 'Moss 世界', sessions: [] },
    cron: { id: 'cron', label: '定时任务', sessions: [] },
  };
  for (const session of ordered) {
    const id = getSessionGroupId(getGroupingSession(session, sessionsById));
    groups[id].sessions.push(session);
    if (session.isPinned || id === 'chat' || id === 'project') recent.push(session);
  }
  return { ordered, recent, groups: Object.values(groups).filter((group) => group.sessions.length > 0) };
}

export function groupProjectSessionTrees<T extends GroupableSession>(sessions: T[]): ProjectSessionTree<T>[] {
  const grouped = new Map<string, T[]>();
  for (const session of sessions) {
    if (!session.projectId || getSessionGroupId(session) !== 'project') continue;
    grouped.set(session.projectId, [...(grouped.get(session.projectId) || []), session]);
  }
  return Array.from(grouped.entries()).map(([projectId, entries]) => {
    return {
      id: projectId,
      label: entries.find((entry) => entry.projectName)?.projectName || projectId,
      sessions: groupSessionNodes(entries),
    };
  });
}

export function filterSidebarSessionsByQuery<T extends GroupableSession & { title: string }>(
  sessions: T[],
  query: string,
): T[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return sessions;
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const included = new Set(
    sessions
      .filter((session) => session.title.toLocaleLowerCase().includes(normalizedQuery))
      .map((session) => session.id),
  );
  for (const sessionId of Array.from(included)) {
    let current = sessionsById.get(sessionId);
    const visited = new Set<string>();
    while (current?.parentSessionId && !visited.has(current.parentSessionId)) {
      visited.add(current.parentSessionId);
      included.add(current.parentSessionId);
      current = sessionsById.get(current.parentSessionId);
    }
  }
  return sessions.filter((session) => included.has(session.id));
}

export function getSessionNodePreview<T extends GroupableSession>(
  nodes: SessionNode<T>[],
  activeSessionId?: string | null,
  limit = SIDEBAR_SESSION_GROUP_PREVIEW_LIMIT,
): SessionNode<T>[] {
  if (limit <= 0 || nodes.length === 0) return [];
  if (nodes.length <= limit) return nodes;
  const activeNode = activeSessionId
    ? nodes.find((node) => (
        node.session.id === activeSessionId ||
        node.children.some((child) => child.id === activeSessionId)
      ))
    : null;
  const preview = nodes.slice(0, limit);
  if (!activeNode || preview.includes(activeNode)) return preview;
  return [...preview.slice(0, Math.max(0, limit - 1)), activeNode];
}
