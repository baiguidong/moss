import * as React from 'react';
import { useDialogDrag } from '../lib/use-dialog-drag';
import { createPortal } from 'react-dom';
import { Grip, X } from 'lucide-react';

export function SessionDialog({ title, children, onClose, wide, draggable = false, dismissOnOutside = true, closeDisabled = false, placement = 'center', closeLabel = '关闭', className = '' }: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
  draggable?: boolean;
  dismissOnOutside?: boolean;
  closeDisabled?: boolean;
  placement?: 'center' | 'right';
  closeLabel?: string;
  className?: string;
}) {
  const panel = React.useRef<HTMLDivElement>(null);
  const drag = useDialogDrag(panel, draggable);
  const titleId = React.useId();
  const dismiss = React.useRef(onClose);
  dismiss.current = onClose;
  const previous = React.useRef<HTMLElement | null>(null);
  const close = React.useCallback(() => {
    dismiss.current();
    const target = dismissOnOutside && document.querySelector<HTMLElement>('textarea[data-session-composer-input]:not(:disabled)');
    (target || previous.current)?.focus({ preventScroll: true });
  }, [dismissOnOutside]);

  React.useLayoutEffect(() => {
    previous.current = document.activeElement as HTMLElement;
    const field = panel.current?.querySelector<HTMLElement>('[data-initial-focus]:not(:disabled)');
    (field || panel.current)?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (!event.composedPath().includes(panel.current!)) dismiss.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (!dismissOnOutside && !event.composedPath().includes(panel.current!)) return;
      if (event.key === 'Escape' && !event.isComposing && !document.querySelector('dialog:modal')) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    if (dismissOnOutside) document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [close, dismissOnOutside]);

  return createPortal(
    <div className={`pointer-events-none fixed inset-0 ${dismissOnOutside ? 'z-[80]' : 'z-40'} flex items-center ${placement === 'right' ? 'justify-end pr-4' : 'justify-center'}`}>
      <div ref={panel} role="dialog" aria-labelledby={titleId} tabIndex={-1}
        style={drag.style}
        className={`pointer-events-auto flex ${draggable ? 'max-h-[74dvh]' : 'max-h-[calc(100dvh-2rem)]'} w-[calc(100dvw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl outline-none ${wide ? 'max-w-[680px]' : 'max-w-[440px]'}`}>
        <div className={`flex shrink-0 items-center gap-2 border-b border-border/60 px-4 py-2.5 ${draggable ? 'cursor-grab touch-none select-none active:cursor-grabbing' : ''}`}
          {...drag.handleProps}>
          <h2 id={titleId} className="flex-1 text-sm font-semibold">{title}</h2>
          {draggable && <Grip className="size-4 text-muted-foreground" aria-label="拖动移动窗口" />}
          <button type="button" aria-label={closeLabel} disabled={closeDisabled} onClick={close} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
        </div>
        <div className={`min-h-0 overflow-y-auto ${className}`}>{children}</div>
      </div>
    </div>, document.body);
}
