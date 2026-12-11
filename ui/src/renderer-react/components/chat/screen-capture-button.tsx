import * as React from 'react';
import { Scissors } from 'lucide-react';
import { ResourceTooltip } from '@/components/resource-tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { hiddenRegionShortcut } from '../../../shared/screen-capture-shortcuts.mjs';

export function ScreenCaptureButton({ busy, disabled, onCapture }: {
  busy: boolean;
  disabled: boolean;
  onCapture: (hideMoss: boolean, fullScreen?: boolean) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const firstAction = React.useRef<HTMLButtonElement>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelClose = () => clearTimeout(closeTimer.current);
  React.useEffect(() => cancelClose, []);

  const capture = (hideMoss: boolean, fullScreen = false) => {
    cancelClose();
    setOpen(false);
    onCapture(hideMoss, fullScreen);
  };
  const button = <button ref={trigger} type="button" aria-label="截图" disabled={disabled || busy}
    className="session-composer-icon screen-capture-icon"
    onClick={event => { event.preventDefault(); capture(event.shiftKey); }}
    onKeyDown={event => {
      if (window.mossWeb || event.key !== 'ArrowDown') return;
      event.preventDefault();
      cancelClose();
      setOpen(true);
      requestAnimationFrame(() => firstAction.current?.focus());
    }}>
    <Scissors className={cn('size-4', busy && 'animate-pulse')} />
  </button>;

  if (window.mossWeb) {
    return <ResourceTooltip title="截图" details={['由浏览器选择要截取的屏幕']}>{button}</ResourceTooltip>;
  }

  const shortcut = (/Mac/.test(navigator.platform) ? '⌘⌥' : 'Ctrl+Alt+') + hiddenRegionShortcut.key;
  const itemClass = 'flex w-full items-center justify-between gap-5 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent';
  return <span className="inline-flex shrink-0"
    onPointerEnter={event => {
      if (event.pointerType !== 'mouse' || disabled || busy) return;
      cancelClose();
      setOpen(true);
    }}
    onPointerLeave={event => {
      if (event.pointerType !== 'mouse') return;
      cancelClose();
      closeTimer.current = setTimeout(() => setOpen(false), 200);
    }}>
    <Popover open={open && !disabled && !busy} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent side="top" align="start" aria-label="隐藏 Moss 后截图" className="w-auto p-1"
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}
        onEscapeKeyDown={() => {
          if (firstAction.current?.parentElement?.contains(document.activeElement)) trigger.current?.focus();
        }}>
        <div className="px-2 py-1 text-xs text-muted-foreground">隐藏 Moss 后截图</div>
        <button ref={firstAction} type="button" className={itemClass} onClick={() => capture(true)}>
          框选截图 <kbd className="text-xs text-muted-foreground">{shortcut}</kbd>
        </button>
        <button type="button" className={itemClass} onClick={() => capture(true, true)}>全屏截图</button>
      </PopoverContent>
    </Popover>
  </span>;
}
