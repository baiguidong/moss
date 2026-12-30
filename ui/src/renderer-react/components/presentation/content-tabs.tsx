import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, ChevronRight, FileText, Maximize2, Minimize2, Plus, X } from 'lucide-react';
import { WindowToolbarContext } from '@/components/window-chrome';
import { toolLabels, toolIcons } from '@/components/session-tools';
import type { PresentationSnapshot } from '@/types';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { finishDraft } from '@/lib/use-preview-document';
import { cn } from '@/lib/utils';

type Tool = keyof typeof toolLabels;

export function distinctTabLabels(items: { id: string; title: string; path?: string }[]) {
  const labels = new Map<string, string>();
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    if (!groups.has(item.title)) groups.set(item.title, []);
    groups.get(item.title)!.push(item);
  }
  for (const [title, group] of groups) {
    if (group.length < 2) continue;
    const parents = group.map(item => (item.path || '').split(/[\\/]/).slice(0, -1).filter(Boolean));
    parents.forEach((parts, i) => {
      let depth = 1;
      while (depth < parts.length && parents.some((other, j) =>
        i !== j && other.slice(-depth).join('/') === parts.slice(-depth).join('/'))) depth++;
      const parent = parts.slice(-depth).join('/');
      labels.set(group[i].id, title + ' · ' + (parent || (i + 1)));
    });
  }
  return labels;
}
type Props = {
  snapshot: PresentationSnapshot | null;
  conversation?: { active: boolean; show: () => void };
  browserPages: {id: string; title: string}[];
  expanded: boolean;
  toggleSize: () => void;
  select: (id: string) => void;
  close: (id: string) => void;
};

