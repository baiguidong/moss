import { MonitorPlay } from 'lucide-react';
import { AppAction, AppEnabledSwitch } from '@/components/app-action';
import type { ReactNode } from 'react';

/** Compact App/connector card used by both the marketplace and installed lists. */
export function AppHubCard({ id, title, publisher, description, icon, category, onOpen, marketplace = false, enabled, onToggleEnabled, toggleBusy = false, onLaunchUi, unavailable }: {
  id: string; title: string; publisher: string; description?: string; icon: ReactNode;
  category?: string; onOpen(): void; marketplace?: boolean; enabled?: boolean;
  onLaunchUi?: () => void; unavailable?: boolean;
  onToggleEnabled?: (enabled: boolean) => void; toggleBusy?: boolean;
}) {
  const showToggle = !marketplace && onToggleEnabled;
  return <section data-app-category={category || 'other'} className="@container relative min-w-0 rounded-lg border border-border/70 bg-card/82 p-2.5">
    <button type="button" data-app-open={marketplace ? undefined : id} data-app-market-open={marketplace ? id : undefined}
      aria-label={`查看 ${title}`} title="打开 App 信息" onClick={onOpen}
      className="absolute inset-0 cursor-pointer rounded-lg transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" />
    <div className="pointer-events-none relative flex min-w-0 items-start gap-2.5">
      {icon}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{publisher}</p>
        <p className="mt-2 line-clamp-2 h-9 [overflow-wrap:anywhere] text-xs leading-[18px] text-muted-foreground">{description || '暂无描述'}</p>
      </div>
    </div>
    {showToggle && <div className="pointer-events-none relative mt-3 flex items-center gap-2">
      <div className="pointer-events-auto flex shrink-0 items-center gap-1">
        <AppEnabledSwitch appTitle={title} enabled={Boolean(enabled)} disabled={toggleBusy || Boolean(unavailable)}
          onToggle={() => onToggleEnabled(!enabled)} />
        <span className="text-xs text-muted-foreground @max-[10rem]:hidden">{enabled ? '已启用' : '已停用'}</span>
      </div>
      {enabled && onLaunchUi && <AppAction label="打开" aria-label={`打开 ${title}`} icon={MonitorPlay} size="sm"
        className="pointer-events-auto ml-auto @max-[12rem]:[&_[data-action-label]]:hidden"
        variant="outline" disabled={toggleBusy || unavailable} onClick={onLaunchUi} />}
    </div>}
  </section>;
}
