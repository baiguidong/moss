import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import { AssistantMessage } from "@/components/chat/assistant-message";
import { UserMessage } from "@/components/chat/user-message";
import { VirtualMessageList, type VirtualMessageListHandle } from "@/components/chat/message-list";
import { getChatAppearanceStyle } from "@/components/chat/chat-appearance";
import { ToolCallBlock } from "@/components/chat/tool-call-block";
import { ForkSessionButton } from "@/components/chat/fork-session-button";
import { ShareSessionButton } from "@/components/chat/share-session-button";
import { ThinkingBlock } from "@/components/chat/thinking-block";
import { ActivityGroup } from "@/components/chat/activity-group";
import { ToolDisplaySettingsProvider } from "@/components/chat/tool-display-settings";
import { DEFAULT_APPEARANCE, normalizeAppearance } from "../../src/appearance-settings.mjs";
import type { DesktopSettings, SessionChanges } from "@/types";
import { buildMainChatRenderMessagesFromHistory, type TranscriptRenderMessage, type ToolUseRenderMessage } from "@/lib/agent-transcript";
import "@/globals.css";

const root = createRoot(document.getElementById("root")!);
const listRef = React.createRef<VirtualMessageListHandle>();
const api = window as any;
api.agentDesktop ??= {};
const prompt = "选择这段用户消息，检查鼠标拖选和原生复制是否正常。";
const reply = "这段历史回复保持不变，后面的消息更新不应清除已经选中的文字。";
const user = { id: "user", role: "user", type: "user_text", content: prompt } as const;
const assistant = { id: "assistant", role: "assistant", type: "assistant_text", content: reply } as const;
const delay = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
const render = (element: React.ReactNode) => flushSync(() => root.render(element));
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };

async function waitFor(condition: () => boolean, message: string) {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await delay(30);
  }
  throw new Error(message);
}

function select(element: Element) {
  const text = element.firstChild!;
  const range = document.createRange();
  range.setStart(text, 2);
  range.setEnd(text, Math.min(16, text.textContent!.length));
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  return selection.toString();
}

function clearSelection() {
  window.getSelection()!.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
}

const list = (messages: TranscriptRenderMessage[], loading = false) => (
  <div style={{ height: 420, width: 850 }}>
    <VirtualMessageList ref={listRef} messages={messages} loading={loading} />
  </div>
);
const scroller = () => document.querySelector<HTMLElement>("[data-virtuoso-scroller]")!;
const bodies = () => [...document.querySelectorAll<HTMLElement>('[data-message-body="user"]')];

// UI copy buttons use this fixture clipboard; native copy events below are
// canceled after observing the selected text so tests never replace OS data.
Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: { writeText: async (text: string) => { api.fixtureClipboard = text; } },
});
document.addEventListener("copy", (event) => {
  api.nativeCopyText = window.getSelection()?.toString();
  event.preventDefault();
});

