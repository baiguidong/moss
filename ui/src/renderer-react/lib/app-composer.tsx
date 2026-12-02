import * as React from 'react';
import type { StoredApp } from '../types';
import type { VisualizationAnnotation } from '../../shared/visualization-annotation.mjs';

export type AppComposerResource = {
  providerId: string;
  appId: string;
  title: string;
  description?: string;
  ref?: Record<string, unknown>;
  intent?: 'create' | 'edit' | 'use';
  route?: string;
  scope?: string;
  workspace?: string;
};
export const InstalledAppsContext = React.createContext<StoredApp[]>([]);

export const AppComposerContext = React.createContext<{
  selection: AppComposerResource | null;
  select: (resource: AppComposerResource | null) => void;
  submitVisualizationAnnotation?: (sessionId: string, annotation: VisualizationAnnotation) => Promise<void>;
}>({ selection: null, select: () => {} });
export const resourceContext = (resource: AppComposerResource) => ({ providerId: resource.providerId, intent: resource.intent || 'use', ref: resource.ref });
export const resourceKey = (resource?: AppComposerResource | null) => resource ? `${resource.providerId}:${JSON.stringify(resource.ref)}:${resource.intent || 'use'}` : '';

export function useAppComposerResources(sessionId: string | undefined, workspace: string | undefined, query: string | null) {
  const [items, setItems] = React.useState<AppComposerResource[]>([]);
  const [offset, setOffset] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const open = query !== null;

  React.useEffect(() => {
    if (!open) return;
    const offApps = window.agentDesktop.onAppsChanged(event => {
      if (event?.action !== 'runtime') setRevision(value => value + 1);
    });
    const offEvents = window.agentDesktop.onEvent(({ payload }) => {
      if (payload.subtype === 'app_view') setRevision(value => value + 1);
    });
    return () => { offApps(); offEvents(); };
  }, [open]);

  React.useEffect(() => {
    setItems([]);
    setOffset(0);
    setHasMore(false);
  }, [sessionId, workspace, query, revision]);

  React.useEffect(() => {
    if (query === null) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await window.agentDesktop.listAppResources({ sessionId, workspace, query, offset });
        if (!active) return;
        setHasMore(result.items.length >= 20);
        setItems(previous => offset ? [...new Map([...previous, ...result.items].map(item => [resourceKey(item), item])).values()] : result.items);
      } catch {
        if (active) { setItems([]); setHasMore(false); }
      }
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [sessionId, workspace, query, offset, revision]);
  return { items, hasMore, more: () => setOffset(value => value + 20) };
}
