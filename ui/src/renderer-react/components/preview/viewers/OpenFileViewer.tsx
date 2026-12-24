"use client";

import * as React from "react";
import {
  archivePlugin,
  assetPlugin,
  audioPlugin,
  cadPlugin,
  createViewer,
  drawingPlugin,
  emailPlugin,
  epubPlugin,
  gisPlugin,
  imagePlugin,
  model3dPlugin,
  ofdPlugin,
  officePlugin,
  pdfPlugin,
  textPlugin,
  videoPlugin,
  xmindPlugin,
  xpsPlugin,
} from "@open-file-viewer/core";
import "@open-file-viewer/core/style.css";
import "./archive-preview.css";
import "leaflet/dist/leaflet.css";
import { createOfflinePreviewUrl } from "./offline-preview-url";
import { documentFormats, readTar } from "./file-format-adapters";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import * as pdfjs from "pdfjs-dist";

// The viewer highlights its own blocks explicitly. Prism's automatic page scan
// would also replace React-owned code nodes in the conversation.
if (typeof window !== "undefined") {
  const host = window as Window & { Prism?: { manual?: boolean } };
  (host.Prism ??= {}).manual = true;
}

const office = officePlugin();

const OFV_PLUGINS = [
  imagePlugin(),
  videoPlugin(),
  audioPlugin(),
  pdfPlugin({ pdfjs, workerSrc, webFallbackScripts: "never" }),
  documentFormats(office),
  textPlugin(),
  epubPlugin(),
  xpsPlugin(),
  office,
  ofdPlugin(),
  archivePlugin(readTar),
  emailPlugin(),
  drawingPlugin(),
  xmindPlugin(),
  cadPlugin(),
  model3dPlugin(),
  gisPlugin(),
  assetPlugin(),
];

export type OpenFileViewerProps = {
  filePath: string;
  fileName: string;
  mimeType?: string;
  rootPath?: string;
  capability?: "full" | "basic" | "structure";
  fit?: "contain" | "cover" | "width" | "height" | "actual" | "scale-down";
  content?: string;
  onReady?: () => void;
  onError?: (message: string) => void;
};

function resolveTheme(): "light" | "dark" {
  return document.documentElement.getAttribute("data-theme") === "dark"
    || document.documentElement.classList.contains("dark")
    ? "dark"
    : "light";
}

function capabilityMessage(capability: OpenFileViewerProps["capability"]): string | null {
  if (capability === "structure") {
    return "当前格式仅提供结构或元数据预览，内容可能不完整。";
  }
  return null;
}

function EmailHeader({ source }: { source: string | Blob }) {
  const [header, setHeader] = React.useState<{ subject: string; from: string }>();
  React.useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const { default: PostalMime } = await import("postal-mime");
      const blob = typeof source === "string"
        ? await fetch(source, { signal: controller.signal, headers: { Range: "bytes=0-65535" } }).then(r => r.blob())
        : source;
      const raw = await blob.slice(0, 65536).text();
      const mail = await PostalMime.parse(raw.split(/\r?\n\r?\n/, 1)[0] + "\r\n\r\n");
      if (!controller.signal.aborted) setHeader({ subject: mail.subject || "", from: [mail.from?.name, mail.from?.address].filter(Boolean).join(" ") });
    }
    void load().catch(() => { /* The existing message body remains available. */ });
    return () => controller.abort();
  }, [source]);
  if (!header?.from && !header?.subject) return null;
  return <div className="border-b px-3 py-2 text-sm">
    <div className="break-words font-medium">{header.subject}</div>
    <div className="break-all text-xs text-muted-foreground">{header.from}</div>
  </div>;
}

export function OpenFileViewer({
  filePath,
  fileName,
  mimeType,
  rootPath,
  capability = "full",
  fit = "contain",
  content,
  onReady,
  onError,
}: OpenFileViewerProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [theme, setTheme] = React.useState<"light" | "dark">(resolveTheme);
  const [error, setError] = React.useState<string | null>(null);
  const source = React.useMemo(
    () => content === undefined
      ? createOfflinePreviewUrl(filePath, rootPath)
      : new Blob([content], { type: mimeType || "text/plain" }),
    [content, filePath, mimeType, rootPath],
  );
  const notice = capabilityMessage(capability);

  React.useEffect(() => {
    const observer = new MutationObserver(() => setTheme(resolveTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!document.getElementById("ofv-leaflet-css")) {
      const marker = document.createElement("meta");
      marker.id = "ofv-leaflet-css";
      marker.dataset.source = "bundled";
      document.head.append(marker);
    }
  }, []);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setError(null);
    const viewer = createViewer({
      container,
      file: source,
      fileName,
      mimeType,
      width: "100%",
      height: "100%",
      locale: "zh-CN",
      theme,
      fit,
      plugins: OFV_PLUGINS,
      fallback: "inline",
      toolbar: /^(audio|video)\//.test(mimeType || "") || /\.(mp4|webm|mov|m4v|mp3|wav|m4a|ogg|zip|rar|7z|tar|tgz|gz|eml|geojson|rtf|ods)$/i.test(fileName) ? false : {
        zoom: true,
        rotate: false,
        download: false,
        fullscreen: true,
        print: true,
        search: true,
      },
      onLoad: () => onReady?.(),
      onError: (viewerError) => { setError(viewerError.message || "文件解析失败。"); onError?.(viewerError.message || "文件解析失败。"); },
    });
    return () => viewer.destroy();
  }, [fileName, mimeType, source, theme, fit]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background">
      {/\.eml$/i.test(fileName) && <EmailHeader key={filePath} source={source} />}
      {notice ? (
        <div className="border-b border-border/70 bg-muted/45 px-3 py-2 text-xs text-muted-foreground">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="border-b border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}
      <div ref={containerRef} className="min-h-0 flex-1 border-0" />
    </div>
  );
}

export default OpenFileViewer;
