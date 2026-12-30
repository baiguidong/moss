import { describe, expect, test } from 'bun:test';
import { localDay, worldState, type WorldSource } from '../src/renderer-react/lib/world-state';

const now = new Date(2026, 11, 29, 12).getTime();
const { start, end } = localDay(now);
const source = {
  sessions: [
    { id: 'old', createdAt: start - 1, updatedAt: now, busy: true, projectId: 'q' },
    { id: 'new', createdAt: start, updatedAt: start, projectId: 'p' },
    { id: 'child', createdAt: start, isSubAgent: true, busy: true },
    { id: 'archived', createdAt: start, archivedAt: now },
  ],
  notifications: [{ id: 'a', read: false }, { id: 'b', read: false }, { id: 'c', read: true }],
  pending: [],
} as unknown as WorldSource;

describe('Moss World', () => {
  test('creation day ignores replies, children and archives and rolls at midnight', () => {
    const state = worldState(source, now);
    expect(state.newSessions.map(s => s.id)).toEqual(['new']);
    expect(state.sessions.map(s => s.id)).toEqual(['old', 'new']);
    expect(state.activity).toBe('working');
    expect(worldState(source, end).newSessions).toHaveLength(0);
  });

  test('account-wide decisions take priority over busy sessions', () => {
    const state = worldState({ ...source, pending: [{
      id: 'decision', state: 'attention', source: 'question', title: '', summary: '', createdAt: now, notificationId: 'a',
    }] }, now);
    expect(state.activity).toBe('waiting');
    expect(state.counts).toEqual({ total: 2, unread: 2 });
    expect(state.sessions).toHaveLength(2);
  });
});