api.runSelectionChecks = async () => {
  const passed: string[] = [];
  async function check(name: string, run: () => Promise<void>) {
    clearSelection();
    render(null);
    await delay();
    await run();
    passed.push(name);
  }

  await check("share stays in the reply toolbar and the chat uses the available pane width", async () => {
    const { ChatArea } = await import("@/components/chat-area");
    api.agentDesktop.onAppPrepareComposer = () => () => {};
    const prompt = { type: "user", uuid: "u", prompt: "检查主机名字" };
    const tool = { type: "assistant", message: { content: [{ type: "tool_use", id: "hostname", name: "Bash", input: { command: "hostname" } }] } };
    const toolResult = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "hostname", content: "test-host" }] } };
    const text = { type: "assistant", message: { content: [{ type: "text", text: "已检查。" }] } };
    const previousText = { type: "assistant", message: { content: [{ type: "text", text: "你好呀，小黑在。" }] } };
    const interrupted = { type: "user", message: { content: [{ type: "text", text: "[Request interrupted by user]" }] } };
    const noop = () => {};
    const showChat = (messages: TranscriptRenderMessage[], loading: boolean, width?: number) => render(
      <div style={{ height: 600, width }}><ChatArea messages={messages} loading={loading} value="" hasActiveSession
        sessionTitle="分享测试" pendingPlanApproval={null} planDecisionBusy={false} leftCollapsed rightCollapsed
        composerIntent="chat" permissionMode="default" onChange={noop} onComposerIntentChange={noop}
        onPermissionModeChange={noop} onToggleLeftSidebar={noop} onToggleRightSidebar={noop}
        onApprovePlan={noop} onRejectPlan={noop} onSend={noop} onStop={noop}
        onShareSession={async () => "https://example.com/share"} /></div>,
    );
    const shareButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="分享会话"]');
    for (const { tail, subtype, expectedReply, resultText } of [
      { tail: [text], subtype: "success", expectedReply: "已检查。" },
      { tail: [interrupted], subtype: "error_during_execution", expectedReply: "你好呀，小黑在。" },
      { tail: [tool, toolResult], subtype: "success", expectedReply: "你好呀，小黑在。" },
      { tail: [{ type: "system", subtype: "local_command", content: "命令结果" }], subtype: "success", expectedReply: "你好呀，小黑在。", resultText: "\x1b[2m命令结果\x1b[22m" },
      { tail: [{ type: "error", message: "连接失败" }], subtype: "error_during_execution", expectedReply: "你好呀，小黑在。" },
      { tail: [], subtype: "success", expectedReply: "你好呀，小黑在。" },
    ]) {
      const history = [{ ...prompt, uuid: "previous", prompt: "你好" }, previousText, { ...prompt, prompt: "好的" }, ...tail];
      showChat(buildMainChatRenderMessagesFromHistory(history), true);
      await waitFor(() => Boolean(document.querySelector("[data-chat-message-list]")), "chat rows did not mount");
      assert(!shareButton(), "share appeared during an active request");
      const result = { type: "result", subtype, result: resultText };
      const messages = buildMainChatRenderMessagesFromHistory([...history, result]);
      if (resultText) {
        assert(messages.at(-1)?.type === "system", "styled command output was repeated as a reply");
      }
      showChat(messages, false);
      await waitFor(() => Boolean(shareButton()), "share is missing from the latest reply");
      const button = shareButton()!;
      const row = button.closest("[data-chat-message-list]");
      assert(button.closest(".assistant-message-actions") && row?.querySelector('[data-message-body="assistant"]')?.textContent === expectedReply,
        "share did not stay with the latest model reply");
      assert(document.querySelectorAll('button[aria-label="分享会话"]').length === 1, "duplicate share action");
      if (tail[0] !== text) {
        showChat(buildMainChatRenderMessagesFromHistory([prompt, ...tail, result]), false);
        await waitFor(() => Boolean(document.querySelector("[data-chat-message-list]")), "chat rows did not mount");
        await delay();
        assert(!shareButton(), "share was shown in a session without a model reply");
      }
    }
    const longMessages = Array.from({ length: 24 }, (_, index) => ({ ...user, id: `long-${index}` }));
    for (const { width, gutter } of [{ width: 1963, gutter: 100 }, { width: 1280, gutter: 68 }, { width: 800, gutter: 44 }, { width: 390, gutter: 44 }]) {
      showChat(buildMainChatRenderMessagesFromHistory([prompt, text]), false, width);
      await waitFor(() => Boolean(shareButton()), "chat did not render");
      const row = document.querySelector<HTMLElement>("[data-chat-message-list]")!;
      const composer = document.querySelector<HTMLElement>(".composer-surface")!;
      const column = row.getBoundingClientRect();
      const input = composer.getBoundingClientRect();
      const rowStyle = getComputedStyle(row);
      assert(Math.abs(column.width - width) < 2, `messages do not fill the ${width}px pane`);
      assert(Math.abs(input.left - column.left - gutter) < 2 && Math.abs(column.right - input.right - gutter) < 2,
        `composer gutters are incorrect in the ${width}px pane`);
      assert(Math.abs(parseFloat(rowStyle.paddingLeft) - gutter) < 2
        && Math.abs(parseFloat(rowStyle.paddingRight) - gutter) < 2,
      `messages do not align with the composer in the ${width}px pane`);

      const shortHeight = scroller().getBoundingClientRect().height;
      showChat(longMessages, false, width);
      await waitFor(() => Boolean(document.querySelector('[aria-label="对话导航"] [aria-label="回到顶部"]')), "scroll controls did not mount in the turn navigation");
      await delay();
      const transcript = scroller().getBoundingClientRect();
      const navigation = document.querySelector<HTMLElement>('[aria-label="对话导航"]')!;
      const topButton = navigation.querySelector<HTMLButtonElement>('[aria-label="回到顶部"]')!.getBoundingClientRect();
      const bottomButton = navigation.querySelector<HTMLButtonElement>('[aria-label="回到底部"]')!.getBoundingClientRect();
      const markers = navigation.querySelector<HTMLElement>('[data-turn-number]')!.parentElement!.getBoundingClientRect();
      const longRow = document.querySelector<HTMLElement>("[data-chat-message-list]")!;
      const longRowStyle = getComputedStyle(longRow);
      assert(Math.abs(transcript.height - shortHeight) < 2, `scroll controls take up message height in the ${width}px pane`);
      assert(Math.abs(topButton.left - bottomButton.left) < 1 && topButton.bottom <= markers.top + 1
        && markers.bottom <= bottomButton.top + 1 && markers.height > 0,
      `scroll controls do not bracket the turn navigation in the ${width}px pane`);
      assert(Math.abs((topButton.top + bottomButton.bottom) / 2 - (transcript.top + transcript.height / 2)) < 2,
        `turn navigation is not vertically centered in the ${width}px pane`);
      assert(topButton.right <= longRow.getBoundingClientRect().left + parseFloat(longRowStyle.paddingLeft)
        && topButton.left >= transcript.left && bottomButton.bottom <= transcript.bottom,
      `scroll controls overlap messages or leave the message area in the ${width}px pane`);
      assert(Math.abs(parseFloat(longRowStyle.paddingLeft) - gutter) < 2 && Math.abs(parseFloat(longRowStyle.paddingRight) - gutter) < 2,
        `long conversation gutters are incorrect in the ${width}px pane`);
    }
  });

  await check("conversation tools appear only with content and open beside the left navigation", async () => {
    const { ChatArea } = await import("@/components/chat-area");
    const noop = () => {};
    const savedAnswer = { ...assistant, id: "bookmarked-answer", sourceMessageIds: ["bookmark-source"], content: "收藏的回答" };
    let entries: { messageId: string; addedAt: number }[] = [];
    api.agentDesktop.getBookmarks = async () => entries;
    api.agentDesktop.setBookmark = async ({ messageId, saved }: { messageId: string; saved: boolean }) => {
      entries = saved ? [{ messageId, addedAt: 0 }] : [];
    };
    let files: SessionChanges['files'] = [];
    const observers = new Set<(event: { sessionId: string }) => void>();
    api.agentDesktop.onTurnObservation = (listener: (event: { sessionId: string }) => void) => {
      observers.add(listener); return () => observers.delete(listener);
    };
    api.agentDesktop.getSessionChanges = async () => ({ partial: false, files, diff: { detail: '测试文件改动详情' } });
    api.agentDesktop.getTurnChanges = async () => ({ turns: [], rewind: { supported: false } });
    api.agentDesktop.listAppCommands = async () => [];
    const showChat = (messages: TranscriptRenderMessage[]) => render(
      <div style={{ height: 600, width: 800 }}><ChatArea messages={messages} loading={false} value="" hasActiveSession
        sessionId="bookmark-search-test" sessionAgentMode="local"
        sessionTitle="导航测试" pendingPlanApproval={null} planDecisionBusy={false} leftCollapsed rightCollapsed
        composerIntent="chat" permissionMode="default" onChange={noop} onComposerIntentChange={noop}
        onPermissionModeChange={noop} onToggleLeftSidebar={noop} onToggleRightSidebar={noop}
        onApprovePlan={noop} onRejectPlan={noop} onSend={noop} onStop={noop} /></div>,
    );
    const navigation = () => document.querySelector<HTMLElement>('[aria-label="对话导航"]')!;
    const search = () => navigation()?.querySelector<HTMLButtonElement>('[aria-label="在当前会话中查找"]');
    const changes = () => navigation()?.querySelector<HTMLButtonElement>('[aria-label="会话改动总览"]');
    const bookmark = () => navigation()?.querySelector<HTMLButtonElement>('[aria-label="回答书签"]');
    showChat([user, savedAnswer]);
    await waitFor(() => Boolean(document.querySelector('button[aria-label="收藏回答"]:not(:disabled)')), 'save answer did not become available');
    assert(!bookmark() && !changes() && !search(), 'empty navigation tools appeared');
    document.querySelector<HTMLButtonElement>('button[aria-label="收藏回答"]')!.click();
    await waitFor(() => Boolean(navigation()?.querySelector('[aria-label="回答书签"]')?.textContent?.includes('1')), "bookmark count did not load");
    assert(!search(), "search appeared in a one-screen conversation");
    const bookmarks = navigation().querySelector<HTMLButtonElement>('[aria-label="回答书签"]')!;
    bookmarks.click();
    await waitFor(() => Boolean(document.querySelector('[role="dialog"][aria-label="回答书签"]')), "bookmark popover did not open");
    await delay();
    const bookmarkPopup = document.querySelector<HTMLElement>('[role="dialog"][aria-label="回答书签"]')!;
    assert(bookmarkPopup.getBoundingClientRect().left >= bookmarks.getBoundingClientRect().right - 1,
      "bookmark popover was not beside its trigger");
    [...bookmarkPopup.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes(savedAnswer.content))!.click();
    await waitFor(() => !document.querySelector('[role="dialog"][aria-label="回答书签"]'), "bookmark jump did not close the popover");
    files = [{ filePath: '/workspace/test.ts', path: 'test.ts', mixed: false, status: 'modified', additions: 2, deletions: 1 }];
    observers.forEach(listener => listener({ sessionId: 'bookmark-search-test' }));
    await waitFor(() => Boolean(changes()), 'file changes did not show the change overview');
    changes()!.click();
    await waitFor(() => Boolean(document.querySelector('[role="dialog"][aria-label="会话改动总览"]')?.textContent?.includes('测试文件改动详情')), 'change overview did not show file details');
    const changePopup = document.querySelector<HTMLElement>('[role="dialog"][aria-label="会话改动总览"]')!;
    assert(changePopup.getBoundingClientRect().left >= changes()!.getBoundingClientRect().right - 1, 'change overview was not beside its trigger');
    changes()!.click();
    showChat([user, { ...savedAnswer, content: `${savedAnswer.content}\n\n`.repeat(60) }]);
    await waitFor(() => Boolean(search()), "search did not appear when a single response exceeded the viewport");
    assert(search()!.getBoundingClientRect().bottom <= changes()!.getBoundingClientRect().top + 1
      && changes()!.getBoundingClientRect().bottom <= bookmark()!.getBoundingClientRect().top + 1, 'search, changes and bookmarks are out of order');
    const searchButton = search()!;
    searchButton.click();
    await waitFor(() => Boolean(document.querySelector('[role="dialog"][aria-label="会话搜索"]')), "search popover did not open");
    await delay();
    const searchPopup = document.querySelector<HTMLElement>('[role="dialog"][aria-label="会话搜索"]')!;
    assert(searchPopup.getBoundingClientRect().left >= searchButton.getBoundingClientRect().right - 1,
      "search popover was not beside its trigger");
    assert(document.activeElement?.getAttribute('aria-label') === '查找会话正文', "search input did not receive focus");
    const input = searchPopup.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, savedAnswer.content);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => Boolean(document.querySelector('mark[data-session-find-hit]')), "search did not highlight the matched answer");
    showChat([user, savedAnswer]);
    await waitFor(() => !search(), "search did not hide when the conversation fit the viewport again");
    const compaction = buildMainChatRenderMessagesFromHistory([{ type: 'system', subtype: 'compact_boundary', uuid: 'test-compaction', compact_metadata: { trigger: 'auto' } }]);
    const extraTurns = Array.from({ length: 8 }, (_, index) => ({ ...user, id: `tool-nav-${index}` }));
    showChat([user, savedAnswer, ...extraTurns, ...compaction]);
    await waitFor(() => Boolean(navigation()?.querySelector('[aria-label^="压缩记录"]') && search()), 'compaction or search navigation is missing');
    const compact = navigation().querySelector<HTMLElement>('[aria-label^="压缩记录"]')!;
    const top = navigation().querySelector<HTMLElement>('[aria-label="回到顶部"]')!;
    assert(changes()!.getBoundingClientRect().bottom <= compact.getBoundingClientRect().top + 1
      && compact.getBoundingClientRect().bottom <= bookmark()!.getBoundingClientRect().top + 1, 'compaction is out of order');
    assert(top.getBoundingClientRect().top - bookmark()!.getBoundingClientRect().bottom >= 15, 'tool and turn navigation have no separation');
    showChat([user, savedAnswer]);
    await waitFor(() => !search(), 'short conversation still shows search');
    bookmark()!.click();
    await waitFor(() => Boolean(document.querySelector('button[aria-label="移除书签"]')), 'bookmark remove button is missing');
    document.querySelector<HTMLButtonElement>('button[aria-label="移除书签"]')!.click();
    await waitFor(() => !bookmark(), 'bookmark entry remained after removing the last bookmark');
    files = [];
    observers.forEach(listener => listener({ sessionId: 'bookmark-search-test' }));
    await waitFor(() => !changes(), 'change overview remained with no changed files');
    assert(!navigation()?.getClientRects().length, 'empty navigation still occupies space');
  });

  await check("slash commands open recap, switch plan mode, or send supported prompts", async () => {
    const { ChatArea } = await import("@/components/chat-area");
    const sent: string[] = [];
    const recapRequests: string[] = [];
    const planRequests: string[] = [];
    let planAllowed = false;
    const noop = () => {};
    api.agentDesktop.getTurnChanges = async () => ({ turns: [], rewind: { supported: false } });
    api.agentDesktop.sessionRecap = async ({ sessionId }: { sessionId: string }) => {
      recapRequests.push(sessionId);
      return { text: "已完成键盘命令测试。", turns: 1 };
    };
    api.agentDesktop.listAppCommands = async () => [
      { name: "cost", description: "旧命令" }, { name: "app-report", description: "生成报告" },
    ];
    function Composer() {
      const [value, setValue] = React.useState("");
      const [mode, setMode] = React.useState<"default" | "plan">("default");
      return <ChatArea messages={[{ ...user, timestamp: new Date(0) }, { ...assistant, timestamp: new Date(0) }]}
        value={value} loading={false} hasActiveSession sessionId="slash-test" sessionAgentMode="local"
        sessionTitle="命令测试" pendingPlanApproval={null} planDecisionBusy={false} leftCollapsed rightCollapsed
        composerIntent="chat" permissionMode={mode} onChange={setValue} onComposerIntentChange={noop}
        onPermissionModeChange={async requested => {
          planRequests.push(requested);
          if (requested !== "plan" || !planAllowed) return false;
          setMode(requested);
          return true;
        }}
        onToggleLeftSidebar={noop} onToggleRightSidebar={noop} onApprovePlan={noop} onRejectPlan={noop} onStop={noop}
        onRunCommand={async () => {}}
        onSend={() => { sent.push(value); setValue(""); }} />;
    }
    render(<div style={{ height: 600 }}><Composer /></div>);
    const input = document.querySelector<HTMLTextAreaElement>("[data-session-composer-input]")!;
    const type = (value: string) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const press = (key: string) => input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    const commandButton = (command: string) => [...document.querySelectorAll("button")].find(button =>
      button.firstElementChild?.textContent === command);
    type("/");
    await waitFor(() => Boolean(commandButton("/app-report")), "app command did not load");
    for (const command of ["/review", "/init", "/compact", "/recap", "/plan"]) {
      assert(commandButton(command), `${command} is missing`);
    }
    for (const command of ["/cost", "/memory", "/status", "/tasks", "/model", "/help", "/skills", "/clear", "/btw"]) {
      assert(!commandButton(command), `${command} is still suggested`);
      type(command);
      await delay(0);
      press("Enter");
      await waitFor(() => document.querySelector('[role="alert"]')?.textContent?.startsWith(command) === true, `${command} was not rejected`);
      assert(input.value === command, `${command} was removed from the draft`);
    }
    assert(!sent.length, "a removed command was submitted");
    type("/recap");
    await delay(0);
    press("Enter");
    await waitFor(() => document.querySelector('[data-chat-transcript] [aria-label="会话回顾"]')?.textContent?.includes("已完成键盘命令测试。") === true,
      "recap command did not show the recap inline");
    assert(recapRequests.join() === "slash-test" && !sent.length && !input.value, "recap was sent as an ordinary message");
    type("/plan 设计迁移步骤");
    await delay(0);
    press("Enter");
    await delay();
    await waitFor(() => planRequests.length === 1 && document.querySelector<HTMLButtonElement>('button[aria-label="发送"]')?.disabled === false,
      "failed plan switch did not finish");
    assert(input.value === "/plan 设计迁移步骤", "failed plan switch lost the draft");
    planAllowed = true;
    press("Enter");
    await waitFor(() => planRequests.length === 2, "retry did not request plan mode");
    await waitFor(() => input.value === "设计迁移步骤" && Boolean(document.querySelector('button[aria-label="权限模式：计划模式"]')),
      "plan command did not switch modes and preserve the task description");
    assert(!sent.length, "the plan shortcut submitted a prompt during the mode change");
    for (const [index, prompt] of ["/review HEAD~1..HEAD", "/init", "/compact", "/compact 保留关键决定"].entries()) {
      type(prompt);
      await delay(0);
      press("Enter");
      await waitFor(() => sent[index] === prompt, `${prompt} did not reach the send path`);
    }
    type("/app-r");
    await waitFor(() => Boolean(commandButton("/app-report")), "app command prefix did not match");
    press("Tab");
    await waitFor(() => input.value === "/app-report ", "Tab did not select the app command");
    press("Enter");
    await waitFor(() => sent[4] === "/app-report ", "app command did not use the normal send path");
  });

  await check("stopping after Task Create keeps share beside copy on the tool row", async () => {
    const messages = buildMainChatRenderMessagesFromHistory([
      { type: "user", uuid: "u", prompt: "分析任务" },
      { type: "assistant", message: { content: [
        { type: "text", text: "在分析。" },
        { type: "tool_use", id: "t1", name: "TaskCreate", input: { subject: "一" } },
        { type: "tool_use", id: "t2", name: "TaskCreate", input: { subject: "二" } },
      ] } },
      { type: "user", message: { content: [{ type: "text", text: "[Request interrupted by user]" }] } },
    ]);
    render(<div style={{ height: 420 }}><VirtualMessageList messages={messages}
      sessionShareAction={<ShareSessionButton onShare={async () => "https://example.com/share"} />} /></div>);
    await waitFor(() => Boolean(document.querySelector('button[aria-label="复制回复"]')), "missing reply toolbar");
    const toolbar = document.querySelector('button[aria-label="复制回复"]')!.closest(".assistant-message-actions")!;
    assert(toolbar.contains(document.querySelector('button[aria-label="分享会话"]')), "share was separated from copy");
    const rows = document.querySelectorAll("[data-chat-message-list]");
    assert(rows[rows.length - 2].contains(toolbar) && rows[rows.length - 1].textContent === "已手动停止", "stop marker displaced the toolbar");
    assert(document.querySelectorAll('button[aria-label="分享会话"]').length === 1, "duplicate share action");
  });

  await check("share popover dismisses while pending, after success and after failure", async () => {
    let requests = 0;
    let finish: (url: string) => void;
    const share = async () => {
      if (++requests === 3) throw new Error("创建分享失败");
      return new Promise<string>(resolve => { finish = resolve; });
    };
    render(<ShareSessionButton onShare={share} />);
    const trigger = document.querySelector<HTMLButtonElement>('button[aria-label="分享会话"]')!;
    const dialog = () => document.querySelector('[role="dialog"][aria-label="分享会话"]');
    trigger.click();
    await waitFor(() => Boolean(dialog()), "pending dialog did not open");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(() => !dialog(), "Escape did not dismiss pending share");
    finish!("https://example.com/first");
    await waitFor(() => trigger.getAttribute("aria-busy") === "false", "share still pending");
    assert(!dialog() && requests === 1, "pending share reopened after dismissal");
    trigger.click();
    await waitFor(() => requests === 2, "second share did not start");
    finish!("https://example.com/second");
    await waitFor(() => Boolean(dialog()?.querySelector('input[value="https://example.com/second"]')), "missing share link");
    dialog()!.querySelector<HTMLButtonElement>('button[aria-label="关闭分享弹框"]')!.click();
    await waitFor(() => !dialog(), "close button did not dismiss the link");
    trigger.click();
    await waitFor(() => Boolean(dialog()?.querySelector('[role="alert"]')), "missing share error");
    await delay();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    await waitFor(() => !dialog(), "outside click did not dismiss the error");
  });

  await check("historical Markdown survives parent updates and appended paragraphs", async () => {
    const view = (tick: number, content = reply) => (
      <div data-tick={tick}>
        <MarkdownRenderer content={content} variant={tick ? "document" : "default"} />
        <AssistantMessage message={{ ...assistant }} />
      </div>
    );
    render(view(0));
    const paragraph = document.querySelector("p")!;
    const expected = select(paragraph);
    render(view(1));
    assert(document.querySelector("p") === paragraph, "unchanged paragraph was remounted");
    render(view(2, `${reply}\n\n这是新增加的段落。`));
    assert(document.querySelector("p") === paragraph, "appending a paragraph remounted historical text");
    assert(window.getSelection()!.toString() === expected, "Markdown selection changed");
  });

  await check("short histories stay mounted and streaming preserves selection and scroll", async () => {
    const history: TranscriptRenderMessage[] = Array.from({ length: 16 }, (_, index) => ({
      ...user, id: `short-${index}`, content: `${index} ${prompt.repeat(4)}`,
    }));
    const messages: TranscriptRenderMessage[] = [...history, assistant, { ...assistant, id: "live", streaming: true }];
    render(list(messages, true));
    await waitFor(() => bodies().length === history.length, "short history was virtualized");
    await delay(250);
    const paragraph = document.querySelector('[data-message-body="assistant"] p')!;
    const expected = select(paragraph);
    const before = scroller().scrollTop;
    render(list([...messages.slice(0, -1), { ...assistant, id: "live", content: reply.repeat(18), streaming: true }], true));
    await delay(300);
    assert(paragraph.isConnected && window.getSelection()!.toString() === expected, "streaming cleared history selection");
    assert(Math.abs(scroller().scrollTop - before) < 3, `streaming moved the viewport during selection: ${before} -> ${scroller().scrollTop}`);

    paragraph.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 150, clientY: 120 }));
    await delay();
    const copy = [...document.querySelectorAll("button")].find((button) => button.textContent === "复制选中内容")!;
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    copy.dispatchEvent(down);
    assert(down.defaultPrevented, "copy menu stole focus from the selection");
    assert(window.getSelection()!.toString() === expected, "opening copy menu cleared selection");
    copy.click();
    await delay();
    assert(api.fixtureClipboard === expected, "context menu copied the wrong text");
  });

  await check("pointer drag pauses follow before a range exists, then follow can resume", async () => {
    const messages: TranscriptRenderMessage[] = Array.from({ length: 12 }, (_, index) => ({ ...user, id: `drag-${index}`, content: prompt.repeat(3) }));
    render(list(messages));
    await waitFor(() => bodies().length === messages.length, "drag fixture did not mount");
    await delay(250);
    bodies().at(-1)!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
    const before = scroller().scrollTop;
    const updated = [...messages, { ...assistant, content: reply.repeat(12) }];
    render(list(updated));
    await delay(250);
    assert(Math.abs(scroller().scrollTop - before) < 3, "pointer drag was interrupted before selectionchange");
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
    scroller().scrollTop = scroller().scrollHeight;
    await delay(250);
    render(list([...updated, { ...user, id: "after-drag" }]));
    await waitFor(() => scroller().scrollHeight - scroller().scrollTop - scroller().clientHeight < 5, "auto follow did not resume at bottom");
  });

  await check("long history retains selection across scrolling and releases rows afterward", async () => {
    const messages: TranscriptRenderMessage[] = Array.from({ length: 180 }, (_, index) => ({ ...user, id: `long-${index}`, content: `${index} ${prompt.repeat(4)}` }));
    render(list(messages));
    await waitFor(() => bodies().some((element) => element.textContent!.startsWith("179 ")), "long history did not reach bottom");
    await delay(200);
    assert(bodies().length < 180, "large unselected history should still be virtualized");
    const selected = bodies().at(-1)!;
    const expected = select(selected);
    scroller().scrollTop = 0;
    scroller().dispatchEvent(new Event("scroll"));
    await waitFor(() => bodies().some((element) => element.textContent!.startsWith("0 ")), "top rows did not mount");
    assert(selected.isConnected, "scrolling unmounted a selected row");
    assert(window.getSelection()!.toString() === expected, "scrolling cleared native selection");
    listRef.current!.scrollToBottom("auto", { preserveSelection: true });
    await delay();
    assert(scroller().scrollTop < 3, "automatic permission scroll interrupted selection");
    const first = bodies().find((element) => element.textContent!.startsWith("0 "))!;
    window.getSelection()!.setBaseAndExtent(selected.firstChild!, 16, first.firstChild!, 2);
    document.dispatchEvent(new Event("selectionchange"));
    assert(window.getSelection()!.toString().includes(`90 ${prompt}`), "cross-message selection omitted intermediate messages");
    clearSelection();
    await waitFor(() => !selected.isConnected && bodies().length < 180, "clearing selection did not release retained rows");
  });

  return passed;
};

