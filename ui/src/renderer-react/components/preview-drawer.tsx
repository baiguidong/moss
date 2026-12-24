import { usePreviewDocument } from '@/lib/use-preview-document';
"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { WindowToolbarContext } from "./window-chrome";
import { RecordViewer } from "./preview/viewers/RecordViewer";
import type { DocumentLocation } from "../../shared/document-location.mjs";
import {
  ExternalLink,
  Eye,
  History,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { PreviewHistoryTarget, PreviewSnapshotInfo, WorkspacePreviewData } from "@/types";
import { basename, formatFileSize } from "@/components/preview/viewers/utils";
import { previewHistoryIpc } from "@/ipc/previewHistory.ipc";
import { shellIpc } from "@/ipc/shell.ipc";
import { workspaceIpc } from "@/ipc/workspace.ipc";
import { MarkdownViewer } from "@/components/preview/viewers/MarkdownViewer";
import { HTMLViewer } from "@/components/preview/viewers/HTMLViewer";
import { VisualizationSurface } from './visualization/visualization-surface';
import { CodeViewer } from "@/components/preview/viewers/CodeViewer";
import { TextViewer } from "@/components/preview/viewers/TextViewer";
import { ImageViewer } from "@/components/preview/viewers/ImageViewer";
import { PDFViewer } from "@/components/preview/viewers/PDFViewer";
import { DocumentComparisonViewer } from "@/components/preview/viewers/DocumentComparisonViewer";
import { WordViewer } from "@/components/preview/viewers/WordViewer";
import { ExcelViewer } from "@/components/preview/viewers/ExcelViewer";
import { PPTViewer } from "@/components/preview/viewers/PPTViewer";
import { DiffViewer } from "@/components/preview/viewers/DiffViewer";
import { URLViewer } from "@/components/preview/viewers/URLViewer";
import { UnsupportedViewer } from "@/components/preview/viewers/UnsupportedViewer";
import { LazyOpenFileViewer } from "@/components/preview/viewers/LazyOpenFileViewer";

function buildHistoryTarget(file: WorkspacePreviewData): PreviewHistoryTarget {
  const metadata = ((file.metadata as Record<string, unknown> | undefined) || {}) as Record<string, unknown>;
  return {
    contentType: file.contentType,
    filePath: file.path.startsWith("preview:") ? undefined : file.path,
    workspace: file.path.startsWith("preview:") ? undefined : typeof metadata.workspace === "string" ? metadata.workspace : undefined,
    fileName: basename(file.path),
    title: file.relativePath,
    language: file.language,
  };
}

function canPersistPreview(file: WorkspacePreviewData): boolean {
  const metadata = getPreviewMetadata(file);
  return (
    Boolean(file.content) &&
    metadata.previewSaveable !== false &&
    (["markdown", "html", "text", "code", "diff", "url", "unsupported"].includes(file.contentType)
      || (file.contentType === "ofv" && metadata.ofvText === true))
  );
}

function canEditPreview(file: WorkspacePreviewData): boolean {
  const metadata = getPreviewMetadata(file);
  return (
    metadata.previewEditable !== false &&
    (["markdown", "html", "text", "code", "diff", "url", "unsupported"].includes(file.contentType)
      || (file.contentType === "ofv" && metadata.ofvText === true))
  );
}

type PreviewDrawerMetadata = Record<string, unknown> & {
  sessionId?: string;
  workspace?: string;
  originalContent?: string;
  dirty?: boolean;
  lastSavedAt?: number;
  autoSavedAt?: number;
  draftToken?: string;
  previewEditable?: boolean;
  previewSaveable?: boolean;
  previewReason?: string;
  localPreviewPath?: string;
  modifiedAt?: number;
  remote?: boolean;
  previewBaseUrl?: string;
  remoteContentUrl?: string;
  ofvText?: boolean;
  previewEngine?: string;
  previewFamily?: string;
  previewCapability?: "full" | "basic" | "structure";
};

function getPreviewMetadata(file: WorkspacePreviewData | null | undefined): PreviewDrawerMetadata {
  return ((file?.metadata as PreviewDrawerMetadata | undefined) || {}) as PreviewDrawerMetadata;
}

function isDirtyPreview(file: WorkspacePreviewData | null | undefined): boolean {
  return Boolean(getPreviewMetadata(file).dirty);
}

function canSavePreview(file: WorkspacePreviewData | null | undefined): boolean {
  if (!file || file.path.startsWith("preview:")) return false;
  if (!canEditPreview(file)) return false;
  const metadata = getPreviewMetadata(file);
  return typeof metadata.sessionId === "string" && metadata.sessionId.length > 0;
}

function buildDirtyMetadata(file: WorkspacePreviewData, content: string): PreviewDrawerMetadata {
  const metadata = getPreviewMetadata(file);
  const originalContent = typeof metadata.originalContent === "string" ? metadata.originalContent : "";
  return {
    ...metadata,
    originalContent,
    dirty: content !== originalContent,
    draftToken: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  };
}

export function PreviewViewer({ file, toolbarContainer, toolbarMenuItems, downloadMenuItems, onDownload, downloadDisabled, onReady, onError }: { file: WorkspacePreviewData; toolbarContainer?: HTMLElement | null; toolbarMenuItems?: React.ReactNode; downloadMenuItems?: React.ReactNode; onDownload?: () => void; downloadDisabled?: boolean; onReady?: () => void; onError?: (message: string) => void }) {
  React.useEffect(() => {
    if (['text', 'code', 'markdown', 'diff'].includes(file.contentType)) onReady?.();
    if (file.contentType === 'unsupported') onError?.('暂不支持该文件格式');
  }, [file.contentType, file.content, onReady, onError]);
  const metadata = getPreviewMetadata(file);
  const previewPath = typeof metadata.localPreviewPath === "string" && metadata.localPreviewPath
    ? metadata.localPreviewPath
    : file.path;
  const fileVersion = typeof metadata.modifiedAt === "number" ? metadata.modifiedAt : undefined;
  const annotation = { artifactId: typeof metadata.artifactId === 'string' ? metadata.artifactId : undefined, revision: typeof metadata.presentationRevision === 'string' ? metadata.presentationRevision : undefined, resourceUri: typeof metadata.resourceUri === 'string' ? metadata.resourceUri : undefined, sessionId: metadata.sessionId, documentLocation: metadata.documentLocation as DocumentLocation | undefined, locationRequest: typeof metadata.locationRequest === 'number' ? metadata.locationRequest : undefined };
  if (metadata.documentComparison) return <DocumentComparisonViewer content={file.content} sessionId={metadata.sessionId} onReady={onReady} onError={onError} />;
  if (!file.content && !file.truncated && (["text", "code", "markdown"].includes(file.contentType)
    || (file.contentType === "ofv" && metadata.ofvText && !metadata.remote))) {
    return <div role="status" className="grid h-full place-items-center text-sm text-muted-foreground">空文件 · 0 B</div>;
  }
  switch (file.contentType) {
    case "image":
      return <ImageViewer onReady={onReady} onError={onError} filePath={previewPath} alt={file.relativePath} />;
    case "pdf":
      return <PDFViewer {...annotation} toolbarContainer={toolbarContainer} fileVersion={fileVersion} onReady={onReady} onError={onError} filePath={previewPath} title={file.relativePath} />;
    case "markdown":
      return <MarkdownViewer filePath={file.path} sessionId={metadata.sessionId} content={file.content} />;
    case "html":
      if (file.truncated) return <UnsupportedViewer title="HTML 内容不完整" description="预览已截断，请从文件菜单打开或下载原文件。" />;
      if (metadata.interactiveVisualization && typeof metadata.resourceUri === 'string') return <VisualizationSurface content={file.content} resourceUri={metadata.resourceUri} sessionId={typeof metadata.sessionId === 'string' ? metadata.sessionId : undefined} title={file.relativePath} panel toolbarContainer={toolbarContainer} onReady={onReady} onError={onError} />;
      return <HTMLViewer key={file.path} viewKey={JSON.stringify([metadata.sessionId, metadata.artifactId, file.path, fileVersion, metadata.presentationRevision])}
        toolbarContainer={toolbarContainer} onReady={onReady} content={file.content} filePath={file.path} baseUrl={metadata.previewBaseUrl} />;
    case "word":
      return <WordViewer previewPdfPath={typeof metadata.officePreviewPdfPath === 'string' ? metadata.officePreviewPdfPath : undefined} {...annotation} onReady={onReady} onError={onError} filePath={previewPath} fileVersion={fileVersion} toolbarContainer={toolbarContainer} toolbarMenuItems={toolbarMenuItems} downloadMenuItems={downloadMenuItems} onDownload={onDownload} downloadDisabled={downloadDisabled} />;
    case "excel":
      return <ExcelViewer previewPdfPath={typeof metadata.officePreviewPdfPath === 'string' ? metadata.officePreviewPdfPath : undefined} {...annotation} onReady={onReady} onError={onError} filePath={previewPath} fileVersion={fileVersion} toolbarContainer={toolbarContainer} toolbarMenuItems={toolbarMenuItems} downloadMenuItems={downloadMenuItems} onDownload={onDownload} downloadDisabled={downloadDisabled} />;
    case "ppt":
      return <PPTViewer previewPdfPath={typeof metadata.officePreviewPdfPath === 'string' ? metadata.officePreviewPdfPath : undefined} {...annotation} onReady={onReady} onError={onError} filePath={previewPath} fileVersion={fileVersion} toolbarContainer={toolbarContainer} toolbarMenuItems={toolbarMenuItems} downloadMenuItems={downloadMenuItems} onDownload={onDownload} downloadDisabled={downloadDisabled} presentation />;
    case "diff":
      return <DiffViewer content={file.content} />;
    case "url":
      return <URLViewer onReady={onReady} url={file.content} />;
    case "code":
      return <CodeViewer content={file.content} language={file.language} line={Number(metadata.line) || undefined} column={Number(metadata.column) || undefined} />;
    case "text":
      if (!file.truncated && /\.(ics|jsonl|ndjson)$/i.test(file.path)) {
        return <RecordViewer key={file.path} content={file.content} calendar={/\.ics$/i.test(file.path)} toolbar={toolbarContainer} />;
      }
      return <TextViewer content={file.content} />;
    case "ofv":
      return (
        <LazyOpenFileViewer onReady={onReady} onError={onError}
          filePath={previewPath}
          fileName={file.relativePath || basename(previewPath)}
          mimeType={file.mimeType}
          rootPath={typeof metadata.workspace === "string" ? metadata.workspace : undefined}
          capability={metadata.previewCapability}
          content={metadata.ofvText === true && !file.truncated && metadata.remote !== true ? file.content : undefined}
        />
      );
    case "unsupported":
      return <UnsupportedViewer title="暂不支持预览" description={file.content || "当前文件类型无法在应用内展示。"} />;
    default:
      return <TextViewer content={file.content} />;
  }
}

export function PreviewDrawer({
  otherOpenPaths = [],
  visible,
  tabs,
  activePath,
  onActivate,
  onUpdateTab,
  onCloseTab,
  onCloseOthers,
  onCloseAll,
  onCloseDrawer,
  workspacePath,
  readingKey,
  standalone = false,
  navigation,
  headerStatus,
  headerActions,
  onPopout,
  onReady,
  onError,
}: {
  otherOpenPaths?: string[];
  visible: boolean;
  tabs: WorkspacePreviewData[];
  activePath: string | null;
  onActivate: (path: string) => void;
  onUpdateTab: (path: string, patch: Partial<WorkspacePreviewData>) => void;
  onCloseTab: (path: string) => void;
  onCloseOthers: (path: string) => void;
  onCloseAll: () => void;
  onCloseDrawer: () => void;
  workspacePath?: string;
  readingKey?: string;
  standalone?: boolean;
  navigation?: React.ReactNode;
  headerStatus?: React.ReactNode;
  headerActions?: React.ReactNode;
  onPopout?: () => void;
  onReady?: () => void;
  onError?: (message: string) => void;
}) {
  const rawActiveFile = React.useMemo(
    () => tabs.find((entry) => entry.path === activePath) || tabs[0] || null,
    [tabs, activePath]
  );
  const document = usePreviewDocument(rawActiveFile, onUpdateTab);
  const activeFile = document.file;
  const { fileActions } = React.useContext(WindowToolbarContext);
  const editorReport = JSON.stringify(visible ? [
    ...tabs.flatMap(tab => {
      const item = tab.path === activeFile?.path ? activeFile : tab;
      const metadata = getPreviewMetadata(item);
      return metadata.sessionId && !metadata.remote && !metadata.resourceUri && !item.path.startsWith('preview:')
        ? [{sessionId:metadata.sessionId, path:item.path, visible:item.path === activeFile?.path, unsaved:!!metadata.dirty, diff:item.contentType === 'diff'}] : [];
    }),
    ...otherOpenPaths.map(path => ({sessionId:activeFile?.metadata?.sessionId, path, visible:false})),
  ] : []);
  React.useEffect(() => {
    if (window.mossWeb) return;
    void window.agentDesktop.ipcInvoke('preview:report-editors', JSON.parse(editorReport)).catch(() => {});
  }, [editorReport]);
  React.useEffect(() => () => {
    if (!window.mossWeb) void window.agentDesktop.ipcInvoke('preview:report-editors', []).catch(() => {});
  }, []);
  const compactOffice = !!activeFile && !getPreviewMetadata(activeFile).documentComparison && ['excel', 'word', 'ppt'].includes(activeFile.contentType);
  const updateTab = document.update;
  const [historyItems, setHistoryItems] = React.useState<PreviewSnapshotInfo[]>([]);
  const [historyBusy, setHistoryBusy] = React.useState(false);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);
  const position = React.useMemo(() => {
    if (!readingKey) return;
    try { return JSON.parse(sessionStorage.getItem(readingKey) || '{}') as {
      editing?: boolean; start?: number; end?: number; top?: number; left?: number;
    }; } catch { return {}; }
  }, [readingKey]);
  const [editMode, setEditMode] = React.useState(Boolean(position?.editing));
  const viewer = React.useRef<HTMLDivElement>(null);
  const [saveBusy, setSaveBusy] = React.useState(false);
  const [viewerToolbarContainer, setViewerToolbarContainer] = React.useState<HTMLDivElement | null>(null);
  const activeTabRef = React.useRef<HTMLButtonElement | null>(null);
  const autoSavedContentRef = React.useRef<Map<string, string>>(new Map());
  const historyTarget = React.useMemo(
    () => (activeFile ? buildHistoryTarget(activeFile) : null),
    [activeFile]
  );
  const persistable = Boolean(activeFile && canPersistPreview(activeFile));
  const editable = Boolean(activeFile && canEditPreview(activeFile));
  const saveable = Boolean(activeFile && canSavePreview(activeFile));
  const dirtyTabs = React.useMemo(() => tabs.filter((tab) => isDirtyPreview(tab)), [tabs]);
  const activeMetadata = getPreviewMetadata(activeFile);
  const activeDirty = isDirtyPreview(activeFile);
  const externalOpenPath = typeof activeMetadata.localPreviewPath === "string" && activeMetadata.localPreviewPath
    ? activeMetadata.localPreviewPath
    : activeMetadata.remote
      ? null
      : activeFile?.path || null;

  React.useEffect(() => {
    if (!activeFile || !activePath) return;
    if (activeFile.path !== activePath) {
      onActivate(activeFile.path);
    }
  }, [activeFile, activePath, onActivate]);

  React.useEffect(() => {
    if (!historyTarget || !persistable) {
      setHistoryItems([]);
      return;
    }
    let cancelled = false;
    setHistoryBusy(true);
    void previewHistoryIpc.list({ target: historyTarget })
      .then((items) => {
        if (!cancelled) setHistoryItems(items);
      })
      .catch(() => {
        if (!cancelled) setHistoryItems([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [historyTarget, persistable, activeFile?.path, activeFile?.content]);

  React.useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(null), 2200);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

  React.useEffect(() => {
    setEditMode(Boolean(position?.editing));
  }, [activeFile?.path, position]);
  React.useLayoutEffect(() => {
    const container = viewer.current;
    if (!container || !readingKey || !position || (editMode && !editable)) return;
    const editor = container.querySelector('textarea');
    const scroller = editor || container.querySelector<HTMLElement>('[data-markdown-viewer] [data-scroll-area-viewport]')
      || [...container.querySelectorAll<HTMLElement>('*')].find(el => el.scrollHeight > el.clientHeight && /scroll|auto/.test(getComputedStyle(el).overflowY));
    if (editor && position.start !== undefined) editor.setSelectionRange(position.start, position.end ?? position.start);
    if (scroller) scroller.scrollTo(position.left || 0, position.top || 0);
    const remember = () => {
      try {
        sessionStorage.setItem(readingKey, JSON.stringify({ editing:editMode, start:editor?.selectionStart, end:editor?.selectionEnd,
          top:scroller?.scrollTop, left:scroller?.scrollLeft }));
      } catch { /* Private browsing may disable storage. */ }
    };
    window.addEventListener('pagehide', remember);
    return () => { remember(); window.removeEventListener('pagehide', remember); };
  }, [readingKey, position, editMode, editable]);

  React.useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeFile?.path, tabs.length]);

  React.useEffect(() => {
    if (!activeFile || !persistable) return;
    const draftToken = activeMetadata.draftToken;
    if (!draftToken) return;
    const timer = window.setTimeout(() => {
      const lastSaved = autoSavedContentRef.current.get(activeFile.path);
      if (lastSaved === activeFile.content) return;
      void previewHistoryIpc.save({
        target: buildHistoryTarget(activeFile),
        content: activeFile.content,
      }).then((snapshot) => {
        autoSavedContentRef.current.set(activeFile.path, activeFile.content);
        setHistoryItems((prev) => [snapshot, ...prev.filter((entry) => entry.id !== snapshot.id)].slice(0, 12));
        updateTab(activeFile.path, {
          metadata: {
            ...activeMetadata,
            autoSavedAt: Date.now(),
          },
        });
      }).catch(() => undefined);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [activeFile, activeMetadata, persistable, onUpdateTab]);

  React.useEffect(() => {
    if (!editMode || !activeFile || !saveable) return;
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      void handleSaveToWorkspace();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editMode, activeFile, saveable]);

  if (!visible || !activeFile) return null;

  const isVirtualPreview = activeFile.path.startsWith("preview:");
  const downloadablePath = !isVirtualPreview ? externalOpenPath : null;

  const confirmDiscard = (targets: WorkspacePreviewData[], message: string) => {
    if (targets.length === 0) return true;
    return window.confirm(message);
  };

  const handleOpenInSystem = async () => {
    try {
      if (activeFile.contentType === "url") {
        await shellIpc.openExternal(activeFile.content);
      } else if (!isVirtualPreview && externalOpenPath) {
        await shellIpc.openFile(externalOpenPath);
      } else {
        return;
      }
      setActionNotice("已打开外部预览。");
    } catch {
      setActionNotice("外部打开失败。");
    }
  };

  const handleDownload = async () => {
    if (!downloadablePath) {
      setActionNotice("当前文件没有可保存的本地原件。");
      return;
    }
    try {
      const result = await shellIpc.saveFile({
        sourcePath: downloadablePath,
        defaultPath: basename(activeFile.relativePath || activeFile.path),
      });
      if (result.ok) setActionNotice("文件已另存为。");
      else if (!result.canceled) setActionNotice(result.error || "另存为失败。");
    } catch (error) {
      setActionNotice(error instanceof Error ? error.message : "另存为失败。");
    }
  };

  const handleSaveSnapshot = async () => {
    if (!persistable || !historyTarget) return;
    try {
      const payloadContent = activeFile.contentType === "url" ? activeFile.content : activeFile.content;
      const snapshot = await previewHistoryIpc.save({
        target: historyTarget,
        content: payloadContent,
      });
      autoSavedContentRef.current.set(activeFile.path, payloadContent);
      setHistoryItems((prev) => [snapshot, ...prev.filter((entry) => entry.id !== snapshot.id)]);
      setActionNotice("已保存快照。");
    } catch {
      setActionNotice("保存快照失败。");
    }
  };

  const handleLoadSnapshot = async (snapshotId: string) => {
    if (!historyTarget) return;
    try {
      const result = await previewHistoryIpc.getContent({
        target: historyTarget,
        snapshotId,
      });
      if (!result) {
        setActionNotice("历史快照不存在。");
        return;
      }
      updateTab(activeFile.path, {
        content: result.content,
        contentType: activeFile.contentType,
        truncated: false,
        metadata: {
          ...buildDirtyMetadata(activeFile, result.content),
          draftToken: undefined,
        },
      });
      autoSavedContentRef.current.set(activeFile.path, result.content);
      setActionNotice("已载入历史快照。");
    } catch {
      setActionNotice("载入快照失败。");
    }
  };

  const handleEditorChange = (nextValue: string) => {
    updateTab(activeFile.path, {
      content: nextValue,
      truncated: false,
      metadata: buildDirtyMetadata(activeFile, nextValue),
    });
  };

  const [disk, setDisk] = React.useState<string | null>(null);
  const compareDisk = async () => {
    if (!activeFile || !document.save || !activeMetadata.sessionId) return;
    const next = await window.agentDesktop.readWorkspaceFile({sessionId: String(activeMetadata.sessionId), filePath:workspacePath || activeFile.path});
    if (!next.truncated) setDisk(next.content);
  };
  const handleSaveToWorkspace = async () => {
    if (!saveable) return;
    const sessionId = activeMetadata.sessionId;
    if (typeof sessionId !== "string" || !sessionId) return;
    setSaveBusy(true);
    try {
      if (document.save) { await document.save(); setActionNotice("已保存到工作区文件。"); return; }
      const saved = await workspaceIpc.writeFile({
        sessionId,
        filePath: activeFile.path,
        content: activeFile.content,
      });
      const nextOriginalContent = canEditPreview(saved) ? saved.content : activeFile.content;
      updateTab(activeFile.path, {
        ...saved,
        content: activeFile.content,
        truncated: false,
        metadata: {
          ...(saved.metadata || {}),
          ...activeMetadata,
          originalContent: nextOriginalContent,
          dirty: false,
          draftToken: undefined,
          lastSavedAt: Date.now(),
        },
      });
      autoSavedContentRef.current.set(activeFile.path, activeFile.content);
      setActionNotice("已保存到工作区文件。");
    } catch (error) {
      if (error instanceof Error && error.message.includes('外部修改')) {
        await compareDisk().catch(reason => setActionNotice(String(reason)));
      } else setActionNotice(error instanceof Error ? error.message : "保存失败。");
    } finally {
      setSaveBusy(false);
    }
  };

  const handleRevertChanges = () => {
    const originalContent = typeof activeMetadata.originalContent === "string" ? activeMetadata.originalContent : "";
    if (!activeDirty) return;
    if (!window.confirm("放弃当前未保存修改并恢复到上次保存内容？")) return;
    updateTab(activeFile.path, {
      content: originalContent,
      truncated: false,
      metadata: {
        ...activeMetadata,
        dirty: false,
        draftToken: undefined,
      },
    });
    setActionNotice("已恢复到上次保存内容。");
  };

  const handleCloseTabWithConfirm = (path: string) => {
    const target = tabs.find((tab) => tab.path === path);
    if (!target) return;
    if (!confirmDiscard(isDirtyPreview(target) ? [target] : [], "当前文件有未保存修改，确认关闭？")) return;
    onCloseTab(path);
  };

  const handleCloseOthersWithConfirm = (path: string) => {
    const targets = tabs.filter((tab) => tab.path !== path && isDirtyPreview(tab));
    if (!confirmDiscard(targets, `有 ${targets.length} 个其他预览存在未保存修改，确认关闭？`)) return;
    onCloseOthers(path);
  };

  const handleCloseAllWithConfirm = () => {
    if (!confirmDiscard(dirtyTabs, `有 ${dirtyTabs.length} 个预览存在未保存修改，确认全部关闭？`)) return;
    onCloseAll();
  };

  const handleCloseDrawerWithConfirm = () => {
    const targetName = navigation ? "当前内容" : standalone ? "预览窗口" : "预览抽屉";
    if (!confirmDiscard(dirtyTabs, `有 ${dirtyTabs.length} 个预览存在未保存修改，确认关闭${targetName}？`)) return;
    onCloseDrawer();
  };

  const embedded = Boolean(navigation) && !window.document.documentElement.classList.contains('moss-mobile');
  const actions = (
      <div data-preview-header-row="actions" className={cn("flex h-9 min-w-0 items-center gap-0.5", !fileActions && "shrink-0 border-b px-2")}>
        <div className="min-w-0 flex-1 empty:hidden">{navigation}</div>
        {headerStatus}{headerActions}
        <div data-office-toolbar={compactOffice || undefined} ref={setViewerToolbarContainer} className="flex min-w-0 items-center gap-1 overflow-x-auto empty:hidden"/>
        {editable && editMode && <Button variant="ghost" size="icon-sm" className="size-7 shrink-0"
          title="查看" aria-label="查看" onClick={() => setEditMode(false)}>
          <Eye size={15}/>
        </Button>}
        {activeDirty && (editable || persistable) && <Button variant="default" size="icon-sm" className="size-7 shrink-0"
          title="保存" aria-label="保存" disabled={!saveable || !activeDirty || saveBusy}
          onClick={() => void handleSaveToWorkspace()}><Save size={15}/></Button>}
        {!compactOffice && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" title="文件操作" aria-label="文件操作" className="size-7 shrink-0"><MoreHorizontal size={15}/></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[70vh] overflow-auto">
            {document.readOnly ? <><DropdownMenuLabel>只读 · 其他视图正在编辑</DropdownMenuLabel><DropdownMenuItem onSelect={() => void document.takeOwnership()}>在此编辑</DropdownMenuItem></>
              : editable && !editMode && <DropdownMenuItem onSelect={() => setEditMode(true)}><Pencil size={15}/>编辑</DropdownMenuItem>}
            <DropdownMenuItem disabled={activeFile.contentType !== 'url' && (isVirtualPreview || !externalOpenPath)}
              onSelect={() => void handleOpenInSystem()}>用系统应用打开</DropdownMenuItem>
            {externalOpenPath && <DropdownMenuItem onSelect={() => void navigator.clipboard.writeText(externalOpenPath).catch(() => setActionNotice('复制失败。'))}>复制路径</DropdownMenuItem>}
            {downloadablePath && <DropdownMenuItem onSelect={() => void handleDownload()}>下载</DropdownMenuItem>}
            {activeDirty && document.save && <DropdownMenuItem onSelect={() => void compareDisk().catch(reason => setActionNotice(String(reason)))}>查看差异</DropdownMenuItem>}
            {activeDirty && <DropdownMenuItem onSelect={handleRevertChanges}>撤销修改</DropdownMenuItem>}
            {persistable && <DropdownMenuItem onSelect={() => void handleSaveSnapshot()}>保存快照</DropdownMenuItem>}
            {persistable && historyItems.length > 0 && <><DropdownMenuSeparator/><DropdownMenuLabel>历史快照</DropdownMenuLabel>
              {historyItems.slice(0,12).map(item => <DropdownMenuItem key={item.id} onSelect={() => void handleLoadSnapshot(item.id)}>
                {new Date(item.createdAt).toLocaleString()}
              </DropdownMenuItem>)}</>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
  );
  return (
    <div className={cn("relative flex h-full min-h-0 flex-col bg-background", standalone ? "" : "border-r border-border/70")}>
      {embedded ? (fileActions ? createPortal(actions, fileActions) : actions) : <div data-preview-header-row="tabs" className="office-preview-header flex h-10 min-w-0 shrink-0 items-center border-b border-border/70 bg-background/72">
        {navigation ? <div className="flex min-w-0 flex-1 items-center pl-2 pr-1">
          {activeDirty && <span className="shrink-0 text-xs text-primary" aria-label="未保存修改" title="未保存修改">*</span>}
          <div className="min-w-0 flex-1">{navigation}</div>
        </div> : <>
        <div aria-label="预览标签" className={cn("min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]", compactOffice && tabs.length === 1 && "overflow-hidden")}>
          <div className={cn("flex min-w-full items-center gap-1.5 px-2", compactOffice && tabs.length === 1 ? "w-full" : "w-max")}>
            {tabs.map((tab) => (
              <button
                key={tab.path}
                ref={tab.path === activeFile.path ? activeTabRef : null}
                type="button"
                onClick={() => onActivate(tab.path)}
                title={tab.relativePath || tab.path}
                className={cn(
                  "group flex h-7 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 text-xs transition-colors",
                  tab.path === activeFile.path
                    ? "border-primary/60 bg-primary/10 text-primary"
                    : "border-border/70 bg-background/70 text-muted-foreground hover:text-foreground",
                  compactOffice && tabs.length === 1 && "min-w-0 max-w-full shrink border-transparent bg-transparent text-foreground",
                )}
              >
                <span className={compactOffice ? "truncate" : undefined}>
                  {isDirtyPreview(tab)
                    ? `*${basename(tab.relativePath || tab.path)}`
                    : basename(tab.relativePath || tab.path)}
                </span>
                {!compactOffice && <span
                  onClick={(event) => {
                    event.stopPropagation();
                    handleCloseTabWithConfirm(tab.path);
                  }}
                  className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                  title="关闭标签"
                >
                  <X className="h-3 w-3" />
                </span>}
              </button>
            ))}
          </div>
        </div>
        {!compactOffice && <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="mr-1 h-7 w-7 shrink-0 rounded-md" title="标签操作">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>标签操作</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => handleCloseTabWithConfirm(activeFile.path)}>关闭当前</DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleCloseOthersWithConfirm(activeFile.path)}>关闭其他</DropdownMenuItem>
            <DropdownMenuItem onClick={handleCloseAllWithConfirm}>关闭全部</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
        </>}
        {headerStatus}
        {headerActions}
        {compactOffice ? <div ref={setViewerToolbarContainer} data-office-toolbar className="flex shrink-0 items-center gap-1 pr-2" /> : <>
        {activeMetadata.interactiveVisualization === true && <div ref={setViewerToolbarContainer} className="mr-1 flex shrink-0 empty:hidden" />}
        {onPopout && <Button variant="ghost" size="icon-sm" className="mr-1 h-7 w-7 shrink-0 rounded-md" title="在独立窗口打开" aria-label="在独立窗口打开" onClick={onPopout}><ExternalLink className="h-3.5 w-3.5" /></Button>}
        <Button
          variant="ghost"
          size="icon-sm"
          className="mr-2 h-7 w-7 shrink-0 rounded-md"
          onClick={handleCloseDrawerWithConfirm}
          title={navigation ? "关闭当前内容" : standalone ? "关闭预览窗口" : "关闭预览"}
          aria-label={navigation ? "关闭当前内容" : standalone ? "关闭预览窗口" : "关闭预览"}
        >
          <X className="h-4 w-4" />
        </Button></>}
      </div>}

      {!embedded && !compactOffice && !activeMetadata.interactiveVisualization && <div data-preview-header-row="actions" className="flex h-9 shrink-0 items-center border-b border-border/70 bg-background/55">
        <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
          <div className="flex w-max items-center gap-1 px-2">
            <div ref={setViewerToolbarContainer} className="flex shrink-0 items-center gap-1 empty:hidden" />
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-md px-2 text-xs"
              onClick={() => void handleOpenInSystem()}
              disabled={activeFile.contentType !== "url" && (isVirtualPreview || !externalOpenPath)}
              title={activeFile.contentType === "url" ? "在浏览器中打开" : "用系统应用打开"}
              aria-label={activeFile.contentType === "url" ? "在浏览器中打开" : "用系统应用打开"}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              打开
            </Button>
            {(editable || persistable) && <>
            <Button
              variant={activeDirty ? "default" : "ghost"}
              size="sm"
              className="h-7 rounded-md px-2 text-xs"
              onClick={() => void handleSaveToWorkspace()}
              disabled={!saveable || !activeDirty || saveBusy}
            >
              <Save className="h-3.5 w-3.5" />
              保存
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-md px-2 text-xs"
              onClick={() => void handleSaveSnapshot()}
              disabled={!persistable}
            >
              <Save className="h-3.5 w-3.5" />
              快照
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-md px-2 text-xs"
              onClick={handleRevertChanges}
              disabled={!activeDirty}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              撤销
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-md px-2 text-xs"
              onClick={() => setEditMode((current) => !current)}
              disabled={!editable}
            >
              {editMode ? <Eye className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
              {editMode ? "查看" : "编辑"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-7 rounded-md px-2 text-xs" disabled={!persistable}>
                  <History className="h-3.5 w-3.5" />
                  历史
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72">
                <DropdownMenuLabel>预览历史</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {historyBusy ? (
                  <DropdownMenuItem disabled>正在加载...</DropdownMenuItem>
                ) : historyItems.length === 0 ? (
                  <DropdownMenuItem disabled>暂无历史快照</DropdownMenuItem>
                ) : (
                  historyItems.slice(0, 12).map((item) => (
                    <DropdownMenuItem key={item.id} onClick={() => void handleLoadSnapshot(item.id)}>
                      <div className="min-w-0">
                        <div className="truncate">{new Date(item.createdAt).toLocaleString()}</div>
                        <div className="truncate text-xs text-muted-foreground">{formatFileSize(item.size)}</div>
                      </div>
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            </>}
          </div>
        </div>
      </div>}

      {disk !== null && <section aria-label="文件版本冲突" className="shrink-0 border-b bg-muted/30 p-3 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <label>磁盘版本<textarea readOnly className="mt-1 h-28 w-full border bg-background p-1 font-mono" value={disk}/></label>
          <label>当前草稿<textarea readOnly className="mt-1 h-28 w-full border bg-background p-1 font-mono" value={activeFile.content}/></label>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['reload','keep'] as const).map(choice => <Button key={choice} variant="ghost" size="sm" onClick={() => {
            void document.resolveConflict(choice, disk).then(() => { setDisk(null); setActionNotice(''); })
              .catch(reason => { setActionNotice(String(reason)); void compareDisk().catch(() => {}); });
          }}>{choice === 'reload' ? '加载新版本' : '保留当前修改'}</Button>)}
          <Button variant="ghost" size="sm" onClick={() => setDisk(null)}>取消</Button>
        </div>
      </section>}
      {document.recovery && <details className="border-b p-3 text-xs" open><summary>恢复未同步草稿</summary><div className="grid grid-cols-2 gap-2 py-2"><label>当前 Host 草稿<textarea readOnly className="h-32 w-full border bg-background" value={document.recovery.host} /></label><label>本页未同步草稿<textarea readOnly className="h-32 w-full border bg-background" value={document.recovery.local} /></label></div><button disabled={!!document.readOnly} className="mr-3 underline" onClick={document.restoreRecovery}>使用本页草稿继续编辑</button><button className="underline" onClick={document.dismissRecovery}>保留副本并关闭比较</button></details>}
      {document.notice || (!embedded && document.readOnly) ? <div role="status" className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground"><span>{document.notice || "此文件正在其他视图中编辑。"}</span>{document.readOnly ? <button className="ml-auto shrink-0 underline" onClick={() => void document.takeOwnership()}>在此编辑</button> : null}</div> : null}
      {actionNotice ? (
        <div className="pointer-events-none absolute right-3 top-[84px] z-30 rounded-md border border-border/70 bg-popover/95 px-3 py-1.5 text-xs text-popover-foreground shadow-lg backdrop-blur">
          {actionNotice}
        </div>
      ) : null}

      <div ref={viewer} className="min-h-0 flex-1">
        {editMode && editable ? (
          <div className="h-full p-3">
            <Textarea
              disabled={saveBusy}
              value={activeFile.content}
              onChange={(event) => handleEditorChange(event.target.value)}
              className="h-full min-h-full resize-none rounded-[22px] border-border/70 bg-background/90 px-4 py-3 font-mono text-sm leading-6"
            />
          </div>
        ) : (
          <PreviewViewer onReady={onReady} onError={onError} file={activeFile} toolbarContainer={viewerToolbarContainer} onDownload={compactOffice ? () => void handleDownload() : undefined} downloadDisabled={!downloadablePath} downloadMenuItems={compactOffice ? <>
            <DropdownMenuItem onSelect={() => void handleOpenInSystem()} disabled={isVirtualPreview || !externalOpenPath}><ExternalLink className="h-3.5 w-3.5" />用系统应用打开</DropdownMenuItem>
            <DropdownMenuItem disabled={!externalOpenPath} onSelect={() => void shellIpc.showItemInFolder(externalOpenPath!).catch(() => setActionNotice("无法显示文件位置。"))}>在文件夹中显示</DropdownMenuItem>
          </> : undefined} toolbarMenuItems={compactOffice ? <>
            {onPopout && <DropdownMenuItem onSelect={onPopout}><ExternalLink className="h-3.5 w-3.5" />在独立窗口打开</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={handleCloseDrawerWithConfirm}><X className="h-3.5 w-3.5" />{navigation ? '关闭当前内容' : standalone ? '关闭预览窗口' : '关闭预览'}</DropdownMenuItem>
            {!navigation && tabs.length > 1 && <>
              <DropdownMenuItem onSelect={() => handleCloseTabWithConfirm(activeFile.path)}>关闭当前标签</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => handleCloseOthersWithConfirm(activeFile.path)}>关闭其他标签</DropdownMenuItem>
              <DropdownMenuItem onSelect={handleCloseAllWithConfirm}>关闭全部标签</DropdownMenuItem>
            </>}
          </> : undefined} />
        )}
      </div>
    </div>
  );
}
