import { ChevronLeft, ChevronRight } from 'lucide-react';
import * as React from 'react';
import { acquireNativeOverlayVisibility } from '@/lib/native-overlay-visibility';

export function PanelResizeHandle({ onBeginResize, onToggle, onRestoreSplit, width, label = '调整会话与内容宽度', edge = 'left', alwaysShowToggle = false, toggleLabel, toggleDirection }: {
  onToggle?: () => void;
  onBeginResize: () => (delta: number) => void;
  onRestoreSplit: () => void;
  width: number;
  label?: string;
  edge?: 'left' | 'right';
  alwaysShowToggle?: boolean;
  toggleLabel?: string;
  toggleDirection?: 'left' | 'right';
}) {
  const drag = React.useRef<{ x: number; move: (delta: number) => void; release: () => void } | null>(null);
  const stop = () => {
    drag.current?.release();
    drag.current = null;
    document.body.classList.remove('layout-resizing');
  };
  React.useEffect(() => {
    window.addEventListener('blur', stop);
    return () => { window.removeEventListener('blur', stop); stop(); };
  }, []);

  const Toggle = toggleDirection === 'right' || (!toggleDirection && (edge === 'right' || !width)) ? ChevronRight : ChevronLeft;
  const title = toggleLabel || (width ? '收起内容区' : '恢复内容区');
  return <div role="separator" aria-label={label} aria-orientation="vertical"
    aria-valuenow={Math.round(width)} tabIndex={0} title="拖动调整宽度，双击恢复分栏"
    className={`group session-panel-resize-handle absolute inset-y-0 z-30 w-3 touch-none cursor-col-resize focus-visible:outline-none ${edge === 'right' ? 'right-0' : '-left-1.5'}`}
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { x: event.clientX, move: onBeginResize(), release: acquireNativeOverlayVisibility() };
      document.body.classList.add('layout-resizing');
    }}
    onPointerMove={event => drag.current?.move(event.clientX - drag.current.x)}
    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onDoubleClick={onRestoreSplit}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        onBeginResize()(event.key === 'ArrowLeft' ? -32 : 32);
      } else if (event.key === 'Enter') { event.preventDefault(); (onToggle || onRestoreSplit)(); }
    }}>
    {onToggle && <button aria-label={title} type="button" title={title} onPointerDown={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()} onClick={onToggle}
      className={`absolute -right-5 top-1/2 z-10 flex h-9 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border bg-background shadow-sm ${alwaysShowToggle ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'}`}>
      <Toggle size={14}/>
    </button>}
  </div>;
}
