import * as React from "react";
import { Check, Copy, ExternalLink, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyToClipboard } from "@/components/chat/clipboard";

export function ShareSessionButton({
  onShare,
  disabled = false,
}: {
  onShare: () => Promise<string>;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [url, setUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const share = async () => {
    setBusy(true);
    setUrl(null);
    setCopied(false);
    setError(null);
    try {
      setUrl(await onShare());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "创建分享失败");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!url || !(await copyToClipboard(url))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <Popover open={open} onOpenChange={nextOpen => {
      setOpen(nextOpen);
      if (nextOpen && !busy) void share();
    }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7 text-muted-foreground"
              disabled={disabled}
              aria-label="分享会话"
              aria-busy={busy}
            >
              {busy ? <Share2 className="size-3.5 animate-pulse" /> : <Share2 className="size-3.5" />}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>分享会话</TooltipContent>
      </Tooltip>
      <PopoverContent side="top" align="start" collisionPadding={8} aria-label="分享会话" className="w-80 max-w-[calc(100vw-1rem)]">
        <div className="flex items-start justify-between gap-2">
          {error !== null
            ? <p role="alert" className="break-words text-xs text-destructive">{error}</p>
            : <p role="status" className="text-xs font-medium">{busy ? "正在生成分享链接…" : "会话分享链接已生成"}</p>}
          <Button variant="ghost" size="icon-sm" className="-mr-1 -mt-1 size-6" aria-label="关闭分享弹框" onClick={() => setOpen(false)}>
            <X className="size-3.5" />
          </Button>
        </div>
        {url && (
          <>
            <input readOnly value={url} onFocus={event => event.currentTarget.select()} className="mt-2 h-8 w-full rounded-md border border-border bg-background px-2 text-xs" aria-label="分享链接" />
            <div className="mt-2 flex justify-end gap-1">
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void copy()}>
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "已复制" : "复制链接"}
              </Button>
              {!window.mossWeb && (
                <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void window.agentDesktop.shell.openExternal(url)}>
                  <ExternalLink className="size-3" /> 打开
                </Button>
              )}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
