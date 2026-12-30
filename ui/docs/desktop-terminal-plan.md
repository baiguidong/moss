# 桌面交互式终端改造方案

对应 [Moss #8](https://github.com/baiguidong/moss/issues/8)。反馈来自 Windows 的 Moss 0.1.75，未取得原始故障日志。后台任务托管见 #7，两个问题分别验收。

## 目标和边界

在桌面主会话中，打开终端、新会话、跟随会话、Codex、Claude Code、OpenCode 默认打开系统终端。设置可改用内置终端。系统终端不可用时显示原因并允许用户选择本次回退。App 自身窗口、App 对话、WebUI、桌面隧道不获得主会话的额外权限。保留远程会话限制和跟随会话的忙碌、只读、记录存在性检查。

| 阶段 | 交付及验收 |
| --- | --- |
| 1. 启动计划 | 保留受管运行时、工程目录、App 启动器与模型代理。Codex 默认使用 `--no-alt-screen`，可切回全屏。只在满足下述条件时提供本次完全放行。 |
| 2. 系统终端 | Windows Terminal 优先，无可用 Windows Terminal 时打开独立 PowerShell 控制台。macOS 默认 Terminal.app，可选 iTerm2。Linux 探测可用终端。脚本、命令行和日志不含模型票据。 |
| 3. 内置终端 | 同一终端在视图重载时重绑原进程，旧请求失效。保留有限的内存输出。明确区分视图断开、主动停止、进程退出和模型错误。 |
| 4. 回归 | 验证六入口、各平台参数、策略、脱敏、失联清理、模型流中断、重连和 WebUI。记录可重现的结果与未覆盖环境。 |

## 安全与生命周期

- 只有来自桌面主窗口、用户点击 Codex、可信会话明确记录为完全放行且当前企业策略允许时，才显示原生确认。默认保留保护，确认后只给这一个实例追加 `--yolo`。它会同时关闭审批和沙箱。启动前复核权限，重启不得沿用上次确认。已运行的 CLI 参数无法原地切换，需退出后重新打开。
- 终端程序的启动命令可能立即结束。由系统窗口内的受管 Node 助手启动实际 Shell 或 App 启动器，继承真实 TTY，通过限时的一次性本地通道取得启动计划并报告启动及退出。上游密钥留在 Moss。握手前允许选择回退，交付后不得在结果不明时自动再启动一份。
- 系统窗口不采集输入和输出，不支持内置终端命令分享。Moss 退出、代理失联或授权撤销时释放代理。不得把临时无输出推断成退出，也不自动重放命令。
- 同一终端使用稳定 ID，每次绑定使用独立请求 ID。诊断只记录时间、事件类型、退出码、信号和必要状态，保留首个异常。输出与诊断分开，诊断不记录对话、完整参数、环境变量、用户目录、令牌或模型地址。

## 验收矩阵

1. Windows 分别在安装和未安装 Windows Terminal 的环境中测试，macOS 测试 Terminal.app 与可选 iTerm2，Linux 测试可用和不可用的终端。六个入口逐一核对目录、运行时、恢复记录与 App 模型连接，覆盖中文、空格、引号和 Shell 元字符。
2. Shell 与 Codex 分别在内置、系统终端连续输出至少三屏。向上滚动、拖选复制、追加输出、返回底部。再关闭滚动选项验证 Codex 原生全屏模式。
3. 默认、只读、计划、允许编辑、不询问、缺失、企业禁止、App 调用与 WebUI 均不自动提权。完全放行分别验证取消、保留保护、单次允许、确认期间权限变更与重启。
4. 注入 CLI 退出、窗口重载、旧请求延迟、权限撤销、模型 HTTP 错误、流中断、短暂断网和主动停止。确认不重复启动、不泄露票据、无残留代理。验证更新与退出清理。
5. 多轮长响应、切换主会话、空闲后续聊、休眠唤醒及渲染进程重建。记录平台、Moss 与 CLI 版本、时长、异常次数及发生问题的终端 ID。模拟结果与现场复现分别记录。

## 实施情况

桌面设置的「基本信息」提供「默认终端」和「保留 Codex 滚动历史」。两个选项对下次启动生效。系统终端启动失败时可选择仅本次使用内置窗口。助手收到启动计划后若失联，先检查原窗口，防止重复启动。

Windows Terminal 首次请求窗口后 5 秒仍未收到任何助手握手时，Moss 只重试一次窗口启动请求。两次请求共享同一个握手凭据，只有首个认证通过的助手可以收到启动计划。交付后不再重试，即使进程启动确认尚未返回。

iTerm2 打开 `Moss.command` 时可能要求确认运行，等待时间为 60 秒。若已超时，请取消旧确认并重新打开。Moss 不修改 iTerm2 的确认设置。

| 模块 | 责任 |
| --- | --- |
| `src/desktop-terminal-launch.mjs` | 仅接受桌面主窗口入口，复核主会话和企业策略，向用户确认本次完全放行。重启、恢复均使用默认保护。 |
| `src/system-terminal-command.mjs` | 为三个桌面平台生成启动命令。工作目录和 App 参数经握手传递，不拼入系统启动命令。 |
| `src/system-terminal.mjs`、`src/system-terminal-helper.mjs` | 创建一次性私有握手文件和本地套接字或命名管道。等待窗口中的助手报告进程状态，超时、退出、撤权或主进程失联时清理。 |
| `src/terminal-runtime.mjs`、`src/apps/app-terminal.mjs` | 托管模型连接、跟踪请求错误、限制诊断字段。普通 Shell 中撤销单个 App 只回收该 App 的连接。 |
| `src/terminal-service.mjs`、`src/renderer-react/TerminalWindow.tsx` | 监控内置进程、重绑视图、保留最近 524,288 个 UTF-16 码元的输出，按序号消除重复数据。关闭窗口会终止内置进程。 |

内置终端的「重新连接」绑定原进程，「重新启动」创建新实例。Codex 退出后可选「恢复会话」，由 `codex resume` 展示历史选择器。系统终端中的 Codex 异常退出时提供同一恢复入口。用户可以复制诊断，里面包含终端 ID、首个异常和最多 48 条近期事件。系统终端无输出回放，保留内容由系统终端管理。

Codex 与 OpenCode 的受管启动器通过 Node 的 `diagnostics_channel` 观察 App 运行目录中的原生子进程。诊断中的 `cli-exit` 表示原生程序退出，`process-exit` 表示启动器或 Shell 退出。如果启动器先消失，已观测到启动但未收到原生退出事件时记录 `cli-exit-unknown`。Claude Code 在启动器进程内运行。普通 Shell 中手动执行的命令不安装此观察模块。

## 本地验证记录

2026-12-30，macOS arm64，本地开发工作区，Codex App 0.1.1，CLI 0.172.0。涉及请求的实验使用本机模拟模型服务，未连接真实账号。

- Terminal.app 六个入口均已通过真实 TTY 测试，中文、空格、单引号、`&` 和 `$` 组成的目录按原值传入。另用受管 Codex 访问本地模拟模型，确认回复、原生退出码、启动器退出码和代理关闭。iTerm2 3.4.9 在手动确认前超时，尚未验证确认后的启动。
- Chromium 145 加载实际 React 组件，26 行可视区域内输出 100 行。默认全屏模式使用备用屏幕，滚轮由 Codex 接管，普通拖选没有选区。启用保留历史后可滚到第一行并拖选，复制回调收到正确文本。再追加 50 行时视口保持原位。重连后第 150 行只出现一次，进程只启动一次。
- Electron 正式渲染包、真实预加载脚本和 PTY 验证了窗口重载保留终端 ID、进程只启动一次、主动停止保留最后输出、诊断不含输出。
- 真实 CLI 在内置 PTY 完成 12 轮模拟响应，用时 137.5 秒，含两次导航重绑和 120 秒空闲。意外退出和模拟模型异常均为 0 次。测试结束后主动发送中断，启动器退出码为 130。
- [Windows Server 2022 CI](https://github.com/baiguidong/moss/actions/runs/52710177614/job/163130284068) 在独立 PowerShell 控制台和便携版 Windows Terminal 1.25.3551.0 各验证了六个入口。两种终端都通过 TTY、目录、受管运行时、代理、跟随记录与退出清理检查。PowerShell 会改变部分目录的字符表示，测试以卷、文件 ID 和相对访问验证目录身份。两种终端另用发布版 Windows Codex App 0.1.1 完成本地模拟模型请求，真实 CLI 和启动器均以 0 退出。
- 模拟启动器统一返回 1 时，原生子进程的退出码 73 与 SIGTERM 仍能分别记录。Windows 专项测试覆盖退出码，信号通过 macOS 子进程验证。
- 单元测试覆盖系统命令参数、一次性握手、无效连接、超时、交付后失联、撤权隔离、HTTP 401、流中断、主动停止和权限矩阵。手工模拟没有证明 Windows 用户原始意外停止的根因。
- 在 `origin/main` 的 `b934b7f93` 上单独应用本次终端补丁，UI 类型与合约检查通过。完整 UI 测试通过 2,167 项，其中 Bun 1,872 项、Node 295 项。含并行截图改动的开发目录另有一项截图测试在 `frame.image.toBitmap` 处失败，独立目录未出现该错误。

### 从仓库根目录复测

```sh
bun run --cwd ui check
bun run --cwd ui test
bun run --cwd ui build:direct
bun run --cwd ui build:renderer
ui/node_modules/.bin/electron ui/tests/terminal-window.electron.mjs
```

运行 `node --test ui/tests/system-terminal.smoke.mjs` 为六个入口打开真实终端，使用本地探针验证 TTY、目录、恢复路径、启动参数、模型代理授权和退出清理。测试使用独立工作目录，不连接外部模型。

- Windows 始终测试独立 PowerShell 控制台，检测到 `wt.exe` 时再测试 Windows Terminal。
- macOS 默认测试 Terminal.app。设置 `MOSS_TEST_TERMINAL_HOST=iterm2` 可测试 iTerm2，需在场处理每次运行确认。
- 无桌面的 Linux 需安装 xterm、Xvfb 和 xauth，运行 `xvfb-run -a node --test ui/tests/system-terminal.smoke.mjs`。

运行 `node ui/tests/native-codex.smoke.mjs <Codex App 的 dist/launcher.mjs 绝对路径>` 验证真实 Codex App。该测试只模拟模型端响应，检查真实 CLI 写入的回复、原生退出码、启动器退出码、代理关闭和脱敏。Windows 上需要 `wt.exe`，会同时验证两种终端。

### 发布前仍需验收

在 Windows 桌面手工验证 Codex 的滚轮、选中复制、持续输出与睡眠唤醒。记录 Windows 版本、默认终端、CLI 版本、终端 ID 和首次故障时间。Windows Server 的自动化结果不能代替原反馈机器的交互验收。Linux 桌面、iTerm2 与真实模型长时运行仍待实测。
