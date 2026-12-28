# Claude Code 迁移台账 · macOS

[分工与验收规则](<Claude Code 迁移续接说明.md>) · [Windows 组](<Claude Code 迁移台账-Windows.md>) · [第 343 批快照](<Claude Code 迁移台账.xlsx>) · [Windows 验证记录](<Claude Code 迁移台账-Windows.md#win-review>)

**分工时有 1239 项在列**，含 1172 项待核对、67 项部分覆盖。另有 501 项暂缓。以下仅分配 Fix / Bug，待核对项须先复现。

主修 macOS、zsh、会话、MCP、任务与子代理、模型请求和上下文。代管仅涉及 Linux 的事项，待 Linux 原生复验。

## 接手顺序

1. [B9431](#b9431) 已修复自动搜索计数不可用时的超限分支，详见[回放](macOS验收/CC-345-20aaaa60d3/验收记录.md)。
2. [B9432](#b9432) 对照 macOS 和 Linux 上停止本地 MCP 服务时是否误杀无关进程。
3. [B8432](#b8432) 核对 Shell 启动脚本卡住后，退出是否残留高 CPU 进程。

先查对应 CC 编号的已有提交和验收记录，按官方 REA、旧版复现、修复、回归、适用的桌面 CDP 顺序验证。遇到需要产品决定或缺原生环境的分支，记下缺口，继续下一项。

- 仅本组修改下方工作行。认领和完成都改同一行，更新状态、负责人、提交与证据。按 CC 编号合并，保留原分区与原注，统计和目录为分工时快照。
- 每个独立修复一次本地提交。可批量回写，证据放在 `macOS验收/<CC编号>/验收记录.md`。另一组复验时只写本组证据，主修人汇总。
- B 为工作簿行，版本后为「官方逐条」行号。无链接的 B 行沿用[第 52 批](第五十二批验收/验收记录.md)。平台为排查线索，按原文和实际环境确认。单验要求见快照 J、K 列。
- 带 Win 标注的 31 项可查 Windows 原记录。原注保留当时结论，优先看后续实测。仅关联文件不算通过。
- ¹ 原报告仅本机可见，路径为 `output/claude-code-20261214/剩余修复排查-第二轮/排查报告.md`。

## 分类索引

| 主修类别 | [优先核对](#priority) | [部分覆盖](#partial) | [其他待核对](#pending) | [暂缓](#later) |
|---|---:|---:|---:|---:|
| MCP | [46](#priority-0) | [26](#partial-0) | [178](#pending-0) | [42](#later-0) |
| 会话与历史 | [130](#priority-1) | [26](#partial-1) | [299](#pending-1) | [275](#later-1) |
| 任务与子代理 | [38](#priority-2) | [7](#partial-2) | [177](#pending-2) | [66](#later-2) |
| 模型与请求 | [52](#priority-3) | [7](#partial-3) | [131](#pending-3) | [71](#later-3) |
| 上下文与内存 | [12](#priority-4) | [1](#partial-4) | [23](#pending-4) | [5](#later-4) |
| Shell 与进程 | [12](#priority-5) | 0 | [17](#pending-5) | [5](#later-5) |
| 文件与搜索 | [2](#priority-6) | 0 | [2](#pending-6) | 0 |
| 权限与安全 | [7](#priority-7) | 0 | [4](#pending-7) | [1](#later-7) |
| 配置与项目说明 | 0 | 0 | [3](#pending-8) | 0 |
| Git 与工作树 | [2](#priority-9) | 0 | [9](#pending-9) | [1](#later-9) |
| 钩子 | [2](#priority-10) | 0 | 0 | 0 |
| 技能与插件 | 0 | 0 | 0 | [1](#later-11) |
| 桌面与编辑器 | [1](#priority-12) | 0 | 0 | [2](#later-12) |
| 终端界面 | [2](#priority-13) | 0 | [14](#pending-13) | [32](#later-13) |
| 启动与其他运行时 | [2](#priority-14) | 0 | [7](#pending-14) | 0 |
| **合计** | 308 | 67 | 864 | 501 |

<a id="priority"></a>
## 优先核对（308）

<a id="priority-0"></a>
### MCP（46）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-341-9f6acdcbac B9340 | 待核对 | 共享 | 2.1.341 · 202 | `` Fixed remote MCP servers asking you to sign in again after several sessions used them at once, and your answer to a server's question sometimes being lost `` | 数据丢失 |  |
| CC-325-cfacac8684 B6978 | 待核对 | 共享 | 2.1.325 · 2801 | `` Fixed background MCP tasks that stopped updating after another call to the same server lost the connection, when a later call reconnects `` | 数据丢失 |  |
| CC-287-1ad5f8bfbe B4720 | 待核对 | 共享 | 2.1.287 · 5382 | `` Fixed organization per-tool permission ceilings being silently dropped for an MCP tool named `__proto__` `` | 数据丢失 |  |
| CC-281-4675e38c4a B4106 | 待核对 | 共享 | 2.1.281 · 6003 | `` Fixed the prompt cache being lost when an MCP server disconnects mid-conversation, or is still connecting after a resume, while tool search is off (for example behind a proxy or gateway) `` | 数据丢失 |  |
| CC-136-e4f79021ed B860 | 待核对 | 共享 | 2.1.136 · 9852 | `` Fixed MCP OAuth refresh tokens being lost when multiple servers refresh concurrently — users with several remote MCP servers should no longer need daily re-authentication `` | 数据丢失 |  |
| CC-118-75509f9f9d B567 | 待核对 | Mac | 2.1.118 · 10228 | `` Fixed macOS keychain race where a concurrent MCP token refresh could overwrite a freshly-refreshed OAuth token, causing unexpected "Please run /login" prompts `` | 数据丢失 |  |
| CC-337-0f7b5e2f5a B9076 | 待核对 | 共享 | 2.1.337 · 525 | `` Fixed signing in to an MCP server from VS Code, Claude Desktop or Remote Control deleting a still-working sign-in that another session had stored `` | 权限与隐私 |  |
| CC-326-b45b5f5078 B7081 | 待核对 | 共享 | 2.1.326 · 2397 | `` Fixed a failed MCP `headersHelper`, or one not run in an untrusted folder, making other sessions start without that server, for most servers with no stored OAuth refresh token `` | 权限与隐私 |  |
| CC-325-f045c33ba9 B6992 | 待核对 | 共享 | 2.1.325 · 2815 | `` Fixed deny and ask permission rules starting with `mcp__plugin_*_` missing a plugin's MCP server or tool spelled in another letter case `` | 权限与隐私 |  |
| CC-325-005e7a96cf B6975 | 待核对 | 共享 | 2.1.325 · 2798 | `` Fixed MCP elicitation requests being cancelled without asking in headless mode after a server's connection was replaced during a tool call `` | 权限与隐私 |  |
| CC-325-f693109675 B6943 | 待核对 | 共享 | 2.1.325 · 2766 | `` Fixed startup warnings about permission rules and the "N MCP servers need authentication" notice being recorded as seen when they were scrolled out of view `` | 权限与隐私 |  |
| CC-321-4dca1bbf75 B6548 | 待核对 | 共享 | 2.1.321 · 3196 | `` Fixed MCP OAuth requests sending secrets such as refresh tokens to another host when a server redirected them `` | 权限与隐私 |  |
| CC-311-5e7c65293a B6029 | 待核对 | 共享 | 2.1.311 · 3904 | `` Fixed `/mcp` showing "authenticated" for a remote server that Claude Code sends no credentials to `` | 权限与隐私 |  |
| CC-286-09c09e7ca6 B4638 | 待核对 | 共享 | 2.1.286 · 5484 | `` Fixed MCP error messages showing a credential's value when "Bearer" or "Basic" came before its key name `` | 权限与隐私 |  |
| CC-281-6c9dbd9696 B4138 | 待核对 | Mac | 2.1.281 · 6035 | `` Fixed macOS credential writes dropping stored MCP OAuth tokens or deleting the keychain entry when the login keychain was locked (e.g. right after wake) `` | 权限与隐私 |  |
| CC-274-1308b7e4e6 B3782 | 待核对 | 共享 | 2.1.274 · 6524 | `` Fixed MCP connection errors and the MCP login tool's description showing secrets resolved from `${VAR}` placeholders in MCP configs `` | 权限与隐私 |  |
| CC-234-5ad2118581 B2602 | 待核对 | 共享 | 2.1.234 · 7865 | `` Fixed MCP diagnostics printing resolved secrets: scope-conflict warnings now show the configured `${VAR}` form, and connection-failure details show only the server origin `` | 权限与隐私 |  |
| CC-216-3993a1f8ec B2239 | 待核对 | 共享 | 2.1.216 · 8304 | `` Fixed MCP re-authenticate revoking working credentials before the new sign-in succeeds, and the reconnect needs-auth message in background sessions pointing at an unusable command `` | 权限与隐私 |  |
| CC-183-eec57cd96c B1672 | 待核对 | 共享 | 2.1.183 · 8968 | `` Fixed MCP servers requiring authentication exposing auth-stub tools to the model in headless/SDK mode `` | 权限与隐私 |  |
| CC-132-1071c5d328 B835 | 待核对 | 共享 | 2.1.132 · 9947 | `` Fixed unauthorized claude.ai MCP connectors showing as "failed" instead of "needs auth", and headless `-p` mode retrying non-transient 4xx connection failures `` | 权限与隐私 |  |
| CC-119-331638b693 B613 | 待核对 | 共享 | 2.1.119 · 10186 | `` Fixed MCP OAuth client secret stored via `--client-secret` not being sent during token exchange for servers requiring `client_secret_post` `` | 权限与隐私 |  |
| CC-299-7619dc2c01 B5515 | 待核对 | 共享 | 2.1.299 · 4562 | `` Fixed MCP tool calls in headless and SDK sessions sometimes failing or running twice when a background reconnect closed the connection they were running on `` | 中断与重复执行 |  |
| CC-287-b359af6a82 B4746 | 待核对 | 共享 | 2.1.287 · 5408 | `` Fixed an MCP connector tool call occasionally running twice, or the connector's calls failing until restart, when its server changed which MCP protocol version it supports `` | 中断与重复执行 |  |
| CC-283-2e8ed3eafc B4329 | 待核对 | 共享 | 2.1.283 · 5812 | `` Fixed stdio MCP servers being left running when the session ended while they were still starting `` | 中断与重复执行 |  |
| CC-341-3f947e966e B9355 | 待核对 | 共享 | 2.1.341 · 217 | `` Fixed freezes when you expand a very large diff, import another agent's settings with thousands of MCP servers, or change thousands of files that a `FileChanged` hook watches `` | 主流程阻塞 |  |
| CC-332-5726c1284b B8163 | 待核对 | 共享 | 2.1.332 · 1507 | `` Fixed SSE MCP servers hanging or refusing every tool call after their event stream was cut and came back on a new endpoint or not at all, until reconnected by hand `` | 主流程阻塞 |  |
| CC-332-7412d98263 B8160 | 待核对 | 共享 | 2.1.332 · 1504 | `` Fixed the terminal freezing, and ignoring Ctrl+C, while a local MCP server floods its standard output `` | 主流程阻塞 |  |
| CC-329-efa168a948 B7761 | 待核对 | 共享 | 2.1.329 · 1943 | `` Fixed background MCP tasks that stalled after a slow reconnect: Claude Code now reconnects most HTTP MCP servers by itself when one is left on an older protocol version `` | 主流程阻塞 |  |
| CC-325-a3ccbbcd21 B6977 | 待核对 | 共享 | 2.1.325 · 2800 | `` Fixed an MCP task getting stuck after its question was closed with Esc or asked again: the footer now says it needs your input, and Enter in `/tasks` shows the question again `` | 主流程阻塞 |  |
| CC-293-46f1069de1 B5169 | 待核对 | 共享 | 2.1.293 · 4889 | `` Fixed a memory leak where an HTTP MCP connection kept every request it had sent until it closed `` | 主流程阻塞 |  |
| CC-290-701c111c9b B5014 | 待核对 | 共享 | 2.1.290 · 5149 | `` Fixed a stall when an MCP server's tool listing contains very long runs of combining characters `` | 主流程阻塞 |  |
| CC-290-d269a10eed B5002 | 待核对 | 共享 | 2.1.290 · 5137 | `` Fixed unbounded memory use when an HTTP MCP server sends a very large response `` | 主流程阻塞 |  |
| CC-217-76fab29644 B2263 | 待核对 | 共享 | 2.1.217 · 8265 | `` Fixed a memory leak where truncated MCP tool outputs kept the full untruncated result in memory for the rest of the session `` | 主流程阻塞 |  |
| CC-139-66b8341f8d B930 | 待核对 | 共享 | 2.1.139 · 9807 | `` Fixed unbounded memory growth when an HTTP/SSE MCP server streams non-protocol data — response bodies now capped at 16 MB per SSE frame `` | 主流程阻塞 |  |
| CC-132-399a884592 B833 | 待核对 | 共享 | 2.1.132 · 9945 | `` Fixed unbounded memory growth (10GB+ RSS) when a stdio MCP server writes non-protocol data to stdout `` | 主流程阻塞 |  |
| CC-118-331f1d5edb B562 | 待核对 | 共享 | 2.1.118 · 10223 | `` Fixed `/mcp` menu hiding OAuth Authenticate/Re-authenticate actions for servers configured with `headersHelper`, and HTTP/SSE MCP servers with custom headers being stuck in "needs authentication" after a transient 401 `` | 主流程阻塞 |  |
| CC-110-8d675ad8da B401 | 待核对 | 共享 | 2.1.110 · 10406 | `` Fixed MCP tool calls hanging indefinitely when the server connection drops mid-response on SSE/HTTP transports `` | 主流程阻塞 |  |
| CC-97-db9762f4c5 B223 | 待核对 | 共享 | 2.1.97 至 2.1.98 · 10639, 10579 | `` Fixed a crash in fullscreen mode when hovering over MCP tool results `` | 主流程阻塞 |  |
| CC-335-81307065cf B8802 | 已迁移 | 共享 | 2.1.335 · 858 | `` Fixed MCP servers with five-minute OAuth access tokens getting a token refresh before every request; short-lived tokens are now used for half their lifetime `` | 请求失败 | macOS · 短期令牌可使用至半程 · 4fa7ba92d · [验收](macOS验收/CC-335-81307065cf/验收记录.md) |
| CC-302-10aa2d514d B5735 | 待核对 | 共享 | 2.1.302 · 4265 | `` Fixed MCP servers showing no tools, or every tool call failing, when the server negotiates protocol version 2026-07-28 but omits `resultType`, `ttlMs` or `cacheScope` `` | 请求失败 |  |
| CC-281-ef144861a2 B4101 | 待核对 | 共享 | 2.1.281 · 5998 | `` Fixed resumed sessions re-sending earlier turns in a changed form (a parallel tool-call turn, an MCP tool call's input or a tool-search result while its server was still reconnecting, or a tool-search result whose loading turn was interrupted), which could make the API drop the conversation's prior reasoning `` | 请求失败 |  |
| CC-233-71116881a2 B2575 | 待核对 | 共享 | 2.1.233 · 7912 | `` Fixed MCP v2 connections endlessly reopening the subscriptions/listen stream against servers that terminate long-held streams on a fixed timeout (e.g. serverless hosts) `` | 请求失败 |  |
| CC-225-d9457cdbed B2454 | 待核对 | Mac | 2.1.225 · 8057 | `` Fixed MCP OAuth servers on macOS intermittently failing with a burst of 401 errors, as if never authenticated, after a keychain read timed out `` | 请求失败 |  |
| CC-141-6bc002d4e9 B1020 | 待核对 | 共享 | 2.1.141 · 9754 | `` Fixed MCP HTTP/SSE servers returning 403 on connect showing as "failed" instead of "needs auth" `` | 请求失败 |  |
| CC-323-724615592c B6734 | 待核对 | 共享 | 2.1.323 · 2962 | `` Fixed earlier MCP tool calls missing from a resumed conversation, and lines repeating in scrollback, when the server connects late `` | 恢复与上下文 |  |
| CC-299-1af329df59 B5450 | 待核对 | Linux | 2.1.299 · 4497 | `` Fixed sign-in, MCP servers and project trust appearing lost on Linux after a sandboxed command left an empty `.config.json` in the config directory `` | 数据丢失 |  |

<a id="priority-1"></a>
### 会话与历史（130）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-6dabbe81a8 B9518 | 待核对 | 共享 | 2.1.346 · 11 | `` Fixed "Summarize from here" in `/rewind` losing part of the conversation when you pick a message that comes before an earlier summary `` | 数据丢失 |  |
| CC-339-38dc676399 B9201 | 待核对 | 共享 | 2.1.339 · 404 | `` Fixed Claude not being told when a message it sent to another session on the same computer was lost because that session ended before reading it `` | 数据丢失 |  |
| CC-337-46ed4b7fe8 B9091 | 待核对 | 共享 | 2.1.337 · 540 | `` Fixed conversations being lost at exit when `claude` ran in a terminal opened by another Claude Code session `` | 数据丢失 |  |
| CC-332-0ebcf841b4 B8216 | 待核对 | 共享 | 2.1.332 · 1563 | `` Fixed `~/.claude.json` being reported as corrupted when another session was in the middle of saving it `` | 数据丢失 |  |
| CC-332-5aa7a8ef7b B8196 | 待核对 | 共享 | 2.1.332 · 1540 | `` Fixed a resumed conversation sometimes missing its last messages after a crash or kill on Bedrock, Google Cloud's Agent Platform, Foundry and other third-party providers `` | 数据丢失 |  |
| CC-328-e338ff4c22 B7643 | 待核对 | 共享 | 2.1.328 · 2102 | `` Fixed a waiting permission prompt being lost, and its answer ignored, when a remote session restarted while the service was slow `` | 数据丢失 |  |
| CC-327-767b02ec32 B7454 | 待核对 | 共享 | 2.1.327 · 2228 | `` Fixed cases where a session resumed after an empty reply or a killed command lost an answer, or brought back a rewound prompt, after another crash or a move to the background `` | 数据丢失 |  |
| CC-326-e5b57ce140 B7209 | 待核对 | 共享 | 2.1.326 · 2526 | `` Fixed code or a diff pasted into a prompt losing its indentation in the transcript, and a pasted diff's added lines showing as removed `` | 数据丢失 |  |
| CC-326-000cffbecb B7101 | 待核对 | 共享 | 2.1.326 · 2418 | `` Fixed `/rewind`: Esc now cancels its summary, its list shows more than one past prompt in fullscreen, and a long prompt no longer hides its warning about losing later file changes `` | 数据丢失 |  |
| CC-326-cf6ce9aaa9 B7094 | 待核对 | 共享 | 2.1.326 · 2411 | `` Fixed resumed sessions losing earlier conversation history when Claude Code ran low on memory `` | 数据丢失 |  |
| CC-323-f326cbe5e8 B6765 | 待核对 | 共享 | 2.1.323 · 2993 | `` Fixed a case where part of a saved session could be lost on NFS or FUSE file systems when Claude Code discarded a reply `` | 数据丢失 |  |
| CC-317-81b0c57f87 B6288 | 待核对 | 共享 | 2.1.317 · 3589 | `` Fixed very long conversations losing their earlier summary when compaction had to shorten its own request `` | 数据丢失 |  |
| CC-317-e38c2d7675 B6266 | 待核对 | 共享 | 2.1.317 · 3567 | `` Fixed session titles being lost in cloud and SDK sessions when a new message or Stop arrived while the title was generating `` | 数据丢失 |  |
| CC-314-4244eddc1b B6160 | 样本一致 | 共享 | 2.1.314 · 3757 | `` Fixed a rare case where a deleted session could reappear in the resume list as an almost empty entry `` | 数据丢失 | macOS · 回复后删除文件，退出未重建 · [验收](macOS验收/CC-314-4244eddc1b/验收记录.md) |
| CC-300-a3d9bc27b9 B5627 | 待核对 | 共享 | 2.1.300 · 4407 | `` Fixed resuming a headless or Agent SDK session losing its compaction summary or bringing back pre-compaction history, when the compaction followed a retried or unfinished reply in the same turn `` | 数据丢失 |  |
| CC-299-162551646d B5477 | 待核对 | 共享 | 2.1.299 · 4524 | `` Fixed long conversations losing newly attached images on every turn after one oversized image was refused by the API `` | 数据丢失 |  |
| CC-295-347e4a7bd1 B5307 | 待核对 | 共享 | 2.1.295 · 4828 | `` Fixed the prompt sent after a `/rewind` being lost, and the removed turns coming back, when the session was moved to the background or resumed after being killed `` | 数据丢失 |  |
| CC-295-7efafe11ae B5302 | 待核对 | 共享 | 2.1.295 · 4823 | `` Fixed a stopped scheduled task coming back on resume after a rewind, and a scheduled task being lost on resume after Esc or a rewind following a compaction `` | 数据丢失 |  |
| CC-293-d7014d47b4 B5170 | 待核对 | 共享 | 2.1.293 · 4890 | `` Fixed a message sent while Claude was working being lost when `←` moved the session to the background; if a queued message can't move, `←` now stays put and says so `` | 数据丢失 |  |
| CC-291-2be2b6b486 B5086 | 待核对 | 共享 | 2.1.291 · 5040 | `` Fixed a regression in 2.1.288 where the last messages of a session could be lost when quitting `` | 数据丢失 |  |
| CC-283-a127d74f2e B4327 | 部分覆盖 | 共享 | 2.1.283 · 5810 | `` Fixed SDK sessions losing a deferred tool call or finished tool result when a turn ended early, a held approval prompt after a worker restart, and a non-streaming fallback's `result.usage` `` | 数据丢失 | macOS · SDK 非流式回退用量已计入结果，工具和审批恢复待核 · 1b59e646c · [验收](macOS验收/CC-283-a127d74f2e/验收记录.md) |
| CC-274-f145ec1c71 B3747 | 待核对 | 共享 | 2.1.274 · 6489 | `` Fixed sessions getting stuck endlessly retrying "unexpected tool_use_id" 400 errors: corrupted transcripts now self-heal where possible, and otherwise a clear error (with a `/rewind` hint) ends the loop `` | 数据丢失 |  |
| CC-271-3146d0a612 B3636 | 待核对 | 共享 | 2.1.271 · 6694 | `` Fixed `/model` warning about losing the conversation cache when switching back to the model the conversation actually ran on `` | 数据丢失 |  |
| CC-269-4900395e8e B3539 | 待核对 | 共享 | 2.1.269 · 6782 | `` Fixed resumed headless sessions losing a turn's replies when the model was switched or a request was retried mid-turn `` | 数据丢失 |  |
| CC-248-c54435555b B2953 | 待核对 | 共享 | 2.1.248 · 7466 | `` Fixed a prompt-cache miss (and lost extended-thinking context) roughly once an hour in long sessions, caused by tool definitions being re-rendered after an OAuth token refresh `` | 数据丢失 |  |
| CC-218-b70e312374 B2296 | 待核对 | 共享 | 2.1.218 · 8239 | `` Fixed pull request events occasionally being lost when a session exited immediately after creating or linking a PR `` | 数据丢失 |  |
| CC-212-08a8569188 B2148 | 待核对 | 共享 | 2.1.212 · 8405 | `` Fixed streaming-mode control requests being marked complete before their handler finished, which could lose the request on session restart `` | 数据丢失 |  |
| CC-208-7c88efe0d8 B2018 | 待核对 | 共享 | 2.1.208 · 8520 | `` Fixed replies typed to a background agent being lost when delivery fails — the text is now saved and delivered when the session restarts `` | 数据丢失 |  |
| CC-176-ac2bccd8fa B1584 | 待核对 | 共享 | 2.1.176 · 9075 | `` Fixed background-session respawn rejecting malformed resume IDs from corrupted state files `` | 数据丢失 |  |
| CC-154-e32ffd3100 B1314 | 待核对 | 共享 | 2.1.154 · 9397 | `` Fixed background-session classifier losing the user's goal when a scheduled `/command` fires `` | 数据丢失 |  |
| CC-133-f76f9bdc15 B845 | 待核对 | 共享 | 2.1.133 · 9909 | `` Fixed parallel sessions all dead-ending at 401 after a refresh-token race wiped shared credentials `` | 数据丢失 |  |
| CC-111-b7e99a3f98 B448 | 待核对 | 共享 | 2.1.111 · 10382 | `` Fixed `/clear` dropping the session name set by `/rename`, causing statusline output to lose `session_name` `` | 数据丢失 |  |
| CC-97-4a8da02141 B214 | 待核对 | 共享 | 2.1.97 · 10630 | `` Fixed `--resume` cache misses and lost mid-turn input from attachment messages not being saved to the transcript `` | 数据丢失 |  |
| CC-97-2d2cefa4f2 B212 | 待核对 | 共享 | 2.1.97 至 2.1.98 · 10628, 10582 | `` Fixed several `/resume` picker issues: `--resume <name>` opening uneditable, filter reload wiping search state, empty list swallowing arrow keys, cross-project staleness, and transient task-status text replacing conversation summaries `` | 数据丢失 |  |
| CC-334-3b011e4dcd B8658 | 待核对 | 共享 | 2.1.334 · 1039 | `` Fixed /resume renaming or previewing the wrong session after collapsing and reopening its group `` | 权限与隐私 |  |
| CC-292-304fc2c540 B5112 | 待核对 | 共享 | 2.1.292 · 4970 | `` Fixed cross-session delivery notices showing two sessions with similar names as one recipient, and the expiry notice blaming the desktop app when a terminal session let the message lapse `` | 权限与隐私 |  |
| CC-292-0d0d5a4ceb B5095 | 待核对 | 共享 | 2.1.292 · 4952 | `` Fixed a managed sandbox read-deny path (and user ones beside it) that appears or re-points mid-session not dropping project grants inside it or ending credential injection from files it covers `` | 权限与隐私 |  |
| CC-288-0c67b16a11 B4834 | 待核对 | 共享 | 2.1.288 · 5302 | `` Fixed a Stop during Bedrock credential lookup sometimes moving the session to a fallback model instead of ending the request `` | 权限与隐私 |  |
| CC-286-7d6dd47052 B4640 | 待核对 | 共享 | 2.1.286 · 5486 | `` Fixed redacted logs and transcripts showing a secret whose key name has an invisible character inside, such as a zero-width space `` | 权限与隐私 |  |
| CC-271-20e2c07c36 B3634 | 待核对 | 共享 | 2.1.271 · 6692 | `` Fixed cross-session messages held by the receiving session's permission-mode policy leaving no trace: headless senders now get a delivery notice, and `SendMessage` results no longer imply it was read `` | 权限与隐私 |  |
| CC-243-4b955f2fc3 B2808 | 待核对 | 共享 | 2.1.243 · 7632 | `` Fixed cross-session messaging silently turning off inside user namespaces and rootless containers after the 2.1.232 socket-directory hardening `` | 权限与隐私 |  |
| CC-228-c250ebcc60 B2473 | 待核对 | 共享 | 2.1.228 · 8024 | `` Fixed cross-session messaging sometimes starting without an inbox in the first session after install or upgrade `` | 权限与隐私 |  |
| CC-225-4d334755a3 B2456 | 待核对 | 共享 | 2.1.225 · 8059 | `` Fixed cross-session messages staying parked without a notice or expiry in headless sessions and during startup `` | 权限与隐私 |  |
| CC-224-382265aeaf B2427 | 部分覆盖 | 共享 | 2.1.224 · 8078 | `` Fixed long (>200 char) project paths resolving to another project's session directory under a shared sanitized prefix; session list, rename, fork, delete and `/resume` no longer cross projects `` | 权限与隐私 | macOS · 已隔离长路径会话列表与项目内查找，管理操作待验 · 0afc6e042 · [验收](macOS验收/CC-224-382265aeaf/验收记录.md) |
| CC-214-aad47efd39 B2193 | 待核对 | 共享 | 2.1.214 · 8352 | `` Fixed scheduled tasks refusing their own configured prompt as untrusted input — the fired prompt is now delivered as the session's assigned task `` | 权限与隐私 |  |
| CC-211-e9f557e851 B2092 | 待核对 | 共享 | 2.1.211 · 8437 | `` Fixed parallel Claude Code sessions all logging out simultaneously after wake-from-sleep when many sessions share one credential store `` | 权限与隐私 |  |
| CC-178-2ff5b841db B1604 | 待核对 | 共享 | 2.1.178 · 9046 | `` Fixed model requests continuing to fail with auth errors after credentials were refreshed outside the session, due to a stale cached request configuration `` | 权限与隐私 |  |
| CC-163-eefee02376 B1456 | 待核对 | 共享 | 2.1.163 · 9224 | `` Fixed org-managed permission rules not applying for the entire session when the managed settings fetch completed during startup on a fresh config directory `` | 权限与隐私 |  |
| CC-162-7dbe7e6815 B1437 | 待核对 | 共享 | 2.1.162 · 9258 | `` Fixed cross-session messaging (`SendMessage`) silently breaking when `CLAUDE_CODE_TMPDIR` or `$TMPDIR` points at a deep directory `` | 权限与隐私 |  |
| CC-141-68e4f4471d B1014 | 待核对 | 共享 | 2.1.141 · 9748 | `` Fixed desktop and third-party provider sessions incorrectly inheriting `apiKeyHelper`/`ANTHROPIC_AUTH_TOKEN` from host managed-settings `` | 权限与隐私 |  |
| CC-339-4f4fdf6ec5 B9179 | 待核对 | 共享 | 2.1.339 · 382 | `` Fixed the first message after a pause, or after resuming a session, occasionally being sent twice and counted twice toward usage `` | 中断与重复执行 |  |
| CC-337-9efa517fec B9059 | 待核对 | 共享 | 2.1.337 · 508 | `` Fixed `/loop` and other session-only scheduled tasks running twice after forking a session that is still open `` | 中断与重复执行 |  |
| CC-326-cd88f3882c B7099 | 待核对 | 共享 | 2.1.326 · 2416 | `` Fixed `/rewind` restoring only some files after running `/branch` twice while a slow backup copy was still running `` | 中断与重复执行 |  |
| CC-323-a92a08d2e7 B6708 | 待核对 | 共享 | 2.1.323 · 2936 | `` Fixed the `awsAuthRefresh` or `gcpAuthRefresh` command sometimes running twice for one request when three or more sessions needed a fresh sign-in at once `` | 中断与重复执行 |  |
| CC-299-1eecd5eb0f B5484 | 待核对 | 共享 | 2.1.299 · 4531 | `` Fixed a regression in 2.1.296 where cloud and headless sessions could run an approved tool call twice if a new message arrived as the session resumed after a restart `` | 中断与重复执行 |  |
| CC-281-398e34bd00 B4131 | 已迁移 | 共享 | 2.1.281 · 6028 | `` Fixed CLAUDE.md and rules files from an `--add-dir` directory inside the working directory being sent to the model twice in headless and SDK sessions `` | 中断与重复执行 | macOS · 已加载的额外目录说明和通用规则不再重复发送 · 66027e0cf · [验收](macOS验收/CC-281-398e34bd00/验收记录.md) |
| CC-261-1af545ef3b B3290 | 待核对 | 共享 | 2.1.261 · 7095 | `` Fixed SDK and cloud sessions ignoring a Stop or interrupt sent just after the first prompt, before the turn had started; the turn now stops instead of running to completion `` | 中断与重复执行 |  |
| CC-340-a5e68a9c56 B9296 | 待核对 | 共享 | 2.1.340 · 311 | `` Fixed `pkill` and `kill` commands that Claude runs sometimes crashing the desktop app or ending their own session `` | 主流程阻塞 |  |
| CC-337-e5484b36e9 B9116 | 待核对 | 共享 | 2.1.337 · 565 | `` Fixed a crash when giving up a search in the transcript view (`ctrl+o`) that began deep in a long message `` | 主流程阻塞 |  |
| CC-334-2194035fa6 B8668 | 待核对 | 共享 | 2.1.334 · 1049 | `` Fixed a freeze when opening the transcript after tool output with very deeply nested JSON `` | 主流程阻塞 |  |
| CC-333-52c07a1e7a B8380 | 待核对 | 共享 | 2.1.333 · 1307 | `` Fixed memory growth and a freeze at the next turn when a language server republishes diagnostics while the session is idle or running a long command `` | 主流程阻塞 |  |
| CC-333-629a6ca44f B8345 | 待核对 | 共享 | 2.1.333 · 1272 | `` Fixed `!` commands in cloud and headless sessions hanging for ten minutes when the command reads standard input `` | 主流程阻塞 |  |
| CC-332-504c59e485 B8169 | 待核对 | 共享 | 2.1.332 · 1513 | `` Fixed resuming a session and `/stats` freezing for seconds when a transcript holds many damaged lines `` | 主流程阻塞 |  |
| CC-332-49896f09fc B8162 | 待核对 | 共享 | 2.1.332 · 1506 | `` Fixed a long freeze when opening a rewind point after a large tracked file was rewritten `` | 主流程阻塞 |  |
| CC-330-fdf8b0e9be B7882 | 待核对 | 共享 | 2.1.330 · 1789 | `` Fixed Claude Code freezing for up to several minutes right after compacting a very long conversation `` | 主流程阻塞 |  |
| CC-327-b244e94537 B7467 | 待核对 | 共享 | 2.1.327 · 2241 | `` Fixed a rare display fault that could freeze the screen or end the session `` | 主流程阻塞 |  |
| CC-327-af31ddece9 B7455 | 待核对 | 共享 | 2.1.327 · 2229 | `` Fixed a remote session forgetting messages sent after Stop was pressed during a restart, if Claude Code then crashed `` | 主流程阻塞 |  |
| CC-326-2161959a96 B7204 | 待核对 | 共享 | 2.1.326 · 2521 | `` Fixed the screen freezing for seconds when showing long newly created files in the permission prompt and the Ctrl+O transcript `` | 主流程阻塞 |  |
| CC-326-baaca9772d B7171 | 待核对 | 共享 | 2.1.326 · 2488 | `` Fixed background agents being told you refused their tool call when a session ended by Ctrl+C twice at the exit dialog, or after an interface crash `` | 主流程阻塞 |  |
| CC-326-3c08ef456a B7132 | 待核对 | 共享 | 2.1.326 · 2449 | `` Fixed Ctrl+C twice doing nothing on the first-run theme choice, and freezing the terminal on setup screens or a background session at its startup question `` | 主流程阻塞 |  |
| CC-326-bf9a22ef80 B7113 | 待核对 | 共享 | 2.1.326 · 2430 | `` Fixed image-heavy sessions on Vertex AI getting stuck on a 400 error about the request size exceeding a 30 MB limit, instead of compacting and retrying `` | 主流程阻塞 |  |
| CC-323-754364fc3b B6786 | 待核对 | 共享 | 2.1.323 · 3014 | `` Fixed the `/rewind` list on network paths and hung folders: it named every tracked file as changed, was slow to show labels, and showed none at all when a file read never returned `` | 主流程阻塞 |  |
| CC-318-e1c8b933ca B6351 | 待核对 | 共享 | 2.1.318 · 3485 | `` Fixed `claude remote-control` hosts, the background daemon and self-hosted runners failing to start new sessions (`spawn ENOENT`) after an update or version cleanup removed the binary of a still-running process `` | 主流程阻塞 |  |
| CC-314-a730d0aa18 B6108 | 待核对 | 共享 | 2.1.314 · 3705 | `` Fixed Bedrock sessions with many images failing every turn and `/compact` with "400 Input is too long." instead of removing older images and compacting `` | 主流程阻塞 |  |
| CC-299-5cca27a022 B5503 | 待核对 | 共享 | 2.1.299 · 4550 | `` Fixed a file attached to a message in a remote session being left out when its download stalled part way; the download is now tried again `` | 主流程阻塞 |  |
| CC-290-df7c513607 B5008 | 待核对 | 共享 | 2.1.290 · 5143 | `` Fixed the rewind menu (Esc Esc / `/rewind`) freezing for hundreds of milliseconds per keypress when the conversation contains a very large pasted stack trace or source file `` | 主流程阻塞 |  |
| CC-290-ca30f4ea47 B4922 | 待核对 | 共享 | 2.1.290 · 5056 | `` Fixed long sessions with hundreds of images getting stuck on "Request rejected as unprocessable by the model" errors `` | 主流程阻塞 |  |
| CC-285-05f8ea5d28 B4556 | 待核对 | 共享 | 2.1.285 · 5624 | `` Fixed a brief freeze (up to a second) partway through long sessions outside fullscreen mode, which came back after `/clear` or `/compact` `` | 主流程阻塞 |  |
| CC-281-22fe09a68c B4099 | 待核对 | 共享 | 2.1.281 · 5996 | `` Fixed a crash ("unrecoverable interface error") that could end a session while an API request was being retried `` | 主流程阻塞 |  |
| CC-277-cea8242c8e B3914 | 待核对 | 共享 | 2.1.277 · 6293 | `` Fixed `claude -p` and Agent SDK sessions that could hang with no result after an internal error; they now report the error and exit with code 1 `` | 主流程阻塞 |  |
| CC-243-a8d36aeeb9 B2812 | 待核对 | 共享 | 2.1.243 · 7636 | `` Fixed sessions going silent for 10+ minutes when the Anthropic API never starts a response: the request now times out after ~3 minutes, retries once, then shows `API Error: No response from API` `` | 主流程阻塞 |  |
| CC-223-08d602b619 B2413 | 待核对 | 共享 | 2.1.223 · 8117 | `` Fixed forked background agents getting stuck "already resuming" for the rest of the session when rebuilding the fork's parent prompt failed during resume `` | 主流程阻塞 |  |
| CC-216-c747a3ea0c B2223 | 待核对 | 共享 | 2.1.216 · 8287 | `` Fixed a slowdown in long sessions where message normalization cost grew quadratically with the number of turns, causing multi-second stalls and slow resumes `` | 主流程阻塞 |  |
| CC-210-4733568aa4 B2064 | 待核对 | 共享 | 2.1.210 · 8481 | `` Fixed a session crash when a tool's result renderer returned a numeric bigint value or plain text instead of a UI element `` | 主流程阻塞 |  |
| CC-208-bda1bb85d1 B2030 | 待核对 | 共享 | 2.1.208 · 8534 | `` Fixed repeated "No completion record was found" notices on session resume — orphaned background tasks now collapse into a single summary `` | 主流程阻塞 |  |
| CC-208-a10751e517 B2021 | 待核对 | 共享 | 2.1.208 · 8523 | `` Fixed supervised and background sessions crashing when a server closed an HTTP/2 connection with a GOAWAY while requests were in flight `` | 主流程阻塞 |  |
| CC-206-f5206a1055 B1975 | 待核对 | 共享 | 2.1.206 · 8604 | `` Fixed desktop sessions getting stuck showing "running" after a slash command was sent mid-turn `` | 主流程阻塞 |  |
| CC-181-74bdc10648 B1637 | 待核对 | Mac | 2.1.181 · 8992 | `` Fixed macOS TUI freezing at session start (Ctrl+C unresponsive) when Spotlight is busy reindexing `` | 主流程阻塞 |  |
| CC-179-73f773557f B1619 | 待核对 | 共享 | 2.1.179 · 9025 | `` Fixed remote session background tasks appearing stuck as "still running" between turns `` | 主流程阻塞 |  |
| CC-153-4962cf97d5 B1270 | 待核对 | 共享 | 2.1.153 · 9436 | `` Fixed a hang where the CLI could fail to exit when stdin was closed without EOF in stream-json mode, leaving a stale session marker behind `` | 主流程阻塞 |  |
| CC-152-c0c04fe180 B1253 | 待核对 | 共享 | 2.1.152 · 9491 | `` Fixed sessions getting stuck after a model or login switch left stale thinking-block signatures in history; now stripped proactively with a retry safety-net `` | 主流程阻塞 |  |
| CC-149-1e2fc1e3e9 B1212 | 待核对 | 共享 | 2.1.149 · 9516 | `` Fixed Ctrl+O transcript view freezing at the moment it was opened instead of tailing new messages `` | 主流程阻塞 |  |
| CC-136-b65d516952 B877 | 待核对 | 共享 | 2.1.136 · 9869 | `` Fixed a renderer crash when a tool's collapsibility classification changes mid-session `` | 主流程阻塞 |  |
| CC-121-4534f18f79 B675 | 待核对 | 共享 | 2.1.121 · 10109 | `` Fixed unbounded memory growth (multi-GB RSS) when processing many images in a session `` | 主流程阻塞 |  |
| CC-101-a37c497061 B296 | 待核对 | 共享 | 2.1.101 · 10520 | `` Fixed a memory leak where long sessions retained dozens of historical copies of the message list in the virtual scroller `` | 主流程阻塞 |  |
| CC-90-9af07e58b4 B121 | 待核对 | 共享 | 2.1.90 · 10737 | `` Fixed an infinite loop where the rate-limit options dialog would repeatedly auto-open after hitting your usage limit, eventually crashing the session `` | 主流程阻塞 |  |
| CC-89-f9d1579860 B78 | 待核对 | 共享 | 2.1.89 · 10768 | `` Fixed LSP server zombie state after crash — server now restarts on next request instead of failing until session restart `` | 主流程阻塞 |  |
| CC-89-529b815f7b B77 | 待核对 | 共享 | 2.1.89 · 10767 | `` Fixed a crash when removing a message from very large session files (over 50MB) `` | 主流程阻塞 |  |
| CC-325-e8f6737756 B6935 | 待核对 | 共享 | 2.1.325 · 2758 | `` Fixed sessions on many third-party gateways and Foundry stopping with a context length error on every turn instead of compacting `` | 请求失败 |  |
| CC-286-02d445f270 B4632 | 待核对 | 共享 | 2.1.286 · 5478 | `` Fixed refusal and `--fallback-model` retries failing when the fallback model can't run fast; they now run at standard speed, with a one-time notice in interactive sessions `` | 请求失败 |  |
| CC-257-0dfc58c8ce B3125 | 待核对 | 共享 | 2.1.257 · 7322 | `` Fixed prompt-cache misses on every turn in long screenshot-heavy sessions once images exceeded the per-request size cap `` | 请求失败 |  |
| CC-203-1449da8425 B1906 | 待核对 | 共享 | 2.1.203 · 8656 | `` Fixed a memory and per-turn CPU regression in interactive sessions: the context-usage indicator no longer re-analyzes the entire transcript after every turn `` | 请求失败 |  |
| CC-126-61a50ac408 B730 | 待核对 | 共享 | 2.1.126 · 10046 | `` Fixed background and remote sessions falsely aborting with "Stream idle timeout" during long model thinking pauses `` | 请求失败 |  |
| CC-346-2605d1191f B9519 | 待核对 | 共享 | 2.1.346 · 12 | `` Fixed long conversations failing with "Prompt is too long" after a large `CLAUDE.md` changes, and summaries being cut off at the end when the model reaches its output limit `` | 恢复与上下文 |  |
| CC-341-92aa408611 B9342 | 待核对 | 共享 | 2.1.341 · 204 | `` Fixed compaction failing in conversations with many large images, and some turns that read many large files ending with "Autocompact is thrashing" `` | 恢复与上下文 |  |
| CC-327-bc70463a04 B7516 | 待核对 | 共享 | 2.1.327 · 2294 | `` Fixed n and N in transcript search skipping matches `` | 恢复与上下文 |  |
| CC-327-2ab118e0c6 B7459 | 待核对 | 共享 | 2.1.327 · 2233 | `` Fixed `/rewind` closing without a word when some files could not be restored `` | 恢复与上下文 |  |
| CC-319-fb0ccb028a B6459 | 待核对 | 共享 | 2.1.319 · 3368 | `` Fixed `/rewind` failing with "No files were restored" when restoring code to a checkpoint from before `/branch` `` | 恢复与上下文 |  |
| CC-318-5e53e540d0 B6360 | 待核对 | 共享 | 2.1.318 · 3494 | `` Fixed a restarted session re-sending a message that failed with an API error, ahead of the newer message waiting behind it `` | 恢复与上下文 |  |
| CC-317-d58d6fe0d0 B6297 | 待核对 | 共享 | 2.1.317 · 3598 | `` Fixed Claude sometimes not using a built-in tool in a resumed session after an earlier call failed because the tool was switched off `` | 恢复与上下文 |  |
| CC-310-98f25247bf B5976 | 待核对 | 共享 | 2.1.310 · 3961 | `` Fixed compaction after a "Prompt is too long" error keeping too much of a conversation with dense text, such as base64 or SVG, so the next request could fail again `` | 恢复与上下文 |  |
| CC-309-3182495bf6 B5919 | 待核对 | 共享 | 2.1.309 · 4002 | `` Fixed long tool output previews being cut through an emoji, leaving session transcripts that `jq` could not parse `` | 恢复与上下文 |  |
| CC-304-570ca2493e B5784 | 待核对 | 共享 | 2.1.304 · 4191 | `` Fixed a "Context limit reached" or "Prompt is too long" error after stopping a turn while Claude Code was compacting a conversation the API had rejected as too long `` | 恢复与上下文 |  |
| CC-302-78732341d7 B5721 | 待核对 | 共享 | 2.1.302 · 4251 | `` Fixed a "Prompt is too long" error when stopping a turn while the conversation was being compacted `` | 恢复与上下文 |  |
| CC-299-49a66791d4 B5430 | 待核对 | 共享 | 2.1.299 · 4477 | `` Fixed sessions on a gateway-specific model name behind a custom `ANTHROPIC_BASE_URL` ending with "Prompt is too long · automatic compaction failed" near 200K tokens instead of sending the request `` | 恢复与上下文 |  |
| CC-290-bd5727b400 B4968 | 待核对 | 共享 | 2.1.290 · 5103 | `` Fixed `claude respawn` re-sending an earlier message to a backgrounded session that has no saved transcript instead of starting it with an empty conversation `` | 恢复与上下文 |  |
| CC-290-cb8923123b B4947 | 待核对 | 共享 | 2.1.290 · 5082 | `` Fixed conversation compaction sometimes failing with a "null is not an object" error `` | 恢复与上下文 |  |
| CC-288-7653677bb1 B4807 | 待核对 | 共享 | 2.1.288 · 5275 | `` Fixed long conversations failing with "Prompt is too long" instead of auto-compacting when the last reply reported zero token usage `` | 恢复与上下文 |  |
| CC-284-be1bad7039 B4413 | 待核对 | 共享 | 2.1.284 · 5709 | `` Fixed "Prompt is too long" errors that persisted after compacting: when the compacted request is still too long, Claude Code now compacts once more, keeping less of the recent conversation `` | 恢复与上下文 |  |
| CC-282-b4728df60d B4253 | 待核对 | 共享 | 2.1.282 · 5903 | `` Fixed every request failing with a 400 error in conversations whose history holds web search results the API cannot decrypt (for example, from a turn answered through a third-party gateway) `` | 恢复与上下文 |  |
| CC-280-b08b7ecbbb B4020 | 待核对 | 共享 | 2.1.280 · 6197 | `` Fixed conversations failing on every turn with a "role 'system' must precede an 'assistant' message" API error `` | 恢复与上下文 |  |
| CC-257-95a62016f7 B3124 | 待核对 | 共享 | 2.1.257 · 7321 | `` Fixed `/model` and `/effort` showing a prompt-cache warning after rewinding a conversation back to empty `` | 恢复与上下文 |  |
| CC-246-c957ab0991 B2889 | 部分覆盖 | 共享 | 2.1.246 · 7584 | `` Fixed resumed sessions failing every turn with a 400 when the saved history contains tool blocks the Anthropic API does not accept (typically written by a third-party API proxy) `` | 恢复与上下文 | macOS · 历史调用缺失或非字符串名称已修，无效 ID 与空名称仍失败 · 1c59cc2a9 · [验收](macOS验收/CC-246-c957ab0991/验收记录.md) |
| CC-212-93f4c7220f B2158 | 待核对 | 共享 | 2.1.212 · 8415 | `` Fixed conversations with many images incorrectly failing with "Request too large" errors, and improved the error message to explain the actual cause `` | 恢复与上下文 |  |
| CC-208-0d25c94b29 B2020 | 待核对 | 共享 | 2.1.208 · 8522 | `` Fixed the context window (and auto-compact indicator) briefly resetting to 200k after the CLI auto-updates, causing a false "100% context used" when resuming long-context sessions `` | 恢复与上下文 |  |
| CC-172-e3bf853ba7 B1525 | 待核对 | 共享 | 2.1.172 · 9112 | `` Fixed a repeating "an image in the conversation could not be processed and was removed" error when the conversation contained multiple images `` | 恢复与上下文 |  |
| CC-116-c23cb17687 B518 | 待核对 | 共享 | 2.1.116 · 10300 | `` Fixed `/resume` silently showing an empty conversation on large session files instead of reporting the load error `` | 恢复与上下文 |  |
| CC-113-5ca16882f8 B488 | 待核对 | 共享 | 2.1.113 · 10341 | `` Fixed compacting a resumed long-context session failing with "Extra usage is required for long context requests" `` | 恢复与上下文 |  |
| CC-339-1b2e80d1a4 B9182 | 待核对 | Linux | 2.1.339 · 385 | `` Fixed conversations not being saved on encrypted Linux home folders when the project path is long `` | 数据丢失 |  |
| CC-327-5f85e73f03 B7474 | 待核对 | Linux | 2.1.327 · 2248 | `` Fixed a false crash report and exit code when a suspended session resumes, or at exit, where a Linux security policy blocks a process from signalling itself `` | 主流程阻塞 |  |

<a id="priority-2"></a>
### 任务与子代理（38）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-26fe954b89 B9522 | 待核对 | 共享 | 2.1.346 · 15 | `` Fixed subagents ending early, without a result, after they start a Monitor, and sometimes losing their task when they're resumed `` | 数据丢失 |  |
| CC-321-d548fe6609 B6563 | 待核对 | 共享 | 2.1.321 · 3211 | `` Fixed auto mode losing a background subagent's report that had started a turn when the conversation was compacted before Claude answered it `` | 数据丢失 |  |
| CC-319-a1bb694fd3 B6498 | 待核对 | 共享 | 2.1.319 · 3407 | `` Fixed a case where a background agent's later report was lost silently: the notification now says it was refused and how to ask for it `` | 数据丢失 |  |
| CC-290-d2fc36c6a4 B5017 | 待核对 | 共享 | 2.1.290 · 5152 | `` Fixed background subagents losing write and Bash access in their worktree after the main session enters or exits a different worktree `` | 数据丢失 |  |
| CC-280-2ef57d04c8 B4029 | 待核对 | 共享 | 2.1.280 · 6206 | `` Fixed a finished subagent's report being lost when the conversation that launched it was compacted before the report was read `` | 数据丢失 |  |
| CC-260-91cf4be503 B3239 | 待核对 | 共享 | 2.1.260 · 7180 | `` Fixed agent teams: an in-process teammate's transcript losing messages, or going blank, during long API retry waits (e.g. under `CLAUDE_CODE_RETRY_WATCHDOG`) as retry notices evicted real messages `` | 数据丢失 |  |
| CC-89-b7389f9e2c B80 | 待核对 | 共享 | 2.1.89 · 10770 | `` Fixed `/stats` undercounting tokens by excluding subagent usage, and losing historical data beyond 30 days when the stats cache format changes `` | 数据丢失 |  |
| CC-331-1613c8a641 B8043 | 待核对 | 共享 | 2.1.331 · 1673 | `` Fixed a permission rule on a subagent's model, such as `Agent(model:*)`, blocking Claude's follow-up message to a subagent started on this version with no model named `` | 权限与隐私 |  |
| CC-331-e49ac04b41 B8029 | 待核对 | 共享 | 2.1.331 · 1658 | `` Fixed Claude not being told when permission rules on the Agent tool dropped its queued message to a subagent that had already ended `` | 权限与隐私 |  |
| CC-299-651d24e5d0 B5436 | 待核对 | 共享 | 2.1.299 · 4483 | `` Fixed an agent teammate started without a description keeping part of a credential from its prompt in the task description shown for it `` | 权限与隐私 |  |
| CC-183-edfae3fd0b B1673 | 待核对 | 共享 | 2.1.183 · 8969 | `` Fixed tmux teammate panes failing to launch when the shell has slow rc-file initialization, and keystrokes typed during agent spawn leaking into the new tmux pane instead of the leader prompt `` | 权限与隐私 |  |
| CC-97-50df0a323b B217 | 待核对 | 共享 | 2.1.97 · 10633 | `` Fixed subagents with worktree isolation or `cwd:` override leaking their working directory back to the parent session's Bash tool `` | 权限与隐私 |  |
| CC-333-a48fb5fe3b B8391 | 待核对 | 共享 | 2.1.333 · 1319 | `` Fixed a remote MCP tool running twice when you move a session to the background while a background subagent waits for its task, on servers without custom headers `` | 中断与重复执行 |  |
| CC-316-7996f7dbf6 B6224 | 待核对 | 共享 | 2.1.316 · 3661 | `` Fixed `claude -p` text output sometimes not saying why auto mode stopped a turn when a background agent was still running `` | 中断与重复执行 |  |
| CC-311-ce5adc333a B5997 | 待核对 | 共享 | 2.1.311 · 3872 | `` Fixed `SubagentStop` hooks running about twice a minute for each running subagent instead of once when it finishes `` | 中断与重复执行 |  |
| CC-299-55cfb90be1 B5534 | 待核对 | 共享 | 2.1.299 · 4581 | `` Fixed background subagents in auto mode sometimes sending their final report twice, once as the result and once as a message `` | 中断与重复执行 |  |
| CC-286-66e7770086 B4647 | 待核对 | 共享 | 2.1.286 · 5493 | `` Fixed a message typed into a running subagent showing twice in its transcript after the subagent read it `` | 中断与重复执行 |  |
| CC-157-5cda31c99d B1364 | 待核对 | 共享 | 2.1.157 · 9362 | `` [IDE] Fixed clicking Stop while a background subagent is running not actually stopping it `` | 中断与重复执行 |  |
| CC-333-22dbe74e99 B8339 | 待核对 | 共享 | 2.1.333 · 1266 | `` Fixed the first prompt, subagents and `-p` waiting up to 10 minutes when `git status` is very slow or stalls; Claude now continues after 30 seconds `` | 主流程阻塞 |  |
| CC-321-49129da412 B6571 | 待核对 | 共享 | 2.1.321 · 3219 | `` Fixed a rare crash on permission prompts and background tasks `` | 主流程阻塞 |  |
| CC-290-4c21555bdf B4995 | 待核对 | Mac | 2.1.290 · 5130 | `` Fixed background agents failing with "Agent stalled" and Workflow tool subagents restarting from their prompt when a Mac woke from sleep `` | 主流程阻塞 |  |
| CC-257-762e663774 B3097 | 待核对 | 共享 | 2.1.257 · 7294 | `` Fixed the token counter freezing or crawling after switching to another subagent's transcript, and made background subagents' and teammates' counters update live while a response streams `` | 主流程阻塞 |  |
| CC-203-4a515de1f7 B1912 | 待核对 | 共享 | 2.1.203 · 8662 | `` Fixed background agents crash-looping when their working directory was deleted, replaced by a file, or became an invalid path — they now fail once with a clear error `` | 主流程阻塞 |  |
| CC-198-85953e3575 B1818 | 待核对 | 共享 | 2.1.198 · 8773 | `` Fixed agent teams: a teammate that dies on an API error now reports "failed" to the lead, and messaging a stuck teammate wakes it to retry immediately `` | 主流程阻塞 |  |
| CC-195-e52b67b8ce B1774 | 待核对 | 共享 | 2.1.195 · 8839 | `` Fixed reopening a crashed background task showing a blank screen for up to 5 seconds instead of its restart `` | 主流程阻塞 |  |
| CC-172-a7ce3c49fa B1529 | 待核对 | 共享 | 2.1.172 · 9116 | `` Fixed a background sub-agent staying stuck as "active" in the agent panel after a nested agent it spawned was stopped `` | 主流程阻塞 |  |
| CC-161-bcb2aeb84f B1413 | 待核对 | 共享 | 2.1.161 · 9287 | `` Fixed completed subagents getting stuck showing as running when an error occurs while finalizing their result `` | 主流程阻塞 |  |
| CC-143-1cc3d71c6d B1075 | 待核对 | Mac | 2.1.143 · 9661 | `` Fixed background agents false-positive worker-stall detection storm after host sleep or macOS App Nap `` | 主流程阻塞 |  |
| CC-119-40c0f60606 B608 | 待核对 | 共享 | 2.1.119 · 10181 | `` Fixed spinner staying on when a subagent task notification is orphaned in the queue `` | 主流程阻塞 |  |
| CC-114-ed2b1a785c B495 | 待核对 | 共享 | 2.1.114 · 10306 | `` Fixed a crash in the permission dialog when an agent teams teammate requested tool permission `` | 主流程阻塞 |  |
| CC-288-2b46077f2a B4806 | 部分覆盖 | 共享 | 2.1.288 · 5274 | `` Fixed mid-response API timeouts failing the turn: non-interactive sessions and subagents now continue from the partial response, and thinking-only responses are retried `` | 请求失败 | macOS · 主会话和子代理超时后续写正文，纯思考限次重试 · 1e75053ed · [验收](macOS验收/CC-288-2b46077f2a/验收记录.md) |
| CC-275-7f8d91b47a B3834 | 待核对 | 共享 | 2.1.275 · 6389 | `` Fixed `--forward-subagent-text` stream-json and SDK output dropping the messages of subagents spawned by a `context: fork` skill, and of forked skills invoked by a subagent or another forked skill `` | 请求失败 |  |
| CC-273-2526eb9465 B3708 | 待核对 | 共享 | 2.1.273 · 6609 | `` Fixed SDK and `--output-format stream-json` output dropping a subagent's remaining messages and final report after it is moved to the background mid-run (e.g. by `CLAUDE_AUTO_BACKGROUND_TASKS`) `` | 请求失败 |  |
| CC-183-231599b504 B1666 | 待核对 | 共享 | 2.1.183 · 8962 | `` Fixed `thinking.disabled.display: Extra inputs are not permitted` 400 errors on subagent spawns and session-title generation for affected configurations `` | 请求失败 |  |
| CC-113-044c564e23 B485 | 部分覆盖 | 共享 | 2.1.113 · 10338 | `` Fixed `CLAUDE_CODE_EXTRA_BODY` `output_config.effort` causing 400 errors on subagent calls to models that don't support effort and on Vertex AI `` | 请求失败 | macOS · 主会话和子代理过滤旧模型继承的 effort，Vertex AI 待验 · 7a4eac37d · [验收](macOS验收/CC-113-044c564e23/验收记录.md) |
| CC-327-59969d7eae B7482 | 待核对 | 共享 | 2.1.327 · 2260 | `` Fixed in-process agent teammates on a different model from the lead compacting at the lead's context limit and on the wrong model; they now use their own limit and model, at that model's rate `` | 恢复与上下文 |  |
| CC-286-bd61b4ceea B4652 | 待核对 | 共享 | 2.1.286 · 5498 | `` Fixed `/compact`, `/clear`, and `/rewind` typed while viewing a background agent's or teammate's transcript silently acting on the main conversation: a dialog now names the target and asks first `` | 恢复与上下文 |  |
| CC-261-d68b1f3525 B3296 | 待核对 | 共享 | 2.1.261 · 7101 | `` Fixed sustained high CPU usage when a background agent could not be resumed and its wake-up was retried in a tight loop `` | 恢复与上下文 |  |

<a id="priority-3"></a>
### 模型与请求（52）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-335-b25d307e14 B8765 | 待核对 | 共享 | 2.1.335 · 820 | `` Fixed charts misreading some cells: `(7` drawn as a negative number, `$1.2bn` without its multiple, `1e-400` and malformed durations as zero, and a first row lost from a table with no header `` | 数据丢失 |  |
| CC-281-90c9b86b07 B4110 | 样本一致 | 共享 | 2.1.281 · 6007 | `` Fixed the stop reason being lost when a proxy sends a trailing usage-only frame `` | 数据丢失 | macOS · 尾部仅用量帧时保留 result.stop_reason · [验收](macOS验收/CC-281-90c9b86b07/验收记录.md) |
| CC-143-ec8d8c0b4b B1064 | 待核对 | 共享 | 2.1.143 · 9650 | `` Fixed a corrupt `.credentials.json` with a non-array `scopes` value hanging the CLI on startup or silently aborting OAuth token refresh `` | 数据丢失 |  |
| CC-333-94317237d6 B8404 | 待核对 | 共享 | 2.1.333 · 1332 | `` Fixed requests on Google Cloud's Agent Platform hanging when a Google Cloud credential's executable is missing or is killed `` | 权限与隐私 |  |
| CC-332-3bfcbc92d7 B8217 | 待核对 | 共享 | 2.1.332 · 1564 | `` Fixed web searches failing with an API error when Claude's list of allowed or blocked domains was empty or had duplicates `` | 权限与隐私 |  |
| CC-332-639d4e9bc7 B8184 | 待核对 | 共享 | 2.1.332 · 1528 | `` Fixed a rare hang when a helper command, such as an API key helper, ran past its time limit `` | 权限与隐私 |  |
| CC-326-7b75888193 B7122 | 待核对 | 共享 | 2.1.326 · 2439 | `` Fixed "Not logged in" staying after turning on the API key in `/config`; "Not logged in", `/login` and `/status` now name an unused `ANTHROPIC_API_KEY` `` | 权限与隐私 |  |
| CC-325-2fd1284da0 B6964 | 待核对 | 共享 | 2.1.325 · 2787 | `` Fixed AWS `credential_process` helpers and Google Cloud default credentials failing when Claude Code is started without a `HOME` environment variable `` | 权限与隐私 |  |
| CC-317-134b457eb2 B6260 | 待核对 | 共享 | 2.1.317 · 3561 | `` Fixed auto mode failing every turn when an LLM gateway set as the base URL answers 403 or 422 to its server-side safety check (a 403 with an apiKeyHelper is unchanged) `` | 权限与隐私 |  |
| CC-299-44d5d7b1f6 B5481 | 待核对 | 共享 | 2.1.299 · 4528 | `` Fixed feature flag, startup, fast mode, profile and feedback requests to Anthropic carrying the API key configured for a third-party gateway (`ANTHROPIC_BASE_URL`); Anthropic API keys are still sent `` | 权限与隐私 |  |
| CC-282-0e016b5011 B4264 | 待核对 | Mac | 2.1.282 · 5914 | `` Fixed CLAUDE.md and rules being read at startup through a repository symlink reaching macOS's `/Network` via `..` or a `/.vol`-style kernel path, or a rules link to macOS's `/home` being listed `` | 权限与隐私 |  |
| CC-273-bb66c06ca3 B3697 | 待核对 | 共享 | 2.1.273 · 6598 | `` Fixed 401/403 errors on Bedrock, Vertex and Foundry, and Claude apps gateway 403s, telling you to run `/login`; the message now names the credential to refresh or points to your gateway administrator `` | 权限与隐私 |  |
| CC-266-15d18dea05 B3395 | 待核对 | 共享 | 2.1.266 · 7022 | `` Fixed a 2.1.265 regression affecting LLM-gateway and proxy setups: the undocumented `CLAUDE_CODE_USE_GATEWAY` environment variable, previously ignored unless `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` were both set, began forcing Cloud-gateway sign-in on its own in 2.1.265, so configurations that set it alongside an API key, `apiKeyHelper`, or custom auth headers failed every request with "Not signed in to the Cloud gateway". The variable on its own is ignored again; no configuration change is needed `` | 权限与隐私 |  |
| CC-257-6073d320ec B3089 | 待核对 | 共享 | 2.1.257 · 7286 | `` Fixed a leftover Anthropic API key or auth token being sent alongside your Foundry subscription key in API-key mode `` | 权限与隐私 |  |
| CC-257-88988a222c B3087 | 待核对 | 共享 | 2.1.257 · 7284 | `` Fixed a doubly-listed custom `Authorization` header overriding the configured credential on Bedrock, Mantle, Vertex, and WIF, and the Vertex setup wizard picking up a leftover Anthropic profile from `~/.config/anthropic` `` | 权限与隐私 |  |
| CC-246-4a7f3a801b B2895 | 待核对 | 共享 | 2.1.246 · 7590 | `` Fixed telemetry and metrics requests to Anthropic carrying the API key configured for a third-party gateway (`ANTHROPIC_BASE_URL`); a credential is now only sent to its own host `` | 权限与隐私 |  |
| CC-225-359f00296c B2455 | 待核对 | 共享 | 2.1.225 · 8058 | `` Fixed auto mode counting a safety-filter refusal of its own permission check toward the consecutive-block limit; the action is still denied, but the model is now told to move on rather than retry `` | 权限与隐私 |  |
| CC-208-7b392f65ea B2025 | 待核对 | 共享 | 2.1.208 · 8529 | `` Fixed `apiKeyHelper` script failures being hidden behind a generic 401 after ~10 silent retries; the script's own error is now shown within 3 attempts `` | 权限与隐私 |  |
| CC-181-1cafc0bd9c B1648 | 待核对 | 共享 | 2.1.181 · 9003 | `` Fixed settings changes (such as `/effort` or `/model`) failing with ENOENT when `~/.claude/settings.json` is a relative symlink under a symlinked `~/.claude` `` | 权限与隐私 |  |
| CC-181-d2c7a2c322 B1644 | 待核对 | 共享 | 2.1.181 · 8999 | `` Fixed AWS `awsCredentialExport` credentials with a short remaining lifetime causing credential refreshes every minute, and now accepts the JSON shape from `aws configure export-credentials` `` | 权限与隐私 |  |
| CC-153-320b5a5ba8 B1263 | 待核对 | 共享 | 2.1.153 · 9429 | `` Fixed a regression where a custom API gateway could receive the user's Anthropic OAuth credential instead of the gateway's own token `` | 权限与隐私 |  |
| CC-126-c0e9f9f998 B727 | 待核对 | 共享 | 2.1.126 · 10043 | `` Fixed a rare race where a concurrent credential write could clear a valid OAuth refresh token `` | 权限与隐私 |  |
| CC-105-a75b7d70b2 B356 | 样本一致 | 共享 | 2.1.105 · 10494 | `` Fixed 429 rate-limit errors showing a raw JSON dump instead of a clean message for API-key, Bedrock, and Vertex users `` | 权限与隐私 | macOS · API 密钥模式的 429 显示简明消息 · [验收](macOS验收/CC-105-a75b7d70b2/验收记录.md) |
| CC-333-aa5bd91278 B8408 | 待核对 | 共享 | 2.1.333 · 1336 | `` Fixed a freeze when a gateway's 400 error about an image or PDF quoted the whole request back `` | 主流程阻塞 |  |
| CC-327-b1a8204acd B7465 | 待核对 | 共享 | 2.1.327 · 2239 | `` Fixed `claude -p` hanging before its first request when the fetch of a model's settings stalled, such as at a proxy; it now goes on without them after 10 seconds `` | 主流程阻塞 |  |
| CC-326-3c4b0e79e5 B7195 | 待核对 | 共享 | 2.1.326 · 2512 | `` Fixed the API retry notice sitting at "Retrying in 0s" during the next attempt, now "retrying…", and the "will retry in" countdown freezing when a reply stalled or with Reduce motion on `` | 主流程阻塞 |  |
| CC-321-bc0b601c48 B6567 | 待核对 | 共享 | 2.1.321 · 3215 | `` Fixed Claude in Chrome and computer use server processes staying alive after their parent exits behind a proxy that stalls connections `` | 主流程阻塞 |  |
| CC-290-9ec7b4e976 B4997 | 待核对 | 共享 | 2.1.290 · 5132 | `` Fixed a response interrupted by computer sleep being treated as a stalled stream on Bedrock, Vertex, Foundry, and custom gateways `` | 主流程阻塞 |  |
| CC-290-553970c09b B4925 | 待核对 | 共享 | 2.1.290 · 5060 | `` Fixed a crash ("Maximum call stack size exceeded") when a response nested lists or quotes thousands of levels deep `` | 主流程阻塞 |  |
| CC-287-b16a21c18b B4707 | 待核对 | 共享 | 2.1.287 · 5369 | `` Fixed tool heartbeats not reaching SDK hosts while the model's response stream was stalled with no data arriving `` | 主流程阻塞 |  |
| CC-222-73031c8d1a B2383 | 待核对 | 共享 | 2.1.222 · 8130 | `` Fixed the startup connectivity check hanging and then failing behind an HTTPS proxy; it now uses the same proxy-aware transport as API requests and times out with a clear message `` | 主流程阻塞 |  |
| CC-117-38fbfb94d9 B537 | 样本一致 | 共享 | 2.1.117 · 10263 | `` Fixed a crash when a proxy returns HTTP 204 No Content — now surfaces a clear error instead of a `TypeError` `` | 主流程阻塞 | macOS · 连续 204 提示空响应，单次 204 可回退 · [验收](macOS验收/CC-117-38fbfb94d9/验收记录.md) |
| CC-110-a4fca134cf B402 | 部分覆盖 | 共享 | 2.1.110 · 10407 | `` Fixed non-streaming fallback retries causing multi-minute hangs when the API is unreachable `` | 主流程阻塞 | macOS · 回退时限覆盖正文读取，默认长时限未实测 · 0e4ee6b46 · [验收](macOS验收/CC-110-a4fca134cf/验收记录.md) |
| CC-98-1efd8b9fb7 B253 | 待核对 | 共享 | 2.1.98 · 10565 | `` Fixed stalled streaming responses timing out instead of falling back to non-streaming mode `` | 主流程阻塞 |  |
| CC-333-7288969d8a B8353 | 待核对 | 共享 | 2.1.333 · 1280 | `` Fixed `/model` and SDK model switches failing at the first "overloaded" answer from the API: the model check now retries for up to 2.5 seconds `` | 请求失败 |  |
| CC-328-fa9808cf03 B7624 | 待核对 | 共享 | 2.1.328 · 2083 | `` Fixed `CLAUDE_STREAM_IDLE_TIMEOUT_MS` not lengthening the 5-minute connection limit on gateways, custom base URLs and cloud providers `` | 请求失败 |  |
| CC-323-e5266d9fc7 B6688 | 待核对 | 共享 | 2.1.323 · 2916 | `` Fixed requests sent without streaming failing on errors that streamed requests recover from, such as a rejected image, thinking block or beta header `` | 请求失败 |  |
| CC-319-076c372e6c B6491 | 待核对 | 共享 | 2.1.319 · 3400 | `` Fixed a case where certificate errors behind a TLS-inspecting proxy persisted when `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` was set. With it set, Claude Code now makes a TLS handshake with the configured API host after a certificate failure, through your http:// proxy if one is set; it sends no API request `` | 请求失败 |  |
| CC-317-f891b08d07 B6287 | 待核对 | 共享 | 2.1.317 · 3588 | `` Fixed API requests failing with "unable to get local issuer certificate" behind some TLS-inspecting proxies after a root certificate renewal `` | 请求失败 |  |
| CC-285-cde7439924 B4558 | 已迁移 | 共享 | 2.1.285 · 5626 | `` Fixed a failing API request being retried up to 21 times when streaming kept failing; the non-streaming fallback now shares the request's retry budget instead of getting a fresh set of retries `` | 请求失败 | macOS · 回退扣除已发出的请求次数，保留首次回退 · 660d4fd3d · [验收](macOS验收/CC-285-cde7439924/验收记录.md) |
| CC-276-ad4873f660 B3909 | 待核对 | 共享 | 2.1.276 · 6379 | `` Fixed every request failing with `400 … Input tag 'advisor_20260301'` when `ANTHROPIC_BASE_URL` points at a proxy or gateway (2.1.275 regression) `` | 请求失败 |  |
| CC-268-0195547096 B3450 | 待核对 | 共享 | 2.1.268 · 6874 | `` Fixed every turn failing with HTTP 400 on third-party Anthropic-compatible endpoints (`ANTHROPIC_BASE_URL`) since 2.1.265: a regex in the Artifact tool's input schema that those endpoints reject `` | 请求失败 |  |
| CC-239-7c318cd106 B2738 | 待核对 | 共享 | 2.1.239 · 7692 | `` Fixed Bedrock streaming behind proxies that strip the response Content-Type header, which silently doubled billed API calls by re-running every turn non-streaming `` | 请求失败 |  |
| CC-229-5ff6b16e3e B2497 | 待核对 | 共享 | 2.1.229 · 7995 | `` Fixed auto mode failing on every tool call for users who disable the attribution header via `CLAUDE_CODE_ATTRIBUTION_HEADER` (direct Anthropic API connections) `` | 请求失败 |  |
| CC-222-b83f9efcf8 B2388 | 已迁移 | 共享 | 2.1.222 · 8135 | `` Fixed stream idle timeout firing on custom `ANTHROPIC_BASE_URL` gateways despite server keep-alive pings arriving on the wire `` | 请求失败 | macOS · SSE 心跳与注释重置空闲计时器，避免重复请求 · 6666db6a0 · [验收](macOS验收/CC-222-b83f9efcf8/验收记录.md) |
| CC-221-5a6a729f0d B2351 | 待核对 | 共享 | 2.1.221 · 8161 | `` Fixed WebSearch failing with a 400 error at effort `xhigh`/`max` when thinking is disabled `` | 请求失败 |  |
| CC-186-23cb469ff8 B1684 | 待核对 | 共享 | 2.1.186 · 8922 | `` Fixed streaming requests failing with "Content block not found" or JSON parse errors after the machine wakes from sleep `` | 请求失败 |  |
| CC-154-20a68b50ec B1326 | 已迁移 | 共享 | 2.1.154 · 9409 | `` Fixed API 400 errors on models that don't support the effort parameter when `CLAUDE_CODE_ALWAYS_ENABLE_EFFORT` is set `` | 请求失败 | macOS · 旧模型过滤强制 effort，网关明确拒绝后移除再试一次 · 7a4eac37d、2bdad63b3 · [验收](macOS验收/CC-154-20a68b50ec/验收记录.md) |
| CC-139-a8ca7bc320 B935 | 待核对 | 共享 | 2.1.139 · 9812 | `` Fixed spurious "stream idle timeout" 5 minutes after a response completed, caused by the watchdog timer not being cleared on stream cancellation `` | 请求失败 |  |
| CC-126-5e155e4c7e B729 | 待核对 | Mac | 2.1.126 · 10045 | `` Fixed "Stream idle timeout" error after waking Mac from sleep mid-request `` | 请求失败 |  |
| CC-92-10713b1eaf B159 | 已迁移 | 共享 | 2.1.92 · 10703 | `` Fixed an API 400 error that could occur when extended thinking produced a whitespace-only text block alongside real content `` | 请求失败 | macOS · 过滤助手历史独立空白块，恢复续聊不再报 400 · 80ceb3f00 · [验收](macOS验收/CC-92-10713b1eaf/验收记录.md) |
| CC-232-dbad073123 B2546 | 待核对 | 共享 | 2.1.232 · 7955 | `` Fixed stream idle timeout errors failing the request instead of recovering on Bedrock, Vertex, and gateway deployments `` | 恢复与上下文 |  |

<a id="priority-4"></a>
### 上下文与内存（12）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-327-8390b4e6d3 B7457 | 待核对 | 共享 | 2.1.327 · 2231 | `` Fixed a compaction right after a reply cut at the output token limit losing that reply's tool call and its result `` | 数据丢失 |  |
| CC-328-134f225430 B7685 | 待核对 | 共享 | 2.1.328 · 2144 | `` Fixed a crash in secret masking when the machine is almost out of memory `` | 权限与隐私 |  |
| CC-323-43baf1572a B6687 | 待核对 | 共享 | 2.1.323 · 2915 | `` Fixed Claude Code failing to start, or to clear stored credentials at sign-out, when saving its configuration file failed with "Out of memory" `` | 权限与隐私 |  |
| CC-327-000910f07d B7466 | 待核对 | 共享 | 2.1.327 · 2240 | `` Fixed the screen staying blank or frozen after a brief out-of-memory error `` | 主流程阻塞 |  |
| CC-299-2f749100b1 B5439 | 待核对 | 共享 | 2.1.299 · 4486 | `` Fixed memory growth under heavy debug logging (`--debug`, `--debug-file`), and a hang on exit when the debug log is on a disk or network mount that stops accepting writes `` | 主流程阻塞 |  |
| CC-178-8dfb52c32a B1598 | 待核对 | 共享 | 2.1.178 · 9040 | `` Fixed a crash (out-of-memory) when the CLI inherits a stale websocket/OAuth file-descriptor environment variable from a parent process `` | 主流程阻塞 |  |
| CC-162-2cd70b0772 B1424 | 待核对 | 共享 | 2.1.162 · 9245 | `` Fixed a silent startup hang when the config directory is read-only or unwritable — Claude Code now starts with in-memory config and surfaces startup errors instead of showing a blank screen `` | 主流程阻塞 |  |
| CC-121-585900bf41 B677 | 待核对 | 共享 | 2.1.121 · 10111 | `` Fixed memory leak when long-running tools fail to emit a clear progress event `` | 主流程阻塞 |  |
| CC-97-62210a866c B224 | 待核对 | 共享 | 2.1.97 · 10640 | `` Fixed a `NO_FLICKER` mode memory leak where API retries left stale streaming state `` | 主流程阻塞 |  |
| CC-116-241d1a6ee3 B516 | 待核对 | 共享 | 2.1.116 · 10298 | `` Fixed an intermittent API 400 error related to cache control TTL ordering that could occur when a parallel request completed during request setup `` | 请求失败 |  |
| CC-302-c8f3997079 B5724 | 待核对 | 共享 | 2.1.302 · 4254 | `` Fixed `/autocompact` and `/effort` saving to the wrong model when a gateway names Opus 4 or 4.1 with a prefix, such as `anthropic/claude-opus-4-1` `` | 恢复与上下文 |  |
| CC-282-e9ca70a74c B4258 | 待核对 | 共享 | 2.1.282 · 5908 | `` Fixed compaction failing when the summarization request is refused; it now retries on a fallback model `` | 恢复与上下文 |  |

<a id="priority-5"></a>
### Shell 与进程（12）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-290-b18fe19dd7 B4986 | 待核对 | zsh | 2.1.290 · 5121 | `` Fixed Bash permission checks auto-approving certain commands whose variable names zsh reads differently from bash; these now prompt for approval `` | 权限与隐私 |  |
| CC-260-3810f43701 B3220 | 待核对 | zsh | 2.1.260 · 7161 | `` Fixed Bash permission checks auto-approving zsh commands that hide a command substitution in a REPORTTIME, REPORTMEMORY or DIRSTACKSIZE assignment; these now prompt for approval `` | 权限与隐私 |  |
| CC-257-ce9c0610eb B3137 | 待核对 | zsh | 2.1.257 · 7334 | `` Fixed Bash permission checks auto-approving certain `[[ ]]` conditionals that zsh parses differently from bash; these commands now prompt for approval `` | 权限与隐私 |  |
| CC-221-ad042d4021 B2345 | 待核对 | zsh | 2.1.221 · 8155 | `` Fixed a Bash tool permission-check bypass where zsh could execute hidden commands in `[[ ]]` regex conditionals; affected commands now prompt for permission `` | 权限与隐私 |  |
| CC-214-14ee4771b7 B2178 | 待核对 | zsh | 2.1.214 · 8337 | `` Fixed Bash permission checks treating zsh variable subscripts and modifiers in `[[ ]]` comparisons as inert text — these commands now prompt for approval `` | 权限与隐私 |  |
| <a id="b8432"></a>CC-333-260f114a47 B8432 | 待核对 | Mac+Linux | 2.1.333 · 1360 | `` Fixed a shell stuck in your start-up files staying behind on macOS and Linux after Claude Code exited, often on a full CPU core `` | 主流程阻塞 | macOS · 快照进程双方均残留，未命中高 CPU 探测分支 · [验收](macOS验收/CC-333-260f114a47/验收记录.md) |
| CC-318-0570552bb2 B6337 | 待核对 | Mac | 2.1.318 · 3470 | `` Fixed macOS sessions with many running Bash commands stalling while memory grew `` | 主流程阻塞 |  |
| CC-316-dcbfc5cc89 B6211 | 部分覆盖 | Mac+Linux | 2.1.316 · 3648 | `` Fixed shell commands being left running on macOS and Linux when Claude Code exits by itself, for example when credentials are refused or a cloud session is archived `` | 主流程阻塞 | macOS · SIGTERM 后已回收后台命令，自行退出待验 · 426856b02 · [验收](macOS验收/CC-316-dcbfc5cc89/验收记录.md) |
| CC-149-b9dbeaaab2 B1203 | 待核对 | Mac | 2.1.149 · 9507 | `` Fixed `find` in the Bash tool exhausting the macOS system file/vnode table and crashing the host on large directory trees `` | 主流程阻塞 |  |
| CC-332-85669a897d B8168 | 待核对 | Linux | 2.1.332 · 1512 | `` Linux: Fixed the Bash edit diff showing an unchanged symlink as edited after Claude had read the file through it `` | 权限与隐私 |  |
| CC-325-39d06279e1 B7010 | 待核对 | Linux | 2.1.325 · 2833 | `` Linux: Fixed sandboxed Bash commands failing with `bwrap: Can't create file` when the working directory was below an `allowRead` folder inside a `denyRead`, such as under a symlinked home directory `` | 权限与隐私 |  |
| CC-284-38d541eb05 B4447 | 待核对 | Linux | 2.1.284 · 5743 | `` Fixed sandboxed Bash commands failing to start on Linux when the working directory is write-denied and contains a read-denied directory `` | 主流程阻塞 |  |

<a id="priority-6"></a>
### 文件与搜索（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-309-4416119fa3 B5905 | 待核对 | Mac | 2.1.309 · 3988 | `` Fixed macOS sandbox `denyWrite` glob patterns not applying at a path's real location when the pattern's folder is reached through a symlink `` | 权限与隐私 |  |
| CC-304-f7572a1d63 B5766 | 待核对 | Linux | 2.1.304 · 4173 | `` Fixed sandboxed commands failing to start on Linux when a `sandbox.filesystem.denyRead` glob contains brackets that are not a character class, such as a `[user-id]` route folder `` | 主流程阻塞 |  |

<a id="priority-7"></a>
### 权限与安全（7）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-299-5e8d606f50 B5517 | 待核对 | Mac | 2.1.299 · 4564 | `` Fixed sandboxed commands on macOS being able to read or write a denied path by its real location when the denied path passes through a symlink `` | 权限与隐私 |  |
| CC-273-9e3c10cc27 B3702 | 待核对 | Mac | 2.1.273 · 6603 | `` Fixed Read on macOS refusing a dragged-in screenshot, or any file the system reports under a second path, with "symlink resolution changed after permission was checked" `` | 权限与隐私 |  |
| CC-224-1e52c063ac B2429 | 待核对 | Mac+Linux | 2.1.224 · 8080 | `` Fixed sandbox filesystem deny entries written with a trailing slash (e.g. `denyRead: "~/.aws/"`) being silently bypassable on Linux and macOS `` | 权限与隐私 |  |
| CC-346-700074aa18 B9552 | 待核对 | Linux | 2.1.346 · 49 | `` Linux: Fixed sandboxed commands silently losing what they write to a hidden `~/.ssh`, `~/.aws` or `~/.okta`; most such writes now fail with an error `` | 数据丢失 |  |
| CC-326-d22f570410 B7086 | 待核对 | Linux | 2.1.326 · 2402 | `` Fixed sandboxed commands failing to start on Linux when the home or config directory is reached through a symlink into `/net` and sandbox settings deny reads of it `` | 权限与隐私 |  |
| CC-223-59c59bd2dd B2412 | 待核对 | Linux | 2.1.223 · 8116 | `` Fixed sandboxed commands failing to start on Linux when `sandbox.filesystem.denyWrite` covers the working directory `` | 主流程阻塞 |  |
| CC-176-8e032c49b0 B1572 | 待核对 | Linux | 2.1.176 · 9063 | `` Fixed Linux sandbox failing to start when `.claude/settings.json` is a symlink with an absolute target `` | 权限与隐私 |  |

<a id="priority-9"></a>
### Git 与工作树（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-333-4072481df1 B8416 | 待核对 | Linux | 2.1.333 · 1344 | `` Fixed the terminal freezing on Linux when a command removed, moved or created many folders in a large git repository `` | 主流程阻塞 |  |
| CC-271-5e63e55154 B3625 | 待核对 | Linux | 2.1.271 · 6683 | `` Fixed a stale `.git/config.lock` breaking `git checkout -b`, `git push -u` and `git config` for the rest of a session after a sandboxed command failed to start (Linux) `` | 主流程阻塞 |  |

<a id="priority-10"></a>
### 钩子（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-323-65fc652ba4 B6731 | 待核对 | Linux | 2.1.323 · 2959 | `` Fixed HTTP hooks failing with HTTP 500 on Linux when `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` is set and `sandbox.enabled` is off `` | 请求失败 |  |
| CC-178-59e48b79aa B1606 | 待核对 | Linux | 2.1.178 · 9048 | `` Fixed Linux sandbox failing to start when `.claude/skills` or `.claude/hooks` is a symlink `` | 权限与隐私 |  |

<a id="priority-12"></a>
### 桌面与编辑器（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-333-b1da57ba72 B8393 | 待核对 | Mac | 2.1.333 · 1321 | `` Fixed macOS asking to find devices on local networks when a Claude Desktop session on Google Cloud's Agent Platform has no credentials; a server named in `GCE_METADATA_HOST` is still used `` | 权限与隐私 |  |

<a id="priority-13"></a>
### 终端界面（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-328-021bc30256 B7657 | 待核对 | Linux | 2.1.328 · 2116 | `` Linux: Fixed Ctrl+V missing the clipboard image, pasting an old one or hanging `` | 主流程阻塞 |  |
| CC-328-c63bf35088 B7656 | 待核对 | Linux | 2.1.328 · 2115 | `` Linux: Fixed pasting in other apps freezing while Claude Code is suspended with Ctrl+Z, when `xclip` or `wl-copy` is installed `` | 主流程阻塞 |  |

<a id="priority-14"></a>
### 启动与其他运行时（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-1aae6956ee B9283 | 待核对 | Mac+Linux | 2.1.340 · 298 | `` Fixed Claude Code crashing in Intel (x64) Linux containers on Macs with Apple silicon `` | 主流程阻塞 |  |
| CC-245-f1a24f4883 B2851 | 待核对 | Linux | 2.1.245 · 7611 | `` Fixed a crash on startup on Linux distributions that ship glibc 2.44 (for example Arch Linux, CachyOS and Fedora Rawhide) `` | 主流程阻塞 |  |

<a id="partial"></a>
## 部分覆盖（67）

仅处理未覆盖分支。先复核已有修复和平台记录。

<a id="partial-0"></a>
### MCP（26）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9431"></a>CC-345-20aaaa60d3 [B9431](第三百四十三批验收/验收记录.md) | 已迁移 | 共享 | 2.1.345 · 102 | `` Fixed conversations staying stuck on "Prompt is too long" when your MCP tools are too large for one request (anthropics/claude-code#102389) `` | 单个超大 MCP 工具已修，多个工具合计过大时自动搜索仍失败，见第 343 批。 478448cbc | macOS · 计数不可用时按字符判断，保留有效低计数 · d31427441 · [验收](macOS验收/CC-345-20aaaa60d3/验收记录.md) |
| CC-340-2c919b9300 [B9293](第三百二十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.340 · 308 | `` Fixed MCP tools staying unavailable after a slow reply from a remote server, calls hanging after a bad reply, and results with many images being cut short `` | HTTP MCP 无 GET 时处理空数组、错误编号、仅通知及损坏 JSON。慢响应、多图未验。 511273987 |  |
| CC-333-8cee1b2aca [B8341](第三百一十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.333 · 1268 | `` Fixed tool calls to HTTP MCP servers that offer no GET stream hanging for up to 5 minutes after the server or a proxy closed the response stream without an answer `` | GET 返回 405 时，响应流结束或网络中断均报告结果未知，不重放。 772ccfd0e、ea72dbdce |  |
| CC-333-752271f63a [B8340](第二百五十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.333 · 1267 | `` Fixed reading a larger file, large MCP results, `@` mentions and `/context` hanging for 10 minutes or more when the token count request got no answer `` | 计数客户端每次最多等 24 秒。CLI 和桌面大文件实测超时后继续，MCP、@ 引用、/context 未单独注入。 086d62518 |  |
| <a id="b6972"></a>CC-325-c8e44ae5c4 [B6972](第二百零四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.325 · 2795 | `` Fixed Claude Desktop and SDK sessions listing a folder's own MCP servers (`.mcp.json`, local) as host-added or not at all, and not connecting WebSocket ones, after a folder move or pre-warmed start `` | 预热及桌面多会话按项目读写配置，stdio 与 WebSocket 不再串用。目录移动后来源标记待核。 4fcbe811 [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win6972>) |  |
| <a id="b6339"></a>CC-318-968359c115 [B6339](第一百二十二批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.318 · 3472 | `` Fixed `/logout`, `claude auth logout` and `claude mcp remove` reporting success, and changes to trust, consent or MCP settings being dropped with no word, when the config file could not be updated on a shared network home directory `` | 锁冲突下 remove 不再误报成功，网络盘与登出另验。 a94c476e [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win6339>) |  |
| <a id="b6003"></a>CC-311-1861b3ee68 [B6003](第一百二十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.311 · 3878 | `` Fixed `claude mcp add`, `claude mcp remove` and `/mcp` naming the current folder instead of the project entry in `~/.claude.json` that holds a local-scope server when run below a repository root `` | CLI 增删显示实际项目键，终端菜单仍需交互实测。 946ff680 [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win6003>) 前轮 CLI 移除显示实际项目键，终端菜单未单测。 |  |
| CC-305-2495fe8167 [B5833](第一百八十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.305 · 4126 | `` Fixed every request failing on Vertex, Bedrock and other providers when the endpoint or a gateway rejects tool search, and behind gateways with ToolSearch disallowed or left out of `--tools` (a 2.1.304 regression): Claude Code now retries without it `` | 本地网关拒绝搜索后去掉 ToolSearch 重试一次，遵守工具可见性。已验证省略、禁止及持续失败，未直连 Vertex 或 Bedrock。 fb252876 |  |
| CC-299-577878bb20 [B5454](第一百八十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.299 · 4501 | `` Fixed tools of an MCP server named `constructor` or `toString` asking for permission in auto mode and bypass permissions mode `` | 修复桌面误把 constructor、toString 等服务器归属到 App。全部执行权限下可调用，auto 模式未实测。 9f5d201b |  |
| <a id="b5443"></a>CC-299-deaedb3a33 [B5443](第一百一十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.299 · 4490 | `` Fixed `claude mcp list`, `claude doctor` and `/status` reporting an empty `.mcp.json` as invalid `` | 空项目文件在 list 无误报，doctor 和状态页尚未单验。 1bc08199 [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win5443>) 前轮空配置不报错，未覆盖 doctor。 |  |
| <a id="b4508"></a>CC-285-35bb470c80 [B4508](第一百一十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.285 · 5576 | `` Fixed `claude mcp list` and `claude mcp get`, and the not-found error of `claude mcp remove`, `login` and `logout`, printing line breaks and terminal escape sequences from MCP server names and values `` | list/get 清理控制字符。删除缺失项已防护，登录等分支待验。 4aaf69ea [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win4508>) 前轮移除不存在的 MCP 时已清理 ESC。 |  |
| <a id="b3458"></a>CC-268-3a920fe5ad [B3458](第一百一十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.268 · 6882 | `` Fixed `/mcp` and `/plugin` server details, `claude mcp list`/`get`, and MCP login errors showing secrets resolved from `${VAR}` placeholders in MCP configs `` | get 保留变量占位符，其他菜单与登录错误仍需核实。 4eedebaa [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win3458>) |  |
| CC-267-8b2dc084e2 [B3424](第二百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.267 · 6994 | `` Fixed resumed sessions rewriting earlier MCP tool announcements (and dropping extended thinking) before their connectors reconnect `` | 移除 MCP 后继续会话保留旧工具提示及服务说明，追加断开提示。CLI 和桌面通过。14.5 秒慢连接均等待握手，未覆盖连接中请求，未复现思考丢失。 ad742008c |  |
| CC-267-64a2ae437a [B3419](第一百八十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.267 · 6989 | `` Fixed mid-session MCP and plugin tools being added to the tool list in sessions without ToolSearch, which broke prompt-cache reuse; supported models now receive them as deferred definitions `` | 会话中工具变化通知后刷新当前可见定义，保留拒绝规则。官方关闭搜索样本仍给普通定义，插件与缓存命中未验证。 b5530e77 |  |
| <a id="b3195"></a>CC-259-fc4431d215 [B3195](第一百二十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.259 · 7241 | `` Fixed MCP servers that disconnect while their tools are being listed at startup showing as connected with no tools instead of reporting the error `` | 列举时断开显示 failed，官方样本仍 connected，待查时序。 [Win·部分验证](<Claude Code 迁移台账-Windows.md#win3195>) 前轮 stdio 断开显示失败，列举中途断开待验。 |  |
| <a id="b3100"></a>CC-257-1505c6ced7 [B3100](第一百一十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.257 · 7297 | `` Fixed `/mcp` reconnect and enable still connecting a settings-file MCP server that a managed MCP allow/deny list or `strictPluginOnlyCustomization` loaded after startup should block `` | 设置来源的 MCP 重连和启用复查策略，已禁用服务必须先启用。REA 15 次回执一致。插件专属策略及真实受管配置热更新未验。 a860a79a, 5de4036e [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win3100>) |  |
| <a id="b2039"></a>CC-208-8862b7f751 [B2039](第一百二十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.208 · 8543 | `` Fixed several memory leaks in long sessions: MCP stdio server stderr accumulating up to 64 MB per server, LSP documents staying open indefinitely (now LRU with 50-doc cap), async hook output retained after backgrounding, and unbounded growth in headless/SDK sessions from large tool-result payloads `` | 已有 stderr 累积限制，其他内存问题需长会话堆测。 [Win·未直接验证](<Claude Code 迁移台账-Windows.md#win2039>) 未做长会话堆内存测量。 |  |
| <a id="b1428"></a>CC-162-5968005c77 [B1428](第一百一十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.162 · 9249 | `` Fixed API 400 `no low surrogate in string` errors for classifier side-queries and MCP server descriptions containing emoji near a truncation boundary `` | MCP 说明边界保留完整代理对，分类器请求未验。 9f13c7a0 [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win1428>) |  |
| <a id="b1409"></a>CC-161-80beffce08 [B1409](第一百一十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.161 · 9283 | `` Fixed `claude mcp` list/get/add printing secrets to the terminal: `${VAR}` references are no longer expanded, and credential headers and URL secrets are redacted `` | list 和 get 保留变量，add 与 URL 明文另查。 0d8ba0ab [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win1409>) |  |
| CC-157-95ec6761fb [B1342](第二百六十八批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.157 · 9340 | `` Fixed unprocessable images (zero-byte, corrupt) attached via paste, MCP, or dialog crashing the request instead of becoming a text placeholder `` | MCP 直接图片及资源损坏时只替换对应图片。CLI 和桌面各 8 组。交互终端粘贴和对话框仍需核实。 6e01afc90 |  |
| <a id="b1325"></a>CC-154-fa6f5519ca [B1325](第一百五十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.154 · 9408 | `` Fixed a single invalid `allowedMcpServers`/`deniedMcpServers` entry in managed settings discarding all managed-settings policy; the bad entry is now dropped with a `claude doctor` warning `` | 文件按条过滤并提示，保留有效策略。已验 CLI、桌面及临时受管目录，官方系统策略和 doctor 待验。 15fa2f21 [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win1325>) |  |
| <a id="b1177"></a>CC-147-a28270cde4 [B1177](第一百二十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.147 · 9548 | `` Fixed paginating MCP servers dropping resources, templates, and prompts past page 1 `` | 资源和提示词翻页通过，模板列表仍待核实。 43bb355d [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win1177>) |  |
| <a id="b1018"></a>CC-141-7554d8cb2e [B1018](第一百一十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.141 · 9752 | `` Fixed plugin MCP servers with unset config variables showing a generic connection failure instead of a "config issue" message with a fix-it hint; malformed `.mcp.json` entries no longer drop other MCP servers `` | 项目文件跳过坏条目，保留正常服务。插件另查。 f8e3053c [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win1018>) |  |
| <a id="b834"></a>CC-132-ea90925b0d [B834](第一百一十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.132 · 9946 | `` Fixed MCP servers that connect but fail `tools/list` silently showing 0 tools — they now retry once and show "connected · tools fetch failed" in `/mcp` `` | 工具发现按新版重试，桌面可恢复。/mcp 错误展示仍需验。 998c6f00 [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win834>) MCP 工具发现超时、保留旧目录等回归通过。 |  |
| CC-122-4c1ede8d7d [B705](第一百八十八批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.122 · 10079 | `` Fixed ToolSearch missing MCP tools that connected after session start in nonblocking mode `` | 延迟启动的 MCP 工具在 CLI 和桌面都能搜到。Moss 等待就绪，官方首个请求可提前发出。运行中新增服务仍待核实。 |  |
| CC-345-b36e0b44a4 B18¹ | 部分覆盖 | 共享 | 2.1.345 · 103 | `` Fixed MCP servers being skipped for up to 15 minutes after you correct their settings, and long calls to local MCP servers timing out when your computer wakes from sleep `` | 更正同名本地 stdio 服务配置后获取工具列表；实际睡眠唤醒的长调用待验。 |  |

<a id="partial-1"></a>
### 会话与历史（26）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-d7598e5c77 [B9438](第二百九十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.345 · 110 | `` Fixed resumed conversations behind an `ANTHROPIC_BASE_URL` gateway switching to another model ID, which could make your next message fail `` | -p、交互终端和双向切换均保留请求模型，尊重显式覆盖和模型限制。独立桌面与会话内菜单另验。 4a916d00c、373cb809e |  |
| <a id="b9348"></a>CC-341-be9a0e5480 [B9348](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.341 · 210 | `` Fixed resumed sessions sometimes missing earlier messages in `claude -p`, and refusing edits to files that hadn't changed `` | 三轮历史标记完整，未改文件的编辑拒绝分支待验。 [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win9348>) 前轮三轮 ID 续接完整，本轮另测空记录回退。 |  |
| CC-340-4c0a7f5e41 [B9284](第三百零七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.340 · 299 | `` Fixed messages sometimes missing from a resumed conversation after Claude Code was killed in the middle of a response `` | 收到响应开头强退时保留当轮用户输入，未完成的回答块不保证恢复。 bc1a28b9c |  |
| <a id="b8814"></a>CC-335-14eeba51f2 [B8814](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.335 · 870 | `` Fixed `/exit` in a new session leaving an empty conversation for `--continue` to open `` | Moss 单次 /exit 未留空记录，交互终端仍需验证。 [Win·原生场景](<Claude Code 迁移台账-Windows.md#win8814>) 实测空终端留下 mode 记录，修复 --continue 后与官方一样恢复更早的有效会话。 8c8ee68a |  |
| <a id="b8784"></a>CC-335-6859470e4c [B8784](第四十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.335 · 840 | `` Fixed `claude --resume <name>` and `/resume <name>` not finding a session whose name has zero-width characters, as in Persian and Hindi words and some emoji `` | 本地 -p 精确匹配保留 ZWJ、ZWNJ；交互式命令与选择器未单验。 58247d0c [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win8784>) 前轮含零宽连接符中文标题恢复成功。 |  |
| <a id="b8643"></a>CC-334-e985ac4eeb [B8643](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.334 · 1020 | `` Fixed `claude -p --continue` exiting with no message when the previous conversation could not be loaded `` | 坏文件能继续但两端文件选择有差异，读取失败待验。 [Win·原生场景](<Claude Code 迁移台账-Windows.md#win8643>) --continue 跳过更新的纯元数据会话，真实 I/O 失败待验。 8c8ee68a |  |
| CC-333-94af5b0b84 [B8396](第三百二十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.333 · 1324 | `` Fixed most prompts typed while Claude was working being lost from history when Claude Code exited before sending them `` | 追加暂时失败时保留排队的输入并按序重试，退出等待正在写入的历史。强杀未验。 2a0533e75 |  |
| <a id="b8038"></a>CC-331-4b7376bc29 [B8038](第八批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.331 · 1668 | `` Fixed a rewind deleting files after a restore had failed `` | 回退时文件持续只读，双方均保留待删除文件。官方保留已恢复文件并返回可回退，Moss 按既有整轮回滚契约报错。 [Win·部分验证](<Claude Code 迁移台账-Windows.md#win8038>) 关联撤销测试通过，持续只读的真实分支未覆盖。 |  |
| CC-325-e2c89d3b46 [B6936](第三百零七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.325 · 2759 | `` Fixed recent turns sometimes going missing from a resumed session after Claude Code stopped without a clean exit `` | 普通会话发请求前写完用户消息，立即强退仍可恢复。未覆盖所有异常退出点。 bc1a28b9c |  |
| <a id="b6684"></a>CC-323-7e228edca4 [B6684](第二百一十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.323 · 2912 | `` Fixed a setting saved in a running session undoing a hand edit made to `settings.json` moments earlier; a settings file you delete during a session now stays deleted `` | 第 210 批已保留手动修改。删除后明确新增权限仅写本次变更，后台自动保存与其他字段待核。 6769748e [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win6684>) |  |
| CC-314-be8e30a359 [B6122](第二百六十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.314 · 3719 | `` Fixed the last broken reply and its retry prompts staying in the conversation after Claude gave up on a tool call that could not be parsed `` | 未产生完整助手块而以 tool_use 结束时允许两次重试，临时提示不落入后续会话。官方仍出现重试提示，其他解析分支待核对。 9e5f11df9 |  |
| CC-285-98438f5c25 [B4542](第二百三十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.285 · 5610 | `` Fixed compacting or resuming a session failing, opening without its history, or crashing when its saved transcript holds a compaction marker or loop wakeup entry with missing or malformed fields `` | 同毫秒压缩后恢复取后写记录，保留最新摘要和回答。正常和残缺标记两组各九例及桌面恢复通过。循环唤醒待验。 b2e5d27e8 |  |
| <a id="b4415"></a>CC-284-412c48a9f2 [B4415](第二百三十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.284 · 5711 | `` Fixed Agent SDK sessions crashing when a user message contains an image with a malformed `source`, and failing on every later turn after a malformed document block; a malformed image is now replaced with an explanatory note `` | SDK 坏图在原位换成说明，七组保留首问与重启后的第二问。三种坏文档在官方也会被网关持续拒绝，待查。 3a879180d [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win4415>) |  |
| CC-282-f08b041783 [B4254](第三百零九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.282 · 5904 | `` Fixed more cases of continued or resumed sessions (`--continue`, `--resume`) re-sending earlier messages in a changed form, which could make the API drop Claude's earlier reasoning `` | 保留启动和提交钩子正文，重复恢复不追加未变化的启动输出。其他历史变形未穷尽。 bc01a7921 |  |
| CC-277-a2d0f23453 [B3959](第二百二十二批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.277 · 6338 | `` Fixed attachments recorded earlier in a conversation being re-rendered after a resume or relaunch, which dropped extended thinking and missed the prompt cache `` | 主动引用的文本和目录按原快照恢复。CLI 与桌面重启已验，文件修改或删除不改写历史。其他媒体与技能提示另查。 c1c12099a |  |
| CC-275-abdc45be7f [B3848](第二百三十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.275 · 6403 | `` Fixed a crash when resuming a conversation whose transcript contains a malformed message entry, and a fullscreen crash when such a conversation received new messages while scrolled up `` | 恢复时跳过损坏记录并保留父链和可用正文。CLI 与 macOS 桌面重启通过，全屏终端向上滚动待验。 5bd283c46 |  |
| <a id="b3847"></a>CC-275-90189ead02 [B3847](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.275 · 6402 | `` Fixed `--resume`, the resume picker preview, resumed background agents and the transcript view failing on a session whose saved history contains a malformed task-reminder or @-file attachment entry `` | 异常任务和文件附件可恢复，预览和后台代理待验。 [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win3847>) 前轮缺正文附件会话按 ID 恢复通过，预览和后台待验。 |  |
| CC-269-08c3f230e2 [B3558](第二百五十八批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.269 · 6801 | `` Fixed sessions getting permanently stuck on "Prompt is too long" when auto-compaction had no complete earlier exchange to summarize (mostly Agent SDK sessions with very large prompts) `` | 无人回答的首轮或重试保留原文，不再用摘要代替任务。临时超限后恢复成功。持续拒绝仍报错，已有历史压缩和提示细节未改。 a7980390c |  |
| CC-251-858c982da4 [B3005](第二百四十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.251 · 7391 | `` Fixed conversations getting stuck on "text content blocks must be non-empty" errors after a turn where the model produced only thinking `` | 空文本排在思考块前时，首次恢复不再发送孤立思考。保留有效正文和签名。未复现每轮都失败。 c30c25a99 |  |
| CC-239-aee67c8903 [B2748](第三百三十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.239 · 7702 | `` Fixed `claude -c`/resume picking up sessions from a different directory whose path differed only by characters like `_`, `-`, or `.` `` | 修复目录标点碰撞时自动恢复和默认列表串项目，显式跨目录 ID 未扩展。 83e805ae8、5497676a3 |  |
| <a id="b816"></a>CC-132-d0484c97b7 [B816](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.132 · 9928 | `` Fixed `--resume` failing with `no low surrogate in string` when a tool error truncation split an emoji; pre-corrupted sessions are sanitized on load `` | 残缺代理项未阻断恢复，字符替换和截断源待验。 [Win·前轮实测或回归](<Claude Code 迁移台账-Windows.md#win816>) 前轮重载孤立代理字符成功，未重放截断源。 |  |
| <a id="b297"></a>CC-101-e7dcf1fde5 [B297](第十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.101 · 10521 | `` Fixed `--resume`/`--continue` losing conversation context on large sessions when the loader anchored on a dead-end branch instead of the live conversation `` | 普通本地会话的分支时间倒序、同时间、旁支结尾与大文件已核验。含保留片段的压缩或带显式回退检查点的分支选择仍需核对。 e46002b1 [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win297>) |  |
| <a id="b81"></a>CC-89-8bef99c59c [B81](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.89 · 10771 | `` Fixed `-p --resume` hangs when the deferred tool input exceeds 64KB or no deferred marker exists, and `-p --continue` not resuming deferred tools `` | 无延迟标记恢复正常，超 64 KiB 延迟输入待专测。 [Win·部分验证](<Claude Code 迁移台账-Windows.md#win81>) 前轮按 ID 恢复普通和 70 KB 输入，延迟标记仍缺。 |  |
| CC-318-b4ebc96bed B11¹ | 部分覆盖 | 共享 | 2.1.318 · 3483 | `` Fixed a message sent right after a model change still running after Stop in headless sessions: Stop now cancels or stops it as it would a queued message `` | 切换模型后请求已在途时 Stop 两端均可取消。紧随投递时两端的送达和调度时点不同。 |  |
| CC-236-c4031c3f74 [B8](../../ui/docs/desktop-migrations/manual-recap.md) | 部分覆盖 | 共享 | 2.1.236 · 7813 | `` Fixed occasional runaway session recaps: recap text (automatic and `/recap`) is now capped at 400 characters, cut at a word boundary `` | 手动回顾使用长度上限。自动回顾保持关闭。 8c8fa3fd |  |
| CC-321-3559fdde70 [B6613](第六十七批验收/验收记录.md) | 部分覆盖 | Linux | 2.1.321 · 3261 | `` Fixed `claude -p` on Linux exiting 0 in silence when a full NFS export or a used-up NFS quota lost transcript lines: it now prints an error and, in text and json output, exits 1 `` | 已处理明确返回的磁盘或配额错误。Linux NFS 延迟写回未验证。 4f8e8eb2 |  |

<a id="partial-2"></a>
### 任务与子代理（7）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-290-d9826f471d [B4924](第二百二十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.290 · 5058 | `` Fixed resumed subagents and teammates losing their earlier thinking and prompt cache after receiving a message mid-run `` | 本地子代理恢复后保留技能提示，CLI 和桌面前七个内容块一致，思考签名仍在。真实缓存命中和团队成员未验。 09722957325f |  |
| CC-257-8bd43086c2 [B3109](第三百三十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.257 · 7306 | `` Fixed subagents stopping when a response was cut off mid-stream by a computer sleep, dropped connection, or server error; they now automatically continue instead of ending with an incomplete response `` | 子代理服务错误后续写，首块断线优先流式重试。睡眠未验。 fd4d211ea、0cdd88e62 |  |
| CC-203-a6aaa26bbc [B1914](第二百五十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.203 · 8664 | `` Fixed `TaskStop` and `TaskOutput` failing to find background agents spawned by another agent — errors now list running agents by id and description `` | CLI 和桌面 Boss 可按名称停止后台代理，无效编号提示运行代理。保留 Chat 权限和 SDK。官方未开放 TaskOutput，跨层级分支未验证。 cafe0e1b3 |  |
| CC-199-adee2db1ba [B1843](第三百二十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.199 · 8738 | `` Fixed subagents cut off by a rate limit or server error silently failing instead of returning their partial work to the parent `` | 子代理限流或服务异常时将已有文字交给主代理，保留 Moss 失败标记。 ba40137b7 |  |
| CC-172-991f498c03 [B1531](第二百八十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.172 · 9118 | `` Fixed `availableModels` restrictions not being applied to subagent model overrides, the agent dispatch model picker, and the advisor model `` | 子代理指定模型受限时继承父模型。八组 CLI 和桌面回放，桌面固定父模型，选择器和顾问未验。 9c46bd532 |  |
| <a id="b1264"></a>CC-153-4fed46a586 [B1264](第一百批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.153 · 9430 | `` Fixed subagent (Agent tool) frontmatter MCP servers ignoring `--strict-mcp-config`, `--bare`, remote mode, enterprise managed MCP config, and managed-settings MCP server allow/deny policies `` | 本地严格模式、项目来源、允许与拒绝策略已复测。远程和企业独占分支仅做单测，bare 未进入工具。 3e183e36 [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win1264>) |  |
| <a id="b409"></a>CC-110-243fc56b54 [B409](第一百二十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.110 · 10414 | `` Fixed session cleanup not removing the full session directory including subagent transcripts `` | 主记录过期后下轮清理旧子代理，未知文件和工作流另查。 fe6eebc9 [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win409>) |  |

<a id="partial-3"></a>
### 模型与请求（7）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-329-1922b9744c [B7763](第五十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.329 · 1945 | `` Fixed `/code-review <pr number>` sometimes reviewing the checked-out branch instead of the pull request without saying so: it now reads the pull request with `gh pr diff`, or says when it can't `` | 生成 gh pr diff 指令。未强制执行成功后再评审，带 --fix 参数的完整流程未覆盖。 |  |
| <a id="b7749"></a>CC-329-47e66a8222 [B7749](第二百五十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.329 · 1931 | `` Fixed `~/.claude.json` sometimes being reset to defaults when a network stall or file lock made it unreadable and cleared during a save `` | 重读失败后保留原件，显式保存报错，自动保存跳过。已验证权限丢失、损坏文件和模拟超时，网络盘未验。 62323723b [Win·仅关联文件](<Claude Code 迁移台账-Windows.md#win7749>) |  |
| CC-295-7a0ee0cc12 [B5231](第三百零六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.295 · 4749 | `` Fixed every request failing on a `[1m]` model when a gateway, Bedrock, Vertex or Foundry refuses the context-1m beta; Claude Code now resends without it `` | 网关明确拒绝 context-1m 时移除该标记重试一次。云厂商未实测。 177657671 |  |
| CC-187-83c27522b7 [B1715](第二百二十八批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.187 · 8896 | `` Fixed `--json-schema` and workflow `agent({schema})` structured output: the model can no longer re-call `StructuredOutput` indefinitely after a successful call, and follow-up turns now reliably return structured output `` | CLI 与 SDK 每轮独立校验，成功后收齐工具回执即返回，下一轮仍需有效结果。workflow agent({schema}) 未验。 e8b6e1712 |  |
| CC-176-8c7ec23393 [B1569](第二百七十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.176 · 9060 | `` Fixed `availableModels` enforcement: alias model picks can no longer be redirected to a blocked model via `ANTHROPIC_DEFAULT_*_MODEL` environment variables, and `/fast` now refuses to toggle when it would switch to a model outside the allowlist `` | 核对别名解析后的部署，禁止环境变量改写到受限目标。15 组 CLI，best 回退有差异，未发现 /fast 入口。 15174bdd9 |  |
| <a id="b1116"></a>CC-144-bea1d5a73b [B1116](第五十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.144 · 9616 | `` Fixed background side-queries on custom `ANTHROPIC_BASE_URL` setups and Bedrock Mantle not using Haiku — now falls back correctly when a first-party API key is configured or no Haiku model is set `` | 自定义网关桌面会话已验证轻量模型与主模型回退。官方账号例外不引入，Mantle 未测。 [Win·部分验证](<Claude Code 迁移台账-Windows.md#win1116>) 前轮桌面本地网关模型切换后回顾请求通过。 |  |
| <a id="b985"></a>CC-141-89b7b70c35 [B985](第五十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.141 · 9719 | `` Fixed background side-queries sending an unavailable Haiku model ID on Bedrock/Vertex/Foundry/gateway when no `ANTHROPIC_SMALL_FAST_MODEL` override is set — now falls back to the main-loop model `` | 并发桌面会话已按轻量配置或本会话主模型发出请求。未验证各 CLI 提供方。 [Win·部分验证](<Claude Code 迁移台账-Windows.md#win985>) 前轮本地模型切换通过，未验证外部提供商专属选模。 |  |

<a id="partial-4"></a>
### 上下文与内存（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-288-ff93e8904d [B4808](第一百七十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.288 · 5276 | `` Fixed `--resume` sometimes dropping files and other context that a compaction had just restored `` | 恢复压缩时丢失的文件路径，不重新附带正文。其他非文件上下文的恢复待核实。 ca917261 |  |

<a id="pending"></a>
## 其他待核对（864）

<a id="pending-0"></a>
### MCP（178）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-319-e9ace4141d [B6440](第二百六十批验收/验收记录.md) | 待核对 | 共享 | 2.1.319 · 3349 | `` Fixed `claude -p --resume` with a prompt losing a deferred tool call when its MCP server is missing: the run now exits 1, keeps the call and refuses later input `` | stdio 权限回执 defer 和 deny 均未生成待恢复记录。未命中 MCP 服务缺失时的延后授权场景。 无产品变更 |  |
| CC-346-7e1a91debd B9550 | 待核对 | Mac | 2.1.346 · 47 | `` macOS: Fixed "Not logged in" at startup and remote MCP servers asking you to sign in again when the keychain is slow, and the keychain locking again after you enter its password `` | 功能与兼容 |  |
| CC-345-78f78c4c08 B9457 | 待核对 | 共享 | 2.1.345 · 130 | `` Fixed small or narrow windows hiding the selected option in questions and `/model`, "don't ask again" in prompts for MCP tools, and long setting names in `/config` `` | 功能与兼容 |  |
| <a id="b9432"></a>CC-345-c75e2461a7 B9432 | 待核对 | Mac+Linux | 2.1.345 · 104 | `` Fixed an unrelated program sometimes being ended when Claude Code stops a local MCP server, on macOS and Linux `` | 功能与兼容 | macOS · 常规与提前退出未误杀独立进程，PID 复用待验 · [验收](macOS验收/CC-345-c75e2461a7/验收记录.md) |
| CC-339-3e2614859c B9184 | 待核对 | 共享 | 2.1.339 · 387 | `` Fixed Ctrl+C and Ctrl+D doing nothing at permission prompts, in MCP server forms and in `claude setup-token`: pressed twice, they now cancel or exit `` | 功能与兼容 |  |
| CC-337-48c532747e B9094 | 待核对 | 共享 | 2.1.337 · 543 | `` Fixed skills from MCP servers (beta) disappearing when the server rate-limited a second request for them at startup `` | 功能与兼容 |  |
| CC-337-0cfe28e21e B9088 | 待核对 | 共享 | 2.1.337 · 537 | `` Fixed Enable, Disable and Clear authentication in `/mcp` and `/plugin` going wrong when the MCP server had changed since the screen was drawn `` | 功能与兼容 |  |
| CC-337-6cbdfbe989 B9077 | 待核对 | 共享 | 2.1.337 · 526 | `` Fixed Claude Code refusing to send emails, messages and calendar invites through MCP tools when they included your email address and a link to the SEC's website `` | 功能与兼容 |  |
| CC-335-46ec0dea07 B8793 | 待核对 | 共享 | 2.1.335 · 849 | `` Fixed `/context` listing MCP tools as deferred after the API endpoint had refused tool search `` | 功能与兼容 |  |
| CC-335-9e6080234e B8785 | 待核对 | 共享 | 2.1.335 · 841 | `` Fixed MCP forms that couldn't be accepted after an optional text field was filled in and emptied again `` | 功能与兼容 |  |
| CC-334-2527c2dc2b B8640 | 待核对 | 共享 | 2.1.334 · 1017 | `` Fixed importing MCP servers from Claude Desktop giving two servers the same name `` | 功能与兼容 |  |
| CC-334-6f862e7f2f B8620 | 待核对 | 共享 | 2.1.334 · 996 | `` Fixed MCP forms blocking Accept after a valid pick, a pasted date such as “tomorrow” staying marked invalid, and a typed date being replaced by an older answer `` | 功能与兼容 |  |
| CC-334-1547cf8409 B8615 | 待核对 | 共享 | 2.1.334 · 991 | `` Fixed several Skill calls in one reply each re-sending the agent list and MCP server instructions `` | 功能与兼容 |  |
| CC-334-37f1dce1ed B8612 | 待核对 | 共享 | 2.1.334 · 988 | `` Fixed MCP servers causing high CPU use when they ask for a zero retry delay and keep closing their event stream, and memory growing each time a connection drops and reconnects `` | 功能与兼容 |  |
| CC-333-6bb606c75e B8375 | 待核对 | 共享 | 2.1.333 · 1302 | `` Fixed memory growing without bound while a hook in `claude -p`, an MCP server or a language server keeps printing large output or notifications without pause `` | 功能与兼容 |  |
| CC-332-877daf6747 B8198 | 待核对 | 共享 | 2.1.332 · 1543 | `` Fixed MCP tool calls failing with "malformed task handle" when the server's task ID is longer than 128 characters; IDs of up to 1,024 characters now work `` | 功能与兼容 |  |
| CC-330-fcda0e13a0 B7920 | 待核对 | 共享 | 2.1.330 · 1827 | `` Fixed an "MCP server blocked by enterprise policy: easel" warning showing at every start when an MCP allowlist or denylist excludes the built-in chart tool, which stays blocked `` | 功能与兼容 |  |
| CC-330-c0347096d2 B7893 | 待核对 | 共享 | 2.1.330 · 1800 | `` Fixed MCP resources from claude.ai connectors and plugin servers not being attached when @-mentioned in the terminal's prompt box `` | 功能与兼容 |  |
| CC-330-e4929f4411 B7888 | 待核对 | 共享 | 2.1.330 · 1795 | `` Fixed turns failing with "JSON schema is invalid", and session files growing by many megabytes, when many MCP tools have an input schema that the API refuses `` | 功能与兼容 |  |
| CC-329-e6378b2f10 B7781 | 待核对 | 共享 | 2.1.329 · 1963 | `` Fixed the Claude Docs connector's tools going missing when a plugin or MCP server at the same address failed to connect, and its error wrongly suggesting `/login` `` | 功能与兼容 |  |
| CC-329-7986a1ace2 B7774 | 待核对 | 共享 | 2.1.329 · 1956 | `` Fixed `claude mcp login` and `/mcp` saying a service doesn't accept sign-ins from Claude Code when the service's client registration had been retired (HTTP 410 Gone) `` | 功能与兼容 |  |
| CC-329-57bf358f42 B7773 | 待核对 | 共享 | 2.1.329 · 1955 | `` Fixed Claude not being told that a connected MCP server's tools could not be loaded, and taking it for a server with no tools, in sessions with tool search `` | 功能与兼容 |  |
| CC-329-d140b75e73 B7760 | 待核对 | 共享 | 2.1.329 · 1942 | `` Fixed an MCP server being signed in again after you cleared its authentication while a token refresh was running `` | 功能与兼容 |  |
| CC-327-ebccfd71a4 B7523 | 待核对 | 共享 | 2.1.327 · 2301 | `` Fixed an MCP server's long question being cut off after one row, text fields hiding long pastes with no sign, and a doubled divider line in `/plugin`'s options and `/login`'s Bedrock and Vertex steps `` | 功能与兼容 |  |
| CC-327-746edd8ad3 B7512 | 待核对 | 共享 | 2.1.327 · 2290 | `` Fixed `/mcp` saying no servers were configured after one was added during a session or declined; it now says what to do `` | 功能与兼容 |  |
| CC-327-0463755637 B7475 | 待核对 | 共享 | 2.1.327 · 2249 | `` Fixed remote MCP servers staying disconnected after a longer outage such as a VPN drop: most servers on other machines reached by hostname over https are now retried in the background for about a day `` | 功能与兼容 |  |
| CC-326-9cd2cbec36 B7153 | 待核对 | 共享 | 2.1.326 · 2470 | `` Fixed Tab and Shift+Tab not moving between fields in an MCP server's input form, and a required field there keeping its tick after being emptied `` | 功能与兼容 |  |
| CC-326-24d2306731 B7152 | 待核对 | 共享 | 2.1.326 · 2469 | `` Fixed pressing `c` to copy an MCP sign-in URL leaving a stray `c` in the paste field `` | 功能与兼容 |  |
| CC-326-d6dd5994e1 B7149 | 待核对 | 共享 | 2.1.326 · 2466 | `` Fixed Enable in `/mcp` showing no progress for a slow server, and a second Enter disabling it again `` | 功能与兼容 |  |
| CC-326-710ec5ae1e B7148 | 待核对 | 共享 | 2.1.326 · 2465 | `` Fixed Esc doing nothing while an MCP server reconnects: Esc, or Ctrl+C pressed twice, now closes the wait and the reconnect continues in the background `` | 功能与兼容 |  |
| CC-326-f36a89bc99 B7145 | 待核对 | 共享 | 2.1.326 · 2462 | `` Fixed MCP tools with a root `anyOf` or `oneOf` showing Claude only the first branch's form of an argument; text such as `42` can now arrive as a number where another branch takes one `` | 功能与兼容 |  |
| CC-326-2fc0ad4230 B7144 | 待核对 | 共享 | 2.1.326 · 2461 | `` Fixed Claude not being told that a remote MCP server's question was declined when the server then failed the tool call `` | 功能与兼容 |  |
| CC-326-ae58d0d8d7 B7141 | 待核对 | 共享 | 2.1.326 · 2458 | `` Fixed tool search sometimes loading another MCP server's tool when asked for a tool by its exact name; you may be asked again for that tool `` | 功能与兼容 |  |
| CC-326-e3e82e2a75 B7140 | 待核对 | 共享 | 2.1.326 · 2457 | `` Fixed parallel MCP tool calls reading another call's saved result when two long results arrived in the same millisecond (anthropics/claude-code#105138) `` | 功能与兼容 |  |
| CC-325-832767f886 B6984 | 待核对 | 共享 | 2.1.325 · 2807 | `` Fixed Code Mode scripts ignoring a worktree entered with `EnterWorktree`, writing `~` paths into the project, and leaving `/mcp` showing an MCP server as connected after its sign-in expired `` | 功能与兼容 |  |
| CC-325-f3b37e5b7f B6976 | 待核对 | 共享 | 2.1.325 · 2799 | `` Fixed MCP tool calls from an SDK host answering "Not connected" after a tool call had reconnected the MCP server `` | 功能与兼容 |  |
| CC-325-027a60cd6d B6974 | 待核对 | 共享 | 2.1.325 · 2797 | `` Fixed an MCP server staying "needs authentication", and its `mcp_tool` hooks being skipped, after a token refresh that was refused only for a moment `` | 功能与兼容 |  |
| CC-323-ca6a96110c B6756 | 待核对 | 共享 | 2.1.323 · 2984 | `` Fixed headless sessions ending when an SDK host sent a null entry in an MCP server's tools list `` | 功能与兼容 |  |
| CC-323-2deb9e699d B6748 | 待核对 | 共享 | 2.1.323 · 2976 | `` Fixed MCP link prompts offering Accept for non-http links without saying the link wouldn't open `` | 功能与兼容 |  |
| CC-323-88da57a5c5 B6733 | 待核对 | 共享 | 2.1.323 · 2961 | `` Fixed `/export` silently stopping early after a long run of calls to an MCP tool that is no longer loaded `` | 功能与兼容 |  |
| CC-323-dba3a0415b B6697 | 待核对 | 共享 | 2.1.323 · 2925 | `` Fixed MCP tool calls ending in the sign-in server's error, such as `TOKEN_EXPIRED`, instead of asking you to sign in again `` | 功能与兼容 |  |
| CC-321-1ff5b87fe6 B6616 | 待核对 | 共享 | 2.1.321 · 3264 | `` Fixed a blank screen or no answer at startup, and empty `claude mcp list` output, when a stored MCP sign-in record was null `` | 功能与兼容 |  |
| CC-321-97db68b499 B6611 | 待核对 | 共享 | 2.1.321 · 3259 | `` Fixed `PreToolUse` `mcp_tool` hooks on stdio and HTTP MCP servers being skipped when their answer was over 16 MiB; the tool call is now refused `` | 功能与兼容 |  |
| CC-321-75daffe992 B6594 | 待核对 | 共享 | 2.1.321 · 3242 | `` Fixed an MCP server sometimes showing as connected with no tools after it was reconnected or the session's directory changed while its tools were still loading `` | 功能与兼容 |  |
| CC-321-e4278d3e23 B6578 | 待核对 | 共享 | 2.1.321 · 3226 | `` Fixed a project's MCP server being disconnected after the first message in a Claude Desktop Code tab session when the desktop app has an MCP server or extension of the same name `` | 功能与兼容 |  |
| CC-321-f4d684c804 B6554 | 待核对 | 共享 | 2.1.321 · 3202 | `` Fixed `claude mcp login` printing a SEP-2352 issuer warning each time you sign in again to a server that Claude Code registered with `` | 功能与兼容 |  |
| CC-318-0a87b2bd5a B6344 | 待核对 | 共享 | 2.1.318 · 3477 | `` Fixed stdio MCP servers that exit on the version probe being re-probed on every start; a server that dies in under 3s for its own reason is also pinned to the legacy handshake for 7 days `` | 功能与兼容 |  |
| CC-317-803cc74b0f B6259 | 待核对 | 共享 | 2.1.317 · 3560 | `` Fixed project and local MCP servers disconnecting after the first turn in some Claude desktop sessions `` | 功能与兼容 |  |
| CC-314-a9d0a10514 B6113 | 待核对 | Mac | 2.1.314 · 3710 | `` Fixed `claude mcp logout` reporting success when the MCP sign-in was not removed, for example while the macOS keychain is locked over SSH `` | 功能与兼容 |  |
| CC-314-66a5250b01 B6112 | 待核对 | 共享 | 2.1.314 · 3709 | `` Fixed MCP servers that also work without sign-in showing "needs authentication" after their stored sign-in stopped working; they are now used signed out `` | 功能与兼容 |  |
| CC-311-8426d9d8ec B6028 | 待核对 | 共享 | 2.1.311 · 3903 | `` Fixed `/mcp` showing a remote server as failed after "Clear authentication" when the server works without sign-in `` | 功能与兼容 |  |
| CC-311-9208eb4dd0 B5991 | 待核对 | 共享 | 2.1.311 · 3866 | `` Fixed interrupting Claude not taking effect until a timeout while an MCP server had not answered a resource read or a skill was still downloading `` | 功能与兼容 |  |
| CC-309-00aa07d916 B5906 | 待核对 | 共享 | 2.1.309 · 3989 | `` Fixed sandboxed commands and auto-accepted edits being able to modify the MCP config file passed with `--mcp-config` `` | 功能与兼容 |  |
| CC-307-6eb4a2fe18 B5882 | 待核对 | 共享 | 2.1.307 · 4092 | `` Fixed write tools on a directly configured GitHub MCP server showing a form that closed without creating anything in the desktop app's Code tab `` | 功能与兼容 |  |
| CC-307-133c51e0c6 B5870 | 待核对 | 共享 | 2.1.307 · 4080 | `` Fixed a turn sometimes starting without an SDK MCP server's latest tools when a background task was running `` | 功能与兼容 |  |
| CC-307-80de66a51f B5868 | 待核对 | Mac+Linux | 2.1.307 · 4078 | `` Fixed MCP servers being reported as timed out, and staying failed in headless runs, when a macOS or Linux computer went to sleep while they were connecting `` | 功能与兼容 |  |
| CC-307-a6d91bea64 B5867 | 待核对 | Mac | 2.1.307 · 4077 | `` Fixed MCP servers showing "needs authentication" in `claude -p` on macOS while the login keychain was locked; they now say why, and the next run after an unlock connects without a new sign-in `` | 功能与兼容 |  |
| CC-306-b027adafa0 B5862 | 待核对 | 共享 | 2.1.306 · 4120 | `` Fixed an API error being replaced by "prompt is too long", and an unneeded compaction, in sessions with many MCP tools `` | 功能与兼容 |  |
| CC-305-faf036d4bc B5837 | 待核对 | 共享 | 2.1.305 · 4130 | `` Fixed an MCP server passed by a cloud session or by the SDK's `setMcpServers` being replaced later in the session by a same-named server from your own settings `` | 功能与兼容 |  |
| CC-300-03786ba620 B5625 | 待核对 | 共享 | 2.1.300 · 4405 | `` Fixed Claude not being told about an MCP server's tools and instructions until its next tool call, when the server finished connecting after a compaction `` | 功能与兼容 |  |
| CC-300-c3c9665591 B5605 | 待核对 | 共享 | 2.1.300 · 4385 | `` Fixed automatic tool search (`ENABLE_TOOL_SEARCH=auto`) turning off part-way through a conversation, for example while MCP servers reconnect after a resume `` | 功能与兼容 |  |
| CC-299-e19d2d3cc4 B5527 | 待核对 | 共享 | 2.1.299 · 4574 | `` Fixed MCP OAuth sign-in, token refresh and sign-out not sending configured `headers`/`headersHelper` values, which broke servers behind an authenticating proxy `` | 功能与兼容 |  |
| CC-299-d366c7bfab B5509 | 待核对 | 共享 | 2.1.299 · 4556 | `` Fixed `--bare` sessions leaving out an MCP server named `constructor` or `prototype` that `--channels` asked for `` | 功能与兼容 |  |
| CC-299-69f4eb9d07 B5491 | 待核对 | 共享 | 2.1.299 · 4538 | `` Fixed MCP servers added to a running headless or SDK session being connected before some policy checks ran; a blocked server is now reported as failed without being contacted `` | 功能与兼容 |  |
| CC-299-f604cddb56 B5476 | 待核对 | 共享 | 2.1.299 · 4523 | `` Fixed deny and ask rules for an MCP server (`mcp__<server>`) not applying when the server's normalized name contains a double underscore `` | 功能与兼容 |  |
| CC-299-76ab4a0e06 B5453 | 待核对 | 共享 | 2.1.299 · 4500 | `` Fixed MCP servers named `constructor` or `prototype` in an MCP config never being connected `` | 功能与兼容 |  |
| CC-296-9224a0b537 B5373 | 待核对 | 共享 | 2.1.296 · 4681 | `` Fixed `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` re-running a finished turn after a restart when an MCP tool result had ended that turn `` | 功能与兼容 |  |
| CC-296-25a2aefb61 B5352 | 待核对 | 共享 | 2.1.296 · 4660 | `` Fixed headless sessions starting a folder's `.mcp.json` or plugin MCP server that was switched off for that folder, after changing directory or reloading plugins `` | 功能与兼容 |  |
| CC-295-833c56cbe3 B5310 | 待核对 | 共享 | 2.1.295 · 4831 | `` Fixed an MCP sign-in or reconnect that finishes late in headless and SDK sessions relisting a server set with `setMcpServers()` as your own `` | 功能与兼容 |  |
| CC-295-e37c85fde7 B5298 | 待核对 | 共享 | 2.1.295 · 4818 | `` Fixed non-interactive sessions telling you about MCP servers that need authentication when your request doesn't use them `` | 功能与兼容 |  |
| CC-295-c707640a40 B5267 | 待核对 | 共享 | 2.1.295 · 4786 | `` Fixed the notification for an MCP tool call that moved to the background showing a shortened task id `` | 功能与兼容 |  |
| CC-295-7445faa604 B5262 | 待核对 | 共享 | 2.1.295 · 4781 | `` Fixed Claude not being told when you stop a long-running MCP tool call from the tasks panel or a connected client `` | 功能与兼容 |  |
| CC-295-eaaf10f8ab B5252 | 待核对 | 共享 | 2.1.295 · 4771 | `` Fixed an interrupt not ending the turn until a timeout while Claude waited for an MCP server's resource list `` | 功能与兼容 |  |
| CC-295-b566af7bd2 B5234 | 待核对 | 共享 | 2.1.295 · 4752 | `` Fixed remote MCP connections being dropped when a server's error reply happened to contain a network error name `` | 功能与兼容 |  |
| CC-295-c3a595144c B5233 | 待核对 | 共享 | 2.1.295 · 4751 | `` Fixed remote MCP servers in headless and SDK sessions staying disconnected after an outage longer than 15 seconds, or reconnecting in a tight loop to a server that drops each connection right after it connects; repeated drops now back off, up to 30s `` | 功能与兼容 |  |
| CC-290-d29e194ab3 B4933 | 待核对 | 共享 | 2.1.290 · 5068 | `` Fixed an MCP server provided by your organization being relisted as your own after signing in or reconnecting, including from a late result in headless and SDK sessions `` | 功能与兼容 |  |
| CC-288-420469b7fa B4860 | 待核对 | 共享 | 2.1.288 · 5328 | `` Fixed the Agent tool in `claude mcp serve` always reporting no available agents and rejecting every subagent_type `` | 功能与兼容 |  |
| CC-287-66936c2679 B4753 | 待核对 | 共享 | 2.1.287 · 5415 | `` Fixed headless sessions reporting an MCP server as needing authentication after one refused call, even though later calls succeed `` | 功能与兼容 |  |
| CC-287-f6e05b09bb B4721 | 待核对 | 共享 | 2.1.287 · 5383 | `` Fixed Claude being told to page large MCP results saved as JSON with Read's offset and limit, which cannot split one long line `` | 功能与兼容 |  |
| CC-287-bdb0eebca2 B4711 | 待核对 | 共享 | 2.1.287 · 5373 | `` Fixed switching between Opus 5.5 and Sonnet 5.5 (`/model`, `opusplan`) rewriting earlier MCP tool announcements, which could drop earlier extended thinking `` | 功能与兼容 |  |
| CC-286-2f4ffdd7a9 B4644 | 待核对 | 共享 | 2.1.286 · 5490 | `` Fixed a repeat MCP sign-in request from Claude replacing the pending sign-in link, which could stop that link from working `` | 功能与兼容 |  |
| CC-286-8528e69ad2 B4643 | 待核对 | 共享 | 2.1.286 · 5489 | `` Fixed MCP connectors listing no tools for up to a day after their server dropped the older MCP handshake `` | 功能与兼容 |  |
| CC-286-56d7db977c B4633 | 待核对 | 共享 | 2.1.286 · 5479 | `` Fixed headless sessions repeating the "MCP servers require authentication" reminder after a successful re-authentication when the MCP discovery cache is enabled `` | 功能与兼容 |  |
| CC-284-6b2eebec36 B4439 | 待核对 | 共享 | 2.1.284 · 5735 | `` Fixed `{"decision":"block"}` returned by Elicitation and ElicitationResult hooks being ignored; it now declines the MCP elicitation, as exit code 2 does `` | 功能与兼容 |  |
| CC-283-dfca5821c4 B4347 | 待核对 | 共享 | 2.1.283 · 5830 | `` Fixed `/context` not counting MCP server instructions: they now appear as their own row and count toward the total `` | 功能与兼容 |  |
| CC-283-66abcaef15 B4331 | 待核对 | 共享 | 2.1.283 · 5814 | `` Fixed MCP sign-in for a server with no valid URL failing with an opaque SDK error; `/mcp` no longer offers Authenticate for such servers `` | 功能与兼容 |  |
| CC-283-9948087ef7 B4330 | 待核对 | 共享 | 2.1.283 · 5813 | `` Fixed a brief HTTP 404 from a stateless remote MCP server (for example a proxy mid-redeploy) leaving that server unusable for the rest of the session while still shown as connected `` | 功能与兼容 |  |
| CC-283-983ad06190 B4328 | 待核对 | 共享 | 2.1.283 · 5811 | `` Fixed MCP progress notifications being discarded once a long-running tool call moved to the background; the background task now shows the latest progress `` | 功能与兼容 |  |
| CC-281-1602a53e35 B4142 | 待核对 | 共享 | 2.1.281 · 6039 | `` Fixed the same MCP server being connected twice when a plugin or claude.ai connector and a configured server spell its URL differently (host letter case, default port, trailing slash) `` | 功能与兼容 |  |
| CC-281-84a51ede26 B4141 | 待核对 | 共享 | 2.1.281 · 6038 | `` Fixed `mcp_tool` hooks on blocking events (PreToolUse and similar) being skipped while their MCP server was still connecting; they now wait for it, up to the MCP connect timeout `` | 功能与兼容 |  |
| CC-281-9dc7e284cc B4134 | 待核对 | 共享 | 2.1.281 · 6031 | `` Fixed scheduled routine and notification turns in remote sessions not receiving turn-start notices (newly available tools, MCP changes, date, todos) until after the first tool call `` | 功能与兼容 |  |
| CC-281-7bd252844a B4119 | 待核对 | 共享 | 2.1.281 · 6016 | `` Fixed interactive startup waiting on the managed-settings network request (about 80 ms, 17+ seconds when the network is unreachable) when no MCP servers or plugins are configured `` | 功能与兼容 |  |
| CC-280-a96c7a3044 B4037 | 待核对 | 共享 | 2.1.280 · 6214 | `` Fixed an MCP server re-added under the same name after `claude mcp remove` still showing as needing authentication instead of reconnecting `` | 功能与兼容 |  |
| CC-275-bedaac9f0c B3835 | 待核对 | 共享 | 2.1.275 · 6390 | `` Fixed @-mention file suggestions being buried below MCP resources when using a custom `fileSuggestion` command or typing `@.`/`@./` `` | 功能与兼容 |  |
| CC-274-7f839cd15c B3751 | 待核对 | 共享 | 2.1.274 · 6493 | `` Fixed MCP tool calls refused with 403 insufficient_scope being reported as an expired sign-in: the error now names the missing permissions and points to `/mcp` re-authentication `` | 功能与兼容 |  |
| CC-274-1ab7ff659c B3749 | 待核对 | 共享 | 2.1.274 · 6491 | `` Fixed Streamable HTTP MCP tool calls timing out after about 5 minutes even when a longer per-server `timeout` was set `` | 功能与兼容 |  |
| CC-274-8bef16f656 B3748 | 待核对 | 共享 | 2.1.274 · 6490 | `` Fixed MCP servers configured as `http` that only speak legacy HTTP+SSE failing to connect when they answer the first request with 422 or another 4xx error `` | 功能与兼容 |  |
| CC-271-5143558fd5 B3632 | 待核对 | 共享 | 2.1.271 · 6690 | `` Fixed Ctrl+O cancelling pending MCP server reconnects, and `/mcp` sent from Remote Control failing while the transcript view is open `` | 功能与兼容 |  |
| CC-271-716c3e0687 B3631 | 待核对 | 共享 | 2.1.271 · 6689 | `` Fixed tool search returning no match when Claude selects an MCP tool by its bare name instead of its full `mcp__server__tool` name `` | 功能与兼容 |  |
| CC-271-2a8d14b786 B3630 | 待核对 | 共享 | 2.1.271 · 6688 | `` Fixed MCP OAuth mishandling client registrations: denying consent forced a new one, one for another redirect URI was reused, and a concurrent write could delete a valid one or keep a mismatched one `` | 功能与兼容 |  |
| CC-271-bc3d1a8cee B3627 | 待核对 | 共享 | 2.1.271 · 6685 | `` Fixed resumed `claude -p` sessions whose tools all come from MCP servers failing with "At least one tool must have defer_loading=false" `` | 功能与兼容 |  |
| CC-269-8aa0003cea B3556 | 待核对 | 共享 | 2.1.269 · 6799 | `` Fixed MCP servers reconnecting when an updated config only changed the order of the server URL's query parameters `` | 功能与兼容 |  |
| CC-268-77e900f532 B3464 | 待核对 | 共享 | 2.1.268 · 6888 | `` Fixed MCP server OAuth sign-in failing with "No available ports for OAuth redirect" when the local callback port range can't be bound `` | 功能与兼容 |  |
| CC-268-712570cfa5 B3454 | 待核对 | 共享 | 2.1.268 · 6878 | `` Fixed Claude sometimes replying "your message came through empty" after an MCP tool call `` | 功能与兼容 |  |
| CC-267-13b9ef62fc B3421 | 待核对 | 共享 | 2.1.267 · 6991 | `` Fixed resumed sessions rewriting the inline tool set when an MCP connector reconnects at a different moment than before `` | 功能与兼容 |  |
| CC-267-224a5d8164 B3417 | 待核对 | 共享 | 2.1.267 · 6987 | `` Fixed a tool that disappears mid-conversation, from a disconnected MCP server or an upgrade, rewriting the tool list and discarding earlier thinking `` | 功能与兼容 |  |
| CC-267-407539343b B3416 | 待核对 | 共享 | 2.1.267 · 6986 | `` Fixed earlier reasoning being dropped when an MCP server re-sends, or a built-in tool re-renders, a tool the model already loaded `` | 功能与兼容 |  |
| CC-265-1815172cc8 B3375 | 待核对 | 共享 | 2.1.265 · 7056 | `` Fixed MCP servers configured as `http` that only speak the legacy HTTP+SSE transport never connecting; Claude Code now falls back to SSE as the MCP spec describes `` | 功能与兼容 |  |
| CC-260-5d5889291b B3231 | 待核对 | 共享 | 2.1.260 · 7172 | `` Fixed SDK-provided MCP servers (e.g. Desktop connectors) sometimes missing from the first turn and only appearing on the next one `` | 功能与兼容 |  |
| CC-257-db9116e6a3 B3127 | 待核对 | 共享 | 2.1.257 · 7324 | `` Fixed WebSocket MCP server connection failures being logged as "[object ErrorEvent]" instead of the underlying error `` | 功能与兼容 |  |
| CC-248-c500ec1565 B2969 | 待核对 | 共享 | 2.1.248 · 7482 | `` Fixed MCP servers whose `headersHelper` supplies the `Authorization` header falling into OAuth discovery on a 401 instead of re-running the helper and retrying the call as documented `` | 功能与兼容 |  |
| CC-247-ac9dc10abd B2918 | 待核对 | 共享 | 2.1.247 · 7516 | `` Fixed fast arrow-key + Enter sequences acting on the row above the one you navigated to in history search, `/config`, `/mcp`, `/skills`, background tasks, and `/model` `` | 功能与兼容 |  |
| CC-246-2ba812bf8b B2901 | 待核对 | 共享 | 2.1.246 · 7596 | `` Fixed MCP tools marked `requiresUserInteraction` still offering "Yes, and don't ask again" in their permission prompt; the option wrote an allow rule the tool then ignored `` | 功能与兼容 |  |
| CC-246-989f4837d6 B2894 | 待核对 | 共享 | 2.1.246 · 7589 | `` Fixed `--strict-mcp-config` sessions prompting to approve `.mcp.json` servers they would never load, which left background sessions waiting at startup `` | 功能与兼容 |  |
| CC-246-82c4059613 B2861 | 待核对 | 共享 | 2.1.246 · 7556 | `` Fixed MCP tool calls interrupted by an incoming message in headless/remote sessions being reported to the model as "completed with no output" instead of an explicit interrupted error `` | 功能与兼容 |  |
| CC-243-22741a179f B2820 | 待核对 | 共享 | 2.1.243 · 7644 | `` Fixed `/status` showing "Found invalid entries in: ." with no filename when `~/.claude.json` has an invalid MCP server entry `` | 功能与兼容 |  |
| CC-243-2b3ab463d5 B2802 | 待核对 | 共享 | 2.1.243 · 7626 | `` Fixed MCP server sign-in started from the desktop app failing with "Invalid redirect URI" on servers that support client ID metadata documents (for example Linear) `` | 功能与兼容 |  |
| CC-243-c78d3a4253 B2801 | 待核对 | 共享 | 2.1.243 · 7625 | `` Fixed remote MCP servers in non-interactive (`-p`) and SDK sessions never recovering after a dropped connection; they now reconnect automatically or report as failed `` | 功能与兼容 |  |
| CC-239-9455634ec3 B2746 | 待核对 | 共享 | 2.1.239 · 7700 | `` Fixed remote MCP servers staying failed after a transient 5xx on a mid-session reconnect in cloud sessions or via SDK `setMcpServers()` `` | 功能与兼容 |  |
| CC-238-e59780bf38 B2708 | 待核对 | 共享 | 2.1.238 · 7763 | `` Fixed stdio MCP servers receiving a `server/discover` request before `initialize`, forcing lazy servers to start their backend on every session open `` | 功能与兼容 |  |
| CC-238-c73951483c B2703 | 待核对 | 共享 | 2.1.238 · 7758 | `` Fixed MCP elicitation dialogs showing nothing for URLs longer than 4,096 characters, and permission prompts dropping the "don't ask again" option when the project path didn't fit the terminal width `` | 功能与兼容 |  |
| CC-236-33db912768 B2663 | 待核对 | 共享 | 2.1.236 · 7798 | `` Fixed clipboard copy, background housekeeping, background sessions, and local MCP logs breaking after the directory a session had switched into was removed (since 2.1.229) `` | 功能与兼容 |  |
| CC-233-3de997de6f B2578 | 待核对 | 共享 | 2.1.233 · 7915 | `` Fixed bundled skill aliases like `/checkup` and `/review` reporting "Unknown command" in `-p` mode or with plugins/MCP loaded when a user or project skill shadows the bundled skill `` | 功能与兼容 |  |
| CC-231-412467308a B2520 | 待核对 | 共享 | 2.1.231 · 7982 | `` Fixed MCP OAuth sign-in failing with a redirect URI mismatch for servers that use a pre-registered OAuth client, such as Slack `` | 功能与兼容 |  |
| CC-229-90dcae336a B2499 | 待核对 | 共享 | 2.1.229 · 7997 | `` Fixed MCP OAuth with strict authorization servers by using `127.0.0.1` instead of `localhost` in the redirect URI `` | 功能与兼容 |  |
| CC-224-bf79a5f717 B2431 | 待核对 | 共享 | 2.1.224 · 8082 | `` Fixed MCP tools that connect mid-turn being deferred for tool search without their names announced to the model `` | 功能与兼容 |  |
| CC-222-377044e34a B2390 | 待核对 | 共享 | 2.1.222 · 8137 | `` Fixed tool errors not being displayed for tools no longer available locally, for example after an MCP server is removed `` | 功能与兼容 |  |
| CC-221-520c6a7073 B2356 | 待核对 | 共享 | 2.1.221 · 8166 | `` Fixed a rare wake-from-sleep race where two Claude Code processes could both refresh the same MCP connector or WIF OAuth token at once, forcing re-authentication `` | 功能与兼容 |  |
| CC-221-c11b29bec4 B2347 | 待核对 | 共享 | 2.1.221 · 8157 | `` Fixed the thinking toggle having no effect for the rest of a session that started with thinking off; disabling an MCP server mid-connect no longer silently reverts `` | 功能与兼容 |  |
| CC-214-105ec58c25 B2215 | 待核对 | 共享 | 2.1.214 · 8374 | `` Fixed MCP transient errors during prompts/resources refresh clearing the server's slash commands and resources `` | 功能与兼容 |  |
| CC-210-10e5050ae2 B2077 | 待核对 | 共享 | 2.1.210 · 8495 | `` Fixed SDK MCP servers registered via an `initialize` control request waiting until the next turn to start connecting `` | 功能与兼容 |  |
| CC-206-c4f5bec002 B1971 | 待核对 | 共享 | 2.1.206 · 8600 | `` Fixed OAuth MCP servers requiring manual re-authentication after a single failed token refresh `` | 功能与兼容 |  |
| CC-196-f8fe4f4c58 B1793 | 待核对 | 共享 | 2.1.196 · 8816 | `` Fixed MCP OAuth requesting the authorization server's full `scopes_supported` catalog when no scope is specified, causing `invalid_scope` failures on GitLab self-hosted and other enterprise IdPs `` | 功能与兼容 |  |
| CC-186-1f3429f303 B1694 | 待核对 | 共享 | 2.1.186 · 8932 | `` Fixed a misleading "MCP server disconnected" notice for intentionally retired tools when resuming older sessions `` | 功能与兼容 |  |
| CC-169-f886437af5 B1492 | 待核对 | 共享 | 2.1.169 · 9149 | `` Fixed enterprise managed MCP policies (`allowedMcpServers`/`deniedMcpServers`) not being enforced on reconnect, IDE-typed configs, `--mcp-config` servers during the first session after install, or before remote settings loaded; also fixed slow cold starts for orgs without remote settings `` | 功能与兼容 |  |
| CC-166-c55dd88346 B1482 | 待核对 | 共享 | 2.1.166 · 9201 | `` Fixed managed-settings `allowedMcpServers`/`deniedMcpServers` predicates not matching when they use `${VAR}` references `` | 功能与兼容 |  |
| CC-163-c953fca9d4 B1463 | 待核对 | 共享 | 2.1.163 · 9231 | `` Fixed a stray "(no content)" line left in the transcript after closing panel dialogs like /mcp and /plugins `` | 功能与兼容 |  |
| CC-153-0a50786b77 B1262 | 待核对 | 共享 | 2.1.153 · 9428 | `` Fixed stateful MCP servers without the optional GET SSE stream reconnect-looping on `tools/list` (regression in v2.1.147) `` | 功能与兼容 |  |
| CC-142-76c5f2f5da B1039 | 待核对 | 共享 | 2.1.142 · 9685 | `` Fixed `MCP_TOOL_TIMEOUT` not raising the per-request fetch timeout for remote HTTP and SSE MCP servers, which capped tool calls at 60 seconds regardless of the configured value `` | 功能与兼容 |  |
| CC-141-bce0b03ad0 B1021 | 待核对 | 共享 | 2.1.141 · 9755 | `` Fixed remote MCP servers disconnecting unnecessarily when the optional server-events stream failed to reconnect — tool calls continue over POST `` | 功能与兼容 |  |
| CC-139-e78d209a4d B946 | 待核对 | 共享 | 2.1.139 · 9823 | `` Fixed MCP resources from disconnected servers lingering in `@server:` autocomplete `` | 功能与兼容 |  |
| CC-139-d0c54b2f18 B936 | 待核对 | 共享 | 2.1.139 · 9813 | `` Fixed silent `exit 1` when 10+ MCP servers are configured and the cache directory is unwritable — the error message now includes the underlying cause `` | 功能与兼容 |  |
| CC-136-75ef14b7d7 B905 | 待核对 | 共享 | 2.1.136 · 9897 | `` Fixed MCP tool results being invisible when the server returns content blocks `` | 功能与兼容 |  |
| CC-133-9a500a6e71 B849 | 待核对 | 共享 | 2.1.133 · 9913 | `` Fixed `HTTP(S)_PROXY` / `NO_PROXY` / mTLS not being respected for the full MCP OAuth flow including discovery, dynamic client registration, token exchange, and token refresh `` | 功能与兼容 |  |
| CC-121-a74d8a8321 B682 | 待核对 | 共享 | 2.1.121 · 10116 | `` Fixed Microsoft 365 MCP OAuth failing with duplicate or unsupported `prompt` parameter `` | 功能与兼容 |  |
| CC-120-599975c7a4 B643 | 待核对 | 共享 | 2.1.120 · 10141 | `` Fixed pressing Esc during a stdio MCP tool call closing the entire server connection (regression in 2.1.105) `` | 功能与兼容 |  |
| CC-119-250bcfe804 B630 | 待核对 | 共享 | 2.1.119 · 10204 | `` Fixed `/doctor` warning about MCP server entries overridden by a higher-precedence scope `` | 功能与兼容 |  |
| CC-119-7aa07313fa B626 | 待核对 | 共享 | 2.1.119 · 10199 | `` Fixed disabled MCP servers appearing as "failed" in `/status` `` | 功能与兼容 |  |
| CC-119-571d8f56a2 B604 | 待核对 | 共享 | 2.1.119 · 10177 | `` Fixed MCP HTTP connections failing with "Invalid OAuth error response" when servers returned non-JSON bodies for OAuth discovery requests `` | 功能与兼容 |  |
| CC-118-50296d9e5d B566 | 待核对 | 共享 | 2.1.118 · 10227 | `` Fixed MCP OAuth refresh proceeding without its cross-process lock under contention `` | 功能与兼容 |  |
| CC-118-927b3c186f B565 | 待核对 | 共享 | 2.1.118 · 10226 | `` Fixed an unhandled promise rejection when an MCP server's OAuth flow times out or is cancelled `` | 功能与兼容 |  |
| CC-118-5459f5eaa4 B564 | 待核对 | 共享 | 2.1.118 · 10225 | `` Fixed MCP step-up authorization silently refreshing instead of prompting for re-consent when the server's `insufficient_scope` 403 names a scope the current token already has `` | 功能与兼容 |  |
| CC-118-68ae2128a8 B563 | 待核对 | 共享 | 2.1.118 · 10224 | `` Fixed MCP servers whose OAuth token response omits `expires_in` requiring re-authentication every hour `` | 功能与兼容 |  |
| CC-117-b4b312f8a4 B544 | 待核对 | 共享 | 2.1.117 · 10270 | `` Fixed MCP `elicitation/create` requests auto-cancelling in print/SDK mode when the server finishes connecting mid-turn `` | 功能与兼容 |  |
| CC-117-170861a3f6 B542 | 待核对 | 共享 | 2.1.117 · 10268 | `` Fixed SDK `reload_plugins` reconnecting all user MCP servers serially `` | 功能与兼容 |  |
| CC-113-0025c93ece B473 | 待核对 | 共享 | 2.1.113 · 10326 | `` Fixed MCP concurrent-call timeout handling where a message for one tool call could silently disarm another call's watchdog `` | 功能与兼容 |  |
| CC-101-ccd399211b B315 | 待核对 | 共享 | 2.1.101 · 10539 | `` Fixed the `/mcp` menu offering OAuth-specific actions for MCP servers configured with `headersHelper`; Reconnect is now offered instead to re-invoke the helper script `` | 功能与兼容 |  |
| CC-101-3828928ae8 B308 | 待核对 | 共享 | 2.1.101 · 10532 | `` Fixed `claude mcp serve` tool calls failing with "Tool execution failed" in MCP clients that validate `outputSchema` `` | 功能与兼容 |  |
| CC-97-3c857f09ba B209 | 待核对 | 共享 | 2.1.97 至 2.1.98 · 10625, 10567 | `` Fixed MCP OAuth `oauth.authServerMetadataUrl` config override not being honored on token refresh after restart, affecting ADFS and similar IdPs `` | 功能与兼容 |  |
| CC-97-2e33f26476 B208 | 待核对 | 共享 | 2.1.97 · 10624 | `` Fixed MCP HTTP/SSE connections accumulating ~50 MB/hr of unreleased buffers when servers reconnect `` | 功能与兼容 |  |
| CC-90-a1d0a08b2f B122 | 待核对 | 共享 | 2.1.90 · 10738 | `` Fixed `--resume` causing a full prompt-cache miss on the first request for users with deferred tools, MCP servers, or custom agents (regression since v2.1.69) `` | 功能与兼容 |  |
| CC-136-4fbb829033 B858 | 待核对 | 共享 | 2.1.136 · 9850 | `` Fixed MCP servers configured in `.mcp.json`, plugins, and claude.ai connectors silently disappearing after `/clear` in the VS Code extension, JetBrains plugin, and Agent SDK `` | 宿主适配 |  |
| CC-346-84c2d97044 B9543 | 待核对 | 共享 | 2.1.346 · 40 | `` Fixed the cursor jumping out of the prompt while you type when an MCP server's form is waiting `` | 交互呈现 |  |
| CC-334-b8cd479022 B8632 | 待核对 | 共享 | 2.1.334 · 1009 | `` Fixed a stray icon and misaligned row in the `/` menu for commands named `agent-*`, `file-*`, `mcp-resource-*` or `mcp-template*` (anthropics/claude-code#73911) `` | 交互呈现 |  |
| CC-334-76098dc002 B8628 | 待核对 | 共享 | 2.1.334 · 1005 | `` Fixed files that start with a UTF-8 byte-order mark being misread: `.mcp.json` in `/team-onboarding`, custom themes, a plugin's `.lsp.json` and `claude gateway`'s managed settings `` | 交互呈现 |  |
| CC-334-1f4170e4f8 B8618 | 待核对 | 共享 | 2.1.334 · 994 | `` Fixed Markdown table borders out of line when a cell holds a tab, an ideographic space or a no-break space, and MCP tool results out of line when their keys have wide characters `` | 交互呈现 |  |
| CC-326-95cc2f2ab2 B7151 | 待核对 | 共享 | 2.1.326 · 2468 | `` Fixed the Ctrl+C hint on a background MCP task's question saying "cancel" when the second press leaves the question to answer later `` | 交互呈现 |  |
| CC-325-26ce1864a1 B6979 | 待核对 | 共享 | 2.1.325 · 2802 | `` Fixed a background MCP task's question opening over a message you were still typing; it now waits until you send or clear the draft, and the spinner and turn timer keep running `` | 交互呈现 |  |
| CC-290-157782d428 B4954 | 待核对 | 共享 | 2.1.290 · 5089 | `` Fixed `disableClaudeAiConnectors` and `allowedMcpServers` URL rules not being applied to some MCP entries declared in `.mcp.json`, plugins or agents `` | 交互呈现 |  |
| CC-287-5c188d566d B4728 | 待核对 | 共享 | 2.1.287 · 5390 | `` Fixed screen reader mode sending the `claude --teleport` progress screen, and an MCP form field while it is being checked, to the screen reader again on every spinner frame `` | 交互呈现 |  |
| CC-287-24c626f6c7 B4726 | 待核对 | 共享 | 2.1.287 · 5388 | `` Fixed screen reader mode listing arrow keys that do nothing in /permissions and /mcp, and saying "Select with numbers" in empty menus or while a search box has the keys `` | 交互呈现 |  |
| CC-281-d7c6266160 B4168 | 待核对 | 共享 | 2.1.281 · 6065 | `` Fixed keys that arrive in one burst of input (e.g. over Remote Control), such as an arrow key followed by Enter, `x` or `s`, acting on the previous selection: a stale effort level in `/effort` and the model picker, and the previously highlighted row in `/skills`, the background task rows under the prompt, MCP server prompts and `/install-github-app` `` | 交互呈现 |  |
| CC-251-ccc2e03094 B3029 | 待核对 | 共享 | 2.1.251 · 7415 | `` Fixed the MCP server menu's copy shortcut: it now says how the sign-in URL was copied instead of always claiming success `` | 交互呈现 |  |
| CC-248-0a47f362aa B2979 | 待核对 | 共享 | 2.1.248 · 7492 | `` Fixed startup warnings (e.g. "N MCP servers need authentication") rendering one column right of the rest of the transcript `` | 交互呈现 |  |
| CC-208-a0ad445c66 B2033 | 待核对 | 共享 | 2.1.208 · 8537 | `` Fixed `/usage` showing stale cached bars over fresher data, and `/mcp` not reclassifying placeholder servers after config edits `` | 交互呈现 |  |
| CC-154-00af753907 B1331 | 待核对 | 共享 | 2.1.154 · 9414 | `` Fixed /mcp tools list and tool detail rendering when MCP servers have long or multi-line tool names or long descriptions `` | 交互呈现 |  |
| CC-153-7194bfaad4 B1273 | 待核对 | 共享 | 2.1.153 · 9439 | `` Fixed MCP tool progress notifications not rendering in the collapsed tool view `` | 交互呈现 |  |
| CC-119-ea17aca7e1 B612 | 待核对 | 共享 | 2.1.119 · 10185 | `` Fixed `${ENV_VAR}` placeholders in `headers` for HTTP/SSE/WebSocket MCP servers not being substituted before requests `` | 交互呈现 |  |

<a id="pending-1"></a>
### 会话与历史（299）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-311-e736b6d1b5 [B6017](第二百六十二批验收/验收记录.md) | 待核对 | 共享 | 2.1.311 · 3892 | `` Fixed agent teams sessions showing an empty task list when coming back with `--resume`, `--continue`, `/resume` or `--session-id`, including after `/clear` or a crash, and `/branch` writing to the original session's list `` | 第 248 批后补测，默认分叉均隔离。显式列表号下官方共享而 Moss 隔离，保留当前范围。官方团队恢复分支未命中。 无产品变更 |  |
| CC-346-538b0178bd B9541 | 待核对 | 共享 | 2.1.346 · 38 | `` Fixed `claude purge` reporting success when it can't read a transcript folder; it now lists the folder and exits with status 1 `` | 功能与兼容 |  |
| CC-346-e5d36cff20 B9523 | 待核对 | 共享 | 2.1.346 · 16 | `` Fixed commands with a `timeout` over 10 minutes being stopped early in `claude -p`, the Agent SDK and cloud sessions `` | 功能与兼容 |  |
| CC-346-fa965a85c1 B9517 | 待核对 | 共享 | 2.1.346 · 10 | `` Fixed Claude often ignoring your next message after you press Esc on `/compact` or a `!` command, or `/rewind` to a command `` | 功能与兼容 |  |
| CC-345-e30bf28f4e B9456 | 待核对 | 共享 | 2.1.345 · 129 | `` Fixed high memory use at each prompt in sessions where Claude edits very large files `` | 功能与兼容 |  |
| CC-345-197fb6a792 B9454 | 待核对 | 共享 | 2.1.345 · 127 | `` Fixed Claude still saving memories in an open conversation after you turn auto-memory off `` | 功能与兼容 |  |
| CC-345-a3503e4ab0 B9448 | 待核对 | 共享 | 2.1.345 · 120 | `` Fixed Claude waiting for background agents that had already finished, after you rewind, retry or edit a message `` | 功能与兼容 |  |
| CC-345-f0e1834bc6 B9440 | 待核对 | 共享 | 2.1.345 · 112 | `` Fixed pictures and documents being removed from the conversation without notice when the API refuses one `` | 功能与兼容 |  |
| CC-341-0661f7621f B9361 | 待核对 | Mac | 2.1.341 · 223 | `` Fixed settings in a macOS managed preferences profile being ignored when they're under a `Settings` key; a `cleanupPeriodDays` there now deletes older conversations `` | 功能与兼容 |  |
| CC-341-d308171afe B9353 | 待核对 | Mac | 2.1.341 · 215 | `` Fixed Claude's `pkill` commands on macOS sometimes ending other sessions in the desktop app `` | 功能与兼容 |  |
| CC-341-ad46a52537 B9343 | 待核对 | 共享 | 2.1.341 · 205 | `` Fixed scheduled tasks sometimes running in several sessions at once, or not running in a background session that was restarted `` | 功能与兼容 |  |
| CC-341-f54644fcb2 B9341 | 待核对 | 共享 | 2.1.341 · 203 | `` Fixed images sometimes being dropped from the conversation `` | 功能与兼容 |  |
| CC-341-30e68a4cc4 B9338 | 待核对 | 共享 | 2.1.341 · 200 | `` Fixed sessions starting in auto mode when `"defaultMode": "default"` is at the top level of your managed or user settings; they now start in manual mode `` | 功能与兼容 |  |
| CC-339-9fbd307e72 B9181 | 待核对 | 共享 | 2.1.339 · 384 | `` Fixed recurring scheduled tasks skipping a run after a resume or restart, and firing extra times on `*/11` and `*/55` minute schedules `` | 功能与兼容 |  |
| CC-339-c4b779c5f9 B9180 | 待核对 | 共享 | 2.1.339 · 383 | `` Fixed `/btw` after a break making your next message pay for the whole conversation again; it now follows `promptCacheTtl`, not `subagentPromptCacheTtl` `` | 功能与兼容 |  |
| CC-337-bb1a5633d5 B9115 | 待核对 | 共享 | 2.1.337 · 564 | `` Fixed many cases of later messages being blocked because an earlier one in the conversation was flagged `` | 功能与兼容 |  |
| CC-337-d73b0b0065 B9062 | 待核对 | 共享 | 2.1.337 · 511 | `` Fixed session names splitting Persian, Urdu or Hindi words and joined emoji at a zero-width joiner or non-joiner `` | 功能与兼容 |  |
| CC-336-9f2523a69f B8941 | 待核对 | 共享 | 2.1.336 · 688 | `` Fixed typed `/mcp__server__prompt` commands going out as plain text in headless sessions while the server was still connecting `` | 功能与兼容 |  |
| CC-336-d4d9225b1c B8938 | 待核对 | 共享 | 2.1.336 · 685 | `` Fixed a finished tool call running again when its permission answer was repeated in a session whose transcript is over 5 MB `` | 功能与兼容 |  |
| CC-336-3c1d0ff33c B8935 | 待核对 | 共享 | 2.1.336 · 682 | `` Fixed the one-time auto-compact prompt coming back at each launch when `~/.claude.json` is read-only or reset between runs, and needing an answer in every terminal when several start together `` | 功能与兼容 |  |
| CC-336-43b2453693 B8931 | 待核对 | 共享 | 2.1.336 · 678 | `` Fixed one-shot `claude -p` runs started inside a Desktop, cloud or Remote Control session waiting on a background status request before finishing `` | 功能与兼容 |  |
| CC-336-c7e25c1407 B8922 | 待核对 | 共享 | 2.1.336 · 669 | `` Fixed a rare case where a session stopped answering prompts without showing an error (regression in 2.1.335) `` | 功能与兼容 |  |
| CC-336-59bd4a09d1 B8918 | 待核对 | Mac | 2.1.336 · 665 | `` Fixed a case where a resumed session on macOS found its scratchpad files gone `` | 功能与兼容 |  |
| CC-336-42e8154569 B8915 | 待核对 | 共享 | 2.1.336 · 662 | `` Fixed the usage limit message repeating each time a background agent or workflow finished while the session was at its limit `` | 功能与兼容 |  |
| CC-335-ade6270054 B8813 | 待核对 | 共享 | 2.1.335 · 869 | `` Fixed `/exit` in an idle terminal hiding turns made in another terminal when the session was resumed `` | 功能与兼容 |  |
| CC-335-bb2738f16d B8811 | 待核对 | 共享 | 2.1.335 · 867 | `` Fixed the one-time auto-compact prompt opening over a history search or menu `` | 功能与兼容 |  |
| CC-335-24880b9e49 B8806 | 待核对 | 共享 | 2.1.335 · 862 | `` Fixed pull requests opened or merged with `gh api` not being recognized as such in the transcript `` | 功能与兼容 |  |
| CC-334-840a010d13 B8575 | 待核对 | 共享 | 2.1.334 · 950 | `` Fixed `/context` drawing the compact buffer as used space when auto-compact is off `` | 功能与兼容 |  |
| CC-334-e82ef8e9c3 B8566 | 待核对 | 共享 | 2.1.334 · 941 | `` Fixed sessions with an mTLS client certificate switching to expired or unusable certificate files on disk after a single temporary HTTP 400 certificate error `` | 功能与兼容 |  |
| CC-333-b4dd92f46b B8431 | 待核对 | 共享 | 2.1.333 · 1359 | `` Fixed high CPU use in idle sessions when a settings file links into a very large, busy folder, such as `/nix/store` under Nix or home-manager `` | 功能与兼容 |  |
| CC-333-ef14a993e3 B8369 | 待核对 | 共享 | 2.1.333 · 1296 | `` Fixed the plan going missing after Rewind in plan mode in the desktop app's Code tab `` | 功能与兼容 |  |
| CC-333-8d86b3928d B8354 | 待核对 | 共享 | 2.1.333 · 1281 | `` Fixed `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` sending Claude a request that nobody asked for in a session with no stored prompt or reply `` | 功能与兼容 |  |
| CC-333-572905ac24 B8349 | 待核对 | 共享 | 2.1.333 · 1276 | `` Fixed pull requests opened with `gh api` being left out of the pull request count and session link when the command was multi-line, quoted its path, or used `--input` `` | 功能与兼容 |  |
| CC-333-e8d5c6ede3 B8348 | 待核对 | 共享 | 2.1.333 · 1275 | `` Fixed a stopped reply sometimes running again when a remote session restarted with a background notice queued after the Stop, and Claude not seeing a message you stopped during a restart `` | 功能与兼容 |  |
| CC-333-9080d65477 B8347 | 待核对 | 共享 | 2.1.333 · 1274 | `` Fixed Claude Code exiting with no message in fullscreen mode, and background sessions showing no reason, when `sandbox.failIfUnavailable` is set and the sandbox can't start `` | 功能与兼容 |  |
| CC-332-d7dc13168d B8210 | 待核对 | 共享 | 2.1.332 · 1557 | `` Fixed moving an empty session to the background sometimes failing with "Couldn't load transcript from file" `` | 功能与兼容 |  |
| CC-332-1db10d32f4 B8189 | 待核对 | 共享 | 2.1.332 · 1533 | `` Fixed headless and cloud sessions reporting a foreground fork's Agent call as finished the moment the fork started `` | 功能与兼容 |  |
| CC-332-fc85b704a6 B8188 | 待核对 | 共享 | 2.1.332 · 1532 | `` Fixed `--effort` being ignored when starting an interactive session with `--environment` while `CLAUDE_CODE_EFFORT_LEVEL` is set to the same level `` | 功能与兼容 |  |
| CC-332-72a2cec254 B8171 | 待核对 | 共享 | 2.1.332 · 1515 | `` Fixed keys lagging for seconds while `/stats` reads large session transcripts, also after the dialog is closed, and with debug logging on while a language server floods its stderr `` | 功能与兼容 |  |
| CC-330-59b6dcdfb8 B7954 | 待核对 | 共享 | 2.1.330 · 1863 | `` Fixed the notice about a skipped scheduled task that names no organization: it now says to start Claude Code with `--resume`, because `/resume` inside a running session doesn't run the task `` | 功能与兼容 |  |
| CC-330-ff3f90a826 B7924 | 待核对 | 共享 | 2.1.330 · 1833 | `` Fixed running Monitors keeping the earlier conversation in memory until they end `` | 功能与兼容 |  |
| CC-330-cfe18c1c2e B7909 | 待核对 | 共享 | 2.1.330 · 1816 | `` Fixed Claude still waiting for a background agent that was stopped just as it finished, in sessions run by an app or the SDK `` | 功能与兼容 |  |
| CC-329-1d4270c857 B7793 | 待核对 | 共享 | 2.1.329 · 1975 | `` Fixed resumed sessions showing "Rejected" or "Declined" for edits, questions and plans that were cut off when the session ended `` | 功能与兼容 |  |
| CC-329-e4d52ab02f B7789 | 待核对 | 共享 | 2.1.329 · 1971 | `` Fixed headless rewind and fork going ahead while a message sent right after a model change still waited on it `` | 功能与兼容 |  |
| CC-329-2869f72da7 B7784 | 待核对 | 共享 | 2.1.329 · 1966 | `` Fixed `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` staying in effect in a running session after it is removed from settings.json `` | 功能与兼容 |  |
| CC-329-ef02d7319a B7750 | 待核对 | Mac | 2.1.329 · 1932 | `` Fixed repeated sign-outs on macOS when Claude Code could read the Keychain but not save to it. That session now stops at expiry and says why, and other sessions stay signed in `` | 功能与兼容 |  |
| CC-328-107a90afd6 B7648 | 待核对 | 共享 | 2.1.328 · 2107 | `` Fixed `/diff`, the Changes pane of Remote Control sessions and the diff beside an edit leaving out committed work after a command moved into another repository `` | 功能与兼容 |  |
| CC-328-0958507556 B7613 | 待核对 | 共享 | 2.1.328 · 2072 | `` Fixed automatic compaction reusing the session's earlier system prompt instead of rebuilding it the way `/compact` does `` | 功能与兼容 |  |
| CC-327-54db0cb174 B7520 | 待核对 | 共享 | 2.1.327 · 2298 | `` Fixed the selected session leaving the screen in `claude --resume` and `/resume` when branch names or folder paths are long `` | 功能与兼容 |  |
| CC-327-a80ff53fda B7517 | 待核对 | 共享 | 2.1.327 · 2295 | `` Fixed cancelling a transcript search (ctrl+o, then /) in a long session landing far from where the search started `` | 功能与兼容 |  |
| CC-327-427ee31314 B7500 | 待核对 | 共享 | 2.1.327 · 2278 | `` Fixed slow turns in resumed sessions for organizations with tens of thousands of connector tool permissions `` | 功能与兼容 |  |
| CC-327-b7c8a6b0a3 B7495 | 待核对 | 共享 | 2.1.327 · 2273 | `` Fixed `/model` listing the wrong models in some terminal sessions when a project's `.claude/settings.json` sets `ANTHROPIC_BASE_URL` to an LLM gateway `` | 功能与兼容 |  |
| CC-326-245e8066fe B7230 | 待核对 | 共享 | 2.1.326 · 2547 | `` Fixed holding Esc over typed text opening Rewind after the text was cleared `` | 功能与兼容 |  |
| CC-326-4366412704 B7211 | 待核对 | 共享 | 2.1.326 · 2528 | `` Fixed asterisks disappearing from your own prompts in the transcript, such as `src/**/*.ts` or `2*3*4` `` | 功能与兼容 |  |
| CC-326-369caf9e0f B7196 | 待核对 | 共享 | 2.1.326 · 2513 | `` Fixed the transcript dropping a few rows, or the prompt jumping up, as a reply started streaming `` | 功能与兼容 |  |
| CC-326-2bb4f12fdf B7158 | 待核对 | 共享 | 2.1.326 · 2475 | `` Fixed a reply in a remote session running again after a restart when Stop had been pressed while Claude Code was restarting `` | 功能与兼容 |  |
| CC-326-3f0d02d8fe B7111 | 待核对 | 共享 | 2.1.326 · 2428 | `` Fixed a session ending after a single failed memory allocation while drawing the screen `` | 功能与兼容 |  |
| CC-326-4573394905 B7110 | 待核对 | 共享 | 2.1.326 · 2427 | `` Fixed valid PDFs being dropped from the conversation after the API rejected a different PDF read in the same batch `` | 功能与兼容 |  |
| CC-326-729f16ea0b B7084 | 待核对 | 共享 | 2.1.326 · 2400 | `` Fixed a settings file saved with an error mid-session being skipped silently; a warning now names the file `` | 功能与兼容 |  |
| CC-326-f85fecaf53 B7080 | 待核对 | 共享 | 2.1.326 · 2396 | `` Fixed rules added in `/permissions` or at a main-conversation tool prompt, and `/add-dir` folders, looking saved when the settings file couldn't be written; the terminal now warns and names it `` | 功能与兼容 |  |
| CC-325-484e22e5b4 B6970 | 待核对 | 共享 | 2.1.325 · 2793 | `` Fixed brief-mode sessions, such as Dispatch, sending a reply again after the turn had already replied `` | 功能与兼容 |  |
| CC-325-292e7418d9 B6967 | 待核对 | 共享 | 2.1.325 · 2790 | `` Fixed sessions showing as waiting for input when a finished pull request only needed your own review or merge `` | 功能与兼容 |  |
| CC-323-9fe1f71b3c B6841 | 待核对 | 共享 | 2.1.323 · 3069 | `` Fixed an approved plan being answered with "You are not in plan mode" when the approval arrived after the session's process had restarted, in cloud, self-hosted runner and SDK sessions `` | 功能与兼容 |  |
| CC-323-be82204562 B6840 | 待核对 | 共享 | 2.1.323 · 3068 | `` Fixed scheduled tasks from an ended session sometimes not running after another session in the same folder used `/clear`, `/resume` or `/branch` `` | 功能与兼容 |  |
| CC-323-ab26cd36a5 B6776 | 待核对 | 共享 | 2.1.323 · 3004 | `` Fixed `/btw` answers and recaps sometimes including earlier replies from the conversation `` | 功能与兼容 |  |
| CC-323-b954c238b5 B6767 | 待核对 | 共享 | 2.1.323 · 2995 | `` Fixed file titles, app names and session names in @-mentions from claude.ai and the desktop app sometimes being treated as text you typed `` | 功能与兼容 |  |
| CC-323-9e44888c94 B6729 | 待核对 | 共享 | 2.1.323 · 2957 | `` Fixed a rewind sometimes changing your permission mode `` | 功能与兼容 |  |
| CC-323-a00966772e B6682 | 待核对 | 共享 | 2.1.323 · 2910 | `` Fixed a resumed session joining your next message to an old interrupted message that was not resumed `` | 功能与兼容 |  |
| CC-323-f23e9e850b B6681 | 待核对 | 共享 | 2.1.323 · 2909 | `` Fixed running `/compact` again, or after a command such as `/context`, summarizing away a message that Claude had not answered yet `` | 功能与兼容 |  |
| CC-321-d20f52cbbe B6580 | 待核对 | 共享 | 2.1.321 · 3228 | `` Fixed high memory use in long sessions that repeatedly read single lines from large files `` | 功能与兼容 |  |
| CC-321-9bc348df8e B6557 | 待核对 | 共享 | 2.1.321 · 3205 | `` Fixed `/config` showing Manual as the default permission mode when new sessions start in auto mode; pressing Space on "Auto (default)" now saves Don't Ask, not Plan `` | 功能与兼容 |  |
| CC-319-5b8edbac92 B6494 | 待核对 | 共享 | 2.1.319 · 3403 | `` Fixed `/rename` reporting plain success when the new name could not be saved to the session transcript; it now warns that the new name may not last `` | 功能与兼容 |  |
| CC-319-2f251e52e7 B6446 | 待核对 | 共享 | 2.1.319 · 3355 | `` Fixed `~/.claude.json`, settings and edited files ending up empty or cut off when the disk fills during a save in a read-only folder or to a bind-mounted file (one session saving at a time) `` | 功能与兼容 |  |
| CC-319-140144fffd B6443 | 待核对 | 共享 | 2.1.319 · 3352 | `` Fixed `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` re-running a turn that was interrupted in plan mode when the session resumes in another permission mode `` | 功能与兼容 |  |
| CC-319-0f52b2703f B6434 | 待核对 | 共享 | 2.1.319 · 3343 | `` Fixed `/status` showing "Auto mode server: Enabled" when the server-side review isn't reaching the session, for example behind an LLM gateway that drops it `` | 功能与兼容 |  |
| CC-319-ee350965c5 B6427 | 待核对 | 共享 | 2.1.319 · 3336 | `` Fixed the `/diff` pane opening blank in sessions where 64 or more turns edited files `` | 功能与兼容 |  |
| CC-318-44a987c7ff B6363 | 待核对 | 共享 | 2.1.318 · 3497 | `` Fixed workflows re-running finished agents when resumed after a usage limit `` | 功能与兼容 |  |
| CC-318-b9df6ca16a B6361 | 待核对 | 共享 | 2.1.318 · 3495 | `` Fixed a restarted session dropping its interrupted turn when the restart came right after Claude read a large image or retried a tool call `` | 功能与兼容 |  |
| CC-318-a7c0c7db3f B6348 | 待核对 | 共享 | 2.1.318 · 3481 | `` Fixed custom slash commands that fail, or that only Claude can invoke, printing nothing in `claude -p` and SDK sessions `` | 功能与兼容 |  |
| CC-318-9020263f7c B6346 | 待核对 | 共享 | 2.1.318 · 3479 | `` Fixed idle compaction replacing a conversation with a reply that was not a summary `` | 功能与兼容 |  |
| CC-317-70230b79b3 B6296 | 待核对 | 共享 | 2.1.317 · 3597 | `` Fixed resumed sessions telling Claude again about a file change it already knew about `` | 功能与兼容 |  |
| CC-317-51b7c4f269 B6284 | 待核对 | 共享 | 2.1.317 · 3585 | `` Fixed "Prompt is too long" after automatic compaction in sessions whose very large CLAUDE.md changed since it was last sent `` | 功能与兼容 |  |
| CC-317-5c6f70fe2c B6276 | 待核对 | 共享 | 2.1.317 · 3577 | `` Fixed old transcripts not being cleaned up on machines where some runs skip cleanup, such as runs using `--setting-sources` `` | 功能与兼容 |  |
| CC-317-9d8f9f21cf B6263 | 待核对 | 共享 | 2.1.317 · 3564 | `` Fixed `claude --from-pr` reporting "No conversations found" in projects with many sessions when the linked session was older than the first page `` | 功能与兼容 |  |
| CC-317-47d65030ce B6262 | 待核对 | 共享 | 2.1.317 · 3563 | `` Fixed a project's `effortLevel` setting being ignored by sessions that an app starts ahead of time and then opens in the project, such as new sessions in the desktop app's Code tab `` | 功能与兼容 |  |
| CC-316-6b7864c6f4 B6232 | 待核对 | 共享 | 2.1.316 · 3669 | `` Fixed a rare case where resuming a conversation did not restore its plan, when `/clear` or `/resume` had been run while part of that conversation was still being saved `` | 功能与兼容 |  |
| CC-316-8f4c794fa9 B6229 | 待核对 | 共享 | 2.1.316 · 3666 | `` Fixed `/model <id>` not warning when the model isn't recognized by this version and auto-compact will assume a 200K context window `` | 功能与兼容 |  |
| CC-316-3c3cd51b95 B6219 | 待核对 | 共享 | 2.1.316 · 3656 | `` Fixed `--restricted` sessions uploading files from outside the working directories when a Read allow rule covered them `` | 功能与兼容 |  |
| CC-314-397c1ead02 B6162 | 待核对 | 共享 | 2.1.314 · 3759 | `` Fixed sessions staying untitled when the first prompt failed (for example on a usage limit) and the conversation continued afterward `` | 功能与兼容 |  |
| CC-314-5eadb70f26 B6149 | 待核对 | 共享 | 2.1.314 · 3746 | `` Fixed a blank line appearing above some `⎿` rows in the transcript view (Ctrl+O) `` | 功能与兼容 |  |
| CC-314-97d167e3c5 B6140 | 待核对 | 共享 | 2.1.314 · 3737 | `` Fixed `--resume`, and rewinding past a switch to another model after a refusal, moving a session on a model name Claude Code doesn't recognize to a different model `` | 功能与兼容 |  |
| CC-314-938492e82f B6121 | 待核对 | 共享 | 2.1.314 · 3718 | `` Fixed background and cloud sessions started with Ultracode turning it back on at their next start after it had been switched off `` | 功能与兼容 |  |
| CC-314-20a2cba932 B6110 | 待核对 | 共享 | 2.1.314 · 3707 | `` Fixed repeated refused requests behind a gateway that doesn't accept tool search's `tool_reference` blocks: the request is sent again once without tool search, and the session remembers `` | 功能与兼容 |  |
| CC-312-e4aa6c740d B6084 | 待核对 | 共享 | 2.1.312 · 3831 | `` Fixed some sessions showing as waiting on you when the last message only mentioned items waiting on you mid-sentence `` | 功能与兼容 |  |
| CC-312-5c2a5e1873 B6079 | 待核对 | 共享 | 2.1.312 · 3826 | `` Fixed a rare case where the first reply after resuming a session in the terminal could be missing the next time the session was resumed `` | 功能与兼容 |  |
| CC-311-a4dad1b6b6 B6033 | 待核对 | 共享 | 2.1.311 · 3908 | `` Fixed the /rewind confirmation saying the conversation "will be forked" when the later messages are removed from the conversation `` | 功能与兼容 |  |
| CC-311-837e6fa09c B6022 | 待核对 | 共享 | 2.1.311 · 3897 | `` Fixed the rewind menu offering "Summarize from here" and "Summarize up to here" when `DISABLE_COMPACT` is set `` | 功能与兼容 |  |
| CC-311-2e2a86922a B6012 | 待核对 | 共享 | 2.1.311 · 3887 | `` Fixed `/effort` not warning about a prompt cache miss in plan mode when the plan model differs from the session model `` | 功能与兼容 |  |
| CC-311-d8b5a286a6 B6000 | 待核对 | 共享 | 2.1.311 · 3875 | `` Fixed background agents in auto mode that wait on their own shells starting a new main conversation turn on every wake `` | 功能与兼容 |  |
| CC-311-a82d7f60a3 B5996 | 待核对 | 共享 | 2.1.311 · 3871 | `` Fixed `claude -p` and SDK sessions saving transcript messages out of order or keeping messages that were taken back `` | 功能与兼容 |  |
| CC-311-a67e06ead6 B5995 | 待核对 | 共享 | 2.1.311 · 3870 | `` Fixed Claude seeing stale MEMORY.md and CLAUDE.md content right after automatic compaction when those files were edited earlier in the session `` | 功能与兼容 |  |
| CC-310-5c75c5112a B5974 | 待核对 | 共享 | 2.1.310 · 3959 | `` Fixed requests failing behind some gateways and compatible servers that reject the `effort-2025-11-24` beta value or mid-conversation system messages; Claude Code now retries without them `` | 功能与兼容 |  |
| CC-309-c3ef185359 B5918 | 待核对 | 共享 | 2.1.309 · 4001 | `` Fixed ctrl+o not showing messages from other agents and sessions that are still waiting to be delivered; they now appear in full under the transcript, marked as waiting `` | 功能与兼容 |  |
| CC-307-f99ebf3732 B5880 | 待核对 | 共享 | 2.1.307 · 4090 | `` Fixed a background command stopped through a connected app (such as the desktop app archiving an idle session) being reported to Claude as stopped by the user; the notice now names its output file `` | 功能与兼容 |  |
| CC-304-df61452a95 B5797 | 待核对 | 共享 | 2.1.304 · 4204 | `` Fixed transcript mode's `{` and `}` landing the prompt on an inconsistent row, or off screen, instead of the transcript's first row `` | 功能与兼容 |  |
| CC-304-9f7d46aee1 B5795 | 待核对 | 共享 | 2.1.304 · 4202 | `` Fixed agent teams: approving a shutdown request from the main session no longer exits the whole CLI `` | 功能与兼容 |  |
| CC-304-504f1e06ad B5794 | 待核对 | 共享 | 2.1.304 · 4201 | `` Fixed self-paced `/loop` wakeups scheduled at the 1-hour maximum firing just after the 1-hour prompt cache expired, so those wakeups no longer re-read the conversation uncached `` | 功能与兼容 |  |
| CC-304-113a742088 B5778 | 待核对 | 共享 | 2.1.304 · 4185 | `` Fixed model switches, messages and interrupts waiting behind a context usage check in SDK and desktop sessions `` | 功能与兼容 |  |
| CC-302-f4b28bf41d B5725 | 待核对 | 共享 | 2.1.302 · 4255 | `` Fixed a prompt cache miss when a tool added mid-session was loaded again through ToolSearch or after compaction `` | 功能与兼容 |  |
| CC-302-a78a908c65 B5722 | 待核对 | 共享 | 2.1.302 · 4252 | `` Fixed requests failing with "diagnostics: Extra inputs are not permitted" after switching to Vertex or Bedrock mid-session `` | 功能与兼容 |  |
| CC-301-59750244be B5694 | 待核对 | 共享 | 2.1.301 · 4341 | `` Fixed the compaction row in a resumed session offering ctrl+o for history that is not loaded; it now says where the earlier messages are saved, and also shows in fullscreen `` | 功能与兼容 |  |
| CC-301-ac927fa88b B5688 | 待核对 | 共享 | 2.1.301 · 4334 | `` Fixed conversations being compacted over and over, on a model you didn't pick, behind an LLM gateway whose responses name a different model than the one requested `` | 功能与兼容 |  |
| CC-300-bf0f2361a3 B5618 | 待核对 | 共享 | 2.1.300 · 4398 | `` Fixed Claude naming files in the session scratchpad by a bare filename or relative path instead of their full path `` | 功能与兼容 |  |
| CC-299-21d9707be7 B5516 | 待核对 | 共享 | 2.1.299 · 4563 | `` Fixed `/btw` side questions in non-interactive sessions not being cancelled when the session ends, and running a second time when the same request arrived again mid-run `` | 功能与兼容 |  |
| CC-299-1d75e541ac B5452 | 待核对 | 共享 | 2.1.299 · 4499 | `` Fixed SDK and headless sessions staying in auto mode after the host switched to a model that doesn't support auto mode `` | 功能与兼容 |  |
| CC-295-856a0f8e36 B5312 | 待核对 | Mac | 2.1.295 · 4833 | `` macOS: Fixed a file count at session start that could reach other apps' data and raise the "access data from other apps" prompt when a session starts in the home folder or above it `` | 功能与兼容 |  |
| CC-295-015b2d3eec B5291 | 待核对 | 共享 | 2.1.295 · 4810 | `` Fixed `/model` saying a Max effort pick was saved as your default for new sessions; Max applies to the current session only `` | 功能与兼容 |  |
| CC-295-57736c09f0 B5242 | 待核对 | 共享 | 2.1.295 · 4761 | `` Fixed files sent from remote sessions being refused as "could not be vouched for" when more than 256 were sent at once `` | 功能与兼容 |  |
| CC-293-14d4b7c4dd B5191 | 待核对 | 共享 | 2.1.293 · 4911 | `` Fixed Esc, or No without feedback, on a permission prompt not stopping the turn when `←` had just been pressed to move the session to the background `` | 功能与兼容 |  |
| CC-293-4290516d22 B5190 | 待核对 | 共享 | 2.1.293 · 4910 | `` Fixed `←` backgrounding a session after 10 seconds while the prompt held unsent text (it now cancels the move) or a question was waiting for your answer `` | 功能与兼容 |  |
| CC-292-953e8b2058 B5122 | 待核对 | 共享 | 2.1.292 · 4980 | `` Fixed "instruction file not loaded" lines going stale or missing after `/cd` or a permission change, and added a transcript line when a nested one isn't loaded `` | 功能与兼容 |  |
| CC-292-7b103862e8 B5110 | 待核对 | 共享 | 2.1.292 · 4968 | `` Fixed the usage limit alert repeating once per background agent when agents failed on a limit that had already stopped the main conversation `` | 功能与兼容 |  |
| CC-290-f49fb65fc5 B5005 | 待核对 | 共享 | 2.1.290 · 5140 | `` Fixed plan mode not being restored when resuming a session with `--continue` or `--resume <session-id>` in the terminal `` | 功能与兼容 |  |
| CC-290-a789ba2f70 B5004 | 待核对 | 共享 | 2.1.290 · 5139 | `` Fixed files sent from remote sessions sometimes being refused as "not the one approved" when four or more were sent at once `` | 功能与兼容 |  |
| CC-290-5a64374840 B4988 | 待核对 | 共享 | 2.1.290 · 5123 | `` Fixed the first feature-flag request of a session ignoring a proxy or API endpoint set in a project's settings `` | 功能与兼容 |  |
| CC-290-f08d0ccf41 B4976 | 待核对 | 共享 | 2.1.290 · 5111 | `` Fixed `--channels` permission relay: a reply ID that repeats within a session is now ignored instead of approving a different prompt `` | 功能与兼容 |  |
| CC-290-e787ebe38c B4967 | 待核对 | 共享 | 2.1.290 · 5102 | `` Fixed a slowdown when expanding the transcript (ctrl+o) or resizing over large tool output that contains non-ASCII characters such as arrows, dashes or box-drawing `` | 功能与兼容 |  |
| CC-290-1b471f58c0 B4928 | 待核对 | 共享 | 2.1.290 · 5063 | `` Fixed scheduled tasks set in the foreground never firing after a ← or `/background` hand-off, and recurring ones firing an extra run on every resume, respawn or fork `` | 功能与兼容 |  |
| CC-290-d6e38912a5 B4927 | 待核对 | 共享 | 2.1.290 · 5062 | `` Fixed scheduled tasks (`/loop` with an interval, reminders) silently not coming back on resume once the conversation was compacted; covers compactions made from this version on `` | 功能与兼容 |  |
| CC-290-706d9c0000 B4926 | 待核对 | 共享 | 2.1.290 · 5061 | `` Fixed `/rewind` not listing a prompt sent while Claude was still working `` | 功能与兼容 |  |
| CC-288-7e44572e65 B4856 | 待核对 | 共享 | 2.1.288 · 5324 | `` Fixed the first request in a fresh environment or after a model switch using the built-in output limit and auto-compact window, not the server's; that request may now wait up to 1.5 seconds `` | 功能与兼容 |  |
| CC-288-3eb412e9c6 B4828 | 待核对 | 共享 | 2.1.288 · 5296 | `` Fixed Claude reporting a message to another session as delivered when that session held it: the notice now says it wasn't delivered and names the session, and in SDK sessions Claude can now learn of it mid-turn `` | 功能与兼容 |  |
| CC-288-38aaa7d3cc B4810 | 待核对 | 共享 | 2.1.288 · 5278 | `` Fixed resume occasionally loading a transcript cut short when the same session rewrote the file during the load `` | 功能与兼容 |  |
| CC-287-7fc41b7b74 B4751 | 待核对 | 共享 | 2.1.287 · 5413 | `` Fixed PNG, JPEG and WebP images over 8,000 pixels on a side failing to send from a remote session; Claude now sends a scaled-down copy `` | 功能与兼容 |  |
| CC-287-7ad848eb18 B4715 | 待核对 | 共享 | 2.1.287 · 5377 | `` Fixed a folder's CLAUDE.md being attached a second time after resuming a session or after a compaction `` | 功能与兼容 |  |
| CC-287-ea248f8dca B4714 | 待核对 | 共享 | 2.1.287 · 5376 | `` Fixed `claude -p` and SDK sessions repeating a model fallback on every later message after the model was switched while a reply was running `` | 功能与兼容 |  |
| CC-286-8f0fb1c53b B4641 | 待核对 | 共享 | 2.1.286 · 5487 | `` Fixed logs and transcripts showing part of a URL password that contains punctuation such as `)`, quotes, `]`, `&` or a second `@`, or that runs past a `/` to a bracketed host such as `[::1]` in an ssh URL `` | 功能与兼容 |  |
| CC-285-08983f297f B4504 | 待核对 | 共享 | 2.1.285 · 5572 | `` Fixed redacted logs and transcripts showing part of a URL password that contains `@`, or all of it when the URL writes its `@` as `%40` `` | 功能与兼容 |  |
| CC-285-d7b4fa0825 B4503 | 待核对 | 共享 | 2.1.285 · 5571 | `` Fixed switching models mid-session with a `set_model` request (such as the Agent SDK's `setModel`) leaving the new model on the built-in output-token limit and auto-compact window until restart `` | 功能与兼容 |  |
| CC-285-fd255c9f86 B4499 | 待核对 | 共享 | 2.1.285 · 5567 | `` Fixed Claude Code refusing to start when the OS denies reading the managed settings file; it now warns and starts without that file's policies. Other read errors and unparseable files stop every session `` | 功能与兼容 |  |
| CC-284-3151779b70 B4414 | 待核对 | 共享 | 2.1.284 · 5710 | `` Fixed a session whose model is unavailable, with no fallback model left, showing a bare "is currently unavailable" message (or "Something went wrong" in cloud sessions) instead of the model-unavailable notice and its Learn more link `` | 功能与兼容 |  |
| CC-282-de91bd4c38 B4259 | 待核对 | 共享 | 2.1.282 · 5909 | `` Fixed a failed turn ("Effort 'xhigh' isn't available with thinking turned off") after a safety-related model switch in sessions with thinking off and effort above high `` | 功能与兼容 |  |
| CC-281-a6090803d3 B4104 | 待核对 | 共享 | 2.1.281 · 6001 | `` Fixed resuming a session that ended during a tool call: Claude now sees the call and is told its outcome is unknown, and a manual resume no longer adds a hidden "Continue" message `` | 功能与兼容 |  |
| CC-281-d73608dc99 B4103 | 待核对 | 共享 | 2.1.281 · 6000 | `` Fixed a session resumed after a restart during a pending permission prompt sending a different history than before, which broke the prompt cache from that point `` | 功能与兼容 |  |
| CC-281-1d65aa523b B4102 | 待核对 | 共享 | 2.1.281 · 5999 | `` Fixed resuming a very large session sometimes restoring only its last few messages `` | 功能与兼容 |  |
| CC-280-d16897fc4b B4046 | 待核对 | 共享 | 2.1.280 · 6223 | `` Fixed memory write conflicts in Cowork sessions showing Claude only the start and end of a memory file over about 10,800 characters, so the retried write dropped the middle `` | 功能与兼容 |  |
| CC-280-b05e0b9ebd B4027 | 待核对 | 共享 | 2.1.280 · 6204 | `` Fixed resuming a session with unfinished background agents, shells or workflows starting a model turn on its own before you typed anything `` | 功能与兼容 |  |
| CC-280-626bdc77fc B4024 | 待核对 | 共享 | 2.1.280 · 6201 | `` Fixed one cause of long-running fullscreen sessions exiting with "Claude Code exited after an unrecoverable interface error": a damaged cached message list is now rebuilt `` | 功能与兼容 |  |
| CC-275-57aec9b894 B3855 | 待核对 | 共享 | 2.1.275 · 6410 | `` Fixed `--resume` and `--continue` dropping a conversation's earlier thinking when a built-in tool it started with has since been switched off by a server-side flag `` | 功能与兼容 |  |
| CC-275-7c311e4b83 B3852 | 待核对 | 共享 | 2.1.275 · 6407 | `` Fixed fullscreen sessions sometimes exiting with "Claude Code exited after an unrecoverable interface error" when typing fast or holding a key with the slash-command dropdown open `` | 功能与兼容 |  |
| CC-274-3aea8600e8 B3779 | 待核对 | 共享 | 2.1.274 · 6521 | `` Fixed headless and SDK sessions making a separate model call for every background task that finished; completions already queued are now answered by one call `` | 功能与兼容 |  |
| CC-274-5c605fdc8f B3759 | 待核对 | 共享 | 2.1.274 · 6501 | `` Fixed the transcript renumbering ordered lists in your own messages (typing "3. 2. 1." displayed "3. 4. 5."); numbers and "N)" markers now show as typed `` | 功能与兼容 |  |
| CC-271-4fb02c72df B3640 | 待核对 | 共享 | 2.1.271 · 6698 | `` Fixed `--resume` dropping the 1M context window (`[1m]`) when the resumed session's model family differs from the configured default model `` | 功能与兼容 |  |
| CC-271-a9b59cf0e3 B3635 | 待核对 | 共享 | 2.1.271 · 6693 | `` Fixed Claude starting a second copy of a background command (such as a watch task or dev server) that was still running after the conversation was compacted `` | 功能与兼容 |  |
| CC-271-abbba16d44 B3626 | 待核对 | Mac | 2.1.271 · 6684 | `` Fixed settings file changes made outside the session going unnoticed on macOS machines whose system file-event service is saturated; the watcher now falls back to polling `` | 功能与兼容 |  |
| CC-269-152a4fcabe B3546 | 待核对 | 共享 | 2.1.269 · 6789 | `` Fixed repeated clicks on a `/fork` receipt, each under a second apart, never backgrounding the session right away while it waited for the current tool to finish `` | 功能与兼容 |  |
| CC-269-41d61583bc B3531 | 待核对 | 共享 | 2.1.269 · 6774 | `` Fixed a case where resuming a session after interrupting Claude mid-thought could change how earlier context was re-sent, hurting prompt-cache reuse `` | 功能与兼容 |  |
| CC-268-dfe75ec63a B3467 | 待核对 | 共享 | 2.1.268 · 6891 | `` Fixed SDK prompt suggestions, side questions and `/rename` sending the conversation from before a compaction `` | 功能与兼容 |  |
| CC-268-212f0afdb6 B3459 | 待核对 | 共享 | 2.1.268 · 6883 | `` Fixed prompt caching and extended thinking breaking mid-session for SDK sessions using `excludeDynamicSections`: the first message is no longer re-rendered each request `` | 功能与兼容 |  |
| CC-268-6b1f0c4a2d B3453 | 待核对 | 共享 | 2.1.268 · 6877 | `` Fixed sustained high CPU usage: a busy loop in long-running idle sessions no longer pins a CPU core, and rapid terminal focus reports during a session recap no longer keep the CPU high `` | 功能与兼容 |  |
| CC-267-82a4712d3b B3425 | 待核对 | 共享 | 2.1.267 · 6995 | `` Fixed a prompt-cache break when a print-mode (`-p`) conversation is resumed interactively: the system prompt prefix no longer changes `` | 功能与兼容 |  |
| CC-267-9c76376e79 B3420 | 待核对 | 共享 | 2.1.267 · 6990 | `` Fixed switching models with /model re-sending every tool definition (a prompt-cache miss); commit and PR attribution text now arrives as a conversation note that updates on model changes `` | 功能与兼容 |  |
| CC-267-b7c4bcb412 B3418 | 待核对 | 共享 | 2.1.267 · 6988 | `` Fixed a background worker forked from a conversation adding EnterWorktree to the conversation's tool block mid-session, which broke prompt-cache reuse `` | 功能与兼容 |  |
| CC-261-2c3b42b8e2 B3304 | 待核对 | 共享 | 2.1.261 · 7109 | `` Fixed Desktop and web showing a session as busy while it only watches an artifact for updates `` | 功能与兼容 |  |
| CC-260-efa06d9515 B3241 | 待核对 | 共享 | 2.1.260 · 7182 | `` Fixed intermittent "task output swap refused" errors when many sessions share a project directory `` | 功能与兼容 |  |
| CC-260-0db1e1420f B3240 | 待核对 | 共享 | 2.1.260 · 7181 | `` Fixed a session that moved to the background appearing twice in ListAgents (once as a phantom "interactive" twin with the same name) and receiving SendMessage deliveries in the viewer `` | 功能与兼容 |  |
| CC-259-8ac55e8778 B3211 | 待核对 | 共享 | 2.1.259 · 7258 | `` Fixed remote and scheduled sessions doing nothing after a connector-tool permission prompt was approved while the session was paused `` | 功能与兼容 |  |
| CC-259-04149d0a21 B3183 | 待核对 | 共享 | 2.1.259 · 7229 | `` Fixed the prompt cache being invalidated when the OAuth token refreshed in sessions with telemetry disabled `` | 功能与兼容 |  |
| CC-259-57aa0f0119 B3181 | 待核对 | 共享 | 2.1.259 · 7227 | `` Fixed a conversation whose thinking was rejected once being rejected again on every later turn `` | 功能与兼容 |  |
| CC-258-069cdd1d51 B3175 | 待核对 | 共享 | 2.1.258 · 7263 | `` Fixed remote and scheduled sessions failing with "user messages must have non-empty content" after a re-sent permission approval could not be applied `` | 功能与兼容 |  |
| CC-257-f610cc8069 B3108 | 待核对 | 共享 | 2.1.257 · 7305 | `` Fixed Proactive output style sessions busy-looping with filler messages and repeated log reads instead of idling while a background command or Monitor they started is still running `` | 功能与兼容 |  |
| CC-248-fee78cec2a B2981 | 待核对 | 共享 | 2.1.248 · 7494 | `` Fixed @-mentions of other sessions not matching names typed with non-Latin characters (for example Korean entered through an IME) `` | 功能与兼容 |  |
| CC-247-3b2b5efadc B2926 | 待核对 | 共享 | 2.1.247 · 7524 | `` Fixed `/compact` and "Summarize from here" in sessions started with `--agent` summarizing under the default system prompt instead of the conversation's own `` | 功能与兼容 |  |
| CC-247-6e1c843bd3 B2925 | 待核对 | 共享 | 2.1.247 · 7523 | `` Fixed `/rename` silently confirming when the session registry could not be updated; it now says other sessions may still show the old name `` | 功能与兼容 |  |
| CC-247-80c9e5d144 B2919 | 待核对 | 共享 | 2.1.247 · 7517 | `` Fixed sub-agents dying on a first-call model 404: they now use the session's fallback model chain, and the error returned to the parent includes the error type, status, request id, and model `` | 功能与兼容 |  |
| CC-246-113d092f00 B2885 | 待核对 | Win+Mac | 2.1.246 · 7580 | `` Windows/macOS: Fixed headless sessions not cleaning up stale entries in `~/.claude/sessions` left by sessions that exited uncleanly `` | 功能与兼容 |  |
| CC-246-7ef7551575 B2868 | 待核对 | 共享 | 2.1.246 · 7563 | `` Fixed auto mode tool calls being denied as "temporarily unavailable" on very large sessions by scaling the safety-check deadline with prompt size `` | 功能与兼容 |  |
| CC-246-c7d0368f04 B2856 | 待核对 | 共享 | 2.1.246 · 7551 | `` Fixed a severe transcript slowdown when a diff contained a very long single line (e.g. a base64 string); such lines now render truncated with a marker `` | 功能与兼容 |  |
| CC-239-31b0f977ff B2771 | 待核对 | 共享 | 2.1.239 · 7725 | `` Fixed sessions whose title starts with `/` being unaddressable by `SendMessage` and shown as "(untitled)" in `ListAgents` `` | 功能与兼容 |  |
| CC-239-82fd2f2802 B2749 | 待核对 | 共享 | 2.1.239 · 7703 | `` Fixed `/resume` and the agents view showing a session as recently changed (and reordering it) when only its file was touched or it was merely reopened `` | 功能与兼容 |  |
| CC-239-aee30b7dd3 B2747 | 样本一致 | 共享 | 2.1.239 · 7701 | `` Fixed custom session titles disappearing from `/resume` after more than ~64 KB of conversation was written following the rename `` | 功能与兼容 | macOS · 恢复后续写 96000 字符，末尾仍保有标题 · [验收](macOS验收/CC-239-aee30b7dd3/验收记录.md) |
| CC-239-723af4fd70 B2742 | 待核对 | 共享 | 2.1.239 · 7696 | `` Fixed a race where pressing Esc with a prompt queued could let the next turn finish early, leaving the session idle while Claude was still working and letting a later resubmit repeat actions `` | 功能与兼容 |  |
| CC-238-f2fcd4c2bf B2712 | 待核对 | 共享 | 2.1.238 · 7767 | `` Fixed remote sessions exiting when a client delivered a user message without a valid role `` | 功能与兼容 |  |
| CC-237-628840fcd5 B2691 | 待核对 | 共享 | 2.1.237 · 7790 | `` Fixed prompt caching for sessions using an LLM gateway or custom base URL `` | 功能与兼容 |  |
| CC-235-3d3246a369 B2650 | 待核对 | 共享 | 2.1.235 · 7840 | `` Fixed the expanded task list (`ctrl+t`) always starting collapsed when resuming or relaunching into a session that still has open tasks `` | 功能与兼容 |  |
| CC-235-344d4db00e B2645 | 待核对 | 共享 | 2.1.235 · 7835 | `` Fixed Shift+Tab inside the permission prompt's comment field approving the edit and granting session-wide edit permission instead of closing the field `` | 功能与兼容 |  |
| CC-235-f7b4c2e525 B2642 | 待核对 | 共享 | 2.1.235 · 7832 | `` Fixed whole-prompt-cache invalidation when a language server disconnected or reconnected mid-session `` | 功能与兼容 |  |
| CC-234-dd4fb1cca0 B2600 | 待核对 | 共享 | 2.1.234 · 7863 | `` Fixed `SendMessage` rejecting a recipient copied from `ListAgents` when the session name is at the 200-character cap or emoji-heavy `` | 功能与兼容 |  |
| CC-234-bca952dd93 B2596 | 待核对 | 共享 | 2.1.234 · 7859 | `` Fixed auto mode in very long sessions repeatedly re-checking and denying sandboxed commands' network access after the conversation had been compacted `` | 功能与兼容 |  |
| CC-232-ddf4a2a8d3 B2551 | 待核对 | 共享 | 2.1.232 · 7960 | `` Fixed usage-limit guidance suggesting unavailable slash commands in SDK and remote sessions `` | 功能与兼容 |  |
| CC-229-58e421bc0c B2507 | 待核对 | 共享 | 2.1.229 · 8005 | `` Fixed conversations whose messages alone exceed the API's 32 MB request limit retrying compaction when no images or documents can be stripped; they now fail once with a clear message `` | 功能与兼容 |  |
| CC-222-2b665797f7 B2386 | 待核对 | 共享 | 2.1.222 · 8133 | `` Fixed sessions not linking to pull requests created after the branch was pushed, including through the GitHub REST API `` | 功能与兼容 |  |
| CC-221-a4068aa621 B2357 | 待核对 | 共享 | 2.1.221 · 8167 | `` Fixed renaming a session from Claude Code Desktop or claude.ai not updating the CLI's session name; session names from every rename surface are now sanitized `` | 功能与兼容 |  |
| CC-221-8c03f9cd84 B2355 | 待核对 | 共享 | 2.1.221 · 8165 | `` Fixed `CLAUDE_CODE_RESUME_INTERRUPTED_TURN=0` not disabling interrupted-turn auto-resume; falsy values are now honored `` | 功能与兼容 |  |
| CC-218-af07b767b5 B2292 | 待核对 | 共享 | 2.1.218 · 8235 | `` Fixed spurious "[Request interrupted by user]" messages after interrupted tool calls, and an unpaired `tool_use` block left in the transcript when a tool aborted mid-response `` | 功能与兼容 |  |
| CC-216-fe0489cfdf B2227 | 待核对 | 共享 | 2.1.216 · 8292 | `` Fixed resumed background agent sessions reverting to the default agent: the agent's prompt and tool restrictions are now restored `` | 功能与兼容 |  |
| CC-216-e73e93bbfb B2224 | 待核对 | 共享 | 2.1.216 · 8288 | `` Fixed auto mode denying commands with "HTTP 401" classifier errors after the OAuth token expired or rotated mid-session `` | 功能与兼容 |  |
| CC-214-ec6253f3c6 B2211 | 待核对 | 共享 | 2.1.214 · 8370 | `` Fixed session cost and token telemetry double-counting on streams that emit multiple cumulative `message_delta` frames `` | 功能与兼容 |  |
| CC-214-2256a6dbac B2207 | 待核对 | 共享 | 2.1.214 · 8366 | `` Fixed feature flags going stale in long-running sessions after the OAuth token rotates `` | 功能与兼容 |  |
| CC-214-14006b5ea4 B2180 | 待核对 | 共享 | 2.1.214 · 8339 | `` Fixed permission prompts on remote sessions that could proceed before the local confirmation dialog `` | 功能与兼容 |  |
| CC-212-561b7a31af B2144 | 待核对 | 共享 | 2.1.212 · 8401 | `` Fixed hosted (host-managed) sessions failing at startup when repository settings configured mTLS certs, extra CA bundles, or OAuth scopes; these transport settings are now ignored with a warning `` | 功能与兼容 |  |
| CC-211-e2ca8e7b07 B2111 | 待核对 | 共享 | 2.1.211 · 8456 | `` Fixed background agents killed by the user auto-respawning, and revived agents re-running stale prompts from old sessions `` | 功能与兼容 |  |
| CC-211-01a2357ecb B2103 | 待核对 | 共享 | 2.1.211 · 8448 | `` Fixed `/loop` hiding the session from `/resume` after a single use `` | 功能与兼容 |  |
| CC-210-56b56c5cca B2075 | 待核对 | 共享 | 2.1.210 · 8493 | `` Fixed the agents dashboard retaining pasted images from abandoned reply drafts after their session was deleted `` | 功能与兼容 |  |
| CC-208-91a341a37f B2041 | 待核对 | 共享 | 2.1.208 · 8545 | `` Fixed multi-second per-turn slowdowns in sessions with many permission deny/ask rules — rule matchers are now compiled once and cached `` | 功能与兼容 |  |
| CC-207-fc62cbd9fa B1994 | 待核对 | 共享 | 2.1.207 · 8569 | `` Fixed the transcript jumping above the start of the answer when a response finishes streaming `` | 功能与兼容 |  |
| CC-207-7450ea473e B1991 | 待核对 | 共享 | 2.1.207 · 8566 | `` Fixed spurious prompt-injection warnings triggered by benign system-generated conversation updates `` | 功能与兼容 |  |
| CC-199-e32736d185 B1856 | 待核对 | 共享 | 2.1.199 · 8751 | `` Fixed opening or resuming a session with no new messages needlessly growing the transcript file `` | 功能与兼容 |  |
| CC-199-ff0f923e91 B1850 | 待核对 | 共享 | 2.1.199 · 8745 | `` Fixed remote sessions briefly flapping between Working and Idle in the agent view when a background agent completes `` | 功能与兼容 |  |
| CC-198-637b3d5603 B1822 | 待核对 | Mac | 2.1.198 · 8777 | `` Fixed "no route to host" for local-network hosts in macOS background agent sessions by declaring Local Network entitlements `` | 功能与兼容 |  |
| CC-198-0ece1a8f88 B1819 | 待核对 | 共享 | 2.1.198 · 8774 | `` Fixed the `/diff` panel not refreshing when you switch branches or commit outside the session `` | 功能与兼容 |  |
| CC-196-9d4202c508 B1792 | 待核对 | 共享 | 2.1.196 · 8815 | `` Fixed Esc Esc at an idle prompt not opening the rewind menu (regression); use Ctrl+C or Ctrl+X Ctrl+K to stop background agents `` | 功能与兼容 |  |
| CC-196-0ed5b74640 B1783 | 待核对 | 共享 | 2.1.196 · 8806 | `` Fixed waking a background job permanently deleting its conversation and re-running the original prompt when the transcript probe misread a real transcript; the file is now set aside, never deleted `` | 功能与兼容 |  |
| CC-193-210d545511 B1759 | 待核对 | 共享 | 2.1.193 · 8854 | `` Fixed backgrounding (←←) spuriously cancelling with "N background tasks would be abandoned" when all running tasks carry over to the new session `` | 功能与兼容 |  |
| CC-186-576ad30813 B1687 | 待核对 | 共享 | 2.1.186 · 8925 | `` Fixed Chrome tab-group isolation not applying when the in-product permissions gate is off for concurrent CLI sessions `` | 功能与兼容 |  |
| CC-181-a9b4e3c6ae B1658 | 待核对 | 共享 | 2.1.181 · 9013 | `` Fixed user prompts queued mid-turn not showing a full-width background highlight in the transcript `` | 功能与兼容 |  |
| CC-179-09e4ea396b B1616 | 待核对 | 共享 | 2.1.179 · 9022 | `` Fixed the welcome screen stacking multiple promotional banners — at most one promo now shows per session `` | 功能与兼容 |  |
| CC-172-c438de9dcb B1538 | 待核对 | 共享 | 2.1.172 · 9125 | `` Fixed memory recall not finding mounted team memory stores (`CLAUDE_MEMORY_STORES`) in remote sessions `` | 功能与兼容 |  |
| CC-166-9abff8bb90 B1485 | 待核对 | 共享 | 2.1.166 · 9204 | `` Fixed `/doctor` showing a contradictory failed "Not inside a remote session" check when run inside a remote session `` | 功能与兼容 |  |
| CC-166-779536e369 B1484 | 待核对 | 共享 | 2.1.166 · 9203 | `` Fixed duplicated thinking text in the Ctrl+O transcript view while streaming `` | 功能与兼容 |  |
| CC-166-eb9d1199c4 B1475 | 待核对 | 共享 | 2.1.166 · 9193 | `` Fixed a recurring "image could not be processed" error and extra token usage when an unprocessable image was sent in a session `` | 功能与兼容 |  |
| CC-153-0ff63fa549 B1268 | 待核对 | 共享 | 2.1.153 · 9434 | `` Fixed excessive memory usage (multiple GB) when resuming a session by transcript file path on machines with many stored sessions `` | 功能与兼容 |  |
| CC-152-33eac9b158 B1248 | 待核对 | 共享 | 2.1.152 · 9486 | `` Fixed the effort-change confirmation dialog appearing when the conversation has no messages or when switching between effort levels that resolve to the same underlying value `` | 功能与兼容 |  |
| CC-147-b1bcd5f4b6 B1188 | 待核对 | 共享 | 2.1.147 · 9559 | `` Fixed backgrounded sessions re-prompting for tool permissions you already granted with "don't ask again" `` | 功能与兼容 |  |
| CC-147-0dcbbd58d6 B1183 | 待核对 | 共享 | 2.1.147 · 9554 | `` Fixed an uncaught exception at the end of streaming sessions when running via the Agent SDK `` | 功能与兼容 |  |
| CC-143-bff61f153d B1083 | 待核对 | Mac | 2.1.143 · 9669 | `` Fixed background-job sessions on macOS getting "Operation not permitted" errors when reading files under `~/Documents`, `~/Desktop`, or `~/Downloads`, even with Full Disk Access granted. `` | 功能与兼容 |  |
| CC-142-ad26b0792f B1050 | 待核对 | 共享 | 2.1.142 · 9696 | `` Fixed redundant `set_model` requests from remote clients injecting duplicate `/model` breadcrumbs into the transcript `` | 功能与兼容 |  |
| CC-141-eab69d991a B995 | 待核对 | 共享 | 2.1.141 · 9729 | `` Fixed cancelled prompts being removed from Up-arrow history when auto-restored into the input box, avoiding duplicate entries `` | 功能与兼容 |  |
| CC-141-7f989ff789 B990 | 待核对 | 共享 | 2.1.141 · 9724 | `` Fixed `/model` in one session silently changing the autocompact threshold in other concurrent sessions `` | 功能与兼容 |  |
| CC-139-4b3087b294 B955 | 待核对 | 共享 | 2.1.139 · 9832 | `` Fixed Insights Time-of-Day chart skewing when a session has an unparseable timestamp `` | 功能与兼容 |  |
| CC-136-0f07062d4a B891 | 待核对 | 共享 | 2.1.136 · 9883 | `` Fixed `/clear <name>` not labeling the cleared session for `/resume` `` | 功能与兼容 |  |
| CC-133-bd9427703d B848 | 待核对 | 共享 | 2.1.133 · 9912 | `` Fixed pressing Esc during conversation compaction showing a spurious "Error compacting conversation" notification `` | 功能与兼容 |  |
| CC-133-2a1a052330 B847 | 待核对 | 共享 | 2.1.133 · 9911 | `` Fixed an unhandled rejection (`ECOMPROMISED`) when a history or session-log file lock is compromised by clock skew or slow disk `` | 功能与兼容 |  |
| CC-132-8995b04df3 B817 | 待核对 | 共享 | 2.1.132 · 9929 | `` Fixed `--permission-mode` flag being ignored when resuming a plan-mode session with `-p --continue`/`--resume`, and plan mode not being re-applied after `ExitPlanMode` within the same session `` | 功能与兼容 |  |
| CC-132-225e852308 B815 | 待核对 | 共享 | 2.1.132 · 9927 | `` Fixed an uncaught exception when the terminal is closed or SSH disconnects mid-session under the native build `` | 功能与兼容 |  |
| CC-129-1a352a148c B802 | 待核对 | 共享 | 2.1.129 · 9979 | `` Fixed OAuth refresh race after wake-from-sleep that could log out all running sessions `` | 功能与兼容 |  |
| CC-129-2aa7b59531 B796 | 待核对 | 共享 | 2.1.129 · 9973 | `` Fixed external-editor handoff (Ctrl+G) blanking the conversation history above the prompt `` | 功能与兼容 |  |
| CC-128-7398705913 B780 | 待核对 | 共享 | 2.1.128 · 10024 | `` Fixed sub-agent summaries firing repeatedly while a sub-agent's transcript is static, capping worst-case token cost on idle sub-agents `` | 功能与兼容 |  |
| CC-128-b187a317c2 B767 | 待核对 | 共享 | 2.1.128 · 10011 | `` Fixed sessions on 1M-context models with a smaller autocompact window being falsely blocked with "Prompt is too long" before reaching the actual API limit `` | 功能与兼容 |  |
| CC-126-f7a587600c B737 | 待核对 | 共享 | 2.1.126 · 10053 | `` Fixed plan-mode tools being unavailable in interactive sessions launched with `--channels` `` | 功能与兼容 |  |
| CC-126-356a9cd339 B724 | 待核对 | 共享 | 2.1.126 · 10040 | `` Fixed pasting an image larger than 2000px breaking the session — images are now downscaled on paste, and oversized images in history are automatically removed and the request retried `` | 功能与兼容 |  |
| CC-122-8359861072 B709 | 待核对 | 共享 | 2.1.122 · 10083 | `` Fixed assistant messages appearing blank in some sessions due to a stale view preference `` | 功能与兼容 |  |
| CC-122-5b6a61823c B702 | 待核对 | 共享 | 2.1.122 · 10076 | `` Fixed Vertex AI / Bedrock returning `invalid_request_error: output_config: Extra inputs are not permitted` on session-title generation and other structured-output queries `` | 功能与兼容 |  |
| CC-121-55e038583e B687 | 待核对 | 共享 | 2.1.121 · 10121 | `` Fixed managed settings approval prompt exiting the session even when accepted — now applies settings and continues `` | 功能与兼容 |  |
| CC-119-9ca4770511 B617 | 待核对 | 共享 | 2.1.119 · 10190 | `` Fixed `/export` showing the current default model instead of the model the conversation actually used `` | 功能与兼容 |  |
| CC-119-01dc94e815 B605 | 待核对 | 共享 | 2.1.119 · 10178 | `` Fixed Rewind overlay showing "(no prompt)" for messages with image attachments `` | 功能与兼容 |  |
| CC-118-9e2e5d8f2a B577 | 待核对 | 共享 | 2.1.118 · 10238 | `` Fixed connecting to a remote session overwriting your local `model` setting in `~/.claude/settings.json` `` | 功能与兼容 |  |
| CC-118-af58607e8b B575 | 待核对 | 共享 | 2.1.118 · 10236 | `` Fixed `/fork` writing the full parent conversation to disk per fork — now writes a pointer and hydrates on read `` | 功能与兼容 |  |
| CC-116-5bc85e7692 B517 | 待核对 | 共享 | 2.1.116 · 10299 | `` Fixed `/branch` rejecting conversations with transcripts larger than 50MB `` | 功能与兼容 |  |
| CC-113-7bfa32bdad B476 | 待核对 | 共享 | 2.1.113 · 10329 | `` Fixed session recap auto-firing while composing unsent text in the prompt `` | 功能与兼容 |  |
| CC-110-abc87c6891 B416 | 待核对 | 共享 | 2.1.110 · 10421 | `` Fixed headless/SDK session auto-title firing an extra Haiku request when `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` or `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` is set `` | 功能与兼容 |  |
| CC-110-d628512478 B407 | 待核对 | 共享 | 2.1.110 · 10412 | `` Fixed `--resume` sometimes showing the first prompt instead of the `/rename` name for sessions still running or exited uncleanly `` | 功能与兼容 |  |
| CC-105-5cdc1b41d6 B340 | 待核对 | 共享 | 2.1.105 · 10478 | `` Fixed screen going blank when the prompt input wraps to a second line in long conversations `` | 功能与兼容 |  |
| CC-101-a74a11edb4 B320 | 待核对 | 共享 | 2.1.101 · 10544 | `` Fixed in-app settings writes (e.g. `/add-dir --remember`, `/config`) not refreshing the in-memory snapshot, preventing removed directories from being revoked mid-session `` | 功能与兼容 |  |
| CC-101-3f9bf47688 B312 | 待核对 | 共享 | 2.1.101 · 10536 | `` Fixed `/btw` writing a copy of the entire conversation to disk on every use `` | 功能与兼容 |  |
| CC-97-40bc9d00fe B215 | 待核对 | 共享 | 2.1.97 · 10631 | `` Fixed messages typed while Claude is working not being persisted to the transcript `` | 功能与兼容 |  |
| CC-89-bdb8faa28c B88 | 待核对 | 共享 | 2.1.89 · 10778 | `` Fixed nested CLAUDE.md files being re-injected dozens of times in long sessions that read many files `` | 功能与兼容 |  |
| CC-89-dc3a0a9f03 B87 | 待核对 | 共享 | 2.1.89 · 10777 | `` Fixed prompt cache misses in long sessions caused by tool schema bytes changing mid-session `` | 功能与兼容 |  |
| CC-336-667765dd8d B8923 | 待核对 | 共享 | 2.1.336 · 670 | `` Fixed the status line's `used_percentage` and `remaining_percentage` to count against the auto-compact window, like `/context`; for the full window, use `total_input_tokens / context_window_size` `` | 交互呈现 |  |
| CC-334-7c1c01cfd7 B8574 | 待核对 | 共享 | 2.1.334 · 949 | `` Fixed most cases of Claude Code exiting when a session holds a message it can't display: that message now shows a placeholder `` | 交互呈现 |  |
| CC-329-c8f9772fa5 B7811 | 待核对 | 共享 | 2.1.329 · 1993 | `` Fixed auto-scroll, the PR status badge, the auto-compact warning and the ultracode tag not following the `/config` switches that control them in a running session `` | 交互呈现 |  |
| CC-327-f9d4fd7e20 B7524 | 待核对 | 共享 | 2.1.327 · 2302 | `` Fixed the "+N lines" count being too high for command output with links or colors, and the transcript's `?` help hiding how to exit in a short window `` | 交互呈现 |  |
| CC-327-0a68442ce4 B7522 | 待核对 | 共享 | 2.1.327 · 2300 | `` Fixed `/resume` listing one session fewer than the window has room for, and a 'Resend your message' hint after most spend caps, where resending can't help `` | 交互呈现 |  |
| CC-312-55d63eaeb3 B6082 | 待核对 | 共享 | 2.1.312 · 3829 | `` Fixed the spinner, OpenTelemetry `effort` values and transcripts naming a newly picked effort level during a task before the model applied it; they now show the level in force `` | 交互呈现 |  |
| CC-292-cd591c6f96 B5105 | 待核对 | 共享 | 2.1.292 · 4962 | `` Fixed plan mode not being restored when resuming a session from the `claude --resume` session picker or with `/resume` `` | 交互呈现 |  |
| CC-287-c327adf1a2 B4736 | 待核对 | 共享 | 2.1.287 · 5398 | `` Fixed the running-tool dot and three spinners still moving with the "Reduce motion" setting on, and /rewind's confirm screen updating its "ago" time while you type a note `` | 交互呈现 |  |
| CC-287-b54cc4f2a3 B4724 | 待核对 | 共享 | 2.1.287 · 5386 | `` Fixed screen reader mode refusing Enter with nothing typed on /rewind's summarize options, whose added context is optional `` | 交互呈现 |  |
| CC-287-c8a93ce092 B4719 | 待核对 | 共享 | 2.1.287 · 5381 | `` Fixed a cause of fullscreen sessions on slow or busy machines exiting with "Claude Code exited after an unrecoverable interface error" while a scroll key was held in a long conversation `` | 交互呈现 |  |
| CC-281-6e037a91cf B4132 | 待核对 | 共享 | 2.1.281 · 6029 | `` Fixed remote sessions staying on "needs approval" with a stale prompt after a permission prompt and a sandbox network-access prompt overlapped and both were answered `` | 交互呈现 |  |
| CC-277-2959274670 B3932 | 待核对 | 共享 | 2.1.277 · 6311 | `` Fixed a rare case where the screen could stop updating for the rest of the session after an internal rendering error `` | 交互呈现 |  |
| CC-277-223aacaeeb B3931 | 待核对 | 共享 | 2.1.277 · 6310 | `` Fixed sessions on slow or heavily loaded machines sometimes exiting with "Claude Code exited after an unrecoverable interface error" when the first spinner appeared `` | 交互呈现 |  |
| CC-271-3fe6981b80 B3646 | 待核对 | 共享 | 2.1.271 · 6704 | `` Fixed spinner tips suggesting commands that aren't available for your account type or are disabled in your session `` | 交互呈现 |  |
| CC-267-2b5f8436b6 B3422 | 待核对 | 共享 | 2.1.267 · 6992 | `` Fixed resumed sessions re-rendering tool descriptions instead of replaying the recorded ones when the first turn ran a tool `` | 交互呈现 |  |
| CC-267-26422f4fab B3415 | 待核对 | 共享 | 2.1.267 · 6985 | `` Fixed the usage-limit warning flickering on and off during a session when requests for different models or modes report different limit windows `` | 交互呈现 |  |
| CC-265-ee2bd115ea B3378 | 待核对 | 共享 | 2.1.265 · 7059 | `` Fixed resumed sessions showing long model-facing recovery instructions in "background task didn't finish" notices instead of a short status line `` | 交互呈现 |  |
| CC-243-d4635a778f B2826 | 待核对 | 共享 | 2.1.243 · 7650 | `` Fixed the status line `rate_limits` fields and `/usage` still showing a rate-limit window's pre-reset usage percentage after the window reset while the session was idle `` | 交互呈现 |  |
| CC-243-e5294fe142 B2806 | 待核对 | 共享 | 2.1.243 · 7630 | `` Fixed `/resume` only listing the 50 most recent sessions; the picker now loads more as you scroll `` | 交互呈现 |  |
| CC-243-e20367c0c4 B2805 | 待核对 | 共享 | 2.1.243 · 7629 | `` Fixed the `/model` picker silently ignoring an Ultracode selection; picking Ultracode now applies it to the current session `` | 交互呈现 |  |
| CC-238-662d43013a B2707 | 待核对 | 共享 | 2.1.238 · 7762 | `` Fixed killing a suspended (Ctrl+Z) session sometimes leaving the terminal in bracketed-paste mode with the cursor hidden `` | 交互呈现 |  |
| CC-228-c50826e1aa B2470 | 待核对 | 共享 | 2.1.228 · 8021 | `` Fixed interactive sessions that could stop redrawing entirely, while the process kept running, after a rare internal layout error `` | 交互呈现 |  |
| CC-218-64ce34c216 B2286 | 待核对 | 共享 | 2.1.218 · 8229 | `` Fixed `/context` reporting stale pre-compact token usage after compacting from the message picker `` | 交互呈现 |  |
| CC-216-054892fb07 B2232 | 待核对 | 共享 | 2.1.216 · 8297 | `` Fixed Esc-Esc at an idle prompt not opening the rewind picker in long-running sessions with background tasks `` | 交互呈现 |  |
| CC-211-93e85f5c40 B2107 | 待核对 | 共享 | 2.1.211 · 8452 | `` Fixed `/clear` not resetting the session cost counter — the statusline's cost now starts at $0 after `/clear` `` | 交互呈现 |  |
| CC-203-326cd44695 B1925 | 待核对 | 共享 | 2.1.203 · 8675 | `` Fixed content jumping when scrolling up through long transcript history `` | 交互呈现 |  |
| CC-183-f7a9ba0524 B1675 | 待核对 | 共享 | 2.1.183 · 8971 | `` Fixed scheduled task and webhook trigger deliveries being treated as keyboard input; they now classify as task notifications and can no longer approve a pending action or set the session title in auto mode `` | 交互呈现 |  |
| CC-160-95c1abe6a4 B1388 | 待核对 | 共享 | 2.1.160 · 9314 | `` Fixed Claude's past replies disappearing from scrollback when resuming a brief mode session with brief mode turned off `` | 交互呈现 |  |
| CC-149-290e356fc8 B1214 | 待核对 | 共享 | 2.1.149 · 9518 | `` Fixed `/config` exit summary reporting phantom changes to auto-compact and theme when toggling unrelated settings `` | 交互呈现 |  |
| CC-139-47e83ca856 B938 | 待核对 | 共享 | 2.1.139 · 9815 | `` Fixed transcript view letter shortcuts not working after mouse click `` | 交互呈现 |  |
| CC-132-0d1632fd4f B830 | 待核对 | 共享 | 2.1.132 · 9942 | `` Fixed statusline `context_window` token counts reflecting cumulative session totals instead of current context usage `` | 交互呈现 |  |
| CC-129-f564f31056 B797 | 待核对 | 共享 | 2.1.129 · 9974 | `` Fixed `/context` dumping its rendered ASCII visualization grid into the conversation, wasting ~1.6k tokens per call `` | 交互呈现 |  |
| CC-120-9d274ae299 B644 | 待核对 | 共享 | 2.1.120 · 10142 | `` Fixed `/rewind` and other interactive overlays not responding to keyboard input after launching with `claude --resume` `` | 交互呈现 |  |
| CC-111-433eeed44b B446 | 待核对 | 共享 | 2.1.111 · 10380 | `` Fixed tab-completing `/resume` immediately resuming an arbitrary titled session instead of showing the session picker `` | 交互呈现 |  |
| CC-110-99f351a61f B403 | 待核对 | 共享 | 2.1.110 · 10408 | `` Fixed session recap, local slash-command output, and other system status lines not appearing in focus mode `` | 交互呈现 |  |
| CC-94-dcd1304093 B183 | 待核对 | 共享 | 2.1.94 · 10678 | `` Fixed multiline user prompts in the transcript indenting wrapped lines under the `❯` caret instead of under the text `` | 交互呈现 |  |
| CC-92-6e18d91e3c B165 | 待核对 | 共享 | 2.1.92 · 10709 | `` Fixed idle-return "/clear to save X tokens" hint showing cumulative session tokens instead of current context size `` | 交互呈现 |  |
| CC-309-858676e050 B5943 | 待核对 | Linux | 2.1.309 · 4026 | `` Linux: Fixed sandbox write denies lifting when a background command outlived the session `` | 功能与兼容 |  |
| CC-299-2f73edb9e1 B5501 | 待核对 | Linux | 2.1.299 · 4548 | `` Fixed Read failing on PDF page ranges in remote sessions on Linux that run without elevated privileges `` | 功能与兼容 |  |
| CC-288-5b960bed80 B4837 | 待核对 | Linux | 2.1.288 · 5305 | `` Fixed headless (`-p` / SDK) sessions occasionally ignoring SIGTERM when a supervisor such as `timeout` or systemd sends SIGCONT alongside it `` | 功能与兼容 |  |
| CC-233-7279e43905 B2577 | 待核对 | Linux | 2.1.233 · 7914 | `` Fixed idle sessions on Linux sometimes keeping one CPU core at 100% when sandboxing is enabled `` | 功能与兼容 |  |

<a id="pending-2"></a>
### 任务与子代理（177）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-b9ba970a2a B9447 | 待核对 | 共享 | 2.1.345 · 119 | `` Fixed subagents' worktrees staying locked after their background work ended, or being deleted when a message arrived as the subagent finished `` | 功能与兼容 |  |
| CC-345-bc791a78df B9446 | 待核对 | 共享 | 2.1.345 · 118 | `` Fixed subagents in a scheduled task getting the whole task and sometimes doing all of it (anthropics/claude-code#115578) `` | 功能与兼容 |  |
| CC-345-cb794183ba B9445 | 待核对 | 共享 | 2.1.345 · 117 | `` Fixed Bash commands of parallel subagents waiting, sometimes for minutes, in repositories where `git status` is slow `` | 功能与兼容 |  |
| CC-345-9a25bc6b1d B9444 | 待核对 | 共享 | 2.1.345 · 116 | `` Fixed worktree sessions and subagents refusing ordinary Bash commands, such as loops and `source` `` | 功能与兼容 |  |
| CC-341-c0fb0275d4 B9356 | 待核对 | 共享 | 2.1.341 · 218 | `` Fixed finished subagents not getting your messages after you move a session to the background `` | 功能与兼容 |  |
| CC-340-254cfa2b8f B9301 | 待核对 | 共享 | 2.1.340 · 316 | `` Fixed messages to a running subagent being refused in organizations that turn on the security-guidance plugin `` | 功能与兼容 |  |
| CC-337-ce4e22ae93 B9099 | 待核对 | 共享 | 2.1.337 · 548 | `` Fixed the "Claude is waiting for your input" notification firing while a background subagent waits on its own command or monitor (anthropics/claude-code#98373) `` | 功能与兼容 |  |
| CC-337-13bd962b41 B9075 | 待核对 | 共享 | 2.1.337 · 524 | `` Fixed background subagents that had stopped to wait on a Monitor watch not waking in the terminal when the watch ended `` | 功能与兼容 |  |
| CC-337-039e69a2b1 B9058 | 待核对 | 共享 | 2.1.337 · 507 | `` Fixed worktree sessions and subagents refusing commands that name a path or branch such as `tests/eval` or `x/source` `` | 功能与兼容 |  |
| CC-336-408a070c42 B8913 | 待核对 | 共享 | 2.1.336 · 660 | `` Fixed a forked subagent being unable to read web pages after it loaded the `claude-api` skill `` | 功能与兼容 |  |
| CC-336-af0caf8aa7 B8905 | 待核对 | 共享 | 2.1.336 · 652 | `` Fixed a permission prompt from an in-process teammate staying open after the teammate was stopped `` | 功能与兼容 |  |
| CC-336-5b0958dd50 B8888 | 待核对 | 共享 | 2.1.336 · 635 | `` Fixed subagents and `/clear` each waiting 30 seconds before their first request in folders where `git status` is very slow `` | 功能与兼容 |  |
| CC-335-e72e237275 B8798 | 待核对 | 共享 | 2.1.335 · 854 | `` Fixed `/design-sync` and artifact updates overwriting a teammate's newer edit after a compacted session was resumed `` | 功能与兼容 |  |
| CC-335-ab5211f69a B8796 | 待核对 | 共享 | 2.1.335 · 852 | `` Fixed a Haiku, Sonnet or Opus subagent model set in a project's settings not applying in Claude Desktop's Code tab `` | 功能与兼容 |  |
| CC-334-865076df6c B8665 | 待核对 | 共享 | 2.1.334 · 1046 | `` Fixed an agent team teammate no longer showing that it waits for its lead's approval when an earlier tool call of the same turn was answered first `` | 功能与兼容 |  |
| CC-334-c2906c5262 B8645 | 待核对 | 共享 | 2.1.334 · 1023 | `` Fixed agent team messages showing "[invalid id]" as the pane ID under cmux (anthropics/claude-code#112605) `` | 功能与兼容 |  |
| CC-333-175fe3e773 B8425 | 待核对 | 共享 | 2.1.333 · 1353 | `` Fixed a bare `@` hiding file suggestions after `/code-review` or another named subagent had run; type a first letter to complete a subagent's name `` | 功能与兼容 |  |
| CC-333-c4a8e7aa3a B8399 | 待核对 | 共享 | 2.1.333 · 1327 | `` Fixed SendMessage misleading Claude about agent teams: a busy teammate or lead reads a message when its turn ends, and a lead with no teammate needs it sent to `main` `` | 功能与兼容 |  |
| CC-333-27cb8bbec1 B8389 | 待核对 | 共享 | 2.1.333 · 1317 | `` Fixed a teammate's view going blank while it ran a long command or MCP call `` | 功能与兼容 |  |
| CC-333-94a7e3c32b B8367 | 待核对 | 共享 | 2.1.333 · 1294 | `` Fixed subagents in Claude Desktop's Code tab being offered task list and wrap-up tools that the app refuses `` | 功能与兼容 |  |
| CC-333-fc7c261ea1 B8351 | 待核对 | 共享 | 2.1.333 · 1278 | `` Fixed a subagent's own MCP server getting the tool descriptions of another MCP server with the same name `` | 功能与兼容 |  |
| CC-333-e3357f4052 B8350 | 待核对 | 共享 | 2.1.333 · 1277 | `` Fixed subagents reporting the main conversation's effort level to hooks and shell commands after a model fallback `` | 功能与兼容 |  |
| CC-332-c46d594b51 B8179 | 待核对 | 共享 | 2.1.332 · 1523 | `` Fixed Ctrl+C at the prompt starting a new turn, and a double Ctrl+C not exiting, when a background agent it stopped had an unread subagent report `` | 功能与兼容 |  |
| CC-331-fbe511f8c8 B8032 | 待核对 | 共享 | 2.1.331 · 1661 | `` Fixed turns and subagents failing in cloud sessions, or timing out on long replies elsewhere, when a reply went silent while Claude was still thinking; Claude Code now tries the request once more `` | 功能与兼容 |  |
| CC-330-94a9a1531c B7933 | 待核对 | 共享 | 2.1.330 · 1842 | `` Fixed a subagent's own subagents and forks running on the plan-mode model in plan mode under `opusplan` or `haiku` `` | 功能与兼容 |  |
| CC-330-cbb9a23d94 B7908 | 待核对 | 共享 | 2.1.330 · 1815 | `` Fixed a stopped background subagent sometimes not staying stopped `` | 功能与兼容 |  |
| CC-330-a598c72491 B7894 | 待核对 | 共享 | 2.1.330 · 1801 | `` Fixed an MCP server that subagents declare being shut down when one of them finished, while other subagents or the session were still using it `` | 功能与兼容 |  |
| CC-329-374d85c3de B7785 | 待核对 | 共享 | 2.1.329 · 1967 | `` Fixed the Agent tool's `effort` parameter being ignored for named teammates in agent teams `` | 功能与兼容 |  |
| CC-329-bf8f6d06fa B7768 | 待核对 | 共享 | 2.1.329 · 1950 | `` Fixed a background agent running on when it was stopped while it was being resumed `` | 功能与兼容 |  |
| CC-328-657bbc6e67 B7664 | 待核对 | 共享 | 2.1.328 · 2123 | `` Fixed a message to a background agent showing a long file path in place of a pasted image `` | 功能与兼容 |  |
| CC-328-9d7a09ac4d B7651 | 待核对 | 共享 | 2.1.328 · 2110 | `` Fixed the model saying background agents were still running after an SDK interrupt had stopped them `` | 功能与兼容 |  |
| CC-328-cb113b7159 B7628 | 待核对 | 共享 | 2.1.328 · 2087 | `` Fixed effort being turned off for a subagent's model for the session if Bedrock, Google Cloud's Agent Platform or Foundry refused its progress summary's effort setting (regression in 2.1.327) `` | 功能与兼容 |  |
| CC-327-87d36a1a5c B7487 | 待核对 | 共享 | 2.1.327 · 2265 | `` Fixed the desktop app, Claude Code on the web and VS Code showing a raw task notification as a subagent's prompt after its background task woke it `` | 功能与兼容 |  |
| CC-327-d68c3213a2 B7486 | 待核对 | 共享 | 2.1.327 · 2264 | `` Fixed Claude not being told in auto mode when a background agent's reply to a follow-up message was dropped, and reduced repeat wake-ups there from agents waiting on background commands `` | 功能与兼容 |  |
| CC-327-091ee9a2ed B7484 | 待核对 | 共享 | 2.1.327 · 2262 | `` Fixed the main conversation not being told a background agent had finished when the subagent that started it ended by itself without reading the result, outside auto mode `` | 功能与兼容 |  |
| CC-327-0948389711 B7483 | 待核对 | 共享 | 2.1.327 · 2261 | `` Fixed a finished subagent resuming on the model and effort of a sibling subagent that messaged it `` | 功能与兼容 |  |
| CC-326-dc32bffc00 B7280 | 待核对 | 共享 | 2.1.326 · 2597 | `` Fixed wide tables breaking apart in plans and subagent prompts, cutting short words in half beside a long cell, and showing stray words and blank rows when drawn as label and value lists `` | 功能与兼容 |  |
| CC-326-7e80f79720 B7180 | 待核对 | 共享 | 2.1.326 · 2497 | `` Fixed images pasted while viewing a background agent arriving as the text `[Image #1]` `` | 功能与兼容 |  |
| CC-326-960f025019 B7178 | 待核对 | 共享 | 2.1.326 · 2495 | `` Fixed subagent tool counts in auto mode including the call that delivers the agent's final report `` | 功能与兼容 |  |
| CC-326-0a1a2b3e9f B7176 | 待核对 | 共享 | 2.1.326 · 2493 | `` Fixed the "background agents launched" line stopping at two when Claude starts three or more agents in one reply `` | 功能与兼容 |  |
| CC-326-f08217c1eb B7173 | 待核对 | 共享 | 2.1.326 · 2490 | `` Fixed the agent rows under the prompt showing an agent as busy after its turn ended: the row now says what it is waiting on, and `/tasks` names the subagent behind each background command `` | 功能与兼容 |  |
| CC-326-05c00b7dcd B7172 | 待核对 | 共享 | 2.1.326 · 2489 | `` Fixed Up and Esc moving the main conversation's queued messages into the prompt box of a subagent or teammate you are viewing `` | 功能与兼容 |  |
| CC-326-9aa43a737a B7170 | 待核对 | 共享 | 2.1.326 · 2487 | `` Fixed the main conversation of a terminal session waiting in silence for a background subagent that another subagent had messaged: it's now told which agent the subagent reports to `` | 功能与兼容 |  |
| CC-326-d1c34b4627 B7085 | 待核对 | 共享 | 2.1.326 · 2401 | `` Fixed the subagent model set in managed settings not applying in Claude Desktop's Code tab; it now overrides your own, as in a terminal, unless those settings also pick a provider or gateway `` | 功能与兼容 |  |
| CC-325-ce8f565622 B6989 | 待核对 | 共享 | 2.1.325 · 2812 | `` Fixed a slash command's `allowed-tools` grants applying to background agents woken during or after its turn `` | 功能与兼容 |  |
| CC-325-39f4520c39 B6965 | 待核对 | 共享 | 2.1.325 · 2788 | `` Fixed a session sometimes going back to an earlier permission mode after a subagent's plan was approved `` | 功能与兼容 |  |
| CC-325-0daf6a60fa B6934 | 待核对 | 共享 | 2.1.325 · 2757 | `` Fixed subagents on a different model sizing file reads and MCP results with the main session's model `` | 功能与兼容 |  |
| CC-325-cbe0058f49 B6933 | 待核对 | 共享 | 2.1.325 · 2756 | `` Fixed subagents with their own model being moved to the plan-mode model when the model setting is `opusplan` or `haiku` `` | 功能与兼容 |  |
| CC-323-cf655cb710 B6821 | 待核对 | 共享 | 2.1.323 · 3049 | `` Fixed the Agent SDK's `managedSettings` ignoring the Remote Control, agent view, Workflows and Artifact off switches `` | 功能与兼容 |  |
| CC-323-389d0c1d67 B6804 | 待核对 | 共享 | 2.1.323 · 3032 | `` Fixed `PreCompact`, `PostCompact` and post-compaction `SessionStart` hooks not receiving `agent_id` and `agent_type` when a subagent compacts `` | 功能与兼容 |  |
| CC-323-bccac1c96a B6799 | 待核对 | 共享 | 2.1.323 · 3027 | `` Fixed terminal control sequences in a subagent's message taking effect instead of showing as plain text when the message is expanded `` | 功能与兼容 |  |
| CC-323-057432745d B6783 | 待核对 | 共享 | 2.1.323 · 3011 | `` Fixed subagent progress summaries skipping an update when the reply took between 10 and 20 seconds `` | 功能与兼容 |  |
| CC-323-d601c39c59 B6780 | 待核对 | 共享 | 2.1.323 · 3008 | `` Fixed Claude being told that automatic model switching is off when safeguards stopped a subagent whose model had no other model to switch to `` | 功能与兼容 |  |
| CC-323-88610d4245 B6693 | 待核对 | 共享 | 2.1.323 · 2921 | `` Fixed subagent transcripts and large tool results being saved apart from the session's transcript after entering a worktree created by a `WorktreeCreate` hook or belonging to a nested repository `` | 功能与兼容 |  |
| CC-321-4805f7bbfe B6600 | 待核对 | 共享 | 2.1.321 · 3248 | `` Fixed sub-agent progress summaries running a request to its end after the model replied with a tool call `` | 功能与兼容 |  |
| CC-321-374bfbe850 B6582 | 待核对 | 共享 | 2.1.321 · 3230 | `` Fixed one request carrying far more background agent reports than intended after Claude was stopped while several were waiting `` | 功能与兼容 |  |
| CC-319-62151917a4 B6497 | 待核对 | 共享 | 2.1.319 · 3406 | `` Fixed subagents being told after compaction to expect a completion notice for background agents they neither started nor took over `` | 功能与兼容 |  |
| CC-319-ef3e117ff0 B6467 | 待核对 | 共享 | 2.1.319 · 3376 | `` Fixed `/clear` killing running commands of background agents, teammates and workflows that keep running, and foreground subagents of background agents and teammates `` | 功能与兼容 |  |
| CC-319-c648af84c5 B6439 | 待核对 | 共享 | 2.1.319 · 3348 | `` Fixed subagent hand-back reports showing an internal marker and provenance note when expanded outside verbose mode `` | 功能与兼容 |  |
| CC-317-fb5ea4479b B6299 | 待核对 | Mac | 2.1.317 · 3600 | `` Fixed agent team teammates in tmux or iTerm2 panes starting in auto mode when the lead session was in manual mode `` | 功能与兼容 |  |
| CC-317-5fa7a8517d B6278 | 待核对 | 共享 | 2.1.317 · 3579 | `` Fixed a re-created agent teammate being removed from its team by an earlier shutdown approval `` | 功能与兼容 |  |
| CC-317-f660f5675a B6277 | 待核对 | 共享 | 2.1.317 · 3578 | `` Fixed deleted agent team inboxes being re-created by a teammate's late message `` | 功能与兼容 |  |
| CC-316-06c6119c52 B6221 | 待核对 | 共享 | 2.1.316 · 3658 | `` Fixed sub-agents that inherited a parent sub-agent's model moving to the main model when a background job or message woke them `` | 功能与兼容 |  |
| CC-314-d736533639 B6157 | 待核对 | 共享 | 2.1.314 · 3754 | `` Fixed Esc on a command's panel, such as `/btw`, also interrupting the subagent whose transcript is open `` | 功能与兼容 |  |
| CC-314-3b407f2dd6 B6151 | 待核对 | 共享 | 2.1.314 · 3748 | `` Fixed x and Enter in the agent panel sometimes acting on the wrong agent when another agent started or finished `` | 功能与兼容 |  |
| CC-314-1e0d635644 B6127 | 待核对 | 共享 | 2.1.314 · 3724 | `` Fixed `/btw` answering from the main conversation when asked from a subagent's open transcript `` | 功能与兼容 |  |
| CC-311-75fc5a6ae3 B6021 | 待核对 | 共享 | 2.1.311 · 3896 | `` Fixed agent teammates compacting their history when `DISABLE_COMPACT` is set `` | 功能与兼容 |  |
| CC-311-648e7f2adb B5999 | 待核对 | 共享 | 2.1.311 · 3874 | `` Fixed a subagent's isolated worktree being removed while a background subagent it started was still working in it `` | 功能与兼容 |  |
| CC-311-53dd93185c B5994 | 待核对 | 共享 | 2.1.311 · 3869 | `` Fixed subagents being unable to use MCP tools from servers that finish connecting after the subagent starts `` | 功能与兼容 |  |
| CC-309-11a5ce073c B5926 | 待核对 | 共享 | 2.1.309 · 4009 | `` Fixed the `/rewind` list showing "No code changes" for a turn that changed checkpointed files through `/code-review --fix`, a subagent or a shell command `` | 功能与兼容 |  |
| CC-309-c70061ac62 B5924 | 待核对 | 共享 | 2.1.309 · 4007 | `` Fixed split-pane agent teammates not inheriting the tool deny and `--tools` rules given on the leader's command line `` | 功能与兼容 |  |
| CC-305-e380f53970 B5839 | 待核对 | 共享 | 2.1.305 · 4132 | `` Fixed cloud sessions and teammates not telling Claude when a compaction had to leave the oldest messages out of its summary to fit `` | 功能与兼容 |  |
| CC-305-70a0709235 B5838 | 待核对 | 共享 | 2.1.305 · 4131 | `` Fixed Claude naming the wrong model for a subagent's work after the subagent switched to a fallback model `` | 功能与兼容 |  |
| CC-305-de9b5b4a08 B5835 | 待核对 | 共享 | 2.1.305 · 4128 | `` Fixed new worktrees in a bare repository sometimes starting from local HEAD instead of the default branch, and unchanged subagent worktrees sometimes not being cleaned up `` | 功能与兼容 |  |
| CC-300-8e9eea9113 B5615 | 待核对 | 共享 | 2.1.300 · 4395 | `` Fixed agent hooks ignoring their `model`: aliases like `haiku` now resolve, a subagent's model no longer overrides it, and an unavailable model falls back to the caller's instead of allowing the action `` | 功能与兼容 |  |
| CC-300-00cfaf4585 B5602 | 待核对 | 共享 | 2.1.300 · 4382 | `` Fixed subagents you had typed messages to disappearing from `/tasks` shortly after finishing, leaving no way back to the conversation `` | 功能与兼容 |  |
| CC-299-9eb991e246 B5492 | 待核对 | 共享 | 2.1.299 · 4539 | `` Fixed `claude mcp list`, `claude mcp get` and subagent MCP servers starting a server that a policy check blocks; it is now reported as blocked without being started `` | 功能与兼容 |  |
| CC-296-1686910874 B5357 | 待核对 | 共享 | 2.1.296 · 4665 | `` Fixed resumed subagents being told that the user rejected a tool call that a session shutdown had interrupted `` | 功能与兼容 |  |
| CC-295-d7e3efdb9b B5260 | 待核对 | 共享 | 2.1.295 · 4779 | `` Fixed in-process agent teammates failing their first SendMessage call until they loaded the tool through tool search `` | 功能与兼容 |  |
| CC-295-28ee91090c B5249 | 待核对 | 共享 | 2.1.295 · 4768 | `` Fixed subagents in their own linked worktree being shown the parent session's git branch, status and recent commits `` | 功能与兼容 |  |
| CC-295-e6f86b69f4 B5240 | 待核对 | 共享 | 2.1.295 · 4759 | `` Fixed `CLAUDE_AUTO_BACKGROUND_TASKS` moving a subagent to the background while an edit or shell command waited behind it, which started that call before the subagent finished `` | 功能与兼容 |  |
| CC-293-8d63867087 B5174 | 待核对 | 共享 | 2.1.293 · 4894 | `` Fixed subagents and `--agent` sessions being told a built-in tool was disabled for the whole session when only their own tool list left it out `` | 功能与兼容 |  |
| CC-292-25c968af92 B5093 | 待核对 | 共享 | 2.1.292 · 4950 | `` Fixed subagent definitions with `permissionMode: auto` entering auto mode when auto mode is unavailable (disabled by settings, circuit breaker, or a model that doesn't support it) `` | 功能与兼容 |  |
| CC-288-df4303f8a8 B4859 | 待核对 | 共享 | 2.1.288 · 5327 | `` Fixed the InstructionsLoaded hook omitting agent_id and agent_type when a subagent's file access loads a rule or nested CLAUDE.md; rules and nested CLAUDE.md files loaded on file access now also report effort `` | 功能与兼容 |  |
| CC-288-6f78d4eeab B4840 | 待核对 | 共享 | 2.1.288 · 5308 | `` Fixed subagents in Claude Desktop's Code tab getting none of the tools of a user-configured MCP server named `memory` `` | 功能与兼容 |  |
| CC-286-5dea6ef9b7 B4650 | 待核对 | 共享 | 2.1.286 · 5496 | `` Fixed subagents spawned with worktree isolation loading the project CLAUDE.md and its imports a second time from the worktree copy on their first file read `` | 功能与兼容 |  |
| CC-286-1df6180b8c B4648 | 待核对 | 共享 | 2.1.286 · 5494 | `` Fixed subagent hand-back messages showing a raw task id instead of the agent's name when the subagent had no registered name `` | 功能与兼容 |  |
| CC-285-f5108332bc B4512 | 待核对 | 共享 | 2.1.285 · 5580 | `` Fixed background subagents in auto mode prompting a second, redundant reply after each report `` | 功能与兼容 |  |
| CC-285-7438f49e57 B4510 | 待核对 | 共享 | 2.1.285 · 5578 | `` Fixed fork subagents not keeping the session's plan mode or `dontAsk` mode: a fork now runs under its parent's permission mode and cannot exit plan mode `` | 功能与兼容 |  |
| CC-285-50e0867a98 B4507 | 待核对 | 共享 | 2.1.285 · 5575 | `` Fixed `claude -p --permission-prompt-tool`: a background subagent's permission request now goes to the prompt tool instead of being auto-denied `` | 功能与兼容 |  |
| CC-281-eb3f6a366e B4128 | 待核对 | 共享 | 2.1.281 · 6025 | `` Fixed `--setting-sources` (and SDK `settingSources`) not being forwarded to spawned sessions: teammates, `/bg`, `claude agents` sessions and `--worktree --tmux` now start with the parent's restriction `` | 功能与兼容 |  |
| CC-280-097abc5455 B4033 | 待核对 | 共享 | 2.1.280 · 6210 | `` Fixed Ctrl+C needing three or four presses to exit while background subagents are running; two presses now exit `` | 功能与兼容 |  |
| CC-280-f1e64f190b B4007 | 待核对 | 共享 | 2.1.280 · 6184 | `` Fixed subagent hand-back messages showing an internal provenance preamble when expanded outside verbose mode `` | 功能与兼容 |  |
| CC-280-172223096a B4006 | 待核对 | 共享 | 2.1.280 · 6183 | `` Fixed resumed fork subagents rebuilding their tool list instead of re-sending the one they first used, which broke prompt caching for that agent `` | 功能与兼容 |  |
| CC-277-a4e4e37bf0 B3935 | 待核对 | 共享 | 2.1.277 · 6314 | `` Fixed messages from other agents (such as a subagent's SendMessage) that arrived mid-turn showing up below the "Ran N shell commands" row instead of where they arrived `` | 功能与兼容 |  |
| CC-275-44fb656130 B3859 | 待核对 | 共享 | 2.1.275 · 6414 | `` Fixed `SubagentStop` hooks with a specific `matcher` firing for every stopping subagent whose agent type was empty `` | 功能与兼容 |  |
| CC-274-c141cc483b B3789 | 待核对 | 共享 | 2.1.274 · 6531 | `` Fixed a sub-agent's progress summary being replaced by a runaway multi-paragraph reply `` | 功能与兼容 |  |
| CC-274-2d7d099714 B3787 | 待核对 | 共享 | 2.1.274 · 6529 | `` Fixed a message a subagent sends to the main session disappearing from the Claude Desktop transcript after a relaunch `` | 功能与兼容 |  |
| CC-274-1b28798cda B3765 | 待核对 | 共享 | 2.1.274 · 6507 | `` Fixed background agent notifications claiming the agent had no live background work when it was still waiting on its own background task and would resume `` | 功能与兼容 |  |
| CC-274-57e5e95a4e B3763 | 待核对 | 共享 | 2.1.274 · 6505 | `` Fixed a local `claude -p --resume` started with `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` not reporting background tasks the previous process left unfinished `` | 功能与兼容 |  |
| CC-274-e7e136b6d4 B3762 | 待核对 | 共享 | 2.1.274 · 6504 | `` Fixed a resumed background agent keeping half of an interrupted tool batch when one of its calls was approved with a message `` | 功能与兼容 |  |
| CC-268-6af7f5d071 B3471 | 待核对 | 共享 | 2.1.268 · 6895 | `` Fixed background agent and workflow rows in the agents panel expanding to many lines when their text contained line breaks `` | 功能与兼容 |  |
| CC-268-c9cf7f26b6 B3452 | 待核对 | 共享 | 2.1.268 · 6876 | `` Fixed a respawned in-process teammate picking up tools or a system prompt from a same-named agent file in a folder you have not trusted `` | 功能与兼容 |  |
| CC-265-81172eebda B3364 | 待核对 | 共享 | 2.1.265 · 7045 | `` Fixed forked skills (`context: fork`) not streaming their kickoff prompt and, with `--forward-subagent-text`, their text turns as progress events in stream-json `` | 功能与兼容 |  |
| CC-265-65ab251f47 B3349 | 待核对 | 共享 | 2.1.265 · 7030 | `` Fixed agent teammates and resumed subagents moving SubagentStart hook context and preloaded skills out of the prompt prefix on later turns, which broke prompt-cache reuse `` | 功能与兼容 |  |
| CC-265-61d77f28e2 B3348 | 待核对 | 共享 | 2.1.265 · 7029 | `` Fixed resuming a foreground-spawned subagent changing its tool list and system prompt prefix, which broke prompt-cache reuse for that agent `` | 功能与兼容 |  |
| CC-261-5d1eb9e8c5 B3308 | 待核对 | 共享 | 2.1.261 · 7113 | `` Fixed in-process agent-team teammates re-sending their first-turn tool and skill announcements on the second turn, which changed the request prefix and missed the prompt cache `` | 功能与兼容 |  |
| CC-260-7e08dd7776 B3238 | 待核对 | 共享 | 2.1.260 · 7179 | `` Fixed a subagent that resumed another agent via SendMessage never being woken by that agent's completion (the notification went to the main conversation instead) `` | 功能与兼容 |  |
| CC-257-6d6c65c3d7 B3139 | 待核对 | Mac | 2.1.257 · 7336 | `` Fixed agent-team teammates in tmux/iTerm2 panes sometimes staying open after acknowledging a shutdown request `` | 功能与兼容 |  |
| CC-257-4bc1bb92e6 B3131 | 待核对 | 共享 | 2.1.257 · 7328 | `` Fixed stopping a background subagent leaving its monitors running `` | 功能与兼容 |  |
| CC-257-09271473a7 B3116 | 待核对 | 共享 | 2.1.257 · 7313 | `` Fixed the main agent not being told when you resume a subagent you had stopped from its transcript view `` | 功能与兼容 |  |
| CC-257-ddeea162e5 B3094 | 待核对 | 共享 | 2.1.257 · 7291 | `` Fixed a teammate permission request being answered twice when the leader's mailbox write was briefly locked `` | 功能与兼容 |  |
| CC-251-e8724e86e5 B3036 | 待核对 | 共享 | 2.1.251 · 7422 | `` Fixed the one-time "make auto mode your default" offer appearing in unattended sessions (e.g. agent-team teammate panes), where a stray keypress could accept it unread `` | 功能与兼容 |  |
| CC-251-5c38ddd3b6 B3011 | 待核对 | 共享 | 2.1.251 · 7397 | `` Fixed background subagents being unable to reply to a message from an unnamed sibling or parent agent (`from` was the agent type, which is not an address) `` | 功能与兼容 |  |
| CC-251-0ebe3e0bd7 B3010 | 待核对 | 共享 | 2.1.251 · 7396 | `` Fixed agent teams: a teammate's final answer not reaching the team lead — it now arrives in the idle notification instead of a content-free "available" notice `` | 功能与兼容 |  |
| CC-243-0e03657520 B2811 | 待核对 | 共享 | 2.1.243 · 7635 | `` Fixed background subagents not waking when their last background Bash task completes `` | 功能与兼容 |  |
| CC-234-6a34872f09 B2597 | 待核对 | 共享 | 2.1.234 · 7860 | `` Fixed session-scoped permission answers (including denies) being dropped when answering background subagent tool permission prompts `` | 功能与兼容 |  |
| CC-222-d6cc917339 B2380 | 待核对 | 共享 | 2.1.222 · 8127 | `` Fixed worktree-isolated sessions and their subagents being able to run destructive git commands against the main checkout; isolation now applies to file edits and Bash in every session type `` | 功能与兼容 |  |
| CC-217-7e377878f1 B2280 | 待核对 | 共享 | 2.1.217 · 8282 | `` Fixed `--max-budget-usd` not stopping background subagents: once the cap is reached, new spawns are denied and running background agents are halted `` | 功能与兼容 |  |
| CC-216-4dee167cd5 B2235 | 待核对 | 共享 | 2.1.216 · 8300 | `` Fixed background subagents getting cancelled when a high-priority message arrives during their startup window `` | 功能与兼容 |  |
| CC-216-d40658dd89 B2228 | 待核对 | 共享 | 2.1.216 · 8293 | `` Fixed worktree-isolated subagents redirecting git into the shared checkout via `git -C`, `--git-dir`, or `GIT_DIR`/`GIT_WORK_TREE` `` | 功能与兼容 |  |
| CC-212-9b8518e374 B2151 | 待核对 | 共享 | 2.1.212 · 8408 | `` Fixed agent teams: a stopping teammate could send the leader duplicate idle notifications when team initialization re-ran within a session `` | 功能与兼容 |  |
| CC-210-b434025fb2 B2059 | 待核对 | 共享 | 2.1.210 · 8476 | `` Fixed `isolation: 'worktree'` subagents being able to run git-mutating commands against the main repo checkout instead of their own isolated worktree `` | 功能与兼容 |  |
| CC-208-90295fb7c1 B2032 | 待核对 | 共享 | 2.1.208 · 8536 | `` Fixed the Agent tool launching with no tools when a subagent's `tools` list resolves to nothing — it now returns a clear error naming the unrecognized entries `` | 功能与兼容 |  |
| CC-205-34b7b7fb7a B1942 | 待核对 | 共享 | 2.1.205 · 8624 | `` Fixed background agents staying shown as "failed" or "completed" in the agent list after being resumed with `SendMessage` `` | 功能与兼容 |  |
| CC-203-11fc9ea99a B1921 | 待核对 | 共享 | 2.1.203 · 8671 | `` Fixed `/exit` incorrectly warning about running background agents after all named agents had completed `` | 功能与兼容 |  |
| CC-203-48acf6ec5e B1918 | 待核对 | 共享 | 2.1.203 · 8668 | `` Fixed background agent startup failures showing only "exit_with_message" instead of the actual error `` | 功能与兼容 |  |
| CC-203-cd0a4d0a45 B1910 | 待核对 | 共享 | 2.1.203 · 8660 | `` Fixed worktree-isolated subagents sometimes running shell commands in the parent checkout instead of their own worktree `` | 功能与兼容 |  |
| CC-200-9104d48869 B1872 | 待核对 | 共享 | 2.1.200 · 8723 | `` Fixed subagents cut off by a rate limit before producing any text output returning an empty result instead of failing cleanly `` | 功能与兼容 |  |
| CC-199-2c9d516712 B1851 | 待核对 | 共享 | 2.1.199 · 8746 | `` Fixed idle subagents vanishing from the agent panel while other subagents were still working; surplus idle agents now collapse into an expandable summary row `` | 功能与兼容 |  |
| CC-199-a8d325216f B1844 | 待核对 | 共享 | 2.1.199 · 8739 | `` Fixed subagents reporting API errors (e.g. usage limit reached) as successful results — the error is now reported to the parent agent `` | 功能与兼容 |  |
| CC-193-299539975c B1762 | 待核对 | 共享 | 2.1.193 · 8857 | `` Fixed agent panel hiding sibling agents when viewing a subagent `` | 功能与兼容 |  |
| CC-193-6577af29a3 B1761 | 待核对 | 共享 | 2.1.193 · 8856 | `` Fixed backgrounding the main turn spawning a phantom "general-purpose (resumed)" subagent that re-ran the main conversation `` | 功能与兼容 |  |
| CC-191-47f391079f B1734 | 待核对 | 共享 | 2.1.191 · 8867 | `` Fixed background agents resurrecting after being stopped — stopping an agent from the tasks panel is now permanent `` | 功能与兼容 |  |
| CC-186-e1c7063828 B1702 | 待核对 | 共享 | 2.1.186 · 8940 | `` Fixed agent teams: teammates spawned via tmux/pane backends now inherit the leader's `--effort` level `` | 功能与兼容 |  |
| CC-186-fc9292566d B1693 | 待核对 | 共享 | 2.1.186 · 8931 | `` Fixed pressing `x` on a finished subagent in the agent panel not dismissing it `` | 功能与兼容 |  |
| CC-186-13e4590a2f B1691 | 待核对 | 共享 | 2.1.186 · 8929 | `` Fixed Esc and Ctrl+C not responding while background agents are still running after the main turn ends `` | 功能与兼容 |  |
| CC-186-c7ec00d55c B1690 | 待核对 | 共享 | 2.1.186 · 8928 | `` Fixed `Agent(type)` deny rules and `Agent(x,y)` allowed-types restrictions not being enforced for named subagent spawns `` | 功能与兼容 |  |
| CC-186-c486fcd9cd B1686 | 待核对 | 共享 | 2.1.186 · 8924 | `` Fixed background task previews flashing raw tool names before the agent's plan loaded `` | 功能与兼容 |  |
| CC-183-12355a4d06 B1674 | 待核对 | 共享 | 2.1.183 · 8970 | `` Fixed background tasks started by a teammate being killed when the teammate finishes a turn `` | 功能与兼容 |  |
| CC-183-78865d64e8 B1667 | 待核对 | 共享 | 2.1.183 · 8963 | `` Fixed WebSearch returning empty results in subagents `` | 功能与兼容 |  |
| CC-181-3439853042 B1642 | 待核对 | 共享 | 2.1.181 · 8997 | `` Fixed subagents blocked on a nested agent showing a ticking elapsed time instead of "waiting" in the agent panel `` | 功能与兼容 |  |
| CC-181-223bcfc209 B1641 | 待核对 | 共享 | 2.1.181 · 8996 | `` Fixed subagent "Thinking" duration showing the parent agent's elapsed time instead of the subagent's own `` | 功能与兼容 |  |
| CC-179-daa7f52450 B1617 | 待核对 | 共享 | 2.1.179 · 9023 | `` Fixed Ctrl+O not showing the subagent's transcript when viewing a subagent `` | 功能与兼容 |  |
| CC-178-2e312c5568 B1601 | 待核对 | 共享 | 2.1.178 · 9043 | `` Fixed several subagent issues: viewing a subagent's transcript now shows tool results and live progress, messages sent while it finishes its turn are no longer dropped, and backgrounding a running subagent (ctrl+b) no longer restarts it from scratch `` | 功能与兼容 |  |
| CC-174-f5ffc2171d B1562 | 待核对 | 共享 | 2.1.174 · 9096 | `` Fixed Workflow tool `agent()` subagents missing per-agent attribution headers `` | 功能与兼容 |  |
| CC-172-dbef0cea09 B1537 | 待核对 | 共享 | 2.1.172 · 9124 | `` Fixed up-arrow prompt history showing the main agent's prompts while a subagent's chat tab is open `` | 功能与兼容 |  |
| CC-160-17fa7c4e08 B1377 | 待核对 | 共享 | 2.1.160 · 9303 | `` Fixed background agents that resumed work being shown under Completed in the agents list `` | 功能与兼容 |  |
| CC-154-6eade8ebc6 B1320 | 待核对 | 共享 | 2.1.154 · 9403 | `` Fixed `worktree.baseRef: "head"` resolving to the main checkout's HEAD instead of the current worktree's HEAD when spawning subagents or calling `EnterWorktree` from inside a linked worktree `` | 功能与兼容 |  |
| CC-153-53affb611a B1278 | 待核对 | 共享 | 2.1.153 · 9444 | `` Fixed recovering a background agent whose working directory was deleted showing a truncated stack trace instead of a clear error message `` | 功能与兼容 |  |
| CC-147-1c907de16b B1190 | 待核对 | 共享 | 2.1.147 · 9561 | `` Fixed `CLAUDE_CODE_SUBAGENT_MODEL` not applying to teammate processes spawned by agent teams `` | 功能与兼容 |  |
| CC-144-6fcd26ae1a B1126 | 待核对 | 共享 | 2.1.144 · 9626 | `` Fixed background Bash tasks spawned by subagents staying "Running" in SDK task panels after the process exits `` | 功能与兼容 |  |
| CC-141-e0532d4181 B1007 | 待核对 | 共享 | 2.1.141 · 9741 | `` Fixed pressing `x` on a selected subagent in the agent panel typing into the prompt instead of stopping the agent `` | 功能与兼容 |  |
| CC-140-a74bf63250 B968 | 待核对 | 共享 | 2.1.140 · 9779 | `` Fixed `/loop` scheduling redundant wakeups to poll for background tasks that already notify on completion `` | 功能与兼容 |  |
| CC-133-3b9fcdbc2e B853 | 待核对 | 共享 | 2.1.133 · 9917 | `` Fixed subagents not discovering project, user, or plugin skills via the Skill tool `` | 功能与兼容 |  |
| CC-129-101f856b18 B795 | 待核对 | 共享 | 2.1.129 · 9972 | `` Fixed agent panel below the prompt being hidden when subagents are running (regression in 2.1.122) `` | 功能与兼容 |  |
| CC-119-58a65d5848 B615 | 待核对 | 共享 | 2.1.119 · 10188 | `` Fixed `/agents` detail view mislabeling built-in tools unavailable to subagents as "Unrecognized" `` | 功能与兼容 |  |
| CC-118-32df8b8cbf B582 | 待核对 | 共享 | 2.1.118 · 10243 | `` Fixed subagents resumed via `SendMessage` not restoring the explicit `cwd` they were spawned with `` | 功能与兼容 |  |
| CC-118-f165dca8e5 B574 | 待核对 | 共享 | 2.1.118 · 10235 | `` Fixed `prompt` hooks re-firing on tool calls made by an agent-hook verifier subagent `` | 功能与兼容 |  |
| CC-117-0724445d31 B545 | 待核对 | 共享 | 2.1.117 · 10271 | `` Fixed subagents running a different model than the main agent incorrectly flagging file reads with a malware warning `` | 功能与兼容 |  |
| CC-113-c689229171 B478 | 待核对 | 共享 | 2.1.113 · 10331 | `` Fixed messages typed while viewing a running subagent being hidden from its transcript and misattributed to the parent AI `` | 功能与兼容 |  |
| CC-101-372533295c B305 | 待核对 | 共享 | 2.1.101 · 10529 | `` Fixed subagents not inheriting MCP tools from dynamically-injected servers `` | 功能与兼容 |  |
| CC-98-e7a1d39e1d B259 | 待核对 | 共享 | 2.1.98 · 10578 | `` Fixed agent team members not inheriting the leader's permission mode when using `--dangerously-skip-permissions` `` | 功能与兼容 |  |
| CC-97-e29d893059 B218 | 待核对 | 共享 | 2.1.97 · 10634 | `` Fixed compaction writing duplicate multi-MB subagent transcript files on prompt-too-long retries `` | 功能与兼容 |  |
| CC-92-06644b1478 B156 | 待核对 | 共享 | 2.1.92 · 10700 | `` Fixed subagent spawning permanently failing with "Could not determine pane count" after tmux windows are killed or renumbered during a long-running session `` | 功能与兼容 |  |
| CC-337-ffe2ffe6e1 B9064 | 待核对 | 共享 | 2.1.337 · 513 | `` Fixed an in-process teammate's spinner showing the lead's effort, and its compaction between turns running at the lead's effort, when the teammate has its own level `` | 交互呈现 |  |
| CC-328-5da41c8e55 B7621 | 待核对 | 共享 | 2.1.328 · 2080 | `` Fixed the token counts on the spinner and for subagents counting a retried reply twice, missing replies that were not streamed, and standing still while Claude thinks `` | 交互呈现 |  |
| CC-326-30b4be3acf B7181 | 待核对 | 共享 | 2.1.326 · 2498 | `` Fixed long background agent and background command results wrapping under the bullet instead of lining up with their text `` | 交互呈现 |  |
| CC-326-a495e792f3 B7175 | 待核对 | 共享 | 2.1.326 · 2492 | `` Fixed an opened background agent showing a normal spinner while its requests were being retried `` | 交互呈现 |  |
| CC-295-61fabec9ea B5264 | 待核对 | 共享 | 2.1.295 · 4783 | `` Fixed raw terminal hyperlink bytes in a reply or a teammate's message being drawn as a clickable link with a hidden address `` | 交互呈现 |  |
| CC-277-aa260b3673 B3957 | 待核对 | 共享 | 2.1.277 · 6336 | `` Fixed resumed subagents and teammates re-rendering the MCP tool definitions they had loaded, which broke prompt caching for that agent `` | 交互呈现 |  |
| CC-251-33dcc000e6 B3009 | 待核对 | 共享 | 2.1.251 · 7395 | `` Fixed TUI lag with many parallel subagents: per-second progress ticks now replace their predecessor instead of piling up in the transcript `` | 交互呈现 |  |
| CC-222-970bc7b0f3 B2392 | 待核对 | 共享 | 2.1.222 · 8139 | `` Fixed the spinner's effort label in a subagent's transcript view showing the session's effort level instead of the subagent's own `effort:` setting `` | 交互呈现 |  |
| CC-199-242133575c B1852 | 待核对 | 共享 | 2.1.199 · 8747 | `` Fixed typing `/model` or `/fast` while viewing a subagent silently opening the lead's model picker — a notice now explains the command applies to the lead `` | 交互呈现 |  |
| CC-191-4fbad47967 B1742 | 待核对 | 共享 | 2.1.191 · 8875 | `` Fixed the agent panel jumping by one row when scrolling the roster past the overflow cap `` | 交互呈现 |  |
| CC-186-45f217ea05 B1685 | 待核对 | 共享 | 2.1.186 · 8923 | `` Fixed subagent transcript scroll position bleeding into the main transcript on exit `` | 交互呈现 |  |
| CC-117-dafe8faec2 B546 | 待核对 | Linux | 2.1.117 · 10272 | `` Fixed idle re-render loop when background tasks are present, reducing memory growth on Linux `` | 功能与兼容 |  |

<a id="pending-3"></a>
### 模型与请求（131）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-c29272222e B9532 | 待核对 | 共享 | 2.1.346 · 29 | `` Fixed an organization's effort cap of `low` or `medium` not applying when `CLAUDE_CODE_EFFORT_LEVEL` is `auto` or `unset`, or effort is a number `` | 功能与兼容 |  |
| CC-346-caa47bb6e0 B9529 | 待核对 | 共享 | 2.1.346 · 26 | `` Fixed Claude Code telling you to run `/login` when the API refuses a request for another reason, such as a blocked IP address `` | 功能与兼容 |  |
| CC-345-1ae058c8c9 B9437 | 待核对 | 共享 | 2.1.345 · 109 | `` Fixed `/model` showing and running the wrong default model for Enterprise members who had saved a model, when their admin had set a default `` | 功能与兼容 |  |
| CC-341-2594039599 B9346 | 待核对 | 共享 | 2.1.341 · 208 | `` Fixed auto mode denying some actions on models such as Sonnet 5.5 and Haiku 5.5; its notice about billed safety checks now waits for your answer `` | 功能与兼容 |  |
| CC-340-fd2ceecc42 B9291 | 待核对 | 共享 | 2.1.340 · 306 | `` Fixed long waits with nothing on screen after an API error when telemetry is turned off `` | 功能与兼容 |  |
| CC-340-8bfc157bbd B9288 | 待核对 | 共享 | 2.1.340 · 303 | `` Fixed computer use not being available after you sign in until you restart Claude Code `` | 功能与兼容 |  |
| CC-336-0a0a2a54dd B8951 | 待核对 | 共享 | 2.1.336 · 699 | `` Fixed Claude often asking you to approve commands such as `npm install` that could not work because managed settings give the sandbox no network access `` | 功能与兼容 |  |
| CC-336-aafba6aeff B8939 | 待核对 | 共享 | 2.1.336 · 686 | `` Fixed messages waiting several seconds to start when a file that Claude had edited was on a slow or network drive, or was large and changed outside Claude Code `` | 功能与兼容 |  |
| CC-334-9ed3d24159 B8648 | 待核对 | 共享 | 2.1.334 · 1026 | `` Fixed the Agent SDK blaming a libc mismatch when `cwd` does not exist (anthropics/claude-code#97275) `` | 功能与兼容 |  |
| CC-334-86db9cf5ca B8565 | 待核对 | 共享 | 2.1.334 · 940 | `` Fixed requests failing with thinking turned off on models that don't accept turning it off: Claude Code now resends without that setting, so the model may think on those requests `` | 功能与兼容 |  |
| CC-333-959653ae0e B8402 | 待核对 | 共享 | 2.1.333 · 1330 | `` Fixed streamed responses ending in a decompression error behind some proxies `` | 功能与兼容 |  |
| CC-333-9b8472668e B8355 | 待核对 | 共享 | 2.1.333 · 1282 | `` Fixed an `awsAuthRefresh` or `gcpAuthRefresh` login that was stopped at its time limit, on cancel or at exit sometimes being treated as a completed sign-in `` | 功能与兼容 |  |
| CC-333-ef2ad41e69 B8352 | 待核对 | 共享 | 2.1.333 · 1279 | `` Fixed a renewed or newly added mTLS client certificate not reaching model requests when a server answers with an HTTP 400 certificate page; certificate errors now say what to check `` | 功能与兼容 |  |
| CC-332-83c4abc940 B8203 | 待核对 | 共享 | 2.1.332 · 1549 | `` Fixed Code Mode not telling Claude when a slow command moved to the background and left its script with empty output, or of the time limit on background commands in `claude -p` and the Agent SDK `` | 功能与兼容 |  |
| CC-332-3520395aa3 B8182 | 已迁移 | 共享 | 2.1.332 · 1526 | `` Fixed raw "JSON Parse error" and "The operation was aborted." API errors when the non-streaming retry got a broken response or was interrupted `` | 功能与兼容 | macOS · 非流式解析失败提示检查网关，不显示正文片段 · 676f43a35 · [验收](macOS验收/CC-332-3520395aa3/验收记录.md) |
| CC-331-6ab7b49787 B8045 | 待核对 | 共享 | 2.1.331 · 1675 | `` Fixed "Ask your admin" asking to raise your own limit when your team's pooled group budget blocked you, and saying "Request sent" when an admin had approved your request in the last few minutes `` | 功能与兼容 |  |
| CC-327-0af73ff302 B7527 | 待核对 | 共享 | 2.1.327 · 2305 | `` Fixed Claude trying to read design system token files that do not exist when starting a deck or design `` | 功能与兼容 |  |
| CC-326-b7cce7383d B7238 | 待核对 | 共享 | 2.1.326 · 2555 | `` Fixed Web Search showing nothing while its request was being retried `` | 功能与兼容 |  |
| CC-326-c6bbf69ce4 B7224 | 待核对 | 共享 | 2.1.326 · 2541 | `` Fixed `/btw` showing only a lead-in such as "Let me check that file." with no notice when the model tried to use a tool (anthropics/claude-code#90314) `` | 功能与兼容 |  |
| CC-326-1d39b8cdae B7114 | 待核对 | 共享 | 2.1.326 · 2431 | `` Fixed an error when `max_tokens` exceeded the model's limit: Claude Code now retries the request with the maximum the Anthropic API reports `` | 功能与兼容 |  |
| CC-325-c7e12f13e4 B6966 | 待核对 | 共享 | 2.1.325 · 2789 | `` Fixed one invalid value in an Agent SDK `applyFlagSettings()` call silently discarding all settings from earlier calls; a call that would do this is now refused with an error `` | 功能与兼容 |  |
| CC-325-72686d01b1 B6956 | 待核对 | 共享 | 2.1.325 · 2779 | `` Fixed `/model` saying that your organization restricts a model when Claude Code could not check that, for example with no network `` | 功能与兼容 |  |
| CC-325-a276a757d4 B6928 | 待核对 | 共享 | 2.1.325 · 2751 | `` Fixed a security issue in how zstd-compressed responses are decoded `` | 功能与兼容 |  |
| CC-323-08d5148072 B6777 | 待核对 | 共享 | 2.1.323 · 3005 | `` Fixed start-up requests switching from an organization's managed proxy and CA settings to user-set ones when a read of the managed settings file failed `` | 功能与兼容 |  |
| CC-323-e088825782 B6773 | 待核对 | 共享 | 2.1.323 · 3001 | `` Fixed certificate name-constraint errors being retried for minutes; they now fail at once with a message that says what to fix `` | 功能与兼容 |  |
| CC-323-9280851ba1 B6769 | 待核对 | 共享 | 2.1.323 · 2997 | `` Fixed a case where certificate errors behind a TLS-inspecting proxy persisted when the proxy itself is reached over `https://` `` | 功能与兼容 |  |
| CC-321-7ba3f4a55f B6604 | 待核对 | Mac | 2.1.321 · 3252 | `` macOS: Fixed "Unable to read managed policy settings" at startup when a valid MDM profile was slow to read: the read is retried once, and a timeout is now reported as a timeout `` | 功能与兼容 |  |
| CC-321-0faead3519 B6579 | 待核对 | 共享 | 2.1.321 · 3227 | `` Fixed a turn ending with "API Error: EPROTO: The TLS handshake failed" when the connection broke partway through a reply; the partial reply is kept or the request is retried, as before 2.1.302 `` | 功能与兼容 |  |
| CC-321-73a90279bc B6553 | 待核对 | 共享 | 2.1.321 · 3201 | `` Fixed the fallback model sometimes declining a request or mentioning a stopped response when the first model was blocked before replying `` | 功能与兼容 |  |
| CC-319-0283fb2a2d B6454 | 待核对 | 共享 | 2.1.319 · 3363 | `` Fixed Monitor's WebSocket watch failing with "could not resolve" behind a proxy when `CLAUDE_CODE_PROXY_RESOLVES_HOSTS` is set and the machine has no DNS of its own `` | 功能与兼容 |  |
| CC-319-ce6621f87f B6450 | 待核对 | 共享 | 2.1.319 · 3359 | `` Fixed a mistyped model name, such as `opus-5-5`, telling you to update Claude Code instead of suggesting the model you meant `` | 功能与兼容 |  |
| CC-319-6c461caff9 B6442 | 待核对 | 共享 | 2.1.319 · 3351 | `` Fixed a case where Agent SDK hosts got a generic exit-code error instead of a failed run's own error message when the disk was full `` | 功能与兼容 |  |
| CC-319-857dc30c28 B6441 | 待核对 | 共享 | 2.1.319 · 3350 | `` Fixed a case where text was dropped from informational messages sent to SDK clients `` | 功能与兼容 |  |
| CC-319-5059f96bd2 B6433 | 待核对 | 共享 | 2.1.319 · 3342 | `` Fixed a case where auto mode was wrongly refused when a client sent a model change and a request for auto mode back to back `` | 功能与兼容 |  |
| CC-318-eb9336eacc B6370 | 待核对 | 共享 | 2.1.318 · 3504 | `` Fixed the stored login being replaced by an empty file when a network home directory has no room left for data but still takes new files `` | 功能与兼容 |  |
| CC-317-effe3d9181 B6289 | 待核对 | 共享 | 2.1.317 · 3590 | `` Fixed a PDF's own metadata being able to make Read and @-mentions under-count its pages `` | 功能与兼容 |  |
| CC-317-bc429a009d B6272 | 待核对 | 共享 | 2.1.317 · 3573 | `` Fixed a region or network block (HTTP 403) being shown as a sign-in failure; the error now explains the block `` | 功能与兼容 |  |
| CC-317-eaf7be73c0 B6267 | 待核对 | 共享 | 2.1.317 · 3568 | `` Fixed self-paced `/loop` wakeups sometimes not being scheduled when Claude left a field out of its request `` | 功能与兼容 |  |
| CC-316-cb227307c8 B6227 | 待核对 | 共享 | 2.1.316 · 3664 | `` Fixed the SDK `register_repo_root` control request not loading the CLAUDE.md of a directory outside the working directory (with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1`) `` | 功能与兼容 |  |
| CC-314-c93c479327 B6141 | 待核对 | 共享 | 2.1.314 · 3738 | `` Fixed requests failing when a gateway or cloud provider refuses one of Claude Code's beta headers by name: the request is sent again without it `` | 功能与兼容 |  |
| CC-314-5b07aa0e53 B6111 | 待核对 | 共享 | 2.1.314 · 3708 | `` Fixed TLS connections failing with `UNABLE_TO_GET_ISSUER_CERT` when the system certificate store holds a renewed root certificate that is cross-signed with its predecessor `` | 功能与兼容 |  |
| CC-311-d9fa75c0f6 B6020 | 待核对 | 共享 | 2.1.311 · 3895 | `` Fixed a lone backslash in quotes or brackets, like `"\"` or `(\)`, disappearing from Claude's responses `` | 功能与兼容 |  |
| CC-307-4ab926e167 B5879 | 待核对 | 共享 | 2.1.307 · 4089 | `` Fixed model switches through the Agent SDK's `setModel()`, and apps built on it, being refused when the API took more than 5 seconds to confirm the model; Claude Code now waits up to 15 seconds `` | 功能与兼容 |  |
| CC-304-ffbc700e75 B5789 | 待核对 | 共享 | 2.1.304 · 4196 | `` Fixed an interrupt not ending a Read that waits on an idle pipe or device named like an image `` | 功能与兼容 |  |
| CC-304-05c800b3f3 B5782 | 待核对 | 共享 | 2.1.304 · 4189 | `` Fixed the Consumer Terms notice being skipped for a day or longer after a server error `` | 功能与兼容 |  |
| CC-304-01ba6c0ba5 B5779 | 待核对 | 共享 | 2.1.304 · 4186 | `` Fixed `context_management: Extra inputs are not permitted` errors behind LLM gateways; Claude Code now resends the request without that field `` | 功能与兼容 |  |
| CC-300-dc44843465 B5629 | 待核对 | 共享 | 2.1.300 · 4409 | `` Fixed feature flags and staged rollouts staying stale behind a TLS-inspecting proxy whose certificate is trusted only through the OS certificate store `` | 功能与兼容 |  |
| CC-299-5b9245d7e5 B5464 | 待核对 | 共享 | 2.1.299 · 4511 | `` Fixed streams through a custom `ANTHROPIC_BASE_URL` being aborted after 180 seconds with no data arriving; they now wait 300 seconds, whether or not feature flags are loaded `` | 功能与兼容 |  |
| CC-296-69f75f4159 B5356 | 待核对 | 共享 | 2.1.296 · 4664 | `` Fixed token counts for Haiku 5.5 and other models that take only adaptive thinking, which failed behind some gateways and were counted with budget thinking elsewhere `` | 功能与兼容 |  |
| CC-295-e88db1f968 B5343 | 待核对 | 共享 | 2.1.295 · 4875 | `` [Code Review] Fixed Code Review still skipping a large CLAUDE.md's rules when the pull request edits that file `` | 功能与兼容 |  |
| CC-292-0de5269d5f B5164 | 待核对 | 共享 | 2.1.292 · 5035 | `` [Code Review] Fixed reviews ignoring a CLAUDE.md's rules when the pull request edits that file; reviews now use its version from the base branch `` | 功能与兼容 |  |
| CC-292-9f8b6c4206 B5104 | 待核对 | 共享 | 2.1.292 · 4961 | `` Fixed one-shot `claude -p` and Agent SDK runs stopping a background command 5 seconds after the final result, and one-shot `claude -p` runs dropping a scheduled wakeup; both are now waited for `` | 功能与兼容 |  |
| CC-292-776117f92d B5101 | 待核对 | 共享 | 2.1.292 · 4958 | `` Fixed `NO_PROXY` being ignored for Claude Code's own API requests (sign-in, policy, feedback, artifacts) when `HTTPS_PROXY` is set `` | 功能与兼容 |  |
| CC-290-182202eae9 B5029 | 已迁移 | 共享 | 2.1.290 · 5164 | `` Fixed SDK hosts using `--include-partial-messages` seeing a reply stay open after the turn ended when its stream was cut, interrupted or fell back to non-streaming `` | 功能与兼容 | macOS · SDK 断流、中断、回退时补齐结束事件 · 781e9488a · [验收](macOS验收/CC-290-182202eae9/验收记录.md) |
| CC-290-2dad53ded3 B4944 | 待核对 | 共享 | 2.1.290 · 5079 | `` Fixed the effort level changing when a flagged message is retried on a fallback model that has a different level saved in settings `` | 功能与兼容 |  |
| CC-290-44decffdc7 B4923 | 待核对 | 共享 | 2.1.290 · 5057 | `` Fixed a turn ending at once when the API's output content filter stopped a reply while Claude was still thinking; the request is now retried once before the error is shown `` | 功能与兼容 |  |
| CC-290-661c4ee2ef B4921 | 待核对 | 共享 | 2.1.290 · 5055 | `` Fixed requests failing behind proxies and gateways that reject one of Claude Code's beta headers with a status other than 400, or together with a second beta `` | 功能与兼容 |  |
| CC-288-4133e1d618 B4835 | 待核对 | 共享 | 2.1.288 · 5303 | `` Fixed a second `gcpAuthRefresh`/`awsAuthRefresh` browser sign-in opening when a laptop wakes from sleep while another Claude Code process is signing in `` | 功能与兼容 |  |
| CC-286-cffbbfbbe7 B4639 | 待核对 | 共享 | 2.1.286 · 5485 | `` Fixed percent-encoded Bearer tokens being only partly masked in error messages `` | 功能与兼容 |  |
| CC-285-df27aa6080 B4540 | 待核对 | 共享 | 2.1.285 · 5608 | `` Fixed responses blocked by the API's output content filter being re-sent and retried, sometimes for minutes, instead of showing the filter's error right away `` | 功能与兼容 |  |
| CC-285-1f1c1d4224 B4528 | 待核对 | 共享 | 2.1.285 · 5596 | `` Fixed `/cost` and SDK `modelUsage` reporting a turn under the wrong model when the server answered a refusal with a different fallback model than the client expected `` | 功能与兼容 |  |
| CC-284-81abfef8f3 B4420 | 待核对 | 共享 | 2.1.284 · 5716 | `` Fixed `ANTHROPIC_FOUNDRY_RESOURCE` being interpolated into the Foundry endpoint host unvalidated; a value that is not a plain resource name is now refused `` | 功能与兼容 |  |
| CC-284-abf1b71fec B4412 | 待核对 | 共享 | 2.1.284 · 5708 | `` Fixed an overloaded or server error arriving right after a thinking block ending the turn with an error instead of being retried `` | 功能与兼容 |  |
| CC-284-693aaa16a3 B4411 | 待核对 | 共享 | 2.1.284 · 5707 | `` Fixed a damaged response stream showing raw errors such as "JSON Parse error" or "undefined is not an object", or writing the word "undefined" into an answer, instead of being retried or reported as an interrupted response `` | 功能与兼容 |  |
| CC-282-8e3d1a3400 B4283 | 待核对 | 共享 | 2.1.282 · 5933 | `` Fixed /feedback, /bug and /share on Bedrock, Vertex and other third-party providers still saving the report file after you cancelled during the save `` | 功能与兼容 |  |
| CC-282-b0752f3e67 B4255 | 待核对 | 共享 | 2.1.282 · 5905 | `` Fixed earlier extended thinking being dropped when `/model`, `/rename`, `/artifacts` or another immediate slash command was used while Claude was working `` | 功能与兼容 |  |
| CC-281-7937742005 B4157 | 待核对 | 共享 | 2.1.281 · 6054 | `` Fixed API errors from an HTML error page (such as a proxy's 429 or 502 page) printing the page's raw markup or leaving out the HTTP status, and error messages breaking onto a second line when the server's error text ended in a newline `` | 功能与兼容 |  |
| CC-281-ebe7234d35 B4156 | 待核对 | 共享 | 2.1.281 · 6053 | `` Fixed `/model` showing the raw API error JSON and request ID when the API refuses the picked model; it now shows the server's message and says the model was not changed `` | 功能与兼容 |  |
| CC-281-8829a0b84d B4122 | 待核对 | Mac | 2.1.281 · 6019 | `` Fixed permission dialogs and attachment checks reading a path under macOS's `/.vol`, `/.nofollow` or `/.resolve` (which can reach a network mount) before approval `` | 功能与兼容 |  |
| CC-281-60c1c46616 B4120 | 待核对 | 共享 | 2.1.281 · 6017 | `` Fixed a delay of up to two minutes before responding when reading or @-mentioning a PDF larger than 3 MB `` | 功能与兼容 |  |
| CC-281-63347aeb20 B4113 | 待核对 | 共享 | 2.1.281 · 6010 | `` Fixed a tool that returned an oversized image leaving sibling tool calls unanswered and still running, or ending the turn with no final message `` | 功能与兼容 |  |
| CC-280-28657c3d7c B3996 | 待核对 | 共享 | 2.1.280 · 6173 | `` Fixed auto mode denying actions over and over without pause when a safety check gave no answer; retries now back off, and the turn stops with a message after ten in a row `` | 功能与兼容 |  |
| CC-280-164f077b6c B3995 | 待核对 | 共享 | 2.1.280 · 6172 | `` Fixed auto mode retrying an action over and over when a safety check declined to review it; the action is now denied once, noting that retrying won't help `` | 功能与兼容 |  |
| CC-277-ffca14ed0b B3961 | 待核对 | 共享 | 2.1.277 · 6340 | `` Fixed messages typed while Claude is still working sometimes being ignored by the model `` | 功能与兼容 |  |
| CC-275-69955a66f6 B3842 | 待核对 | 共享 | 2.1.275 · 6397 | `` Fixed a stray `</ccmemory>`-style closing tag occasionally appearing in responses `` | 功能与兼容 |  |
| CC-267-a4d4e13dcd B3407 | 待核对 | 共享 | 2.1.267 · 6977 | `` Fixed managed `allowedHttpHookUrls`, `httpHookAllowedEnvVars` and `allowedChannelPlugins` to admit nothing, not everything, when unreadable `` | 功能与兼容 |  |
| CC-265-b33fe2a789 B3369 | 待核对 | 共享 | 2.1.265 · 7050 | `` Fixed `/model` claiming a model was "saved as your default" when the settings file couldn't be written; it now says the save failed and why `` | 功能与兼容 |  |
| CC-257-8cf1f36621 B3133 | 待核对 | 共享 | 2.1.257 · 7330 | `` Fixed Bedrock and Bedrock Mantle requests going silent during long hidden-thinking phases on Opus 4.7 and later, which let idle timeouts cut the connection; the stream now carries progress events `` | 功能与兼容 |  |
| CC-257-e57ec5f380 B3098 | 待核对 | 共享 | 2.1.257 · 7295 | `` Fixed sandbox network hosts written with a trailing dot (`example.com.`): a `deniedDomains` entry didn't block the host inside the sandbox, and "don't ask again" for such a host kept prompting `` | 功能与兼容 |  |
| CC-246-736c209873 B2884 | 待核对 | 共享 | 2.1.246 · 7579 | `` Fixed path completion failing when the completion token or working directory contained a null byte `` | 功能与兼容 |  |
| CC-243-05b2edba65 B2804 | 待核对 | 共享 | 2.1.243 · 7628 | `` Fixed auto mode tool calls being denied as "temporarily unavailable" after about a minute of waiting when the API was briefly overloaded and asked the client to retry `` | 功能与兼容 |  |
| CC-238-a000b9d38c B2709 | 待核对 | 共享 | 2.1.238 · 7764 | `` Fixed a proxy's refusal of a connection being reported as a generic network error instead of naming the proxy `` | 功能与兼容 |  |
| CC-224-052b8d7209 B2437 | 待核对 | 共享 | 2.1.224 · 8088 | `` Fixed Remote Control and SDK clients showing a blank "(no content)" message after `/clear` and other output-less commands `` | 功能与兼容 |  |
| CC-223-bcfc76b786 B2409 | 待核对 | 共享 | 2.1.223 · 8113 | `` Fixed gateway model discovery hiding Claude models registered under provider-prefixed IDs such as `vertex_ai/claude-*` or `bedrock/anthropic.claude-*` `` | 功能与兼容 |  |
| CC-222-ced2dd5682 B2395 | 待核对 | 共享 | 2.1.222 · 8142 | `` Fixed host model-selection keys not taking precedence over a stale on-disk `managed-settings.json` when `CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST` is set `` | 功能与兼容 |  |
| CC-222-d0a5bbe701 B2384 | 待核对 | 共享 | 2.1.222 · 8131 | `` Fixed "Connection closed mid-response" errors being reported on responses that had actually completed `` | 功能与兼容 |  |
| CC-221-7bda724e49 B2352 | 待核对 | 共享 | 2.1.221 · 8162 | `` Fixed sandboxed large uploads failing with TLS errors through the sandbox proxy `` | 功能与兼容 |  |
| CC-211-f6541e35aa B2094 | 待核对 | 共享 | 2.1.211 · 8439 | `` Fixed Claude Code on Vertex and Bedrock attempting the default Opus model at startup and printing a spurious fallback notice when a model is explicitly configured `` | 功能与兼容 |  |
| CC-210-addf63cabb B2069 | 待核对 | 共享 | 2.1.210 · 8486 | `` Fixed `/doctor` skipping its auto-mode-default proposal on Bedrock, Vertex, and Foundry, where auto mode no longer needs an opt-in `` | 功能与兼容 |  |
| CC-206-a92a441328 B1967 | 待核对 | 共享 | 2.1.206 · 8596 | `` Fixed an expired login failing every model with a misleading "There's an issue with the selected model" error instead of prompting to run `/login` `` | 功能与兼容 |  |
| CC-202-6e0f67bbe7 B1895 | 待核对 | 共享 | 2.1.202 · 8703 | `` Fixed installer and updater downloads failing immediately with "aborted" when a proxy or network drops the connection mid-download — transient connection drops now retry `` | 功能与兼容 |  |
| CC-198-61d4a5db9f B1816 | 待核对 | 共享 | 2.1.198 · 8771 | `` Fixed excessive background classifier requests when sandboxed processes repeatedly accessed the same network host `` | 功能与兼容 |  |
| CC-198-86d4af5f72 B1815 | 待核对 | 共享 | 2.1.198 · 8770 | `` Fixed brief network drops mid-response aborting the turn — transient errors like ECONNRESET now retry with backoff instead of failing `` | 功能与兼容 |  |
| CC-181-daf2f6fa74 B1655 | 待核对 | 共享 | 2.1.181 · 9010 | `` Fixed `/stats` "Most active day" and daily token chart dates showing one day early in UTC-negative timezones `` | 功能与兼容 |  |
| CC-181-fc8ea5dc44 B1643 | 待核对 | 共享 | 2.1.181 · 8998 | `` Fixed the API retry indicator ("Retrying in 0s · attempt N/10") staying on screen after the retry succeeded `` | 功能与兼容 |  |
| CC-181-6f2f13f274 B1633 | 待核对 | Mac | 2.1.181 · 8988 | `` Fixed `open`, `osascript`, and browser-based auth flows failing with error -600 on macOS by adding the Apple Events entitlement `` | 功能与兼容 |  |
| CC-160-946024dad3 B1387 | 待核对 | 共享 | 2.1.160 · 9313 | `` Fixed model-not-found errors suggesting `--model` when running via the SDK or other hosts where the CLI flag doesn't apply `` | 功能与兼容 |  |
| CC-160-c48712275b B1386 | 待核对 | 共享 | 2.1.160 · 9312 | `` Fixed `/effort ultracode` incorrectly blaming the dynamic workflows setting when the model cannot run xhigh; ultracode is no longer offered on models that do not support it `` | 功能与兼容 |  |
| CC-160-46b847dbb8 B1385 | 待核对 | 共享 | 2.1.160 · 9311 | `` Fixed the auto mode unavailability message on third-party providers (Bedrock/Vertex/Foundry) to point to the `CLAUDE_CODE_ENABLE_AUTO_MODE` opt-in instead of incorrectly blaming the model `` | 功能与兼容 |  |
| CC-156-cd1bb226d1 B1334 | 待核对 | 共享 | 2.1.156 · 9369 | `` Fixed an issue when using Opus 4.8 where thinking blocks were modified, leading to API errors. `` | 功能与兼容 |  |
| CC-147-3ae495d188 B1193 | 待核对 | 共享 | 2.1.147 · 9564 | `` Fixed stripped images prompting the model to repeatedly re-read media that was no longer present `` | 功能与兼容 |  |
| CC-147-5c3df77781 B1176 | 待核对 | 共享 | 2.1.147 · 9547 | `` Fixed `/effort` opening with the slider on the wrong level — it now starts at your current effort `` | 功能与兼容 |  |
| CC-147-759872b7c5 B1168 | 待核对 | 共享 | 2.1.147 · 9539 | `` Fixed unknown slash commands silently doing nothing in headless/SDK mode — they now show an error message `` | 功能与兼容 |  |
| CC-143-1f55e483f7 B1076 | 待核对 | 共享 | 2.1.143 · 9662 | `` Fixed 5xx error messages pointing at status.claude.com instead of naming the configured gateway or cloud provider `` | 功能与兼容 |  |
| CC-141-01d7d379b3 B1011 | 待核对 | 共享 | 2.1.141 · 9745 | `` Fixed welcome banner showing "API Usage Billing" on Bedrock, Vertex, Foundry, and other third-party providers — now shows the provider name `` | 功能与兼容 |  |
| CC-141-ea9ae31e36 B989 | 待核对 | 共享 | 2.1.141 · 9723 | `` Fixed background jobs on a custom `ANTHROPIC_BASE_URL` gateway not getting auto-named — the namer now uses the main model when no Haiku model is configured `` | 功能与兼容 |  |
| CC-140-baaa35a3e3 B966 | 待核对 | 共享 | 2.1.140 · 9777 | `` Fixed remote managed settings not retrying on 401 — now retries once with a force-refreshed token `` | 功能与兼容 |  |
| CC-136-0307a75119 B861 | 待核对 | 共享 | 2.1.136 · 9853 | `` Fixed an API error (400) when extended thinking emitted a redacted thinking block after a tool call `` | 功能与兼容 |  |
| CC-133-92d7088e66 B850 | 待核对 | 共享 | 2.1.133 · 9914 | `` Fixed Read/Write/Edit being denied on mapped network drives passed via `--add-dir` / SDK `additionalDirectories` `` | 功能与兼容 |  |
| CC-132-7c5a05f4ae B828 | 待核对 | 共享 | 2.1.132 · 9940 | `` Fixed `/status` showing the wrong default model for some users `` | 功能与兼容 |  |
| CC-129-b65cd5c7f1 B792 | 待核对 | 共享 | 2.1.129 · 9969 | `` Fixed API errors with unrecognized 400 status codes showing raw JSON instead of the underlying error message `` | 功能与兼容 |  |
| CC-128-cb19ac7734 B769 | 待核对 | 共享 | 2.1.128 · 10013 | `` Fixed banner showing "with X effort" on models that don't support effort `` | 功能与兼容 |  |
| CC-126-2570c105d8 B728 | 待核对 | 共享 | 2.1.126 · 10044 | `` Fixed API retry countdown sticking at "0s" instead of counting down between attempts `` | 功能与兼容 |  |
| CC-121-1bb3745a7e B686 | 待核对 | 共享 | 2.1.121 · 10120 | `` Fixed `NO_PROXY` not being respected for all HTTP clients when set via `managed-settings.json` under the native build `` | 功能与兼容 |  |
| CC-119-a5fe079a7a B628 | 待核对 | 共享 | 2.1.119 · 10202 | `` Fixed SDK/bridge `read_file` not correctly enforcing size cap on growing files `` | 功能与兼容 |  |
| CC-118-6e083669c5 B568 | 待核对 | 共享 | 2.1.118 · 10229 | `` Fixed OAuth token refresh failing when the server revokes a token before its local expiry time `` | 功能与兼容 |  |
| CC-117-b676919660 B540 | 待核对 | 共享 | 2.1.117 · 10266 | `` Fixed `NO_PROXY` not being respected for remote API requests when running under Bun `` | 功能与兼容 |  |
| CC-113-65cb65d5fb B480 | 待核对 | 共享 | 2.1.113 · 10333 | `` Fixed `/effort auto` confirmation — now says "Effort level set to max" to match the status bar label `` | 功能与兼容 |  |
| CC-108-b8c5897d1e B385 | 待核对 | 共享 | 2.1.108 · 10455 | `` Fixed diacritical marks (accents, umlauts, cedillas) being dropped from responses when the `language` setting is configured `` | 功能与兼容 |  |
| CC-105-cdfb17795b B339 | 待核对 | 共享 | 2.1.105 · 10477 | `` Fixed images attached to queued messages (sent while Claude is working) being dropped `` | 功能与兼容 |  |
| CC-98-3a41ec190f B261 | 待核对 | 共享 | 2.1.98 · 10584 | `` Fixed `/effort max` being denied for unknown or future model IDs `` | 功能与兼容 |  |
| CC-97-3802505a5b B232 | 待核对 | Mac | 2.1.97 至 2.1.98 · 10648, 10596 | `` Fixed `sandbox.network.allowMachLookup` not taking effect on macOS `` | 功能与兼容 |  |
| CC-92-744021e4f2 B158 | 待核对 | 共享 | 2.1.92 · 10702 | `` Fixed tool input validation failures when streaming emits array/object fields as JSON-encoded strings `` | 功能与兼容 |  |
| CC-89-b2b81b8e20 B90 | 待核对 | 共享 | 2.1.89 · 10780 | `` Fixed misleading "Rate limit reached" message when the API returned an entitlement error — now shows the actual error with actionable hints `` | 功能与兼容 |  |
| CC-301-bb4eebc282 B5695 | 待核对 | 共享 | 2.1.301 · 4342 | `` Fixed the "new task? /clear to save tokens" hint coming back right after you interrupt a response `` | 交互呈现 |  |
| CC-299-d35d52b0b9 B5480 | 待核对 | 共享 | 2.1.299 · 4527 | `` Fixed the image coordinate hint being missing or slightly off for large near-square images on newer models `` | 交互呈现 |  |
| CC-269-240d5e6cd5 B3541 | 待核对 | 共享 | 2.1.269 · 6784 | `` Fixed CMYK JPEG images failing to attach with "cannot decode"; they are now converted and resized like other JPEGs `` | 交互呈现 |  |
| CC-199-06c93b78aa B1841 | 待核对 | 共享 | 2.1.199 · 8736 | `` Fixed SSL certificate errors (TLS-inspecting proxies, missing `NODE_EXTRA_CA_CERTS`, expired certs) burning retries before showing actionable guidance — they now fail immediately with the fix hint `` | 交互呈现 |  |
| CC-122-7decad9ab9 B707 | 待核对 | 共享 | 2.1.122 · 10081 | `` Fixed images sent to newer models being resized to 2576px per side instead of the correct 2000px maximum `` | 交互呈现 |  |
| CC-319-4e355907b6 B6432 | 待核对 | Linux | 2.1.319 · 3341 | `` Fixed a case where Claude Code listed every project file at start on Linux for projects on a network file system (NFS, SMB, Lustre and similar) `` | 功能与兼容 |  |
| CC-309-c188358302 B5920 | 待核对 | Linux | 2.1.309 · 4003 | `` Fixed Read reporting "File does not exist" for PDF page ranges in Linux sandboxes that share the parent's `/proc` `` | 功能与兼容 |  |

<a id="pending-4"></a>
### 上下文与内存（23）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-334-6c4b3fe8e7 B8624 | 待核对 | 共享 | 2.1.334 · 1000 | `` Fixed `/memory` naming `~/.claude/CLAUDE.md` when `CLAUDE_CONFIG_DIR` points elsewhere (anthropics/claude-code#113013) `` | 功能与兼容 |  |
| CC-333-bc42aece6b B8395 | 待核对 | 共享 | 2.1.333 · 1323 | `` Fixed high memory use when several very large images were read at the same time `` | 功能与兼容 |  |
| CC-329-9963256f6c B7819 | 待核对 | 共享 | 2.1.329 · 2001 | `` Fixed a screen update sometimes being skipped when memory is low `` | 功能与兼容 |  |
| CC-326-7afad0c9f9 B7215 | 待核对 | 共享 | 2.1.326 · 2532 | `` Fixed `/memory` opening a read-only file with no warning that changes may not save `` | 功能与兼容 |  |
| CC-326-ed20e45e9d B7112 | 待核对 | 共享 | 2.1.326 · 2429 | `` Fixed compaction on Bedrock, Vertex and Foundry, and with telemetry turned off, sometimes replying to one of your messages instead of summarizing, or leaving Claude's last reply out of the summary `` | 功能与兼容 |  |
| CC-321-63ee042679 B6560 | 待核对 | 共享 | 2.1.321 · 3208 | `` Fixed context usage estimates overcounting tool definitions when exact token counts are unavailable `` | 功能与兼容 |  |
| CC-314-748b6148c6 B6142 | 待核对 | 共享 | 2.1.314 · 3739 | `` Fixed model IDs spelled with a dot behind an LLM gateway, such as `claude-opus-4.8`, being treated as an older model with the wrong context window, output limit, effort, thinking mode and cost `` | 功能与兼容 |  |
| CC-312-d35dca3ed5 B6083 | 待核对 | 共享 | 2.1.312 · 3830 | `` Fixed the `/model` and `/effort` cache warning saying the re-read waits for your next message; a change made while Claude is working can trigger it sooner `` | 功能与兼容 |  |
| CC-307-e8854c350d B5871 | 待核对 | 共享 | 2.1.307 · 4081 | `` Fixed some "Autocompact is thrashing" errors in turns that read many PDF pages, images or other large tool results `` | 功能与兼容 |  |
| CC-305-cc7a3fe0a1 B5834 | 待核对 | 共享 | 2.1.305 · 4127 | `` Fixed `/effort` and `/autocompact` settings not applying when the model name differed from a `modelOverrides` value by letter case or a `[1m]` tag `` | 功能与兼容 |  |
| CC-299-8a134cb22f B5440 | 待核对 | 共享 | 2.1.299 · 4487 | `` Fixed memory growing without bound when debug output goes to stderr and the parent process stops reading it `` | 功能与兼容 |  |
| CC-293-e27e17b115 B5168 | 待核对 | 共享 | 2.1.293 · 4888 | `` Fixed Claude sometimes treating its own last actions before a context compaction as done after it, and retracting or redoing finished work `` | 功能与兼容 |  |
| CC-281-774b5442fb B4180 | 待核对 | 共享 | 2.1.281 · 6077 | `` Fixed `/heapdump` summary saying most memory is native when it is in the JS heap snapshot `` | 功能与兼容 |  |
| CC-281-eff53266ed B4115 | 待核对 | 共享 | 2.1.281 · 6012 | `` Fixed tool calls failing with "Failed to get memory usage", or being reported as failed after they ran, when Claude Code cannot read its own memory usage, for example when it has run out of file descriptors `` | 功能与兼容 |  |
| CC-280-2bc0a13708 B4017 | 待核对 | 共享 | 2.1.280 · 6194 | `` Fixed Home and End doing nothing in the `/config` settings list and in selection lists such as `/model`, `/memory` and permission prompts `` | 功能与兼容 |  |
| CC-277-b80e25e0f2 B3941 | 待核对 | 共享 | 2.1.277 · 6320 | `` Fixed failed auto-updates leaving large staged downloads behind in `~/.cache/claude/staging` `` | 功能与兼容 |  |
| CC-274-dce559fc33 B3786 | 待核对 | 共享 | 2.1.274 · 6528 | `` Fixed background commands being stopped after 30 idle minutes on machines under mild memory pressure; they're now stopped only when memory is critically low, and the debug log says why `` | 功能与兼容 |  |
| CC-178-2600255535 B1603 | 待核对 | 共享 | 2.1.178 · 9045 | `` Fixed compaction not honoring `--fallback-model`: compaction now falls back to the configured fallback model chain on overload or model-availability errors `` | 功能与兼容 |  |
| CC-154-db6938e912 B1313 | 待核对 | 共享 | 2.1.154 · 9396 | `` Fixed background-agent completion notifications triggering premature "out of context" behavior on some 1M-context models `` | 功能与兼容 |  |
| CC-129-9f657db9a0 B804 | 待核对 | 共享 | 2.1.129 · 9981 | `` Fixed cache-miss warning appearing spuriously after `/clear` or compaction when changing `/effort` or `/model` `` | 功能与兼容 |  |
| CC-110-353e4cd5f3 B417 | 待核对 | 共享 | 2.1.110 · 10422 | `` Fixed potential excessive memory allocation when piped (non-TTY) Ink output contains a single very wide line `` | 功能与兼容 |  |
| CC-89-cae35e78a8 B86 | 待核对 | 共享 | 2.1.89 · 10776 | `` Fixed autocompact thrash loop — now detects when context refills to the limit immediately after compacting three times in a row and stops with an actionable error instead of burning API calls `` | 功能与兼容 |  |
| CC-333-0b4ab861b1 B8342 | 待核对 | Linux | 2.1.333 · 1269 | `` Fixed memory growing by gigabytes and CPU staying at 100% on Linux while a build or other command creates and removes many files in the repository `` | 功能与兼容 |  |

<a id="pending-5"></a>
### Shell 与进程（17）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-323-7aee693345 B6725 | 待核对 | zsh | 2.1.323 · 2953 | `` Fixed a case where a Bash command ran without a permission prompt for zsh users with certain non-default shell options set `` | 功能与兼容 |  |
| CC-321-74409869b2 B6603 | 待核对 | zsh | 2.1.321 · 3251 | `` Fixed Bash commands coming back empty for zsh users whose `.zshrc` sets `KSH_OPTION_PRINT` `` | 功能与兼容 |  |
| CC-311-30fedac2c0 B6002 | 待核对 | zsh | 2.1.311 · 3877 | `` Fixed the environment block naming a shell commands don't run in, such as fish when the Bash tool uses zsh `` | 功能与兼容 |  |
| CC-309-4ef96773fa B5904 | 待核对 | Mac+Linux | 2.1.309 · 3987 | `` Fixed sandboxed Bash commands on macOS and Linux running the shell's startup files outside the sandbox before each command `` | 功能与兼容 |  |
| CC-304-a0ab4753b7 B5781 | 待核对 | Mac+Linux | 2.1.304 · 4188 | `` Fixed unsandboxed Bash commands in Claude Desktop Code tab sessions on macOS and Linux not seeing environment variables exported in shell startup files such as ~/.zshrc `` | 功能与兼容 |  |
| CC-252-9b58efc18e B3066 | 待核对 | Mac | 2.1.252 · 7374 | `` Fixed Bash commands failing with "task output swap refused (tasks dir moved or linked)" on some Macs `` | 功能与兼容 |  |
| CC-174-cf6d3d3910 B1558 | 待核对 | Mac+Linux | 2.1.174 · 9092 | `` Fixed a 1-2 second pause when exiting Claude Code shortly after a shell command was interrupted or killed on macOS and Linux `` | 功能与兼容 |  |
| CC-345-5d3ae04045 B9461 | 待核对 | Linux | 2.1.345 · 134 | `` Fixed `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` on Linux stopping Bash from loading `~/.profile` `` | 功能与兼容 |  |
| CC-333-d86e9a0a40 B8414 | 待核对 | Linux | 2.1.333 · 1342 | `` Fixed Bash edit diffs on Linux missing changes in a folder that a command removed and re-created `` | 功能与兼容 |  |
| CC-330-945a73ff94 B7889 | 待核对 | Linux | 2.1.330 · 1796 | `` Linux: Fixed Bash commands waiting seconds and showing no file diff for the rest of a session in slow repositories with large ignored folders such as `node_modules` `` | 功能与兼容 |  |
| CC-328-96760394df B7686 | 待核对 | Linux | 2.1.328 · 2145 | `` Fixed the Bash sandbox on Linux renaming `.git/HEAD` after each command when the branch name is not valid UTF-8 `` | 功能与兼容 |  |
| CC-327-ce27c937f5 B7464 | 待核对 | Linux | 2.1.327 · 2238 | `` Fixed Claude Code on Linux sometimes returning to the shell while restarting itself at startup, such as after the first sign-in to a Claude apps gateway or when turning on Code Mode `` | 功能与兼容 |  |
| CC-290-3a4aac0562 B5032 | 待核对 | Linux | 2.1.290 · 5167 | `` Fixed `/loop` and other recurring session-only scheduled tasks running an extra time after a sandboxed Bash command on Linux or after `.claude/scheduled_tasks.json` was deleted `` | 功能与兼容 |  |
| CC-290-c3f359fa88 B5030 | 待核对 | Linux | 2.1.290 · 5165 | `` Fixed sandboxed Bash commands on Linux running `ConfigChange` hooks and reloading settings mid-command when `.claude/settings.json` or `.claude/settings.local.json` does not exist `` | 功能与兼容 |  |
| CC-287-0c59d2d663 B4735 | 待核对 | Linux | 2.1.287 · 5397 | `` Fixed sandboxed Bash commands on Linux inheriting an open handle on the Claude Code executable `` | 功能与兼容 |  |
| CC-275-7fdf755567 B3845 | 待核对 | Linux | 2.1.275 · 6400 | `` Fixed sandboxed Bash commands on Linux reporting exit code 0 for failed commands when the shell is zsh `` | 功能与兼容 |  |
| CC-214-cffa4299fc B2189 | 待核对 | Linux | 2.1.214 · 8348 | `` Fixed Bash tool killing the Claude session when a `pkill -f` pattern accidentally matched the CLI's own process (Linux) `` | 功能与兼容 |  |

<a id="pending-6"></a>
### 文件与搜索（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-91ef4038f7 B9459 | 待核对 | Mac | 2.1.345 · 132 | `` Fixed macOS asking for access to your folders for no clear reason when you start Claude Code in your home folder `` | 功能与兼容 |  |
| CC-179-0c20938adf B1614 | 待核对 | Linux | 2.1.179 · 9020 | `` Fixed a sandbox `denyRead`/`allowRead` glob over a large directory tree making the Bash tool description enormous and the session unusable on Linux `` | 功能与兼容 |  |

<a id="pending-7"></a>
### 权限与安全（4）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-0c792a4a5d B9551 | 待核对 | Mac | 2.1.346 · 48 | `` macOS: Fixed `sysctl` failing in the sandbox for values that the sandbox allows, such as `hw.ncpu`; ones that it refuses are now left out of the output with no error `` | 功能与兼容 |  |
| CC-335-9030f35d4f B8772 | 待核对 | Mac | 2.1.335 · 828 | `` Fixed "nice(5) failed: operation not permitted" printed for each background job of a zsh command in the macOS sandbox `` | 功能与兼容 |  |
| CC-345-309d846823 B9460 | 待核对 | Linux | 2.1.345 · 133 | `` Fixed sandboxed commands sometimes not starting on Linux when a folder they can't write to is inside one they can't read (anthropics/claude-code#111621) `` | 功能与兼容 |  |
| CC-329-9e0fbe69eb B7777 | 待核对 | Linux | 2.1.329 · 1959 | `` Fixed `/sandbox` on Linux listing `allowUnixSockets` entries as allowed: they don't open those sockets there, and `/sandbox` now says so `` | 功能与兼容 |  |

<a id="pending-8"></a>
### 配置与项目说明（3）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-290-e0c4310871 B4935 | 待核对 | Mac+Linux | 2.1.290 · 5070 | `` Fixed the `plansDirectory` setting's project-root check for paths that contain a backslash on macOS and Linux `` | 功能与兼容 |  |
| CC-259-5acddc6d92 B3198 | 待核对 | Mac | 2.1.259 · 7244 | `` Fixed managed settings silently going unenforced when the managed-settings file, a drop-in, the MDM plist, or the HKLM value cannot be parsed: Claude Code now refuses to start and names the source `` | 功能与兼容 |  |
| CC-206-fc075f20c9 B1982 | 待核对 | Mac | 2.1.206 · 8611 | `` Fixed `/doctor`'s update check to compare Homebrew installs against their cask's channel instead of the settings channel `` | 功能与兼容 |  |

<a id="pending-9"></a>
### Git 与工作树（9）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-335-9f3113f00d B8803 | 待核对 | Mac | 2.1.335 · 859 | `` Fixed sandboxed `git` on macOS failing on every HTTPS host when a certificate in `NODE_EXTRA_CA_CERTS` has blank lines in it `` | 功能与兼容 |  |
| CC-334-510b1599b0 B8579 | 待核对 | Mac | 2.1.334 · 954 | `` macOS: Fixed `git` failing certificate checks in sandboxed commands when a corporate CA is trusted through the keychain or `NODE_EXTRA_CA_CERTS` `` | 功能与兼容 |  |
| CC-309-15a4378425 B5912 | 待核对 | zsh | 2.1.309 · 3995 | `` Fixed worktree-isolated sessions on zsh accepting some arithmetic commands that the isolation guard should refuse `` | 功能与兼容 |  |
| CC-290-5e9e934d63 B5031 | 待核对 | Mac+Linux | 2.1.290 · 5166 | `` Fixed errors reading "Premature close" instead of naming the missing program when a tool Claude Code runs, such as git or gh, is not installed (macOS, Linux) `` | 功能与兼容 |  |
| CC-260-740e62c9ea B3222 | 待核对 | Mac | 2.1.260 · 7163 | `` Fixed `permissions.blockReadsOutsideWorkingDirectories` on macOS hiding the user's git config from sandboxed git and hiding a worktree-isolated sub-agent's own checkout `` | 功能与兼容 |  |
| CC-333-9445d6a987 B8417 | 待核对 | Linux | 2.1.333 · 1345 | `` Fixed a doubled pause after sandboxed commands on Linux in large git repositories `` | 功能与兼容 |  |
| CC-326-8dba88c6e7 B7087 | 待核对 | Linux | 2.1.326 · 2403 | `` Fixed empty placeholder files, including `.git/config.lock`, sometimes being left in the project on Linux when Claude Code was stopped during a sandboxed command `` | 交互呈现 |  |
| CC-323-268495e749 B6829 | 待核对 | Linux | 2.1.323 · 3057 | `` Fixed read-only git commands needing approval, or being refused under `claude -p`, when `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` is set on Linux `` | 功能与兼容 |  |
| CC-239-e3bd282134 B2767 | 待核对 | Linux | 2.1.239 · 7721 | `` Fixed the Linux sandbox making a nonexistent `.git/config.worktree` unreadable, which broke every sandboxed git command in repos with `extensions.worktreeConfig` set `` | 功能与兼容 |  |

<a id="pending-13"></a>
### 终端界面（14）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-333-c2c1936ded B8426 | 待核对 | Mac | 2.1.333 · 1354 | `` Fixed ctrl+r history search missing text with decomposed accents, kana or Hangul, such as macOS file names `` | 功能与兼容 |  |
| CC-332-e687b09fb5 B8183 | 待核对 | Mac | 2.1.332 · 1527 | `` Fixed Esc not stopping computer use between actions on macOS when Claude Code's window or an app you allowed is in front; an Esc meant for that app's popup now stops computer use instead `` | 功能与兼容 |  |
| CC-309-fdd9b2ace4 B5945 | 待核对 | Mac | 2.1.309 · 4028 | `` macOS: Fixed the "Install Command Line Developer Tools" dialog opening each time Claude Code starts on a Mac without Xcode or the Command Line Tools `` | 功能与兼容 |  |
| CC-290-09c1ebd59b B5027 | 待核对 | Mac | 2.1.290 · 5162 | `` Fixed a large paste expanded in place being sent to the model as typed text after the next keystroke when it held accents stored as separate characters, as macOS file names do `` | 功能与兼容 |  |
| CC-339-b83e06b248 B9196 | 待核对 | Mac+Linux | 2.1.339 · 399 | `` Fixed the external editor not opening on macOS and Linux when `$EDITOR` or `$VISUAL` contains quotes `` | 交互呈现 |  |
| CC-337-f7b4eea16f B9097 | 待核对 | Mac | 2.1.337 · 546 | `` Fixed computer use on a Mac selecting all the text instead of pasting, copying or saving when a Korean, Russian or similar keyboard is on `` | 交互呈现 |  |
| CC-335-c7417f75c8 B8812 | 待核对 | Mac | 2.1.335 · 868 | `` Fixed computer use on macOS leaving your terminal behind the app Claude was using after a turn, if your terminal was in front when Claude started `` | 交互呈现 |  |
| CC-326-06c4515783 B7206 | 待核对 | Mac | 2.1.326 · 2523 | `` Fixed Shift+Enter or Option+Enter pressed right after a paste sending the prompt instead of adding a new line `` | 交互呈现 |  |
| CC-290-6c29a14641 B5007 | 待核对 | Mac | 2.1.290 · 5142 | `` Fixed automatic compaction giving up with "Prompt is too long" when a Mac went to sleep while it was running `` | 交互呈现 |  |
| CC-239-1d023dabbf B2772 | 待核对 | Mac | 2.1.239 · 7726 | `` Fixed Ctrl+W, Ctrl+U, Ctrl+K, Option+Backspace, Option+D and vim `df`/`dt` leaving a broken `[Pasted text #N]` placeholder when the cursor was inside it `` | 交互呈现 |  |
| CC-113-c3dc10eb5f B474 | 待核对 | Mac | 2.1.113 · 10327 | `` Fixed Cmd-backspace / `Ctrl+U` to once again delete from the cursor to the start of the line `` | 交互呈现 |  |
| CC-97-05af22c3dc B227 | 待核对 | Mac | 2.1.97 · 10643 | `` Fixed Shift+Enter and Alt/Cmd+arrow shortcuts not working in Warp with `NO_FLICKER` mode `` | 交互呈现 |  |
| CC-224-557af4dd94 B2434 | 待核对 | Linux | 2.1.224 · 8085 | `` Fixed copy-on-select on Wayland sometimes not reaching the clipboard; the two selection writes no longer race `` | 功能与兼容 |  |
| CC-181-db014ed17a B1656 | 待核对 | Linux | 2.1.181 · 9011 | `` Fixed `/copy` and copy-on-select on Linux not detecting a clipboard utility installed after Claude Code started `` | 功能与兼容 |  |

<a id="pending-14"></a>
### 启动与其他运行时（7）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-341-8e088a7f29 B9358 | 待核对 | Mac | 2.1.341 · 220 | `` Fixed failed Xcode, Swift and Android Gradle test runs not being marked as failed when their output was piped through another command `` | 功能与兼容 |  |
| CC-337-3ed11deca4 B9072 | 待核对 | Mac | 2.1.337 · 521 | `` Fixed computer use on macOS failing to type multi-line text that ends in a newline `` | 功能与兼容 |  |
| CC-335-a73b38d285 B8805 | 待核对 | Mac | 2.1.335 · 861 | `` Fixed computer use on macOS refusing "Try again" after you grant Accessibility, until Claude Code restarted `` | 功能与兼容 |  |
| CC-258-6701f3aad2 B3174 | 待核对 | Mac | 2.1.258 · 7262 | `` Fixed Claude Code failing to launch on macOS 12 (Monterey), a regression introduced in 2.1.255 `` | 功能与兼容 |  |
| CC-98-2c9ed63895 B255 | 待核对 | Mac | 2.1.98 · 10569 | `` Fixed macOS text replacements deleting the trigger word instead of inserting the substitution `` | 功能与兼容 |  |
| CC-92-4312fc929d B162 | 待核对 | Mac | 2.1.92 · 10706 | `` Fixed Homebrew install update prompts to use the cask's release channel (`claude-code` → stable, `claude-code@latest` → latest) `` | 功能与兼容 |  |
| CC-89-f36b0ca78d B82 | 待核对 | Mac | 2.1.89 · 10772 | `` Fixed `claude-cli://` deep links not opening on macOS `` | 功能与兼容 |  |

<a id="later"></a>
## 暂缓（501）

原状态为「待迁移（第二批）」。保留重新评估条件，当前不排期。

<a id="later-0"></a>
### MCP（42）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-336-bb881091ff [B8895](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 642 | `` Fixed `/plugin` showing no error when a plugin's MCP servers file can't be loaded (for example, one saved with a byte-order mark) or one of its server entries is invalid `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-334-b008c607c4 [B8609](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 984 | `` Fixed Code Mode freezing the terminal while checking a script's `rm` of many files, refusing a hook-allowed MCP skill, and showing an MCP call as called after you pressed Esc at its permission prompt `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-333-b390471ff1 [B8421](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1349 | `` Fixed high memory use in Code Mode when its code made many calls with large MCP results or command output, while it ran and after it ended `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-332-386e38ef86 [B8214](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1561 | `` Fixed `/mcp reconnect all` and `/mcp disable all` counting a built-in server that isn't turned on for the account `` | /mcp 未注册。批量操作需补命令入口并按服务范围测试，保留底层连接问题另查。 |  |
| CC-331-4b4c510f55 [B8040](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1670 | `` Fixed a Workflow agent's background shells and MCP servers sometimes being left running after it handed back its report `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-330-00437c2e44 [B7940](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1849 | `` Fixed a running MCP task being reported as stopped when you move a session to the background; the background session can now follow the task, but not if its server uses stdio or sets headers `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-330-df9892f972 [B7919](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1826 | `` Fixed `/mcp` listing plugin servers as built-in: they now stand under "Plugin MCPs", `--mcp-config` and built-in servers under "Other MCPs", and a server's page names its plugin `` | /mcp 未注册。终端管理页的焦点、列表与状态交互待补。桌面 App 管理单独核验。 |  |
| CC-330-f3b915ab50 [B7904](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1811 | `` Fixed Code Mode ignoring an MCP tool's request to end the turn from a script in auto and bypass permissions modes `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-696cdddbaa [B7805](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1987 | `` Fixed Code Mode ignoring an MCP tool's request to end the turn when the tool was called from a script that Claude waits for `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-79bf7938e5 [B7803](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1985 | `` Fixed Code Mode scripts receiving a "moved to the background" message as data from most MCP calls over two minutes: the script now waits up to ten minutes, then gets an error `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-e799dad765 [B7802](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1984 | `` Fixed Code Mode stopping a script at its ten-minute limit while an MCP form, an MCP link prompt or a prompt that always asks was waiting for an answer `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-efeba7dd9d [B7630](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2089 | `` Fixed Code Mode scripts in auto and bypass-permissions modes failing to call an MCP server that had connected while the previous script was running `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-327-dfb2f1f3f7 [B7521](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2299 | `` Fixed the MCP tool list in `/mcp` and `/plugin` losing your place when going back from a tool `` | /mcp 未注册。终端管理页的焦点、列表与状态交互待补。桌面 App 管理单独核验。 |  |
| CC-326-0f3c17daed [B7147](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2464 | `` Fixed `/mcp` not showing why a local (stdio) MCP server failed to start `` | /mcp 未注册。命令页的工具数量和错误详情待补，底层协议错误另验。 |  |
| CC-323-7b3ddcd9fc [B6755](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2983 | `` Fixed SDK sessions giving an MCP server named by `--allowedTools` or an `mcp_tool` hook less than 2s before the first turn when settings lowered `CLAUDE_CODE_MCP_STARTUP_WAIT_MS` after start-up `` | MCP 首轮等待配置，区分指定服务和一般启动。未检出 CLAUDE_CODE_MCP_STARTUP_WAIT_MS  入口。 |  |
| CC-323-336910e494 [B6749](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2977 | `` Fixed `/mcp` and `/plugins` opening an MCP server's page with the cursor on "Disable" when the server needs authentication but still holds its sign-in; the page now offers "Reconnect" and opens on it `` | /mcp 未注册。终端管理页的焦点、列表与状态交互待补。桌面 App 管理单独核验。 |  |
| CC-323-0f263d4294 [B6747](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2975 | `` Fixed `claude --bg --safe-mode` sessions stopping at startup to ask about project MCP servers that safe mode never starts `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-311-ba66490042 [B6030](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3905 | `` Fixed a `--plugin-dir` folder of plugins loading as one plugin when an empty `.mcp.json` was at its top `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-302-53f3d53e7e [B5729](第一百七十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.302 · 4259 | `` Fixed Claude in the desktop app pointing you to claude.ai settings or `/mcp` to authorize or reconnect an MCP server where that option isn't available `` | 授权提示涉及 MCP 连接恢复，待核对 Moss 本地和远端不同的重新认证入口再改文案。 |  |
| CC-299-49ba549f95 [B5521](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4568 | `` Fixed `claude mcp add <name> -- <command> --background` being started as a background session `` | 依赖未启用的后台会话服务。后台命令分派、参数与帮助。 |  |
| CC-286-baf24e5151 [B4645](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.286 · 5491 | `` Fixed `/usage` not crediting an MCP server for a tool call made while that server was still connecting or had only just connected, such as right after a restart `` | /usage 未注册。本地分摊与提示待设计，已有成本命令不代表按来源归因。 |  |
| CC-283-e8d3fc2d57 [B4339](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5822 | `` Fixed `claude plugin details` showing 0 MCP servers for plugins that declare their servers in `plugin.json` `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-282-85885883ab [B4288](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5938 | `` Fixed lists with a scrollbar, such as `/skills` and `/mcp`, being two columns narrower outside fullscreen mode, where the scrollbar can never appear `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-281-717e0b0d81 [B4187](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6084 | `` Fixed `/hooks` and `/mcp` detail views printing a long value over the row below it in narrow terminals `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-281-abb6016f66 [B4167](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6064 | `` Fixed Ctrl+C or Ctrl+D pressed twice quitting Claude Code instead of closing the dialog in the remaining dialogs and pickers, such as `/memory`, `/hooks`, `/mcp` (including a server's sign-in screen), `/export`, `/copy`, `/theme`, and `/teleport`'s uncommitted-changes and login prompts (where Esc also quit) `` | 终端列表与对话框按键。第二批在 PTY 复测选择、焦点和退出。 |  |
| CC-281-06b4a60ff8 [B4118](第一百二十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6015 | `` Fixed headless sessions with host-side (SDK) MCP servers stalling on the first message when the host stops responding mid-handshake; remote sessions now wait a few seconds at most `` | 宿主握手中断需与 SDK 超时一起验证首条消息恢复。 |  |
| CC-280-406b8666dd [B4016](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6193 | `` Fixed `/mcp` showing △ in the server list but ⚠ in the detail view for the same server; the list, detail views and `/plugin` now all show ⚠ `` | /mcp 未注册。终端管理页的焦点、列表与状态交互待补。桌面 App 管理单独核验。 |  |
| CC-280-f5a98a47d2 [B4015](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6192 | `` Fixed the search box in `/plugin`, `/skills` and `/mcp` losing its right border in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-251-1894f72245 [B3031](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7417 | `` Fixed `claude mcp add --header` and `claude mcp add-json` help text naming the wrong transports `` | CLI 命令说明和建议。第二批对照帮助输出，确保示例可用、机器可读输出不变。 |  |
| CC-251-e9deacd6f7 [B3023](第一百二十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7409 | `` Fixed SDK and cloud sessions hanging indefinitely when an SDK MCP server's handshake acknowledgment was lost; the wait now times out after 70 seconds and marks only that server failed `` | SDK 初始化依赖传输超时，需丢失确认的宿主夹具。 |  |
| CC-239-c23776a88b [B2745](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7699 | `` Fixed MCP elicitation forms taller than the terminal being clipped in fullscreen mode: the form now fits the window, with hidden fields reachable by scrolling and Accept/Decline always visible `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-222-d23cc0ea5b [B2385](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.222 · 8132 | `` Fixed `/usage` overattributing usage to MCP servers: a server's share now reflects only the requests that actually consumed its tool results, instead of every turn after any call to it `` | /usage 未注册。本地分摊与提示待设计，已有成本命令不代表按来源归因。 |  |
| CC-221-d4d4b0a84d [B2350](第一百二十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.221 · 8160 | `` Fixed a crash when preparing API requests for SDK MCP tools named after built-in object properties such as `constructor` `` | stdio 的 constructor 能调用，宿主 SDK 仍需专用夹具。 |  |
| CC-214-40b9df0b5f [B2205](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8364 | `` Fixed `/install-github-app` and the `/mcp` settings menu being blocked in agent-view sessions — they're now refused only in background sessions with no terminal attached `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-202-adbc625eb6 [B1889](第一百一十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.202 · 8697 | `` Fixed the sign-in URL printed by `claude auth login` and `claude mcp login --no-browser` not being reliably clickable when it wraps over SSH — it is now emitted as a single hyperlink `` | SSH 超链接依赖 MCP 登录命令，官方账号分支不适用。 |  |
| CC-200-e7d2309f96 [B1876](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8727 | `` Fixed `/mcp` server list not tracking focus for screen readers and magnifiers `` | /mcp 未注册。终端管理页的焦点、列表与状态交互待补。桌面 App 管理单独核验。 |  |
| CC-187-2f0ceacf79 [B1716](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.187 · 8897 | `` Fixed remote MCP tool calls that hang with no response for 5 minutes — they now abort with an error instead of blocking indefinitely (override with `CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`) `` | MCP 空闲超时与后台任务控制。未检出 CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT  入口。 |  |
| CC-172-d497607af5 [B1527](第二百零二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9114 | `` Fixed background agents potentially reading another directory's project settings (`.mcp.json` approvals, trust) when dispatched onto a pre-warmed worker `` | 待启用预热派发时复查信任。桌面三项目同名 MCP 的授权、工具和进程隔离符合样本。 |  |
| CC-141-5886328c0e [B1017](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9751 | `` Fixed plugin details pane showing 0 MCP servers for plugins that declare them via `.mcp.json` `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-141-7d0c66c5d5 [B1012](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9746 | `` Fixed `/mcp` server list not keeping the focused server visible in short terminals in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-136-52e2d3e618 [B897](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9889 | `` Fixed `/mcp` server list not scrolling when there are more servers than fit in the terminal `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-136-f15cd21abd [B887](第一百二十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9879 | `` Fixed `/doctor` MCP schema errors not naming the missing field or showing the source file path `` | list 和配置解析可定位来源，doctor 需独立交互验收。 |  |

<a id="later-1"></a>
### 会话与历史（275）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-c50c481c96 [B9540](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 37 | `` Fixed `claude agents` showing a resumed background session twice, and the error for an outdated session not giving the `claude respawn` command that restarts it `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-346-6a841ac1e4 [B9533](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 30 | `` Fixed Claude still starting workflows after you turn Ultracode off in a conversation that was compacted `` | 需接入官方脚本发现、Workflow 工具及配置，再验收该入口。Moss 桌面已有 App 工作流入口。 |  |
| CC-345-119b1e14a5 [B9450](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 123 | `` Fixed long background sessions stalling on the first turn after a restart `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-345-3f03259529 [B9449](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 122 | `` Fixed `/stop` typed in `claude agents` starting a new session; it now tells you to open the session you mean and run `/stop` there `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-341-478e400e47 [B9357](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.341 · 219 | `` Fixed the agents view forgetting your `/model`, `/effort` and `/fast` choices for new sessions after an update `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-341-c131ade982 [B9345](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.341 · 207 | `` Fixed background sessions on macOS losing their sign-in and network access after you log out of your Mac; they now restart the next time you open `claude agents` `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-341-0ddafe0737 [B9344](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.341 · 206 | `` Fixed background sessions sometimes repeating their first prompt or a tool call after a restart `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-339-1df6396497 [B9187](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.339 · 390 | `` Fixed Page Up skipping messages in a fullscreen session reopened after a compaction `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-337-6134a9918f [B9117](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 566 | `` Fixed transcript search in fullscreen mode sometimes reporting a match without scrolling to it `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-337-ff141b1055 [B9095](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 544 | `` Fixed a background session running a turn again after a restart when the turn had been cancelled before Claude's reply began `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-337-e46a4641ad [B9083](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 532 | `` Fixed messages from before a compaction disappearing in fullscreen mode after returning from the agents view, using `/tui` or resuming a session `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-337-c768b4263f [B9069](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.337 · 518 | `` Fixed background sessions attached from Terminal.app triggering a macOS prompt to control Terminal when they send a notification `` | 终端状态栏、标题、通知或首次设置的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-337-7c015ee86f [B9057](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 506 | `` Fixed background sessions being restarted with "Session not responding" when they were only slow to start `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-336-e5eda47908 [B8921](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 668 | `` Fixed opening a session from the agents view changing the terminal title when `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` is set `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-336-89d6517acf [B8912](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.336 · 659 | `` Fixed one cause of background sessions on macOS losing folder access after updates `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-335-572e28f585 [B8807](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.335 · 863 | `` Fixed `/background` leaving its own command in the conversation that the background session continues `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-334-8c5e438eb1 [B8660](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 1041 | `` Fixed a background session's status being undone by a `/clear` or `/cd` saved at the same moment `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-334-f79c75ee61 [B8646](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 1024 | `` Fixed `/insights` failing when a saved session contains a tool call with no name (anthropics/claude-code#101933) `` | /insights 未注册。依赖本地历史洞察报告管线。后续验异常记录、空历史及网关响应。 |  |
| CC-334-92f9013aa7 [B8610](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 986 | `` Fixed some cases of Code Mode scripts overwriting an outside edit of a file after `/compact` `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-334-a123d9db54 [B8571](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 946 | `` Fixed sessions stuck behind a gateway that rewrites API errors: an unknown 400 or 422 is silently resent, then without earlier thinking; `CLAUDE_CODE_DISABLE_REPLAYED_THINKING_PROBE=1` turns it off `` | 网关 400 错误后思考内容回放探测。未检出 CLAUDE_CODE_DISABLE_REPLAYED_THINKING_PROBE  入口。 |  |
| CC-333-a65702d011 [B8433](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1361 | `` Fixed idle background sessions woken by a finished task never being retired, which left their processes running for days `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-333-21e9129906 [B8423](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1351 | `` Fixed Bedrock sessions signed in with `aws login` running `awsAuthRefresh` again or reporting an expired session after a token refresh `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-333-8f20f849cc [B8379](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1306 | `` Fixed memory growing by gigabytes in long sessions with OpenTelemetry content logging on, most of all while the collector is slow or down `` | 后续评估。交互及工具追踪为空实现，涉及父子跨度与耗时。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-333-9ce0fff34d [B8371](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1298 | `` Fixed slow typing in the agents view when listed sessions were started with very long prompts `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-332-e4a19bad9f [B8218](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1565 | `` Fixed resuming a paused workflow in Code Mode waiting for minutes while other background work was running `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-332-cb23cdf51a [B8206](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1552 | `` Fixed Code Mode sessions in the Agent SDK and `claude -p` sometimes losing Claude's last reply on resume after being stopped while a script was running `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-331-b47082557e [B8034](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1663 | `` Fixed Code Mode sessions resumed with `--resume` or `--continue` in another permission mode losing thinking and the prompt cache; one begun in a mode that asks keeps that mode's limits on scripts `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-330-1bb48ad378 [B7910](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1817 | `` Fixed background sessions sometimes waking in their previous permission mode after approving a plan `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-330-d32f5214d0 [B7906](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1813 | `` Fixed Code Mode not restoring a file that a script had read after Esc and `/compact` `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-767fd806ad [B7810](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1992 | `` Fixed key hints in permission prompts, questions, `/model` and `/rewind` ignoring `keybindings.json` `` | 终端键位提示。第二批在默认和重绑环境检查显示与按键一致。 |  |
| CC-329-437e030888 [B7808](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1990 | `` Fixed Code Mode scripts losing access to tools through `tools` in sessions with more than 4,096 tools `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-c7e4ea6894 [B7783](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1965 | `` Fixed sessions started from a pre-warmed process ignoring the `autoCompactWindow` setting in the project's `.claude/settings.json` `` | autoCompactWindow · 缺少子代理及项目压缩窗口配置，待与 Moss 已有模型上下文设置对照。 |  |
| CC-328-efd6f70241 [B7633](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2092 | `` Fixed Claude not being told that a Code Mode script was cut off when the session was resumed from the picker or in a mode that asks for permission `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-1d7c86df94 [B7631](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2090 | `` Fixed Code Mode scripts not running in the background in auto or bypass permissions mode in a session chosen in the `claude --resume` picker `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-326-2f1d740198 [B7277](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2594 | `` Fixed the Ctrl+O transcript hinting Ctrl+B to background a command in fullscreen, where it pages up, and showing no sign that Claude is still working `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-eadbcdcf78 [B7270](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2587 | `` Fixed the `claude --resume` session preview being garbled and not scrolling in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-e5f7bc76dc [B7263](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2580 | `` Fixed a custom status line keeping its old width, folder and session name after a terminal resize, `/cd` or `/rename` (anthropics/claude-code#107291) `` | 自定义终端状态行与脚本输入。桌面没有同一渲染入口，第二批用脚本采样核验。 |  |
| CC-326-5a66184a85 [B7251](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2568 | `` Fixed Program Status Protocol (OSC 7501) terminals showing a finished turn after idle compaction, or no status for background sessions opened with `claude agents`, `claude attach` or `--resume` `` | 原文依赖终端能力协商、OSC 链接、通知、进度或同步输出。Moss 桌面聊天走 React 的状态与链接组件。 |  |
| CC-326-52ece5bf0a [B7226](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2543 | `` Fixed `/resume` search saying "No sessions match" for older sessions that exist, and a typed number opening a session instead of searching `` | 列表结合标题与正文搜索。优化检索时验证旧记录加载和数字查询的选择行为。 |  |
| CC-326-8757c25495 [B7203](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2520 | `` Fixed the screen scrambling after `/tui default` in a long conversation, or when the `tui` setting changed in another window (anthropics/claude-code#94879) `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-bcf3222810 [B7200](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2517 | `` Fixed the fullscreen transcript going blank when searching or jumping far back, and freezing partway through a fast scroll, in long sessions `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-2beac381aa [B7184](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2501 | `` Fixed workflow resume telling Claude every finished agent would be reused after a call failed; Claude is now told how many results were reused and where reuse stopped `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-326-2223529095 [B7096](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2413 | `` Fixed a background session being killed and its request lost when you opened, stopped or removed the older session whose conversation it had resumed `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-325-c28f06c6af [B6986](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2809 | `` Fixed Claude starting work by itself when you resumed a session that ended during a Code Mode script; it now waits for your next prompt `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-325-709b8258e2 [B6947](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2770 | `` Fixed `/insights` saying a report was ready when no session qualified for analysis, and writing two values into its HTML report without escaping them `` | /insights 未注册。依赖本地历史洞察报告管线。后续验异常记录、空历史及网关响应。 |  |
| CC-323-3c0615e416 [B6831](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3059 | `` Fixed the move-to-background key doing nothing in `claude attach` and `claude agents` sessions; to detach with Ctrl+B d, press d within 800 ms of Ctrl+B `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-323-8cf5004506 [B6828](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3056 | `` Fixed `claude agents` showing a status from an earlier turn after a session resumes `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-323-be30c0d84d [B6805](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3033 | `` Fixed `CLAUDE_CODE_TRANSCRIPT_LOCAL_GC` dropping messages from the saved transcript when another process rewrote the file while it was being trimmed `` | 本地记录回收开关。相关丢失场景仅适用于启用回收的路径。未检出 CLAUDE_CODE_TRANSCRIPT_LOCAL_GC  入口。 |  |
| CC-323-baed810891 [B6758](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2986 | `` Fixed temporary files of a session that had changed directory being left behind when the session expired under `cleanupPeriodDays` `` | 跨目录清理需追踪真实会话归属，避免误删。 |  |
| CC-321-5e19efeb0f [B6591](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3239 | `` Fixed screen reader mode turning off when you return to a conversation from agent view `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-319-7171792232 [B6469](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3378 | `` Fixed the agents view appearing to send a reply to a background session waiting on a permission prompt; the reply now stays in the box with a hint to open the session and answer `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-319-3a20ba491f [B6466](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3375 | `` Fixed the OpenTelemetry `claude_code.session.count` metric counting Agent SDK `prewarm()` processes that were never claimed; a pre-started process now counts once, when it is claimed `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-319-42ae82587d [B6457](第二十九批验收/验收记录.md) | 暂缓 | Mac | 2.1.319 · 3366 | `` Fixed Cmd+click not opening links in Ghostty over tmux in sessions opened from the agents view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-318-e72ff5503c [B6349](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.318 · 3482 | `` Fixed `claude -p` and Agent SDK sessions reporting success when an API error cut off a reply while a mod hooked `turn.step` `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-317-eb2d072195 [B6300](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3601 | `` Fixed a background session sometimes losing a just-made change of permission mode when it was upgraded or retired `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-314-fc215616e0 [B6165](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3762 | `` Fixed background sessions that fail to start being reported as a deleted daemon binary when the binary is still on disk `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-314-334c8942e9 [B6164](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3761 | `` Fixed the session name from /rename disappearing while Claude asks for permission or a plan decision, so side-by-side sessions stay identifiable `` | 权限和计划确认使用交互区域。改布局时检查名称可见性，保留原授权流程。 |  |
| CC-314-a7e9533b01 [B6159](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3756 | `` Fixed the fullscreen transcript being left mid-conversation after "Restore conversation" in the rewind menu while scrolled up `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-314-26efc228e4 [B6126](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3723 | `` Fixed the /resume picker showing the text of CLAUDE.md or CLAUDE.local.md as a session's title when the session only ran slash commands `` | 恢复列表有完整记录和片段两种标题提取路径。优化时验证仅执行命令的会话。 |  |
| CC-311-5591e0f053 [B6032](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3907 | `` Fixed status line links staying plain text in background sessions after you open them from a terminal that supports links `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-311-9688c95b82 [B6011](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3886 | `` Fixed `claude respawn <id>` starting the background service before reporting that no background session matches the id `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-311-bc6b98e3c1 [B6010](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3885 | `` Fixed the "background service did not respond" error suggesting the disabled `claude daemon restart`; it now suggests `claude daemon stop --any` and says it ends background sessions `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-311-57c7922139 [B6009](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3884 | `` Fixed a background session that crashed between turns not being restarted while it was attached, pinned, or had a scheduled task or wake-up set `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-305-a9543c4f08 [B5840](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.305 · 4134 | `` Fixed Workflow resume re-running already-completed `pipeline()` and `parallel()` agents instead of serving them from the run's journal `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-304-122b75622f [B5768](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.304 · 4175 | `` Fixed `CLAUDE_CODE_TRANSCRIPT_LOCAL_GC` dropping messages from the saved transcript when the disk filled up while the file was being trimmed `` | 本地记录回收开关。相关丢失场景仅适用于启用回收的路径。未检出 CLAUDE_CODE_TRANSCRIPT_LOCAL_GC  入口。 |  |
| CC-301-eea82d9b38 [B5701](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4348 | `` Fullscreen mode: Fixed `/compact` and auto-compact briefly freezing the UI while the visible transcript is rebuilt `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-301-e6f0fd87ba [B5700](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4347 | `` Fixed a mod's `$.model.fork` returning `nothing-to-fork` when called before the first response of a new Claude Code process had finished, as in `claude -p` runs and cloud sessions `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-300-244723a640 [B5631](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4411 | `` Fixed `claude daemon stop` exiting with no output, and leaving sessions listed as running, when telemetry is turned off `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-300-78685ed711 [B5614](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4394 | `` Fixed a note meant for Claude about mod hot-reloading appearing in the transcript as if you had typed it `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-300-56617df473 [B5597](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4377 | `` Fixed `/autocompact` warning about high token usage when you choose a smaller auto-compact window `` | Moss -p 未识别 /autocompact。手动窗口设置入口待补。已有自动压缩运行逻辑另验。 |  |
| CC-299-6b79cff883 [B5522](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4569 | `` Fixed a prompt or reply of `--bg` or `--background` to a background session being taken for the flag, which could start new sessions over and over instead of delivering it `` | 依赖未启用的后台会话服务。后台命令分派、参数与帮助。 |  |
| CC-299-2e7144599e [B5512](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4559 | `` Fixed background sessions started with `--safe-mode` silently leaving safe mode when the session was woken or restarted `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-299-6acfdca783 [B5496](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4543 | `` Fixed bare mode notices in background sessions telling you to restart without `--bare`, which keeps the mode; they now name `/stop` and `claude --resume`, as safe mode ones do `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-299-6e5c32a22e [B5444](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4491 | `` Fixed `/btw` jumping the transcript to the bottom when asked while scrolled up in fullscreen `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-299-00cf763048 [B5442](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4489 | `` Fixed double-clicking a word in an expanded transcript row in fullscreen mode collapsing the row instead of selecting the word `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-299-42257ced25 [B5434](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4481 | `` Fixed installed mods that kept running in an open session after being turned off remotely; they now unload between turns `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-299-ac33263b25 [B5433](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4480 | `` Fixed the Write and Edit tools creating a mod in a session's mods folder without asking in accept-edits mode when the config directory's path has no `.claude` in it `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-299-aaf1788d67 [B5431](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4478 | `` Fixed a mod that submits a prompt at the end of every turn keeping a headless run going past `--max-turns`, `--max-budget-usd`, an interrupt, or the end of the host's conversation `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-296-29a956d43d [B5387](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4696 | `` Fixed `CLAUDE_CODE_TRANSCRIPT_LOCAL_GC` dropping a message from the saved transcript when its text held a Unicode line or paragraph separator (U+2028, U+2029) `` | 本地记录回收开关。相关丢失场景仅适用于启用回收的路径。未检出 CLAUDE_CODE_TRANSCRIPT_LOCAL_GC  入口。 |  |
| CC-295-b3bd3c8830 [B5309](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.295 · 4830 | `` Fixed macOS background sessions that restart together after an update sometimes running outside the stable app wrapper, so folder-access prompts could reappear `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-295-aa066567ed [B5305](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4826 | `` Fixed Desktop and SDK sessions refusing to switch back to auto mode until restart after `disableAutoMode` was removed from settings `` | disableAutoMode · 无自动模式策略开关，缺会话中途切换及解除锁定的入口。 |  |
| CC-295-88bfa00eed [B5296](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4816 | `` Fixed mod hot-reloading turning off for the whole session when an SDK host closed its enable question before anyone answered; the question is now asked up to three times `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-8e06a7edc1 [B5278](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4797 | `` Fixed the mod hot-reloading question being asked again every turn for the whole session when it is approved without picking an answer `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-f1dfa5d9ac [B5263](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4782 | `` Fixed a background session's `/loop` stopping without notice when its next wakeup came due while the session's process was down; the session now says so and Claude is told `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-295-553d78e3bd [B5256](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4775 | `` Fixed `claude agents` starting a new background service as it exited when both were stopped with a session open (for example at a reboot), which could delay shutdown and restart an interrupted session `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-293-32bac937a9 [B5192](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4912 | `` Fixed the agents view briefly replacing the session list with placeholder rows when the sessions folder could not be read (for example, too many open files) `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-293-1c295e32f1 [B5189](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4909 | `` Fixed `claude agents` offering bypass permissions that background sessions then ignored when consent was saved only in `.claude/settings.local.json` or a `--settings` file; it now asks for consent first, and a session that ignores bypass shows a short notice that stays `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-293-e51dd98f44 [B5177](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4897 | `` Fixed the footer's agents count disappearing after a momentary failure to read the sessions folder (for example, too many open files) `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-292-0738633d21 [B5107](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4964 | `` Fixed a background session's `/loop` silently stopping when the session's process restarted (for example after a crash), because its pending wakeup was lost `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-290-06dc4b65c2 [B5019](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5154 | `` Fixed `--restricted` (and `CLAUDE_CODE_RESTRICTED=1`) sessions opening the cross-session messaging socket `` | 受限会话入口及跨会话消息限制。未检出 CLAUDE_CODE_RESTRICTED  入口。 |  |
| CC-290-2f4bac9338 [B4983](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5118 | `` Fixed agent view's "restart this session fresh" re-sending an earlier message from the session instead of starting with an empty conversation `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-290-d38db449ac [B4982](第二十九批验收/验收记录.md) | 暂缓 | Mac | 2.1.290 · 5117 | `` Fixed `claude agents` failing with "Couldn't restart the background service" and background sessions stopping after a Homebrew upgrade (takes effect from the upgrade after this one) `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-290-393096a291 [B4980](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5115 | `` Fixed slash commands and answers to a multiple-choice question that `claude agents` could not deliver to a running session being saved and sent by themselves the next time it was restarted `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-290-57fe3e151a [B4979](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5114 | `` Fixed replies sent from `claude agents` just after a background session crashed being refused after 2 seconds: they are now retried for up to 12 seconds while the session restarts `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-290-bad2d32fb6 [B4975](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5110 | `` Fixed agent view's `/loop` run count freezing and its countdown disappearing after `/clear`; the count now restarts with the new conversation `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-290-b84b420ab3 [B4974](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5109 | `` Fixed Esc confirming agent view's "Press enter again to restart this session fresh" prompt `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-290-e6e72b0fd0 [B4970](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5105 | `` Fixed `claude agents` saving a slash command it could not deliver to a stopped session and then running it by itself the next time that session restarted `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-290-5b24599006 [B4969](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5104 | `` Fixed Esc after an `n:` or Ctrl+F search in the agents view moving focus to a section header, where Ctrl+X twice would delete every session in the section `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-290-8fd2eba5f3 [B4964](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5099 | `` Fixed repeated Ctrl+X in the agents view deleting the whole next section after the bottom session of a section was deleted `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-290-44a9ca4923 [B4959](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5094 | `` Fixed `claude agents` sessions in manual permission mode asking for approval to read an image pasted into a reply or a new agent's prompt `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-290-0c784f648d [B4957](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5092 | `` Fixed Esc in the agents view confirming "Press enter again to restart this session — it isn't responding"; Esc now just reopens the session `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-289-01c6c64bc7 [B4909](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5263 | `` Fixed a mod's Client region staying failed for the whole session after the terminal threw while drawing it `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-289-3f0fceb377 [B4889](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5243 | `` Fixed installed mods not loading in the first session after an upgrade `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-288-224794b2c0 [B4861](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5329 | `` Fixed the terminal cursor not following the typed text in the fullscreen transcript viewer's search and in `/theme`'s custom color search `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-288-905e40096b [B4832](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5300 | `` Fixed unattended sessions (`CLAUDE_CODE_RETRY_WATCHDOG`) retrying for hours after a very long response stream failed; Claude Code now streams again, and gives up after three timeouts `` | 无人值守重试与等待上限。未检出 CLAUDE_CODE_RETRY_WATCHDOG  入口。 |  |
| CC-287-0ff59164fe [B4732](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5394 | `` Fixed `claude agents` sometimes not showing the permission prompt a background session is waiting on `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-286-a7b85cb161 [B4642](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.286 · 5488 | `` Fixed the session transcript in the zip that `/feedback` saves to disk containing invalid JSON lines after secret redaction `` | /feedback 未注册。本地反馈包导出待提供入口，需验证脱敏后逐行仍为有效 JSON。 |  |
| CC-285-9539b85bad [B4548](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5616 | `` Fixed a reply sent from `claude agents` to a background session waiting on a permission prompt sometimes approving the pending command `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-285-1fa8f9473c [B4522](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5590 | `` Fixed the fullscreen ctrl+o transcript freezing briefly when opened on turns with hundreds of file reads or searches; tool calls still running when the transcript opens now show their results when they finish `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-285-6771d4ef54 [B4519](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5587 | `` Fixed a failed `agent()`, `parallel()` or `pipeline()` call that a workflow script awaits later, or not at all, being treated as an unhandled promise rejection, which could end a background session `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-284-8005b8da0a [B4425](第六十六批验收/验收记录.md) | 暂缓 | Mac+Linux | 2.1.284 · 5721 | `` Fixed fullscreen rendering erasing the terminal output above the session when `[` in transcript mode writes the conversation to scrollback (macOS and Linux) `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-282-fbc3234072 [B4274](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5924 | `` Fixed pasted multi-line text being submitted line by line after the terminal's bracketed paste mode was reset mid-session `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-281-d0ed9cd59c [B4163](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6060 | `` Fixed the session name from /rename disappearing while Claude asks a multiple-choice question, so side-by-side sessions stay identifiable `` | 多选提问会占用终端交互区。改版时复核并排会话中标题可见性与焦点。 |  |
| CC-281-ec1f0eb43d [B4111](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6008 | `` Fixed `CLAUDE_CODE_RETRY_WATCHDOG` sessions failing on the first 5xx or dropped connection after a run of 429/529 waits, and sleeping uncapped and silently on a long `Retry-After` from a 5xx `` | 无人值守重试与等待上限。未检出 CLAUDE_CODE_RETRY_WATCHDOG  入口。 |  |
| CC-275-68756d13d0 [B3856](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6411 | `` Fixed text selected with the mouse in the fullscreen `claude --resume` session picker never reaching the clipboard `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-275-4c7d1d3f80 [B3853](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6408 | `` Fixed background sessions crashing and restarting their worker when a command fed through stdin ran on a machine that had run out of file descriptors `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-274-36ebf77753 [B3753](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.274 · 6495 | `` Fixed an active `/goal` being lost when resuming (`--continue` / `--resume`) a session that had compacted `` | Moss -p 未识别 /goal。待有目标持久化后验收压缩及会话恢复。 |  |
| CC-271-c34d92409c [B3651](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.271 · 6709 | `` Fixed Delete in st and Alt+arrow keys in rxvt-unicode not working in attached background sessions `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-271-1d0f934f1a [B3638](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.271 · 6696 | `` Fixed `/resume` and `/continue` showing only 1-2 sessions in fullscreen mode on short terminals `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-269-84ae67dd40 [B3553](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6796 | `` Fixed `/insights` failing on Bedrock, Vertex, Foundry, and gateway deployments whose account can't reach the default Opus model by using the session model there instead `` | /insights 未注册。依赖本地历史洞察报告管线。后续验异常记录、空历史及网关响应。 |  |
| CC-269-570a70d433 [B3545](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6788 | `` Fixed missing cursor in the permission-rule, auto-mode-rule, add-directory, session-rename and feedback-review text fields when the terminal's native cursor is enabled `` | 适用入口为终端的粘贴、键盘协议、原生光标或集成终端鼠标事件；桌面聊天直接接收浏览器事件。 |  |
| CC-269-95d4e1a3d8 [B3535](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6778 | `` Fixed rows at the top or bottom of the transcript going blank in fullscreen after resizing the terminal `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-269-2da03f6429 [B3533](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6776 | `` Fixed remote and headless sessions reporting "waiting for your input" while background agents were still running (set `CLAUDE_CODE_BG_TASKS_REPORT_RUNNING=0` to restore the old behavior) `` | 无人值守任务状态及恢复或退出条件。未检出 CLAUDE_CODE_BG_TASKS_REPORT_RUNNING  入口。 |  |
| CC-268-2261c8b6e3 [B3482](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.268 · 6906 | `` Fixed `/resume` listing a `/fork` background session under its parent's name instead of its own `⑂` fork name `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-267-c3f456043d [B3412](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.267 · 6982 | `` Fixed `claude agents` `@` directory menu not listing repositories created after the session started `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-267-8a46bb7c05 [B3401](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.267 · 6971 | `` Fixed the dim last-prompt header not appearing at the top of the conversation when scrolling up in fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-267-be1f4ee73c [B3400](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.267 · 6970 | `` Fixed shift+enter and option+backspace not working after reconnecting to a tmux or ssh session inside an agent view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-265-34794a582e [B3372](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.265 · 7053 | `` Fixed resuming a workflow run after its container restarted; a resume whose run journal is missing now fails with a clear error instead of rerunning every agent `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-265-a4eaff0cc9 [B3358](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.265 · 7039 | `` Fixed background (`--bg`) sessions occasionally being retired mid-turn when a message arrived just before the idle timeout `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-265-1bf99f3d48 [B3353](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.265 · 7034 | `` Fixed the fullscreen transcript jumping by one row whenever the slash-command or @-file suggestion list opened or closed `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-261-9ea2d7dc10 [B3300](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.261 · 7105 | `` Fixed the terminal progress indicator (iTerm2, Ghostty, ConEmu) showing the session as finished while a background workflow or agent was still running `` | 终端状态栏、标题、通知或首次设置的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-259-4d616c5c46 [B3200](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.259 · 7246 | `` Fixed resuming a workflow run while its previous stopped run was still exiting, which could run duplicate copies of its agents `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-259-44ea385f14 [B3184](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.259 · 7230 | `` Fixed fullscreen mode showing a blank conversation after a long turn with hundreds of tool calls `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-257-139aa32d2e [B3128](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7325 | `` Fixed background sessions failing to open with "Couldn't start the background service" while another Claude Code process was downloading an npm update; the start now waits for it `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-257-fb0d03eff9 [B3110](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7307 | `` Fixed `←` doing nothing in the `/btw` panel inside a `claude agents` session: it now returns to the agents list (even mid-answer), and the panel comes back when you reopen the session `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-257-4357a7b398 [B3106](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7303 | `` Fixed background sessions left running an older Claude Code binary piling up across auto-updates instead of being retired `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-257-d2008a94d2 [B3104](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7301 | `` Fixed `--resume` listing a backgrounded conversation twice and `--continue` reopening its stalled pre-background copy; `--continue` now also opens finished background sessions `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-257-5608dd04b8 [B3092](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7289 | `` Fixed a prompt stashed with Ctrl+S inside an opened background session being lost when the session went idle or was stopped and then reopened `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-257-eac29ef5fd [B3091](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7288 | `` Fixed `claude agents` not saying that a background session is waiting for you to approve a message from another session, or who sent it `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-257-cc01e1d336 [B3085](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7282 | `` Fixed `claude --bg` from a directory that was just deleted reporting "backgrounded" and leaving a crashed session row; it now prints the reason and exits 1 `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-257-a4371c58e8 [B3084](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7281 | `` Fixed `claude agents` keeping a background session you re-prompted buried in Completed after it finished again; Completed now orders by the latest finish `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-257-c631f1c2cf [B3083](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7280 | `` Fixed a background session's `state.json` `detail` repeating its own dispatch prompt after a scheduled wake-up `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-257-201a183fa0 [B3081](第六十二批验收/验收记录.md) | 暂缓 | Win+Mac | 2.1.257 · 7278 | `` Fixed background sessions failing to start on macOS npm installs during a self-update, and on Windows when a stale daemon lock file pointed at a reused process id `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-257-025503dc3c [B3079](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7276 | `` Fixed sessions dispatched from an agent view opened with `←` always starting in the original session's permission mode, overriding the target directory's `defaultMode` and the agent's `permissionMode` `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-251-70a2057b11 [B3030](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7416 | `` Fixed italic text (such as the session recap line) rendering as highlighted blocks in GNU screen and in tmux sessions using a `screen` terminal type `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-251-72488546cc [B3027](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7413 | `` Fixed Ctrl+G failing with "Emacs quit unexpectedly" in background sessions for editors that open `/dev/tty`, such as `emacs -nw` and `micro` `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-251-98960ef590 [B3022](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7408 | `` Fixed selecting text in an opened background session inside tmux over SSH: it now copies to the tmux buffer like a foreground session instead of falling back to OSC 52 `` | 终端的超链接、粘贴缓冲区或复制协议的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-251-7fbc16f931 [B3012](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7398 | `` Fixed managed-settings `disableAutoMode` arriving mid-session not moving an already-running auto-mode session back to default mode `` | disableAutoMode · 无自动模式策略开关，缺会话中途切换及解除锁定的入口。 |  |
| CC-251-8335df3b99 [B3003](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7389 | `` Fixed the Workflow tool reading (and quoting in errors) a `scriptPath` outside what the session may read before the permission check ran `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-248-776ec86ba2 [B2982](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7495 | `` Fixed an invalid `crossSessionInbound` value being silently ignored: it now warns and holds cross-session messages (user settings) or refuses them (managed settings) until fixed `` | crossSessionInbound · 缺跨会话消息审批配置，需联动 Moss 的实际会话路由及用户审批。 |  |
| CC-248-2eecf31716 [B2964](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7477 | `` Fixed `claude agents`: opening a stopped session that you already resumed in another terminal no longer starts a second process on that conversation; the row now says it is open in a terminal `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-248-e0e635119f [B2963](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7476 | `` Fixed agent view sometimes opening an older conversation, and dropping the typed prompt, when starting a new session `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-248-eeeb1b362a [B2962](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7475 | `` Fixed agent view resurrecting a weeks-old background session after the machine was off: such a session now shows as stopped at its real end, and opening it asks before resuming its saved conversation `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-247-dc8864f650 [B2927](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.247 · 7525 | `` Fixed a background session showing "opening…" forever in `claude agents` after its terminal host process died; the row now fails within seconds with the reason, and Enter restarts it `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-246-8517e80176 [B2897](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7592 | `` Fixed memory growing with session length in the fullscreen and Ctrl+O transcript views: each rendered message row no longer retains a full copy of the transcript-wide tool lookups `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-246-4ee5bcda71 [B2879](第一百二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7574 | `` Fixed `/fork` from an already-forked or backgrounded session starting the new session with an empty conversation `` | 命令行分叉可读历史，后台和二次 /fork 需交互夹具。 |  |
| CC-246-db252ce2dc [B2866](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7561 | `` Fixed `claude agents` listing a backgrounded named session twice; backgrounding the same conversation again now numbers the new row (e.g. `my-session (2)`) `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-246-3ee625b1f0 [B2859](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7554 | `` Fixed background sessions failing to open with "Couldn't start the background service … EACCES" when another Claude Code process was re-installing the npm package at that moment `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-246-663385d126 [B2858](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7553 | `` Fixed background sessions failing to open after 45 seconds when Claude Code's starting directory had been deleted, the machine had slept, or the host is slow to start processes `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-246-6db978b5d4 [B2857](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7552 | `` Fixed erratic fullscreen scrolling when positioned at an earlier message, including jump-to-bottom getting stuck mid-transcript `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-246-63c0fea482 [B2855](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7550 | `` Fixed fullscreen mode showing a blank transcript after resizing the terminal and jumping to the bottom until the next keypress `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-243-2497447f93 [B2821](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.243 · 7645 | `` Fixed `/clear` removing the `/rename` session name from the prompt bar even though the name was kept for the new session `` | 会话名由独立代理状态提供。调整提示栏时区分清屏后名字隐藏和持久化丢失。 |  |
| CC-239-8762136e14 [B2765](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7719 | `` Fixed slash-command panels (e.g. `/config`, `/model`) in fullscreen mode covering the latest messages; the conversation now stays pinned above the panel `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-238-89566291ed [B2720](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.238 · 7775 | `` Fixed `ListAgents` and `SendMessage` exposing the idle worker that the agent view pre-warms for your next background session; it now appears only once a task claims it `` | 依赖未启用的后台会话服务。新后台分支与派发工作方式。 |  |
| CC-234-fc4a77d2ef [B2611](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.234 · 7874 | `` Fixed `/tui` dropping launch `--allowed-tools`/`--disallowed-tools` rules when it restarts; it now declines to switch, with the reason, when the session has restrictions a restart can't carry over `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-234-2188d4604c [B2610](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.234 · 7873 | `` Fixed accepting the "Try the new fullscreen renderer?" prompt restarting the session without its permission mode (e.g. `--dangerously-skip-permissions`), tool allow/deny rules, model or effort flags `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-228-c446cecbe3 [B2472](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.228 · 8023 | `` Fixed `/tui` reverting the session to an earlier model when `/model` had been changed since the last response `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-227-385c509b36 [B2467](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.227 · 8044 | `` Fixed `/tui` bringing back a conversation that had been rewound to before its first message `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-223-914bb842a3 [B2408](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.223 · 8112 | `` Fixed resuming a session after a mid-session `/cd` coming back empty `` | /cd 未注册。缺会话内目录迁移入口。联验历史、工作区信任、设置和上下文后再开放。 |  |
| CC-221-33c8cf4a01 [B2360](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.221 · 8170 | `` Fixed Vim mode: the yank register now survives dialogs, history search, and the transcript view instead of being silently emptied `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-218-6bfee86679 [B2303](第一百二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.218 · 8246 | `` Fixed fork-session lineage being lost after compaction in headless and SDK sessions `` | 普通分叉未污染原会话，压缩后谱系需强制压缩样本。 |  |
| CC-217-4671643e32 [B2274](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.217 · 8276 | `` Fixed the transcript preview sitting flush against the input area when attaching to a starting background session; it now leaves the same one-line gap as the live layout, so the transcript no longer shifts when the session takes over `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-217-c7de62ce5b [B2265](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.217 · 8267 | `` Fixed background session isolation not canonicalizing symlinked working directories, which could let sessions escape their workspace folder `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-216-c4b3370e4d [B2245](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8310 | `` Fixed the transcript-mode (Ctrl+O) footer hint wrapping on terminals narrower than 104 columns `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-214-55f80e064c [B2203](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8362 | `` Fixed reopening a stopped background session failing to restore its saved conversation when an unreadable folder exists in the session store `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-214-e07e21a80c [B2201](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8360 | `` Fixed completed background sessions being impossible to remove via `claude rm` or the agent view once the background service had gone idle `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-214-f9ac475bd8 [B2200](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8359 | `` Fixed background sessions parked with `←` or `/background` and left idle keeping the background daemon and a worker process alive indefinitely `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-212-b5392d88c0 [B2150](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8407 | `` Fixed reopening a stopped background session from the agent view failing silently — it now resumes the session, or shows why it can't and lets you force a restart `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-212-e52ff62846 [B2149](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8406 | `` Fixed background sessions created with `/fork` losing their live-parent protection after a state write failure `` | 依赖未启用的后台会话服务。新后台分支与派发工作方式。 |  |
| CC-211-a5feaf2041 [B2110](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.211 · 8455 | `` Fixed background session titles in the agents view showing the naming model's refusal text when the prompt contains a link `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-211-1b8b92f3b7 [B2102](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.211 · 8447 | `` Fixed reopening a just-stopped background session from the agents view starting a blank conversation under the same session id `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-210-d5fb4f3a18 [B2078](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.210 · 8496 | `` Fixed returning to the agents view from a session leaving overlapping ghost frames with `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-210-31563bc94a [B2074](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.210 · 8492 | `` Fixed pressing ← to open the agents view dropping the task tracker when returning to the session `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-210-086cb85d73 [B2073](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.210 · 8491 | `` Fixed `claude agents --effort ultracode` not reaching dispatched sessions; the value was silently dropped `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-210-38960bfdb8 [B2063](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.210 · 8480 | `` Fixed `claude attach` sometimes failing with "job not found" or "agent is still starting" errors during session transitions — attach now waits for the daemon to settle, and terminal resizes during a slow attach are applied once it completes `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-209-0943f140f6 [B2056](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.209 · 8510 | `` Fixed /model and other dialogs being blocked in `claude agents` background sessions (reverts an overly broad guard) `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-208-69ddfec3d4 [B2055](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.208 · 8559 | `` Fixed Bedrock auth failing with "Session token not found or invalid" for AWS SSO profiles whose sso_region differs from the Bedrock region (2.1.207 regression) `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-208-8135aadf4a [B2019](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.208 · 8521 | `` Fixed background-session attach failing permanently ("Couldn't start the background daemon") after an update replaced the binary a running `claude agents` process was launched from `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-207-112b26a132 [B1998](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.207 · 8573 | `` Fixed background sessions auto-named by accepting a plan not showing that name on their agent-view row `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-206-54074502f4 [B1983](第六十六批验收/验收记录.md) | 暂缓 | Mac | 2.1.206 · 8612 | `` Fixed the fullscreen jump-to-bottom pill suggesting Ctrl+End on macOS, not showing rebound chords, and wrapping over the transcript `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-203-2a55f25627 [B1927](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8677 | `` Fixed literal `^[[I` / `^[[O` escape codes being printed when reattaching to a background session `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-203-5686fa565d [B1920](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8670 | `` Fixed attached background sessions ignoring `CLAUDE_CODE_DISABLE_MOUSE` and `CLAUDE_CODE_DISABLE_MOUSE_CLICKS` opt-outs `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-203-4f31d9eaf0 [B1919](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8669 | `` Fixed background sessions ignoring `effortLevel` changes in settings.json when forked through the daemon `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-203-6d19cc609c [B1917](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8667 | `` Fixed background sessions showing "Needs input" in the agent list after the question was already answered `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-203-9b8497f570 [B1913](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8663 | `` Fixed a background daemon auto-upgrade failure silently killing all running background sessions `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-203-2523dfc5f2 [B1904](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8654 | `` Fixed background sessions becoming permanently unresponsive to attach, replies, and stop when the daemon's session token went stale — the session now recovers automatically `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-202-3a1aa94ba1 [B1885](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.202 · 8693 | `` Fixed `/rename` on background sessions being reverted when the job restarts, which broke addressing the session by its new name `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-200-ef08f3895e [B1868](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8719 | `` Fixed background sessions re-running a turn cancelled with Esc after a stall respawn `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-200-106077e8f1 [B1867](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8718 | `` Fixed background sessions silently stopping mid-turn after sleep/wake or when reopening a stalled session `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-199-52bc7349d8 [B1857](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.199 · 8752 | `` Fixed backgrounding a session with `←` or `/background` dropping its `/color` from the agent view row `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-199-36dce64a70 [B1849](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.199 · 8744 | `` Fixed background sessions on memory-starved machines showing a generic error — they now indicate low memory and suggest freeing resources `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-198-bafa8da82f [B1827](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.198 · 8782 | `` Fixed the workflow progress view dropping the earliest agents from the list while the phase counter stayed correct in SDK and desktop-app sessions `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-198-e5365a4d5b [B1826](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.198 · 8781 | `` Fixed `claude --bg` silently creating an unattachable session when combined with `--print`/`-p`; the conflicting flags are now rejected up front `` | 依赖未启用的后台会话服务。后台命令分派、参数与帮助。 |  |
| CC-196-4e04bc50e6 [B1797](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8820 | `` Fixed `claude agents` session status: completed rows no longer flip between "Done" and "Needs your input", stalled agents are now labeled "Needs attention", and results that mention a PR show a clickable link `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-196-1527c40d71 [B1790](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8813 | `` Fixed sessions moved with `/cd` reappearing in the old directory's resume list after a non-graceful exit when the old path contained special characters `` | /cd 未注册。缺会话内目录迁移入口。联验历史、工作区信任、设置和上下文后再开放。 |  |
| CC-196-984a4adbeb [B1785](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8808 | `` Fixed duplicate recap lines after a background session's turn: a schema-rejected StructuredOutput attempt no longer renders alongside its retry `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-191-2a7df05051 [B1738](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.191 · 8871 | `` Fixed `claude agents` sending builtin slash commands like `/usage` to background sessions as prompt text instead of showing a hint `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-186-ebc578d0bd [B1699](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8937 | `` Fixed a dark-theme flash when opening a background session from `claude agents` on a light terminal `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-186-b7781c40bc [B1689](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8927 | `` Fixed opening a background session from `claude agents` leaving the previous screen painted behind it `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-186-440e0bbd07 [B1688](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8926 | `` Fixed background session recaps being duplicated; the agent's own end-of-turn summary now shows as the recap line `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-181-eea349cba5 [B1638](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.181 · 8993 | `` Fixed long-running idle sessions losing their history when another Claude Code process ran the 30-day transcript cleanup `` | 需建立跨进程活跃会话夹具，与过期目录保护同步验收。 |  |
| CC-178-5b2cee9cf6 [B1605](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.178 · 9047 | `` Fixed background sessions created with `/bg` or `←←` after a turn finished showing "Working" forever in the agents list `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-176-4fc5db0971 [B1582](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.176 · 9073 | `` Fixed `claude --bg -cn <name>` not seeding the session name `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-176-452e8557b9 [B1579](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.176 · 9070 | `` Fixed backgrounded sessions showing "Working" forever when `/bg` mid-turn had nothing left to continue `` | /bg 未注册。需终端分离并另启会话的命令链，桌面后台任务不能等同。 |  |
| CC-176-a351bd667e [B1578](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.176 · 9069 | `` Fixed `claude agents`: pressing back in one window no longer detaches other windows attached to the same session `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-172-86cba7ff08 [B1533](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9120 | `` Fixed the `/model` picker on Bedrock offering models the provider doesn't serve — selecting one silently switched the session model and lit the selection marker on multiple rows `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-172-a19c9e5556 [B1528](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9115 | `` Fixed background-session attach failing with EAUTH for sessions started on an older version after the daemon auto-updated `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-172-549c4ce1e4 [B1526](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9113 | `` Fixed the agents view keeping a session under Working with a busy spinner for up to 30 seconds after the worker replied `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-169-69c8122d43 [B1499](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.169 · 9156 | `` Fixed `claude agents --json` omitting blocked and just-dispatched background sessions; added `--all` to include completed sessions, plus new `id` and `state` fields `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-163-2ea0a87ef7 [B1457](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.163 · 9225 | `` Fixed background sessions in `claude agents` losing their running background tasks when reattached after a Claude Code update `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-162-8b7d121d18 [B1438](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9259 | `` Fixed opening a running background session from `claude agents` stalling for 5 seconds before attaching `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-162-366091da86 [B1436](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9257 | `` Fixed replies from the agents view that fail to send being lost; they are now queued for delivery on the next session start `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-162-c3beac6170 [B1435](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9256 | `` Fixed backgrounding a session with ← silently losing the conversation when the background service cannot start; the session stays in the list as a failed row you can wake with Enter `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-162-0e2e3eefdc [B1434](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9255 | `` Fixed `claude agents` Ctrl+V image paste doing nothing in the dispatch input and the session reply box; pasting with no image now shows a hint `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-162-8becf4eaa4 [B1433](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9254 | `` Fixed `claude agents` attach occasionally bouncing straight back to the session list on the first try after a background-service restart `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-162-a52be7d8f3 [B1432](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9253 | `` Fixed `claude agents` truncating long session names at 40 columns; the name column now grows with terminal width `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-161-943133389e [B1411](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.161 · 9285 | `` Fixed background sessions dispatched from `claude agents` booting on a stale model from the daemon's environment instead of the model in `settings.json` `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-160-d2f24ed193 [B1378](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.160 · 9304 | `` Fixed `claude agents` freezing for several seconds when returning to the session list due to the auto-updater re-checking on every exit `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-160-a140516e56 [B1374](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.160 · 9300 | `` Fixed background sessions re-attached after overnight retire losing their conversation and re-running the original prompt `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-160-458907a175 [B1373](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.160 · 9299 | `` Fixed restoring a completed session from `claude agents` dropping chat history and re-running the original prompt `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-157-274edca91d [B1350](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9348 | `` Fixed the `--resume` session picker leaving its contents on the terminal after exiting in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-157-dcd65f6da1 [B1347](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9345 | `` Fixed background sessions re-attached after a sleep/wake not telling the model the correct date `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-154-bd2c58fcb0 [B1316](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9399 | `` Fixed background sessions stuck at "blocked", "running", or "working" not retiring after the idle grace period `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-154-b84b7bcbde [B1315](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9398 | `` Fixed pinned background sessions respawning every minute after a Claude Code update, causing repeated agent-start notifications and process churn at idle `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-153-9b88f58cb8 [B1285](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9451 | `` Fixed `/rename` in background sessions not updating the session banner immediately `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-153-ab119b38f5 [B1283](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9449 | `` Fixed `/copy` and copy-on-select silently failing to update the system clipboard when attached to a background session inside tmux `` | 终端的超链接、粘贴缓冲区或复制协议的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-153-3e0b845783 [B1280](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.153 · 9446 | `` Fixed `cmd+k` in iTerm2/Terminal.app not repainting attached background sessions `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-153-26b5048a66 [B1279](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9445 | `` Fixed `EnterWorktree` not being available immediately in background sessions (previously required `ToolSearch` first) `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-153-fceef76f11 [B1277](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9443 | `` Fixed background sessions writing temp files to `$CLAUDE_JOB_DIR` triggering a "sensitive file" permission prompt `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-153-a29f611d52 [B1276](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9442 | `` Fixed `/btw` keyboard shortcuts becoming unresponsive in background sessions while a task is running `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-152-39e048b181 [B1238](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.152 · 9476 | `` Fixed terminal styling degrading in very long sessions by recycling the renderer's style pool `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-149-6ad6a51c71 [B1215](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.149 · 9519 | `` Fixed `/insights` crashing when cached session-meta files are missing optional fields `` | /insights 未注册。依赖本地历史洞察报告管线。后续验异常记录、空历史及网关响应。 |  |
| CC-145-e15b22ae1e [B1155](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.145 · 9582 | `` Fixed the PR badge in the footer not updating immediately after `gh pr create` and other PR-state-changing commands run in-session `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-144-9ce30f6521 [B1128](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9628 | `` Fixed markdown links in `claude agents` attached sessions rendering as plain text instead of clickable hyperlinks `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-144-d059858c42 [B1127](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9627 | `` Fixed completed or stopped background sessions briefly failing to wake being permanently marked as a startup crash `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-144-39c76b5756 [B1125](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9625 | `` Fixed opening a session from `claude agents` or running `claude logs <id>` hanging when the background service is unresponsive — now times out after 10s with a recovery hint `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-144-f9cccecf20 [B1124](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9624 | `` Fixed `/resume` picker not showing sessions forked from a background session `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-144-e7c48675c2 [B1123](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9623 | `` Fixed `claude respawn <id>` on a stopped background session showing "stopped" instead of running `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-144-3eb1873909 [B1122](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9622 | `` Fixed Edit/Write refusing with "background session hasn't isolated its changes yet" right after detaching a session that was already editing in place `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-144-04a8d7ea1f [B1118](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9618 | `` Fixed a crash when closing the terminal while attached to a background session `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-144-89d40fd35e [B1100](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.144 · 9600 | `` Fixed macOS background sessions crashing with "exit 1 before init" when the project lives under a Full Disk Access-protected folder (regression in 2.1.143) `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-144-6b978b6b68 [B1098](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9598 | `` Fixed progressive terminal display corruption (stale/garbled glyphs) that could appear in very long sessions and only cleared on terminal resize or restart `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-143-02bf4fb093 [B1090](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.143 · 9676 | `` Fixed `claude agents --allow-dangerously-skip-permissions` defaulting dispatched sessions to bypass mode instead of making it available in the permission cycle `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-143-e9caf625d9 [B1073](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.143 · 9659 | `` Fixed deleting a session from agent view not removing its transcript file `` | 依赖未启用的后台会话服务。后台列表作业移除及确认。 |  |
| CC-143-4c96a793d6 [B1071](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.143 · 9657 | `` Fixed `/bg` without a prompt sending "continue" to the forked session — the fork now waits for input `` | /bg 未注册。需终端分离并另启会话的命令链，桌面后台任务不能等同。 |  |
| CC-142-6ff3fa2179 [B1049](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9695 | `` Fixed session titles being derived from the URL when the first message is a link `` | 桌面默认取首个非空行。改进标题时验证纯链接及链接加文字，避免额外联网。 |  |
| CC-142-2d53d3403d [B1047](第二十九批验收/验收记录.md) | 暂缓 | Mac | 2.1.142 · 9693 | `` Fixed background-color bleed when attaching to a `claude agents` session from Apple Terminal or other 256-color-only terminals `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-142-678b802047 [B1044](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9690 | `` Fixed clicking links in an attached `claude agents` session — the background worker's headless browser shim no longer applies while attached `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-142-b8f1217d1a [B1041](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.142 · 9687 | `` Fixed background sessions disappearing and daemon reconnect failing after macOS sleep/wake — the daemon now detects clock jumps instead of treating them as elapsed idle time `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-141-d2d5c34dea [B1013](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9747 | `` Fixed redaction in `/feedback` bundles producing invalid JSON for quoted values like session IDs `` | /feedback 未注册。本地反馈包导出待提供入口，需验证脱敏后逐行仍为有效 JSON。 |  |
| CC-141-d8432f5177 [B988](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9722 | `` Fixed `claude agents` opening a crashed session firing redundant dispatches when the working directory was deleted `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-136-465befa835 [B884](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9876 | `` Fixed `/branch` saving a multi-line session title when given a pasted multi-line name `` | 显式分支名只去首尾空白。整理标题时核对多行粘贴、重名和列表显示。 |  |
| CC-136-95f1fe7094 [B876](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9868 | `` Fixed `/insights` crash when session history contains tool calls with malformed input fields `` | /insights 未注册。依赖本地历史洞察报告管线。后续验异常记录、空历史及网关响应。 |  |
| CC-129-2e5c446f70 [B799](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.129 · 9976 | `` Fixed `/branch` success message not including the new branch's session id for `/resume` `` | 切入分支后只提示原会话编号。调整成功提示时补查新旧编号与回退路径。 |  |
| CC-129-fe58ddf8d4 [B794](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.129 · 9971 | `` Fixed session title chip from `/rename` disappearing while a permission or other dialog is active `` | 终端对话框会切换输入区域。调整布局时核对会话名在各种弹窗中的位置。 |  |
| CC-129-92e75de6a0 [B793](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.129 · 9970 | `` Fixed `/clear` not resetting the terminal tab title after a conversation `` | 终端标签标题与忙碌标记。桌面窗口标题独立，第二批检查终端标题序列。 |  |
| CC-128-b1b4a0b50d [B774](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10018 | `` Fixed `/rename` without args failing on resumed sessions whose last entry is a compact boundary `` | 自动取名使用压缩后的消息。优化时验证末条为压缩边界，保留手动命名。 |  |
| CC-121-6e6b2a0afb [B676](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.121 · 10110 | `` Fixed `/usage` leaking up to ~2GB of memory on machines with large transcript histories `` | /usage 未注册。需先定义本地用量面板，再对大历史文件测流式读取与峰值。 |  |
| CC-120-1829589fca [B645](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.120 · 10143 | `` Fixed terminal scrollback duplication in non-fullscreen mode (resize, dialog dismiss, long sessions) `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-116-d0c7954f1e [B513](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.116 · 10295 | `` Fixed scrollback duplication in inline mode where resizing the terminal or large output bursts would repeat earlier conversation history `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-108-dc44c5008c [B378](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.108 · 10448 | `` Fixed session titles showing placeholder example text when the first message is a short greeting `` | 生成提示含标题示例。优化命名时用简短问候检查是否照抄示例。 |  |
| CC-108-52f3320f07 [B375](第一百五十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.108 · 10445 | `` Fixed Agent tool prompting for permission in auto mode when the safety classifier's transcript exceeded its context window `` | 需有分类器上下文限制，再核对超长记录下的 Agent 审批回退。 |  |
| CC-101-a933707073 [B318](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.101 · 10542 | `` Fixed rendering issues: flicker in non-fullscreen mode when content above the visible area changed, terminal scrollback being wiped during long sessions in non-fullscreen mode, and mouse-scroll escape sequences occasionally leaking into the prompt as text `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-101-a8b9d27b4c [B302](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.101 · 10526 | `` Fixed `--setting-sources` without `user` causing background cleanup to ignore `cleanupPeriodDays` and delete conversation history older than 30 days `` | 清理受设置来源影响，需隔离验证跨目录用户保留期。 |  |
| CC-94-a01e8bb03e [B182](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.94 · 10677 | `` Fixed scrollback showing the same diff repeated and blank pages in long-running sessions `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |

<a id="later-2"></a>
### 任务与子代理（66）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-c3bbe08fd8 [B9289](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.340 · 304 | `` Fixed Code Mode sometimes closing questions and permission prompts before you could answer, and holding back your messages while a background agent was busy `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-334-96f910d3a1 [B8655](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 1036 | `` Fixed an agents view row going back to "needs input" when a suggested reply was saved while its question was being answered `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-334-6853c282ea [B8595](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 970 | `` Fixed `/export` never finishing after a subagent ran when a mod draws assistant messages `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-333-be1e37799c [B8439](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1367 | `` Fixed `cwd` on a mod's `$.agent.spawn` being ignored: the subagent now runs in that folder, or the spawn is refused with a reason `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-332-5bf9e1fbbc [B8219](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 至 2.1.334 · 1566, 985 | `` Fixed subagents in Code Mode failing again in 2.1.333 with "Agent stalled" and losing their command when a script ran for more than 10 minutes `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-629bb7e55a [B7801](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1983 | `` Fixed Code Mode keeping in memory every large text file that code read, and memory growing each time a background subagent was woken `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-ef3e7dbc86 [B7639](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2098 | `` Fixed Code Mode offering `write()` and `edit()` to read-only subagents that can't call them `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-326-cda15c0aec [B7179](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2496 | `` Fixed the welcome header outside fullscreen mode showing the session's model while viewing a subagent or teammate that runs on a different model `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-84417ba9d4 [B7138](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2455 | `` Fixed background subagents started in Code Mode failing when they preload a skill with an inline `!` command `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-325-adcc0f8d3f [B6941](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2764 | `` Fixed the prompt sometimes missing from a background subagent's view when fullscreen is off `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-323-876022e049 [B6827](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3055 | `` Fixed OpenTelemetry `agent.name` showing a user-defined subagent's name instead of `custom` when an official plugin's skill launched it `` | 后续评估。涉及内容记录授权、字段脱敏或截断。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-323-95acbf506d [B6825](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3053 | `` Fixed OpenTelemetry `user_prompt` events and interaction spans recording a background agent's reply when `OTEL_LOG_ASSISTANT_RESPONSES=0` `` | 后续评估。涉及内容记录授权、字段脱敏或截断。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-323-99cff9bf12 [B6811](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3039 | `` Fixed `/usage` showing a whole-session percentage beside a subagent type's name, and saying sessions ran 8 hours when it only counts hours with requests `` | /usage 未注册。本地分摊与提示待设计，已有成本命令不代表按来源归因。 |  |
| CC-323-fd265e6ed1 [B6793](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3021 | `` Fixed the fullscreen header naming the session's effort level for a viewed subagent on a different model, which that subagent doesn't use `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-321-a5c6b7b9c9 [B6605](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3253 | `` Fixed agent view erasing another agent view's saved input text when it restarted for an update with nothing typed `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-319-b88d47c174 [B6472](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3381 | `` Fixed the agents view preview cutting off long commands, results and status lines without an ellipsis, and dropping `**`, backticks and tags from commands waiting for approval `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-319-f7f898603d [B6471](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3380 | `` Fixed a case where agent view came back with another agent view's input text after restarting itself for an update `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-319-1f6e4e01b4 [B6470](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3379 | `` Fixed agent view removing a draft saved by another agent view in the same directory when exiting `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-317-34d591ed20 [B6271](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3572 | `` Fixed screen readers speaking a running subagent's elapsed time and token count on every change in screen reader mode `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-314-8073f0a45e [B6158](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3755 | `` Fixed the welcome header in fullscreen mode showing the session's model while viewing a subagent or teammate that runs on a different model `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-312-ca3ef491de [B6085](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.312 · 3832 | `` Fixed agent view restoring input text on the next launch after it was cleared with Ctrl+C just before exiting `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-304-f3e46e8e48 [B5799](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.304 · 4206 | `` Fixed Ctrl+C in the agents view clearing a text selection without copying it when pressed before the mouse button was released `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-302-79fc97fff6 [B5732](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.302 · 4262 | `` Fixed rows in the agents view staying blank after moving down a long list or folding a section `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-300-33f2de5dd6 [B5604](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4384 | `` Fixed the agents view taking a typed word such as "up", "down" or "escape" for that key when input arrived in a burst, which could move the peek mid-reply or clear a draft `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-299-4269e49403 [B5530](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4577 | `` Fixed the `agent.spawn` mod hook not running when a finished subagent or a killed teammate is resumed: the hook's event now carries `resume`, and a mod can refuse it `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-295-0724d5f8c5 [B5261](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4780 | `` Fixed Claude being told on resume that an unfinished background workflow may have been stopped by `TaskStop`, which can never be the cause `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-295-7f83f8ea8b [B5259](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4778 | `` Fixed forked skills invoked from Workflow subagents delivering their results to the main conversation instead of the invoking agent `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-292-e226262867 [B5138](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4996 | `` Fixed a mod's start-up prompt, command or subagent being queued a second time when the hooks worker was replaced `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-286-f839bf13a9 [B4651](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.286 · 5497 | `` Fixed Workflow tool subagents being restarted from their original prompt when a connection stalled for a few minutes mid-response `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-285-e74c9ce28b [B4497](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5565 | `` Fixed `claude -p` with `CLAUDE_CODE_FORK_SUBAGENT=1`: a subagent's own Agent call now runs in the foreground, so the subagent gets the child's result `` | 派生子代理启用及前后台等待策略。未检出 CLAUDE_CODE_FORK_SUBAGENT  入口。 |  |
| CC-284-07f1cea694 [B4430](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5726 | `` Fixed a rebound agent panel close key (`footer:close`) typing "x" instead of itself on the row of the agent you're viewing `` | 终端列表与对话框按键。第二批在 PTY 复测选择、焦点和退出。 |  |
| CC-282-756131bce5 [B4289](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5939 | `` Fixed the agent panel footer wrapping onto two lines with long rebound keys, and its "Esc to collapse" hint ignoring a rebound collapse key `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-281-f6b08486d4 [B4176](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6073 | `` Fixed the agent panel footer offering "Enter to view" and "x to stop" on the agent you are already viewing (where x types into its input), and "Enter to view" on the main row when main is already shown `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-281-b77b681e88 [B4175](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6072 | `` Fixed the agent panel's footer hint ignoring keys rebound in `keybindings.json`, and showing a stray ` · ` when the stop-all-agents shortcut is unbound `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-277-c6c8895f17 [B3952](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6331 | `` Fixed Enter on a selected agent panel row doing nothing when `keybindings.json` rebinds Enter in the Chat context, for example to `chat:queueSubmit` `` | 终端列表与对话框按键。第二批在 PTY 复测选择、焦点和退出。 |  |
| CC-273-cab2b0129f [B3706](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.273 · 6607 | `` Fixed `/tui` refusing to restart because of an agent-team teammate that had already finished its work and was no longer shown in the agents panel `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-268-8de8c960f6 [B3469](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.268 · 6893 | `` Fixed `claude agents`: pressing ← again at a natural pace to go back to the agent list no longer gets ignored until you pause for over a second `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-260-8e73e41abf [B3243](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.260 · 7184 | `` Fixed Workflow tool subagents being restarted as stalled while a long context compaction was still in progress `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-257-d276d611f3 [B3120](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7317 | `` Fixed backgrounding a turn (`←` or Ctrl+B) while a subagent or other tool was running occasionally making the background session treat that tool as rejected instead of re-running it `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-251-c3734aa8ac [B3020](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7406 | `` Fixed background sessions and their subagents being unable to edit files inside a git worktree they created with `git worktree add` `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-246-ab20939197 [B2882](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7577 | `` Fixed the status line's cost and duration resetting to zero after navigating to the agents view and back `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-246-70b610dfe6 [B2864](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7559 | `` Fixed pressing ← or running `/background` during a dynamic workflow restarting its finished subagents; it now asks first and says how many subagents would restart `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-238-280dbd1c1c [B2698](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.238 · 7753 | `` Fixed unbounded memory growth in long interactive sessions: subagent tool results are now released once they leave the recent display window `` | 需用长交互堆快照核对显示窗口外的子代理引用。 |  |
| CC-212-6dd340a1fb [B2139](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8396 | `` Fixed Ctrl+J not inserting a newline in the agent view dispatch input on terminals with extended key reporting, and surfaced the newline shortcut in the `?` help overlay `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-208-48eccdf40b [B2037](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.208 · 8541 | `` Fixed a memory leak in the agent view where pasted images were retained for the screen's lifetime after sending peek replies `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-205-5af10de442 [B1951](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.205 · 8633 | `` Fixed the agent view rendering one line too high and clipping its header when the job list slightly overflowed the screen `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-205-fb3f2ac7d7 [B1944](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.205 · 8626 | `` Fixed `claude attach` erroring when a background agent was mid-upgrade restart instead of waiting for it to come back `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-203-1491530e09 [B1905](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8655 | `` Fixed returning to `claude agents` silently stopping running subagents and re-running the prompt from scratch — their work now carries over `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-202-8a576c83b2 [B1890](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.202 · 8698 | `` Fixed opening a chat from `claude agents` sometimes failing with "currently running as a background agent" followed by a worker crash/respawn loop `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-200-06e4949d6e [B1869](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8720 | `` Fixed background agents never starting again after a crash left a stale `daemon.lock` whose PID the OS reused `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-198-6eeff4f950 [B1824](第二十九批验收/验收记录.md) | 暂缓 | Mac | 2.1.198 · 8779 | `` Fixed background agents repeatedly showing "Reconnecting…" every ~52 seconds on macOS while the agents view was open `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-196-01c3e30661 [B1787](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8810 | `` Fixed multiple `claude agents` side panel issues: keyboard focus getting stuck when opening an agent, background jobs losing their subagent types on every open, and sessions showing incorrect status while actively running `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-187-d4cc49e9e7 [B1723](第六十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.187 · 8904 | `` Fixed subagent depth tracking: resumed subagents now restore their original spawn depth, and forked subagents now count toward the depth cap `` | 恢复与分叉深度依赖嵌套授权，开放前核对计数。 |  |
| CC-187-750ed287a1 [B1721](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.187 · 8902 | `` Fixed channel connections dropping after navigating to the agents view and back, and after `/bg`, `/tui`, or `/update` `` | 依赖未启用的后台会话服务。派发和附着时的交互命令、批准和回复。 |  |
| CC-187-74ad32691b [B1720](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.187 · 8901 | `` Fixed background jobs in the agents view getting stuck in "working" indefinitely when the agent ended a turn without producing structured output `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-186-ba1a2f080d [B1703](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8941 | `` Fixed Workflow `agent({schema})` subagents looping forever on repeated schema validation failures instead of aborting after 5 attempts `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-181-c4b9b42571 [B1639](第六十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.181 · 8994 | `` Fixed foreground subagents spawning unbounded nested chains; they now respect the same 5-level depth limit as background subagents `` | 默认一层即隐藏工具。未复现无限递归，后续按 2340 核定。 |  |
| CC-179-2591425997 [B1618](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.179 · 9024 | `` Fixed clicking the prompt input not returning focus from the subagent/footer panel `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-176-3998fdc8d1 [B1580](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.176 · 9071 | `` Fixed background agent search by PR URL: PRs opened during scheduled wakeups or while a job was blocked now appear in `claude agents` search `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-169-95ea1fb136 [B1501](第二百零二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.169 · 9158 | `` Fixed background agents ignoring project-level settings `env` values (e.g. `ANTHROPIC_MODEL`) when dispatched onto a pre-warmed worker `` | 待启用后台派发时验证项目 env。桌面没有领取闲置进程的入口，MCP 子进程环境另查。 |  |
| CC-166-3ed4e40b83 [B1487](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.166 · 9206 | `` Fixed blank lines appearing between background agent rows in the task list on terminals without Unicode support `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-157-5f3fee7792 [B1344](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9342 | `` Fixed `claude agents` completed sessions not retiring when an idle subagent was still parked or had leaked a backgrounded shell `` | 依赖未启用的后台会话服务。空闲回收、保活及定时唤醒。 |  |
| CC-154-791aaa8189 [B1317](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9400 | `` Fixed subagents in background sessions bypassing the worktree-isolation guard and writing to the shared checkout `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-152-ae1fbd08b5 [B1250](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.152 · 9488 | `` Fixed a background worker crash in `claude agents` when accepting a stale permission prompt after a subagent was cancelled `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-143-65930dbd25 [B1068](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.143 · 9654 | `` Fixed `/goal` evaluator firing while background shells or delegated subagents are still running `` | Moss -p 未识别 /goal。待有目标评估器后验证钩子限制、后台任务和同名钩子。 |  |
| CC-141-fd4f7b0e9a [B1010](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9744 | `` Fixed `/tui` silently dropping running background shells and subagents — now refuses and asks to wait for them to finish `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |

<a id="later-3"></a>
### 模型与请求（71）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-28877a4922 [B9546](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 43 | `` Fixed requests with tools failing on Bedrock when the endpoint refuses the `eager_input_streaming` field `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-346-bfa525dc89 [B9545](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 42 | `` Fixed web search failing with a 400 error on Vertex AI when Claude Code doesn't recognize the model ID `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-345-e7dfca5f52 [B9436](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 108 | `` Fixed `/model` on Bedrock, Vertex and Foundry leaving you on a model that your account can't use, and hiding other versions of the model you're on `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-341-c88b42d294 [B9362](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.341 · 224 | `` Fixed Vertex requests being refused since 2.1.340 when your credential file names your own token service; if they still are, set `CLAUDE_CODE_GOOGLE_CREDENTIAL_HOSTS` to its host in the environment `` | Vertex 凭据主机名配置。未检出 CLAUDE_CODE_GOOGLE_CREDENTIAL_HOSTS  入口。 |  |
| CC-336-0943f0940e [B8901](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 648 | `` Fixed `/setup-bedrock` failing to verify a profile or key pair when `AWS_BEARER_TOKEN_BEDROCK` is set but empty `` | 依赖平台登录向导和配置文件。第二批独立验证向导与资料选择。 |  |
| CC-331-e5ac63e8ed [B8035](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1664 | `` Fixed Code Mode sending a request about every second when a `!` or slash command was typed while a script was running `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-f4195897b8 [B7809](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1991 | `` Fixed the `/code-review` findings card often showing "high" for a review that ran at medium, on most models `` | 入口没有评审强度参数解析、记忆或对应结果卡，需先补分档。 |  |
| CC-327-e385d89e7c [B7469](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2243 | `` Fixed a turn hanging when a mod's `$.model.complete` or `$.model.classify` call met a usage limit: the call now gets the API's error at once; mods should handle that error `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-326-9ea6a83ded [B7291](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2608 | `` Fixed the "Switch model?" and "Change effort level?" questions showing no key hints `` | 终端键位提示。第二批在默认和重绑环境检查显示与按键一致。 |  |
| CC-326-d74f46d17e [B7249](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.326 · 2566 | `` Fixed Option+T typing † instead of toggling thinking over SSH from iTerm2 when Option isn't set as Meta `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-326-116e3dda16 [B7079](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2395 | `` Fixed the background service ending your own processes, such as an SSH login, when a process number on its list had been reused by another user's process `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-323-e02ce6834d [B6826](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3054 | `` Fixed OpenTelemetry exports failing when a proxy took over 10 seconds to reach the collector; it now has 25 seconds, also the most that `OTEL_EXPORTER_OTLP_TIMEOUT` can allow (previously 30) `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-323-f57eb2aaab [B6823](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3051 | `` Fixed OpenTelemetry export to the default `localhost:4318` endpoint going through a configured proxy `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-323-ec3cb9cb53 [B6822](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3050 | `` Fixed OpenTelemetry export failing silently when an `otlp` exporter had an endpoint but no `OTEL_EXPORTER_OTLP_PROTOCOL`: it now defaults to `http/protobuf` `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-323-059519d265 [B6707](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2935 | `` Fixed the error shown when Amazon Bedrock refuses your account a model: it no longer says to refresh your AWS credentials, it says to enable the model `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-321-29deb9ad07 [B6584](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3232 | `` Fixed `claude agents` ignoring `--permission-mode`, `--dangerously-skip-permissions`, `--model`, `--effort` or `--agent` typed before `agents` when a flag such as `--verbose` was also on the line `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-317-663df9e595 [B6295](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3596 | `` Fixed OpenTelemetry exports hanging indefinitely behind a proxy that never answers; they now time out after 10 seconds, or `OTEL_EXPORTER_OTLP_TIMEOUT` up to 30 seconds `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-317-2f5e5356ce [B6294](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3595 | `` Fixed a flood of connection attempts to a proxy that blocks (HTTP 403) OpenTelemetry exports to an `http://` endpoint `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-317-cafc59cb5d [B6293](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3594 | `` Fixed OpenTelemetry exports to an `https://` endpoint through a proxy never being sent when they started while another export was still in progress `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-317-91be1959a9 [B6265](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3566 | `` Fixed Remote Control and SDK hosts offering "don't ask again" on a mod's tool calls `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-309-49ca1cdf47 [B5940](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.309 · 4023 | `` Fixed fine-grained tool streaming staying off on Amazon Bedrock when `ANTHROPIC_BEDROCK_BASE_URL` is set to the default `bedrock-runtime.<region>.amazonaws.com` endpoint `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-301-794a8edfac [B5678](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4324 | `` Fixed workflow agents sometimes skipping their step, and the run still reporting success, after reading the harness note that their task text carries no user authority `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-300-3a224ec55d [B5600](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4380 | `` Fixed `claude agents` not refreshing any pull request's status when the data for one of them came back incomplete `` | 依赖未启用的后台会话服务。后台作业名称、摘要及合并请求关联。 |  |
| CC-299-6ceac38e85 [B5498](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4545 | `` Fixed `$.http.fetch` in mods refusing a `304`, `204` or `205` response that declares a `Content-Length` over the 4 MiB body limit `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-296-a7c97a1b69 [B5369](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4677 | `` Fixed `$.http.fetch` in mods refusing a `HEAD` request when the response declares a `Content-Length` over the 4 MiB body limit `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-290-e343646993 [B4978](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5113 | `` Fixed mods staying off for people who reach Claude through a gateway (`ANTHROPIC_BASE_URL` with `ANTHROPIC_AUTH_TOKEN`) and have no Anthropic account `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-290-44c0af508a [B4940](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5075 | `` Fixed a mod's `turn.step` result listing a tool call that a mid-response model fallback had discarded `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-287-fdaa6be513 [B4756](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5418 | `` Bedrock, Vertex, Mantle: Fixed model availability checks under `CLAUDE_CODE_SKIP_*_AUTH` sending a different `Authorization` header than real requests when `ANTHROPIC_CUSTOM_HEADERS` repeats it `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-287-8ebec003c8 [B4712](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5374 | `` Fixed Amazon Bedrock Guardrails blocks that arrive mid-response ending the turn with an API error instead of the guardrail's message when the reply began with thinking `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-287-8e12bc2f66 [B4708](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5370 | `` Fixed Bedrock and Vertex startup model checks ignoring an enforced `availableModels` list, which could collapse `/model` to one Opus row `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-285-a3634e5726 [B4553](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5621 | `` Fixed the `/claude-api` eval runner scaffold and report builder writing through a symlink or hard link planted at an output file `` | 该项属于官方 /claude-api 的评估与性能脚手架。Moss 未内置该技能，若后续引入可独立评估。 |  |
| CC-285-9bb6f810dd [B4523](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5591 | `` Fixed Amazon Bedrock mid-stream `modelTimeoutException` and `serviceUnavailableException` errors showing a raw JSON body instead of the error message `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-283-9decb9fda7 [B4335](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5818 | `` Fixed dynamic workflows started during a model fallback running every agent on the fallback model instead of retrying the configured model `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-282-33045f7b19 [B4271](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5921 | `` Vertex AI: Fixed web search not being offered for models Claude Code doesn't recognize yet, such as newly released ones `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-282-3f601ef7c0 [B4270](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5920 | `` Fixed safeguard block messages on Amazon Bedrock and Bedrock Mantle not showing a request ID; block messages now also show the message ID `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-274-a10dfd0725 [B3754](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.274 · 6496 | `` Fixed `claude agents` losing `--model`, `--effort`, `--permission-mode`, `--allow-dangerously-skip-permissions` and `--agent` after an auto-update relaunch `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-269-d01d9930a7 [B3562](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6805 | `` Fixed `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` re-running a turn that had failed with an API error over 6 hours earlier, or longer ago than `CLAUDE_CODE_RESUME_INTERRUPTED_TURN_MAX_AGE_MS` when set `` | 无人值守任务状态及恢复或退出条件。未检出 CLAUDE_CODE_RESUME_INTERRUPTED_TURN_MAX_AGE_MS  入口。 |  |
| CC-269-4b307c80e2 [B3559](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6802 | `` Fixed `/goal` runs silently stalling after API errors, network drops, or token limits: the goal now retries with backoff, or pauses and says why, including until a usage limit resets `` | Moss -p 未识别 /goal。待有目标状态后核对错误暂停、Stop、清除和运行中替换。 |  |
| CC-261-413e425d3c [B3284](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.261 · 7089 | `` Fixed the Bedrock setup wizard hanging when AWS or an AWS credential helper never responds (it now times out with a clear error), and its model checks failing behind a TLS-inspecting proxy `` | 依赖平台登录向导和配置文件。第二批独立验证向导与资料选择。 |  |
| CC-260-043a73232d [B3221](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.260 · 7162 | `` Fixed Bedrock model discovery, token counting and AWS SSO/STS credential calls failing with "unable to get local issuer certificate" when the corporate root CA is only in the OS certificate store `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-259-daab504129 [B3186](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.259 · 7232 | `` Fixed `CLAUDE_CODE_MAX_CONTEXT_TOKENS` being ignored for Vertex-style model IDs (`@YYYYMMDD` suffix) of model versions Claude Code doesn't recognize `` | 上下文窗口覆盖。桌面已有会话限额，CLI 配置不同。未检出 CLAUDE_CODE_MAX_CONTEXT_TOKENS  入口。 |  |
| CC-251-97d9244b93 [B3002](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7388 | `` Fixed project settings being able to enable detailed beta tracing or raw API body logging, and a lower-scope beta tracing endpoint bypassing an OTLP collector pinned by managed settings or a host app `` | 后续评估。依赖导出器配置及诊断提示。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-248-817cc43ec1 [B2971](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7484 | `` Fixed gateway model discovery (`CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY`) never running when `apiKeyHelper` is the only credential `` | 网关模型发现配置，保留桌面手动配置。未检出 CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY  入口。 |  |
| CC-239-f62ef9190a [B2755](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7709 | `` Fixed `/insights` echoing literal `<message>` tags in its response on some models `` | /insights 未注册。依赖本地历史洞察报告管线。后续验异常记录、空历史及网关响应。 |  |
| CC-239-7761b01668 [B2739](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7693 | `` Fixed Claude Code hanging at startup behind an HTTPS proxy when using Bedrock with an SSO profile and `awsAuthRefresh` — the credential pre-check now honors `HTTPS_PROXY` `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-218-01bdb69bb5 [B2297](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.218 · 8240 | `` Fixed the Bedrock setup wizard failing profile verification for assume-role profiles in partitioned AWS regions and on proxy-only networks `` | 依赖平台登录向导和配置文件。第二批独立验证向导与资料选择。 |  |
| CC-217-609e4d010f [B2269](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.217 · 8271 | `` Fixed managed settings that set `OTEL_EXPORTER_OTLP_ENDPOINT` not governing all signals — lower-scope signal-specific overrides no longer redirect telemetry away from the managed endpoint `` | 后续评估。依赖导出器配置及诊断提示。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-216-7a15b42320 [B2246](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8311 | `` Fixed the Prometheus metrics endpoint (`OTEL_METRICS_EXPORTER=prometheus`) emitting invalid `# UNIT` lines `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-212-cb8faa9a80 [B2157](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8414 | `` Fixed OTLP event log records missing `trace_id`/`span_id` when `TRACEPARENT` is set in SDK/headless mode `` | 后续评估。交互及工具追踪为空实现，涉及父子跨度与耗时。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-212-f8d2abefbf [B2156](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8413 | `` Fixed OpenTelemetry HTTP exports being rejected with 411/400 by Azure Monitor and other endpoints that don't accept chunked transfer encoding `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-211-b2133a3249 [B2105](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.211 · 8450 | `` Fixed background jobs on LLM gateway auth (`ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_BASE_URL`) coming back "Not logged in" after the daemon respawns them `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-207-f9bb037c96 [B2003](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.207 · 8578 | `` Fixed Bedrock repeatedly requesting fresh AWS SSO credentials from IAM Identity Center on every API request `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-206-3d34f6401e [B1984](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.206 · 8613 | `` Bedrock: fixed a multi-minute startup hang when using an `awsCredentialExport` helper on networks with restricted egress `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-200-4a033fffab [B1871](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8722 | `` Fixed background-agent roster issues: transient corruption permanently disabling orphan cleanup, older binaries not preserving fields written by newer versions, and socket auth tokens being stripped during daemon restarts `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-196-35c690190e [B1794](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8817 | `` Fixed `/context` showing 0 tokens for all tool groups on Bedrock `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-174-529699cf5b [B1564](第二百零二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.174 · 9098 | `` Fixed pre-warmed background workers failing with "Could not resolve authentication method" when claimed after sitting idle `` | 依赖后台进程预热及闲置后领取。引入该生命周期时复测凭据更新，桌面本地模型另有入口。 |  |
| CC-174-a9a3ed2521 [B1556](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.174 · 9090 | `` Fixed Bedrock GovCloud regions (`us-gov-*`) deriving the wrong inference profile prefix (`global` instead of `us-gov`), causing 400 errors on derived model IDs `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-163-4207defad3 [B1453](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.163 · 9221 | `` Fixed `claude -p` failing with "ANTHROPIC_API_KEY required" on Bedrock/Vertex/Foundry when `CI=true` and no Anthropic API key is set `` | 托管 SDK 身份或启动检查。第二批核验平台配置和错误提示。 |  |
| CC-154-83a159dbe1 [B1333](第一百五十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9416 | `` Fixed auto mode incorrectly blocking actions with "could not evaluate this action" when the safety classifier ran out of output tokens while reasoning `` | 分类器接入后需区分推理输出耗尽和实际拒绝，避免错误拦截。 |  |
| CC-141-2f1fb40f6b [B1024](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9758 | `` Fixed a race where early OTel spans could be silently dropped in SDK/headless mode with beta tracing enabled `` | 后续评估。交互及工具追踪为空实现，涉及父子跨度与耗时。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-140-b17b10224f [B965](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.140 · 9776 | `` Fixed background service startup failing on machines with enterprise endpoint security by allowing more time `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-140-2e3dacacf7 [B964](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.140 · 9775 | `` Fixed `claude --bg` failing with "connection dropped mid-request" when the background service was about to idle-exit `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-132-a553dc7f1a [B838](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.132 · 9950 | `` Fixed Bedrock and Vertex 400 errors when `ENABLE_PROMPT_CACHING_1H` is set `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-128-2b13dfa1b0 [B771](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10015 | `` Fixed Bedrock default model resolving to `global.*` instead of the region-appropriate prefix `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-122-39c406e143 [B703](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.122 · 10077 | `` Fixed Vertex AI `count_tokens` endpoint returning 400 errors for users behind proxy gateways `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-122-26a59a7c79 [B701](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.122 · 10075 | `` Fixed `/model` not showing the Effort option for Bedrock application inference profile ARNs, and those ARNs not receiving `output_config.effort` `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-121-3f53b45af6 [B681](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.121 · 10115 | `` Fixed `thinking.type.enabled is not supported` error when using Bedrock application inference profile ARNs `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-101-aac5d18e3e [B324](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.101 · 10548 | `` Fixed `/insights` sometimes omitting the report file link from its response `` | /insights 未注册。本地报告文件生成与打开需先提供报告入口，含 Windows 文件占用。 |  |
| CC-101-0b06afd34c [B303](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.101 · 10527 | `` Fixed Bedrock SigV4 authentication failing with 403 when `ANTHROPIC_AUTH_TOKEN`, `apiKeyHelper`, or `ANTHROPIC_CUSTOM_HEADERS` set an Authorization header `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-96-a0d71a0a6d [B196](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.96 · 10662 | `` Fixed Bedrock requests failing with `403 "Authorization header is missing"` when using `AWS_BEARER_TOKEN_BEDROCK` or `CLAUDE_CODE_SKIP_BEDROCK_AUTH` (regression in 2.1.94) `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-91-c2bbad6a7a [B144](第一百五十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.91 · 10725 | `` Fixed JSON schema validation for `permissions.defaultMode: "auto"` in settings.json `` | 权限枚举尚无 auto，启用时同步验证设置架构与运行时接受值。 |  |

<a id="later-4"></a>
### 上下文与内存（5）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-334-e280291fbf [B8608](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 983 | `` Fixed Code Mode counting a script's tool calls toward the context size, which caused early compaction, and sending an image or PDF again after the API rejected it `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-333-0da4297e6f [B8378](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1305 | `` Fixed a workflow script that logs in a tight loop using gigabytes of memory `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-329-45291300e9 [B7767](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1949 | `` Fixed a runaway loop in Code Mode filling the machine's memory; it is now stopped at a limit `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-304-5432d2de47 [B5798](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.304 · 4205 | `` Fixed `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200k` silently setting a 100K window: the variable now accepts `k` and `M` suffixes like `--autocompact`, and warns when a value is out of range or ignored `` | 未知模型、子代理及闲置压缩阈值。未检出 CLAUDE_CODE_AUTO_COMPACT_WINDOW  入口。 |  |
| CC-128-1008f53d6b [B776](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10020 | `` Fixed stale `installed_plugins.json` entries pointing at deleted cache directories polluting PATH `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |

<a id="later-5"></a>
### Shell 与进程（5）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-293-d6dbd7af90 [B5187](第六十八批验收/验收记录.md) | 暂缓 | Mac | 2.1.293 · 4907 | `` Fixed `claude plugin eval` refusing every Bash-granting run on Macs with Docker Desktop (links under `~/.docker/bin`); the refusal now names which part of a credential store held the link `` | 插件评估命令和用例格式。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-154-190365dd70 [B1318](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.154 至 2.1.166 · 9401, 9198 | `` Fixed orphaned `claude --bg-pty-host` processes spinning at 100% CPU after the daemon dies while connected on macOS `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-142-9cb693653c [B1042](第六十二批验收/验收记录.md) | 暂缓 | Mac | 2.1.142 · 9688 | `` Fixed daemon not exiting cleanly after the binary is upgraded (e.g. `brew upgrade`), causing dispatched agents to crash-loop on the deleted path `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-301-97850dfc8e [B5682](第七十批验收/验收记录.md) | 暂缓 | Linux | 2.1.301 · 4328 | `` Fixed stray characters such as `>0q` covering the folder trust prompt, and `>4m` before the shell prompt at exit, in terminals built on VTE older than 0.53 such as MATE Terminal on RHEL 8 `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-199-a3575f4bd3 [B1845](第六十二批验收/验收记录.md) | 暂缓 | Linux | 2.1.199 · 8740 | `` Fixed the background-agent daemon on Linux killing itself and every running agent every ~50 seconds after an unclean shutdown left a corrupted worker record `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |

<a id="later-7"></a>
### 权限与安全（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-329-c01e215acc [B7817](第一百一十八批验收/验收记录.md) | 暂缓 | Mac | 2.1.329 · 1999 | `` Fixed `claude doctor` advising a Keychain unlock inside a macOS sandbox, where unlocking can't help `` | 本机钥匙串提示需在诊断页与实际沙箱条件下复核。 |  |

<a id="later-9"></a>
### Git 与工作树（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-334-b5b79ada62 [B8675](第二十七批验收/验收记录.md) | 暂缓 | Mac | 2.1.334 · 1056 | `` Fixed macOS's dialog for installing the developer tools opening when a mod runs git on a Mac that doesn't have them `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |

<a id="later-11"></a>
### 技能与插件（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-288-a44ec92c4e [B4842](第六十八批验收/验收记录.md) | 暂缓 | Mac+Linux | 2.1.288 · 5310 | `` Fixed `claude plugin install` failing for GitHub-source plugins on macOS and Linux machines with no GitHub SSH key: the clone now falls back to HTTPS and prints a notice `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |

<a id="later-12"></a>
### 桌面与编辑器（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-334-f9f133e1ee [B8576](第九十三批验收/验收记录.md) | 暂缓 | Linux | 2.1.334 · 951 | `` Fixed `/ide` and auto-connect not finding the editor on Linux hosts with no `ps` installed `` | /ide 未注册。非 VS Code 的编辑器选择与自动连接交互暂缓。 |  |
| CC-269-74deddeaf5 [B3570](第三十四批验收/验收记录.md) | 暂缓 | Linux | 2.1.269 · 6813 | `` Fixed the interface being drawn twice in Konsole after returning from an external editor `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |

<a id="later-13"></a>
### 终端界面（32）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-329-f3a2f5f386 [B7796](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.329 · 1978 | `` Fixed `/terminal-setup` turning on "Use Option as Meta key" in Terminal.app on macOS 27, and tips there suggesting Option+Enter instead of Shift+Enter `` | 终端状态栏、标题、通知或首次设置的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-328-de0be8989f [B7653](第七十批验收/验收记录.md) | 暂缓 | Mac | 2.1.328 · 2112 | `` Fixed Cmd+letter being typed into the prompt in terminals that report Cmd `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-327-3ebeb082e9 [B7511](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.327 · 2289 | `` Fixed some garbled rows in tmux with `allow-passthrough` on inside kitty, Ghostty or iTerm2 `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-326-e095680447 [B7293](第七十批验收/验收记录.md) | 暂缓 | Mac+Linux | 2.1.326 · 2610 | `` Fixed leftover hint text in screen reader mode on macOS and Linux after closing the `/permissions` search when the rule list was taller than the terminal `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-326-11a311780a [B7239](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.326 · 2556 | `` Fixed desktop notifications not being sent inside tmux (with `allow-passthrough` on), or to iTerm2 over SSH, on the default setting `` | 终端状态栏、标题、通知或首次设置的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-301-4f23689f61 [B5683](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.301 · 4329 | `` Fixed stray `GOK` text appearing in the prompt at startup in some versions of iTerm2 `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-295-8b76a626aa [B5269](第八十三批验收/验收记录.md) | 暂缓 | Mac | 2.1.295 · 4788 | `` Fixed the cursor landing one character too far after pasting accented text copied from macOS (such as a file name) into the middle of the prompt `` | 提示符字符宽度和光标定位。第二批在 CLI 复核字符序列与换行。 |  |
| CC-292-8464649827 [B5120](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.292 · 4978 | `` Fixed fullscreen mode sending a full-screen clear on every window resize and Ctrl+L when iTerm2 is detected, which may be what filled iTerm2's scrollback with stale pages `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-283-420a0d58f8 [B4351](第七十六批验收/验收记录.md) | 暂缓 | Mac | 2.1.283 · 5834 | `` Fixed Claude's built-in keybindings guide saying chords time out after 1 second instead of 3, and calling `cmd` an alias of `meta`, which could produce `cmd+` shortcuts most terminals never send `` | 终端键位提示。第二批在默认和重绑环境检查显示与按键一致。 |  |
| CC-236-bdf7962374 [B2677](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.236 · 7812 | `` Fixed the Clawd mascot's eyes and feet rendering unevenly in iTerm2 at some font sizes `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-236-f1c969280d [B2671](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.236 · 7806 | `` Fixed terminal tab titles jumping in tmux (iTerm tmux integration): the title is now written only when its text changes instead of animating every 960ms `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-198-c3b4a48031 [B1829](第六十六批验收/验收记录.md) | 暂缓 | Mac | 2.1.198 · 8784 | `` Fixed Cmd+click not opening URLs in fullscreen mode in Warp on macOS `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-191-2c1a5575df [B1743](第七十批验收/验收记录.md) | 暂缓 | Mac | 2.1.191 · 8876 | `` Fixed the welcome splash art overflowing the default 80×24 macOS Terminal window `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-191-9c8162c167 [B1737](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.191 · 8870 | `` Fixed Cmd+click on links in fullscreen mode for Ghostty over ssh/tmux `` | 终端的超链接、粘贴缓冲区或复制协议的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-187-099e6e4959 [B1725](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.187 · 8906 | `` Fixed Cmd+click not opening URLs in fullscreen mode in Ghostty on macOS `` | 终端的超链接、粘贴缓冲区或复制协议的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-181-9c4fd04858 [B1659](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.181 · 9014 | `` Fixed the activity spinner's pulse dwelling on the wrong glyph size in Ghostty `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-160-b38639c19b [B1380](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.160 · 9306 | `` Fixed background agents emitting terminal sync-output markers to terminals that don't support them (Apple Terminal, tmux), causing render artifacts when entering a running agent `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-132-ab92983abd [B831](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.132 · 9943 | `` Fixed Alt+T (thinking toggle) not working on macOS terminals without "Option as Meta" enabled (iTerm2, Terminal.app defaults) `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-119-93e81bf20f [B611](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.119 · 10184 | `` Fixed a stray `p` character appearing at the prompt on startup in macOS Terminal.app via Docker or SSH `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-116-1958e09f41 [B511](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.116 · 10293 | `` Fixed Cmd+Left/Right not jumping to line start/end in terminals that use the Kitty keyboard protocol (Warp fullscreen, kitty, Ghostty, WezTerm) `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-111-8d3c1286e2 [B443](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.111 · 10377 | `` Fixed terminal display tearing (random characters, drifting input) in iTerm2 + tmux setups when terminal notifications are sent `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-110-e447c42913 [B411](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.110 · 10416 | `` Fixed garbled startup rendering in macOS Terminal.app and other terminals that don't support synchronized output `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-101-5ddf12c31b [B316](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.101 · 10540 | `` Fixed `ctrl+]`, `ctrl+\`, and `ctrl+^` keybindings not firing in terminals that send raw C0 control bytes (Terminal.app, default iTerm2, xterm) `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-92-243e26398b [B164](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.92 · 10708 | `` Fixed an issue where the same message could appear at two positions when scrolling up in fullscreen mode (iTerm2, Ghostty, and other terminals with DEC 2026 support) `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-89-1dbf8927a8 [B99](第三十四批验收/验收记录.md) | 暂缓 | Mac | 2.1.89 · 10789 | `` Fixed periodic UI jitter during streaming in iTerm2 when running inside tmux `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-328-087a5cfa08 [B7655](第三十四批验收/验收记录.md) | 暂缓 | Linux | 2.1.328 · 2114 | `` Fixed Shift+Enter in Konsole outside tmux and ssh, and Alt shortcuts on non-Latin keyboard layouts in terminals that speak the kitty keyboard protocol `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-328-0a04c6da56 [B7654](第六十六批验收/验收记录.md) | 暂缓 | Linux | 2.1.328 · 2113 | `` Fixed Ctrl+click opening a link twice in GNOME Terminal, side mouse buttons acting as clicks, and the first wheel notch in the other direction being ignored after a pause, in fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-314-3541c0bd71 [B6128](第八十三批验收/验收记录.md) | 暂缓 | Linux | 2.1.314 · 3725 | `` Fixed pasting an image over SSH to a Linux machine doing nothing silently; the prompt now says to copy the file over and paste its path `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-296-0fd3be02d2 [B5360](第七十批验收/验收记录.md) | 暂缓 | Linux | 2.1.296 · 4668 | `` Fixed a stray `52;c;…` escape sequence printed on screen after copying in older VTE-based terminals such as MATE Terminal `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-269-683e30adcc [B3550](第三十四批验收/验收记录.md) | 暂缓 | Linux | 2.1.269 · 6793 | `` Fixed synchronized output being assumed from the terminal's name in GNOME Terminal and Konsole versions that do not support it `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-147-6d87e752f2 [B1189](第七十批验收/验收记录.md) | 暂缓 | Linux | 2.1.147 · 9560 | `` Fixed GNOME Terminal right-click and middle-click paste not inserting text `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-132-79ab9919ce [B825](第九十三批验收/验收记录.md) | 暂缓 | Linux | 2.1.132 · 9937 | `` Fixed `/usage` Ctrl+S hanging when copying the stats screenshot to the clipboard on Linux/X11 `` | /usage 未注册。CLI 保留独立 cost 与 stats。合并面板、布局与复制待统一入口。 |  |
