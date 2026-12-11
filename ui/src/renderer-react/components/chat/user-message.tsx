"use client";

import * as React from "react";
import { FilePreview } from "@/components/file-preview";
import { SessionFindContext } from './session-find';
import { UserAvatar } from "@/components/user-avatar";
import type { UserTextRenderMessage } from "@/lib/agent-transcript";
import { VisualizationAnnotationCard } from '@/components/visualization/annotation-card';

export const UserMessage = React.memo(function UserMessage({ message, sessionId }: { message: UserTextRenderMessage; sessionId?: string }) {
  const current = React.useContext(SessionFindContext);
  const hit = current?.messageId === message.id ? current : undefined;
  const hasText = message.content.trim().length > 0;
  const attachments = message.attachments || [];

  return (
    <div
      className="group flex flex-row-reverse justify-start gap-2"
      style={{ marginBottom: "var(--chat-message-spacing, 10px)" }}
    >
      <UserAvatar className="chat-message-icon" />

      <div
        data-message-shell="user"
        className="relative flex max-w-[82%] min-w-0 flex-col items-end gap-1 sm:max-w-[78%] lg:max-w-[72%]"
      >
        {attachments.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            {attachments.map((attachment) => (
              <FilePreview sessionId={sessionId}
                key={`${attachment.kind}:${attachment.path}`}
                path={attachment.path}
                name={attachment.name}
                readonly
              />
            ))}
          </div>
        )}

        {message.visualizationAnnotation && <VisualizationAnnotationCard annotation={message.visualizationAnnotation} />}
        {hasText && !message.visualizationAnnotation && (
          <div
            data-message-body="user"
            className="max-w-full whitespace-pre-wrap break-words rounded-xl rounded-tr-[4px] bg-[var(--color-surface-user-msg)] px-3 text-foreground select-text"
            style={{
              fontSize: "var(--chat-font-size, 14px)",
              lineHeight: "var(--chat-line-height, 1.55)",
              paddingBlock: "var(--chat-bubble-padding-y, 8px)",
            }}
          >
            {hit ? <>{message.content.slice(0, hit.start)}<mark data-session-find-hit>{message.content.slice(hit.start, hit.end)}</mark>{message.content.slice(hit.end)}</> : message.content}
          </div>
        )}
      </div>
    </div>
  );
});
