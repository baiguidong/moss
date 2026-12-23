import * as React from 'react';
import { PanelLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

export const DirectoryControl = React.createContext<React.ReactNode>(null);

export function WorkspaceSplit({ path, workspace, directory, children, expanded, scope }: {
  path?: string;
  workspace?: string;
  directory: React.ReactNode;
  children: React.ReactNode;
  expanded?: boolean;
  scope?: string;
}) {
  const root = React.useRef<HTMLDivElement>(null);
  const tree = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const [width, setWidth] = React.useState(0);
  const key = 'moss-directory:' + scope;
  const [preferred, setPreferred] = React.useState(() => {
    try { return Math.max(180,Math.min(280,Number(sessionStorage.getItem(key)) || 214)); } catch { return 214; }
  });
  const [hidden, setHidden] = React.useState(() => {
    try { return sessionStorage.getItem(key + ':hidden') === 'true'; } catch { return false; }
  });
  React.useEffect(() => {
    if (!scope) return;
    try {
      sessionStorage.setItem(key, String(preferred));
      sessionStorage.setItem(key + ':hidden', String(hidden));
    } catch { /* Prefer the in-memory setting. */ }
  }, [scope, key, preferred, hidden]);
  const [peek, setPeek] = React.useState(false);
  const [docked, setDocked] = React.useState(false);
  const lastSplit = React.useRef(false);
  const lastExpanded = React.useRef(false);
  const parent = workspace?.replaceAll('\\', '/').replace(/\/$/, '');
  const normalized = path?.replaceAll('\\', '/');
  const relative = parent && normalized?.startsWith(parent + '/') ? normalized.slice(parent.length + 1) : '';
  const eligible = relative && !relative.split('/').includes('..') && /\.(?:[cm]?[jt]sx?|vue|svelte|css|scss|less|go|rs|py|java|kt|swift|h|hpp|c|cpp|cs|php|rb|sh|sql|jsonc?|ya?ml|toml|xml|txt|log|ini|conf|lua|dart|jsx|tsx)$/i.test(relative);
  React.useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.floor(entry.contentRect.width);
      if (!w) return;
      setWidth(w);
      const next = w >= 760 || (w >= 700 && (expanded ? lastExpanded.current : lastSplit.current));
      if (expanded) lastExpanded.current = next;
      else lastSplit.current = next;
      setDocked(next);
      if (next) setPeek(false);
    });
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, [expanded]);
  React.useLayoutEffect(() => setPeek(false), [path]);
  React.useEffect(() => {
    if (!peek) return;
    const outside = (event: PointerEvent) => {
      if (!tree.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)
        && !(event.target as Element).closest('[role="menu"],[role="dialog"]')) setPeek(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setPeek(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [peek]);
  const shown = docked ? !hidden : peek;
  const size = Math.min(preferred, width - 501);
  const resize = (next: number) => setPreferred(Math.max(180, Math.min(280, width - 501, next)));
  const title = shown ? '隐藏文件树' : '显示文件树';
  const control = eligible ? <div className="flex min-w-0 items-center gap-1">
    <button ref={trigger} type="button" aria-label={title} title={title} aria-expanded={shown}
      onClick={() => docked ? setHidden(!hidden) : setPeek(!peek)} className="rounded p-1.5 hover:bg-muted"><PanelLeft size={15}/></button>
    <span className="truncate text-xs text-muted-foreground" title={relative}>{relative.split('/').slice(0, -1).join(' / ')}</span>
  </div> : null;
  return <div ref={root} data-workspace-split className="relative flex min-h-0 min-w-0 flex-1">
    <div ref={tree} aria-label="工作区目录" role="region"
      className={cn('relative min-h-0 shrink-0 flex-col bg-background',
        !children || (eligible && shown) ? 'flex' : 'hidden',
        children && !docked && 'absolute inset-y-0 left-0 z-20 max-w-[85%] border-r shadow-lg')}
      style={{ width: !children ? '100%' : docked ? size : 276 }}>
      {directory}
    </div>
    {children && eligible && shown && docked && <div role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label="文件树宽度" aria-valuemin={180} aria-valuemax={Math.min(280, width - 501)} aria-valuenow={size}
      className="relative z-10 w-px shrink-0 cursor-col-resize touch-none bg-border before:absolute before:inset-y-0 before:-inset-x-1 hover:bg-primary focus:bg-primary"
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={event => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX - root.current!.getBoundingClientRect().left);
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') resize(size + (event.key === 'ArrowLeft' ? -10 : 10));
      }} />}
    <DirectoryControl.Provider value={control}>
      <div className={cn('min-h-0 min-w-0 flex-1', !children && 'hidden')}>{children}</div>
    </DirectoryControl.Provider>
  </div>;
}
