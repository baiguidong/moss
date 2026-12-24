"use client";

import * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import "katex/dist/katex.min.css";
import { DisplayMath, inlineMathText } from "./display-math";
import "./message-content.css";
import { SessionFindContext } from '../chat/session-find';
import { markSessionHit } from '@/lib/session-find';
import { InlineVisualization } from "./inline-visualization";
import { ScrollableBlock } from "./scrollable-block";
import { cn } from "@/lib/utils";
import { LocalImage } from "@/components/local-image";
import { CodeViewer } from "@/components/chat/code-viewer";
import { normalizeCodeLanguage, renderStructuredCodeBlock } from "@/components/structured/structured-renderer-registry";
import { fileLinkLabel, handleMarkdownLinkClick, markdownUrlTransform, normalizeMarkdownHref, resolveDocumentHref } from "@/lib/markdown-links";
import { remarkFileReferences } from '@/lib/remark-file-references';
import { cleanIpcErrorMessage } from "@/lib/app-notifications";
import { isInlineFileReference, parseFileReference } from '../../../shared/file-reference.mjs';
import { resolveVisibleFileReference } from '@/lib/file-reference-cache';

function FileCode({ code, sessionId, onError, children, ...props }: any) {
  const [available, setAvailable] = React.useState(false);
  React.useEffect(() => {
    let active = true; setAvailable(false);
    if (sessionId && isInlineFileReference(code)) void resolveVisibleFileReference(sessionId, code).then(value => { if (active) setAvailable(value); });
    return () => { active = false; };
  }, [code, sessionId]);
  const content = <code {...props}>{children}</code>;
  return available ? <a href={code} className="text-primary hover:underline" onClick={event => void handleMarkdownLinkClick(event, code, window.agentDesktop, sessionId).catch(onError)}>{content}</a> : content;
}

function looksInline(code: string) {
  return !code.includes("\n");
}

function MarkdownLink({ href, children, sessionId, validate, onError }: { href?: string; children: React.ReactNode; sessionId?: string; validate: boolean; onError: (error: unknown) => void }) {
  const target = normalizeMarkdownHref(href);
  const [available, setAvailable] = React.useState(!validate);
  React.useEffect(() => {
    let active = true;
    if (!validate) { setAvailable(true); return; }
    setAvailable(false);
    if (sessionId && target) void resolveVisibleFileReference(sessionId, target).then(value => { if (active) setAvailable(value); });
    return () => { active = false; };
  }, [target, sessionId, validate]);
  if (!available) return <>{children}</>;
  const label = typeof children === 'string' ? fileLinkLabel(target, children) : null;
  return <a href={target} title={label ? target : undefined} target="_blank" rel="noopener noreferrer"
    className="text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary"
    onClick={event => void handleMarkdownLinkClick(event, target, window.agentDesktop, sessionId).catch(onError)}>{label || children}</a>;
}

function DocumentLink({ href, path, sessionId, children }: {
  href?: string; path: string; sessionId?: string; children: React.ReactNode;
}) {
  const [error, setError] = React.useState("");
  const target = resolveDocumentHref(path, normalizeMarkdownHref(href) || "");
  const open = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    setError("");
    try {
      if (!target) throw new Error("链接不可用");
      if (target.startsWith("#") && !target.startsWith("#/")) {
        const root = event.currentTarget.closest("[data-chat-content]");
        const slug = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "-");
        const name = slug(decodeURIComponent(target.slice(1)));
        const heading = [...root?.querySelectorAll("h1,h2,h3,h4,h5,h6") || []]
          .find(n => slug(n.textContent || "") === name);
        if (!heading) throw new Error("未找到对应标题");
        heading.scrollIntoView({ block: "start" });
        return;
      }
      if (parseFileReference(target) && sessionId && !await resolveVisibleFileReference(sessionId, target)) {
        throw new Error("文件不存在或无权访问");
      }
      await handleMarkdownLinkClick(event, target, window.agentDesktop, sessionId);
    } catch (reason) {
      setError(cleanIpcErrorMessage(reason));
    }
  };
  return <>
    <a href={target || undefined} onClick={open} onAuxClick={event => event.preventDefault()}
      className="text-primary underline decoration-primary/40 underline-offset-4">{children}</a>
    {error && <span role="alert" className="ml-2 text-xs text-destructive">{error}</span>}
  </>;
}

