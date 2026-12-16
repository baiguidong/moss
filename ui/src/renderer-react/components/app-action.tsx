import type { ComponentProps } from 'react';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type ActionProps = ComponentProps<typeof Button> & {
  icon: LucideIcon;
  label: string;
  busy?: boolean;
  iconOnly?: boolean;
};

export function AppAction({ icon: Icon, label, busy, className, iconOnly, title = label, ...props }: ActionProps) {
  const button = <Button type="button" variant={iconOnly ? 'ghost' : 'default'} aria-label={label} title={iconOnly ? undefined : title} aria-busy={busy}
    className={cn('transition-colors', iconOnly
      ? 'size-8 shrink-0 rounded-lg p-0 has-[>svg]:px-0 @min-[30rem]:size-9'
      : 'gap-1.5 rounded-full has-[>svg]:px-2.5', className)} {...props}>
    {busy ? <LoaderCircle className="animate-spin" /> : <Icon />}
    {iconOnly ? null : <span data-action-label>{label}</span>}
  </Button>;
  if (!iconOnly) return button;
  return <Tooltip delayDuration={200}>
    <TooltipTrigger asChild>{props.disabled ? <span className="inline-flex shrink-0">{button}</span> : button}</TooltipTrigger>
    <TooltipContent sideOffset={5}>{title}</TooltipContent>
  </Tooltip>;
}

export function AppEnabledSwitch({ enabled, disabled, busy = false, onToggle, appTitle }: {
  enabled: boolean; disabled: boolean; busy?: boolean; onToggle(): void; appTitle?: string;
}) {
  return <Tooltip delayDuration={200}>
    <TooltipTrigger asChild>
      <button type="button" role="switch" aria-label={appTitle ? `启用 ${appTitle}` : '启用应用'} aria-checked={enabled} aria-busy={busy}
        disabled={disabled || busy} onClick={onToggle}
        className="inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60">
        <span className={cn('flex h-5 w-9 rounded-full p-0.5 transition-colors', enabled ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-500')}>
          <span className={cn('grid size-4 place-items-center rounded-full bg-white shadow-sm motion-safe:transition-transform', enabled && 'translate-x-4')}>
            {busy && <LoaderCircle className="size-3 animate-spin text-zinc-700" />}
          </span>
        </span>
      </button>
    </TooltipTrigger>
    <TooltipContent sideOffset={5}>{enabled ? '停用应用' : '启用应用'}</TooltipContent>
  </Tooltip>;
}

export function AppStatus({ enabled, compact }: { enabled: boolean; compact?: boolean }) {
  const status = enabled ? '已启用' : '已停用';
  return <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" title={status}>
    <span className={cn('size-1.5 rounded-full', enabled ? 'bg-emerald-500' : 'bg-muted-foreground/60')} />
    <span className={compact ? 'sr-only @min-[30rem]:not-sr-only' : undefined}>{status}</span>
  </span>;
}
