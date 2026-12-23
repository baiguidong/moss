import * as React from 'react';
import { createPortal } from 'react-dom';
import { FileText, Maximize2, Minimize2, Plus, X } from 'lucide-react';
import { WindowToolbarContext } from '@/components/window-chrome';
import { toolLabels, toolIcons } from '@/components/session-tools';
import type { PresentationSnapshot } from '@/types';
import { cn } from '@/lib/utils';

type Tool = keyof typeof toolLabels;
type Props = {
  snapshot: PresentationSnapshot | null;
  conversation?: { active: boolean; show: () => void };
  expanded: boolean;
  toggleSize: () => void;
  select: (id: string) => void;
  close: (id: string) => void;
};

export function ContentTabs({ snapshot, select, close, expanded, toggleSize, conversation }: Props) {
  const { presentation } = React.useContext(WindowToolbarContext);
  const state = snapshot?.state;
  const active = conversation?.active ? undefined : state?.activeId;
  const ids = [...new Set([...(state?.openedIds || []), ...(active ? [active] : [])])];
  const newPage = async () => {
    if (!snapshot) return;
    const native = !window.mossWeb || window.mossWeb.capabilities?.features.nativeBrowser;
    const key = native ? (await window.agentDesktop.browser.openTab({ sessionId: snapshot.sessionId, url: 'about:blank' })).activeTabId
      : crypto.randomUUID();
    if (key) select('page:' + key);
  };
  React.useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
        document.querySelector('[role="dialog"],[role="menu"],[role="alertdialog"],[data-radix-popper-content-wrapper]')) return;
      toggleSize();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [expanded, toggleSize]);
  const Size = expanded ? Minimize2 : Maximize2;
  const sizeLabel = expanded ? '恢复分栏' : '最大化内容';
  const bar = <div className="moss-no-drag flex h-9 min-w-0 shrink-0 items-center border-b border-border/70 bg-muted/30 text-xs">
    <div role="tablist" aria-label="已打开的内容" className="flex h-full min-w-0 overflow-x-auto [scrollbar-width:none]">
      {conversation && <button role="tab" aria-selected={conversation.active} onClick={conversation.show}
        className="sticky left-0 z-10 shrink-0 border-r bg-background px-3 aria-selected:text-primary aria-selected:shadow-[inset_0_2px_var(--primary)]">主会话</button>}
      {ids.map(id => {
        const resource = snapshot?.resources.find(item => item.id === id);
        const label = id.startsWith('page:') ? '新标签页' : resource?.title || toolLabels[id as Tool];
        if (!label) return null;
        const Icon = id.startsWith('page:') ? toolIcons.browser : toolIcons[id as Tool] || FileText;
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
    <button type="button" className="shrink-0 rounded p-2 hover:bg-muted" title="新建网页" aria-label="新建网页" onClick={() => void newPage()}><Plus size={15}/></button>
    {!conversation && <button type="button" className="ml-auto shrink-0 rounded p-2 hover:bg-muted" title={sizeLabel} aria-label={sizeLabel} onClick={toggleSize}><Size size={15}/></button>}
  </div>;
  return presentation ? createPortal(bar, presentation) : bar;
}
