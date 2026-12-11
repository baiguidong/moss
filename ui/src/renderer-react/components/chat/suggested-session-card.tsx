import * as React from "react";
import { useToolDisplaySettings } from "./tool-display-settings";

const storageKey = "moss.started-session-suggestions";
function startedSuggestions(): string[] {
  try { return (localStorage.getItem(storageKey) || "").split(" ").filter(Boolean); }
  catch { return []; }
}

export function SuggestedSessionCard({ title, prompt, sessionId, toolUseId }: {
  title: string; prompt: string; sessionId: string; toolUseId: string;
}) {
  const { onOpenSession } = useToolDisplaySettings();
  const id = sessionId + "/" + toolUseId;
  const [started, setStarted] = React.useState(() => startedSuggestions().includes(id));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const pending = React.useRef(false);
  async function start() {
    if (pending.current || started) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await window.agentDesktop.startSuggestedSession({ sessionId, toolUseId });
      setStarted(true);
      try { localStorage.setItem(storageKey, [id, ...startedSuggestions().filter(value => value !== id)].slice(0, 100).join(" ")); } catch {}
      onOpenSession?.(result.sessionId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "启动失败，请重试。");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <section data-tool-use-id={toolUseId} aria-label="建议的后续任务" className="my-2 space-y-2 border-l-2 border-primary/40 pl-3">
    <strong className="text-sm">{title}</strong>
    <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{prompt}</p>
    <button type="button" className="text-sm font-medium text-primary disabled:text-muted-foreground" disabled={started || busy} onClick={() => void start()}>
      {started ? "已启动会话" : busy ? "正在启动…" : "在新会话开始"}
    </button>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </section>;
}
