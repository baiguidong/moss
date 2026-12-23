import * as React from 'react';
import { createPortal } from 'react-dom';
import { FileText, X } from 'lucide-react';
import { WindowToolbarContext } from '@/components/window-chrome';
import { toolLabels, toolIcons } from '@/components/session-tools';
import type { PresentationSnapshot } from '@/types';
import { cn } from '@/lib/utils';

type Tool = keyof typeof toolLabels;
type Props = {
  snapshot: PresentationSnapshot | null;
  select: (id: string) => void;
  close: (id: string) => void;
};

export function ContentTabs({ snapshot, select, close }: Props) {
  const { presentation } = React.useContext(WindowToolbarContext);
  const state = snapshot?.state;
  const active = state?.activeId;
  const ids = [...new Set([...(state?.openedIds || []), ...(active ? [active] : [])])];
  const bar = <div className="moss-no-drag flex h-9 min-w-0 shrink-0 items-center border-b border-border/70 bg-muted/30 text-xs">
    <div role="tablist" aria-label="已打开的内容" className="flex h-full min-w-0 overflow-x-auto [scrollbar-width:none]">
      {ids.map(id => {
        const resource = snapshot?.resources.find(item => item.id === id);
        const label = resource?.title || toolLabels[id as Tool];
        if (!label) return null;
        const Icon = toolIcons[id as Tool] || FileText;
        return <div key={id} className={cn('group flex h-full min-w-24 max-w-48 items-center border-r border-border/70 px-1 text-muted-foreground',
          active === id && 'bg-background text-foreground shadow-[inset_0_2px_var(--primary)]')}>
          <button role="tab" aria-selected={id === active} className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-1.5"
            title={resource?.source.path || label} onClick={() => select(id)}>
            <Icon size={14} className="shrink-0" /><span className="truncate">{label}</span>
          </button>
          {state?.unreadIds?.includes(id) && <span aria-label="有更新" className="size-1.5 shrink-0 rounded-full bg-primary" />}
          <button type="button" className="rounded p-1 hover:bg-muted" aria-label={'关闭 ' + label} onClick={() => close(id)}><X size={13}/></button>
        </div>;
      })}
    </div>
  </div>;
  return presentation ? createPortal(bar, presentation) : bar;
}
