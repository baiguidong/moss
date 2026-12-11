import * as React from "react";
import { Button } from "@/components/ui/button";

type Passage = { start: number; text: string };
type Comment = Passage & { note: string };
type Draft = { passage?: Passage; note: string; comments: Comment[]; reason: string };
const drafts = new Map<string, { plan: string; draft: Draft }>();
const emptyDraft: Draft = { note: "", comments: [], reason: "" };

export function formatPlanFeedback(reason: string, comments: Comment[]) {
  const parts = ["请根据反馈修订计划，继续规划。", reason.trim()];
  if (comments.length) parts.push("计划批注", ...comments.map(c => `[Re: "${c.text}"] ${c.note.trim()}`));
  return parts.filter(Boolean).join("\n\n");
}

export function PlanReviewCard({ reviewId, plan, originalPrompt, busy, onApprove, onReject, onRevise }: {
  reviewId: string; plan: string; originalPrompt?: string; busy?: boolean;
  onApprove: () => Promise<void> | void; onReject: () => Promise<void> | void;
  onRevise: (feedback: string) => Promise<void> | void;
}) {
  const [draft, setDraft] = React.useState(() => {
    const saved = drafts.get(reviewId);
    return saved?.plan === plan ? saved.draft : emptyDraft;
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState("");
  const lock = React.useRef(false);
  const body = React.useRef<HTMLPreElement>(null);
  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    drafts.set(reviewId, { plan, draft: next });
    if (drafts.size > 100) drafts.delete(drafts.keys().next().value!);
    setDraft(next);
  };
  function select() {
    if (draft.note.trim() || !body.current) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (!body.current.contains(range.commonAncestorContainer)) return;
    const prefix = range.cloneRange();
    prefix.selectNodeContents(body.current);
    prefix.setEnd(range.startContainer, range.startOffset);
    const text = range.toString();
    if (text.trim()) update({ passage: { text, start: prefix.toString().length } });
  }
  const pendingNote = draft.passage && draft.note.trim() ? { ...draft.passage, note: draft.note.trim() } : undefined;
  const comments = pendingNote ? [...draft.comments, pendingNote] : draft.comments;
  const hasFeedback = Boolean(comments.length || draft.reason.trim());
  async function submit(action: () => Promise<void> | void) {
    if (lock.current || busy) return;
    lock.current = true;
    setSubmitting(true);
    setError("");
    try { await action(); drafts.delete(reviewId); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { lock.current = false; setSubmitting(false); }
  }
  return <section aria-label="计划评审" className="space-y-2 rounded-lg border border-border bg-background p-3">
    {originalPrompt && <p className="text-xs text-muted-foreground">{originalPrompt}</p>}
    {plan && <pre ref={body} aria-label="待审计划原文" tabIndex={0} onMouseUp={select} onKeyUp={select}
      className="max-h-64 select-text overflow-auto whitespace-pre-wrap break-words border-b border-border pb-2 text-sm">{plan}</pre>}
    {draft.comments.map((c, i) => <div key={i} className="flex items-start gap-2 border-l-2 border-primary/40 pl-2 text-xs">
      <div className="min-w-0 flex-1"><q>{c.text}</q><p>{c.note}</p></div>
      <button type="button" onClick={() => update({ comments: draft.comments.filter((_, j) => j !== i) })}>移除</button>
    </div>)}
    {draft.passage && <div className="space-y-1">
      <q className="block truncate text-xs text-muted-foreground">{draft.passage.text}</q>
      <textarea aria-label="选段批注" placeholder="对这段计划的修改意见" value={draft.note}
        onChange={e => update({ note: e.target.value })} className="w-full rounded border border-border bg-background p-2 text-sm" />
      <button type="button" className="mr-3 text-xs text-primary" disabled={!pendingNote} onClick={() => update({ comments, passage: undefined, note: "" })}>添加批注</button>
      <button type="button" className="text-xs" onClick={() => update({ passage: undefined, note: "" })}>取消批注</button>
    </div>}
    <textarea aria-label="整体反馈" placeholder={plan ? "填写整体反馈，或选中计划原文添加批注" : "填写计划修改意见"} value={draft.reason}
      onChange={e => update({ reason: e.target.value })} className="w-full rounded border border-border bg-background p-2 text-sm" />
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" disabled={busy || submitting || hasFeedback} onClick={() => void submit(onApprove)}>批准并执行</Button>
      <Button type="button" variant="outline" disabled={busy || submitting || !hasFeedback}
        onClick={() => void submit(() => onRevise(formatPlanFeedback(draft.reason, comments)))}>反馈后继续规划</Button>
      <Button type="button" variant="ghost" disabled={busy || submitting} onClick={() => void submit(onReject)}>退回计划</Button>
    </div>
  </section>;
}
