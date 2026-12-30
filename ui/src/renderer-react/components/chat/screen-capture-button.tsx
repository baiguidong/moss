import * as React from 'react';
import { Scissors } from 'lucide-react';
import { ResourceTooltip } from '@/components/resource-tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { hiddenRegionShortcut } from '../../../shared/screen-capture-shortcuts.mjs';

export function ScreenCaptureButton({ busy, disabled, onCapture, onPickImage }: {
  busy: boolean;
  disabled: boolean;
  onCapture: (hideMoss: boolean) => void;
  onPickImage?: (files: File[]) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const picker = React.useRef<HTMLInputElement>(null);
  const hideAction = React.useRef<HTMLButtonElement>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelClose = () => clearTimeout(closeTimer.current);
  React.useEffect(() => cancelClose, []);

  const capture = (hideMoss: boolean) => {
    cancelClose();
    setOpen(false);
    onCapture(hideMoss);
  };
  if (onPickImage && !navigator.mediaDevices?.getDisplayMedia) {
    return <>
      <ResourceTooltip title="添加截图" details={['先用手机系统截图，再从相册选择图片']}>
        <button type="button" aria-label="添加截图" className="session-composer-icon screen-capture-icon"
          disabled={disabled || busy} onClick={() => picker.current?.click()}><Scissors className="size-4" /></button>
      </ResourceTooltip>
      <input hidden ref={picker} type="file" accept="image/*" onChange={event => {
        const files = Array.from(event.target.files || []);
        event.target.value = '';
        if (files.length) onPickImage(files);
      }} />
    </>;
  }
  const button = <button ref={trigger} type="button" aria-label="截图" disabled={disabled || busy}
    className="session-composer-icon screen-capture-icon"
    onClick={event => { event.preventDefault(); capture(false); }}
    onKeyDown={event => {
      if (window.mossWeb || event.key !== 'ArrowDown') return;
      event.preventDefault();
      cancelClose();
      setOpen(true);
      requestAnimationFrame(() => hideAction.current?.focus());
    }}>
    <Scissors className={cn('size-4', busy && 'animate-pulse')} />
  </button>;

  if (window.mossWeb) {
    return <ResourceTooltip title="截图" details={['由浏览器选择要截取的屏幕']}>{button}</ResourceTooltip>;
  }

  const shortcut = (/Mac/.test(navigator.platform) ? '⌘⌥' : 'Ctrl+Alt+') + hiddenRegionShortcut.key;
  return <span className="inline-flex shrink-0"
    onPointerEnter={event => {
      if (event.pointerType !== 'mouse' || disabled || busy) return;
      void window.agentDesktop.screenCapture?.prepare?.().catch(() => {});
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
      <PopoverContent side="top" align="start" aria-label="截图选项" className="w-auto p-1"
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}
        onEscapeKeyDown={() => {
          if (document.activeElement === hideAction.current) trigger.current?.focus();
        }}>
        <button ref={hideAction} type="button" onClick={() => capture(true)}
          className="flex items-center gap-5 rounded-sm px-2 py-1.5 text-sm hover:bg-accent focus-visible:bg-accent">
          隐藏窗口 <kbd className="text-xs text-muted-foreground">{shortcut}</kbd>
        </button>
      </PopoverContent>
    </Popover>
  </span>;
}
