"use client";

import * as React from "react";
import { Image as ImageIcon } from "lucide-react";

export function ImageViewer({ filePath, alt, onReady, onError }: { filePath: string; alt: string; onReady?: () => void; onError?: (message: string) => void }) {
  const [imageSrc, setImageSrc] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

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
  }, [filePath]);

  return (
    <div className="flex h-full items-center justify-center overflow-auto bg-muted/50 p-2">
      {loading ? (
        <div className="text-sm text-muted-foreground">正在加载图片...</div>
      ) : imageSrc ? (
        <img onLoad={onReady} onError={() => onError?.("图片加载失败")} src={imageSrc} alt={alt} className="max-h-full max-w-full object-contain" />
      ) : (
        <div className="flex h-full min-h-[240px] w-full items-center justify-center rounded-2xl border border-dashed border-border/70 bg-background/80 text-muted-foreground">
          <div className="flex items-center gap-2 text-sm">
            <ImageIcon className="h-4 w-4" />
            <span>图片加载失败</span>
          </div>
        </div>
      )}
    </div>
  );
}