api.prepareNativeSelection = async (theme: string, role: string) => {
  clearSelection();
  document.documentElement.dataset.theme = theme;
  render(<div style={{ padding: 32, width: 850 }}><UserMessage message={user} /><AssistantMessage message={assistant} /></div>);
  await delay();
  const body = document.querySelector<HTMLElement>(`[data-message-body="${role}"]`)!;
  const element = role === "assistant" ? body.querySelector("p")! : body;
  const text = element.firstChild!;
  const range = document.createRange();
  range.setStart(text, 2);
  range.setEnd(text, 14);
  const rect = range.getBoundingClientRect();
  const selectionStyle = getComputedStyle(body, "::selection");
  const style = getComputedStyle(body);
  assert(selectionStyle.backgroundColor !== style.backgroundColor, "selection background matches message background");
  assert(style.borderTopWidth === "0px", "message body still has an outer border");
  api.nativeCopyText = null;
  return {
    x1: Math.round(rect.left + 1), x2: Math.round(rect.right - 1), y: Math.round(rect.top + rect.height / 2),
    background: style.backgroundColor, selectionBackground: selectionStyle.backgroundColor,
    selectionForeground: selectionStyle.color,
  };
};

const toolCalls: ToolUseRenderMessage[] = ["git status --short", "git log -1 --oneline"].map((command, index) => ({
  id: `appearance-tool-${index}`, timestamp: new Date(0), type: "tool_use", role: "assistant",
  toolUseId: `appearance-tool-${index}`, toolName: "Bash", displayName: "Bash", input: { command }, status: "success",
}));

