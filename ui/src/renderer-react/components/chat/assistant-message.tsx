"use client";

import { mossIconUrl } from '@/lib/moss-icon';
import * as React from "react";
import { FilePreview } from "@/components/file-preview";
import { MessageActionBar, ReadAloudButton } from "@/components/chat/message-action-bar";
import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import type { AssistantTextRenderMessage } from "@/lib/agent-transcript";
import { AssistantOutputFiles, type TurnChangeProps } from "@/components/chat/assistant-output-files";
import { unlinkedOutputs } from "@/lib/unlinked-outputs";
import type { AssistantOutputFile } from "@/lib/assistant-output-files";
import { SaveAnswer } from './answer-bookmarks';
import { useSpeechSynthesis } from "@/lib/speech-synthesis";

function shouldUseDocumentLayout(content: string, attachmentCount: number) {
  const normalized = content.trim();
  if (attachmentCount > 0) return true;
  if (!normalized) return false;
  if (/```/.test(normalized)) return true;
  if (/^\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|\|.+\|)/m.test(normalized)) return true;

  const paragraphs = normalized
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  return paragraphs.length >= 2 || normalized.split("\n").filter((line) => line.trim()).length >= 8;
}

type ReplyFooterProps = {
  message: AssistantTextRenderMessage;
  actions?: React.ReactNode;
  showCopyButton?: boolean;
  outputFiles?: AssistantOutputFile[];
  sessionId?: string;
  workspace?: string;
  remote?: boolean;
  turnChange?: TurnChangeProps;
};

export function AssistantReplyFooter({ message, actions, showCopyButton = true, outputFiles = [], sessionId, workspace, remote, turnChange }: ReplyFooterProps) {
  const copy = showCopyButton && Boolean(message.content.trim());
  const extraFiles = React.useMemo(() => message.streaming || remote ? outputFiles
    : unlinkedOutputs(message.content, outputFiles), [message.streaming, message.content, outputFiles, remote]);
  const speech = useSpeechSynthesis();
  const mobile = typeof document !== 'undefined' && document.documentElement.classList.contains('moss-mobile');
  const canRead = (speech.supported || mobile) && !message.streaming && Boolean(message.content.trim());
  return <>
    {(!message.streaming && extraFiles.length > 0 || turnChange) && (
      <AssistantOutputFiles files={extraFiles} messageId={message.id} sessionId={sessionId} workspace={workspace} remote={remote} turnChange={turnChange} />
    )}
    {(actions || copy || canRead || (!message.streaming && message.sourceMessageIds?.length)) ? (
      <div className="assistant-message-actions flex min-h-7 items-center gap-1">
        {actions}
        <SaveAnswer message={message} />
        {canRead && <ReadAloudButton active={speech.messageId === message.id} onClick={() => speech.messageId === message.id ? speech.stop() : speech.speak(message.id, message.content)} />}
        {copy && <MessageActionBar copyText={message.content} copyLabel="复制回复" align="start" className="min-h-7" />}
        {copy && message.timestamp && Number.isFinite(message.timestamp.getTime()) && (
          <time dateTime={message.timestamp.toISOString()} title={message.timestamp.toLocaleString("zh-CN", { hour12: false })}
            className="select-none whitespace-nowrap text-xs tabular-nums text-muted-foreground">
            {message.timestamp.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}
          </time>
        )}
      </div>
    ) : null}
    {speech.failedMessageId === message.id && <p role="status" className="text-xs text-muted-foreground">
      {speech.supported ? '朗读失败，请检查系统语音服务后重试。' : '当前浏览器不支持朗读，可复制回复后使用系统朗读。'}
    </p>}
  </>;
}

export const AssistantMessage = React.memo(function AssistantMessage({
  beforeContent, deferFooter, ...props
}: ReplyFooterProps & { beforeContent?: React.ReactNode; deferFooter?: boolean }) {
  const { message, outputFiles = [], sessionId } = props;
  const attachments = (message.attachments || []).filter((attachment) => !outputFiles.some((file) => file.path === attachment.path || file.sourcePaths.includes(attachment.path)));
  const hasText = message.content.trim().length > 0;
  const filesOnly = outputFiles.length > 0 && !hasText && attachments.length === 0 && !beforeContent;
  const documentLayout = shouldUseDocumentLayout(message.content, attachments.length + outputFiles.length);
  return (
    <div
      className="assistant-message group flex items-start justify-start gap-2"
      style={{
        marginBottom: "var(--chat-message-spacing, 10px)",
        paddingInlineStart: filesOnly ? "var(--assistant-content-inset, 36px)" : undefined,
      }}
    >
      {!filesOnly && (
        <img
          src={mossIconUrl}
          alt="Moss"
          className="assistant-message-avatar h-7 w-7 shrink-0 self-start rounded-sm object-contain"
          draggable={false}
        />
      )}
      <div
        data-message-shell="assistant"
        data-layout={documentLayout ? "document" : "bubble"}
        className="relative flex w-full min-w-0 flex-col items-start gap-2"
      >
        {beforeContent}

        {(hasText || attachments.length > 0) && (
          <div data-message-body="assistant" className="assistant-message-body w-full min-w-0 max-w-full text-foreground select-text">
            {hasText && (
              <MarkdownRenderer
                sessionId={sessionId}
                content={message.content}
                variant={documentLayout ? "document" : "default"}
                sourceId={message.id}
                chatDensity
              />
            )}

            {attachments.length > 0 && (
              <div className={hasText ? "mt-3 flex flex-wrap gap-2" : "flex flex-wrap gap-2"}>
                {attachments.map((attachment) => (
                  <FilePreview
                    key={`${attachment.kind}:${attachment.path}`}
                    path={attachment.path}
                    readonly
                  />
                ))}
              </div>
            )}

            {message.streaming && hasText && (
              <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-primary align-text-bottom" />
            )}

            {message.meta && message.meta.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {message.meta.map((entry) => (
                  <span
                    key={entry}
                    className="rounded-full border border-border/70 bg-background/70 px-2 py-0.5 text-[10px] text-muted-foreground"
                  >
                    {entry}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {!deferFooter && <AssistantReplyFooter {...props} />}
      </div>
    </div>
  );
});
