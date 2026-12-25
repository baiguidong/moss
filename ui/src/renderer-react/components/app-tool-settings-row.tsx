import type { StoredApp } from '../types';

export function appToolLoadingLabel(app: StoredApp) {
  if (app.toolScope !== 'global') return '指定 · 选择后常驻';
  return app.toolLoading === 'always' ? '全局常驻' : '全局按需';
}

export function AppToolSettingsRow({ title, identifier, description, loading, status }: {
  title: string;
  identifier?: string;
  description?: string;
  loading: string;
  status: string;
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 @md:flex-row @md:justify-between @md:gap-6">
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <div className="text-[13px] font-medium text-foreground">{title}</div>
        {identifier && <code className="mt-0.5 block text-xs text-muted-foreground">{identifier}</code>}
        {description && <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{description}</p>}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground @md:w-36 @md:shrink-0 @md:justify-end @md:text-right">
        <span>{loading}</span>
        <span className="font-medium text-foreground">{status}</span>
      </div>
    </li>
  );
}
