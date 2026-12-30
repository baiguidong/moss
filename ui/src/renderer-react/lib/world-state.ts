import type { SessionSummary } from '../types';
import type { AppNotification } from './app-notifications';
import { inboxCounts, pendingWorkNeedsAttention, type PendingWorkItem } from './pending-work-items';

export interface WorldSource {
  sessions: SessionSummary[];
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

export function worldState(source: WorldSource, now: number) {
  const { start, end } = localDay(now);
  const today = (item: { createdAt: number }) => item.createdAt >= start && item.createdAt < end;
  const sessions = source.sessions.filter(item => !item.archivedAt && !item.isSubAgent)
    .sort((a, b) => b.updatedAt - a.updatedAt);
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
    sessions, active, pending, counts, activity, today, daily,
    newSessions: sessions.filter(today),
  };
}
