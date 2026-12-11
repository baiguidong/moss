import * as React from 'react';

export type ReplyDraftActions = {
  quote: (text: string) => void;
  ask?: (text: string) => void;
};

export function formatReplyQuote(text: string, language?: string) {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trimEnd().replace(/^\s*\n/, '');
  if (!clean.trim()) return '';
  const lines = clean.split('\n');
  if (language !== undefined && lines.length > 1) {
    const runs: string[] = clean.match(/`{3,}/g) ?? [];
    const length = runs.reduce((n, run) => Math.max(n, run.length), 2);
    const fence = '`'.repeat(length + 1);
    lines.unshift(fence + language);
    lines.push(fence);
  }
  return lines.map(line => ('> ' + line).trimEnd()).join('\n');
}

export function appendReplyQuote(draft: string, quote: string) {
  return (draft ? draft + '\n\n' : '') + quote + '\n';
}

export function readReplySelection(root: Element) {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const element = (node: Node) => node instanceof Element ? node : node.parentElement;
  const body = element(range.commonAncestorContainer)?.closest('[data-reply-selectable] [data-chat-content]');
  if (!body || !root.contains(body)) return;
  const code = element(range.commonAncestorContainer)?.closest<HTMLElement>('[data-code-language]');
  const quote = formatReplyQuote(selection.toString(), code?.dataset.codeLanguage);
  if (quote) return { quote, rect: range.getBoundingClientRect() };
}

export function ReplyActionButtons({ actions, quote, onClose }: { actions: ReplyDraftActions; quote: string; onClose: () => void }) {
  const button = (label: string, use: (quote: string) => void) => <button type="button"
    className="rounded px-3 py-1.5 text-left text-xs hover:bg-muted focus-visible:bg-muted"
    onClick={() => { onClose(); window.getSelection()?.removeAllRanges(); use(quote); }}>{label}</button>;
  return <>{button('引用', actions.quote)}{actions.ask && button('侧问选区', actions.ask)}</>;
}

export function ReplySelectionToolbar({ pane, actions }: { pane: React.RefObject<HTMLDivElement | null>; actions: ReplyDraftActions }) {
  const [selection, setSelection] = React.useState<ReturnType<typeof readReplySelection>>();
  React.useEffect(() => {
    const root = pane.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const close = () => setSelection(undefined);
    const show = () => setSelection(readReplySelection(root));
    const pointerUp = (e: PointerEvent) => { if (e.button === 0 && !(e.target as Element)?.closest('[data-reply-actions]')) show(); };
    const keyUp = (e: KeyboardEvent) => { if (e.key === 'Shift' || e.shiftKey) show(); };
    const pointerDown = (e: PointerEvent) => { if (!(e.target as Element)?.closest('[data-reply-actions]')) close(); };
    const keyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const selectionChange = () => { if (doc.getSelection()?.isCollapsed) close(); };
    doc.addEventListener('pointerup', pointerUp);
    doc.addEventListener('pointerdown', pointerDown, true);
    doc.addEventListener('keyup', keyUp);
    doc.addEventListener('keydown', keyDown);
    doc.addEventListener('selectionchange', selectionChange);
    doc.addEventListener('scroll', close, true);
    doc.addEventListener('contextmenu', close, true);
    return () => {
      doc.removeEventListener('pointerup', pointerUp);
      doc.removeEventListener('pointerdown', pointerDown, true);
      doc.removeEventListener('keyup', keyUp);
      doc.removeEventListener('keydown', keyDown);
      doc.removeEventListener('selectionchange', selectionChange);
      doc.removeEventListener('scroll', close, true);
      doc.removeEventListener('contextmenu', close, true);
    };
  }, [pane]);
  if (!selection) return null;
  return <div role="toolbar" aria-label="回答选区操作" data-reply-actions
    className="fixed z-40 flex rounded-lg border border-border bg-card p-1 shadow-md"
    style={{ left: Math.max(4, Math.min(selection.rect.left, window.innerWidth - 150)), top: Math.max(4, selection.rect.top - 39) }}
    onMouseDown={event => event.preventDefault()}>
    <ReplyActionButtons actions={actions} quote={selection.quote} onClose={() => setSelection(undefined)} />
  </div>;
}