api.runAppearanceChecks = async () => {
  clearSelection();
  render(null);
  await delay();
  const passed: string[] = [];
  for (const theme of ["light", "dark"]) {
    document.documentElement.dataset.theme = theme;
    for (const content of [reply, `# 标题\n\n${reply}`, `## 标题\n\n${reply}`, `### 标题\n\n${reply}`, "- 第一条内容\n- 第二条内容"]) {
      for (const [chatFontSize, chatLineHeight] of [[12, 1.3], [14, 1.55], [18, 2]]) {
        for (const showAssistantMessageBorder of [false, true]) {
          for (const showAssistantAvatar of [true, false]) {
            render(
              <div style={{ ...getChatAppearanceStyle({ showAssistantMessageBorder, showAssistantAvatar, chatFontSize, chatLineHeight }), padding: 24, width: 850 }}>
                <AssistantMessage message={{ ...assistant, content }} />
              </div>,
            );
            const body = document.querySelector<HTMLElement>('[data-message-body="assistant"]')!;
            const row = document.querySelector<HTMLElement>(".assistant-message")!;
            const avatar = row.querySelector<HTMLElement>(".assistant-message-avatar")!;
            const block = body.querySelector<HTMLElement>(".prose h1, .prose h2, .prose h3, .prose p, .prose li")!;
            assert(getComputedStyle(body).borderTopWidth === (showAssistantMessageBorder ? "1px" : "0px"), "reply border toggle did not apply");
            assert((getComputedStyle(avatar).display !== "none") === showAssistantAvatar, "reply avatar toggle did not apply");
            const indent = body.getBoundingClientRect().left - row.getBoundingClientRect().left;
            assert(Math.abs(indent - (showAssistantAvatar ? 36 : 0)) < 1, `avatar space was not reclaimed: ${indent}`);
            if (showAssistantAvatar) {
              const textCenter = block.getBoundingClientRect().top + parseFloat(getComputedStyle(block).lineHeight) / 2;
              const iconRect = avatar.getBoundingClientRect();
              const difference = Math.abs(textCenter - (iconRect.top + iconRect.height / 2));
              assert(difference < 1, `reply/icon alignment: ${difference}px, ${chatFontSize}/${chatLineHeight}, ${content.slice(0, 8)}`);
            }
          }
        }
      }
    }
  }
  passed.push("reply border/avatar combinations align at all font sizes in both themes");

  const view = (showAssistantMessageBorder: boolean, showAssistantAvatar: boolean) => (
    <div style={getChatAppearanceStyle({ showAssistantMessageBorder, showAssistantAvatar })}>
      <AssistantMessage message={assistant} />
    </div>
  );
  render(view(false, true));
  const paragraph = document.querySelector("p")!;
  const selected = select(paragraph);
  render(view(true, false));
  assert(paragraph.isConnected && window.getSelection()!.toString() === selected, "appearance change replaced selected text");
  clearSelection();
  passed.push("appearance changes preserve Markdown nodes and selected text");

  render(<ToolCallBlock chrome="row" toolCall={toolCalls[0]} />);
  const icon = document.querySelector('[data-row-tool-icon="true"]')!.getBoundingClientRect();
  const title = document.querySelector('[data-tool-call-chrome="row"] button > span')!.getBoundingClientRect();
  assert(Math.abs(icon.top + icon.height / 2 - title.top - title.height / 2) < 1, "Bash text and icon are not centered");
  passed.push("Bash row text is vertically centered with its icon");

  for (const toolDisplayMode of ["merged", "expanded", "collapsed"] as const) {
    for (const showAssistantAvatar of [true, false, true]) {
      render(
        <div style={{ ...getChatAppearanceStyle({ showAssistantAvatar }), padding: 24, width: 850 }}>
          <UserMessage message={user} />
          <AssistantMessage message={assistant} />
          <ThinkingBlock content="检查消息图标和工具显示" />
          <div data-layout-sample="tool"><ToolCallBlock chrome="row" toolCall={toolCalls[0]} /></div>
          <ToolDisplaySettingsProvider toolDisplayMode={toolDisplayMode}>
            <ActivityGroup steps={toolCalls.map((toolCall) => ({ kind: "tool", toolCall }))} toolCalls={toolCalls}
              mergeable resultMap={new Map()} childToolCallsByParent={new Map([[toolCalls[0].toolUseId, [{ ...toolCalls[1], id: "child-tool", toolUseId: "child-tool" }]]])} isLive />
          </ToolDisplaySettingsProvider>
        </div>,
      );
      const icons = [...document.querySelectorAll<HTMLElement>(".chat-message-icon, .assistant-message-avatar")];
      assert(icons.length >= 5, "missing chat icon coverage");
      assert(icons.every((element) => (getComputedStyle(element).display !== "none") === showAssistantAvatar), `icons disagree in ${toolDisplayMode} mode`);
      const userBody = document.querySelector('[data-message-body="user"]')!;
      const userInset = userBody.parentElement!.parentElement!.getBoundingClientRect().right - userBody.getBoundingClientRect().right;
      assert(Math.abs(userInset - (showAssistantAvatar ? 36 : 0)) < 1, "user icon still occupies space");
      const tool = document.querySelector('[data-layout-sample="tool"]')!;
      const toolInset = tool.querySelector('button > span')!.getBoundingClientRect().left - tool.getBoundingClientRect().left;
      assert(Math.abs(toolInset - (showAssistantAvatar ? 36 : 0)) < 1, "tool icon still occupies space");
      const thinking = document.querySelector('[data-thinking-row] > button')!;
      const thinkingInset = thinking.children[1].getBoundingClientRect().left - thinking.parentElement!.getBoundingClientRect().left;
      assert(Math.abs(thinkingInset - (showAssistantAvatar ? 36 : 0)) < 1, "thinking icon still occupies space");
    }
  }
  passed.push("one switch controls user, AI, thinking and nested tool icons in every tool display mode");

  for (const showAssistantMessageBorder of [false, true]) {
    for (const showAssistantAvatar of [false, true]) {
      for (const hasFork of [false, true]) {
        render(
          <div style={{ ...getChatAppearanceStyle({ showAssistantMessageBorder, showAssistantAvatar }), padding: 24, width: 850 }}>
            <AssistantMessage message={assistant} actions={hasFork ? <ForkSessionButton onFork={() => { api.forkClicked = true; }} /> : undefined} />
          </div>,
        );
        const body = document.querySelector('[data-message-body="assistant"]')!;
        const buttons = document.querySelectorAll<HTMLButtonElement>('.assistant-message-actions button');
        const first = buttons[0];
        const left = (showAssistantMessageBorder ? first : first.querySelector('svg')!).getBoundingClientRect().left;
        assert(Math.abs(left - body.getBoundingClientRect().left) < 1, "message actions do not align to frame/text edge");
        const copy = document.querySelector<HTMLButtonElement>('button[aria-label="复制回复"]')!;
        assert(!copy.textContent?.trim(), "copy label should only appear on hover");
        for (let node: Element | null = copy; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          assert(style.opacity !== "0" && style.visibility !== "hidden" && style.display !== "none", "copy button is hidden without hover");
        }
        assert(copy.getBoundingClientRect().height >= 28, "copy click target is too small");
        if (hasFork) {
          const fork = document.querySelector<HTMLButtonElement>('button[aria-label="从此处打开新会话"]')!;
          assert(Math.abs(fork.getBoundingClientRect().top - copy.getBoundingClientRect().top) < 1, "fork and copy buttons are not level");
          api.forkClicked = false;
          fork.click();
          assert(api.forkClicked, "fork action stopped working");
        }
      }
    }
  }
  const copy = document.querySelector<HTMLButtonElement>('button[aria-label="复制回复"]')!;
  copy.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }));
  await waitFor(() => document.querySelector('[role="tooltip"]')?.textContent === "复制回复", "copy hover tooltip did not appear");
  copy.click();
  await delay();
  assert(api.fixtureClipboard === reply, "copy button did not copy the full reply");
  assert(copy.getAttribute('aria-label') === "已复制", "copy completion feedback did not appear");
  passed.push("persistent copy icon and fork align to the frame/text edge; hover, copy and fork work");

  const { SettingsView } = await import("@/components/settings-view");
  api.agentDesktop = { getManagedRuntimeStatus: async () => null };
  const commits: Partial<DesktopSettings["appearance"]>[] = [];
  function SettingsFixture() {
    const [settings, setSettings] = React.useState<DesktopSettings>({
      agentMode: "local", localEnabled: true, model: "", maxTurns: 100,
      language: "chinese", thinkingMode: "adaptive", thinkingBudgetTokens: 16000,
      image: { model: "gpt-image-2" },
      appearance: { ...DEFAULT_APPEARANCE },
    } as DesktopSettings);
    const commit = (patch: Partial<DesktopSettings["appearance"]>) => {
      commits.push(patch);
      setSettings((current) => ({ ...current, appearance: normalizeAppearance(patch, current.appearance) }));
    };
    return <div style={{ width: 960, height: 760 }}>
      <SettingsView settingsDraft={settings} setSettingsDraft={setSettings} settingsNotice=""
        autoSaveSettings={async () => {}} autoSaveImageSettings={async () => {}}
        themeMode="light" setThemeMode={() => {}} cssThemeId="default" setCssThemeId={() => {}}
        onToolDisplayModeChange={() => {}} onAppearancePreview={commit} onAppearanceCommit={commit} initialSection="appearance" />
    </div>;
  }
  render(<SettingsFixture />);
  await delay();
  assert([...document.querySelectorAll("button")].some((button) => button.textContent === "通用"), "general settings navigation is missing");
  const borderToggle = document.querySelector<HTMLInputElement>('input[aria-label="显示 AI 回复边框"]')!;
  const avatarToggle = document.querySelector<HTMLInputElement>('input[aria-label="显示消息图标"]')!;
  assert(borderToggle && avatarToggle && !borderToggle.checked && avatarToggle.checked, "appearance toggle defaults are incorrect");
  borderToggle.click();
  await delay();
  avatarToggle.click();
  await delay();
  assert(JSON.stringify(commits) === JSON.stringify([{ showAssistantMessageBorder: true }, { showAssistantAvatar: false }]), "appearance switches did not save independent patches");
  const preview = document.querySelector('[aria-label="消息外观预览"]')!;
  assert(getComputedStyle(preview.querySelector('.assistant-message-body')!).borderTopWidth === "1px", "border preview did not update");
  assert(getComputedStyle(preview.querySelector('.assistant-message-avatar')!).display === "none", "avatar preview did not update");
  assert(getComputedStyle(preview.querySelector('.chat-message-icon')!).display === "none", "user avatar preview did not update");
  passed.push("General → Appearance switches save independently and update the live preview");
  render(null);
  return passed;
};

