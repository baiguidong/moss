"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { buildHtmlDocument } from "./utils";
import { TextViewer } from "./TextViewer";
import { readingPositions } from "./reading-position";

type ReadingState = { x: number; y: number; indices: number[] };
const positions = readingPositions<ReadingState>();

// Runs inside the existing sandbox. Only non-form single-choice filters and scroll offsets cross the boundary.
function trackReading(initial?: ReadingState) {
  const filters = () => [...document.querySelectorAll("select")].filter(el => !el.form && !el.multiple && !el.disabled).slice(0, 16);
  let pending = false;
  function save() {
    pending = false;
    parent.postMessage({ type: "moss-preview-position", x: scrollX, y: scrollY, indices: filters().map(el => el.selectedIndex) }, "*");
  }
  addEventListener("load", () => {
    if (initial) {
      filters().forEach((el, index) => {
        const next = initial.indices[index];
        if (!el.options[next] || el.selectedIndex === next) return;
        el.selectedIndex = next;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      scrollTo(initial.x, initial.y);
    }
    addEventListener("change", save);
    addEventListener("scroll", () => {
      if (!pending) { pending = true; requestAnimationFrame(save); }
    }, { passive: true });
  }, { once: true });
}

export function HTMLViewer({
  content,
  filePath,
  viewKey,
  baseUrl,
  sourceOnly = false,
  toolbarContainer,
  onReady,
}: {
  content: string;
  filePath: string;
  viewKey?: string;
  baseUrl?: string;
  sourceOnly?: boolean;
  toolbarContainer?: HTMLElement | null;
  onReady?: () => void;
}) {
  const [mode, setMode] = React.useState<"preview" | "source">(sourceOnly ? "source" : "preview");
  const frame = React.useRef<HTMLIFrameElement>(null);
  const srcDoc = React.useMemo(() => {
    const html = buildHtmlDocument(content, filePath, baseUrl);
    if (!viewKey) return html;
    return html + `<script>(${trackReading.toString()})(${JSON.stringify(positions.get(viewKey))})</script>`;
  }, [baseUrl, content, filePath, viewKey, mode]);
  React.useEffect(() => {
    if (!viewKey || mode !== "preview") return;
    const remember = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow || event.data?.type !== "moss-preview-position") return;
      const { x, y, indices } = event.data;
      if (Number.isFinite(x) && Number.isFinite(y) && Array.isArray(indices) && indices.length <= 16 && indices.every(Number.isSafeInteger)) {
        positions.put(viewKey, { x, y, indices });
      }
    };
    window.addEventListener("message", remember);
    return () => window.removeEventListener("message", remember);
  }, [mode, viewKey]);

  const modes = <div role="group" aria-label="HTML 视图" className="flex shrink-0 rounded-md bg-muted p-0.5 text-xs">
    {(["preview", "source"] as const).map(value => <button key={value} type="button" aria-pressed={mode === value}
      className="h-6 rounded px-1.5 text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
      onClick={() => setMode(value)}>{value === "preview" ? "预览" : "源码"}</button>)}
  </div>;
  return (
    <div className="flex h-full min-h-0 flex-col">
      {toolbarContainer ? createPortal(modes, toolbarContainer) : <div className="flex justify-end border-b px-2 py-1">{modes}</div>}
      {mode === "preview" ? (
        <iframe ref={frame} onLoad={onReady} title={filePath} srcDoc={srcDoc} sandbox="allow-scripts allow-forms allow-modals" className="h-full w-full bg-white" />
      ) : (
        <TextViewer content={content} />
      )}
    </div>
  );
}
