import * as React from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { acquireNativeOverlayVisibility } from '@/lib/native-overlay-visibility';

type SelectionPickerDialogProps = {
  open: boolean;
  anchored?: boolean;
  title: string;
  description: string;
  searchPlaceholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  icon: React.ReactNode;
  resultCount: number;
  totalCount: number;
  emptyLabel: string;
  managerLabel: string;
  onOpenManager?: () => void;
  managerPlacement?: 'left' | 'right';
  confirmLabel?: string;
  onConfirm?: () => void;
  contentHeader?: React.ReactNode;
  children: React.ReactNode;
};

export function SelectionPickerDialog({
  open,
  anchored = false,
  title,
  description,
  searchPlaceholder,
  query,
  onQueryChange,
  onClose,
  icon,
  resultCount,
  totalCount,
  emptyLabel,
  managerLabel,
  onOpenManager,
  managerPlacement = 'right',
  confirmLabel,
  onConfirm,
  contentHeader,
  children,
}: SelectionPickerDialogProps) {
  React.useEffect(() => {
    if (!open || anchored) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open, anchored]);

  React.useEffect(() => {
    if (!open) return;
    return acquireNativeOverlayVisibility();
  }, [open]);

  if (!open) return null;

  const content = <>
        <div className="flex shrink-0 items-start gap-3 border-b border-border px-4 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-foreground">{title}</h2>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} title="关闭">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="shrink-0 border-b border-border px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 pl-9"
            />
          </div>
        </div>

        {contentHeader ? (
          <div className="shrink-0 border-b border-border px-4 py-2">
            {contentHeader}
          </div>
        ) : null}

        <div className={cn("flex-1 overflow-y-auto overscroll-contain p-2", anchored ? "min-h-24" : "min-h-0")}>
          {resultCount > 0 ? children : (
            <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
              {emptyLabel}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {onOpenManager && managerPlacement === 'left' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenManager();
                }}
              >
                {managerLabel}
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : null}
            {managerPlacement !== 'left' ? (
              <span className="text-xs text-muted-foreground">
                {query ? `${resultCount} 个结果` : `共 ${totalCount} 个`}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {managerPlacement === 'left' ? (
              <span className="text-xs text-muted-foreground">
                {query ? `${resultCount} 个结果` : `共 ${totalCount} 个`}
              </span>
            ) : null}
            {onOpenManager && managerPlacement === 'right' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenManager();
                }}
              >
                {managerLabel}
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : null}
            {confirmLabel && onConfirm ? (
              <Button type="button" size="sm" className="min-w-[72px]" onClick={onConfirm}>
                {confirmLabel}
              </Button>
            ) : null}
          </div>
        </div>
  </>;

  if (anchored) return (
    <PopoverContent side="top" align="start" sideOffset={8} collisionPadding={8} aria-label={title}
      className="flex h-[min(480px,var(--radix-popover-content-available-height))] w-[min(520px,calc(100vw-16px))] min-h-0 flex-col overflow-y-auto rounded-lg bg-background p-0 shadow-xl">
      {content}
    </PopoverContent>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-[calc(100vh-32px)] min-h-0 w-full max-w-[520px] flex-col overflow-hidden rounded-lg border border-border bg-background shadow-2xl sm:max-h-[640px]"
      >
        {content}
      </section>
    </div>,
    document.body,
  );
}