export function ContentTabs({ snapshot, select, close, expanded, toggleSize, conversation, browserPages }: Props) {
  const { presentation, setFileActions } = React.useContext(WindowToolbarContext);
  const state = snapshot?.state;
  const active = conversation?.active ? undefined : state?.activeId;
  const fileActive = snapshot?.resources.some(item => item.id === active && item.kind === 'file');
  const ids = [...new Set([...(state?.openedIds || []), ...(active ? [active] : [])])];
  const list = React.useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = React.useState(false);
  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(false);
  const order = ids.join('|');
  const labels = React.useMemo(() => distinctTabLabels(
    (snapshot?.resources || []).filter(item => item.kind === 'file' && ids.includes(item.id))
      .map(item => ({ id: item.id, title: item.title, path: item.source.path })),
  ), [snapshot?.resources, order]);
  const labelFor = (id: string) => {
    if (labels.has(id)) return labels.get(id)!;
    if (id.startsWith('page:')) return browserPages.find(page => page.id === id)?.title || '新标签页';
    const resource = snapshot?.resources.find(item => item.id === id);
    return resource?.kind === 'collection' ? '结果' : resource?.title || toolLabels[id as Tool];
  };
  const updateScrollState = React.useCallback(() => {
    const node = list.current;
    if (!node) return;
    const hasOverflow = node.scrollWidth > node.clientWidth + 1;
    setOverflow(hasOverflow);
    setCanScrollLeft(node.scrollLeft > 1);
    setCanScrollRight(node.scrollLeft + node.clientWidth < node.scrollWidth - 1);
  }, []);
  const revealSelectedTab = React.useCallback(() => {
    const node = list.current;
    const selected = node?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!node || !selected) return;
    const container = node.getBoundingClientRect();
    const tab = selected.getBoundingClientRect();
    const inset = 8;
    if (tab.left < container.left) node.scrollLeft -= container.left - tab.left + inset;
    else if (tab.right > container.right) node.scrollLeft += tab.right - container.right + inset;
    updateScrollState();
  }, [updateScrollState]);
  React.useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    const update = () => {
      updateScrollState();
      revealSelectedTab();
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      node.removeEventListener('scroll', update);
    };
  }, [order, active, presentation, revealSelectedTab, updateScrollState]);
  const [menu, setMenu] = React.useState<{ id: string; x: number; y: number }>();
  const target = snapshot?.resources.find(item => item.id === menu?.id);
  const [pending, setPending] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [failure, setFailure] = React.useState('');
  const finish = async (save: boolean) => {
    if (!snapshot || busy) return;
    setBusy(true);
    setFailure('');
    try {
      for (const id of pending) {
        const item = snapshot.resources.find(row => row.id === id);
        if (!item?.dirty) continue;
        if (!item.source.path || item.source.remote) throw new Error('请先在原标签页处理 ' + item.title);
        await finishDraft(snapshot.sessionId, item.source.path, save);
      }
      pending.forEach(close);
      setPending([]);
    } catch (error) {
      setFailure(String(error));
    } finally { setBusy(false); }
  };
  const dismiss = (keys: string[]) => {
    const dirty = snapshot?.resources.filter(item => keys.includes(item.id) && item.dirty) || [];
    if (dirty.length) { setFailure(''); setPending(keys); return; }
    for (const key of keys) close(key);
  };
  const newPage = async () => {
    if (!snapshot) return;
    const native = !window.mossWeb || window.mossWeb.capabilities?.features.nativeBrowser;
    if (!native) return select('page:' + crypto.randomUUID());
    const sessionId = snapshot.sessionId;
    try {
      const state = browserPages.length ? await window.agentDesktop.browser.openTab({ sessionId, url: 'about:blank' })
        : await window.agentDesktop.browser.getState({ sessionId });
      if (state.activeTabId) {
        const action = { type: 'select', id: 'page:' + state.activeTabId, expectedIntent: snapshot.state.userIntentVersion };
        await window.agentDesktop.presentation.action({ sessionId, action });
      }
    } catch (error) { window.alert(String(error)); }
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
  const scrollTabs = (direction: -1 | 1) => {
    const node = list.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(node.clientWidth * 0.75, 120), behavior: 'smooth' });
  };
  const bar = <div data-content-tabs className="moss-no-drag office-preview-header flex h-9 min-w-0 shrink-0 items-center border-b border-border/70 bg-background text-xs">
    {pending.length > 0 && createPortal(<dialog aria-label="关闭前保存修改" ref={element => {
      if (element && !element.open) element.showModal();
    }} onCancel={event => { event.preventDefault(); if (!busy) setPending([]); }}
      className="moss-no-drag m-auto w-96 max-w-[90vw] rounded-lg border bg-background p-4 text-foreground shadow-xl backdrop:bg-black/25">
      <h3 className="text-sm font-medium">关闭前保存修改？</h3>
      <ul className="my-3 max-h-60 overflow-auto text-sm">{snapshot?.resources.filter(item => pending.includes(item.id) && item.dirty)
        .map(item => <li className="truncate py-1" key={item.id} title={item.source.path}>{item.title}</li>)}</ul>
      {failure && <p className="mb-2 break-words text-xs text-destructive" role="alert">{failure}</p>}
      <div className="flex justify-end gap-3 text-sm">
        <button disabled={busy} onClick={() => setPending([])}>取消</button>
        <button disabled={busy} onClick={() => void finish(false)}>放弃修改</button>
        <button disabled={busy} onClick={() => void finish(true)} className="rounded bg-primary px-3 py-1 text-primary-foreground">保存</button>
      </div>
    </dialog>, document.body)}
    {menu && <DropdownMenu open onOpenChange={open => { if (!open) setMenu(undefined); }}>
      <DropdownMenuTrigger asChild><span style={{position: 'fixed', left: menu.x, top: menu.y}} /></DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label="标签操作">
        {target?.capabilities.popout && snapshot && <DropdownMenuItem onSelect={() => {
          void window.agentDesktop.presentation.popout({ sessionId: snapshot.sessionId, artifactId: target.id })
            .catch(error => window.alert(String(error)));
        }}>在独立窗口打开</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => dismiss([menu.id])}>关闭当前标签页</DropdownMenuItem>
        <DropdownMenuItem disabled={ids.length < 2} onSelect={() => dismiss(ids.filter(key => key !== menu.id))}>关闭其他标签页</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => dismiss(ids)}>关闭全部标签页</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>}
    {overflow && <button type="button" className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label="向左滚动标签" title="向左滚动标签" disabled={!canScrollLeft} onClick={() => scrollTabs(-1)}><ChevronLeft size={15}/></button>}
    <div ref={list} onWheel={event => {
      const node = event.currentTarget;
      const delta = event.deltaX || event.deltaY;
      if (!delta || node.scrollWidth <= node.clientWidth) return;
      event.preventDefault();
      node.scrollLeft += delta;
    }} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      const i = tabs.indexOf(event.target as HTMLButtonElement);
      if (i < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
        (i + tabs.length + (event.key === 'ArrowLeft' ? -1 : 1)) % tabs.length;
      tabs[next].focus();
      tabs[next].click();
    }} role="tablist" aria-label="已打开的内容" className="flex h-full min-w-0 overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
      {conversation && <button role="tab" aria-selected={conversation.active} onClick={conversation.show}
        className="sticky left-0 z-10 shrink-0 border-r bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-primary/10 aria-selected:text-primary aria-selected:shadow-[inset_0_2px_var(--primary)]">主会话</button>}
      {ids.map(id => {
        const resource = snapshot?.resources.find(item => item.id === id);
        const label = labelFor(id);
        if (!label) return null;
        const Icon = id.startsWith('page:') ? toolIcons.browser : resource?.kind === 'collection' ? toolIcons.results : toolIcons[id as Tool] || FileText;
        return <div key={id} draggable onDragStart={event => event.dataTransfer.setData('application/x-moss-tab', id)}
          onDragOver={event => { if (event.dataTransfer.types.includes('application/x-moss-tab')) event.preventDefault(); }}
          onDrop={event => {
            const from = event.dataTransfer.getData('application/x-moss-tab');
            if (!snapshot || !ids.includes(from) || from === id) return;
            event.preventDefault();
            const action = { type: 'move', id: from, target: id };
            void window.agentDesktop.presentation.action({ sessionId: snapshot.sessionId, action });
          }} onAuxClick={event => {
          if (event.button === 1) { event.preventDefault(); dismiss([id]); }
        }} onContextMenu={event => {
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ id, x: event.clientX || box.left, y: event.clientY || box.bottom });
        }} className={cn('group flex h-full items-center border-r border-border/70 px-1 text-muted-foreground',
          fileActive ? active === id ? 'min-w-0 max-w-64 flex-1' : 'hidden' : 'min-w-24 max-w-48',
          active === id && 'bg-primary/10 text-primary shadow-[inset_0_2px_var(--primary)]')}>
          <button role="tab" aria-selected={id === active} className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={resource?.source.path || label} onClick={() => select(id)}>
            <Icon size={14} className="shrink-0" /><span className="truncate">{label}</span>
          </button>
          {resource?.dirty ? <span aria-label="未保存" title="未保存" className="size-1.5 shrink-0 rounded-full bg-amber-600" /> : state?.unreadIds?.includes(id) && <span aria-label="有更新" className="size-1.5 shrink-0 rounded-full bg-primary" />}
          <button type="button" className={cn('rounded p-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', active !== id && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100')} aria-label={'关闭 ' + label} onClick={() => dismiss([id])}><X size={13}/></button>
        </div>;
      })}
    </div>
    {overflow && <button type="button" className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label="向右滚动标签" title="向右滚动标签" disabled={!canScrollRight} onClick={() => scrollTabs(1)}><ChevronRight size={15}/></button>}
    {!fileActive && <button type="button" className="shrink-0 rounded p-2 hover:bg-muted" title="新建网页" aria-label="新建网页" onClick={() => void newPage()}><Plus size={15}/></button>}
    {(fileActive || overflow) && <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className="shrink-0 rounded p-2 hover:bg-muted" aria-label="所有标签页" title="所有标签页"><ChevronDown size={15}/></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] overflow-auto">
        {fileActive && <DropdownMenuItem onSelect={() => void newPage()}><Plus size={14}/>新建网页</DropdownMenuItem>}
        {ids.map(id => <DropdownMenuItem key={id} title={snapshot?.resources.find(item => item.id === id)?.source.path}
          onSelect={() => select(id)} className={cn('max-w-[min(80vw,32rem)] break-all', active === id && 'bg-muted text-primary')}>{labelFor(id)}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>}
    <div ref={setFileActions} className="ml-auto flex min-w-0 items-center empty:hidden" />
    {!conversation && <button type="button" className={cn('shrink-0 rounded p-2 hover:bg-muted', !fileActive && 'ml-auto')} title={sizeLabel} aria-label={sizeLabel} onClick={toggleSize}><Size size={15}/></button>}
  </div>;
  return presentation ? createPortal(bar, presentation) : bar;
}
