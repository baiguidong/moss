"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";

export function ImageViewer({ filePath, alt, onReady, onError }: { filePath: string; alt: string; onReady?: () => void; onError?: (message: string) => void }) {
  const [imageSrc, setImageSrc] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    setImageSrc(null);
    setLoading(true);
    void window.agentDesktop.fs.getImageBase64(filePath).then((dataUrl) => {
      if (!cancelled) {
        setImageSrc(dataUrl);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) { setLoading(false); onError?.("图片加载失败"); }
    });
    return () => {
      cancelled = true;
    };
  }, [filePath, attempt]);

  return (
    <div className="flex h-full items-center justify-center overflow-auto bg-muted/50 p-2">
      {loading ? (
        <div className="text-sm text-muted-foreground">正在加载图片...</div>
      ) : imageSrc ? (
        <img onLoad={onReady} onError={() => { setImageSrc(null); onError?.("图片解码失败"); }} src={imageSrc} alt={alt} className="max-h-full max-w-full object-contain" />
      ) : (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
          图片无法显示，文件可能已损坏
          <button type="button" className="flex items-center gap-1 rounded px-2 py-1 text-primary hover:bg-muted"
            onClick={() => setAttempt(value => value + 1)}><RefreshCw size={14}/>重试</button>
        </div>
      )}
    </div>
  );
}
