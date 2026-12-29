import { describe, expect, test } from 'bun:test';
import { loadWorldAssets, localDay, worldState, type WorldSource } from '../src/renderer-react/lib/world-state';
import type { Project, ProjectAsset } from '../src/renderer-react/types';

const now = new Date(2026, 11, 29, 12).getTime();
const { start, end } = localDay(now);
const source = {
  projects: [
    { id: 'p', createdAt: start, updatedAt: start, assetCount: 1 },
    { id: 'q', createdAt: start - 1, updatedAt: now },
    { id: 'r', createdAt: start, archivedAt: now },
  ],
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
    const state = worldState(source, null, now);
    expect(state.newSessions.map(s => s.id)).toEqual(['new']);
    expect(state.newProjects.map(p => p.id)).toEqual(['p']);
    expect(state.sessions.map(s => s.id)).toEqual(['old', 'new']);
    expect(state.activity).toBe('working');
    expect(worldState(source, null, end).newSessions).toHaveLength(0);
  });

  test('limits project scope without hiding global decisions', () => {
    expect(worldState(source, 'p', now).activity).toBe('resting');
    const state = worldState({ ...source, pending: [{
      id: 'decision', state: 'attention', source: 'question', title: '', summary: '', createdAt: now, notificationId: 'a',
    }] }, 'q', now);
    expect(state.activity).toBe('waiting');
    expect(state.counts).toEqual({ total: 2, unread: 2 });
    expect(worldState(source, 'deleted', now).project).toBeUndefined();
  });

  test('bounded reads preserve partial results and skip empty projects', async () => {
    let max = 0;
    let running = 0;
    const projects = Array.from({ length: 10 }, (_, i) => ({ id: String(i), assetCount: i })) as Project[];
    const result = await loadWorldAssets(projects, async id => {
      max = Math.max(max, ++running);
      await Promise.resolve();
      running--;
      if (id === '1') throw Error('Unavailable');
      return [{ id, createdAt: +id } as ProjectAsset];
    }, new AbortController().signal);
    expect(result.files).toHaveLength(8);
    expect(result.failures).toBe(1);
    expect(result.files[0].project.id).toBe('9');
    expect(max).toBe(3);
  });

  test('discards late assets on unmount or scope change', async () => {
    const controller = new AbortController();
    const result = await loadWorldAssets(source.projects, async () => {
      controller.abort();
      return [{ id: 'stale' } as ProjectAsset];
    }, controller.signal);
    expect(result.files).toEqual([]);
  });
});
