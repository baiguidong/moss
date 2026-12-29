import type { Project, ProjectAsset, SessionSummary } from '../types';
import type { AppNotification } from './app-notifications';
import { inboxCounts, pendingWorkNeedsAttention, type PendingWorkItem } from './pending-work-items';

export interface WorldSource {
  sessions: SessionSummary[];
  projects: Project[];
  notifications: AppNotification[];
  pending: PendingWorkItem[];
}

export function localDay(now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 1);
  return { start: +start, end: +end };
}

export function worldState(source: WorldSource, projectId: string | null, now: number) {
  const { start, end } = localDay(now);
  const today = (item: { createdAt: number }) => item.createdAt >= start && item.createdAt < end;
  const projects = source.projects.filter(item => !item.archivedAt)
    .sort((a, b) => Number(today(b)) - Number(today(a)) || b.updatedAt - a.updatedAt);
  const project = projects.find(item => item.id === projectId);
  const sessions = source.sessions.filter(item => !item.archivedAt && !item.isSubAgent &&
    (!project || item.projectId === project.id)).sort((a, b) => b.updatedAt - a.updatedAt);
  const active = sessions.filter(item => item.busy);
  const pending = source.pending.filter(pendingWorkNeedsAttention);
  const counts = inboxCounts(source.pending, source.notifications);
  const activity = pending.length ? 'waiting' : active.length ? 'working' : 'resting';
  const starts = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start);
    return date.setDate(date.getDate() - 6 + i);
  });
  const daily = Array<number>(7).fill(0);
  for (const { createdAt } of sessions) {
    if (createdAt < starts[0] || createdAt >= end) continue;
    const day = starts.findLastIndex(time => time <= createdAt);
    if (day >= 0) daily[day]++;
  }
  return {
    projects, project, sessions, active, pending, counts, activity, today, daily,
    newSessions: sessions.filter(today),
    newProjects: projects.filter(today),
  };
}

export type WorldAsset = { project: Project; asset: ProjectAsset };

export async function loadWorldAssets(
  projects: Project[],
  list: (projectId: string) => Promise<ProjectAsset[]>,
  signal: AbortSignal,
) {
  const files: WorldAsset[] = [];
  let failures = 0;
  let cursor = 0;
  async function worker() {
    while (!signal.aborted && cursor < projects.length) {
      const project = projects[cursor++];
      if (project.assetCount === 0) continue;
      try {
        const assets = await list(project.id);
        if (signal.aborted) return;
        for (const asset of assets) files.push({ project, asset });
      } catch {
        failures++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, projects.length) }, worker));
  files.sort((a, b) => b.asset.createdAt - a.asset.createdAt);
  return { files, failures };
}
