"use client";

import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import { ScrollArea } from "@/components/ui/scroll-area";

export function MarkdownViewer({ content, filePath, sessionId }: {
  content: string; filePath: string; sessionId?: string;
}) {
  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-4xl px-4 py-3">
        <MarkdownRenderer content={content} documentPath={filePath} sourceId={filePath}
          sessionId={sessionId} variant="document" />
      </div>
    </ScrollArea>
  );
}