api.prepareAppearancePreview = async (theme: string, showAssistantMessageBorder: boolean, showAssistantAvatar: boolean) => {
  clearSelection();
  document.documentElement.dataset.theme = theme;
  render(
    <div style={{ ...getChatAppearanceStyle({ showAssistantMessageBorder, showAssistantAvatar }), padding: 24, width: 850 }}>
      <UserMessage message={{ ...user, content: "完成以后请说明一下结果。" }} />
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup steps={toolCalls.map((toolCall) => ({ kind: "tool", toolCall }))} toolCalls={toolCalls}
          mergeable resultMap={new Map()} childToolCallsByParent={new Map()} isLive />
      </ToolDisplaySettingsProvider>
      <div style={{ height: 16 }} />
      <AssistantMessage message={{ ...assistant, content: "已完成方案 A。\n\n- 当前工作区已初始化为 Git 仓库\n- 已创建标签：`v0.0.1`\n- 工作区干净\n\n以后可以使用这个版本继续工作。" }} actions={<ForkSessionButton onFork={() => {}} />} />
    </div>,
  );
  await delay();
};
api.selectionFixtureReady = true;

api.prepareChatInteractions = async () => {
  const { runChatInteractionChecks } = await import('./chat-interactions');
  render(<input id="native-drag-file" type="file" />);
  api.runChatInteractionChecks = () => runChatInteractionChecks(render, document.querySelector<HTMLInputElement>('#native-drag-file')!.files![0]);
};
