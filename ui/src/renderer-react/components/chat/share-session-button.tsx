import * as React from "react";
import { Check, Copy, ExternalLink, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyToClipboard } from "@/components/chat/clipboard";

export function ShareSessionButton({
  onShare,
  disabled = false,
}: {
  onShare: () => Promise<string>;
  disabled?: boolean;
}) {
  const [busy, setBusy] = React.useState(false);
  const [url, setUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const share = async () => {
    setBusy(true);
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
    <div className="relative">
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7 text-muted-foreground"
              onClick={() => void share()}
              disabled={disabled || busy}
              aria-label="分享会话"
              aria-busy={busy}
            >
              {busy ? <Share2 className="size-3.5 animate-pulse" /> : <Share2 className="size-3.5" />}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>分享会话</TooltipContent>
      </Tooltip>
      {(url || error) && (
        <div className="absolute bottom-9 left-0 z-50 w-80 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg">
          {error ? <p className="text-xs text-destructive">{error}</p> : (
            <>
              <p className="mb-2 text-xs font-medium">会话分享链接已生成</p>
              <input readOnly value={url || ""} onFocus={event => event.currentTarget.select()} className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs" aria-label="分享链接" />
              <div className="mt-2 flex justify-end gap-1">
                <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void copy()}>
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "已复制" : "复制链接"}
                </Button>
                {!window.mossWeb && (
                  <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => url && void window.agentDesktop.shell.openExternal(url)}>
                    <ExternalLink className="size-3" /> 打开
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
