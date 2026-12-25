import * as React from 'react';

const awayDelay = 30 * 60_000;

// Store only the departure time. On the first visit to an existing conversation
// its last update is the best available indication of how long it was idle.
export function useRecapOnReturn(sessionId: string | undefined, updatedAt: number | undefined, onReturn: () => void) {
  const latest = React.useRef({ updatedAt, onReturn });
  latest.current = { updatedAt, onReturn };
  const ready = Boolean(updatedAt);
  React.useEffect(() => {
    if (!sessionId || !ready) return;
    const key = 'moss.recap.leftAt.' + sessionId;
    let leftAt = 0;
    try { leftAt = Number(localStorage.getItem(key)) || 0; } catch { /* Storage can be disabled. */ }
    let present = false;
    let timer: number | undefined;
    const leave = () => {
      window.clearTimeout(timer);
      if (!present) return;
      present = false;
      leftAt = Date.now();
      try { localStorage.setItem(key, String(leftAt)); } catch { /* Keep the in-memory timestamp. */ }
    };
    const enter = () => {
      if (present || document.hidden || !document.hasFocus()) return;
      window.clearTimeout(timer);
      // Avoid starting a request for a transient selection or a Strict Mode remount.
      timer = window.setTimeout(() => {
        present = true;
        const { updatedAt, onReturn } = latest.current;
        if (updatedAt && Date.now() - Math.max(leftAt, updatedAt) >= awayDelay) onReturn();
      }, 150);
    };
    const visibility = () => document.hidden ? leave() : enter();
    window.addEventListener('focus', enter);
    window.addEventListener('blur', leave);
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);
    enter();
    return () => {
      leave();
      window.removeEventListener('focus', enter);
      window.removeEventListener('blur', leave);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [sessionId, ready]);
}
