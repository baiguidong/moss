import * as React from 'react';

export function useDialogDrag(panel: React.RefObject<HTMLElement | null>, draggable = true) {
  const [position, setPosition] = React.useState<{ x: number; y: number } | null>(null);
  const drag = React.useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const startDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!draggable || !panel.current || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return;
    const bounds = panel.current.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  const moveDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    setPosition({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y });
  };
  const style: React.CSSProperties | undefined = position ? {
    position: 'fixed', inset: '0 auto auto 0', margin: 0,
    transform: `translate(clamp(0px, ${position.x}px, 100dvw - 100%), clamp(0px, ${position.y}px, 100dvh - 100%))`,
  } : undefined;
  return {
    style,
    handleProps: {
      onPointerDown: startDrag,
      onPointerMove: moveDrag,
      onLostPointerCapture: () => { drag.current = null; },
    },
  };
}
