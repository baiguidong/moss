import * as React from 'react';
import type { PresentationSnapshot } from '@/types';

export function usePresentation(sessionId: string | null, workspace: string | undefined, enabled: boolean, onReveal: (origin: string) => void) {
  const [snapshot, setSnapshot] = React.useState<PresentationSnapshot | null>(null);
  const [error, setError] = React.useState('');
  const [openSignal, setOpenSignal] = React.useState(0);
  const reveal = React.useRef(onReveal); reveal.current = onReveal;
  const current = React.useRef<PresentationSnapshot | null>(null);
  React.useEffect(() => {
    let active = true;
    current.current = null; setSnapshot(null); setError('');
    const accept = (value: PresentationSnapshot | null, live = false) => {
      if (!active || !value || value.sessionId !== sessionId) return;
      if (current.current?.epoch === value.epoch && current.current.version > value.version) return;
      const previous = current.current;
      const next = value;
      current.current = next; setSnapshot(next);
      // A fresh request also covers reopening the same file while viewing tasks.
      // Ordinary refreshes and draft updates must preserve the selected task view.
      const newRequest = value.request && value.request.requestId !== previous?.request?.requestId;
      const selectionChanged = previous && value.state.activeOrigin !== 'restore'
        && (value.state.activeId !== previous.state.activeId || !previous.state.visible);
      if (live && enabled && value.state.visible && (newRequest || selectionChanged)) {
        setOpenSignal(signal => signal + 1);
      }
      if (live && enabled && value.state.visible && (newRequest || selectionChanged)) reveal.current(value.state.activeOrigin);
    };
    const off = window.agentDesktop.presentation.onChanged(value => accept(value, true));
    void window.agentDesktop.presentation.snapshot({ sessionId: enabled ? sessionId : null, activate: true })
      .then(value => accept(value)).catch(reason => { if (active) setError(String(reason)); });
    const reconnect = () => { void window.agentDesktop.presentation.snapshot({ sessionId: enabled ? sessionId : null, activate: true }).then(value => accept(value)).catch(reason => { if (active) setError(String(reason)); }); };
    window.addEventListener('moss:reconnected', reconnect);
    let refreshTimer: ReturnType<typeof setTimeout>;
    const offFiles = window.agentDesktop.onWorkspaceChanged(event => {
      if (event.sessionId !== sessionId) return;
      clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { void window.agentDesktop.presentation.refresh({ sessionId }).catch(() => {}); }, 350);
    });
    // Providers keep verification state outside the original file. Poll only the
    // visible resource, with no overlapping requests and no work in hidden tabs.
    let statusTimer: ReturnType<typeof setTimeout>;
    const refreshStatus = async () => {
      if (!active) return;
      const value = current.current;
      if (enabled && sessionId && document.visibilityState !== 'hidden' && value?.state.visible
        && value.resources.some(item => item.id === value.state.activeId && item.source.type === 'provider')) {
        await window.agentDesktop.presentation.refresh({ sessionId, activeOnly: true }).catch(() => {});
      }
      if (active) statusTimer = setTimeout(refreshStatus, 2000);
    };
    statusTimer = setTimeout(refreshStatus, 2000);
    return () => { active = false; off(); offFiles(); clearTimeout(refreshTimer); clearTimeout(statusTimer); window.removeEventListener('moss:reconnected', reconnect); };
  }, [sessionId, workspace, enabled]);
  const action = React.useCallback((action: { type: string; id?: string; value?: boolean }) => {
    if (!sessionId) return;
    void window.agentDesktop.presentation.action({ sessionId, action }).catch(reason => setError(String(reason)));
  }, [sessionId]);
  return { snapshot: snapshot?.sessionId === sessionId ? snapshot : null, action, error, openSignal };
}
