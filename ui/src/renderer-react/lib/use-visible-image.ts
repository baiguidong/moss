import * as React from 'react';

// Wait through fast scrolling and the initial jump to the latest message.
export function useVisibleImage<T extends HTMLElement>(enabled: boolean) {
  const ref = React.useRef<T>(null);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    if (!enabled || visible || !ref.current) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (entry.isIntersecting && entry.intersectionRatio > 0) {
        timer = window.setTimeout(() => setVisible(true), 80);
      }
    });
    observer.observe(ref.current);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [enabled, visible]);
  return { ref, visible };
}
