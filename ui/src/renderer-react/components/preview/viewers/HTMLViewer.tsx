"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { buildHtmlDocument } from "./utils";
import { TextViewer } from "./TextViewer";

export function HTMLViewer({
  content,
  filePath,
  baseUrl,
  sourceOnly = false,
  toolbarContainer,
  onReady,
}: {
  content: string;
  filePath: string;
  baseUrl?: string;
  sourceOnly?: boolean;
  toolbarContainer?: HTMLElement | null;
  onReady?: () => void;
}) {
  const [mode, setMode] = React.useState<"preview" | "source">(sourceOnly ? "source" : "preview");
  const srcDoc = React.useMemo(() => buildHtmlDocument(content, filePath, baseUrl), [baseUrl, content, filePath]);

  const modes = <div role="group" aria-label="HTML 视图" className="flex shrink-0 rounded-md bg-muted p-0.5 text-xs">
    {(["preview", "source"] as const).map(value => <button key={value} type="button" aria-pressed={mode === value}
      className="h-6 rounded px-1.5 text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
      onClick={() => setMode(value)}>{value === "preview" ? "预览" : "源码"}</button>)}
  </div>;
  return (
    <div className="flex h-full min-h-0 flex-col">
      {toolbarContainer ? createPortal(modes, toolbarContainer) : <div className="flex justify-end border-b px-2 py-1">{modes}</div>}
      {mode === "preview" ? (
        <iframe onLoad={onReady} title={filePath} srcDoc={srcDoc} sandbox="allow-scripts allow-forms allow-modals" className="h-full w-full bg-white" />
      ) : (
        <TextViewer content={content} />
      )}
    </div>
  );
}