function LongCell({ children }: { children: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const shortId = !expanded && /^[\w./:-]+$/.test(children);
  return <button type="button" aria-expanded={expanded} className="long-cell text-left" title={children}
    onClick={() => { if (!window.getSelection()?.toString()) setExpanded(value => !value); }}>
    {shortId ? <span className="flex whitespace-nowrap" aria-label={children}>
      <span className="truncate">{children.slice(0, -5)}</span><span className="shrink-0">{children.slice(-5)}</span>
    </span> : <span className={expanded ? "" : "line-clamp-2"}>{children}</span>}
  </button>;
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
  documentPath,
  variant = "default",
  sourceId = "markdown",
  chatDensity = false,
  sessionId,
}: {
  content: string;
  documentPath?: string;
  variant?: "default" | "document" | "compact";
  sourceId?: string;
  chatDensity?: boolean;
  sessionId?: string;
}) {
  const currentHit = React.useContext(SessionFindContext);
  const hit = currentHit?.messageId === sourceId ? currentHit : undefined;
  const compact = variant === "compact";
  const contentRef = React.useRef(content); contentRef.current = content;
  const [linkError, setLinkError] = React.useState("");
  React.useEffect(() => setLinkError(""), [content]);
  // Component types must survive content and parent updates, otherwise React
  // replaces selected text nodes even when the displayed paragraph is unchanged.
  const components = React.useMemo<Components>(() => ({
    code: ({ className, children, ...props }: any) => {
      if (props['data-find-code']) {
        const fenced = Boolean(className || props.node?.children?.some((child: any) => child.type === 'text' && child.value.includes('\n')));
        return fenced ? <pre className="max-h-[420px] overflow-auto rounded-lg bg-muted p-3"><code>{children}</code></pre> : <code>{children}</code>;
      }
      const code = String(children || "").replace(/\n$/, "");
      const match = /language-([\w-]+)/.exec(className || "");
      const language = normalizeCodeLanguage(match?.[1] || "text");
      const offset = props.node?.position?.start?.offset ?? props.node?.position?.start?.line ?? code.length;
      const blockId = `${sourceId}:code:${language}:${offset}`;

      const fenced = /^(?:```|~~~)/.test(contentRef.current.slice(props.node?.position?.start?.offset || 0));
      if (looksInline(code) && !match && !fenced) {
        return (
          <FileCode code={code} sessionId={sessionId} onError={(error: unknown) => setLinkError(cleanIpcErrorMessage(error))}
            className={cn("rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.9em]", className)}
            {...props}
          >
            {children}
          </FileCode>
        );
      }

      if (!documentPath && language === 'moss-visualization') return <InlineVisualization code={code} sessionId={sessionId} />;

      const structured = renderStructuredCodeBlock({ code, language, blockId });
      if (structured) return structured;

      return <CodeViewer code={code} language={language} maxLines={24} showLineNumbers />;
    },
    pre: ({ children }) => <>{children}</>,
    a: ({ href, children, ...props }: any) => documentPath
      ? <DocumentLink path={documentPath} href={href} sessionId={sessionId}>{children}</DocumentLink>
      : <MarkdownLink href={href} sessionId={sessionId} validate={Boolean(props['data-file-reference'])} onError={error => setLinkError(cleanIpcErrorMessage(error))}>{children}</MarkdownLink>,
    table: ({ children, node }) => (
      <ScrollableBlock positionKey={documentPath ? `${sourceId}:table:${node?.position?.start.offset}` : undefined}
        aria-label="表格" className="markdown-table my-2.5 max-h-[min(65vh,620px)] overflow-auto rounded-md border border-border/70">
        <table className="min-w-full">{children}</table>
      </ScrollableBlock>
    ),
    th: ({ children, style }) => (
      <th style={style} className="sticky top-0 z-10 bg-muted text-left font-medium text-muted-foreground">
        {children}
      </th>
    ),
    td: ({ children, style }) => (
      <td style={style} className="border-t border-border/60 align-top">
        {typeof children === "string" && children.length > 22 ? <LongCell>{children}</LongCell> : children}
      </td>
    ),
    blockquote: ({ children }) => (
      <blockquote className="my-3 border-l-2 border-border pl-3 text-[0.93em] text-muted-foreground">
        {children}
      </blockquote>
    ),
    h1: ({ children }) => <h1 className={compact ? "mb-2 mt-1 text-base font-semibold" : "mb-4 mt-2 text-2xl font-semibold leading-tight"}>{children}</h1>,
    h2: ({ children }) => <h2 className={compact ? "mb-1.5 mt-4 text-sm font-semibold text-foreground" : "mb-3 mt-8 border-b border-border/70 pb-2 text-xl font-semibold"}>{children}</h2>,
    h3: ({ children }) => <h3 className={compact ? "mb-1 mt-3 text-xs font-semibold text-foreground" : "mb-2 mt-6 text-base font-semibold"}>{children}</h3>,
    p: ({ children, node }) => {
      const start = node?.position?.start.offset;
      const end = node?.position?.end.offset;
      if (!hit && start != null && end != null && contentRef.current.startsWith("$$", start)) {
        const raw = contentRef.current.slice(start, end);
        if (raw.length > 4 && raw.endsWith("$$")) return <DisplayMath raw={raw} />;
      }
      if (node?.children.every(n => n.type === "element" && n.tagName === "img" || n.type === "text" && !n.value.trim())) {
        return <div className="message-images">{children}</div>;
      }
      return (
        <p
          className={compact ? "my-1 whitespace-pre-wrap break-words leading-6" : chatDensity ? "my-2 whitespace-pre-wrap break-words" : "my-2 whitespace-pre-wrap break-words leading-7"}
          style={chatDensity ? { lineHeight: "var(--chat-line-height, 1.55)" } : undefined}
        >
          {hit ? children : React.Children.map(children, child => typeof child === "string" ? inlineMathText(child) : child)}
        </p>
      );
    },
    ul: ({ children }) => <ul className={compact ? "my-1 list-disc pl-4" : "my-3 list-disc pl-5"}>{children}</ul>,
    ol: ({ children }) => <ol className={compact ? "my-1 list-decimal pl-4" : "my-3 list-decimal pl-5"}>{children}</ol>,
    li: ({ children }) => (
      <li
        className={compact ? "my-0.5 break-words leading-6" : "my-1.5 break-words"}
        style={chatDensity ? { lineHeight: "var(--chat-line-height, 1.55)" } : undefined}
      >
        {children}
      </li>
    ),
    img: ({ src, alt }) => (
      <LocalImage
        src={typeof src === "string" ? (documentPath ? resolveDocumentHref(documentPath, src) : src) : ""}
        alt={alt}
        className="my-3 max-h-[420px] max-w-full rounded-2xl border border-border/60 object-contain"
      />
    ),
  }), [compact, chatDensity, sourceId, sessionId, documentPath, Boolean(hit)]);
  return (
    <div data-chat-content
      className={cn(
        "prose prose-sm min-w-0 max-w-none break-words dark:prose-invert [overflow-wrap:anywhere] [&_*]:max-w-full",
        variant === "document" && "prose-headings:scroll-mt-20 prose-pre:my-0",
      )}
      style={chatDensity ? {
        fontSize: "var(--chat-font-size, 14px)",
        lineHeight: "var(--chat-line-height, 1.55)",
      } : undefined}
    >
      <ReactMarkdown
        rehypePlugins={hit ? [[markSessionHit, hit]] : undefined}
        remarkPlugins={[remarkGfm, remarkFileReferences]}
        urlTransform={markdownUrlTransform}
        components={components}
      >
        {content}
      </ReactMarkdown>
      {linkError && <p role="alert" className="text-sm text-destructive">{linkError}</p>}
    </div>
  );
});
