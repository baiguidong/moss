# Claude Code 迁移台账 · Windows

[分工与验收规则](<Claude Code 迁移续接说明.md>) · [macOS 组](<Claude Code 迁移台账-macOS.md>) · [整体台账](<Claude Code 迁移台账.xlsx>) · [Windows 验证记录](#win-review)

**分工时有 1204 项在列**，含 1157 项待核对、47 项部分覆盖。另有 731 项暂缓。以下仅分配 Fix / Bug，待核对项须先复现。

主修 Windows、PowerShell、Git Bash、WSL、Shell、文件、Git、终端、桌面、技能、钩子、配置和权限。Windows 专属问题可跨模块，例如本地 MCP 进程挂起。

## 批量核对进度

当前按工作行第二列统计。1204 项在列，已迁移 67，部分覆盖 108，样本一致 29，已核对待复现 738，已发现差异 0，环境受限 262，待核对 0。另有 731 项暂缓。下方分类索引沿用分工时快照。

**变基后复核**　[提交对照](Windows验收/变基对照.md)保留前十批实际测试版本。监控任务停止测试按新版进程管理约定区分已确认退出和无法确认退出，六模块联合回归 25 项通过、3 项跳过。[B6949](Windows验收/CC-325-fa120e9456/验收记录.md) 已按官方文档区分 Windows 下 VS Code 和 JetBrains 的默认快捷键，六个断言通过，尚未实测 IDE 插件。

- [B5359](Windows验收/CC-296-b5e0311bf6/验收记录.md) 补验追踪记录。旧版请求预览、结构化请求和元数据均保留虚构敏感值，6d2d05e1 已修复。共享导出仍待验。
- 从 5961b5ba 启动的完整核心回归，Node 9 项通过，Bun 1601 项通过、17 项跳过、0 失败。后加的快捷键与追踪修复另跑四文件 20 项通过。最终 CLI 和 Electron 构建成功。Windows 本机服务端构建受 credentials/store.go 中的 syscall.Stat_t 限制，Linux amd64 目标构建通过。

**第 10 批**　以 `51b95343` 为起点，初筛最后 132 个编号，含保留原验收链接的 [B8430](Windows验收/CC-333-e3cdbea5c2/验收记录.md)。新增已迁移 1 项，已核对待复现 101 项，环境受限 30 项。另将第五批的 B9192 从已核对待复现更新为已迁移，未重复计入本批初筛数。

- [B2023](Windows验收/CC-208-2c5c1bc568/验收记录.md) 与 [B9192](Windows验收/CC-339-cf5642a988/验收记录.md) 共用 `575e2d6e` 修复。官方 2.1.346 与新版在六组独立 CLI 请求中的 max_tokens 一致，单测 18 个断言通过，CLI 和桌面运行时构建成功。
- 十批共初筛 1032 个不同编号。已核对待复现包括仅定位代码或已有测试未触发目标条件的记录。环境受限包括缺少平台、宿主、账号或必要样本的情况。B909 的原文只有 Internal fixes，未推定涉及的功能。
- 待核对清零仅说明初筛结束。后续应先复核已发现差异和部分覆盖的分支，再依照各项验收记录补齐复现和回归。

**第 9 批**　以 `85618f37` 为起点，核对 B7210 至 B1186 范围内的 100 个编号。样本一致 1 项，已核对待复现 73 项，环境受限 26 项。

- [B1696](Windows验收/CC-186-1800a73cb8/验收记录.md) 在 Windows ConPTY 中对照删除线、近似数、行内代码和粗体。两端都保留双波浪线，未观测到删除线样式。仅记录当前版本实测行为。
- 其余条目记录输入焦点、审批事件、渲染和服务端依赖的排查入口及复测条件。未进行逐项端到端验证。

**第 8 批**　以 `a73c6323` 为起点，核对 B8359 至 B7212 范围内的 100 个编号。部分覆盖 1 项，已核对待复现 77 项，环境受限 22 项。

- [B947](Windows验收/CC-139-9899811616/验收记录.md) 修复两份文件的差异片段在换行处多计一行。直接验证 300 行和超长单行，文件编辑、写入与差异联合测试 20 项通过、1 项跳过。两轮 CLI 对照未触发外部变更附件。
- 其余项目对照终端输入、渲染和事件处理代码，按工作行记录待测输入和环境条件，未将代码定位计作实测通过。

**第 7 批**　以 `1f0e6ccf` 为起点，核对 B5693 至 B8428 范围内的 100 个编号。已迁移 2 项，部分覆盖 2 项，已发现差异 1 项，已核对待复现 57 项，环境受限 38 项。

- [B2579](Windows验收/CC-233-813cbb108e/验收记录.md) 和 [B951](Windows验收/CC-139-0dbd22a5ce/验收记录.md) 验证具名参数中的字面量和特殊字符。技能回归 8 项通过，CLI 及独立桌面验证通过。
- [B1430](Windows验收/CC-162-bd483c0ae2/验收记录.md) 验证官方插件收到的查询与 Moss 工具发送的参数，Moss 插件发现入口仍待验。B6949 的 Windows 快捷键文字为静态差异，尚缺实际绑定核对。
- 另修复 Monitor 达到事件上限后仍投递尾部半行。`a2bdefc0` 的 Monitor 回归 7 项通过，新增半行样本修复前收到两条、修复后只收到一条。
- 两次重叠运行使用了相同日志路径，未将该日志用于统计。修复后以独立日志重新执行完整核心回归，Node 9 项通过，Bun 1595 项通过、16 项跳过、0 失败，共 350 个 Bun 测试文件。单项上限 90 秒。

**第 6 批**　以 `515e11d2` 为起点，核对 B1179 至 B5743 范围内的 100 个编号。已迁移 1 项，部分覆盖 2 项，已核对待复现 81 项，环境受限 16 项。

- [B8791](Windows验收/CC-335-2a3d62c9ff/验收记录.md) 在 color.ui=always 时核对官方和新版的请求，状态和最近提交均无控制码。Git 上下文 3 项测试通过，CLI 和桌面运行时构建通过。
- [B1179](Windows验收/CC-147-dc5c815578/验收记录.md) 的普通和代理工作树清理分别通过真实联接回归，外部目标完好。B5681 复用具名参数长度与数量对照，重复展开的内存峰值仍待实测。其余编号按源码、回归覆盖范围和复现条件初筛。

**第 5 批**　以 `2c23babd` 为起点，核对 B1551 至 B1274 范围内的 100 个编号。已迁移 2 项，部分覆盖 2 项，已核对待复现 75 项，环境受限 21 项。

- [B6588](Windows验收/CC-321-0f662ab342/验收记录.md) 保留未暂存状态的首列空格。[B6587](Windows验收/CC-321-5306625c07/验收记录.md) 在状态读取失败时保留分支与最近提交。官方与新版三组请求正文一致，Git 上下文测试 3 项通过，CLI 与桌面运行时构建通过。
- 复用 B4026 的旧配置回放与 B8656 的退出提示回放，分别记录 B4162 和 B7528 尚未覆盖的条件。其他项按代码路径和触发条件初筛。

**第 4 批**　以 `977684fd` 为起点，按原顺序核对 B879 至 B1697 范围内的 100 个待核对编号。已迁移 2 项，部分覆盖 3 项，已核对待复现 63 项，环境受限 32 项。

- [B8054](Windows验收/CC-331-0d856ccce1/验收记录.md) 处理数字行号，CLI 六组和桌面三组均按请求正文核验。文件引用测试 4 项通过。
- [B269](Windows验收/CC-98-5e72564e2a/验收记录.md)、[B258](Windows验收/CC-98-05ece671d4/验收记录.md) 和 [B805](Windows验收/CC-129-9e879d1fc8/验收记录.md) 复用同一组 10 条命令，对照官方 2.1.346。修复后外部模式文件读取被阻止，正常分隔符与项目内授权创建可用。B3182 仅覆盖其中的模式文件分支。Bash 权限测试 18 项通过，CLI 和桌面运行时构建通过。
- 其余项目逐项核对代码入口、相关测试与下一次需要的场景。未在本批实测的分支保留待复现或环境受限状态。
- 第四批全量回归首次仅 MCP 初始化期间的全局清理测试超时。单跑耗时 6.83 秒。`325197c1` 在 Windows 分开限制隔离进程启动和清理，清理仍限 7.5 秒并检查子进程退出。复跑该项 6.39 秒，Node 9 项通过，Bun 1590 项通过、16 项跳过、0 失败，单项上限 90 秒。

**第 3 批**　以 `4000ab83` 为起点，按原顺序核对 B8650 至 B888 范围内的 100 个待核对编号。已迁移 1 项，部分覆盖 2 项，样本一致 1 项，已核对待复现 69 项，环境受限 27 项。

- [B6213](Windows验收/CC-316-2a1427a37c/验收记录.md) 修复快照误启用 onecmd。使用临时启动文件、无配置对照和文件标记，确认子脚本能执行第二行。B2241 中文和带重音参数样本一致。
- [B5979](Windows验收/CC-310-ebadaa0f76/验收记录.md) 与 [B5544](Windows验收/CC-299-4b69115db7/验收记录.md) 复用官方 2.1.346 记录。会话内移走 Bash 副本后，默认 PowerShell 能执行全引号审批钩子。未实测整机未安装 Git Bash 的启动路径。
- 第二批完成后的核心回归 Node 9 项通过，Bun 1582 项通过、16 项跳过。第三批钩子 44 项通过，快照 4 项通过、2 项跳过，CLI 和桌面运行时构建通过。其余条目保留具体复现条件或环境缺口。

**第 2 批**　以 `6db7753e` 为起点，按原顺序核对 B2824 至 B8925 范围内的 100 个待核对编号，含优先区 95 项。已迁移 3 项，部分覆盖 1 项，已核对待复现 74 项，环境受限 22 项。

- 官方 2.1.346、旧版和修复版分别验证负数配色、损坏的 API 确认记录和 205 行表格。修复见 [B7684](Windows验收/CC-328-e3fa4f15b9/验收记录.md)、[B3917](Windows验收/CC-277-373007a1c4/验收记录.md) 和 [B2024](Windows验收/CC-208-0bdf5e8439/验收记录.md)。
- 复用 B742、B3379、B2505 的 Windows 历史验收，其他条目按源码入口、相关回归和缺失条件初筛。初筛不代表实际复现。CLI 和桌面运行时构建通过。

**第 1 批**　以 `2e94ba5f` 为起点，按原顺序核对 B6996 至 B7125 范围内的前 100 个待核对编号，含 6 项已有 Windows 对照记录。已迁移 2 项，部分覆盖 1 项，已核对待复现 69 项，环境受限 28 项。

- 官方 2.1.346 与 Moss CLI 采用临时目录，在普通权限下连续核对 9 条 Bash 命令，另测一次技能正文和工具提示。证据对应 B6996、B2179、B2177、B2893、B6601、B2480。修复 [B2177](Windows验收/CC-214-052cf0d68c/验收记录.md) 和 [B2893](Windows验收/CC-246-e9b0090ebc/验收记录.md) 后复跑命令组。
- B8381 复用 B8886 的终端展开记录，缺少内存峰值。B1452 的 [第 296 批](第二百九十六批验收/验收记录.md) 和 Windows 记录都只对照了有限时长的命令。
- 已核对待复现包括代码入口和现有断言的排查。只有记录中明确标注实测的条件才算执行过。环境受限项保留所缺的系统、宿主、账号或外部数据，具备条件后再测。
- 追加 6 条命令验证逻辑或、引号、组合、10000 与 10001 字符和后续恢复。官方与修复版的执行或拦截结果一致。同步锁定依赖并修正 Windows 测试后，Node 9 项通过，Bun 1579 项通过、16 项跳过、0 失败，单项上限 90 秒。CLI 和桌面运行时构建通过。本批未执行完整 UI 套件。

## 接手顺序

1. [B9207](#b9207) 核对云盘配置文件仅在线、读取失败时，默认值是否覆盖原文件。
2. [B9555](#b9555) 核对 PowerShell 5.1 管道脚本丢首条命令。旧版终端鼠标悬停单独记录。
3. [B9313](#b9313) 核对本地 Python MCP 服务拉起 Git 后是否挂起。先查 3f9365eb 的超时修复。
4. [B9452](#b9452) 核对在已有技能目录中新写入技能后，首次调用是否报 Unknown skill。

先查对应 CC 编号的已有提交和验收记录，按官方 REA、旧版复现、修复、回归、适用的桌面 CDP 顺序验证。遇到需要产品决定或缺原生环境的分支，记下缺口，继续下一项。

- 仅本组修改下方工作行。认领和完成都改同一行，更新状态、负责人、提交与证据。按 CC 编号合并，保留原分区与原注，统计和目录为分工时快照。
- 每个独立修复一次本地提交。可批量回写，证据放在 `Windows验收/<CC编号>/验收记录.md`。另一组复验时只写本组证据，主修人汇总。
- B 为工作簿行，版本后为「官方逐条」行号。无链接的 B 行沿用[第 52 批](第五十二批验收/验收记录.md)。平台为排查线索，按原文和实际环境确认。单验要求见整体台账 J、K 列。
- 带 Win 标注的 30 项可查 Windows 原记录。原注保留当时结论，优先看后续实测。仅关联文件不算通过。
- ¹ 原报告仅本机可见，路径为 `output/claude-code-20261214/剩余修复排查-第二轮/排查报告.md`。

## 分类索引

| 主修类别 | [优先核对](#priority) | [部分覆盖](#partial) | [其他待核对](#pending) | [暂缓](#later) |
|---|---:|---:|---:|---:|
| Shell 与进程 | [64](#priority-5) | [8](#partial-5) | [154](#pending-5) | [52](#later-5) |
| 文件与搜索 | [19](#priority-6) | [6](#partial-6) | [41](#pending-6) | [11](#later-6) |
| 权限与安全 | [17](#priority-7) | [3](#partial-7) | [54](#pending-7) | [14](#later-7) |
| 配置与项目说明 | [8](#priority-8) | [4](#partial-8) | [36](#pending-8) | [2](#later-8) |
| Git 与工作树 | [18](#priority-9) | [5](#partial-9) | [77](#pending-9) | [23](#later-9) |
| 钩子 | [13](#priority-10) | [6](#partial-10) | [62](#pending-10) | [51](#later-10) |
| 技能与插件 | [10](#priority-11) | [5](#partial-11) | [67](#pending-11) | [156](#later-11) |
| 桌面与编辑器 | [21](#priority-12) | [3](#partial-12) | [48](#pending-12) | [17](#later-12) |
| 终端界面 | [70](#priority-13) | [4](#partial-13) | [239](#pending-13) | [330](#later-13) |
| 启动与其他运行时 | [22](#priority-14) | [2](#partial-14) | [95](#pending-14) | [55](#later-14) |
| MCP | [1](#priority-0) | 0 | 0 | [1](#later-0) |
| 会话与历史 | [2](#priority-1) | 0 | [6](#pending-1) | [14](#later-1) |
| 任务与子代理 | 0 | 0 | [2](#pending-2) | [5](#later-2) |
| 模型与请求 | [5](#priority-3) | [1](#partial-3) | [2](#pending-3) | 0 |
| 上下文与内存 | [4](#priority-4) | 0 | 0 | 0 |
| **合计** | 274 | 47 | 883 | 731 |

<a id="priority"></a>
## 优先核对（274）

<a id="priority-5"></a>
### Shell 与进程（64）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9555"></a>CC-346-b6e3a10898 B9555 | 部分覆盖 | Win | 2.1.346 · 52 | `` Windows: Fixed scripts that Claude pipes to another program in Windows PowerShell 5.1 losing their first command, and mouse hover in fullscreen in older versions of Windows Terminal `` | 数据丢失 | Codex（Windows） 16e9cd5 修复 5.1 管道首行中文路径和 BOM，CLI、桌面 CDP 通过。旧终端悬停待验。[验收](Windows验收/CC-346-b6e3a10898/验收记录.md) |
| CC-316-855f1c576c B6237 | 已迁移 | Win | 2.1.316 · 3674 | `` Windows: Fixed the Bash tool losing your aliases and functions in Git Bash when the rc file sets errexit and pipefail and only winpty aliases, or none, are defined `` | 数据丢失 | Codex（Windows） 7e437339 修复严格模式下过滤后无别名导致快照失效，三组 CLI 和桌面 CDP 通过。[验收](Windows验收/CC-316-855f1c576c/验收记录.md) |
| CC-290-199e0a3cf0 B5001 | 部分覆盖 | 共享 | 2.1.290 · 5136 | `` Fixed the Bash tool occasionally losing shell aliases, functions and plugin PATH entries for a whole session when its first command ran seconds after startup on a new config directory `` | 数据丢失 | Codex（Windows） 778cb02b 修复 Git Bash 函数快照超时，延迟执行 CLI、桌面 CDP 已验。插件 PATH 待查。[验收](Windows验收/CC-290-199e0a3cf0/验收记录.md) |
| CC-287-9c79aadafb B4713 | 样本一致 | 共享 | 2.1.287 · 5375 | `` Fixed a dangerous `rm` (such as one on `/` or the home directory) losing its always-ask safeguard when the same command also redirected output to a `~` or wildcard path `` | 数据丢失 | Codex（Windows） 命令替换目标配合三种输出重定向均保持审批，系统目录字面量未执行。[验收](Windows验收/CC-287-9c79aadafb/验收记录.md) |
| CC-232-2cc81b9575 B2533 | 已迁移 | Win | 2.1.232 · 7942 | `` Fixed a PowerShell permission bypass where variable-writing parameters could silently overwrite `$PSDefaultParameterValues` and redirect later commands' file access `` | 数据丢失 | Codex（Windows） a7103f50 写入 PowerShell 默认参数变量前请求审批，普通变量仍可用。CLI 和桌面通过。[验收](Windows验收/CC-232-2cc81b9575/验收记录.md) |
| CC-325-dc47555252 B6996 | 已核对待复现 | 共享 | 2.1.325 · 2819 | `` Fixed a gap in Bash permission checks where some compound commands could run without asking; these now ask for permission `` | 权限与隐私 | Windows · 批量核对 1 · 普通 echo 复合命令两端均执行。仍需对齐第二段单独要求审批的输入。 [验收](Windows验收/CC-325-dc47555252/验收记录.md) |
| CC-323-20731fb267 B6717 | 已核对待复现 | 共享 | 2.1.323 · 2945 | `` Fixed a case where Bash permission checks missed part of a command `` | 权限与隐私 | Windows · 批量核对 1 · 现有测试区分切目录和后续 Git 调用，原文漏审片段的语法未给出。 [验收](Windows验收/CC-323-20731fb267/验收记录.md) |
| CC-323-1fd32b2de4 B6713 | 已核对待复现 | 共享 | 2.1.323 · 2941 | `` Fixed a case where Bash permission checks judged an `rm` from the wrong folder and skipped the dangerous-removal prompt under bypass permissions or a Bash allow rule `` | 权限与隐私 | Codex（Windows） 只测可丢弃子目录，未确认命中危险目标保护。[验收](Windows验收/CC-323-1fd32b2de4/验收记录.md) |
| CC-323-51328cff53 B6696 | 环境受限 | 共享 | 2.1.323 · 2924 | `` Fixed a session on an API key, auth token or workload identity from its shell (not a setup token) moving to another sign-in in the background; it now stops and says so `` | 权限与隐私 | Windows · 批量核对 1 · 需两套隔离身份及后台会话交接，验证源身份消失时停止并通知。 [验收](Windows验收/CC-323-51328cff53/验收记录.md) |
| CC-321-1139b66e07 B6550 | 样本一致 | 共享 | 2.1.321 · 3198 | `` Fixed a case where Bash permission checks judged a file write from the wrong folder and didn't prompt `` | 权限与隐私 | Codex（Windows） 普通和 builtin cd 后重定向均要求审批，控制文件正常。[验收](Windows验收/CC-321-1139b66e07/验收记录.md) |
| CC-319-32d2f2d425 B6485 | 已核对待复现 | 共享 | 2.1.319 · 3394 | `` Fixed a Bash permission bypass where a crafted environment prefix could hide part of a command from permission checks `` | 权限与隐私 | Windows · 批量核对 1 · 现有断言针对赋值前缀与搜索状态。需比对带环境前缀时审批所见的完整命令。 [验收](Windows验收/CC-319-32d2f2d425/验收记录.md) |
| CC-309-04e40e1de9 B5944 | 样本一致 | Win | 2.1.309 · 4027 | `` Windows: Fixed PowerShell permission checks auto-approving some `Set-Location` or `cd` commands that target the current directory and carry extra arguments; these now prompt for approval `` | 权限与隐私 | Codex（Windows） 默认权限 8 条单命令及 4 条组合命令判断一致，路径输出差异另查。[验收](Windows验收/CC-309-04e40e1de9/验收记录.md) |
| CC-309-4d11284479 B5909 | 部分覆盖 | 共享 | 2.1.309 · 3992 | `` Fixed Bash permission checks not prompting for some compound commands that change directory before running git when the `cd` is wrapped or prefixed, as they do for a plain `cd` `` | 权限与隐私 | Codex（Windows） 934f828a 仅允许 builtin cd 后接 Git 仍需审批，CLI、桌面均保留原目录，其他包装器待核。[验收](Windows验收/CC-309-4d11284479/验收记录.md) |
| CC-309-ee197d80b9 B5908 | 部分覆盖 | 共享 | 2.1.309 · 3991 | `` Fixed the Bash permission check trusting a variable set by a command whose redirect can fail to open `` | 权限与隐私 | Codex（Windows） 45eba572 文件重定向后不再信任未必生效的变量赋值，CLI 和桌面审批通过。[验收](Windows验收/CC-309-ee197d80b9/验收记录.md) |
| CC-296-8bcc15290a B5392 | 部分覆盖 | Win | 2.1.296 · 4701 | `` Windows: Fixed `rm -rf /c/Users/<name>` in Git Bash not asking in bypass permissions mode `` | 权限与隐私 | Codex（Windows） 0ec2999d 识别 Git Bash `/c/Users/<name>` 和 Windows 用户目录为 bypass 不可绕过的安全检查。修后 CLI 阻止删除。官方默认模式已验，官方 bypass 对真实存在用户目录未执行，保留安全边界。[验收](Windows验收/CC-296-8bcc15290a/验收记录.md) |
| CC-296-65695c17ff B5374 | 部分覆盖 | 共享 | 2.1.296 · 4682 | `` Fixed Bash permission checks auto-approving some commands that assign the `BASH_ARGV0` shell variable and then use it; these now prompt for approval `` | 权限与隐私 | Codex（Windows） 2b67d570 BASH_ARGV0 赋值后读取需审批，已验语法解析开启时的 CLI 和桌面。[验收](Windows验收/CC-296-65695c17ff/验收记录.md) |
| CC-296-b5e0311bf6 B5359 | 部分覆盖 | 共享 | 2.1.296 · 4667 | `` Fixed secret redaction in shared transcripts and debug logs missing some values that follow a key with no value, including in JSON written inside a shell string `` | 权限与隐私 | Codex（Windows） e4f41bc6 调试日志内嵌 JSON 脱敏，6d2d05e1 补齐追踪预览、结构化请求和元数据，共享导出待验。[验收](Windows验收/CC-296-b5e0311bf6/验收记录.md) |
| CC-288-96f2c61053 B4852 | 部分覆盖 | 共享 | 2.1.288 · 5320 | `` Fixed a dangerous `rm` (such as one on `/` or the home directory) inside a `bash -c` or `sh -c` script running without a prompt in bypassPermissions mode or under a shell allow rule (anthropics/claude-code#96300) `` | 权限与隐私 | Codex（Windows） c425af9d 静态 bash/sh 脚本中替换目标递归删除需审批，危险字面量等分支待核。[验收](Windows验收/CC-288-96f2c61053/验收记录.md) |
| CC-288-fab4e7a6c4 B4826 | 部分覆盖 | 共享 | 2.1.288 · 5294 | `` Fixed Bash tool permission check to prompt before a `BASHPID` assignment whose value the shell would evaluate as arithmetic, instead of allowing it silently `` | 权限与隐私 | Codex（Windows） 3ec70163 BASHPID 数字和算术赋值需审批，已验语法解析开启时的 CLI 和桌面。[验收](Windows验收/CC-288-fab4e7a6c4/验收记录.md) |
| CC-288-170e649275 B4813 | 已核对待复现 | 共享 | 2.1.288 · 5281 | `` Fixed auto mode denials pointing Claude at a Bash permission rule when the blocked tool was not Bash `` | 权限与隐私 | Windows · 批量核对 1 · 拒绝通知已有来源过滤。仍需非 Bash 工具被自动模式拒绝后的规则建议。 [验收](Windows验收/CC-288-170e649275/验收记录.md) |
| CC-285-6726802bdd B4536 | 样本一致 | Win | 2.1.285 · 5604 | `` Fixed the PowerShell tool's permission check skipping deny and ask rules, and caching that failure for later checks, when its command parser failed to start (for example when the machine was out of memory) `` | 权限与隐私 | Codex（Windows） 解析器不可用和 1ms 超时替代场景中，deny/ask 均保留，瞬态失败缓存可重试。未实测真实内存耗尽。[验收](Windows验收/CC-285-6726802bdd/验收记录.md) |
| CC-281-1613d6e9f9 B4189 | 已迁移 | Win | 2.1.281 · 6086 | `` Windows: Fixed Bash commands that write to `$TMPDIR/…` failing with "Permission denied" `` | 权限与隐私 | Codex（Windows） 073222e8 补齐 Git Bash 默认临时目录，显式值保留，CLI 与桌面读写通过。[验收](Windows验收/CC-281-1613d6e9f9/验收记录.md) |
| CC-274-c836a1057f B3783 | 部分覆盖 | 共享 | 2.1.274 · 6525 | `` Fixed Bash permission checks for commands that loop over or assign certain special shell variables; these commands now ask for permission `` | 权限与隐私 | Codex（Windows） 5932c0bc BASH_ARGV0 和 BASHPID 循环赋值需审批，已验语法解析开启时的 CLI 和桌面。[验收](Windows验收/CC-274-c836a1057f/验收记录.md) |
| CC-273-41201a5f21 B3694 | 部分覆盖 | 共享 | 2.1.273 · 6595 | `` Fixed Bash commands the permission checker cannot fully analyze skipping the prompt under `permissions.blockReadsOutsideWorkingDirectories`, and a subshell hiding a dangerous `rm` in bypass mode `` | 权限与隐私 | Codex（Windows） f1eec684 Bash 直接越界读取拒绝，计算路径需审批。CLI、独立桌面已验，未覆盖全部命令。[验收](Windows验收/CC-273-41201a5f21/验收记录.md) |
| CC-271-acd0ec5a35 B3624 | 部分覆盖 | 共享 | 2.1.271 · 6682 | `` Fixed Bash commands with two directory changes, a subshell, or a `cd`+`git` chain skipping the prompt under `permissions.blockReadsOutsideWorkingDirectories` in bypass and auto mode `` | 权限与隐私 | Codex（Windows） f1eec684 开启读取限制后复杂目录切换及子 Shell 保持审批，未实测 auto。[验收](Windows验收/CC-271-acd0ec5a35/验收记录.md) |
| CC-271-744a2fd3bc B3623 | 已核对待复现 | 共享 | 2.1.271 · 6681 | `` Fixed Bash permission checks so that shell variable declaration flags cannot misrepresent the command being run `` | 权限与隐私 | Windows · 批量核对 1 · 声明解析与权限检查分开，需对照声明选项是否改变待审批的变量赋值范围。 [验收](Windows验收/CC-271-744a2fd3bc/验收记录.md) |
| CC-271-f5e7cc9e9f B3621 | 已核对待复现 | 共享 | 2.1.271 · 6679 | `` Fixed Bash permission checks missing the file that `fmt`, `column` and similar commands read when it follows an option the checker doesn't recognize `` | 权限与隐私 | Windows · 批量核对 1 · 现有读取拒绝用例未包含 fmt、column 未知选项后的文件参数。 [验收](Windows验收/CC-271-f5e7cc9e9f/验收记录.md) |
| CC-251-7dc8f6f695 B3033 | 已核对待复现 | 共享 | 2.1.251 · 7419 | `` Fixed Bash permission checks auto-approving commands that assign an arithmetic expression to an integer shell variable (e.g. `OPTIND=1/0`, `RANDOM=2+2`); these now prompt for approval `` | 权限与隐私 | Windows · 批量核对 1 · 赋值语法已有独立处理。需对比整数变量表达式与普通字符串赋值的审批结果。 [验收](Windows验收/CC-251-7dc8f6f695/验收记录.md) |
| CC-247-37e02d711f B2923 | 环境受限 | 共享 | 2.1.247 · 7521 | `` Fixed the Bash sandbox's after-command cleanup deleting a dotfile-managed `~/.claude/settings.json` symlink (nix/home-manager, stow) when it is repointed outside the sandbox's writable area `` | 权限与隐私 | Windows · 批量核对 1 · 需要支持原生沙箱和 dotfiles 的宿主，重定向设置链接后检查清理是否保留链接。 [验收](Windows验收/CC-247-37e02d711f/验收记录.md) |
| CC-246-e9b0090ebc B2893 | 已迁移 | 共享 | 2.1.246 · 7588 | `` Fixed Bash permission checks to always require approval for malformed commands with a dangling `&&` or `\|\|` operator `` | 权限与隐私 | Windows · 批量核对 1 · f5c9df80 缺失右侧命令时不再直接执行左侧。普通组合和引号内文本通过。 [验收](Windows验收/CC-246-e9b0090ebc/验收记录.md) |
| CC-232-1165438783 B2534 | 部分覆盖 | Win | 2.1.232 · 7943 | `` Fixed a Windows permission bypass where Git Bash followed Cygwin-style symlinks that path validation saw as regular files; writes through them now require permission approval `` | 权限与隐私 | Codex（Windows） c7e029a1 Git Bash 的 sys 和 lnk 写入需审批，CLI、桌面和父目录样本通过。[验收](Windows验收/CC-232-1165438783/验收记录.md) |
| CC-223-0ef313d459 B2404 | 已核对待复现 | 共享 | 2.1.223 · 8108 | `` Fixed a Bash permission bypass where a crafted command could hide parts of itself from permission checks `` | 权限与隐私 | Windows · 批量核对 1 · 改写参数会复核规则。缺少原条目中隐藏命令片段的具体输入。 [验收](Windows验收/CC-223-0ef313d459/验收记录.md) |
| CC-221-d72ee38a8d B2346 | 已迁移 | Win | 2.1.221 · 8156 | `` Fixed PowerShell permission checks mishandling paths containing quote characters on Windows; such paths now prompt for approval `` | 权限与隐私 | Codex（Windows） 3412aded 含引号的文件名要求审批，普通引号包裹的路径正常读取。CLI 和桌面通过。[验收](Windows验收/CC-221-d72ee38a8d/验收记录.md) |
| CC-216-3f96cc40b0 B2233 | 已核对待复现 | 共享 | 2.1.216 · 8298 | `` Fixed Bash command permission checking for compound statements with redirects inside `&&` lists or negations `` | 权限与隐私 | Windows · 批量核对 1 · 已有输出重定向拒绝用例，缺少取反和逻辑组合内的文件规则对照。 [验收](Windows验收/CC-216-3f96cc40b0/验收记录.md) |
| CC-214-ed7cd5357b B2179 | 已核对待复现 | 共享 | 2.1.214 · 8338 | `` Fixed Bash permission checks to no longer auto-approve certain `help` and `man` commands that could run unsafe options, command substitutions, or backslash paths `` | 权限与隐私 | Windows · 批量核对 1 · help echo 在两端都返回帮助。未测非常规选项、替换与反斜线路径。 [验收](Windows验收/CC-214-ed7cd5357b/验收记录.md) |
| CC-214-052cf0d68c B2177 | 已迁移 | 共享 | 2.1.214 · 8336 | `` Fixed Bash permission checks misjudging very long commands — commands over 10,000 characters now always prompt instead of running automatically `` | 权限与隐私 | Windows · 批量核对 1 · c8473271 解析上限外要求审批，10000 字符仍可解析，显式拒绝优先。 [验收](Windows验收/CC-214-052cf0d68c/验收记录.md) |
| CC-214-199bcac4a0 B2176 | 已核对待复现 | 共享 | 2.1.214 · 8335 | `` Fixed Bash permission checks to fail closed on file-descriptor redirect forms that bash parses differently than the permission analyzer `` | 权限与隐私 | Windows · 批量核对 1 · 重定向已有独立校验，尚需对照不同文件描述符形式下的解析结果。 [验收](Windows验收/CC-214-199bcac4a0/验收记录.md) |
| CC-214-e84e01a3e1 B2175 | 已核对待复现 | Win | 2.1.214 · 8334 | `` Fixed a permission-check bypass affecting commands run in Windows PowerShell 5.1 sessions `` | 权限与隐私 | Windows · 批量核对 1 · PowerShell 删除目标保护已有回归。原文未给出可定位的 5.1 专属语法。 [验收](Windows验收/CC-214-e84e01a3e1/验收记录.md) |
| CC-203-d990eaae49 B1908 | 环境受限 | 共享 | 2.1.203 · 8658 | `` Fixed background and agent-view sessions dropping a shell-exported `ANTHROPIC_BASE_URL`, which sent API keys to the default endpoint and failed with 401 `` | 权限与隐私 | Windows · 批量核对 1 · 需要真实后台及 agent view 的双入口，验证仅由父 Shell 设置的网关地址。 [验收](Windows验收/CC-203-d990eaae49/验收记录.md) |
| CC-149-368bd2b806 B1199 | 样本一致 | Win | 2.1.149 · 9503 | `` Fixed a PowerShell permission bypass: built-in `cd` functions (`cd..`, `cd\`, `cd~`, `X:`) changed the working directory undetected, letting a later command read outside the workspace `` | 权限与隐私 | Codex（Windows） 默认模式四种目录切换复合命令均要求审批，桌面拒绝通过。未验其他授权组合。[验收](Windows验收/CC-149-368bd2b806/验收记录.md) |
| CC-145-9e3cd79bd8 B1151 | 已迁移 | Win | 2.1.145 · 9578 | `` Fixed the cross-project resume hint failing in default Windows PowerShell 5.1 — Windows now uses `;` as the command separator `` | 权限与隐私 | Codex（Windows） 279ebca3 跨项目提示兼容 PowerShell 5.1，实测切换成功后才恢复。[验收](Windows验收/CC-145-9e3cd79bd8/验收记录.md) |
| CC-145-8a7bafa175 B1148 | 已核对待复现 | 共享 | 2.1.145 · 9575 | `` Fixed a permission-prompt bypass where bare variable assignments to non-allowlisted environment variables in Bash commands were auto-approved `` | 权限与隐私 | Windows · 批量核对 1 · 需要在无子命令时对比普通赋值与允许清单之外的环境变量。 [验收](Windows验收/CC-145-8a7bafa175/验收记录.md) |
| CC-139-30675dd308 B928 | 环境受限 | 共享 | 2.1.139 · 9805 | `` Fixed `autoAllowBashIfSandboxed` not auto-approving commands with shell expansions like `$VAR` and `$(cmd)` `` | 权限与隐私 | Windows · 批量核对 1 · 当前 Windows 环境没有可用的原生 Bash 沙箱，待测显式自动放行与两种展开语法。 [验收](Windows验收/CC-139-30675dd308/验收记录.md) |
| CC-98-117e10304a B250 | 已核对待复现 | 共享 | 2.1.98 · 10562 | `` Fixed compound Bash commands bypassing forced permission prompts for safety checks and explicit ask rules in auto and bypass-permissions modes `` | 权限与隐私 | Windows · 批量核对 1 · 现有测试覆盖管道与拒绝优先级，待验显式 ask 同时遇到自动模式和绕过模式。 [验收](Windows验收/CC-98-117e10304a/验收记录.md) |
| CC-98-4618c7bdba B249 | 已核对待复现 | 共享 | 2.1.98 · 10561 | `` Fixed a Bash tool permission bypass where a backslash-escaped flag could be auto-allowed as read-only and lead to arbitrary code execution `` | 权限与隐私 | Windows · 批量核对 1 · 已有转义路径的字面量回归，待验带反斜线的选项与只读分类。 [验收](Windows验收/CC-98-4618c7bdba/验收记录.md) |
| CC-90-a6cf18d3b3 B130 | 部分覆盖 | Win | 2.1.90 · 10746 | `` Hardened PowerShell tool permission checks: fixed trailing `&` background job bypass, `-ErrorAction Break` debugger hang, archive-extraction TOCTOU, and parse-fail fallback deny-rule degradation `` | 权限与隐私 | Codex（Windows） 672fafc0 只读命令 ErrorAction Break 需审批，CLI 和桌面已验。b035dbe9 修复 5.1 解析路径与中文诊断乱码。后台作业、解压及解析失败分支待补。[验收](Windows验收/CC-90-a6cf18d3b3/验收记录.md) |
| CC-317-bf7ed32507 B6303 | 环境受限 | 共享 | 2.1.317 · 3604 | `` Fixed child processes of a stopped shell command sometimes being sent SIGTERM twice, which could make some programs skip their cleanup `` | 中断与重复执行 | Windows · 批量核对 1 · 需要原生 POSIX 信号计数。Windows 的终止进程结果不能证明 SIGTERM 次数。 [验收](Windows验收/CC-317-bf7ed32507/验收记录.md) |
| CC-299-4a02274eb2 B5523 | 已核对待复现 | 共享 | 2.1.299 · 4570 | `` Fixed a custom slash command's embedded shell line running twice when a newer message interrupted the command while its prompt was being checked `` | 中断与重复执行 | Windows · 批量核对 1 · 需在嵌入命令审批期间投递新消息，用独立计数文件核验重入次数。 [验收](Windows验收/CC-299-4a02274eb2/验收记录.md) |
| CC-340-56a2c7d65d B9314 | 部分覆盖 | Win | 2.1.340 · 329 | `` Windows: Fixed commands that hang or keep running after you stop them, on an unreachable network drive or over SSH `` | 主流程阻塞 | Codex（Windows） 回环 SSH 握手阻塞后 CLI 和桌面停止均断开连接，后续读取成功。未测真实不可达网络卷及远程登录。[验收](Windows验收/CC-340-56a2c7d65d/验收记录.md) |
| CC-339-b0f2f6cdb0 B9209 | 部分覆盖 | Win | 2.1.339 · 412 | `` Fixed `claude --bg` crashing on Windows when stdin is a named pipe that nothing has connected to; `-p` now warns there, and stream-json input exits with an error `` | 主流程阻塞 | Codex（Windows） 1aca3e45 未连接的命名管道下 -p 警告并继续，stream-json 报错退出 1，--bg 无入口。[验收](Windows验收/CC-339-b0f2f6cdb0/验收记录.md) |
| CC-331-fa42fb2dd2 B8056 | 环境受限 | 共享 | 2.1.331 · 1686 | `` Fixed sandboxed Bash commands sometimes failing to start on a full temp disk, for sandboxes whose file rules keep commands out of the temp directory `` | 主流程阻塞 | Windows · 批量核对 1 · 需要具备临时目录隔离规则和可限额磁盘的原生沙箱，尚无此组合环境。 [验收](Windows验收/CC-331-fa42fb2dd2/验收记录.md) |
| CC-326-f64ae1e802 B7205 | 样本一致 | Win | 2.1.326 · 2522 | `` Fixed some very long Bash or PowerShell commands freezing the session for seconds `` | 主流程阻塞 | Codex（Windows） B9074 的超长命令回执已验，未测 UI 停顿或 PowerShell 时延。补测两种 Shell 长注释，桌面持续输入无丢字，未复现秒级冻结。[验收](Windows验收/CC-326-f64ae1e802/验收记录.md) |
| CC-325-24d1539d3d B7007 | 样本一致 | Win | 2.1.325 · 2830 | `` Windows: Fixed a start-up stall that could last about a second when a PATH entry sits under a folder your account cannot open `` | 主流程阻塞 | Codex（Windows） 官方与 Moss 均能完成启动回合。不可访问 PATH 项未增加 Moss 相对基线的耗时，未覆盖多项 ACL/网络路径。[验收](Windows验收/CC-325-24d1539d3d/验收记录.md) |
| CC-299-d1a8446502 B5543 | 已核对待复现 | Win | 2.1.299 · 4591 | `` Windows: Fixed the process-liveness check leaving orphaned PowerShell processes behind on busy machines until memory ran out `` | 主流程阻塞 | Codex（Windows） -p 官方样本未确认触发存活探测，Moss 清理 64 条无效记录。[验收](Windows验收/CC-299-d1a8446502/验收记录.md) |
| CC-236-8e1dc556f8 B2667 | 部分覆盖 | Win | 2.1.236 · 7802 | `` Fixed unhandled promise rejections when a subprocess fails to start, for example `powershell.exe` on WSL with Windows interop disabled (regression in 2.1.234) `` | 主流程阻塞 | Codex（Windows） c7ffd375 修正启动失败误报用户中断。CLI 和桌面可继续调用，未复现 WSL 拒绝。[验收](Windows验收/CC-236-8e1dc556f8/验收记录.md) |
| CC-229-40f0af04d9 B2496 | 样本一致 | Win | 2.1.229 · 7994 | `` Fixed a crash on Windows when a tool call or message referenced a file by an extended-length (`\\?\`) or UNC path `` | 主流程阻塞 | Codex（Windows） CLI 引用扩展路径和回环 UNC 均未崩溃。桌面消息及本地长路径读取通过，未连接真实共享。[验收](Windows验收/CC-229-40f0af04d9/验收记录.md) |
| CC-214-0503a8a54c B2209 | 部分覆盖 | 共享 | 2.1.214 · 8368 | `` Fixed `claude update` and `claude doctor` hanging silently, and the `/status` System diagnostics section going blank, when a shell-config path is a directory `` | 主流程阻塞 | Codex（Windows） doctor 在配置为目录时仍显示诊断并退出，/status 和更新待验。[验收](Windows验收/CC-214-0503a8a54c/验收记录.md) |
| CC-214-b9f63ae40a B2196 | 部分覆盖 | Win | 2.1.214 · 8355 | `` Fixed Python scripts run via the PowerShell tool crashing with UnicodeEncodeError on non-ASCII output, and PowerShell 7 error messages containing raw ANSI escape sequences (Windows) `` | 主流程阻塞 | Codex（Windows） 32468e1b 修复 Python 非 ASCII 输出，CLI 及桌面 CDP 通过。PowerShell 7 ANSI 待验。[验收](Windows验收/CC-214-b9f63ae40a/验收记录.md) |
| CC-214-dfe982ae43 B2195 | 样本一致 | Win | 2.1.214 · 8354 | `` Fixed Python scripts under the PowerShell tool crashing with UnicodeDecodeError when reading non-UTF-8 data from standard input (Windows) `` | 主流程阻塞 | Codex（Windows） 非 UTF-8 原始字节均保留，已有 32468e1b 相关缺省设置，CLI 和桌面已验。[验收](Windows验收/CC-214-dfe982ae43/验收记录.md) |
| CC-214-3a54491c45 B2194 | 已迁移 | Win | 2.1.214 · 8353 | `` Fixed PowerShell tool commands hanging until timeout when a child process waited on standard input (Windows) `` | 主流程阻塞 | Codex（Windows） f6fe0f84 修复无输入时子进程挂起，CLI、文件和流模式、桌面通过。[验收](Windows验收/CC-214-3a54491c45/验收记录.md) |
| CC-166-a06245a41c B1479 | 已迁移 | Win | 2.1.166 · 9197 | `` Fixed PowerShell command validation occasionally hanging far past its time budget on Windows when a killed process's children held its output pipes `` | 主流程阻塞 | Codex（Windows） 88975697 解析超时后限时释放输出管道。子进程持有时重试间隔从 4691 降至 860 毫秒，桌面 827 毫秒。[验收](Windows验收/CC-166-a06245a41c/验收记录.md) |
| CC-163-396274b9f3 B1452 | 已核对待复现 | 共享 | 2.1.163 · 9220 | `` Fixed `claude -p` hanging forever after its final result when a backgrounded command never exits — background shells are now stopped ~5s after the result once stdin closes `` | 主流程阻塞 | Codex（Windows） 双方均等待 15 秒任务完成，流式输入先回第一轮，未验无限期任务。[验收](Windows验收/CC-163-396274b9f3/验收记录.md) |
| CC-140-7745cc91d7 B969 | 已迁移 | Win | 2.1.140 · 9780 | `` Fixed a recurring event-loop stall on Windows when a missing executable (e.g. `gh`) triggered synchronous `where.exe` re-spawns on every check `` | 主流程阻塞 | Codex（Windows） 385c767c Node 同步查询 12 次缺失命令，where.exe 从 12 次降至 0 次，安装后立即可见。[验收](Windows验收/CC-140-7745cc91d7/验收记录.md) |
| CC-317-4d2c3136cc B6318 | 环境受限 | Win | 2.1.317 · 3619 | `` Windows: Fixed every tool call being refused on some volumes where the native path lookup fails; the working-directory check now compares the folder's identity instead `` | 请求失败 | Codex（Windows） 模拟路径查询失败四项工具正常，真实特殊卷待验。[验收](Windows验收/CC-317-4d2c3136cc/验收记录.md) |

<a id="priority-6"></a>
### 文件与搜索（19）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-332-aa056fe626 B8197 | 环境受限 | 共享 | 2.1.332 · 1542 | `` Fixed a long README in a design system moved from standalone Claude Design losing its list of files to load when Claude starts a deck or design `` | 数据丢失 | Windows · 批量核对 1 · 缺少从 Claude Design 独立版迁入的设计系统与长 README 样本。 [验收](Windows验收/CC-332-aa056fe626/验收记录.md) |
| CC-325-09da6ea42b B6938 | 部分覆盖 | 共享 | 2.1.325 · 2761 | `` Fixed an approved plan edit being lost when the `plansDirectory` folder can't take it: the plan is now saved in the default plans folder, and a warning says where and why `` | 数据丢失 | Codex（Windows） 24e09b82 SDK 审批后计划写入失败时回退默认目录并提示实际位置，跨重启恢复待核。[验收](Windows验收/CC-325-09da6ea42b/验收记录.md) |
| CC-323-2e2e6d70bb B6762 | 部分覆盖 | Win | 2.1.323 · 2990 | `` Fixed `/memory` showing wrong or roundabout paths for folders whose names start with the working directory's or home folder's name, and losing slashes in the file path on Windows `` | 数据丢失 | Codex（Windows） 桌面同名前缀目录的同名文件路径及正文对应。CLI 未打开同类 /memory 菜单。[验收](Windows验收/CC-323-2e2e6d70bb/验收记录.md) |
| CC-212-90f7dd80d2 B2154 | 样本一致 | 共享 | 2.1.212 · 8411 | `` Fixed diff previews losing their line numbers and +/- markers in narrow layouts `` | 数据丢失 | Codex（Windows） ConPTY 18、32 列均保留行号和增删标记。[验收](Windows验收/CC-212-90f7dd80d2/验收记录.md) |
| CC-345-2fe8d0a64d B9455 | 已核对待复现 | 共享 | 2.1.345 · 128 | `` Fixed `claude purge` reporting success while leaving data behind when `~/.claude/projects`, or a project's folder in it, is a symlink; it now exits with status 1 and lists what to delete by hand `` | 权限与隐私 | Windows · 批量核对 1 · 会话定期清理和主动 purge 路径不同，需在隔离项目及链接目录核对退出码和残留清单。 [验收](Windows验收/CC-345-2fe8d0a64d/验收记录.md) |
| CC-334-353b37bec2 B8594 | 已核对待复现 | 共享 | 2.1.334 · 969 | `` Fixed `claude purge` reporting success when the history file is a symlink: it now reports that item as not deleted and says where to remove the prompts `` | 权限与隐私 | Windows · 批量核对 1 · 历史文件链接需单独构造，检查清理后的手动删除提示，不能用普通历史裁剪替代。 [验收](Windows验收/CC-334-353b37bec2/验收记录.md) |
| CC-321-600a65a9cc B6601 | 已核对待复现 | 共享 | 2.1.321 · 3249 | `` Fixed Bash reads such as `grep -r foo "$PWD/src"` asking for permission when the same command with the path typed out runs without asking `` | 权限与隐私 | Windows · 批量核对 1 · 临时文件中两端对带 $PWD 的 grep 均要求审批，相对路径均读到标记。原文的递归目录形式待验。 [验收](Windows验收/CC-321-600a65a9cc/验收记录.md) |
| CC-299-ff014fac7d B5519 | 环境受限 | 共享 | 2.1.299 · 4566 | `` Fixed sandbox glob `allowRead` and `allowWrite` entries not being re-checked when the directory they start from is replaced by a symlink `` | 权限与隐私 | Windows · 批量核对 1 · 需启用原生沙箱后替换授权目录的链接目标，静态配置解析无法证明动态复核。 [验收](Windows验收/CC-299-ff014fac7d/验收记录.md) |
| CC-295-13dfec7d7b B5258 | 已核对待复现 | 共享 | 2.1.295 · 4777 | `` Fixed Bash permission checks for for-loops over glob patterns, improving permission-check accuracy `` | 权限与隐私 | Windows · 批量核对 1 · 已有 glob 静态目录检查，尚缺 for 循环展开后逐项权限判定。 [验收](Windows验收/CC-295-13dfec7d7b/验收记录.md) |
| CC-216-8a6dd70179 B2238 | 已核对待复现 | 共享 | 2.1.216 · 8303 | `` Fixed workflow saves and scheduled-task writes following a symlink at `.claude`, which could redirect writes outside the project `` | 权限与隐私 | Windows · 批量核对 1 · 已定位持久任务写入路径。仍需验证配置目录变为链接时任务和工作流各自的目标。 [验收](Windows验收/CC-216-8a6dd70179/验收记录.md) |
| CC-98-4f0bcff016 B265 | 已核对待复现 | 共享 | 2.1.98 · 10589 | `` Fixed `DISABLE_AUTOUPDATER` not fully suppressing the npm registry version check and symlink modification on npm-based installs `` | 权限与隐私 | Windows · 批量核对 1 · 桌面更新检查与 npm 命令分开，仍需禁用更新后同时检查请求数和链接变化。 [验收](Windows验收/CC-98-4f0bcff016/验收记录.md) |
| CC-340-02bdda65c4 B9310 | 已迁移 | 共享 | 2.1.340 · 325 | `` Fixed a freeze when a long file or notebook cell is shown in a very narrow window `` | 主流程阻塞 | Codex（Windows） 35dcc8cd 18 列长文件和单元预览约 0.5 秒切换，终端正常退出。[验收](Windows验收/CC-340-02bdda65c4/验收记录.md) |
| CC-330-e63e983149 B7883 | 已核对待复现 | 共享 | 2.1.330 · 1790 | `` Fixed WebFetch freezing the session for minutes on some pages, and returning an empty result for some others `` | 主流程阻塞 | Windows · 批量核对 1 · 重定向共享时限已有断言。仍需复现长页面正文转换卡住和空结果。 [验收](Windows验收/CC-330-e63e983149/验收记录.md) |
| CC-327-88636cf710 B7471 | 已迁移 | 共享 | 2.1.327 · 2245 | `` Fixed a message with thousands of `@` mentions stalling before Claude replies; only the first 100 mentions are now looked up as files `` | 主流程阻塞 | Codex（Windows） 87ebf52b 已限制每条消息检索 100 个唯一文件引用，CLI 与桌面 CDP 通过。[验收](Windows验收/CC-327-88636cf710/验收记录.md) |
| CC-326-3218abeefc B7185 | 部分覆盖 | 共享 | 2.1.326 · 2502 | `` Fixed a hang on malformed glob patterns in settings, plugin marketplace entries and Grep file filters `` | 主流程阻塞 | Codex（Windows） Grep 错误后恢复、设置排除均正常，未验插件市场。[验收](Windows验收/CC-326-3218abeefc/验收记录.md) |
| CC-311-8340311d4e B5993 | 已迁移 | 共享 | 2.1.311 · 3868 | `` Fixed Write and Edit stalling for up to 5 seconds after they ran, and reporting 0 lines changed, when changing thousands of lines in a file `` | 主流程阻塞 | Codex（Windows） b4c818e4 覆盖和批量替换 6000 行均恢复补丁，耗时约 0.3 秒。[验收](Windows验收/CC-311-8340311d4e/验收记录.md) |
| CC-222-f17247c5e1 B2393 | 已核对待复现 | 共享 | 2.1.222 · 8140 | `` Fixed rare crashes when a file watcher hit a filesystem error or during file-watcher teardown `` | 主流程阻塞 | Windows · 批量核对 1 · 需在监听回调与关闭阶段分别注入文件系统错误并观察未捕获异常。 [验收](Windows验收/CC-222-f17247c5e1/验收记录.md) |
| CC-205-9c0d4a5a91 B1949 | 已核对待复现 | 共享 | 2.1.205 · 8631 | `` Fixed a crash when a file watcher was closed while a directory scan was still in flight `` | 主流程阻塞 | Windows · 批量核对 1 · 需保留未结束的目录扫描后关闭监听，检查延迟回调和存活句柄。 [验收](Windows验收/CC-205-9c0d4a5a91/验收记录.md) |
| CC-205-e9321450ba B1948 | 部分覆盖 | Win | 2.1.205 · 8630 | `` Fixed a Windows crash when the directory Claude was launched from is deleted, locked, or unmounted while a command is running `` | 主流程阻塞 | Codex（Windows） 运行中移除启动目录联接点未崩溃，桌面阻止异地重放。未测目标目录删除、锁定或卸载。[验收](Windows验收/CC-205-e9321450ba/验收记录.md) |

<a id="priority-7"></a>
### 权限与安全（17）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-329-37e12d6322 B7776 | 已核对待复现 | 共享 | 2.1.329 · 1958 | `` Fixed auto mode asking for manual approval to `rm` a symlink that points outside the working directory or at itself `` | 权限与隐私 | Windows · 批量核对 1 · 已验证目录链接改变使待审批失效。删除外指链接及拒绝目录内链接时的自动分类待测。 [验收](Windows验收/CC-329-37e12d6322/验收记录.md) |
| CC-325-019ee05233 B6991 | 已迁移 | 共享 | 2.1.325 · 2814 | `` Fixed relative deny and ask permission rules (e.g. `Read(./.env)`) no longer covering the project after a `cd`; they now also apply in added directories `` | 权限与隐私 | Codex（Windows） cc3af463 保留当前目录、原工作区及额外目录的相对限制。CLI 和桌面拒绝验证通过。[验收](Windows验收/CC-325-019ee05233/验收记录.md) |
| CC-319-2669561784 B6483 | 已核对待复现 | 共享 | 2.1.319 · 3392 | `` Fixed a case where a `sed` command could skip the permission check in accept-edits and auto mode `` | 权限与隐私 | Windows · 批量核对 1 · 现有改写校验不能覆盖 sed 全部表达式，待比对接受编辑和自动模式的实际审批事件。 [验收](Windows验收/CC-319-2669561784/验收记录.md) |
| CC-292-9917710517 B5121 | 已核对待复现 | 共享 | 2.1.292 · 4979 | `` Fixed a spurious "could not be examined" note for @-words that name no file when a Read deny rule is set and the working directory is under a symlink `` | 权限与隐私 | Windows · 批量核对 1 · 待验证经链接启动时不存在的 @ 路径和确实被拒绝的文件是否给出不同提示。 [验收](Windows验收/CC-292-9917710517/验收记录.md) |
| CC-290-1bb4de98b9 B5021 | 已核对待复现 | 共享 | 2.1.290 · 5156 | `` Fixed background workers honoring `--allow-dangerously-skip-permissions` on respawn without the bypass-permissions disclaimer having been accepted `` | 权限与隐私 | Windows · 批量核对 1 · 已定位危险模式确认状态，需测试未确认的后台工作进程重启后是否能切换权限。 [验收](Windows验收/CC-290-1bb4de98b9/验收记录.md) |
| CC-290-b159deed99 B4972 | 已核对待复现 | 共享 | 2.1.290 · 5107 | `` Fixed auto mode denials suggesting a permission rule that would skip the classifier for a whole tool or that Claude Code would ignore `` | 权限与隐私 | Windows · 批量核对 1 · 已核自动拒绝的来源条件，需捕获实际规则建议，检查是否扩大到整个工具或域。 [验收](Windows验收/CC-290-b159deed99/验收记录.md) |
| CC-275-c1a3ab7f5b B3862 | 已核对待复现 | 共享 | 2.1.275 · 6417 | `` Fixed `/update-config` writing `Write(path)` permission rules, which file permission checks don't match, instead of `Edit(path)` rules `` | 权限与隐私 | Windows · 批量核对 1 · 当前写操作有独立规则判断，待对照配置命令生成的路径规则及后续 Write、Edit 生效范围。 [验收](Windows验收/CC-275-c1a3ab7f5b/验收记录.md) |
| CC-268-956e1b7d53 B3456 | 已核对待复现 | 共享 | 2.1.268 · 6880 | `` Fixed a case where a Read or Edit deny rule did not apply when an `env -C`, `eval` or similar command the permission checker cannot analyze was on the same line `` | 权限与隐私 | Windows · 批量核对 1 · 已有 Read 拒绝优先用例。还需命中同一行内目录变化与无法解析的片段共存。 [验收](Windows验收/CC-268-956e1b7d53/验收记录.md) |
| CC-251-7090a8fb48 B3000 | 部分覆盖 | 共享 | 2.1.251 · 7386 | `` Fixed file tools (Read, Write, Edit) following a symlink swapped inside the working directory after the permission check, which could read or write outside the approved location `` | 权限与隐私 | Codex（Windows） d0427472 审批期间链接改指后 Read、Write、Edit 拒绝，稳定对照正常。最终打开前竞态未覆盖。[验收](Windows验收/CC-251-7090a8fb48/验收记录.md) |
| CC-234-f385384771 B2617 | 环境受限 | 共享 | 2.1.234 · 7880 | `` Fixed: credential masking on relayed permission previews can no longer hide commands, paths, or destinations from the approver; oversized private-key blocks now redact under full-strength redaction `` | 权限与隐私 | Windows · 批量核对 1 · 需双端远程审批预览。用人工生成的占位值核对脱敏后的命令、路径和目的地。 [验收](Windows验收/CC-234-f385384771/验收记录.md) |
| CC-234-912ac30c98 B2612 | 已核对待复现 | 共享 | 2.1.234 · 7875 | `` Fixed trust prompts omitting the repository-wide scope warning when the directory was first seen before the repository existed there `` | 权限与隐私 | Windows · 批量核对 1 · 需先缓存未信任目录再初始化为仓库，核对第二次信任界面的作用范围说明。 [验收](Windows验收/CC-234-912ac30c98/验收记录.md) |
| CC-223-e1de40709f B2407 | 已核对待复现 | 共享 | 2.1.223 · 8111 | `` Fixed a permission gap where an agent definition's `bypassPermissions` mode ignored the org bypass-permissions disable policy `` | 权限与隐私 | Windows · 批量核对 1 · 已有验证代理不继承绕过权限的断言，缺组织禁用策略与自定义代理显式声明组合。 [验收](Windows验收/CC-223-e1de40709f/验收记录.md) |
| CC-214-62eaf4f4e2 B2174 | 已迁移 | 共享 | 2.1.214 · 8333 | `` Fixed single-segment `dir/**` allow rules like `Edit(src/**)` auto-approving writes to nested `dir/` directories anywhere in the tree instead of only `<cwd>/dir` `` | 权限与隐私 | Codex（Windows） b4c0a670 限定单段目录授权，CLI 落盘通过。桌面注册工作区有独立授权，显式拒绝仍优先。[验收](Windows验收/CC-214-62eaf4f4e2/验收记录.md) |
| CC-210-440afc7f4a B2079 | 环境受限 | 共享 | 2.1.210 · 8497 | `` Fixed late-appearing `.claude/*` symlinks not being reconciled into the sandbox deny-write list `` | 权限与隐私 | Windows · 批量核对 1 · 需运行中的原生沙箱，待加载规则后再增加配置目录链接，检查写保护更新。 [验收](Windows验收/CC-210-440afc7f4a/验收记录.md) |
| CC-169-33db8427a1 B1504 | 已核对待复现 | 共享 | 2.1.169 · 9161 | `` Fixed untrusted project settings being able to set OTEL client-certificate paths without trust confirmation `` | 权限与隐私 | Windows · 批量核对 1 · 待用未信任项目内的占位证书路径验证遥测初始化前后生效范围，避免接触真实证书。 [验收](Windows验收/CC-169-33db8427a1/验收记录.md) |
| CC-89-533c275c82 B72 | 已迁移 | 共享 | 2.1.89 · 10762 | `` Fixed `Edit(//path/**)` and `Read(//path/**)` allow rules to check the resolved symlink target, not just the requested path `` | 权限与隐私 | Codex（Windows） 5a3b70a8 路径读取授权核对链接落点，CLI 和桌面拒绝通过。[验收](Windows验收/CC-89-533c275c82/验收记录.md) |
| CC-333-44bd3f814a B8403 | 环境受限 | Win | 2.1.333 · 1331 | `` Fixed a crash on Windows on machines running some security software `` | 主流程阻塞 | Windows · 批量核对 1 · 上游未列安全软件及版本，当前缺相同软件环境、故障栈和原生崩溃样本。 [验收](Windows验收/CC-333-44bd3f814a/验收记录.md) |

<a id="priority-8"></a>
### 配置与项目说明（8）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9207"></a>CC-339-86bc7ce0b1 B9207 | 样本一致 | Win | 2.1.339 · 410 | `` Windows: Fixed `.claude.json` being replaced with default settings when it was online-only in a cloud drive and could not be read `` | 数据丢失 | Codex（Windows） EBUSY 期间保留原文，无锁时正常更新。未验真实云盘占位文件。补验临时配置链接和新建配置，与官方一致。[验收](Windows验收/CC-339-86bc7ce0b1/验收记录.md) |
| CC-309-7565b4ab13 B5914 | 已核对待复现 | 共享 | 2.1.309 · 3997 | `` Fixed profile store write protection not applying when the config directory is reached through a symlink `` | 权限与隐私 | Windows · 批量核对 1 · 需区分配置目录链接与单个配置文件链接，验证经别名写入时底层存储是否仍只读。 [验收](Windows验收/CC-309-7565b4ab13/验收记录.md) |
| CC-239-80985d0a73 B2769 | 已迁移 | 共享 | 2.1.239 · 7723 | `` Fixed `claudeMdExcludes` not excluding a symlinked `.claude/rules` file when the pattern names the rules directory or the symlink rather than its target `` | 权限与隐私 | Codex（Windows） ace2c335 按规则链接名及目标排除，CLI、CDP 均未发送被排除正文。[验收](Windows验收/CC-239-80985d0a73/验收记录.md) |
| CC-207-deb7516509 B1992 | 环境受限 | 共享 | 2.1.207 · 8567 | `` Fixed the auto-updater overwriting a custom launcher script or symlink at `~/.local/bin/claude` on every release; `/doctor` now reports an externally managed launcher `` | 权限与隐私 | Windows · 批量核对 1 · 需隔离的原生安装器和升级目标版本，检查启动脚本或链接能否保留及 doctor 的识别结果。 [验收](Windows验收/CC-207-deb7516509/验收记录.md) |
| CC-198-d4c1a954c3 B1828 | 样本一致 | 共享 | 2.1.198 · 8783 | `` Fixed `.claude/rules/` conditional rules not loading when the target file is reached via a symlinked path `` | 权限与隐私 | Codex（Windows） Windows 目录链接和真实路径各自加载对应条件规则，CLI 与桌面别名路径已核对。[验收](Windows验收/CC-198-d4c1a954c3/验收记录.md) |
| CC-139-1b9249639c B932 | 已迁移 | 共享 | 2.1.139 · 9809 | `` Fixed settings hot-reload not detecting edits to symlinked `~/.claude/settings.json` `` | 权限与隐私 | Codex（Windows） 9e38ef63 监听链接设置的保存与替换。CLI 四组、桌面权限更新验证通过。[验收](Windows验收/CC-139-1b9249639c/验收记录.md) |
| CC-311-c4d22b6c02 B5990 | 样本一致 | 共享 | 2.1.311 · 3865 | `` Fixed long freezes at startup and after reading or editing files when a CLAUDE.md file holds a very long list item `` | 主流程阻塞 | Codex（Windows） 根及子目录 5 万字符列表项加载正常，未测嵌套列表。[验收](Windows验收/CC-311-c4d22b6c02/验收记录.md) |
| CC-280-a773a1c982 B4026 | 已迁移 | 共享 | 2.1.280 · 6203 | `` Fixed `/config` crashing and some on/off preferences being misread when a preference that has moved to `settings.json` still holds a value like `null` or `"false"` in `~/.claude.json` `` | 主流程阻塞 | Codex（Windows） aa72240b 普通偏好无效值回退默认值，/config 三组通过，权限提示另记。[验收](Windows验收/CC-280-a773a1c982/验收记录.md) |

<a id="priority-9"></a>
### Git 与工作树（18）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-337-552577d88a B9053 | 已核对待复现 | 共享 | 2.1.337 · 502 | `` Fixed Claude losing the git branch and status after a compaction in folders where `git status` is slow `` | 数据丢失 | Windows · 批量核对 1 · 已定位上下文 Git 状态入口，待在 status 延迟期间触发压缩并比对下轮请求的分支和状态。 [验收](Windows验收/CC-337-552577d88a/验收记录.md) |
| CC-304-ec171a1225 B5787 | 已迁移 | 共享 | 2.1.304 · 4194 | `` Fixed `claude --worktree` removing the worktree and its branch without asking at exit when HEAD was detached or on another branch, which could lose commits `` | 数据丢失 | Codex（Windows） d84063f4 脱离原分支后保留其未合入提交，CLI 和桌面 ExitWorktree 通过，补验 ConPTY 两种退出均显示 1 个提交并保留原分支。[验收](Windows验收/CC-304-ec171a1225/验收记录.md) |
| CC-257-32d99864cf B3132 | 环境受限 | 共享 | 2.1.257 · 7329 | `` Fixed sandboxed git commands in a linked worktree losing write access to the repository's common `.git` directory after `cd` into a subdirectory `` | 数据丢失 | Windows · 批量核对 1 · 需可用的原生 Git 沙箱，工作树子目录内写共享 Git 元数据尚未复验。 [验收](Windows验收/CC-257-32d99864cf/验收记录.md) |
| CC-346-ad2f2fcc16 B9549 | 环境受限 | 共享 | 2.1.346 · 46 | `` Fixed Git over SSH failing in the sandbox despite `allowRead` on your key, when `~/.ssh` or its files are symlinks or `allowRead` also lists `~` `` | 权限与隐私 | Windows · 批量核对 1 · 需隔离 SSH 服务端与原生沙箱，分别测试目录链接、密钥链接和波浪号规则。 [验收](Windows验收/CC-346-ad2f2fcc16/验收记录.md) |
| CC-329-eb5ab08ae0 B7787 | 已核对待复现 | 共享 | 2.1.329 · 1969 | `` Fixed a false "Couldn't save this change" warning after adding a permission rule or directory in a subfolder or worktree whose own `.claude/settings.local.json` is unreadable or malformed `` | 权限与隐私 | Windows · 批量核对 1 · 需分别模拟子目录和工作树本地设置损坏，对照实际保存位置与 UI 报错。 [验收](Windows验收/CC-329-eb5ab08ae0/验收记录.md) |
| CC-319-9b1eb227f5 B6487 | 环境受限 | 共享 | 2.1.319 · 3396 | `` Fixed a sandbox escape when creating a worktree `` | 权限与隐私 | Windows · 批量核对 1 · 已有工作树路径检查，缺原生隔离环境中的工作树创建边界和对应复现输入。 [验收](Windows验收/CC-319-9b1eb227f5/验收记录.md) |
| CC-288-9a7ce2d000 B4843 | 环境受限 | 共享 | 2.1.288 · 5311 | `` Fixed `sandbox.credentials.files` entries on git config files not taking effect while `permissions.blockReadsOutsideWorkingDirectories` is on `` | 权限与隐私 | Windows · 批量核对 1 · 需支持凭据代理的沙箱环境，核对工作区外读取限制与 Git 配置文件清单同时生效。 [验收](Windows验收/CC-288-9a7ce2d000/验收记录.md) |
| CC-283-c78cbf8cc5 B4356 | 环境受限 | 共享 | 2.1.283 · 5839 | `` Fixed sandboxed `git` asking credential helpers to store the sandbox proxy's login, which printed "failed to store" `` | 权限与隐私 | Windows · 批量核对 1 · 缺沙箱凭据代理与隔离 Git 服务端。应记录凭据助手的动作类型，不能记录实际凭据。 [验收](Windows验收/CC-283-c78cbf8cc5/验收记录.md) |
| CC-273-7debda8f48 B3707 | 已核对待复现 | 共享 | 2.1.273 · 6608 | `` Fixed saved scheduled tasks running in the wrong session after `.claude/scheduled_tasks.json` was copied into another folder, such as a new worktree `` | 权限与隐私 | Windows · 批量核对 1 · 需跨两个临时仓库复制任务文件，核验触发会话和原始会话标记。 [验收](Windows验收/CC-273-7debda8f48/验收记录.md) |
| CC-205-4511d0360a B1941 | 已迁移 | Win | 2.1.205 · 8623 | `` Fixed Windows worktree removal deleting files outside the worktree when an NTFS junction or directory symlink existed inside it `` | 权限与隐私 | Codex（Windows） 用户选择跟随官方。Git 注销后清理工作树范围内残留 junction/符号链接，不跟随链接，外部目标保留。提交 255f9074。[验收](Windows验收/CC-205-4511d0360a/验收记录.md) |
| CC-187-31a17a0f83 B1724 | 已核对待复现 | 共享 | 2.1.187 · 8905 | `` Fixed leaked agent worktree registrations: locked `.git/worktrees/` entries from killed agents are now cleaned up automatically `` | 权限与隐私 | Windows · 批量核对 1 · 需中断持有锁的代理，再检查过期清理是否只回收失效登记并保留活跃代理。 [验收](Windows验收/CC-187-31a17a0f83/验收记录.md) |
| CC-169-14b03c304e B1496 | 部分覆盖 | Win | 2.1.169 · 9153 | `` Fixed Git Credential Manager's "Connect to GitHub" popup appearing on Windows at startup when background git commands ran without cached credentials `` | 权限与隐私 | Codex（Windows） 30321e9f 工作树后台拉取禁用 GCM 交互，CLI 和桌面已验。未验真实账号弹窗。[验收](Windows验收/CC-169-14b03c304e/验收记录.md) |
| CC-340-29fa49b3f2 B9285 | 部分覆盖 | 共享 | 2.1.340 · 300 | `` Fixed Claude Code hanging when git doesn't respond, such as when you quit, resume a session or use a worktree `` | 主流程阻塞 | Codex（Windows） 72417920 工作树终端退出限时，恢复及其他 Git 入口仍需核对。[验收](Windows验收/CC-340-29fa49b3f2/验收记录.md) |
| CC-336-6a09d43622 B8927 | 样本一致 | Win+Mac | 2.1.336 · 674 | `` Fixed Claude Code freezing while it removes a large worktree on Windows, or one with a very large folder on macOS `` | 主流程阻塞 | Codex（Windows） Windows 单目录 12000 文件删除期间持续刷新并正常退出。[验收](Windows验收/CC-336-6a09d43622/验收记录.md) |
| CC-336-9bd14da536 B8887 | 已迁移 | 共享 | 2.1.336 · 634 | `` Fixed exiting a worktree session hanging on a blank prompt for up to 10 minutes when git was slow or stuck `` | 主流程阻塞 | Codex（Windows） 72417920 终端工作树退出显示进度，分项限时，未知时仅保留。ConPTY 已验。[验收](Windows验收/CC-336-9bd14da536/验收记录.md) |
| CC-334-e287b708c0 B8656 | 部分覆盖 | 共享 | 2.1.334 · 1037 | `` Fixed Claude Code hanging after the worktree exit question when a later step failed `` | 主流程阻塞 | Codex（Windows） df35b538 分支锁与文件占用提示恢复，三组均退出，原挂起未命中。[验收](Windows验收/CC-334-e287b708c0/验收记录.md) |
| CC-223-0840abfac9 B2415 | 已核对待复现 | 共享 | 2.1.223 · 8119 | `` Fixed a rare hang when parsing unusual `git push` output `` | 主流程阻塞 | Windows · 批量核对 1 · 已定位推送分支解析入口。原始异常输出缺失，需补带进度和非标准远端消息的离线回放。 [验收](Windows验收/CC-223-0840abfac9/验收记录.md) |
| CC-111-42dc6da8b9 B444 | 已核对待复现 | 共享 | 2.1.111 · 10378 | `` Fixed `@` file suggestions re-scanning the entire project on every turn in non-git working directories, and showing only config files in freshly-initialized git repos with no tracked files `` | 请求失败 | Windows · 批量核对 1 · 需统计无仓库目录两轮扫描次数，另验 git init 后无跟踪文件时的建议内容。 [验收](Windows验收/CC-111-42dc6da8b9/验收记录.md) |

<a id="priority-10"></a>
### 钩子（13）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-328-cd6705bbf9 B7668 | 已核对待复现 | 共享 | 2.1.328 · 2127 | `` Fixed `/hooks` losing your place when going back `` | 数据丢失 | Windows · 批量核对 1 · 本轮及旧菜单证据只验证打开，待核对进入详情后回退的焦点与滚动位置。 [验收](Windows验收/CC-328-cd6705bbf9/验收记录.md) |
| CC-321-015c1a3112 B6570 | 已核对待复现 | 共享 | 2.1.321 · 3218 | `` Fixed a PreToolUse hook's `ask` being lost when another hook's `defer` finished first and could not be honored `` | 数据丢失 | Codex（Windows） 两种顺序都未写文件，Moss SDK 均要求审批，官方未确认命中不可 defer 的回退。[验收](Windows验收/CC-321-015c1a3112/验收记录.md) |
| CC-259-89b562a5df B3202 | 已核对待复现 | 共享 | 2.1.259 · 7248 | `` Fixed blocking Stop hooks causing the turn after a block to lose the model's reasoning from that turn and, on some models, miss the prompt cache `` | 数据丢失 | Windows · 批量核对 1 · Stop 循环上限与推理块保留是两项断言，需采集阻断后下一轮请求中的推理块与缓存命中。 [验收](Windows验收/CC-259-89b562a5df/验收记录.md) |
| CC-139-d4a21676b9 B929 | 已核对待复现 | 共享 | 2.1.139 · 9806 | `` Fixed a bug where a hook writing to the terminal could corrupt an on-screen interactive prompt; hooks now run without terminal access `` | 数据丢失 | Windows · 批量核对 1 · 已定位钩子阻断消息展示，仍需交互式提示打开期间同时产生终端输出并检查画面恢复。 [验收](Windows验收/CC-139-d4a21676b9/验收记录.md) |
| CC-301-b2a432267c B5674 | 已核对待复现 | 共享 | 2.1.301 · 4320 | `` Fixed quitting removing a worktree made by a `WorktreeCreate` hook without asking when it may hold unpushed commits `` | 权限与隐私 | Windows · 批量核对 1 · 工作树常规退出已有记录，待测自定义创建钩子无基准提交时含未推送提交的选择框。 [验收](Windows验收/CC-301-b2a432267c/验收记录.md) |
| CC-292-5338c72fbd B5099 | 已迁移 | Win | 2.1.292 · 4956 | `` Security: Fixed PreToolUse hook approvals and auto mode bypassing the permission prompt for file reads from network (UNC) paths `` | 权限与隐私 | Codex（Windows） 3cab2f8d 将 UNC 读取安全检查标为 bypass 不可绕过，修后读取前强制提示且未发起网络请求。[验收](Windows验收/CC-292-5338c72fbd/验收记录.md) |
| CC-222-f762a804c2 B2381 | 已核对待复现 | 共享 | 2.1.222 · 8128 | `` Fixed PreToolUse auto-allow hooks bypassing tool restrictions in background agent tasks (summaries, compaction, renames) `` | 权限与隐私 | Windows · 批量核对 1 · 工具池已有主代理限制回归，需在摘要或压缩背景任务中核验自动放行钩子是否仍受约束。 [验收](Windows验收/CC-222-f762a804c2/验收记录.md) |
| CC-140-ab3b853ea3 B963 | 样本一致 | 共享 | 2.1.140 · 9774 | `` Fixed a regression in settings hot-reload where symlinked settings files caused misattributed change events and spurious `ConfigChange` hooks `` | 权限与隐私 | Codex（Windows） B932 修复后 CLI 事件来源正确且无重复，相邻文件不触发。桌面两种设置路径均按调用刷新权限。[验收](Windows验收/CC-140-ab3b853ea3/验收记录.md) |
| CC-346-6458cd51b0 B9526 | 已核对待复现 | 共享 | 2.1.346 · 23 | `` Fixed built-in commands such as `/plan` and `/goal` running twice when a new message interrupts a `UserPromptSubmit` hook `` | 中断与重复执行 | Windows · 批量核对 1 · 需在 UserPromptSubmit 等待期间排入第二条输入，分别统计计划和目标命令执行次数。 [验收](Windows验收/CC-346-6458cd51b0/验收记录.md) |
| CC-332-b04151f8f4 B8158 | 部分覆盖 | 共享 | 2.1.332 · 1502 | `` Fixed freezes and runaway memory use in most cases while a hook prints output without end `` | 主流程阻塞 | Codex（Windows） 63747079 限制同步输出缓存，6 MiB CLI 与桌面通过，异步及无限输出待验。[验收](Windows验收/CC-332-b04151f8f4/验收记录.md) |
| CC-290-9af03d41e8 B5022 | 环境受限 | 共享 | 2.1.290 · 5157 | `` Fixed Claude replying in an endless loop when a plugin's async Stop hook passes an unquoted script path under a folder with a space, such as Application Support `` | 主流程阻塞 | Windows · 批量核对 1 · 当前 CLI 不接受官方临时插件参数，待有插件宿主后验证带空格的异步 Stop 脚本路径和轮次。 [验收](Windows验收/CC-290-9af03d41e8/验收记录.md) |
| CC-271-b6af19b8ad B3649 | 已迁移 | 共享 | 2.1.271 · 6707 | `` Fixed the interactive `/hooks` menu crashing when a hook matcher is named after an inherited object property such as `__proto__` or `constructor` `` | 主流程阻塞 | Codex（Windows） 2c94c502 修复特殊匹配器导致 /hooks 崩溃，三组正常打开。[验收](Windows验收/CC-271-b6af19b8ad/验收记录.md) |
| CC-119-179f918a91 B607 | 已核对待复现 | 共享 | 2.1.119 · 10180 | `` Fixed async `PostToolUse` hooks that emit no response payload writing empty entries to the session transcript `` | 主流程阻塞 | Windows · 批量核对 1 · 现有异步回归验证有响应的单次投递，尚缺零正文 PostToolUse 的会话文件行数对照。 [验收](Windows验收/CC-119-179f918a91/验收记录.md) |

<a id="priority-11"></a>
### 技能与插件（10）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-302-6af4a05001 B5726 | 环境受限 | 共享 | 2.1.302 · 4256 | `` Fixed `claude plugin` and other subcommands sometimes exiting before a queued settings or config write finished, which could lose the change or leave a `.tmp` file behind `` | 数据丢失 | Windows · 批量核对 1 · 当前 CLI 缺官方同形插件子命令入口，需校验真实子命令退出前排队写入和临时文件清理。 [验收](Windows验收/CC-302-6af4a05001/验收记录.md) |
| CC-228-16aef59f19 B2480 | 已核对待复现 | 共享 | 2.1.228 · 8031 | `` Fixed the deferred-tools reminder occasionally being sent to the model twice after a skill invocation `` | 中断与重复执行 | Windows · 批量核对 1 · 普通技能调用两端均加载正文，当前工具搜索关闭时未出现延迟工具提示，待开启后复验重复次数。 [验收](Windows验收/CC-228-16aef59f19/验收记录.md) |
| CC-341-a7fd2f282b B9354 | 已核对待复现 | 共享 | 2.1.341 · 216 | `` Fixed `claude doctor`, `claude update`, `/status` and plugin installs hanging for up to 10 minutes when npm or git doesn't respond `` | 主流程阻塞 | Windows · 批量核对 1 · 已有 doctor 配置目录对照，仍需通过隔离的慢 npm、git 检查每个入口的等待上限。 [验收](Windows验收/CC-341-a7fd2f282b/验收记录.md) |
| CC-333-3ee9afe573 B8344 | 部分覆盖 | 共享 | 2.1.333 · 1271 | `` Fixed a turn hanging on a plugin's language server that exits or stays silent while starting: an exit now fails the call at once, and a silent server's call gives up after 60 seconds by default `` | 主流程阻塞 | Codex（Windows） 25477710 服务模块提前退出及时返回，静默默认 60 秒，插件配置入口待验。[验收](Windows验收/CC-333-3ee9afe573/验收记录.md) |
| CC-301-4247318004 B5680 | 已迁移 | 共享 | 2.1.301 · 4326 | `` Fixed skills and commands with very many or very long argument names stalling for seconds when invoked; only the first 64 names, each up to 64 characters, are now filled in `` | 主流程阻塞 | Codex（Windows） 2bb2c484 具名替换限制 64 项和 64 字符，保留参数位置，CLI 与桌面通过。[验收](Windows验收/CC-301-4247318004/验收记录.md) |
| CC-277-6e4d5da3d0 B3943 | 已核对待复现 | 共享 | 2.1.277 · 6322 | `` Fixed `/plugin` → Installed and `/skills` crashing when a skill or legacy command is named like a built-in Object property such as `constructor` or `toString` `` | 主流程阻塞 | Windows · 批量核对 1 · 钩子菜单同名问题已修，不能推断技能菜单。待测 constructor 和 toString 的技能及旧命令。 [验收](Windows验收/CC-277-6e4d5da3d0/验收记录.md) |
| CC-217-da25e32e97 B2273 | 已迁移 | 共享 | 2.1.217 · 8275 | `` Fixed a `CLAUDE.md` or `SKILL.md` paths frontmatter value with many brace groups OOM-killing or stalling the CLI at startup — brace expansion is now budget-bounded `` | 主流程阻塞 | Codex（Windows） ae8d7579 限制花括号组合数与中间字符串，超限保留原文，CLI 和桌面通过。[验收](Windows验收/CC-217-da25e32e97/验收记录.md) |
| CC-169-38bb0a53ac B1494 | 部分覆盖 | Win | 2.1.169 · 9151 | `` Fixed `claude -p` being slow or appearing to hang on Windows while waiting for the slash-command/skill scan (regression in 2.1.161) `` | 主流程阻塞 | Codex（Windows） 097d0949 千技能扫描 4231→2087 ms，CLI 与桌面名称完整，冷启动仍慢于官方。[验收](Windows验收/CC-169-38bb0a53ac/验收记录.md) |
| CC-110-c72ea438ce B406 | 已核对待复现 | 共享 | 2.1.110 · 10411 | `` Fixed skills with `disable-model-invocation: true` failing when invoked via `/<skill>` mid-message `` | 请求失败 | Windows · 批量核对 1 · 已定位消息中间命令识别，待比较手工调用与模型直接调用禁用模型技能的结果。 [验收](Windows验收/CC-110-c72ea438ce/验收记录.md) |
| CC-333-a1f01f36ae B8422 | 已核对待复现 | 共享 | 2.1.333 · 1350 | `` Fixed internal text showing in apps after a restart with several background commands, after a failed turn, and when a skill starts over Remote Control `` | 恢复与上下文 | Windows · 批量核对 1 · 需在多个后台命令结束、失败和远程技能重启后观察应用层事件，检查内部文本是否进入可见回复。 [验收](Windows验收/CC-333-a1f01f36ae/验收记录.md) |

<a id="priority-12"></a>
### 桌面与编辑器（21）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-334-bfb4a5133b B8664 | 已核对待复现 | 共享 | 2.1.334 · 1045 | `` Fixed IDE diagnostics being lost for a whole turn when the IDE's reply contained a malformed entry `` | 数据丢失 | Windows · 批量核对 1 · 需把损坏的诊断与有效诊断放在同一批，验证 IDE 响应到模型请求之间保留了有效条目。 [验收](Windows验收/CC-334-bfb4a5133b/验收记录.md) |
| CC-332-ffbd6e16bc B8208 | 环境受限 | 共享 | 2.1.332 · 1554 | `` Fixed a session sometimes losing its "needs input" status after a background task's report in Claude Desktop `` | 数据丢失 | Windows · 批量核对 1 · 需官方桌面宿主向等待用户输入的会话交付后台报告，核对列表状态与审批控件。 [验收](Windows验收/CC-332-ffbd6e16bc/验收记录.md) |
| CC-321-827c77da27 B6597 | 已核对待复现 | 共享 | 2.1.321 · 3245 | `` Fixed new messages not being saved, and `claude -p`, SDK and VS Code sessions hanging, when memory ran out while the transcript was being read `` | 数据丢失 | Windows · 批量核对 1 · 待在限额子进程读取大历史文件时触发受控失败，验证后续追加及 SDK、CLI 是否可退出。 [验收](Windows验收/CC-321-827c77da27/验收记录.md) |
| CC-309-a251524f6e B5921 | 环境受限 | 共享 | 2.1.309 · 4004 | `` Fixed messages from a Claude Desktop-hosted session sometimes being lost when its connection refreshed `` | 数据丢失 | Windows · 批量核对 1 · 需官方宿主刷新连接期间接收消息的对照，记录刷新前后消息序号、确认和持久化。 [验收](Windows验收/CC-309-a251524f6e/验收记录.md) |
| CC-281-2ad3f249f9 B4165 | 已核对待复现 | 共享 | 2.1.281 · 6062 | `` Fixed a message queued while Claude is working losing or changing the IDE selection it was written with, and queued messages not showing their selection `` | 数据丢失 | Windows · 批量核对 1 · 需在排队期间切换 IDE 选区，核验入队时快照和发送时附件的文本、路径、版本。 [验收](Windows验收/CC-281-2ad3f249f9/验收记录.md) |
| CC-218-326ad9f703 B2290 | 已核对待复现 | 共享 | 2.1.218 · 8233 | `` Fixed mojibake when a long IDE selection was truncated mid-emoji, and a case where a tool executor error could be silently dropped `` | 数据丢失 | Windows · 批量核对 1 · 窄窗口代码预览已有字符边界断言，IDE 选区截断和执行器错误属于独立路径，需分别复验。 [验收](Windows验收/CC-218-326ad9f703/验收记录.md) |
| CC-133-105c81024b B852 | 已核对待复现 | 共享 | 2.1.133 · 9916 | `` Fixed `/effort` in one session unexpectedly changing the effort level of other concurrent sessions, and a related issue where an IDE effort change could be silently dropped `` | 数据丢失 | Windows · 批量核对 1 · 需两个并发会话分别切换 effort，并从 IDE 再设置一次，核对下一轮请求的实际参数。 [验收](Windows验收/CC-133-105c81024b/验收记录.md) |
| CC-336-5c94d707dd B8908 | 已核对待复现 | Win | 2.1.336 · 655 | `` Windows: Fixed an endless loop in Claude Desktop's Code sessions that filled up memory within hours when `%LOCALAPPDATA%\Temp\claude` is a junction or symlink (anthropics/claude-code#95489) `` | 权限与隐私 | Codex（Windows） CLI 三组及桌面联接短时采样正常，未验证数小时运行。[验收](Windows验收/CC-336-5c94d707dd/验收记录.md) |
| CC-329-c927095bdc B7771 | 环境受限 | 共享 | 2.1.329 · 1953 | `` Fixed Stop not ending a request in Claude Desktop sessions on Bedrock while it waits on a hung AWS credential_process or sign-in call `` | 权限与隐私 | Windows · 批量核对 1 · 缺少官方桌面 Bedrock 会话及阻塞凭据提供程序的组合，需检查停止后的请求和凭据子进程。 [验收](Windows验收/CC-329-c927095bdc/验收记录.md) |
| CC-289-ad50013a99 B4885 | 已核对待复现 | 共享 | 2.1.289 · 5239 | `` Fixed `Read` deny rules not applying to files @-mentioned, changed, or selected in the IDE through a symlink `` | 权限与隐私 | Windows · 批量核对 1 · 已有目录链接变更时的审批检查，需把拒绝文件经 IDE 选区、提及和变更事件三种方式引入。 [验收](Windows验收/CC-289-ad50013a99/验收记录.md) |
| CC-286-bebee8fa9a B4624 | 环境受限 | 共享 | 2.1.286 · 5470 | `` Fixed several Claude Code processes and IDE extensions each opening a login browser when gcpAuthRefresh or awsAuthRefresh credentials expire `` | 权限与隐私 | Windows · 批量核对 1 · 需测试云身份和多进程登录回调，统计 GCP 刷新与 IDE 并发时浏览器启动次数。 [验收](Windows验收/CC-286-bebee8fa9a/验收记录.md) |
| CC-267-e6e6f413d2 B3404 | 环境受限 | 共享 | 2.1.267 · 6974 | `` Fixed expired AWS or Google Cloud credentials under a host app such as Claude Desktop retrying ten times with a generic "request failed" before the re-authenticate error appeared `` | 权限与隐私 | Windows · 批量核对 1 · 缺少过期 AWS 和 Google 会话的宿主对照，核对重试次数与重新认证提示。 [验收](Windows验收/CC-267-e6e6f413d2/验收记录.md) |
| CC-157-6bb6330586 B1343 | 环境受限 | 共享 | 2.1.157 · 9341 | `` Fixed sandbox network permission prompts appearing in auto and bypass-permissions mode when using the desktop app, IDE extensions, or SDK `` | 权限与隐私 | Windows · 批量核对 1 · 需官方桌面沙箱的网络审批入口，分别核对自动模式与绕过模式的网络请求。 [验收](Windows验收/CC-157-6bb6330586/验收记录.md) |
| CC-333-abb5458d0e B8381 | 部分覆盖 | 共享 | 2.1.333 · 1308 | `` Fixed a freeze and high memory use when opening the transcript with Ctrl+O after edits to a file with thousands of IDE diagnostics `` | 主流程阻塞 | Windows · 批量核对 1 · B8886 已在 ConPTY 展开 12000 行差异至末行，仍未测量打开记录时的内存峰值。 [验收](Windows验收/CC-333-abb5458d0e/验收记录.md) |
| CC-328-b994af04b6 B7623 | 已核对待复现 | 共享 | 2.1.328 · 2082 | `` Fixed auto mode failing every turn outside Claude Desktop with `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` set behind a gateway rejecting betas, on Bedrock, Agent Platform, Foundry or Claude apps gateway `` | 主流程阻塞 | Windows · 批量核对 1 · 待组合禁用实验特性、自动权限模式和拒收 beta 的测试网关，确认是否持续触发失败。 [验收](Windows验收/CC-328-b994af04b6/验收记录.md) |
| CC-323-5b7d0a560f B6802 | 环境受限 | 共享 | 2.1.323 · 3030 | `` Fixed a Claude Desktop session getting stuck as busy after another of your sessions sent it the same message twice or many messages at once `` | 主流程阻塞 | Windows · 批量核对 1 · 需官方桌面双会话投递同一条消息，检查忙碌标记和完成事件顺序。 [验收](Windows验收/CC-323-5b7d0a560f/验收记录.md) |
| CC-288-cd33eaf386 B4853 | 已核对待复现 | 共享 | 2.1.288 · 5321 | `` Fixed LSP tool calls hanging indefinitely when a language server uses dynamic capability registration or stops responding; requests now time out after 60s (per-server `requestTimeout`) `` | 主流程阻塞 | Windows · 批量核对 1 · 初始化等待已受限，普通请求走独立的 sendRequest，需静默响应和动态能力注册两组对照。 [验收](Windows验收/CC-288-cd33eaf386/验收记录.md) |
| CC-229-018925eb68 B2502 | 已核对待复现 | 共享 | 2.1.229 · 8000 | `` Fixed multi-second UI stalls after editing a file with thousands of IDE diagnostics while the IDE extension is connected `` | 主流程阻塞 | Windows · 批量核对 1 · 需 IDE 持续连接并为单文件提供数千诊断，分别测编辑前后交互响应与发送条数。 [验收](Windows验收/CC-229-018925eb68/验收记录.md) |
| CC-198-35ba01242c B1817 | 已核对待复现 | 共享 | 2.1.198 · 8772 | `` Fixed background tasks in web, desktop, and VS Code task panels getting stuck on "Running" after they finish or after resuming a session `` | 主流程阻塞 | Windows · 批量核对 1 · 需以同一后台任务编号对照 Web、桌面和扩展面板的完成状态与任务回执。 [验收](Windows验收/CC-198-35ba01242c/验收记录.md) |
| CC-326-c27b823b8b B7125 | 环境受限 | 共享 | 2.1.326 · 2442 | `` Fixed model requests failing on a one-off authentication error (401) in Claude Desktop's Code tab: they are now sent once more first `` | 请求失败 | Windows · 批量核对 1 · 需官方桌面 Code 页签的受控 401，核对单次身份失败后能否恢复且不重发已提交内容。 [验收](Windows验收/CC-326-c27b823b8b/验收记录.md) |
| CC-243-659dc9bef4 B2824 | 已核对待复现 | 共享 | 2.1.243 · 7648 | `` Fixed the local IDE connection being routed through `HTTPS_PROXY` (and sometimes failing) when `localhost` was listed in `NO_PROXY` but not lowercase `no_proxy`; both casings are now honored `` | 请求失败 | Windows · 批量核对 2 · 代理地址解析已有测试。还要以大小写两种 NO_PROXY 连接本地 IDE，并检查代理端是否收到请求。 [验收](Windows验收/CC-243-659dc9bef4/验收记录.md) |

<a id="priority-13"></a>
### 终端界面（70）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-9fdc1d368a B9286 | 样本一致 | 共享 | 2.1.340 · 301 | `` Fixed pasted text being lost when you paste twice in quick succession, and some garbled non-English characters `` | 数据丢失 | Codex（Windows） ConPTY 两段连续和间隔 30ms 的中文粘贴均完整。[验收](Windows验收/CC-340-9fdc1d368a/验收记录.md) |
| CC-336-a00a98d05e B8886 | 已迁移 | 共享 | 2.1.336 · 633 | `` Fixed a freeze when an edit or overwrite changed thousands of lines; very long diffs now show their line counts, and ctrl+o shows the whole diff `` | 数据丢失 | Codex（Windows） c3cf6c0b 长差异默认显示增删统计，Ctrl+O 展开至末行。[验收](Windows验收/CC-336-a00a98d05e/验收记录.md) |
| CC-335-ec639474e9 B8771 | 已核对待复现 | 共享 | 2.1.335 · 827 | `` Fixed code display: syntax highlighting breaking a line before `${` in some CSS template literals, and inline code losing its formatting or turning into a link after a `~` right before a backtick `` | 数据丢失 | Windows · 批量核对 2 · Markdown 已覆盖 Windows 路径转义。待测 CSS 模板插值前的换行及波浪号紧邻内联代码时的样式。 [验收](Windows验收/CC-335-ec639474e9/验收记录.md) |
| CC-330-344fefa668 B7897 | 已核对待复现 | 共享 | 2.1.330 · 1804 | `` Fixed the rest of what you were typing being lost when a plan arrived in fullscreen mode `` | 数据丢失 | Windows · 批量核对 2 · 需在全屏持续输入时投递计划，核对对话框接管按键后原输入尾部是否保留。 [验收](Windows验收/CC-330-344fefa668/验收记录.md) |
| CC-328-d8fe995637 B7616 | 已核对待复现 | 共享 | 2.1.328 · 2075 | `` Fixed Esc often being lost at a permission prompt or question when you typed straight after it; in terminals that send Alt as Esc and a key, an unused Alt or Option key now declines there `` | 数据丢失 | Windows · 批量核对 2 · 需在权限和问题弹窗先后发 Esc 与普通按键，比对单独按下与 Alt 编码的结果。 [验收](Windows验收/CC-328-d8fe995637/验收记录.md) |
| CC-327-511bf2897f B7458 | 已核对待复现 | 共享 | 2.1.327 · 2232 | `` Fixed a settings change from `/config` and similar commands failing to save with no warning; a line under the prompt now says so `` | 数据丢失 | Windows · 批量核对 2 · 已验证配置读取恢复，尚缺设置菜单修改时磁盘写入失败的提示与持久化对照。 [验收](Windows验收/CC-327-511bf2897f/验收记录.md) |
| CC-326-3f804bdcf7 B7213 | 已迁移 | Win | 2.1.326 · 2530 | `` Fixed Windows paths in Claude's responses losing the backslash before folders like `.claude` or `_build` `` | 数据丢失 | Codex（Windows） c3fc4186 正文路径保留分隔符，链接目标、会话搜索、终端和桌面复验通过。[验收](Windows验收/CC-326-3f804bdcf7/验收记录.md) |
| CC-326-6535636746 B7208 | 已迁移 | 共享 | 2.1.326 · 2525 | `` Fixed undo (Ctrl+_) losing the last words typed when pressed after deleting a line or word `` | 数据丢失 | Codex（Windows） cfb0bb22 终端删除词或整行后立即撤销恢复完整文字，连续粘贴复测通过。[验收](Windows验收/CC-326-6535636746/验收记录.md) |
| CC-326-f97137b75e B7090 | 已核对待复现 | 共享 | 2.1.326 · 2406 | `` Fixed a message typed over the startup auto mode offer being lost, and its Enter accepting the offer `` | 数据丢失 | Windows · 批量核对 2 · 需首次自动模式邀请与快速输入同时出现，核对按回车后发送的正文及队列。 [验收](Windows验收/CC-326-f97137b75e/验收记录.md) |
| CC-316-c739643127 B6215 | 已核对待复现 | 共享 | 2.1.316 · 3652 | `` Fixed some network requests hanging when a compressed response was cut off or corrupted `` | 数据丢失 | Windows · 批量核对 2 · 已验证重定向的共享时限。待用压缩响应中途关闭和缺尾数据两类本地服务测试消费结束。 [验收](Windows验收/CC-316-c739643127/验收记录.md) |
| CC-314-e6404c2909 B6153 | 已核对待复现 | 共享 | 2.1.314 · 3750 | `` Fixed pasted text being lost when a row in the prompt footer was selected `` | 数据丢失 | Windows · 批量核对 2 · 需把焦点移至输入框底栏后发送方括号粘贴，核验正文和光标。 [验收](Windows验收/CC-314-e6404c2909/验收记录.md) |
| CC-314-d26235718e B6152 | 已核对待复现 | 共享 | 2.1.314 · 3749 | `` Fixed pasted text and dragged-in files being lost in Claude's question dialog unless the "Other" row had focus `` | 数据丢失 | Windows · 批量核对 2 · 问题自定义答案有回归，待在非 Other 行聚焦时分别粘贴文本和拖入临时文件。 [验收](Windows验收/CC-314-d26235718e/验收记录.md) |
| CC-299-cc39ac1a66 B5488 | 样本一致 | 共享 | 2.1.299 · 4535 | `` Fixed long pastes in terminals without bracketed paste losing all text after an invisible control character, such as a mis-decoded curly quote `` | 数据丢失 | Codex（Windows） ConPTY 无括号长粘贴过滤 U+0092，前后全文完整。[验收](Windows验收/CC-299-cc39ac1a66/验收记录.md) |
| CC-299-1424b2a073 B5474 | 已核对待复现 | 共享 | 2.1.299 · 4521 | `` Fixed bold, italic and other nested text styles running over table borders or being lost on wrapped rows `` | 数据丢失 | Windows · 批量核对 2 · 本批只验证表格行数，仍需嵌套粗斜体跨行后检查边框与下一格的样式。 [验收](Windows验收/CC-299-1424b2a073/验收记录.md) |
| CC-295-9cf697ab65 B5295 | 已核对待复现 | 共享 | 2.1.295 · 4815 | `` Fixed a queued message being lost when pulled back into the prompt with `↑` or `Esc` just after `←`: prompt history now keeps it `` | 数据丢失 | Windows · 批量核对 2 · 历史追加回归未覆盖左移后立即按上键或 Esc 撤回排队消息的次序。 [验收](Windows验收/CC-295-9cf697ab65/验收记录.md) |
| CC-295-00543fc306 B5290 | 已核对待复现 | 共享 | 2.1.295 · 4809 | `` Fixed text with tabs or bidirectional control characters losing its end at the edge of the screen or drawing over nearby rows `` | 数据丢失 | Windows · 批量核对 2 · 需在终端右边界组合制表符、双向控制字符和相邻行，核验末尾显示宽度。 [验收](Windows验收/CC-295-00543fc306/验收记录.md) |
| CC-293-2982b5ae61 B5178 | 已核对待复现 | 共享 | 2.1.293 · 4898 | `` Fixed a custom agent named `worker` being shown as "Agent" when it starts, and the agent detail dialog's title losing the agent type once the agent finishes `` | 数据丢失 | Windows · 批量核对 2 · 需启动名为 worker 的自定义代理，比对启动提示与完成后详情标题的类型。 [验收](Windows验收/CC-293-2982b5ae61/验收记录.md) |
| CC-280-d71f11d7b2 B4001 | 已核对待复现 | 共享 | 2.1.280 · 6178 | `` Fixed text fields in dialogs losing a typed letter, digit or Space to a keybinding on that key `` | 数据丢失 | Windows · 批量核对 2 · 需在对话框文本输入中注册普通字母、数字、空格快捷键，验证输入优先级。 [验收](Windows验收/CC-280-d71f11d7b2/验收记录.md) |
| CC-243-599fc38a69 B2809 | 已核对待复现 | 共享 | 2.1.243 · 7633 | `` Fixed text that hangs outside its container (for example the sign-in URL in `/login`) losing its leading columns when another part of the screen repaints `` | 数据丢失 | Windows · 批量核对 2 · 需构造超宽登录地址和局部重绘，核对首列残留。无须实际登录。 [验收](Windows验收/CC-243-599fc38a69/验收记录.md) |
| CC-239-ea6d1331f3 B2761 | 已核对待复现 | 共享 | 2.1.239 · 7715 | `` Fixed the `selection:copy` keybinding silently dropping a text selection that had been extended with Shift+Arrow keys `` | 数据丢失 | Windows · 批量核对 2 · 需用 Shift 加方向键扩展已有选择后再复制，分别核对选区范围和接收值。 [验收](Windows验收/CC-239-ea6d1331f3/验收记录.md) |
| CC-224-35b649db3e B2433 | 已核对待复现 | 共享 | 2.1.224 · 8084 | `` Fixed recalled or restored paste content occasionally attaching wrong data or silently losing text when the paste had aged out or placeholder numbers collided `` | 数据丢失 | Windows · 批量核对 2 · 光标跨越粘贴占位符已有测试。仍需恢复过期存储和相同编号的两份不同正文。 [验收](Windows验收/CC-224-35b649db3e/验收记录.md) |
| CC-221-8d5374a083 B2349 | 已核对待复现 | 共享 | 2.1.221 · 8159 | `` Fixed @-mentioned files being silently dropped when pressing Esc to retract a prompt and resubmitting it `` | 数据丢失 | Windows · 批量核对 2 · 需在排队期间附加不同文件，按 Esc 撤回后比对再次发送的路径与附件。 [验收](Windows验收/CC-221-8d5374a083/验收记录.md) |
| CC-218-3dcb66952d B2300 | 已核对待复现 | 共享 | 2.1.218 · 8243 | `` Fixed prompt history entries being dropped or duplicated when history writes raced or failed `` | 数据丢失 | Windows · 批量核对 2 · 已覆盖追加失败和撤销，待以两个写者并发提交检查历史文件的顺序与去重。 [验收](Windows验收/CC-218-3dcb66952d/验收记录.md) |
| CC-149-144e2f046f B1213 | 已核对待复现 | 共享 | 2.1.149 · 9517 | `` Fixed editing a recalled prompt-history entry losing the edit when navigating further up/down with arrow keys `` | 数据丢失 | Windows · 批量核对 2 · 需召回旧提示并改写，往返导航后比较编辑缓存与历史原文。 [验收](Windows验收/CC-149-144e2f046f/验收记录.md) |
| CC-136-08bfd480ff B895 | 已核对待复现 | 共享 | 2.1.136 · 9887 | `` Fixed pasted text being silently dropped when a long prompt with a pasted-text placeholder was auto-truncated `` | 数据丢失 | Windows · 批量核对 2 · 已有占位符删除边界回归，缺少自动截断长提示后再次展开正文的样本。 [验收](Windows验收/CC-136-08bfd480ff/验收记录.md) |
| CC-136-947c74a24e B868 | 已核对待复现 | 共享 | 2.1.136 · 9860 | `` Fixed ReasonML diffs rendering corrupted "undefined" text artifacts at word-diff boundaries `` | 数据丢失 | Windows · 批量核对 2 · 长差异纯文本路径已覆盖。需带 ReasonML 高亮和词级差异的原始文件验证渲染内容。 [验收](Windows验收/CC-136-947c74a24e/验收记录.md) |
| CC-329-0b5335f169 B7758 | 环境受限 | 共享 | 2.1.329 · 1940 | `` Fixed an empty, frozen screen after approving managed settings while the --resume picker, the trust dialog or another set-up screen was waiting `` | 权限与隐私 | Windows · 批量核对 2 · 需真实托管设置审批与会话选择器同时出现。当前独立终端未配置管理策略下发。 [验收](Windows验收/CC-329-0b5335f169/验收记录.md) |
| CC-328-d9bb71312f B7670 | 环境受限 | 共享 | 2.1.328 · 2129 | `` Fixed `/terminal-setup` in Zed replacing a symlinked `keymap.json` with a plain file `` | 权限与隐私 | Windows · 批量核对 2 · 需隔离的 Zed 配置和真实键位安装入口，验证链接保留及目标内容更新。 [验收](Windows验收/CC-328-d9bb71312f/验收记录.md) |
| CC-326-d8d3f83e48 B7088 | 已核对待复现 | 共享 | 2.1.326 · 2404 | `` Fixed Up then Enter answering Yes at the folder trust prompt shown under an already trusted parent folder `` | 权限与隐私 | Windows · 批量核对 2 · 需在延迟出现的信任弹窗前排入上键和回车，并确认未自动接受。 [验收](Windows验收/CC-326-d8d3f83e48/验收记录.md) |
| CC-319-754db43ef4 B6437 | 已核对待复现 | 共享 | 2.1.319 · 3346 | `` Fixed auto mode refusing actions without saying why when permission rules or `autoMode` settings are very large: it now explains and, unless `autoMode` deny rules are set, asks you in the terminal `` | 权限与隐私 | Windows · 批量核对 2 · 待测规则体积过大时提示来源及含有自动拒绝规则时的回退选择。 [验收](Windows验收/CC-319-754db43ef4/验收记录.md) |
| CC-314-306c07d12b B6120 | 环境受限 | 共享 | 2.1.314 · 3717 | `` Fixed "Continue automatically at usage limit" continuing more than three times without a prompt from you when a task restarted itself between waits (a /goal check-in, a background or scheduled task) `` | 权限与隐私 | Windows · 批量核对 2 · 需具备配额恢复事件的测试账号，连续三次等待期间插入后台任务，再检查第四次行为。 [验收](Windows验收/CC-314-306c07d12b/验收记录.md) |
| CC-305-9c0547d13b B5843 | 已核对待复现 | 共享 | 2.1.305 · 4137 | `` Fixed startup warnings printing as raw text above the logo: they now go to the debug log, and permission rules that restrict nothing show as warning rows under the banner `` | 权限与隐私 | Windows · 批量核对 2 · 需在启动前制造无效权限规则，比较首屏标识前的输出和警告区域。 [验收](Windows验收/CC-305-9c0547d13b/验收记录.md) |
| CC-301-25072dabf3 B5686 | 已核对待复现 | 共享 | 2.1.301 · 4332 | `` Fixed a tool call cut off by a message sent mid-turn during its permission check being reported to the model as rejected by the user `` | 权限与隐私 | Windows · 批量核对 2 · 已有权限准备中断不会执行工具的回归，尚需比较模型收到的中断与用户拒绝消息。 [验收](Windows验收/CC-301-25072dabf3/验收记录.md) |
| CC-290-fa1d8ee4ae B5011 | 已核对待复现 | 共享 | 2.1.290 · 5146 | `` Fixed a freeze when the secret scan or a permission prompt met long token-like text `` | 权限与隐私 | Windows · 批量核对 2 · 待用合成的长连续字符测量扫描与权限弹窗的响应时间，避免记录真实敏感文本。 [验收](Windows验收/CC-290-fa1d8ee4ae/验收记录.md) |
| CC-290-1b3a9bd766 B4992 | 环境受限 | 共享 | 2.1.290 · 5127 | `` Fixed sandboxed Monitor tool commands skipping the permission prompt under sandbox auto-allow; they now follow your permission rules `` | 权限与隐私 | Windows · 批量核对 2 · 需可运行的原生沙箱以及 Monitor 自动放行配置，验证工具级 ask 是否保留。 [验收](Windows验收/CC-290-1b3a9bd766/验收记录.md) |
| CC-284-f8e75a8bf4 B4435 | 已核对待复现 | 共享 | 2.1.284 · 5731 | `` Fixed rules symlinked into `.claude/rules` from outside the project being skipped without ever showing the external-imports approval prompt; a `.claude` directory symlinked from outside the project now asks for the same approval `` | 权限与隐私 | Windows · 批量核对 2 · 需分别链接外部规则文件和整个配置目录，首次导入时核对确认框与进入上下文的内容。 [验收](Windows验收/CC-284-f8e75a8bf4/验收记录.md) |
| CC-284-8589d5815e B4434 | 已核对待复现 | 共享 | 2.1.284 · 5730 | `` Fixed the workspace trust dialog appearing a second time after switching renderers or updating when Claude Code was started in the home directory `` | 权限与隐私 | Windows · 批量核对 2 · 需从模拟主目录启动并切换渲染器，检查已确认状态是否跨重启保留。 [验收](Windows验收/CC-284-8589d5815e/验收记录.md) |
| CC-248-1488f7807a B2973 | 已核对待复现 | 共享 | 2.1.248 · 7486 | `` Fixed the trust dialog's list of repo permission rules showing a garbled character when a long rule was cut off in the middle of an emoji `` | 权限与隐私 | Windows · 批量核对 2 · 信任列表工具的切片限制条目数。规则正文的表情字符恰好跨显示上限时仍待实测。 [验收](Windows验收/CC-248-1488f7807a/验收记录.md) |
| CC-246-04fa2168bd B2896 | 环境受限 | 共享 | 2.1.246 · 7591 | `` Fixed a visible API error on the first prompt after idle when `apiKeyHelper` returns short-lived JWTs: an expired cached token is now refreshed before sending, and 401/403 auth errors retry quietly `` | 权限与隐私 | Windows · 批量核对 2 · 需短时效测试令牌与可控 401 或 403 的授权服务，核对空闲后的首次刷新时机。 [验收](Windows验收/CC-246-04fa2168bd/验收记录.md) |
| CC-216-39e26796ed B2249 | 已核对待复现 | 共享 | 2.1.216 · 8314 | `` Fixed telemetry misreporting permission denials: failed permission-prompt requests no longer count as user rejections, and user interrupts are now reported as user aborts instead of rejections `` | 权限与隐私 | Windows · 批量核对 2 · 需分别触发权限提示传输故障和用户中止，核验本地诊断中的事件分类。 [验收](Windows验收/CC-216-39e26796ed/验收记录.md) |
| CC-210-e8e6e2049d B2062 | 已核对待复现 | 共享 | 2.1.210 · 8479 | `` Fixed paste markers leaking into external editors opened from Claude Code, which could appear as stray È/É characters around pasted text `` | 权限与隐私 | Windows · 批量核对 2 · 需用隔离编辑器读取粘贴后的临时文件并原样写回，检查内部标记是否进入正文。 [验收](Windows验收/CC-210-e8e6e2049d/验收记录.md) |
| CC-210-a56a5c360c B2061 | 已核对待复现 | 共享 | 2.1.210 · 8478 | `` Fixed a rendered text fragment leaking into crash telemetry when a UI component returned content outside a styled text element `` | 权限与隐私 | Windows · 批量核对 2 · 需用合成片段触发未包裹文本渲染异常，检查本地记录的堆栈是否包含正文。 [验收](Windows验收/CC-210-a56a5c360c/验收记录.md) |
| CC-126-0025910316 B742 | 已核对待复现 | Win | 2.1.126 · 10058 | `` Windows: clipboard writes no longer expose copied content in process command-line arguments visible to EDR/SIEM telemetry; also fixes >22KB selections not reaching the clipboard `` | 权限与隐私 | Codex（Windows） 模拟接收器验证最长 48 KiB 正文经 stdin，参数为空。未验证官方与系统剪贴板。[验收](Windows验收/CC-126-0025910316/验收记录.md) |
| CC-118-74ef2ad51c B572 | 已核对待复现 | 共享 | 2.1.118 · 10233 | `` Fixed plan acceptance dialog offering "auto mode" instead of "bypass permissions" when running with `--dangerously-skip-permissions` `` | 权限与隐私 | Windows · 批量核对 2 · 需在显式跳过权限的隔离会话中打开计划接受菜单，比对可选模式及最终值。 [验收](Windows验收/CC-118-74ef2ad51c/验收记录.md) |
| CC-337-e564732175 B9055 | 已核对待复现 | 共享 | 2.1.337 · 504 | `` Fixed a long pasted `!` command running twice after pasting it again to expand it `` | 中断与重复执行 | Windows · 批量核对 2 · 需用带计数标记的长 Shell 模式粘贴，连续粘贴两次后检查展开和执行次数。 [验收](Windows验收/CC-337-e564732175/验收记录.md) |
| CC-149-af20a0577d B1218 | 已核对待复现 | 共享 | 2.1.149 · 9522 | `` Fixed a race where a just-submitted prompt could appear twice in the up-arrow history `` | 中断与重复执行 | Windows · 批量核对 2 · 已有追加失败回归，尚缺提交后立即进入历史、延迟写入结束时的去重对照。 [验收](Windows验收/CC-149-af20a0577d/验收记录.md) |
| CC-337-d4bb8b6e6d B9056 | 已核对待复现 | 共享 | 2.1.337 · 505 | `` Fixed a freeze when a long diff with tabs or thousands of small hunks was shown with syntax highlighting off `` | 主流程阻塞 | Windows · 批量核对 2 · 已测单块大量替换，仍需关闭高亮，分别测制表符及数千小块的差异视图。 [验收](Windows验收/CC-337-d4bb8b6e6d/验收记录.md) |
| CC-332-f6406cce32 B8161 | 已核对待复现 | 共享 | 2.1.332 · 1505 | `` Fixed a freeze when a prompt or piped input holds an `@` followed by a very long unbroken string, such as minified CSS with an embedded font `` | 主流程阻塞 | Windows · 批量核对 2 · 引用数量已有边界断言，尚需验证单个超长无断点 @ 引用的解析耗时和内存。 [验收](Windows验收/CC-332-f6406cce32/验收记录.md) |
| CC-331-00518a64de B8033 | 环境受限 | 共享 | 2.1.331 · 1662 | `` Fixed Esc and Stop waiting about a minute or more when the contents of a cloud or network file that Claude is reading stall `` | 主流程阻塞 | Windows · 批量核对 2 · 需有可控读取停顿的云盘或网络卷，观察 Esc 与 Stop 到底层读取停止的延迟。 [验收](Windows验收/CC-331-00518a64de/验收记录.md) |
| CC-330-84daae5c04 B7917 | 已核对待复现 | 共享 | 2.1.330 · 1824 | `` Fixed Esc not ending an LSP tool call that was waiting for a slow or stuck language server `` | 主流程阻塞 | Windows · 批量核对 2 · 启动等待已有限制，尚需验证已启动服务的慢请求是否响应当前轮的 Esc 信号。 [验收](Windows验收/CC-330-84daae5c04/验收记录.md) |
| CC-329-eb7cb80a60 B7757 | 已核对待复现 | 共享 | 2.1.329 · 1939 | `` Fixed a status line script that prints without end freezing the prompt and using gigabytes of memory `` | 主流程阻塞 | Windows · 批量核对 2 · 普通钩子输出已限制。状态栏脚本还需核对持续输出、取消及提示栏重新绘制。 [验收](Windows验收/CC-329-eb7cb80a60/验收记录.md) |
| CC-328-7346f6d375 B7614 | 已核对待复现 | 共享 | 2.1.328 · 2073 | `` Fixed markdown rendering freezing on some very long or malformed input `` | 主流程阻塞 | Windows · 批量核对 2 · 表格行上限不覆盖通用 Markdown 词法分析，待测长内联标记和未闭合片段。 [验收](Windows验收/CC-328-7346f6d375/验收记录.md) |
| CC-327-bfd7c952b9 B7472 | 已核对待复现 | 共享 | 2.1.327 · 2246 | `` Fixed the prompt freezing after rejecting a write to a very large file; a rejected write now shows a short preview `` | 主流程阻塞 | Windows · 批量核对 2 · 已定位拒绝后的差异加载入口。需验证极大文本拒写时的预览上限及磁盘内容。 [验收](Windows验收/CC-327-bfd7c952b9/验收记录.md) |
| CC-326-adee0cbc56 B7194 | 已核对待复现 | 共享 | 2.1.326 · 2511 | `` Fixed a half-written reply sitting frozen with no spinner while Claude Code retried after a mid-response server error `` | 主流程阻塞 | Windows · 批量核对 2 · 需以中途断开的本地响应触发重试，录制下一段开始前动画和输入响应。 [验收](Windows验收/CC-326-adee0cbc56/验收记录.md) |
| CC-325-07995f5516 B6951 | 已核对待复现 | 共享 | 2.1.325 · 2774 | `` Fixed `claude purge` hanging silently when there is no terminal to read keys from, and its project picker and `-i` prompts ignoring the keyboard when stdin is piped `` | 主流程阻塞 | Windows · 批量核对 2 · 需确认主动清理命令与标准输入管道的读取行为，定时清理无法证明交互选择正常。 [验收](Windows验收/CC-325-07995f5516/验收记录.md) |
| CC-293-ff69a8bf4a B5197 | 已核对待复现 | 共享 | 2.1.293 · 4917 | `` Fixed `claude purge` stopping silently (exit 0, or a hang in a terminal) when a file or folder could not be deleted; it now deletes the rest, lists what it could not delete, and exits 1 `` | 主流程阻塞 | Windows · 批量核对 2 · 待核对主动清理遇到单个占用文件后能否继续，分别记录未删列表和命令退出值。 [验收](Windows验收/CC-293-ff69a8bf4a/验收记录.md) |
| CC-290-0cdcaa0f7d B4946 | 已核对待复现 | 共享 | 2.1.290 · 5081 | `` Fixed Claude Code hanging until killed when a `/permissions` tab was clicked while searching in fullscreen mode `` | 主流程阻塞 | Windows · 批量核对 2 · 需在全屏权限配置搜索仍有输入时点击标签，检查焦点恢复和进程响应。 [验收](Windows验收/CC-290-0cdcaa0f7d/验收记录.md) |
| CC-257-27b355fe33 B3117 | 已核对待复现 | 共享 | 2.1.257 · 7314 | `` Fixed a crash when pasting ANSI-colored text (e.g. a CI log) into dialogs like `/feedback` `` | 主流程阻塞 | Windows · 批量核对 2 · 待在弹窗输入中粘贴含颜色和多行换行的合成日志，检查正文及异常退出。 [验收](Windows验收/CC-257-27b355fe33/验收记录.md) |
| CC-218-f80fd0f1b6 B2295 | 已核对待复现 | 共享 | 2.1.218 · 8238 | `` Fixed crashes (maximum call stack exceeded) when a deeply nested watched directory tree was deleted or moved, and when rendering deeply nested UI trees `` | 主流程阻塞 | Windows · 批量核对 2 · 需在临时目录中逐层创建并移走深树，另验深层界面组件递归渲染时的调用栈。 [验收](Windows验收/CC-218-f80fd0f1b6/验收记录.md) |
| CC-208-0bdf5e8439 B2024 | 已迁移 | 共享 | 2.1.208 · 8526 | `` Fixed very large markdown tables stalling rendering or using excessive memory; tables over 200 rows show the first 200 with a "… N more rows" notice `` | 主流程阻塞 | Windows · 批量核对 2 · a09ba928 终端布局前限制表格为 200 行，末尾标注省略数量，保留表格后正文。 [验收](Windows验收/CC-208-0bdf5e8439/验收记录.md) |
| CC-202-0f3e2954f9 B1884 | 已核对待复现 | 共享 | 2.1.202 · 8692 | `` Fixed a crash in the inline Ctrl+R history search when accepting or cancelling while the search was still scanning the history file `` | 主流程阻塞 | Windows · 批量核对 2 · 待在后台扫描历史条目尚未完成时，分别执行确认、退出与快速重新进入。 [验收](Windows验收/CC-202-0f3e2954f9/验收记录.md) |
| CC-157-5a4a4f052b B1354 | 环境受限 | 共享 | 2.1.157 · 9352 | `` Fixed the terminal freezing after approving the managed-settings security dialog at startup `` | 主流程阻塞 | Windows · 批量核对 2 · 需真实托管配置审批。先确认策略生效，再核对回到终端时输入是否恢复。 [验收](Windows验收/CC-157-5a4a4f052b/验收记录.md) |
| CC-149-52e871aa78 B1204 | 环境受限 | 共享 | 2.1.149 · 9508 | `` Fixed the managed-settings approval dialog leaving the terminal frozen after accepting at startup `` | 主流程阻塞 | Windows · 批量核对 2 · 需触发托管设置首次接受流程，记录切回会话后的键盘焦点和渲染状态。 [验收](Windows验收/CC-149-52e871aa78/验收记录.md) |
| CC-147-50e32996cc B1184 | 已核对待复现 | Win | 2.1.147 · 9555 | `` Fixed a rare hang when waiting for scroll to settle on Windows `` | 主流程阻塞 | Windows · 批量核对 2 · 需在 Windows 原生终端快速滚动后等待稳定，复测仍可接收按键的时限。 [验收](Windows验收/CC-147-50e32996cc/验收记录.md) |
| CC-128-4587c133cf B759 | 环境受限 | 共享 | 2.1.128 · 10003 | `` Fixed drag-and-drop image upload hanging on "Pasting text…" when the image read fails `` | 主流程阻塞 | Windows · 批量核对 2 · 需带可暂停读取的真实图像剪贴板和拖放目标，覆盖图片导入停顿后的取消。 [验收](Windows验收/CC-128-4587c133cf/验收记录.md) |
| CC-118-cc001a1e51 B576 | 已核对待复现 | 共享 | 2.1.118 · 10237 | `` Fixed Alt+K / Alt+X / Alt+^ / Alt+_ freezing keyboard input `` | 主流程阻塞 | Windows · 批量核对 2 · 需逐一发送 Alt 组合对应的终端编码，核对下一按键和未绑定按键处理。 [验收](Windows验收/CC-118-cc001a1e51/验收记录.md) |
| CC-275-322b2165b9 B3844 | 已核对待复现 | 共享 | 2.1.275 · 6399 | `` Fixed a terminal `API Error: 400` on every turn for users behind a network gateway that rewrites API error responses when a beta request header is rejected `` | 请求失败 | Windows · 批量核对 2 · 待让隔离网关改写 beta 头拒绝的 400 响应正文，检查后续每轮是否继续携带该头。 [验收](Windows验收/CC-275-322b2165b9/验收记录.md) |
| CC-211-ba661789ba B2125 | 环境受限 | 共享 | 2.1.211 · 8470 | `` Fixed a prompt-caching regression on Bedrock, Vertex, Mantle, and Foundry that billed the trailing system context block as fresh input tokens on every request. `` | 请求失败 | Windows · 批量核对 2 · 需要能查看实际计费与缓存命中的 Bedrock、Vertex、Mantle 或 Foundry 账号。 [验收](Windows验收/CC-211-ba661789ba/验收记录.md) |
| CC-334-9807b22b1e B8572 | 已核对待复现 | 共享 | 2.1.334 · 947 | `` Fixed needless auto-compaction, or a false "Prompt is too long" error, after a response hit the output token limit before it wrote any text `` | 恢复与上下文 | Windows · 批量核对 2 · 需构造首段无正文且达到输出上限的模型结果，检查后续压缩和提示过长错误。 [验收](Windows验收/CC-334-9807b22b1e/验收记录.md) |
| CC-332-3af334b6c2 B8155 | 已核对待复现 | 共享 | 2.1.332 · 1499 | `` Fixed turns ending in "Prompt is too long" after repeated auto-compaction failures when one more compaction at the context limit could have kept them going `` | 恢复与上下文 | Windows · 批量核对 2 · 已有提示过长回退测试，待触发多轮自动压缩失败后在上下文上限再次尝试。 [验收](Windows验收/CC-332-3af334b6c2/验收记录.md) |

<a id="priority-14"></a>
### 启动与其他运行时（22）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-332-4423d54d55 B8181 | 环境受限 | 共享 | 2.1.332 · 1525 | `` Fixed dictated text past 10,000 characters being lost `` | 数据丢失 | Windows · 批量核对 2 · 需真实或可回放的语音识别流，检查超过一万字符时末段转写与提交内容。 [验收](Windows验收/CC-332-4423d54d55/验收记录.md) |
| CC-326-169d75bb15 B7287 | 已核对待复现 | 共享 | 2.1.326 · 2604 | `` Fixed the last item of JSON lists and right-aligned numbers losing their indent in command and tool output `` | 数据丢失 | Windows · 批量核对 2 · 待核对 JSON 数组尾行与数字对齐，分别比较工具输出和命令输出中的空格。 [验收](Windows验收/CC-326-169d75bb15/验收记录.md) |
| CC-214-0afc66a607 B2188 | 已核对待复现 | 共享 | 2.1.214 · 8347 | `` Fixed a crash when a feature flag evaluates to null, and a bug where a malformed flag payload could wipe the cached feature flags `` | 数据丢失 | Windows · 批量核对 2 · 需独立配置的特性开关回放，核对 null 读取和无效载荷到达后的历史缓存。 [验收](Windows验收/CC-214-0afc66a607/验收记录.md) |
| CC-141-eb39741b29 B1015 | 已核对待复现 | 共享 | 2.1.141 · 9749 | `` Fixed early analytics events being silently dropped when fired before logger initialization `` | 数据丢失 | Windows · 批量核对 2 · 需在日志初始化前记录事件，随后检查初始化及退出时的投递顺序和重复数。 [验收](Windows验收/CC-141-eb39741b29/验收记录.md) |
| CC-105-a9a457e645 B348 | 环境受限 | 共享 | 2.1.105 · 10486 | `` Fixed inbound channel notifications being silently dropped after the first message for Team/Enterprise users `` | 数据丢失 | Windows · 批量核对 2 · 缺少 Team 或 Enterprise 测试频道，需连续两次以上通知核对入站顺序和订阅状态。 [验收](Windows验收/CC-105-a9a457e645/验收记录.md) |
| CC-290-661bcd79cf B5023 | 已核对待复现 | 共享 | 2.1.290 · 5158 | `` Fixed a freeze of several seconds when secret masking met very long unbroken text `` | 权限与隐私 | Windows · 批量核对 2 · 需测合成长字符串经过脱敏前后的耗时及保留长度，不使用真实凭据。 [验收](Windows验收/CC-290-661bcd79cf/验收记录.md) |
| CC-277-373007a1c4 B3917 | 已迁移 | 共享 | 2.1.277 · 6296 | `` Fixed interactive start-up hanging or showing an error for `ANTHROPIC_API_KEY` users when `~/.claude.json` holds a malformed `customApiKeyResponses` value `` | 权限与隐私 | Windows · 批量核对 2 · e3e53567 读取损坏的确认记录时过滤无效值，交互启动恢复询问，默认不授权。 [验收](Windows验收/CC-277-373007a1c4/验收记录.md) |
| CC-274-1e39104c09 B3768 | 已核对待复现 | 共享 | 2.1.274 · 6510 | `` Fixed `/status` not showing the `apiKeyHelper` failure that its own error banner told you to check `` | 权限与隐私 | Windows · 批量核对 2 · 需让临时 apiKeyHelper 返回错误，再检查状态界面能否解释自身显示的告警。 [验收](Windows验收/CC-274-1e39104c09/验收记录.md) |
| CC-261-ae7ebb1fc8 B3294 | 环境受限 | 共享 | 2.1.261 · 7099 | `` Fixed `gcpAuthRefresh` opening a browser at startup when the Google credential check was slow, even though the credential was still valid `` | 权限与隐私 | Windows · 批量核对 2 · 缺少仍有效且延迟响应的 Google 测试身份，需验证是否错误启动浏览器授权。 [验收](Windows验收/CC-261-ae7ebb1fc8/验收记录.md) |
| CC-207-348cf93192 B2008 | 环境受限 | Win | 2.1.207 · 8583 | `` Fixed an indefinite hang on Windows when AWS credential resolution stalls (e.g. a stuck `credential_process`): the 60-second stall guard now fires instead of waiting forever. `` | 权限与隐私 | Windows · 批量核对 2 · 需专用 AWS 凭据测试环境和可控停顿的 credential_process，验证 Windows 等待上限。 [验收](Windows验收/CC-207-348cf93192/验收记录.md) |
| CC-329-d0beac5702 B7812 | 已核对待复现 | 共享 | 2.1.329 · 1994 | `` Fixed a custom cancel key not working in `/add-dir`, `/tui` feedback and the save-workflow form `` | 中断与重复执行 | Windows · 批量核对 2 · 待分别在目录、反馈及选择弹窗中重绑取消键并检查返回焦点。 [验收](Windows验收/CC-329-d0beac5702/验收记录.md) |
| CC-332-58d2ee215e B8201 | 已核对待复现 | 共享 | 2.1.332 · 1547 | `` Fixed Code Mode silently skipping a tool call whose input has a list of over 4,096 items, and freezing on a very large typed array in a tool's input, which is now refused `` | 主流程阻塞 | Windows · 批量核对 2 · 需独立 Code Mode 输入边界对照，记录 4096 项上下的普通列表以及超大类型数组错误。 [验收](Windows验收/CC-332-58d2ee215e/验收记录.md) |
| CC-331-982875b437 B8051 | 已核对待复现 | 共享 | 2.1.331 · 1681 | `` Fixed the CLI freezing on some replies, and quoted text sometimes going missing or showing twice `` | 主流程阻塞 | Windows · 批量核对 2 · 需保留原响应中的引文段落及相邻 Markdown 标记，对照终端是否出现漏文或停顿。 [验收](Windows验收/CC-331-982875b437/验收记录.md) |
| CC-328-e3fa4f15b9 B7684 | 已迁移 | 共享 | 2.1.328 · 2143 | `` Fixed a crash at startup when `FORCE_COLOR` is set to a negative number `` | 主流程阻塞 | Windows · 批量核对 2 · 4849731e 动态加载终端依赖前将负数颜色级别置零，恢复 CLI 启动。 [验收](Windows验收/CC-328-e3fa4f15b9/验收记录.md) |
| CC-328-2062fd8748 B7615 | 已核对待复现 | 共享 | 2.1.328 · 2074 | `` Fixed rare screen freezes `` | 主流程阻塞 | Windows · 批量核对 2 · 公告未指明输入或屏幕大小。需采集卡顿时的重绘次数和最后一帧，避免与其他冻结条目重复计数。 [验收](Windows验收/CC-328-2062fd8748/验收记录.md) |
| CC-290-20309665ed B4966 | 已核对待复现 | 共享 | 2.1.290 · 5101 | `` Fixed a freeze after sending some very long messages `` | 主流程阻塞 | Windows · 批量核对 2 · 需在终端提交不同长度的单行和多行文本，记录按回车至发送及恢复输入的时间。 [验收](Windows验收/CC-290-20309665ed/验收记录.md) |
| CC-288-4db44b2fa4 B4846 | 已核对待复现 | 共享 | 2.1.288 · 5314 | `` Fixed a stall when launching an agent whose `tools:` lists very many `Agent(...)` entries `` | 主流程阻塞 | Windows · 批量核对 2 · 需大量不同的 Agent 工具声明，独立统计解析、去重和启动首个子代理的耗时。 [验收](Windows验收/CC-288-4db44b2fa4/验收记录.md) |
| CC-287-b1d829ae7c B4755 | 已迁移 | Win | 2.1.287 · 5417 | `` Windows: Fixed interactive `claude` hanging or crashing with "Raw mode is not supported" when its input is piped or redirected; it now says why and exits (use `-p` for piped input) `` | 主流程阻塞 | Codex（Windows） fad5c5db 交互 CLI 遇管道或文件重定向提示 -p 并退出，打印输入正常。[验收](Windows验收/CC-287-b1d829ae7c/验收记录.md) |
| CC-199-8ed9d4188e B1848 | 已核对待复现 | 共享 | 2.1.199 · 8743 | `` Fixed background job progress indicators stalling for minutes while the job ran long commands `` | 主流程阻塞 | Windows · 批量核对 2 · 需后台命令持续运行时连续采样任务进度，区分进程无输出与界面没有刷新。 [验收](Windows验收/CC-199-8ed9d4188e/验收记录.md) |
| CC-299-6ad1dcc73d B5513 | 已核对待复现 | 共享 | 2.1.299 · 4560 | `` Fixed scheduled tasks and loops firing again after every turn, or firing early, during the repeated hour when daylight saving time ends `` | 请求失败 | Windows · 批量核对 2 · 需固定夏令时回拨的重复时段，以同一任务观察多轮调度和下一次触发时间。 [验收](Windows验收/CC-299-6ad1dcc73d/验收记录.md) |
| CC-110-d90eaed5ef B408 | 已核对待复现 | 共享 | 2.1.110 · 10413 | `` Fixed queued messages briefly appearing twice during multi-tool-call turns `` | 请求失败 | Windows · 批量核对 2 · 需并发工具返回前后核对消息队列、终端行数及一次性入模情况。 [验收](Windows验收/CC-110-d90eaed5ef/验收记录.md) |
| CC-153-93f2f6f5c4 B1286 | 环境受限 | Win | 2.1.153 · 9452 | `` Fixed Windows update rollback: if a Windows update fails, Claude Code now restores the original executable by copy and tells you how to recover `` | 恢复与上下文 | Windows · 批量核对 2 · 缺少可回滚的隔离 Windows 安装包及升级故障环境。待核对可执行文件恢复和失败提示。 [验收](Windows验收/CC-153-93f2f6f5c4/验收记录.md) |

<a id="priority-0"></a>
### MCP（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9313"></a>CC-340-6230685843 B9313 | 样本一致 | Win | 2.1.340 · 328 | `` Windows: Fixed tools of local Python MCP servers hanging when they start another program, such as Git `` | 主流程阻塞 | Codex（Windows） Python 3.13.15 调 Git 返回正常，未验继承管道和长驻子进程。补验休眠后代及 1 MiB 输出，均正常，未核实管道句柄继承。[验收](Windows验收/CC-340-6230685843/验收记录.md) |

<a id="priority-1"></a>
### 会话与历史（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-280-63c7494444 B4048 | 已迁移 | Win | 2.1.280 · 6225 | `` Windows: Fixed background cleanup deleting a directory symlink or junction used to relocate `~/.claude/session-env`, `image-cache` or another cleaned-up folder `` | 权限与隐私 | Codex（Windows） e0118a14 实测十分钟清理保留三个迁移目录链接，新文件完好，过期项移除。[验收](Windows验收/CC-280-63c7494444/验收记录.md) |
| CC-211-b113c33ca2 B2109 | 已迁移 | Win | 2.1.211 · 8454 | `` Fixed headless print-mode sessions on Windows crashing or silently exiting when stdin is unreadable `` | 主流程阻塞 | Codex（Windows） 归并 1aca3e45。未连接管道下文本模式警告并完成请求，流式输入报错退出 1。[验收](Windows验收/CC-211-b113c33ca2/验收记录.md) |

<a id="priority-3"></a>
### 模型与请求（5）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-118-1c53272d7e B569 | 已核对待复现 | Win+Linux | 2.1.118 · 10230 | `` Fixed credential save crash on Linux/Windows corrupting `~/.claude/.credentials.json` `` | 数据丢失 | Windows · 批量核对 2 · 加密存储测试已有读写及拒绝损坏内容的断言。仍要测旧凭据文件在写入中途退出的完整性。 [验收](Windows验收/CC-118-1c53272d7e/验收记录.md) |
| CC-265-e7985e6480 B3379 | 环境受限 | Win | 2.1.265 · 7060 | `` Windows: Fixed Read, Write and Edit refusing every file ("symlink resolution changed after permission was checked") when running inside an AppContainer or restricted-token sandbox `` | 权限与隐私 | Codex（Windows） 文件工具在模拟 realpath 错误下正常，未验受限令牌。[验收](Windows验收/CC-265-e7985e6480/验收记录.md) |
| CC-281-9630c0e607 B4139 | 环境受限 | Win | 2.1.281 · 6036 | `` Fixed `gcpAuthRefresh`/`awsAuthRefresh` login processes being left running (and holding their localhost callback port on Windows) when Claude Code exits or the refresh times out `` | 中断与重复执行 | Windows · 批量核对 2 · 需要隔离的云端刷新进程和本地回调服务，退出及超时时分别核查进程与监听端口。 [验收](Windows验收/CC-281-9630c0e607/验收记录.md) |
| CC-290-23522e6231 B4998 | 环境受限 | Win+Linux | 2.1.290 · 5133 | `` Fixed a freeze before the first request and in the `/sandbox` Config tab on Linux and WSL when a sandbox read rule such as `~/**/.env` covers a large folder `` | 主流程阻塞 | Windows · 批量核对 2 · 需 Linux 或 WSL 原生沙箱，在含大量子目录的隔离主目录观察配置加载与首次请求延迟。 [验收](Windows验收/CC-290-23522e6231/验收记录.md) |
| CC-214-51cfcf4403 B2191 | 环境受限 | Win | 2.1.214 · 8350 | `` Fixed streaming turns failing with "Socket is closed" behind corporate proxies on Windows `` | 请求失败 | Windows · 批量核对 2 · 需公司代理的断流复现场景，待观察 Windows 连接复用、响应到达顺序和重试次数。 [验收](Windows验收/CC-214-51cfcf4403/验收记录.md) |

<a id="priority-4"></a>
### 上下文与内存（4）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-233-c7a37c7b9b B2580 | 部分覆盖 | Win | 2.1.233 · 7917 | `` Fixed Windows paths spelled with the NT `\??\` device prefix bypassing UNC path validation, closing an NTLM credential-leak vector `` | 权限与隐私 | Codex（Windows） 7c4f4d8 设备前缀纳入 UNC 预检和审批，CLI 和桌面 Read 已验。未测全部写入及 Shell 组合。[验收](Windows验收/CC-233-c7a37c7b9b/验收记录.md) |
| CC-331-abe9ae793a B8050 | 环境受限 | Win | 2.1.331 · 1680 | `` Windows: Fixed a possible crash when the machine is almost out of memory `` | 主流程阻塞 | Windows · 批量核对 2 · 缺少可限额的 Windows 虚拟机和上游内存压力触发样本，不对共享主机施加系统级内存压力。 [验收](Windows验收/CC-331-abe9ae793a/验收记录.md) |
| CC-277-15f7a0fdad B3933 | 环境受限 | Win | 2.1.277 · 6312 | `` Fixed a rare case on Windows where a turn could stop with an error such as "Out of memory" right after Claude replied, so that reply's tool calls never ran `` | 主流程阻塞 | Windows · 批量核对 2 · 缺少受控的低内存 Windows 环境，需在模型回复完成和工具实际调度之间注入受限分配。 [验收](Windows验收/CC-277-15f7a0fdad/验收记录.md) |
| CC-229-f5912d05f9 B2505 | 部分覆盖 | Win | 2.1.229 · 8003 | `` Fixed a file-watcher handle leak after atomic file replacements, and an uncaught error on Windows when the scheduled-tasks watcher failed on a network or virtual filesystem `` | 主流程阻塞 | Codex（Windows） CLI 监听注入 ENOSYS 后完成请求，75 次替换句柄稳定，真实网络盘仍待验。[验收](Windows验收/CC-229-f5912d05f9/验收记录.md) |

<a id="partial"></a>
## 部分覆盖（47）

仅处理未覆盖分支。先复核已有修复和平台记录。

<a id="partial-5"></a>
### Shell 与进程（8）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b6689"></a>CC-323-ceceb0f10b [B6689](第二百五十二批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.323 · 2917 | `` Fixed `ExitWorktree`, the worktree exit dialog and `/resume` leaving the session in the wrong folder when the folder the shell was in before entering the worktree had been deleted `` | 原目录删除后工作树保留或移除均正确退出并清除恢复标记。CLI 和桌面通过，交互式 /resume 和退出选择框未单验。 375e5971b [Win·仅关联文件](#win6689) |  |
| <a id="b6686"></a>CC-323-1b3eff1880 [B6686](第四十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.323 · 2914 | `` Fixed Edit and Bash running out of memory on certain `/proc` files, and Edit hanging or running out of memory on devices and named pipes `` | Edit 拒绝设备与管道，对报告零长度的文件应用 10 MiB 读取上限。Bash 和 Linux /proc 仍需核对。 a94c09bd 3872d40e [Win·仅关联文件](#win6686) |  |
| <a id="b5533"></a>CC-299-641bf6a2cb [B5533](第一百一十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.299 · 4580 | `` Fixed plan mode running a write (an MCP tool's, a file's, a shell command's) that a `PreToolUse` hook or a mod's `tool.check` hook allowed `` | 计划模式下钩子允许文件写入仍需确认。Shell、MCP 和 mod 分支未验。 7ff55733 [Win·仅关联文件](#win5533) |  |
| CC-282-d8cbcb1eff [B4265](第一百五十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.282 · 5915 | `` Fixed Bash permission rules with a mid-pattern `:*` being skipped in settings files while `--allowedTools` honored them; they now work from every source, with a startup warning on how they match `` | 文件和命令行均保留中间的 :* 规则。加载警告已测，交互启动显示待验。 c769ef4f |  |
| <a id="b3218"></a>CC-260-a413f46c87 [B3218](第二百零八批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.260 · 7159 | `` Fixed `Edit`/`Write`/`Read` permission rules whose path contains parentheses being dropped as invalid or ignored by the Bash sandbox, which left "read-only" folders writable `` | CLI 沙箱正确识别括号路径，读写拒绝生效。桌面文件工具通过，桌面 Bash 沙箱初始化失败待查。 b8892551 [Win·仅关联文件](#win3218) |  |
| <a id="b2816"></a>CC-243-b58de6f0f2 [B2816](第一百三十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.243 · 7640 | `` Fixed hook `if` conditions like `Bash(cat *)` firing on unrelated Bash commands when the command contained `$()` or backtick command substitution followed by more arguments `` | 已验替换后接参数和反引号。复杂包装命令仍保守触发，待单验。 0bf75ea5 [Win·仅关联文件](#win2816) |  |
| <a id="b1519"></a>CC-170-5245b00530 [B1519](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.170 · 9141 | `` Fixed sessions not saving transcripts (and not appearing in --resume) when launched from the VS Code integrated terminal or any shell that inherited Claude Code environment variables. `` | 继承父环境仍保存并可恢复，编辑器宿主未独立验收。 [Win·前轮实测或回归](#win1519) 前轮模拟编辑器环境三轮落盘，未运行实际插件。 |  |
| <a id="b1461"></a>CC-163-2a82612649 [B1461](第一百三十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.163 · 9229 | `` Fixed hook `if: "Bash(...)"` conditions firing on every Bash command containing `$()` or `$VAR`; the pattern now matches against commands inside subshells and backticks too `` | 已验变量、子 shell 和嵌套替换。未识别程序保留全触发，待扩充样本。 0bf75ea5 [Win·仅关联文件](#win1461) |  |

<a id="partial-6"></a>
### 文件与搜索（6）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-334-bc1bbb6c75 [B8667](第二百五十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.334 · 1048 | `` Fixed Edit writing curly quotes into code when the text it replaced was given with a `\u2019`-style escape `` | Edit 识别旧文本里的四种弯引号转义，精确匹配时保留新代码引号。优先保留源码字面量，其他转义待查。 3e5b59646 |  |
| <a id="b5723"></a>CC-302-3c2afc7a8f [B5723](第八十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.302 · 4253 | `` Fixed the Read tool loading an image file of any size, or a pipe or device named like an image, entirely into memory; image sources over 128 MB are now refused `` | Moss 限制 20 MiB 并拒绝非普通文件。官方 128 MiB，两端均拒绝超出官方上限的图片。 [Win·部分验证](#win5723) 图片相关回归已跑，特殊设备路径未全部验证。 |  |
| <a id="b3850"></a>CC-275-e24ebd94d2 [B3850](第八十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.275 · 6405 | `` Fixed Grep, Glob and @-file suggestions hanging or running out of memory on searches over the 20MB output cap, and system ripgrep reporting "no matches" instead of an error after a flood of warnings `` | 系统 rg 的 20.2 MB 告警在 Moss 触发输出上限错误。尚未验证文件建议和原生内嵌分支。 [Win·部分验证](#win3850) 搜索回归已跑，超 20 MB 文件建议未独立回放。 |  |
| <a id="b1426"></a>CC-162-51bfb39e5c [B1426](第一百三十九批验收/验收记录.md) | 部分覆盖 | Win | 2.1.162 · 9247 | `` Fixed Windows permission rules never matching when spelled with backslashes (`~\`, `\\server\share`) or case-variant paths, and Read deny rules not hiding files from Glob/Grep results `` | 补齐搜索的读取拒绝过滤。Windows 反斜杠、UNC 和大小写待原生验证。 fcb68c6f [Win·部分验证](#win1426) 搜索结果读取拒绝过滤回归已跑，更多 Windows 反向场景未确认。 |  |
| <a id="b948"></a>CC-139-4350fbf65c [B948](第八十一批验收/验收记录.md) | 部分覆盖 | Win | 2.1.139 · 9825 | `` Fixed Grep results not relativizing Windows drive-letter paths and count mode reporting wrong totals for single-file paths `` | 单文件两行计数已验证；Windows 盘符相对化仍需原生验证。 [Win·前轮实测或回归](#win948) 前轮盘符和中文路径内容、计数正确。 |  |
| CC-295-9086687b57 B9¹ | 部分覆盖 | 共享 | 2.1.295 · 4821 | `` Fixed Edit treating a file as fully read when its contents changed without its modification time advancing `` | 外部改写但保留 mtime 的整读样本。局部 Edit 和整文件 Write 均未显示独立版本差异。 |  |

<a id="partial-7"></a>
### 权限与安全（3）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9359"></a>CC-341-ea61936969 [B9359](第二百一十批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.341 · 221 | `` Fixed Claude Code sometimes undoing another program's edit to `settings.json`, and deleting mistyped permission rules before it could warn you about them `` | 增删规则和目录使用最新设置，删除文件后不恢复旧授权。错误规则、异常根节点、钩子阻止写入待核。 6769748e [Win·仅关联文件](#win9359) |  |
| <a id="b4267"></a>CC-282-378100c9bc [B4267](第二百零七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.282 · 5917 | `` Fixed managed settings ignoring a mistyped value for boolean lock keys such as `disableClaudeAiConnectors` or `allowManagedPermissionRulesOnly`; the lock now applies and startup names the key `` | 八个顶层托管布尔锁按官方限制值处理错误类型，保留同级拒绝并提示字段。嵌套和特殊锁待核。 199f192b [Win·仅关联文件](#win4267) |  |
| <a id="b1481"></a>CC-166-85a12631b6 [B1481](第二百零九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.166 · 9200 | `` Fixed managed settings with an invalid entry silently disabling enforcement of their remaining valid policies `` | 八项托管偏好类型错误时忽略该项，保留有效拒绝。CLI 和桌面读写对照通过。其他字段、真实策略下发待核。 fae5ea9a [Win·仅关联文件](#win1481) |  |

<a id="partial-8"></a>
### 配置与项目说明（4）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9193"></a>CC-339-28c83de61f [B9193](第二百五十四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.339 · 396 | `` Fixed `~` not being expanded in some flags written with `=`, such as `--settings=~/settings.json` and `--debug-file=~/debug.log` `` | --settings 和 --debug-file 展开家目录，等号与空格形式均验证了配置生效和日志位置。其他参数未测。 2d5385408 [Win·仅关联文件](#win9193) |  |
| CC-337-67059b9b9d [B9084](第五十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.337 · 533 | `` Fixed `/code-review` skipping some REVIEW.md rules: past 150,000 bytes, in folders with brackets or parentheses in their name, and sometimes in every folder of a large repository `` | 有字面路径、分目录与 150000 字节限制。超限时仍会跳过规则，大仓库边界未验。 |  |
| <a id="b8782"></a>CC-335-5f84c6e841 [B8782](第二百五十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.335 · 838 | `` Fixed `~/.claude.json` being replaced with default settings at startup when the drive returned an I/O error or timed out `` | 启动读不到配置时提示并停止写回。CLI 与桌面保留只写文件，模拟 I/O 错误通过，真实磁盘超时未验。 dc2f635e7 [Win·仅关联文件](#win8782) |  |
| CC-121-ecf0883bf3 [B689](第一百九十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.121 · 10123 | `` Fixed invalid legacy enum values in `settings.json` invalidating the entire settings file `` | 跳过无效 thinkingMode，保留同文件规则和原始值。官方未列全旧枚举，未放宽权限字段。 d3cb937d |  |

<a id="partial-9"></a>
### Git 与工作树（5）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9176"></a>CC-339-98b7590029 [B9176](第二百七十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.339 · 379 | `` Fixed worktrees being removed although work had just been saved in them, a workflow was running in them, or the session was launched in them `` | 复查并锁定清理对象，CLI 与桌面恢复时保护刚写入的变更。其他运行中工作流、启动位置未全覆盖。 1f9b418a1 [Win·定向回归](#win9176) 真实 Git 清理前复查，其他工作流分支沿用台账边界。 |  |
| <a id="b8804"></a>CC-335-03dcf70080 [B8804](第二百七十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.335 · 860 | `` Fixed Remove at the worktree exit question deleting files or commits made while it was open, when it had shown none `` | 退出及自动清理前复查，保留新增文件或提交。工具路径实测，终端确认窗口待原生核对。 1f9b418a1 [Win·定向回归](#win8804) 真实 Git 复查新文件、新提交与暂存区。终端确认窗口未单独验证。 |  |
| CC-331-6a73d7f774 [B8025](第三百三十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.331 · 1654 | `` Fixed `/diff` hiding its key hints and not selecting files in windows of 24 to 26 rows, and leaving out files added with `git add -N` in a repository with no commits `` | 首次提交前正确列出 add -N、已暂存与部分暂存文件，窄窗口待验。 ff303d9a4 |  |
| <a id="b3237"></a>CC-260-d4f1a9cbb3 [B3237](第二百三十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.260 · 7178 | `` Fixed `-p --resume`/`--continue` (as used by the desktop app) failing on every retry once a session's worktree directory lost its git metadata; it now fails once, then resumes without the worktree `` | 工作树目录消失时清除失效状态并回主目录。仅 .git 缺失官方仍入工作树，旧说明的首次失败未命中。 9fb77a6f6 [Win·仅关联文件](#win3237) |  |
| <a id="b381"></a>CC-108-05ef441574 [B381](第一百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.108 · 10451 | `` Fixed `--teleport` and `--resume <id>` precondition errors (e.g. dirty git tree, session not found) exiting silently instead of showing the error message `` | 不存在的会话编号报错退出 1，未验远程传送。 [Win·前轮实测或回归](#win381) 前轮本地不存在的会话 ID 退出 1，未涉及远端。 |  |

<a id="partial-10"></a>
### 钩子（6）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b9441"></a>CC-345-132b7760db [B9441](第二百七十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.345 · 113 | `` Fixed background hooks failing silently: you now see when one fails, and Claude gets the message of an `async` hook that exits with code 2 `` | 非零退出显示失败，退出码 2 的 stderr 限长、转义并反馈给模型。CLI 七组及桌面通过，交互终端显示待验。 e49517655 [Win·定向回归](#win9441) 异步 exit 2 保留 stderr，未补齐全部交互终端显示分支。 |  |
| CC-332-4f7ff1755b [B8159](第二百三十七批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.332 · 1503 | `` Fixed a freeze and context overflow when a hook blocks or fails during a turn, or after `/compact`, with a very large log; text over about 50,000 characters is now shortened `` | 阻止错误超过 51024 字符保留首尾，另存副本。无法保存时仍可见首尾。压缩后和终端渲染待验。 954fd4540 |  |
| <a id="b8031"></a>CC-331-b4615620d6 [B8031](第一百三十一批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.331 · 1660 | `` Fixed Stop hooks that read the transcript missing the last reply in Claude Desktop; SubagentStop hooks now wait for it too `` | CLI 结束钩子读取前等待写入，桌面四轮一致。SubagentStop 只验证等待顺序，真实子代理待验。 b3ede6fb [Win·仅关联文件](#win8031) |  |
| <a id="b5351"></a>CC-296-7ee1ecf091 [B5351](第一百二十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.296 · 4659 | `` Fixed PostToolUse hooks in managed settings not applying `updatedMCPToolOutput` in some sessions `` | 本地 MCP 旧字段可替换结果，新字段优先。尚需验证受管设置在不同会话中的加载及优先级。 519c0205 [Win·仅关联文件](#win5351) |  |
| CC-261-e1e301b6f0 [B3287](第二百四十二批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.261 · 7092 | `` Fixed resuming a session losing hook output and other context around parallel tool calls, which changed the resumed request `` | 启用保存时恢复并行工具的单条和连续多条钩子上下文。保留原有保存开关，其他附件待查。 3c460201d 882a2c1cd |  |
| <a id="b3028"></a>CC-251-4bf3f34bf3 [B3028](第一百九十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.251 · 7414 | `` Fixed an `additionalDirectories` entry containing a null byte crashing startup, or breaking `/add-dir` and later settings updates when it came from an SDK host, IDE, or hook; it is now skipped `` | 启动和 MCP 跳过含空字节的目录。SDK、IDE 和钩子中途更新待验。 b791800c [Win·仅关联文件](#win3028) |  |

<a id="partial-11"></a>
### 技能与插件（5）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-321-af097ba02d [B6564](第二百九十二批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.321 · 3212 | `` Fixed project skills, commands and agents staying missing after their folder was removed and came back mid-session, such as with `git stash`, including after entering a worktree `` | CLI 与桌面恢复项目技能及命令目录后加载新正文。进入工作树后原项目目录实测一致。代理定义和菜单未结案。 03c6d9307、43100b33b | Codex（Windows） 6efb5117 Windows 修复目录监听，CLI 和 CDP 已验证移走及恢复，代理和菜单未验。[验收](Windows验收/CC-321-af097ba02d/验收记录.md) |
| <a id="b4269"></a>CC-282-edc3d540d9 [B4269](第二百零五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.282 · 5919 | `` Fixed repository, user and `--add-dir` skills, commands and skills-directory plugin manifests pre-approving their own tools via `allowed-tools` under managed `allowManagedPermissionRulesOnly` `` | 仅允许托管规则时，用户、仓库、附加目录技能和旧命令不再预授权工具。官方插件清单待核。 0ad04198 [Win·仅关联文件](#win4269) |  |
| CC-260-f0d6488038 [B3225](第一百七十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.260 · 7166 | `` Fixed managed `skillOverrides` entries keyed on a bundled skill's alias (e.g. `checkup` for `/doctor`) not applying, and `Skill(name)` deny rules not covering a nested skill listed as `<dir>:name` `` | 动态重名技能的短名拒绝及前缀拒绝生效。普通命令见第 173 批，受管内置别名仍待核实。 3d791cbf |  |
| CC-212-0ac1eed2d1 [B2155](第二百三十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.212 · 8412 | `` Fixed @-mentions attaching nothing after a partial file read, plugin uninstall targeting the wrong marketplace, and false "Command timed out" on exit code 143 `` | 部分读取后 @ 引用附上正文。主动退出 143 与真实超时可区分，sleep 不再误转后台。插件卸载待核。 3bde0c879 fd2f0f314 a22436741 |  |
| <a id="b1561"></a>CC-174-edcab80101 [B1561](第二百二十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.174 · 9095 | `` Fixed skill hot-reload re-sending the entire skill listing when a single skill changed; only changed skills are now re-announced `` | 同进程 CLI 监视器实测只追加新增或说明变化的技能，正文变化不重发。桌面重启有效，同实例未刷新，待核工作区监视和钩子。 ad44f897e [Win·仅关联文件](#win1561) |  |

<a id="partial-12"></a>
### 桌面与编辑器（3）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b7625"></a>CC-328-a114945f90 [B7625](第一百一十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.328 · 2084 | `` Fixed some Claude Desktop sessions on third-party providers, other than scheduled tasks, ending for good with "Prompt is too long" after large tool results; the largest are now left out `` | 第三方桌面单次超限后恢复，未验证重开及持续超限。 [Win·未直接验证](#win7625) 持续限流与重启组合未直接复现。 |  |
| <a id="b4557"></a>CC-285-8bd3642884 [B4557](第四十六批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.285 · 5625 | `` Fixed an approved Edit never going through when its target is a device, such as a file symlinked to /dev/null, and the approval came from the IDE diff view or changed the edit `` | Edit、Write 拒绝特殊文件，校验后目标变为设备链接也会拒绝。未单验 IDE 差异审批。 a94c09bd 3872d40e [Win·仅关联文件](#win4557) |  |
| CC-246-f224d27148 [B2891](第三百零四批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.246 · 7586 | `` Fixed sessions that ended in plan mode resuming outside plan mode in the VS Code extension, and in `claude -p --continue`/`--resume` with a permission prompt tool, when no permission mode was set `` | -p 配置权限提示工具后，恢复和继续会话均保留计划模式，显式 default 优先。编辑器扩展未验。 0e9cc2cb3 |  |

<a id="partial-13"></a>
### 终端界面（4）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-269-910c45556b [B3540](第三百一十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.269 · 6783 | `` Fixed terminal escape codes, line breaks and oversized text from a background task's on-disk record reaching the task list and task notifications when work is resumed `` | 恢复通知清理控制符、换行及超长任务描述。任务列表未验。 adf150015 |  |
| <a id="b2283"></a>CC-218-9773679362 [B2283](第二百六十二批验收/验收记录.md) | 部分覆盖 | Win | 2.1.218 · 8226 | `` Fixed Windows paths with `\u`-prefixed segments (like `C:\Users\unicorn`) being corrupted into CJK characters in tool inputs, which made those files inaccessible `` | 无效工具 JSON 以有界诊断返回，阻止误用默认参数。CLI 和桌面计数验证，Windows 路径仅模拟。 d28b549ef [Win·仅关联文件](#win2283) |  |
| CC-214-45ab9f1aac [B2210](第二百四十九批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.214 · 8369 | `` Fixed memory frontmatter values being silently truncated at an inline `#` when memory files are saved `` | Write 保存自动记忆 Markdown 的单行描述时保留井号和后续内容。桌面自定义目录、其他字段和 Edit 未覆盖。 d5b285127 |  |
| CC-179-a90f092be4 [B1612](第三百二十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.179 · 9018 | `` Fixed mid-stream connection drops: partial responses are now preserved instead of showing a raw error, and the spinner no longer gets stuck at "running tool" `` | 网络断开后已完成文字进入续写请求，桌面可见，工具状态待单验。 812da0ca3 |  |

<a id="partial-14"></a>
### 启动与其他运行时（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-281-6f4862cfc6 [B4135](第二百六十五批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.281 · 6032 | `` Fixed scheduled tasks and `/loop` wakeups being fired again every second when their delivery failed, which could make Claude Code exit at the end of a turn `` | 同步投递异常不阻塞其他任务，文件一次性任务留到下次会话。2.1.289 函数实测，未独立验证 /loop。 de0b8b1e2 |  |
| CC-181-0de7bff7c9 [B1654](第二百六十三批验收/验收记录.md) | 部分覆盖 | 共享 | 2.1.181 · 9009 | `` Fixed AskUserQuestion multi-select questions silently dropping a typed "Other" free-text answer when submitting `` | 桌面多选和自定义文字可同时提交或发起讨论，单选互斥。官方对照为 SDK 回执，未实测交互终端。 72feadd4b |  |

<a id="partial-3"></a>
### 模型与请求（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| <a id="b6556"></a>CC-321-c665712ffd [B6556](第九批验收/验收记录.md) | 部分覆盖 | Win | 2.1.321 · 3204 | `` Fixed Edit changing the first of several matches, replacing a whole file on an empty `old_string`, or editing a notebook as text, on network paths (UNC shares, WSL folders, `/net` mounts) `` | 写入前复核重复匹配、空旧字符串及 notebook 类型。CLI 和 Electron 已核对普通文件，真实 UNC、WSL 和 /net 挂载待验。 f7c4e05e [Win·仅关联文件](#win6556) |  |

<a id="pending"></a>
## 其他待核对（883）

<a id="pending-5"></a>
### Shell 与进程（154）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-9e8e15b2c9 B9468 | 已迁移 | Win | 2.1.345 · 141 | `` Windows: Fixed garbled command output in Japanese, Chinese and Korean, and slow downloads and zip commands in PowerShell `` | 功能与兼容 | Codex（Windows） f7932180、3739a961 修复中日韩输出和默认进度，CLI、CDP 下载及压缩回读均通过。[验收](Windows验收/CC-345-9e8e15b2c9/验收记录.md) |
| CC-345-ae25488469 B9453 | 已核对待复现 | Win | 2.1.345 · 126 | `` Fixed auto mode blocking ordinary work as if it were a way around tools that Claude Code itself had turned off, such as PowerShell on Windows `` | 功能与兼容 | Windows · 批量核对 2 · 需关闭 PowerShell 工具后以自动模式运行普通操作，核验分类器输入和拒绝原因。 [验收](Windows验收/CC-345-ae25488469/验收记录.md) |
| CC-339-e806142304 B9194 | 已核对待复现 | 共享 | 2.1.339 · 397 | `` Fixed `/add-dir`, `/cd` and `/export` not accepting a quoted or dragged-in path `` | 功能与兼容 | Windows · 批量核对 2 · 需将同一含空格路径分别用双引号、拖入和纯文本方式传给目录与导出命令。 [验收](Windows验收/CC-339-e806142304/验收记录.md) |
| CC-337-1ec86f213a B9114 | 已核对待复现 | 共享 | 2.1.337 · 563 | `` Fixed clicking a file path in a reply showing "File could not be read" after Claude had changed folder `` | 功能与兼容 | Windows · 批量核对 2 · 需会话切换目录后点击此前回答中的相对路径，确认同名文件是否仍按原目录打开。 [验收](Windows验收/CC-337-1ec86f213a/验收记录.md) |
| CC-337-2df1e6f3d1 B9074 | 部分覆盖 | Win | 2.1.337 · 523 | `` Windows: Fixed long Bash commands being cut short in Git Bash, and improved error notes and `cd` into temp folders, on Bedrock, Vertex, Foundry, gateway sign-ins, and with telemetry off `` | 功能与兼容 | Codex（Windows） 25195074 修复本地长命令截断及超限提示，CLI、CDP 通过。临时目录 cd 待验。[验收](Windows验收/CC-337-2df1e6f3d1/验收记录.md) |
| CC-337-799d47a830 B9054 | 已核对待复现 | 共享 | 2.1.337 · 503 | `` Fixed multi-line commands copied from Claude's replies with their left margin not running correctly when pasted in shell mode `` | 功能与兼容 | Windows · 批量核对 2 · 需从回复复制含左侧边距的多行无副作用命令，核对粘贴正文与实际执行行数。 [验收](Windows验收/CC-337-799d47a830/验收记录.md) |
| CC-336-5b7b5ae235 B8925 | 环境受限 | Win | 2.1.336 · 672 | `` Windows: Fixed shell commands being refused in a folder that is a junction onto a volume with no drive letter `` | 功能与兼容 | Windows · 批量核对 2 · 缺少无盘符卷和指向该卷的目录联接，普通联接无法覆盖盘符转换失败。 [验收](Windows验收/CC-336-5b7b5ae235/验收记录.md) |
| CC-336-175ac956b8 B8891 | 已迁移 | Win | 2.1.336 · 638 | `` Windows: Fixed a script and the programs it ran, such as a running `rm`, going on after a Bash command was stopped `` | 功能与兼容 | Codex（Windows） eb910f53 Git Bash 停止脚本后子进程退出，对照任务正常。CLI 和桌面键盘停止通过。[验收](Windows验收/CC-336-175ac956b8/验收记录.md) |
| CC-335-3dc85a9036 B8815 | 部分覆盖 | Win | 2.1.335 · 871 | `` Windows: Fixed long Bash commands reaching Git Bash cut short: they now arrive whole, or are refused with a message (on Pro and Max plans) `` | 功能与兼容 | Codex（Windows） 同 B9074，25195074 共享修复，不重复计数。未使用 Pro 或 Max。[验收](Windows验收/CC-335-3dc85a9036/验收记录.md) |
| CC-334-5edbbc91ee B8650 | 已核对待复现 | 共享 | 2.1.334 · 1029 | `` Fixed a user's shell alias named `hash` or `typeset` running in every Bash command (anthropics/claude-code#101498) `` | 功能与兼容 | Windows · 批量核对 3 · 临时启动文件声明 hash 和 typeset 别名，普通命令未输出别名标记，但两端的启动文件环境标记均为空，不能确认别名实际生效。 [验收](Windows验收/CC-334-5edbbc91ee/验收记录.md) |
| CC-334-a2c028a01a B8588 | 部分覆盖 | Win | 2.1.334 · 963 | `` Fixed the PowerShell permission prompt showing thousands of characters of encoded text when PowerShell couldn't be started `` | 功能与兼容 | Codex（Windows） e35b96fc 解析器启动错误只显示错误码，CLI 与桌面通过，未重现长编码文本。[验收](Windows验收/CC-334-a2c028a01a/验收记录.md) |
| CC-332-998d55ae1c B8212 | 已核对待复现 | 共享 | 2.1.332 · 1559 | `` Fixed Esc not stopping a Bash command while it waited for its file diff in large or slow git repositories, which held the next message `` | 功能与兼容 | Windows · 批量核对 3 · 需减慢 Git 变更统计并在结果返回前按 Esc，核对下一条输入何时能被派发。 [验收](Windows验收/CC-332-998d55ae1c/验收记录.md) |
| CC-330-5b16739841 B7890 | 已核对待复现 | Win | 2.1.330 · 1797 | `` Windows: Fixed Bash commands running slower for the rest of a session after Git Bash took 10 to 60 seconds to start, on machines with no custom start-up files `` | 功能与兼容 | Windows · 批量核对 3 · 当前快照样本涉及自定义启动文件。需用空配置目录模拟首次启动延迟，再比较同会话多条命令的耗时。 [验收](Windows验收/CC-330-5b16739841/验收记录.md) |
| CC-329-5337b24435 B7769 | 已核对待复现 | 共享 | 2.1.329 · 1951 | `` Fixed background shell commands using memory for the earlier conversation until they exit `` | 功能与兼容 | Windows · 批量核对 3 · 待用长对话启动后台命令，在进程结束前检查旧消息和回调引用是否仍被保留。 [验收](Windows验收/CC-329-5337b24435/验收记录.md) |
| CC-327-c0f679ea78 B7519 | 已核对待复现 | 共享 | 2.1.327 · 2297 | `` Fixed Tab in shell mode filling in a file name after `&&`, `;` or `\|`, where a command goes `` | 功能与兼容 | Windows · 批量核对 3 · 需在三个不同连接符后的空命令位按 Tab，区分可执行命令和路径补全。 [验收](Windows验收/CC-327-c0f679ea78/验收记录.md) |
| CC-327-5a948ebf1a B7497 | 已迁移 | Win | 2.1.327 · 2275 | `` Fixed `claudeMdExcludes` patterns on Windows not matching a path whose drive letter is written in the other case `` | 功能与兼容 | Codex（Windows） c4290074 统一 Windows 盘符，保留目录名大小写，CLI 与桌面重试通过。[验收](Windows验收/CC-327-5a948ebf1a/验收记录.md) |
| CC-327-5ee64a077a B7477 | 已核对待复现 | 共享 | 2.1.327 · 2255 | `` Fixed the Bash tool's diff of changed files not naming files that are binary, too large or too many to show `` | 功能与兼容 | Windows · 批量核对 3 · 需分别触发二进制、单文件过大及文件数上限，核对差异结果里是否仍列出文件名。 [验收](Windows验收/CC-327-5ee64a077a/验收记录.md) |
| CC-327-ad8242bb1e B7448 | 环境受限 | Win | 2.1.327 · 2222 | `` Fixed auto mode ignoring some wildcard PowerShell allow rules that name a script with `.\`, such as `PowerShell(.\scripts\build.ps1 *)` `` | 功能与兼容 | Codex（Windows） 默认模式通配规则命中，当前 CLI 不支持 auto，未验同入口。[验收](Windows验收/CC-327-ad8242bb1e/验收记录.md) |
| CC-326-d245b62b46 B7258 | 已核对待复现 | 共享 | 2.1.326 · 2575 | `` Fixed `!` shell commands showing no output for their first three seconds `` | 功能与兼容 | Windows · 批量核对 3 · 需在感叹号 Shell 模式中逐秒输出，记录三秒内首行是否可见。 [验收](Windows验收/CC-326-d245b62b46/验收记录.md) |
| CC-326-e4ae980803 B7228 | 已核对待复现 | 共享 | 2.1.326 · 2545 | `` Fixed Tab not completing file names without a slash in shell mode (`!`), and completed paths with spaces or shell characters not being quoted `` | 功能与兼容 | Windows · 批量核对 3 · 需在不含斜杠的文件名上按 Tab，再核验带空格和特殊字符的路径回填。 [验收](Windows验收/CC-326-e4ae980803/验收记录.md) |
| CC-326-a1b7698aa7 B7219 | 已核对待复现 | 共享 | 2.1.326 · 2536 | `` Fixed long command output ending mid-line in the expanded view with no sign it was cut; it now names the saved file `` | 功能与兼容 | Windows · 批量核对 3 · 需生成超限单行输出，在展开视图检查结尾标志和保存文件的位置。 [验收](Windows验收/CC-326-a1b7698aa7/验收记录.md) |
| CC-326-69b00eff78 B7177 | 已核对待复现 | 共享 | 2.1.326 · 2494 | `` Fixed every earlier turn's "done" line showing "1 shell still running" while a background task ran `` | 功能与兼容 | Windows · 批量核对 3 · 同一后台进程跨越多轮回复时，需要对照旧完成行与最新行的运行中计数。 [验收](Windows验收/CC-326-69b00eff78/验收记录.md) |
| CC-326-958b1807c5 B7131 | 已核对待复现 | 共享 | 2.1.326 · 2448 | `` Fixed the shell prompt being drawn over the last screen after quitting with Ctrl+C or Ctrl+D at a sign-in or first-run step `` | 功能与兼容 | Windows · 批量核对 3 · 需在首次启动和登录提示中分别发 Ctrl+C 与 Ctrl+D，核对退出后光标所在行。 [验收](Windows验收/CC-326-958b1807c5/验收记录.md) |
| CC-326-8c5ed3f513 B7100 | 已核对待复现 | 共享 | 2.1.326 · 2417 | `` Fixed `/rewind` saying "No code changes" when a shell command changed files it can't restore; a turn whose changes weren't tracked now reads "Code changes unknown" `` | 功能与兼容 | Windows · 批量核对 3 · 需要只有未纳入快照的 Shell 改动，检查回退菜单能否区分没有变更与未知变更。 [验收](Windows验收/CC-326-8c5ed3f513/验收记录.md) |
| CC-326-e0d014435a B7077 | 已核对待复现 | 共享 | 2.1.326 · 2393 | `` Fixed a misleading "Dangerous rm operation" warning in the Bash permission prompt on some commands with no rm that Claude Code can't read reliably `` | 功能与兼容 | Windows · 批量核对 3 · 已有字面量目标回归，仍需不可完整解析但不含删除命令的输入和审批文案。 [验收](Windows验收/CC-326-e0d014435a/验收记录.md) |
| CC-325-bc2626606f B7005 | 环境受限 | 共享 | 2.1.325 · 2828 | `` Fixed a case where the Bash sandbox did not fully protect a linked worktree's shared git folder `` | 功能与兼容 | Windows · 批量核对 3 · 需要可强制限制共享 Git 元数据写入的原生沙箱及链接工作树。 [验收](Windows验收/CC-325-bc2626606f/验收记录.md) |
| CC-325-798c99a058 B7004 | 环境受限 | 共享 | 2.1.325 · 2827 | `` Fixed a case where the Bash sandbox did not fully protect a worktree's settings and hooks `` | 功能与兼容 | Windows · 批量核对 3 · 需要原生沙箱下的独立工作树，分别核对工作树设置和主仓库保护范围。 [验收](Windows验收/CC-325-798c99a058/验收记录.md) |
| CC-325-694ea73b92 B6997 | 已核对待复现 | 共享 | 2.1.325 · 2820 | `` Fixed a case where a Bash allow rule could run a different program than the one it names `` | 功能与兼容 | Windows · 批量核对 3 · 需对齐允许规则的程序身份与实际执行路径，原文未提供具体包装程序和规则。 [验收](Windows验收/CC-325-694ea73b92/验收记录.md) |
| CC-325-d5d9959dc1 B6995 | 已核对待复现 | 共享 | 2.1.325 · 2818 | `` Fixed some deny and ask rules not applying to certain Bash commands `` | 功能与兼容 | Windows · 批量核对 3 · 已定位前缀、通配与管道规则用例，尚缺原问题触发规则和命令的配对输入。 [验收](Windows验收/CC-325-d5d9959dc1/验收记录.md) |
| CC-323-b0a094ce99 B6838 | 部分覆盖 | Win | 2.1.323 · 3066 | `` Windows: Fixed shell commands failing with "Working directory was deleted" on drives where a folder's real path can't be resolved `` | 功能与兼容 | Codex（Windows） 466270e5 Windows 用 stat 检查 Shell 工作目录。模拟 realpath 失败通过，未测特殊卷。[验收](Windows验收/CC-323-b0a094ce99/验收记录.md) |
| CC-323-82d1ed0c70 B6836 | 部分覆盖 | Win | 2.1.323 · 3064 | `` Windows: Fixed some file-reading Bash commands running without a permission prompt when given a wildcard or a list of files `` | 功能与兼容 | Codex（Windows） 两种解析模式均拒绝受限文件列表，通配符保留审批。未验其他读取命令。[验收](Windows验收/CC-323-82d1ed0c70/验收记录.md) |
| CC-323-472e75ea38 B6743 | 已核对待复现 | 共享 | 2.1.323 · 2971 | `` Fixed a stopped MCP call, or a stopped shell command in fullscreen, reading as "Called" or "Ran" in a collapsed tool group: it now says no result was recorded and shows its input `` | 功能与兼容 | Windows · 批量核对 3 · 需分别在全屏中断 Shell 和 MCP，确认折叠行显示未记录结果并保留原输入。 [验收](Windows验收/CC-323-472e75ea38/验收记录.md) |
| CC-323-6dbe0d9a59 B6726 | 环境受限 | 共享 | 2.1.323 · 2954 | `` Fixed the Bash sandbox not fully protecting Claude Code's own config on installs still using the legacy config file `` | 功能与兼容 | Windows · 批量核对 3 · 需要启用原生沙箱并保留旧版配置文件的安装环境，核对写入保护。 [验收](Windows验收/CC-323-6dbe0d9a59/验收记录.md) |
| CC-323-ee518c1c27 B6722 | 环境受限 | 共享 | 2.1.323 · 2950 | `` Fixed Bash allow rules written with combined `sudo` flags skipping the permission prompt in some cases `` | 功能与兼容 | Windows · 批量核对 3 · 需带 sudo 的隔离原生系统和多选项输入，当前 Git Bash 没有同等程序。 [验收](Windows验收/CC-323-ee518c1c27/验收记录.md) |
| CC-323-233f0e2fae B6719 | 已核对待复现 | 共享 | 2.1.323 · 2947 | `` Fixed Bash allow rules with an attached wildcard, such as `Bash(ls*)`, skipping the permission prompt in some cases; a rule that names a variable, such as `Bash(NODE_ENV*)`, now asks `` | 功能与兼容 | Windows · 批量核对 3 · 有通配和空白边界测试，尚需贴尾星号及同名变量的权限判定对照。 [验收](Windows验收/CC-323-233f0e2fae/验收记录.md) |
| CC-323-d5c7e00454 B6718 | 环境受限 | 共享 | 2.1.323 · 2946 | `` Fixed a case where the Bash sandbox could switch off during a session `` | 功能与兼容 | Windows · 批量核对 3 · 需稳定启用原生沙箱后在同一会话更换工作目录，确认每次命令仍受隔离。 [验收](Windows验收/CC-323-d5c7e00454/验收记录.md) |
| CC-323-3374f0bc91 B6710 | 已核对待复现 | 共享 | 2.1.323 · 2938 | `` Fixed Bash permission prompts offering "don't ask again" for commands that write to sensitive paths such as `.git` or `.claude`, where the saved rule did not stop the next prompt `` | 功能与兼容 | Windows · 批量核对 3 · 需对受保护的仓库与配置路径连续操作，比较第一次提供的保存规则和第二次判定。 [验收](Windows验收/CC-323-3374f0bc91/验收记录.md) |
| CC-323-400b693c1c B6692 | 环境受限 | 共享 | 2.1.323 · 2920 | `` Fixed `ps` processes piling up when the process listing Claude Code runs before stopping a command takes too long `` | 功能与兼容 | Windows · 批量核对 3 · 需使用 ps 枚举后代的原生进程树并可控制枚举耗时，Windows 终止路径不同。 [验收](Windows验收/CC-323-400b693c1c/验收记录.md) |
| CC-321-53078f3815 B6558 | 已迁移 | Win | 2.1.321 · 3206 | `` Windows: Fixed `FileChanged` hooks stopping for paths set through `watchPaths` after the first shell command, when the session's working directory had a lowercase drive letter `` | 功能与兼容 | Codex（Windows） 276c0386 保留仅盘符大小写变化时的监听，4a6559f0 初始化桌面会话监听。原生 CLI 和 CDP 通过。[验收](Windows验收/CC-321-53078f3815/验收记录.md) |
| CC-321-cfab6e329f B6549 | 环境受限 | 共享 | 2.1.321 · 3197 | `` Fixed a case where a read-only Bash command ran outside the sandbox without a permission prompt `` | 功能与兼容 | Windows · 批量核对 3 · 需支持原生沙箱的只读命令回退环境，核对退出隔离时的提示。 [验收](Windows验收/CC-321-cfab6e329f/验收记录.md) |
| CC-319-73eeca6a1f B6449 | 已核对待复现 | 共享 | 2.1.319 · 3358 | `` Fixed the Bash tool's diff of changed files missing a file that the command wrote just before it ended `` | 功能与兼容 | Windows · 批量核对 3 · 需在命令即将退出时写入最后一个文件，核对工具差异与磁盘最终状态。 [验收](Windows验收/CC-319-73eeca6a1f/验收记录.md) |
| CC-319-6a0fdb0652 B6438 | 已核对待复现 | 共享 | 2.1.319 · 3347 | `` Fixed a case where Bash deny and ask rules missed commands written with quoted words `` | 功能与兼容 | Windows · 批量核对 3 · 已覆盖通配符与引用形式，待用带引号的命令名或参数对照 deny、ask 两类结果。 [验收](Windows验收/CC-319-6a0fdb0652/验收记录.md) |
| CC-318-4be837bb82 B6367 | 已核对待复现 | 共享 | 2.1.318 · 3501 | `` Fixed the runtime in background shell details not updating while the dialog is open `` | 功能与兼容 | Windows · 批量核对 3 · 需打开仍在运行的后台详情并等待多个刷新周期，分别记录显示秒数和进程实际时间。 [验收](Windows验收/CC-318-4be837bb82/验收记录.md) |
| CC-318-e4d7d40eeb B6362 | 已核对待复现 | 共享 | 2.1.318 · 3496 | `` Fixed every connection failing when the `NODE_EXTRA_CA_CERTS` file is empty, not PEM, or starts with a damaged certificate: readable certificates are now used, with a warning on stderr `` | 功能与兼容 | Windows · 批量核对 3 · 空额外证书配置下两端都完成本地 HTTP 请求。未走 TLS 握手，无法确认有效证书是否继续可用。 [验收](Windows验收/CC-318-e4d7d40eeb/验收记录.md) |
| CC-318-0de6ce76f5 B6352 | 环境受限 | 共享 | 2.1.318 · 3486 | `` Fixed a running Claude Code process owned by another user (for example one left by `sudo claude`) being treated as dead by version cleanup, which could delete its binary `` | 功能与兼容 | Windows · 批量核对 3 · 需不同系统用户拥有的进程及可隔离的版本清理目录，当前用户的存活探测无法覆盖。 [验收](Windows验收/CC-318-0de6ce76f5/验收记录.md) |
| CC-316-3f71b86aba B6214 | 已迁移 | Win | 2.1.316 · 3651 | `` Fixed PowerShell hooks not blocking on exit code 2 when the command begins with a type cast, `param`, `using` or an attribute `` | 功能与兼容 | Codex（Windows） 38dbda7a 保留 PowerShell 钩子原生退出码 2，十组 CLI 与桌面阻断和放行通过。[验收](Windows验收/CC-316-3f71b86aba/验收记录.md) |
| CC-316-2a1427a37c B6213 | 已迁移 | 共享 | 2.1.316 · 3650 | `` Fixed bash scripts started from the Bash tool stopping after their first command when `SHELLOPTS` is exported `` | 功能与兼容 | Windows · 批量核对 3 · 5768eeda 仅恢复确实开启的 Bash 选项，避免误启用 onecmd 导致导出 SHELLOPTS 后子脚本只执行第一行。 [验收](Windows验收/CC-316-2a1427a37c/验收记录.md) |
| CC-314-85788ffd7c B6168 | 已核对待复现 | 共享 | 2.1.314 · 3765 | `` Fixed the Bash edit diff listing a whole file as changed when a CRLF file under git's line-ending conversion was re-saved unchanged or had one line edited `` | 功能与兼容 | Windows · 批量核对 3 · 需对比启用 Git 换行转换的仓库中原样保存与只改一行两组 CRLF 文件的变更行数。 [验收](Windows验收/CC-314-85788ffd7c/验收记录.md) |
| CC-314-42327be929 B6132 | 已核对待复现 | 共享 | 2.1.314 · 3729 | `` Fixed shell and MCP calls that auto mode, a deny rule or a PreToolUse hook blocked, or that otherwise did not run, reading as if they ran in a collapsed tool group `` | 功能与兼容 | Windows · 批量核对 3 · 工具执行前有拒绝检查，尚需同组展示未执行的 Shell 和 MCP 调用及其原因。 [验收](Windows验收/CC-314-42327be929/验收记录.md) |
| CC-312-583e500be9 B6078 | 已核对待复现 | 共享 | 2.1.312 · 3825 | `` Fixed per-directory and `paths:` skills not being found after a Bash `cd` deeper into a git repository `` | 功能与兼容 | Windows · 批量核对 3 · 需从父目录通过 Bash 进入嵌套仓库，核对下一轮技能列表与路径限制触发时机。 [验收](Windows验收/CC-312-583e500be9/验收记录.md) |
| CC-311-c9760c2002 B6034 | 已核对待复现 | 共享 | 2.1.311 · 3909 | `` Fixed the /rewind warning that wrongly said manual and Bash edits are never affected by a code restore `` | 功能与兼容 | Windows · 批量核对 3 · 需在回退前同时产生手工、Shell 和工具编辑，核对恢复警告与实际受影响文件。 [验收](Windows验收/CC-311-c9760c2002/验收记录.md) |
| CC-311-3e1883839e B6001 | 已核对待复现 | 共享 | 2.1.311 · 3876 | `` Fixed the Bash tool description claiming the working directory always persists between calls `` | 功能与兼容 | Windows · 批量核对 3 · 需比较工具描述与不同会话间保留工作目录的实际范围，包含原目录消失的情况。 [验收](Windows验收/CC-311-3e1883839e/验收记录.md) |
| CC-310-ebadaa0f76 B5979 | 部分覆盖 | Win | 2.1.310 · 3964 | `` Windows: Fixed PreToolUse and PermissionRequest hooks letting a tool call through when Git Bash is missing and the hook's command is only quoted strings, such as a quoted path `` | 功能与兼容 | Codex（Windows） b6bce30b 已修复默认 PowerShell 的全引号程序调用，5 组均实际执行钩子且未写入，缺无 Git 安装的真实主机。 原验收：模拟会话内 Bash 消失，前置钩子未执行仍写入。未在无 Git Bash 的主机验证启动。[验收](Windows验收/CC-310-ebadaa0f76/验收记录.md) |
| CC-309-35263484e8 B5935 | 部分覆盖 | Win | 2.1.309 · 4018 | `` Fixed hooks that run in PowerShell not blocking when the hook's program exits with code 2, and on Windows `PreToolUse` and `PermissionRequest` hooks with `"shell": "powershell"` failing open when Git for Windows isn't installed `` | 功能与兼容 | Codex（Windows） 38dbda7a 同 B6214，原生程序退出 2 已阻断，未安装 Git 的两类钩子仍待验。[验收](Windows验收/CC-309-35263484e8/验收记录.md) |
| CC-309-dac01395a0 B5931 | 已核对待复现 | 共享 | 2.1.309 · 4014 | `` Fixed `/verify` and `/code-review` not finding a nested package's own skill when its files were changed from the shell `` | 功能与兼容 | Windows · 批量核对 3 · 需从 Shell 修改嵌套工具包后执行验证和代码审查命令，比对各自选中的技能根目录。 [验收](Windows验收/CC-309-dac01395a0/验收记录.md) |
| CC-309-9c88ef78db B5917 | 已核对待复现 | 共享 | 2.1.309 · 4000 | `` Fixed key-bound slash commands running in the shell from `!` mode `` | 功能与兼容 | Windows · 批量核对 3 · 需在感叹号模式触发按键绑定的斜杠命令，核对接收者为命令处理器还是子进程。 [验收](Windows验收/CC-309-9c88ef78db/验收记录.md) |
| CC-309-9056449f1c B5910 | 已核对待复现 | 共享 | 2.1.309 · 3993 | `` Fixed an `Edit(path)` deny rule not blocking a Bash redirect to that path in some commands that also held a subshell `` | 功能与兼容 | Windows · 批量核对 3 · 重定向已有独立检查，待用子 Shell 与输出目标同在一条命令的样本核验 Edit 规则。 [验收](Windows验收/CC-309-9056449f1c/验收记录.md) |
| CC-307-f86e672683 B5876 | 环境受限 | 共享 | 2.1.307 · 4086 | `` Fixed `/permissions` > Recently denied not showing the denied shell command, and auto mode's local classifier ignoring an approval from there when it checks a retried command; approving a row now names the command, not its description `` | 功能与兼容 | Windows · 批量核对 3 · 缺本地自动分类器同入口及最近拒绝列表的重试流程，需核对显示命令和批准后的决策。 [验收](Windows验收/CC-307-f86e672683/验收记录.md) |
| CC-304-813c948071 B5774 | 已核对待复现 | 共享 | 2.1.304 · 4181 | `` Fixed Write results and rejected edits showing a file outside the working directory as `../../…`; they now show `~/…` or the full path `` | 功能与兼容 | Windows · 批量核对 3 · 需要在工作目录外的临时用户路径执行写入与拒绝编辑，分别检查显示为主目录缩写或绝对路径。 [验收](Windows验收/CC-304-813c948071/验收记录.md) |
| CC-301-a7ae71f213 B5705 | 已迁移 | Win | 2.1.301 · 4352 | `` Windows: Fixed stopped background PowerShell commands missing the closing `[killed]` line in their output file `` | 功能与兼容 | Codex（Windows） 274f0ee6 停止后台 PowerShell 后原日志保留，末尾写入一次 [killed]，CLI 和桌面验证通过。[验收](Windows验收/CC-301-a7ae71f213/验收记录.md) |
| CC-299-3c2c5d4aad B5545 | 已迁移 | Win | 2.1.299 · 4593 | `` Windows: Fixed Bash commands failing with "command not found" for a whole session when Git Bash did not report its PATH at startup `` | 功能与兼容 | Codex（Windows） 4006495b Windows 快照保留 Git Bash 转换的 PATH，CLI 故障注入与桌面两轮调用通过。[验收](Windows验收/CC-299-3c2c5d4aad/验收记录.md) |
| CC-299-4b69115db7 B5544 | 部分覆盖 | Win | 2.1.299 · 4592 | `` Windows: Fixed PreToolUse and PermissionRequest hooks that set no shell failing open when Git for Windows isn't installed; a guard that fails now blocks the call `` | 功能与兼容 | Codex（Windows） 合入主分支后默认解释器可运行普通钩子，b6bce30b 亦覆盖带引号程序，整机缺少 Git Bash 的启动条件仍待测。 原验收：模拟会话内 Bash 消失，前置钩子未执行仍写入。未在无 Git Bash 的主机验证启动。[验收](Windows验收/CC-299-4b69115db7/验收记录.md) |
| CC-299-82c050a2a6 B5441 | 已核对待复现 | 共享 | 2.1.299 · 4488 | `` Fixed rm prompts on shell `-c` scripts that don't run `rm`. An rm built at run time in a script Claude Code can't read no longer prompts unless `CLAUDE_CODE_STRICT_INLINE_SHELL_RM_PROMPT=1` `` | 功能与兼容 | Windows · 批量核对 3 · 已有静态脚本内删除检查，待在默认与严格开关下对照不含删除的脚本及无法识别的命令名。 [验收](Windows验收/CC-299-82c050a2a6/验收记录.md) |
| CC-296-fadae1997e B5389 | 部分覆盖 | Win | 2.1.296 · 4698 | `` Windows: Fixed PowerShell commands longer than about 1 KB always asking for permission, so allow rules and read-only detection now apply up to 32 KB `` | 功能与兼容 | Codex（Windows） 609bbac1 解析至 32767 字节，已验只读、拒绝及默认权限 CDP。显式允许差异见 B1201。[验收](Windows验收/CC-296-fadae1997e/验收记录.md) |
| CC-296-5015db95bd B5378 | 已迁移 | Win | 2.1.296 · 4687 | `` Fixed PowerShell commands not seeing variables that hooks write to CLAUDE_ENV_FILE (when the file holds only plain assignments) `` | 功能与兼容 | Codex（Windows） 278a15bb 支持钩子文件普通赋值，跳过混合脚本，四组 CLI 及桌面通过。[验收](Windows验收/CC-296-5015db95bd/验收记录.md) |
| CC-295-f5388ed05a B5286 | 已核对待复现 | 共享 | 2.1.295 · 4805 | `` Fixed a skill's `allowed-tools` and `effort` being dropped when the Skill tool finished before the response stream ended, which denied the skill's Bash commands in `-p` runs `` | 功能与兼容 | Windows · 批量核对 3 · 已有技能调用阶段策略检查，需在模型响应流未结束时完成技能并验证后续权限和 effort。 [验收](Windows验收/CC-295-f5388ed05a/验收记录.md) |
| CC-295-dc166119c9 B5275 | 已核对待复现 | 共享 | 2.1.295 · 4794 | `` Fixed a file being treated as already read after a Bash command such as `cat` ran without printing it `` | 功能与兼容 | Windows · 批量核对 3 · 已核对单文件查看判定，仍需把正文完全重定向后尝试编辑并检查先读要求。 [验收](Windows验收/CC-295-dc166119c9/验收记录.md) |
| CC-290-768b079aaf B4945 | 样本一致 | Win | 2.1.290 · 5080 | `` Windows: Fixed multi-line `!` shell blocks in skills and commands failing when the file is saved with CRLF line endings `` | 功能与兼容 | Codex（Windows） Windows CLI 技能和自定义命令两种换行的多行 Bash 块都执行成功。[验收](Windows验收/CC-290-768b079aaf/验收记录.md) |
| CC-289-ed5f8dcb44 B4897 | 环境受限 | 共享 | 2.1.289 · 5251 | `` Fixed a Bash deny or ask rule being skipped under sandbox auto-allow when a bare variable assignment came before the command `` | 功能与兼容 | Windows · 批量核对 3 · 需原生沙箱自动放行规则与前置单独变量赋值组合，核验显式 deny 与 ask 的优先级。 [验收](Windows验收/CC-289-ed5f8dcb44/验收记录.md) |
| CC-289-3d92c3e2a8 B4896 | 环境受限 | 共享 | 2.1.289 · 5250 | `` Fixed Bash deny and ask rules missing a command behind an environment variable prefix with an expanded value (e.g. `TZ="$HOME" rm -rf build`) when the sandbox auto-allows commands `` | 功能与兼容 | Windows · 批量核对 3 · 需要沙箱自动放行与变量展开的前缀组合，核对命令级拒绝仍能生效。 [验收](Windows验收/CC-289-3d92c3e2a8/验收记录.md) |
| CC-287-b5edcb3191 B4718 | 已核对待复现 | 共享 | 2.1.287 · 5380 | `` Fixed Bash permission prompts showing internal parser names such as "Contains simple_expansion" instead of a plain explanation `` | 功能与兼容 | Windows · 批量核对 3 · 待采集无法简化的展开表达式的审批文本，核对是否显示面向用户的原因。 [验收](Windows验收/CC-287-b5edcb3191/验收记录.md) |
| CC-285-4bc94f63ec B4538 | 已核对待复现 | 共享 | 2.1.285 · 5606 | `` Fixed a cancelled shell command or hook still starting, and running to its end, when the cancel arrived while it was being set up `` | 功能与兼容 | Windows · 批量核对 3 · 已有权限准备阶段中止的回归，需在解释器准备和派生进程之间取消，并以临时标记确认未启动。 [验收](Windows验收/CC-285-4bc94f63ec/验收记录.md) |
| CC-284-78a650f31c B4422 | 已核对待复现 | 共享 | 2.1.284 · 5718 | `` Fixed ↓ in shell mode selecting a hidden background-tasks pill, which stopped Backspace and Ctrl+U from editing the prompt `` | 功能与兼容 | Windows · 批量核对 3 · 需在 Shell 模式按下方向键后验证退格和清空输入，记录后台任务入口的可见状态。 [验收](Windows验收/CC-284-78a650f31c/验收记录.md) |
| CC-283-4e8fa38f7e B4364 | 已迁移 | Win | 2.1.283 · 5847 | `` Windows: Fixed the PowerShell tool letting `cmd /c rd`, `rmdir`, `del` or `erase` delete drive roots, the home folder and other folders that `Remove-Item` refuses `` | 功能与兼容 | Codex（Windows） 0f672cff 在 PowerShell 权限解析前拦截 cmd 删除别名及危险路径，bypass 模式不再启动 cmd。[验收](Windows验收/CC-283-4e8fa38f7e/验收记录.md) |
| CC-282-39c5135f70 B4272 | 环境受限 | Win | 2.1.282 · 5922 | `` Fixed Bash and PowerShell hiding a full disk quota behind "Exit code 1" and leaving large output files in temp `` | 功能与兼容 | Windows · 批量核对 3 · 需隔离的磁盘限额环境，分别核对 Bash 和 PowerShell 的错误提示及临时大文件清理。 [验收](Windows验收/CC-282-39c5135f70/验收记录.md) |
| CC-281-3837f93e20 B4181 | 已核对待复现 | 共享 | 2.1.281 · 6078 | `` Fixed Bash edit-diff snapshot directories piling up in the temp folder: abandoned ones are now deleted right away and the rest when Claude Code exits `` | 功能与兼容 | Windows · 批量核对 3 · 普通历史快照与 Shell 变更跟踪的临时目录生命周期不同，尚需检查废弃目录与退出清理。 [验收](Windows验收/CC-281-3837f93e20/验收记录.md) |
| CC-281-03aed0e48f B4126 | 环境受限 | 共享 | 2.1.281 · 6023 | `` Fixed sandboxed Bash commands being unable to write to `$TMPDIR` when `CLAUDE_CODE_TMPDIR` is set `` | 功能与兼容 | Windows · 批量核对 3 · 需原生沙箱和自定义临时目录，验证 Bash 实际可写路径与继承环境。 [验收](Windows验收/CC-281-03aed0e48f/验收记录.md) |
| CC-281-a695591210 B4125 | 环境受限 | 共享 | 2.1.281 · 6022 | `` Fixed sandbox `excludedCommands` entries not matching `git rev-parse --git-dir`, programs named like shell builtins, and commit messages containing `[WIP]` or `#` lines `` | 功能与兼容 | Windows · 批量核对 3 · 需启用排除规则的原生沙箱，分别核对 Git 子命令、同名程序及含方括号或注释行的消息。 [验收](Windows验收/CC-281-a695591210/验收记录.md) |
| CC-281-51a1e4f5ee B4123 | 部分覆盖 | 共享 | 2.1.281 · 6020 | `` Fixed a recursive `rm` whose target is only command-substitution output, such as `rm -rf "$(pwd)"`, running unprompted in auto and `--dangerously-skip-permissions` mode; it now asks even with a Bash allow rule, unless run with `CLAUDE_CODE_DISABLE_SUBSTITUTION_RM_PROMPT=1` `` | 功能与兼容 | Codex（Windows） ad85c0d6、214606c9 递归删除替换目标和当前目录保护。CLI 五组一致，桌面审批通过，全权限仍按已确认策略自动批准。[验收](Windows验收/CC-281-51a1e4f5ee/验收记录.md) |
| CC-280-48427f750a B4035 | 已核对待复现 | 共享 | 2.1.280 · 6212 | `` Fixed a `!` shell-mode prompt stashed with Ctrl+S coming back as a plain prompt when restored, and `/` listing file paths right after stashing one `` | 功能与兼容 | Windows · 批量核对 3 · 需在 Shell 模式暂存输入后恢复，比对模式前缀以及下一次斜杠菜单的候选内容。 [验收](Windows验收/CC-280-48427f750a/验收记录.md) |
| CC-277-13578574f5 B3937 | 已核对待复现 | 共享 | 2.1.277 · 6316 | `` Fixed `$TMPDIR` expanding empty in Bash commands that run outside the sandbox while sandboxing is enabled `` | 功能与兼容 | Windows · 批量核对 3 · 两端普通非沙箱命令均看到非空 TMPDIR，未覆盖指定目录及不同父环境的组合。 [验收](Windows验收/CC-277-13578574f5/验收记录.md) |
| CC-275-356aec973f B3860 | 环境受限 | 共享 | 2.1.275 · 6415 | `` Fixed sandboxed Bash commands being unable to write to project directories named `hooks/` or `config/` `` | 功能与兼容 | Windows · 批量核对 3 · 需要能配置文件规则的原生沙箱。待验证项目目录名含特殊模式字符时实际写入位置。 [验收](Windows验收/CC-275-356aec973f/验收记录.md) |
| CC-274-6ec9a99c86 B3784 | 已核对待复现 | 共享 | 2.1.274 · 6526 | `` Fixed worktree-isolated sessions accepting Bash commands with certain nested shell expansions; these are now refused `` | 功能与兼容 | Windows · 批量核对 3 · 工作树边界需使用包含嵌套展开的无副作用路径检查，记录审批状态与实际解析目录。 [验收](Windows验收/CC-274-6ec9a99c86/验收记录.md) |
| CC-271-4c936b1719 B3690 | 样本一致 | Win | 2.1.271 · 6758 | `` Windows: Fixed PowerShell commands failing with "Exit code 1" and no output when the session's temp output path reaches 260 characters `` | 功能与兼容 | Codex（Windows） PowerShell 输出文件路径实测 CLI 355 字符、桌面 382 字符，均返回完整两行。[验收](Windows验收/CC-271-4c936b1719/验收记录.md) |
| CC-270-1f876912ab B3604 | 已核对待复现 | 共享 | 2.1.270 · 6762 | `` Fixed read-only git commands in Bash unexpectedly asking for permission after a session had been running for a while (regression in 2.1.269) `` | 功能与兼容 | Windows · 批量核对 3 · 需保留较长会话并间隔运行相同的只读 Git 命令，核对中途权限上下文和提示变化。 [验收](Windows验收/CC-270-1f876912ab/验收记录.md) |
| CC-269-bff6d64e3d B3571 | 已核对待复现 | Win | 2.1.269 · 6814 | `` Windows: Fixed PowerShell tool commands sent to the background stopping when Claude Code exits `` | 功能与兼容 | Codex（Windows） 短、长命令均在退出前完成，未命中退出时仍运行的情形。[验收](Windows验收/CC-269-bff6d64e3d/验收记录.md) |
| CC-269-df527c280e B3565 | 已核对待复现 | 共享 | 2.1.269 · 6808 | `` Fixed `Edit()` deny rules and the write-path check not applying to the file a Bash `tee` command writes; a `Bash(tee:*)` allow rule no longer covers destinations outside the working directories `` | 功能与兼容 | Windows · 批量核对 3 · 已有读取目标拒绝检查，需验证 tee 多个写入目标和工作区外目标是否分别应用 Edit 限制。 [验收](Windows验收/CC-269-df527c280e/验收记录.md) |
| CC-268-8ec84540ee B3487 | 已核对待复现 | 共享 | 2.1.268 · 6911 | `` Fixed Bash sandbox instructions over-stating confinement: no unenforced path lists when filesystem isolation is off, and strict mode no longer claims commands can never run unsandboxed `` | 功能与兼容 | Windows · 批量核对 3 · 待逐项比较无文件隔离与严格模式的工具说明、实际启用的规则和可用回退路径。 [验收](Windows验收/CC-268-8ec84540ee/验收记录.md) |
| CC-257-ce3544ff94 B3129 | 环境受限 | 共享 | 2.1.257 · 7326 | `` Fixed background commands that detach from their shell (for example under `timeout` or `setsid`) surviving a task stop or Claude Code exit `` | 功能与兼容 | Windows · 批量核对 3 · 需要支持 setsid 和 timeout 的原生进程组，分别观察任务终止与 CLI 退出后子进程状态。 [验收](Windows验收/CC-257-ce3544ff94/验收记录.md) |
| CC-257-afa08e7758 B3123 | 已核对待复现 | 共享 | 2.1.257 · 7320 | `` Fixed worktree-isolated sessions refusing Bash loops, `$VAR` reads, `"$(…)"` and heredocs that never touch git as "too complex to verify that it stays inside the worktree" `` | 功能与兼容 | Windows · 批量核对 3 · 需用只读循环、变量和多行输入在独立工作树下验证无 Git 操作时的误拒绝。 [验收](Windows验收/CC-257-afa08e7758/验收记录.md) |
| CC-257-e1e7f6322f B3121 | 已核对待复现 | 共享 | 2.1.257 · 7318 | `` Fixed Bash `Read()`/`Edit()` deny rules not applying to `< file` redirects and reader commands like `tac` and `egrep`; a deny rule on any argument or redirect target now refuses the command `` | 功能与兼容 | Windows · 批量核对 3 · 现有审批测试覆盖读取规则，待补输入重定向、tac 和 egrep 在多目标参数下的拒绝顺序。 [验收](Windows验收/CC-257-e1e7f6322f/验收记录.md) |
| CC-247-8fba327529 B2930 | 已核对待复现 | 共享 | 2.1.247 · 7528 | `` Fixed shell commands carried over from the foreground logging an internal error or showing a misleading `[exited with code -1]` line when they finish in background sessions `` | 功能与兼容 | Windows · 批量核对 3 · 需将前台任务转交后台会话后等待结束，比较子进程退出码、任务结果与界面提示。 [验收](Windows验收/CC-247-8fba327529/验收记录.md) |
| CC-246-21e4b67ae1 B2863 | 已核对待复现 | 共享 | 2.1.246 · 7558 | `` Fixed a command interrupted mid-run showing as "Ran 1 shell command" with no sign it was cut `` | 功能与兼容 | Windows · 批量核对 3 · 需要在运行中中断命令后查看折叠行，区分中断、正常完成和无可用结果。 [验收](Windows验收/CC-246-21e4b67ae1/验收记录.md) |
| CC-243-a8223a9465 B2825 | 环境受限 | 共享 | 2.1.243 · 7649 | `` Fixed sandbox network-violation details being dropped from the Bash tool result when the blocked command still exited 0 (for example `curl` printing the proxy's 403 page) `` | 功能与兼容 | Windows · 批量核对 3 · 缺沙箱网络代理及受控的拒绝响应，需验证外部命令退出 0 时是否仍回传网络拒绝详情。 [验收](Windows验收/CC-243-a8223a9465/验收记录.md) |
| CC-239-6727c65546 B2763 | 已核对待复现 | 共享 | 2.1.239 · 7717 | `` Fixed shell-mode (`!`) Tab completion dropping the `./` from a `./script` path, which left a command the shell couldn't run `` | 功能与兼容 | Windows · 批量核对 3 · 需在当前目录创建可执行样本，输入点斜杠路径后补全，核验保留相对前缀。 [验收](Windows验收/CC-239-6727c65546/验收记录.md) |
| CC-238-ca6e022d71 B2704 | 已核对待复现 | 共享 | 2.1.238 · 7759 | `` Fixed leftover `/tmp/claude-*-cwd` files when a Bash command is killed, times out, or is interrupted `` | 功能与兼容 | Windows · 批量核对 3 · 需分别以取消、超时和进程结束触发清理，核查临时目录中工作路径记录是否仍存在。 [验收](Windows验收/CC-238-ca6e022d71/验收记录.md) |
| CC-238-085d1eda7a B2701 | 已核对待复现 | 共享 | 2.1.238 · 7756 | `` Fixed worktree-isolation Bash refusals telling you to remove a redirect when the command had none `` | 功能与兼容 | Windows · 批量核对 3 · 待核对工作树隔离的拒绝文案，特别是根因与重定向无关的命令。 [验收](Windows验收/CC-238-085d1eda7a/验收记录.md) |
| CC-234-cb952b77ea B2618 | 已核对待复现 | 共享 | 2.1.234 · 7881 | `` Fixed: provider API tokens that mask on permission previews now mask even when directly followed by shell delimiters `` | 功能与兼容 | Windows · 批量核对 3 · 需用人工占位数据检查紧邻 Shell 分隔符时的权限预览脱敏，避免将真实令牌写入记录。 [验收](Windows验收/CC-234-cb952b77ea/验收记录.md) |
| CC-234-67de020dcb B2608 | 已核对待复现 | 共享 | 2.1.234 · 7871 | `` Fixed a queued `!` shell command being sent to the model as plain text after pressing up-arrow to edit the queued input `` | 功能与兼容 | Windows · 批量核对 3 · 需排队一条 Shell 输入，再通过上方向键召回编辑，核验提交后由 Shell 执行而非进入模型正文。 [验收](Windows验收/CC-234-67de020dcb/验收记录.md) |
| CC-234-f64c014838 B2607 | 已核对待复现 | 共享 | 2.1.234 · 7870 | `` Fixed dialogs like `/permissions` opened while a `!` shell command was running being dismissed when the command finished `` | 功能与兼容 | Windows · 批量核对 3 · 待在 Shell 命令运行中打开权限弹窗，检查命令结束后弹窗状态和输入焦点。 [验收](Windows验收/CC-234-f64c014838/验收记录.md) |
| CC-234-fce659ef2f B2606 | 已核对待复现 | 共享 | 2.1.234 · 7869 | `` Fixed consecutive shell commands splitting into multiple "Ran 1 shell command" rows when todo/task updates were interleaved between them `` | 功能与兼容 | Windows · 批量核对 3 · 需在连续的 Shell 调用之间插入任务更新，对照折叠组数量与实际命令次数。 [验收](Windows验收/CC-234-fce659ef2f/验收记录.md) |
| CC-233-2c7c76ea59 B2588 | 环境受限 | Win | 2.1.233 · 7925 | `` Windows: fixed auto mode repeatedly stopping for manual approval on ordinary `cd <dir> && <command> > file` Bash commands (a 2.1.232 regression) `` | 功能与兼容 | Windows · 批量核对 3 · 缺同入口自动权限模式，待测切换目录与正常输出重定向组合是否反复请求手动批准。 [验收](Windows验收/CC-233-2c7c76ea59/验收记录.md) |
| CC-232-42ddf53f16 B2548 | 已核对待复现 | 共享 | 2.1.232 · 7957 | `` Fixed a stray garbled character where a long shell-command or agent-description preview was cut off mid-emoji `` | 功能与兼容 | Windows · 批量核对 3 · 需要把双码元字符置于命令或代理描述预览截断处，比对最终显示与源文本。 [验收](Windows验收/CC-232-42ddf53f16/验收记录.md) |
| CC-228-a930f1d4eb B2471 | 已迁移 | Win | 2.1.228 · 8022 | `` Fixed `git` / Git Bash not being found on Windows when Claude Code is launched from a parent folder of the git installation `` | 功能与兼容 | Codex（Windows） 0809109f 能从安装目录的上级启动，绝对 PATH、相对路径拒绝、实际 CLI 和桌面已验。[验收](Windows验收/CC-228-a930f1d4eb/验收记录.md) |
| CC-224-2dd5b6ee7d B2430 | 环境受限 | 共享 | 2.1.224 · 8081 | `` Fixed sandbox violation details never appearing in Bash tool results; Claude now sees which file or network access was denied and why `` | 功能与兼容 | Windows · 批量核对 3 · 需原生沙箱拒绝事件，分别记录文件与网络规则、工具返回内容和可见说明。 [验收](Windows验收/CC-224-2dd5b6ee7d/验收记录.md) |
| CC-219-d75cd6a006 B2329 | 已迁移 | Win | 2.1.219 · 8209 | `` Fixed `CLAUDE_CODE_GIT_BASH_PATH` on Windows exiting or being used as bash when the path isn't a bash/sh binary; it's now ignored with a warning `` | 功能与兼容 | Codex（Windows） f60a1fa3 无效 Git Bash 路径警告后自动发现，有效 sh.exe 保留，三组 CLI 通过。[验收](Windows验收/CC-219-d75cd6a006/验收记录.md) |
| CC-218-c3bb357faf B2301 | 已核对待复现 | 共享 | 2.1.218 · 8244 | `` Fixed a retry loop that re-sent identical doomed requests after a context-overflow error with a large thinking budget; `Ctrl+B` backgrounding now applies the same background-shell caps as other paths `` | 功能与兼容 | Windows · 批量核对 3 · 已有上下文过长回退回归，尚缺高推理预算重复失败以及 Ctrl+B 转后台后的额度核对。 [验收](Windows验收/CC-218-c3bb357faf/验收记录.md) |
| CC-216-fc2555d522 B2242 | 部分覆盖 | Win | 2.1.216 · 8307 | `` Fixed PowerShell tool permission validation of commands containing invisible Unicode characters `` | 功能与兼容 | Codex（Windows） 字符串内零宽和方向控制字符的 CLI 与桌面结果一致，命令名和路径未测。[验收](Windows验收/CC-216-fc2555d522/验收记录.md) |
| CC-216-d7f5cd6f48 B2241 | 样本一致 | 共享 | 2.1.216 · 8306 | `` Fixed Bash command parsing of non-ASCII characters to match real shell word boundaries `` | 功能与兼容 | Windows · 批量核对 3 · 中日韩字符、全角空格和带重音拉丁字母三组参数在两端均保持预期边界，未覆盖所有非 ASCII 分隔符。 [验收](Windows验收/CC-216-d7f5cd6f48/验收记录.md) |
| CC-214-c40f899a85 B2198 | 已迁移 | Win | 2.1.214 · 8357 | `` Fixed `>` and `>>` under the PowerShell tool on Windows PowerShell 5.1 writing UTF-16LE files that other tools couldn't read as UTF-8 `` | 功能与兼容 | Codex（Windows） 236fdd4b Windows PowerShell 5.1 重定向与追加默认 UTF-8，CLI 和桌面字节与官方一致。[验收](Windows验收/CC-214-c40f899a85/验收记录.md) |
| CC-214-aa6d84a724 B2197 | 已迁移 | Win | 2.1.214 · 8356 | `` Fixed the PowerShell tool reporting `where.exe`, `fc.exe`, and `diff.exe` as errors when they return a valid negative answer (Windows) `` | 功能与兼容 | Codex（Windows） 80918583 正确区分查无结果、文件差异与缺失输入，CLI 和桌面通过。[验收](Windows验收/CC-214-aa6d84a724/验收记录.md) |
| CC-212-fe7c99b7b7 B2137 | 已核对待复现 | 共享 | 2.1.212 · 8394 | `` Fixed shell mode (`!`) not executing commands containing file paths while the path autocomplete popup was open `` | 功能与兼容 | Windows · 批量核对 3 · 需在路径建议仍显示时提交 Shell 模式命令，检查实际执行的路径和是否进入队列。 [验收](Windows验收/CC-212-fe7c99b7b7/验收记录.md) |
| CC-212-73f609bd03 B2132 | 已核对待复现 | 共享 | 2.1.212 · 8389 | `` Fixed plan mode auto-running file-modifying Bash commands (e.g. `touch`, `rm`) without a permission prompt or SDK `canUseTool` callback `` | 功能与兼容 | Windows · 批量核对 3 · 需在仅计划模式使用可丢弃的临时路径，核对改写前是否触发审批和 SDK 授权回调。 [验收](Windows验收/CC-212-73f609bd03/验收记录.md) |
| CC-211-3c416063ee B2091 | 环境受限 | 共享 | 2.1.211 · 8436 | `` Fixed auto mode overriding a PreToolUse hook's `ask` decision for unsandboxed Bash — a hook `ask` now floors the decision at a prompt `` | 功能与兼容 | Windows · 批量核对 3 · 缺同入口自动模式和非沙箱组合，需核验前置钩子请求确认后是否仍保留提示。 [验收](Windows验收/CC-211-3c416063ee/验收记录.md) |
| CC-205-72cdb8dd98 B1945 | 已核对待复现 | 共享 | 2.1.205 · 8627 | `` Fixed session-to-PR linking missing a PR created in a Bash call whose output exceeded the 30K inline limit `` | 功能与兼容 | Windows · 批量核对 3 · 需要含超长前置输出及模拟 PR 链接的离线结果，核对摘要截断前后会话关联。 [验收](Windows验收/CC-205-72cdb8dd98/验收记录.md) |
| CC-203-b57e794f76 B1909 | 已核对待复现 | 共享 | 2.1.203 · 8659 | `` Fixed Bash failing with "argument list too long" in repos with many git worktrees `` | 功能与兼容 | Windows · 批量核对 3 · 需在隔离仓库按工作树数量梯度采集实际参数长度，核验接近系统命令行上限时能否运行。 [验收](Windows验收/CC-203-b57e794f76/验收记录.md) |
| CC-199-e067441e2f B1855 | 已核对待复现 | 共享 | 2.1.199 · 8750 | `` Fixed `SendMessage` silently misrouting when a re-spawned agent reuses a previous agent's name — the tool now detects the mismatch and asks the caller to retarget `` | 功能与兼容 | Windows · 批量核对 3 · 待在同一个代理名称先后对应不同会话编号时投递消息，检查是否明确要求重新选择收件人。 [验收](Windows验收/CC-199-e067441e2f/验收记录.md) |
| CC-163-425d54ad94 B1462 | 已核对待复现 | 共享 | 2.1.163 · 9230 | `` Fixed deny rules on home-directory paths (e.g. `Read(~/Desktop/**)`) not blocking Bash commands that reference the path via `$HOME` `` | 功能与兼容 | Windows · 批量核对 3 · 已有读取规则回归。需将临时 HOME 的绝对路径、波浪号和变量引用指向同一文件，核对拒绝结果。 [验收](Windows验收/CC-163-425d54ad94/验收记录.md) |
| CC-163-9bfc933720 B1455 | 部分覆盖 | Win | 2.1.163 · 9223 | `` Fixed Bash commands failing on Windows with "EEXIST: file already exists" on the session-env directory when it has the read-only attribute or is inside OneDrive `` | 功能与兼容 | Codex（Windows） 4383c909 读取环境不再建目录，普通、只读和同名文件通过。未测真实 OneDrive。[验收](Windows验收/CC-163-9bfc933720/验收记录.md) |
| CC-163-7adafb59bc B1454 | 环境受限 | 共享 | 2.1.163 · 9222 | `` Fixed bash commands failing under bazel and EDR-protected Go workflows: `$TMPDIR` was overridden to `/tmp/claude-{uid}` for all commands instead of only sandboxed ones (regression in 2.1.154) `` | 功能与兼容 | Windows · 批量核对 3 · 需要有对应 Bazel 或受终端防护策略限制的 Go 任务环境。普通临时目录探针未覆盖构建过程。 [验收](Windows验收/CC-163-7adafb59bc/验收记录.md) |
| CC-161-40634a4260 B1414 | 环境受限 | 共享 | 2.1.161 · 9288 | `` Fixed `EADDRINUSE` errors from tools that bind Unix sockets under `$TMPDIR` when `CLAUDE_CODE_TMPDIR` is set to a deep path `` | 功能与兼容 | Windows · 批量核对 3 · 需支持 Unix 域套接字的原生 Shell 环境和深层自定义临时目录，验证并发绑定是否冲突。 [验收](Windows验收/CC-161-40634a4260/验收记录.md) |
| CC-161-2f3db20e43 B1407 | 已迁移 | Win | 2.1.161 · 9281 | `` Fixed Windows hooks that invoke bash explicitly (e.g., `/usr/bin/bash script.sh`) failing with "command not found" or "cannot execute binary file" `` | 功能与兼容 | Codex（Windows） 2c78065d 显式 Bash 解释器不再重复添加前缀，原生 CLI 与桌面脚本两次均执行。[验收](Windows验收/CC-161-2f3db20e43/验收记录.md) |
| CC-160-34baf2436a B1372 | 环境受限 | Win | 2.1.160 · 9298 | `` Fixed copy-on-select not writing to the Windows clipboard on WSL — now uses PowerShell interop instead of OSC 52, which terminals like MobaXterm don't support `` | 功能与兼容 | Windows · 批量核对 3 · 需 WSL 与真实 Windows 剪贴板互通，分别验证自动复制与不支持 OSC 52 的终端。 [验收](Windows验收/CC-160-34baf2436a/验收记录.md) |
| CC-154-6fd6e2b67a B1311 | 环境受限 | 共享 | 2.1.154 · 9394 | `` Fixed `$TMPDIR` resolving to different directories in sandboxed vs unsandboxed Bash commands within the same session `` | 功能与兼容 | Windows · 批量核对 3 · 普通 Bash 组 TMPDIR 非空，仍缺同一会话在原生沙箱内外的实际路径对照。 [验收](Windows验收/CC-154-6fd6e2b67a/验收记录.md) |
| CC-153-c0e73c7ac9 B1266 | 环境受限 | Win | 2.1.153 · 9432 | `` Fixed the Windows PowerShell installer reporting "Installation complete!" when installation actually failed `` | 功能与兼容 | Windows · 批量核对 3 · 需要独立 Windows 安装测试机及可控的 PowerShell 安装失败，验证安装器退出码和最终提示。 [验收](Windows验收/CC-153-c0e73c7ac9/验收记录.md) |
| CC-149-ab31036da5 B1216 | 已核对待复现 | Win | 2.1.149 · 9520 | `` Fixed malformed PowerShell and History tool calls with missing input being misclassified as reads in transcript collapsing `` | 功能与兼容 | Windows · 批量核对 3 · 需给 PowerShell 与 History 分别构造缺失输入的工具结果，核对是否被错误折叠为读取。 [验收](Windows验收/CC-149-ab31036da5/验收记录.md) |
| CC-149-493254af9b B1208 | 已核对待复现 | 共享 | 2.1.149 · 9512 | `` Fixed collapsed Bash output reporting the wrong hidden-line count for outputs with many short lines `` | 功能与兼容 | Windows · 批量核对 3 · 待以末尾换行、有空行和超宽折行的多行输出核对显示行数与实际隐藏行数。 [验收](Windows验收/CC-149-493254af9b/验收记录.md) |
| CC-149-961ebfa983 B1201 | 已迁移 | Win | 2.1.149 · 9505 | `` Fixed PowerShell prefix/wildcard allow rules (e.g. `PowerShell(dotnet.exe build *)`) not pre-approving native executables and scripts `` | 功能与兼容 | Codex（Windows） 用户选择跟随官方。显式 PowerShell 前缀/通配规则可预授权匹配的原生程序和脚本，拒绝与询问仍优先。提交 0907d0b7。[验收](Windows验收/CC-149-961ebfa983/验收记录.md) |
| CC-148-c934cb7ce0 B1194 | 已核对待复现 | 共享 | 2.1.148 · 9528 | `` Fixed the Bash tool returning exit code 127 on every command for some users (a regression introduced in 2.1.147) `` | 功能与兼容 | Windows · 批量核对 3 · 普通 echo 已可连续执行，缺原问题中全部命令返回 127 的安装方式与启动文件。 [验收](Windows验收/CC-148-c934cb7ce0/验收记录.md) |
| CC-147-89245d2c7f B1175 | 环境受限 | Win | 2.1.147 · 9546 | `` Fixed PowerShell tool failing on Windows with exit code 1 when `pwsh` is installed via winget or the Microsoft Store `` | 功能与兼容 | Windows · 批量核对 3 · 需分别安装 winget 和 Microsoft Store 的 pwsh，核对检测到的程序与退出码。 [验收](Windows验收/CC-147-89245d2c7f/验收记录.md) |
| CC-147-3e3ba97560 B1174 | 部分覆盖 | Win | 2.1.147 · 9545 | `` Fixed: on Windows, "Yes, and don't ask again" for a PowerShell script invocation now writes a rule that actually matches on subsequent runs `` | 功能与兼容 | Codex（Windows） SDK 保存具体规则，重复调用免询问，脚本执行受本机策略限制。[验收](Windows验收/CC-147-3e3ba97560/验收记录.md) |
| CC-147-09655dbf8a B1173 | 已迁移 | Win | 2.1.147 · 9544 | `` Fixed PowerShell tool dropping output for commands that rely on the default formatter `` | 功能与兼容 | Codex（Windows） 153b63da 恢复 Windows PowerShell 默认表格，保留错误码，CLI 和 CDP 通过。[验收](Windows验收/CC-147-09655dbf8a/验收记录.md) |
| CC-147-9b899df507 B1172 | 已迁移 | Win | 2.1.147 · 9543 | `` Fixed hook `if` conditions like `PowerShell(git push*)` never matching — only `PowerShell(*)` worked `` | 功能与兼容 | Codex（Windows） 419fe308 PowerShell 命令条件生效，匹配、未匹配、通配触发次数与官方一致。[验收](Windows验收/CC-147-9b899df507/验收记录.md) |
| CC-147-abaf9c02d4 B1170 | 样本一致 | 共享 | 2.1.147 · 9541 | `` Fixed shell snapshot dropping user functions whose names start with a single underscore, which broke aliases referencing them `` | 功能与兼容 | Codex（Windows） Windows 官方 2.1.346 与 Moss 同样排除单下划线函数，双下划线正常。[验收](Windows验收/CC-147-abaf9c02d4/验收记录.md) |
| CC-139-25d421d9b6 B939 | 已核对待复现 | 共享 | 2.1.139 · 9816 | `` Fixed Bash-mode up-arrow history repeating the first entry and clobbering the in-progress draft `` | 功能与兼容 | Windows · 批量核对 3 · 需在编辑一条未提交 Shell 命令时反复按上键和下键，检查首页重复及草稿恢复。 [验收](Windows验收/CC-139-25d421d9b6/验收记录.md) |
| CC-136-de76fb53c2 B888 | 已核对待复现 | 共享 | 2.1.136 · 9880 | `` Fixed Bash permission prompts showing an internal parser diagnostic instead of a user-readable explanation `` | 功能与兼容 | Windows · 批量核对 3 · 待在 CLI 中采集解析失败的审批对话框，比较技术诊断和用户可理解的提示。 [验收](Windows验收/CC-136-de76fb53c2/验收记录.md) |
| CC-136-8aa40c0a91 B879 | 已核对待复现 | 共享 | 2.1.136 · 9871 | `` Fixed IDE shell-integration lock files not respecting `CLAUDE_CONFIG_DIR` `` | 功能与兼容 | Windows · 批量核对 4 · 需在隔离配置目录和默认目录各放一份 IDE 锁记录，核对 Shell 集成实际选中的文件。 [验收](Windows验收/CC-136-8aa40c0a91/验收记录.md) |
| CC-129-9e879d1fc8 B805 | 部分覆盖 | 共享 | 2.1.129 · 9982 | `` Fixed `Bash(mkdir *)`, `Bash(touch *)` and similar allow rules not being honored for in-project paths `` | 功能与兼容 | Windows · 批量核对 4 · 0c6434fc 修复普通模式显式授权的 mkdir 和 touch。文件拒绝与询问仍生效，其他创建命令待核对。 [验收](Windows验收/CC-129-9e879d1fc8/验收记录.md) |
| CC-122-32d9dbd7fa B706 | 已核对待复现 | 共享 | 2.1.122 · 10080 | `` Fixed `!exit` / `!quit` in bash mode terminating the CLI instead of running as a shell command `` | 功能与兼容 | Windows · 批量核对 4 · 待在交互 Shell 模式分别提交 exit 和 quit，确认外层终端继续接收下一条消息。 [验收](Windows验收/CC-122-32d9dbd7fa/验收记录.md) |
| CC-120-f67ded60dc B647 | 环境受限 | 共享 | 2.1.120 · 10145 | `` Fixed false-positive "Dangerous rm operation" permission prompts in auto mode for multi-line bash commands containing both a pipe and a redirect `` | 功能与兼容 | Windows · 批量核对 4 · 需要自动权限模式和含管道及重定向的多行命令，确认无删除时是否仍显示危险提示。 [验收](Windows验收/CC-120-f67ded60dc/验收记录.md) |
| CC-113-8ba84581fb B479 | 环境受限 | 共享 | 2.1.113 · 10332 | `` Fixed Bash `dangerouslyDisableSandbox` running commands outside the sandbox without a permission prompt `` | 功能与兼容 | Windows · 批量核对 4 · 需原生 Bash 沙箱和命令级禁用请求，检查切换到未隔离执行前是否出现确认。 [验收](Windows验收/CC-113-8ba84581fb/验收记录.md) |
| CC-105-8002a9edc5 B362 | 已核对待复现 | 共享 | 2.1.105 · 10500 | `` Fixed Bash tool suggesting `acceptEdits` permission mode when exiting plan mode would downgrade from a higher permission level `` | 功能与兼容 | Windows · 批量核对 4 · 需分别从较高权限进入再退出计划模式，核对 Bash 给出的建议及最终权限。 [验收](Windows验收/CC-105-8002a9edc5/验收记录.md) |
| CC-101-46821ac4be B307 | 环境受限 | 共享 | 2.1.101 · 10531 | `` Fixed sandboxed Bash commands failing with `mktemp: No such file or directory` after a fresh boot `` | 功能与兼容 | Windows · 批量核对 4 · 需要原生沙箱的冷启动环境，在临时目录尚未创建时运行首次 mktemp。 [验收](Windows验收/CC-101-46821ac4be/验收记录.md) |
| CC-98-05ece671d4 B258 | 部分覆盖 | 共享 | 2.1.98 · 10576 | `` Fixed false Bash permission prompts for `cut -d /`, `paste -d /`, `column -s /`, `awk '{print $1}' file`, and filenames containing `%` `` | 功能与兼容 | Windows · 批量核对 4 · 1824862d 修复 cut 和 paste 把分隔符误当成盘根的问题，column 已有单元测试。awk 和百分号路径两端仍要求审批。 [验收](Windows验收/CC-98-05ece671d4/验收记录.md) |
| CC-97-fa15327007 B203 | 已核对待复现 | 共享 | 2.1.97 · 10619 | `` Fixed and hardened Bash tool permissions, tightening checks around env-var prefixes and network redirects, and reducing false prompts on common commands `` | 功能与兼容 | Windows · 批量核对 4 · 已有重定向及管道优先级检查，仍需组合环境前缀与网络重定向，核对实际审批事件。 [验收](Windows验收/CC-97-fa15327007/验收记录.md) |
| CC-97-12fc1c8342 B202 | 已核对待复现 | 共享 | 2.1.97 至 2.1.98 · 10618, 10570 | `` Fixed `--dangerously-skip-permissions` being silently downgraded to accept-edits mode after approving a write to a protected path via Bash `` | 功能与兼容 | Windows · 批量核对 4 · 需隔离会话在审批受保护路径后读取权限状态，确认未从绕过模式降级为接受编辑。 [验收](Windows验收/CC-97-12fc1c8342/验收记录.md) |
| CC-89-e04547cd75 B100 | 样本一致 | Win | 2.1.89 · 10790 | `` Fixed PowerShell tool incorrectly reporting failures when commands like `git push` wrote progress to stderr on Windows PowerShell 5.1 `` | 功能与兼容 | Codex（Windows） 原生程序 stderr 进度消息及非零退出对照一致，未向远程仓库推送测试数据。[验收](Windows验收/CC-89-e04547cd75/验收记录.md) |
| CC-333-f12fee11e3 B8420 | 已核对待复现 | 共享 | 2.1.333 · 1348 | `` Fixed tool descriptions sent to the model (like Bash's auto mode wording) staying stale after a mode or settings change; they now refresh when the main conversation compacts and on `/clear` `` | 交互呈现 | Windows · 批量核对 4 · 需在切换权限模式后分别压缩和清空会话，再对照下一轮工具描述的缓存刷新。 [验收](Windows验收/CC-333-f12fee11e3/验收记录.md) |
| CC-323-074bb44ffb B6721 | 已核对待复现 | 共享 | 2.1.323 · 2949 | `` Fixed Bash deny and ask rules missing some commands run through `sudo`, `env` and similar wrappers `` | 交互呈现 | Windows · 批量核对 4 · 已有包装命令权限回归，待在同一测试目录比较 env 等包装前后 ask 和 deny 结果。 [验收](Windows验收/CC-323-074bb44ffb/验收记录.md) |
| CC-293-6e1fd12acf B5201 | 已核对待复现 | Win | 2.1.293 · 4921 | `` Windows: Fixed stopping a status line, hook, or shell command sometimes terminating an unrelated process that had been given the same process ID `` | 交互呈现 | Windows · 批量核对 4 · 需要模拟旧 PID 已回收并被重用，核验进程身份确认，避免终止无关进程。 [验收](Windows验收/CC-293-6e1fd12acf/验收记录.md) |
| CC-259-fbe4779f5c B3204 | 已核对待复现 | 共享 | 2.1.259 · 7250 | `` Fixed worktree-isolated sessions refusing common Bash loops, xargs pipelines and launcher-wrapped commands that cannot reach the main checkout `` | 交互呈现 | Windows · 批量核对 4 · 待在独立工作树分别测试普通循环、xargs 和启动器包装，检查未触及主仓库的命令是否被拒绝。 [验收](Windows验收/CC-259-fbe4779f5c/验收记录.md) |
| CC-259-31a94089e3 B3187 | 已核对待复现 | 共享 | 2.1.259 · 7233 | `` Fixed the live output preview of a running shell command hiding its newest lines when an earlier line wrapped `` | 交互呈现 | Windows · 批量核对 4 · 需要实时输出中首行发生折行，检查最后一行仍能显示及滚动位置是否准确。 [验收](Windows验收/CC-259-31a94089e3/验收记录.md) |
| CC-136-ae4f5878ca B867 | 已核对待复现 | 共享 | 2.1.136 · 9859 | `` Fixed colors appearing at wrong positions in bash command output and markdown code blocks `` | 交互呈现 | Windows · 批量核对 4 · 需用相同带制表符、宽字符及着色标记的文本比较终端输出与代码块列位置。 [验收](Windows验收/CC-136-ae4f5878ca/验收记录.md) |
| CC-105-3e1230998d B343 | 已核对待复现 | 共享 | 2.1.105 · 10481 | `` Fixed garbled bash output when commands print clickable file links (e.g. Python `rich`/`loguru` logging) `` | 交互呈现 | Windows · 批量核对 4 · 待用离线日志中的可点击路径标记检查转义显示，确认链接后的普通正文没有乱码。 [验收](Windows验收/CC-105-3e1230998d/验收记录.md) |

<a id="pending-6"></a>
### 文件与搜索（41）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-335-3d349bc11e B8794 | 已核对待复现 | 共享 | 2.1.335 · 850 | `` Fixed `/code-review` with no target printing "REVIEW.md wasn't followed" in repos where only folders untouched by the committed changes have a REVIEW.md `` | 功能与兼容 | Windows · 批量核对 4 · 需构造提交仅修改无 REVIEW.md 目录的仓库，核对默认审查范围及警告文案。 [验收](Windows验收/CC-335-3d349bc11e/验收记录.md) |
| CC-332-0d146039fa B8186 | 已核对待复现 | 共享 | 2.1.332 · 1530 | `` Fixed a PreToolUse hook's reason for asking not showing on terminal Read, Grep, Glob, Edit and Write prompts (anthropics/claude-code#102892, anthropics/claude-code#105343) `` | 功能与兼容 | Windows · 批量核对 4 · 待通过前置钩子对五类文件工具发出带理由的询问，核对终端逐条显示的原因。 [验收](Windows验收/CC-332-0d146039fa/验收记录.md) |
| CC-331-0d856ccce1 B8054 | 已迁移 | 共享 | 2.1.331 · 1684 | `` Fixed @-mentions written as `@file#10-12` attaching the whole file instead of those lines `` | 功能与兼容 | Windows · 批量核对 4 · 81e18339 让数字行号和区间只发送指定行。CLI 六组与独立桌面三组对照通过。 [验收](Windows验收/CC-331-0d856ccce1/验收记录.md) |
| CC-330-4ec202dd2f B7934 | 环境受限 | 共享 | 2.1.330 · 1843 | `` Fixed WebFetch page summaries ignoring the `/effort` level when a gateway refuses the small fast model `` | 功能与兼容 | Windows · 批量核对 4 · 需受控网关在页面摘要阶段拒绝快速模型，核对替代模型的 effort 实际请求值。 [验收](Windows验收/CC-330-4ec202dd2f/验收记录.md) |
| CC-330-bd93b52001 B7930 | 环境受限 | 共享 | 2.1.330 · 1839 | `` Fixed `Read` with a page range showing both halves of a scanned two-page spread on each of its pages `` | 功能与兼容 | Windows · 批量核对 4 · 缺可复验的跨页扫描文档，待检查页码范围对应的左右半页及返回图片。 [验收](Windows验收/CC-330-bd93b52001/验收记录.md) |
| CC-330-23b072a4b0 B7926 | 已核对待复现 | 共享 | 2.1.330 · 1835 | `` Fixed the choice between two user or project agent files declaring the same name depending on the order the file search listed them `` | 功能与兼容 | Windows · 批量核对 4 · 待在用户目录和项目目录分别建立同名代理，反转枚举顺序，核对最终选择与优先级。 [验收](Windows验收/CC-330-23b072a4b0/验收记录.md) |
| CC-329-25d3a976f1 B7822 | 已核对待复现 | 共享 | 2.1.329 · 2004 | `` Fixed the line about earlier messages on resume blaming a damaged file when the file was intact `` | 功能与兼容 | Windows · 批量核对 4 · 需对照截断、压缩及实际损坏三种会话文件，检查恢复时给出的原因。 [验收](Windows验收/CC-329-25d3a976f1/验收记录.md) |
| CC-326-b863d32d62 B7290 | 已核对待复现 | 共享 | 2.1.326 · 2607 | `` Fixed notebook edits showing no tool row when Claude left out the cell type or deleted a cell, and showing `@undefined` when inserting a cell at the top `` | 功能与兼容 | Windows · 批量核对 4 · 需分别测试未写类型、删除单元及顶部插入，检查工具行与单元标记。 [验收](Windows验收/CC-326-b863d32d62/验收记录.md) |
| CC-326-c3ec3935f0 B7288 | 已核对待复现 | 共享 | 2.1.326 · 2605 | `` Fixed diffs numbering "No newline at end of file" as a line of code, which shifted the line numbers after it `` | 功能与兼容 | Windows · 批量核对 4 · 长差异纯文本渲染单独处理无末尾换行的标记，仍需比对普通与详细视图的后续行号。 [验收](Windows验收/CC-326-c3ec3935f0/验收记录.md) |
| CC-326-85a4165115 B7115 | 已核对待复现 | 共享 | 2.1.326 · 2432 | `` Fixed `grep` in the Bash tool silently skipping some text files `` | 功能与兼容 | Windows · 批量核对 4 · 普通文本搜索已命中，尚需覆盖非默认编码、忽略规则及二进制识别造成的漏搜。 [验收](Windows验收/CC-326-85a4165115/验收记录.md) |
| CC-325-563451aec7 B6944 | 已核对待复现 | 共享 | 2.1.325 · 2767 | `` Fixed the welcome header showing control characters or splitting across lines when an agent's name or the working folder contains them or a line break `` | 功能与兼容 | Windows · 批量核对 4 · 待在临时目录和代理名称中加入换行或控制标记，检查首屏布局和显示安全。 [验收](Windows验收/CC-325-563451aec7/验收记录.md) |
| CC-323-d8d34c5437 B6778 | 已核对待复现 | 共享 | 2.1.323 · 3006 | `` Fixed Claude giving a wrong reason when a new message interrupted a file it was sending you `` | 功能与兼容 | Windows · 批量核对 4 · 需发送大文件时插入新消息，对照中断原因与用户主动拒绝两种结果。 [验收](Windows验收/CC-323-d8d34c5437/验收记录.md) |
| CC-323-e073779970 B6715 | 已核对待复现 | 共享 | 2.1.323 · 2943 | `` Fixed plan files sometimes being written outside the project when `plansDirectory` is set; a write that can't be shown to stay inside the project is now refused `` | 功能与兼容 | Windows · 批量核对 4 · 已有计划目录解析入口，待在项目外路径、链接目标和相对路径三类配置下核对真实落盘位置。 [验收](Windows验收/CC-323-e073779970/验收记录.md) |
| CC-321-bc4dc5fb0e B6599 | 环境受限 | 共享 | 2.1.321 · 3247 | `` Fixed a sent file showing under a different name in the Claude apps when its name hid text-direction or control characters; Claude now refuses to send such a file `` | 功能与兼容 | Windows · 批量核对 4 · 需官方应用配对的文件发送会话，检查含双向控制字符的文件名是否被拒绝。 [验收](Windows验收/CC-321-bc4dc5fb0e/验收记录.md) |
| CC-316-5b9fee2416 B6231 | 已迁移 | Win | 2.1.316 · 3668 | `` Fixed Grep and Glob never returning when the search process is killed at the timeout but does not exit, seen on Windows `` | 功能与兼容 | Codex（Windows） e58fc5ac 搜索超时后即使进程未退出也能返回，CLI、桌面和残缺行回归通过。[验收](Windows验收/CC-316-5b9fee2416/验收记录.md) |
| CC-312-0ba0ac0592 B6081 | 环境受限 | 共享 | 2.1.312 · 3828 | `` Fixed the Read tool sometimes failing on PDF pages with "pdftoppm failed: Could not write image" when the clean-up of old session files ran at the same time `` | 功能与兼容 | Windows · 批量核对 4 · 需具备 pdftoppm 的原生环境与可控清理任务，复验临时图像目录并发删除。 [验收](Windows验收/CC-312-0ba0ac0592/验收记录.md) |
| CC-302-c9f9fefa17 B5728 | 部分覆盖 | Win | 2.1.302 · 4258 | `` Fixed the PowerShell tool not finding commands in a plugin's `bin/` folder, and reporting an error when a search that finds nothing (rg, grep, findstr, git grep) is piped into `Select-Object` or another formatting cmdlet `` | 功能与兼容 | Codex（Windows） 9028273b 搜索经过格式化管道不误报，CLI 和桌面通过。Moss 无 --plugin-dir 入口。[验收](Windows验收/CC-302-c9f9fefa17/验收记录.md) |
| CC-300-67e03b8da5 B5628 | 已核对待复现 | 共享 | 2.1.300 · 4408 | `` Fixed Claude polling a background command's output file or sleeping while it runs `` | 功能与兼容 | Windows · 批量核对 4 · 需对照长时运行任务完成前给模型的提示，检查是否反复轮询或休眠。 [验收](Windows验收/CC-300-67e03b8da5/验收记录.md) |
| CC-299-8749f8500c B5514 | 已核对待复现 | 共享 | 2.1.299 · 4561 | `` Fixed the diff view listing a new file whose name begins or ends with a space under the wrong name `` | 功能与兼容 | Windows · 批量核对 4 · 待在支持文件名首尾空格的临时仓库对照原始 Git 输出与界面中的新增文件名。 [验收](Windows验收/CC-299-8749f8500c/验收记录.md) |
| CC-292-234144e774 B5106 | 已核对待复现 | 共享 | 2.1.292 · 4963 | `` Fixed saved scheduled tasks created after `/resume`, `/branch` or `/clear` never firing, and saved tasks ignoring later creates and deletes after two writes to the tasks file milliseconds apart `` | 功能与兼容 | Windows · 批量核对 4 · 需在恢复、分叉和清空之后新建任务，并测试毫秒级连续改写时的调度器更新。 [验收](Windows验收/CC-292-234144e774/验收记录.md) |
| CC-292-4fda21247a B5098 | 样本一致 | Win | 2.1.292 · 4955 | `` Fixed `rm -rf` on the 8.3 short name or another alternate Windows spelling of the home folder or a drive not being treated as removing it `` | 功能与兼容 | Codex（Windows） 官方与 Moss 均对 8.3 短路径要求手动确认，未执行删除。[验收](Windows验收/CC-292-4fda21247a/验收记录.md) |
| CC-292-812ae6799c B5096 | 已核对待复现 | Win+Mac | 2.1.292 · 4953 | `` Fixed a notebook or PDF read on macOS and Windows being able to return a file outside what was approved, through a link swapped in mid-read `` | 功能与兼容 | Windows · 批量核对 4 · 已有审批时链接替换回归。需把替换时机移至 PDF 或笔记本读取中途，核实返回数据来源。 [验收](Windows验收/CC-292-812ae6799c/验收记录.md) |
| CC-290-cc74160785 B4956 | 已核对待复现 | 共享 | 2.1.290 · 5091 | `` Fixed an `@`-mention under the read block or `--restricted` being able to read a file outside the working directories through a link changed mid-read `` | 功能与兼容 | Windows · 批量核对 4 · 附件读取限制与权限目标比对需要一起验证，尚缺提及解析后至读取前换链的场景。 [验收](Windows验收/CC-290-cc74160785/验收记录.md) |
| CC-287-e83a273f34 B4752 | 环境受限 | 共享 | 2.1.287 · 5414 | `` Fixed messages sent from the Claude apps with 17 to 20 attached files delivering only the first 16 `` | 功能与兼容 | Windows · 批量核对 4 · 需官方应用附件入口，发送 17 至 20 个有独立标记的附件并逐个检查模型正文。 [验收](Windows验收/CC-287-e83a273f34/验收记录.md) |
| CC-277-8430b206c7 B3956 | 环境受限 | 共享 | 2.1.277 · 6335 | `` Fixed a `sandbox.excludedCommands` glob exempting an entire compound Bash command from the sandbox when only one part matched; every part must now match `` | 功能与兼容 | Windows · 批量核对 4 · 需开启原生沙箱并配置命令排除模式，比较仅一个子命令命中和全体命中。 [验收](Windows验收/CC-277-8430b206c7/验收记录.md) |
| CC-274-f85cf7b051 B3755 | 环境受限 | 共享 | 2.1.274 · 6497 | `` Fixed a per-turn slowdown when a language server publishes project-wide diagnostics for thousands of files `` | 功能与兼容 | Windows · 批量核对 4 · 当前插件语言服务配置为空，需能连续发布数千份文件诊断的宿主环境。 [验收](Windows验收/CC-274-f85cf7b051/验收记录.md) |
| CC-273-cf7af3bf99 B3701 | 已核对待复现 | 共享 | 2.1.273 · 6602 | `` Fixed the main prompt dropping a `!` typed at the start while already in shell mode, so negated commands like `! grep …` can be typed `` | 功能与兼容 | Windows · 批量核对 4 · 需在已开启的 Shell 模式中再次输入感叹号，检查否定管道是否保留首字符。 [验收](Windows验收/CC-273-cf7af3bf99/验收记录.md) |
| CC-269-87fb4f96a3 B3561 | 已核对待复现 | 共享 | 2.1.269 · 6804 | `` Fixed `/btw` answers that contained made-up tool calls and output: the side question is now told not to write them, and any that appear are flagged as not executed `` | 功能与兼容 | Windows · 批量核对 4 · 待在侧问答中构造带模拟工具输出的文字响应，检查是否标明未实际执行。 [验收](Windows验收/CC-269-87fb4f96a3/验收记录.md) |
| CC-261-b4e72b3e4a B3283 | 环境受限 | 共享 | 2.1.261 · 7088 | `` Fixed `/add-dir <subdirectory>` printing a false "couldn't be resolved" error when the working directory is on a `/net` automount `` | 功能与兼容 | Windows · 批量核对 4 · 需具有 /net 自动挂载的原生环境，核对加入当前工作目录的子目录时的解析结果。 [验收](Windows验收/CC-261-b4e72b3e4a/验收记录.md) |
| CC-259-8f742c80b2 B3182 | 部分覆盖 | 共享 | 2.1.259 · 7228 | `` Fixed Bash `Read()` deny rules not covering files given as option values (`--ignore-revs-file=.env`, `-f.env`, `@file`), `git diff`/`git grep` file operands, or `cd DIR && cat FILE` compounds; `grep -r`/`cp -r` over a directory holding a denied file now asks `` | 功能与兼容 | Windows · 批量核对 4 · e07614c7 已覆盖 grep 和 rg 的独立及附着式模式文件参数，Git 文件选项和递归目录内的拒绝目标仍待验。 [验收](Windows验收/CC-259-8f742c80b2/验收记录.md) |
| CC-239-e6c6bd37aa B2753 | 已核对待复现 | 共享 | 2.1.239 · 7707 | `` Fixed `.worktreeinclude` patterns starting with `**/` silently matching nothing when the target lived in a gitignored directory `` | 功能与兼容 | Windows · 批量核对 4 · 需在忽略目录内以双星斜杠开头的模式匹配根文件和多级文件，比对工作树实际副本。 [验收](Windows验收/CC-239-e6c6bd37aa/验收记录.md) |
| CC-211-7d4f345204 B2097 | 已核对待复现 | 共享 | 2.1.211 · 8442 | `` Fixed file upload validation: filenames ending in a DOS device suffix (`.prn`) or trailing dot are now accepted, and files with multiple hard links are refused `` | 功能与兼容 | Windows · 批量核对 4 · 待对照 DOS 设备后缀、尾点及多硬链接文件的上传判断，不能从普通文件读取结果推断。 [验收](Windows验收/CC-211-7d4f345204/验收记录.md) |
| CC-210-50cf286ade B2066 | 已核对待复现 | 共享 | 2.1.210 · 8483 | `` Fixed Claude assuming a `cd` took effect after its command was moved to the background; the tool result now states the working directory is unchanged `` | 功能与兼容 | Windows · 批量核对 4 · 需将执行目录变化的命令转入后台，检查完成回执及后续命令工作目录。 [验收](Windows验收/CC-210-50cf286ade/验收记录.md) |
| CC-196-4bd3d7decb B1786 | 已迁移 | Win | 2.1.196 · 8809 | `` Fixed PowerShell `git diff`/`git grep`, `egrep`/`fgrep`, and quoted search patterns containing `\|` being reported as failures when they exit 1, matching Bash behavior `` | 功能与兼容 | Codex（Windows） 2e851c23 复用命令解析结果区分 Git 差异、无匹配和真实错误。原生 CLI 和桌面通过。[验收](Windows验收/CC-196-4bd3d7decb/验收记录.md) |
| CC-181-d998ea23e2 B1652 | 环境受限 | Win | 2.1.181 · 9007 | `` Fixed agent creation failing with "EEXIST: file already exists" when the agents directory already exists (Windows/OneDrive) `` | 功能与兼容 | Windows · 批量核对 4 · 需要 OneDrive 目录已存在且按需同步的环境，确认代理创建不因重复建目录失败。 [验收](Windows验收/CC-181-d998ea23e2/验收记录.md) |
| CC-141-47fc856672 B1002 | 已核对待复现 | 共享 | 2.1.141 · 9736 | `` Fixed Web Search status showing "Did 0 searches" when searches returned errors `` | 功能与兼容 | Windows · 批量核对 4 · 需让搜索后端返回明确错误，比较零结果与请求失败两种状态提示。 [验收](Windows验收/CC-141-47fc856672/验收记录.md) |
| CC-126-f36ff4f004 B736 | 已核对待复现 | 共享 | 2.1.126 · 10052 | `` Fixed deferred tools (WebSearch, WebFetch, etc.) not being available to skills with `context: fork` and other subagents on their first turn `` | 功能与兼容 | Windows · 批量核对 4 · 待在独立技能和子代理首次请求时核对工具发现及网络工具实际可用情况。 [验收](Windows验收/CC-126-f36ff4f004/验收记录.md) |
| CC-118-db812a2348 B580 | 已核对待复现 | 共享 | 2.1.118 · 10241 | `` Fixed unhandled errors from file watcher on invalid paths or fd exhaustion `` | 功能与兼容 | Windows · 批量核对 4 · 已有文件监听生命周期入口，待在启动监听和回调运行时分别模拟无效路径和句柄耗尽。 [验收](Windows验收/CC-118-db812a2348/验收记录.md) |
| CC-98-5e72564e2a B269 | 已迁移 | 共享 | 2.1.98 · 10594 | `` Fixed Bash `grep -f FILE` / `rg -f FILE` not prompting when reading a pattern file outside the working directory `` | 功能与兼容 | Windows · 批量核对 4 · e07614c7 检查 grep 与 rg 的模式文件路径，显式读取拒绝和工作区外限制均有回归。 [验收](Windows验收/CC-98-5e72564e2a/验收记录.md) |
| CC-97-8f9050c817 B213 | 已核对待复现 | 共享 | 2.1.97 至 2.1.98 · 10629, 10581 | `` Fixed file-edit diffs disappearing from the UI on `--resume` when the edited file was larger than 10KB `` | 功能与兼容 | Windows · 批量核对 4 · 需编辑超过 10 KiB 的文件，退出并恢复会话，核对差异内容与工具行。 [验收](Windows验收/CC-97-8f9050c817/验收记录.md) |
| CC-98-a7588621d3 B251 | 已核对待复现 | 共享 | 2.1.98 · 10563 | `` Fixed read-only commands with env-var prefixes not prompting unless the var is known-safe (`LANG`, `TZ`, `NO_COLOR`, etc.) `` | 交互呈现 | Windows · 批量核对 4 · 已定位变量前缀处理；普通搜索退出状态测试未覆盖安全变量和未知变量的权限差别。 [验收](Windows验收/CC-98-a7588621d3/验收记录.md) |

<a id="pending-7"></a>
### 权限与安全（54）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-341-5bc831d5f0 B9360 | 环境受限 | 共享 | 2.1.341 · 222 | `` Fixed MDM and `managed-settings.json` rules, except `cleanupPeriodDays`, being ignored when server settings hold nothing valid; they can now stop startup (`sandbox.failIfUnavailable`) `` | 功能与兼容 | Windows · 批量核对 4 · 需组合服务端无效配置、设备管理策略及本机托管文件，验证启动时各字段来源。 [验收](Windows验收/CC-341-5bc831d5f0/验收记录.md) |
| CC-337-70342ba865 B9067 | 已核对待复现 | 共享 | 2.1.337 · 516 | `` Fixed launches stopping when `--allowedTools` or `--tools` held an old tool name or a bare `*`, and the resume command printed at exit being refused for some lists (regression in 2.1.333) `` | 功能与兼容 | Windows · 批量核对 4 · 待在复制出的恢复命令中测试旧工具名称、星号和列表，核对启动退出值及可用工具。 [验收](Windows验收/CC-337-70342ba865/验收记录.md) |
| CC-334-578f4b4cff B8663 | 已核对待复现 | 共享 | 2.1.334 · 1044 | `` Fixed a false "matches no known tool" warning for `Cd(...)` deny rules (anthropics/claude-code#104546) `` | 功能与兼容 | Windows · 批量核对 4 · 需在项目规则中配置 Cd 拒绝项，核验未知工具告警是否误报。 [验收](Windows验收/CC-334-578f4b4cff/验收记录.md) |
| CC-331-1f8e06e59d B8039 | 环境受限 | 共享 | 2.1.331 · 1669 | `` Fixed auto mode sometimes refusing Claude's call to stop a /loop, which left the next wake-up to fire `` | 功能与兼容 | Windows · 批量核对 4 · 当前 CLI 无对应自动模式入口，待测主动停止循环后是否还收到下一次唤醒。 [验收](Windows验收/CC-331-1f8e06e59d/验收记录.md) |
| CC-329-19bf704ab8 B7786 | 环境受限 | 共享 | 2.1.329 · 1968 | `` Fixed `/auto-mode-setup` ignoring recent auto mode denials when it scans a project for rules to suggest; it may now offer allow rules from them, and you review each before it's saved `` | 功能与兼容 | Windows · 批量核对 4 · 需自动模式配置向导与可复验的近期拒绝记录，检查建议规则生成和确认流程。 [验收](Windows验收/CC-329-19bf704ab8/验收记录.md) |
| CC-326-b4595435cf B7221 | 已核对待复现 | 共享 | 2.1.326 · 2538 | `` Fixed failed, blocked or refused commands looking like passing ones in a collapsed tool line: it now shows "· 1 failed" or says they did not run `` | 功能与兼容 | Windows · 批量核对 4 · 需在折叠的工具组中混合失败、拒绝和成功，检查失败数量与未执行的说明。 [验收](Windows验收/CC-326-b4595435cf/验收记录.md) |
| CC-326-840458fe66 B7220 | 已核对待复现 | 共享 | 2.1.326 · 2537 | `` Fixed collapsed tool lines reading "Ran" or "Called" while still asking permission, and "Running…" or "Reading…" again when a panel opened after a call was stopped or refused `` | 功能与兼容 | Windows · 批量核对 4 · 待在权限等待、取消及重新打开面板时检查工具状态变化，排除错误显示仍在运行。 [验收](Windows验收/CC-326-840458fe66/验收记录.md) |
| CC-326-4c3cf8dd3a B7119 | 环境受限 | 共享 | 2.1.326 · 2436 | `` Fixed auto mode staying on its local classifier, which counts toward usage, because of a stale saved value, such as one from an older Claude Code `` | 功能与兼容 | Windows · 批量核对 4 · 需可选本地分类器的自动模式及旧版缓存，验证旧值不覆盖当前选项。 [验收](Windows验收/CC-326-4c3cf8dd3a/验收记录.md) |
| CC-326-2804564c8e B7109 | 已核对待复现 | 共享 | 2.1.326 · 2426 | `` Fixed `/plan <description>` ignoring the description when plan mode was already on `` | 功能与兼容 | Windows · 批量核对 4 · 需在计划模式已经启用时再次输入带描述的计划命令，检查会话正文。 [验收](Windows验收/CC-326-2804564c8e/验收记录.md) |
| CC-326-878fe1c28e B7093 | 已核对待复现 | 共享 | 2.1.326 · 2409 | `` Fixed letters typed over `/sandbox` or a delete question in `/permissions` moving the selection `` | 功能与兼容 | Windows · 批量核对 4 · 需在沙箱设置和权限删除对话框连续输入字母，核对选择是否意外变化。 [验收](Windows验收/CC-326-878fe1c28e/验收记录.md) |
| CC-326-517926d9eb B7075 | 已核对待复现 | 共享 | 2.1.326 · 2391 | `` Fixed `cp` of a file being refused when only its source was covered by an `Edit` deny rule `` | 功能与兼容 | Windows · 批量核对 4 · 复制的源文件与目标文件使用不同权限。需对照源文件仅被 Edit 拒绝、目标可写的结果。 [验收](Windows验收/CC-326-517926d9eb/验收记录.md) |
| CC-325-52c80e7ea4 B7003 | 环境受限 | 共享 | 2.1.325 · 2826 | `` Fixed sandboxed commands being able to write to the native updater's download folder in some cases `` | 功能与兼容 | Windows · 批量核对 4 · 需要启用原生沙箱并使用独立更新器缓存，验证更新下载目录的写入保护。 [验收](Windows验收/CC-325-52c80e7ea4/验收记录.md) |
| CC-323-595bca8345 B6791 | 已核对待复现 | 共享 | 2.1.323 · 3019 | `` Fixed the name label under permission and plan dialogs hiding part of some agent names `` | 功能与兼容 | Windows · 批量核对 4 · 需以长代理名称在宽窄终端分别打开计划和权限对话框，核对标签可见范围。 [验收](Windows验收/CC-323-595bca8345/验收记录.md) |
| CC-323-73718dbd26 B6728 | 环境受限 | 共享 | 2.1.323 · 2956 | `` Fixed sandboxed commands being able to read Claude Code's file checkpoint copies under the config directory `` | 功能与兼容 | Windows · 批量核对 4 · 需可运行的原生沙箱，核验配置目录内的检查点备份能否被未授权读取。 [验收](Windows验收/CC-323-73718dbd26/验收记录.md) |
| CC-323-41e56e0f90 B6724 | 已核对待复现 | 共享 | 2.1.323 · 2952 | `` Fixed a case where the Write and Edit tools could write to a path covered by a `Read` deny rule `` | 功能与兼容 | Windows · 批量核对 4 · 本批对创建命令添加读取拒绝回归，仍需单独验证 Write 与 Edit 工具的同路径拒绝。 [验收](Windows验收/CC-323-41e56e0f90/验收记录.md) |
| CC-323-2b87847473 B6723 | 环境受限 | 共享 | 2.1.323 · 2951 | `` Fixed `sandbox.excludedCommands` letting a command that it does not name run outside the sandbox in some cases `` | 功能与兼容 | Windows · 批量核对 4 · 需要启用原生沙箱与排除命令规则，对照实际命令身份及隔离结果。 [验收](Windows验收/CC-323-2b87847473/验收记录.md) |
| CC-323-eee53a73fb B6714 | 已核对待复现 | 共享 | 2.1.323 · 2942 | `` Fixed `--permission-mode auto` or a settings `defaultMode: auto` starting in a mode that could allow more when auto mode was unavailable. It now starts in Manual mode, which asks first `` | 功能与兼容 | Windows · 批量核对 4 · 需分别传入 CLI 和配置文件中的自动模式，在能力不可用时读取实际权限状态。 [验收](Windows验收/CC-323-eee53a73fb/验收记录.md) |
| CC-321-e64f8baccf B6551 | 已核对待复现 | 共享 | 2.1.321 · 3199 | `` Fixed deny rules and protected-file prompts not applying to the file that a `cp` or `mv` into a directory writes `` | 功能与兼容 | Windows · 批量核对 4 · 待以目标为目录的复制和移动命令，核对最终文件名的拒绝规则与保护提示。 [验收](Windows验收/CC-321-e64f8baccf/验收记录.md) |
| CC-319-e01c411676 B6490 | 已核对待复现 | 共享 | 2.1.319 · 3399 | `` Fixed help links in `/status` and the auto mode billing notice opening only part of the address when they wrap `` | 功能与兼容 | Windows · 批量核对 4 · 需在窄窗口将状态和计费链接折行，检查点击传给打开程序的完整地址。 [验收](Windows验收/CC-319-e01c411676/验收记录.md) |
| CC-319-b228aa4f04 B6431 | 环境受限 | 共享 | 2.1.319 · 3340 | `` Fixed `claude -p` exiting 0 in auto mode when its actions were refused because no safety check was available: text and JSON output now exit 1 `` | 功能与兼容 | Windows · 批量核对 4 · 需支持自动模式安全检查的原生入口，对照检查不可用时文本和 JSON 的实际退出值。 [验收](Windows验收/CC-319-b228aa4f04/验收记录.md) |
| CC-314-5d4a61f5e3 B6136 | 环境受限 | 共享 | 2.1.314 · 3733 | `` Fixed auto mode reporting a call as blocked, and listing it in `/permissions`, when its safety check gave no verdict `` | 功能与兼容 | Windows · 批量核对 4 · 需可控的自动模式分类器无结论响应，检查拒绝列表与实际工具状态。 [验收](Windows验收/CC-314-5d4a61f5e3/验收记录.md) |
| CC-314-1e240a3c15 B6135 | 已核对待复现 | 共享 | 2.1.314 · 3732 | `` Fixed a settings file excluded with `--setting-sources` still supplying some settings, such as auto mode rules and saved permission consents `` | 功能与兼容 | Windows · 批量核对 4 · 待隔离多个设置来源并用启动参数排除其中一个，核对授权记录和自动模式配置。 [验收](Windows验收/CC-314-1e240a3c15/验收记录.md) |
| CC-314-16725dc123 B6131 | 已核对待复现 | 共享 | 2.1.314 · 3728 | `` Fixed the `sandbox.excludedCommands` setting description saying listed commands always run outside the sandbox; it now says every command in a call must match an entry `` | 功能与兼容 | Windows · 批量核对 4 · 需比对沙箱命令排除设置的实际描述、单条及多条命令匹配条件。 [验收](Windows验收/CC-314-16725dc123/验收记录.md) |
| CC-310-6036848971 B5977 | 已核对待复现 | 共享 | 2.1.310 · 3962 | `` Fixed file read permission prompts not showing where a symbolic link leads `` | 功能与兼容 | Windows · 批量核对 4 · 已有链接目标变动时重验的断言。读取审批界面是否显示解析后的路径仍待测试。 [验收](Windows验收/CC-310-6036848971/验收记录.md) |
| CC-299-2e2916f0bf B5518 | 环境受限 | 共享 | 2.1.299 · 4565 | `` Fixed sandbox `denyRead` and `allowRead` globs with braces, parentheses or backslashes in a folder's name being read differently by Claude Code's settings checks than by the sandbox `` | 功能与兼容 | Windows · 批量核对 4 · 需实际沙箱后端与含括号、转义字符的目录，核对配置匹配和文件系统执行结果。 [验收](Windows验收/CC-299-2e2916f0bf/验收记录.md) |
| CC-299-bfa343f095 B5451 | 已核对待复现 | 共享 | 2.1.299 · 4498 | `` Fixed `/sandbox` reporting success when its setting could not be saved because the project folder is not writable; it now says nothing changed and why `` | 功能与兼容 | Windows · 批量核对 4 · 需只读的临时项目注入保存失败，核验沙箱界面是否明确告知未生效。 [验收](Windows验收/CC-299-bfa343f095/验收记录.md) |
| CC-299-2b8d9128fa B5445 | 环境受限 | Win+Linux | 2.1.299 · 4492 | `` Fixed sandboxed commands failing on WSL2 with `bwrap: Can't mkdir /mnt/c/Program Files/ClaudeCode` when the sandbox can write to the Windows drive `` | 功能与兼容 | Windows · 批量核对 4 · 缺 WSL2 原生 bwrap 环境和可写 Windows 挂载盘，需核对含空格的安装目录。 [验收](Windows验收/CC-299-2b8d9128fa/验收记录.md) |
| CC-290-5c17dda47c B4981 | 环境受限 | 共享 | 2.1.290 · 5116 | `` Fixed sandboxed commands that pipe a heredoc into another command (`cat <<EOF \| python3`) asking for approval on every run `` | 功能与兼容 | Windows · 批量核对 4 · 需原生沙箱自动审批环境，验证多行输入管道重复运行时是否再次询问。 [验收](Windows验收/CC-290-5c17dda47c/验收记录.md) |
| CC-290-f0fd445a8c B4960 | 已核对待复现 | 共享 | 2.1.290 · 5095 | `` Fixed a deny or ask rule missing a command or path whose name came from a variable set as a prefix on `declare`, `typeset`, `export` or `readonly` `` | 功能与兼容 | Windows · 批量核对 4 · 待在隔离目录用声明前缀变量引用普通文件，比较实际目标与 deny、ask 命中情况。 [验收](Windows验收/CC-290-f0fd445a8c/验收记录.md) |
| CC-290-3a12aa73b0 B4932 | 已核对待复现 | 共享 | 2.1.290 · 5067 | `` Fixed URL allow and deny patterns with a wildcard inside an `xn--` host label matching differently from one process to the next `` | 功能与兼容 | Windows · 批量核对 4 · 现有域名通配测试需补含国际化域名前缀的主机标签，跨进程重复判定。 [验收](Windows验收/CC-290-3a12aa73b0/验收记录.md) |
| CC-290-f132bde5d1 B4930 | 环境受限 | 共享 | 2.1.290 · 5065 | `` Fixed plan mode letting the auto mode classifier approve non-read-only connector tools that carry a server-pushed ask policy `` | 功能与兼容 | Windows · 批量核对 4 · 需支持服务端推送询问策略的连接器和自动分类器，检查计划模式中的写操作。 [验收](Windows验收/CC-290-f132bde5d1/验收记录.md) |
| CC-288-fdf36d83ca B4830 | 已核对待复现 | 共享 | 2.1.288 · 5298 | `` Fixed permission asks that ended unanswered, in `-p` or on an interrupted turn, emitting no `tool_decision` event `` | 功能与兼容 | Windows · 批量核对 4 · 需捕获非交互未答复和主动中断两种请求的本地决策事件，并核对上报次数。 [验收](Windows验收/CC-288-fdf36d83ca/验收记录.md) |
| CC-288-f2c988336f B4825 | 环境受限 | 共享 | 2.1.288 · 5293 | `` Fixed sandboxed heredocs with an unquoted delimiter (`python3 <<EOF`) asking for approval on every run under sandbox auto-allow when the body holds only plain text and simple `$VAR` references `` | 功能与兼容 | Windows · 批量核对 4 · 需原生 Bash 沙箱，测试未加引号的多行输入在常规变量引用下能否复用审批。 [验收](Windows验收/CC-288-f2c988336f/验收记录.md) |
| CC-286-bc8d506d32 B4653 | 已核对待复现 | 共享 | 2.1.286 · 5499 | `` Fixed background jobs showing done while waiting for your approval `` | 功能与兼容 | Windows · 批量核对 4 · 待令后台任务停在审批阶段并查看任务列表，核对批准前后是否正确标记完成。 [验收](Windows验收/CC-286-bc8d506d32/验收记录.md) |
| CC-285-1938fcd8c6 B4509 | 环境受限 | 共享 | 2.1.285 · 5577 | `` Fixed sandbox auto-allow asking for approval on every run of many inline scripts (`python3 -c`, `node -e`) just because they contain `=` `` | 功能与兼容 | Windows · 批量核对 4 · 需启用沙箱自动放行，核对普通内联脚本中的等号是否误触发重复询问。 [验收](Windows验收/CC-285-1938fcd8c6/验收记录.md) |
| CC-283-087b6d794e B4357 | 已核对待复现 | 共享 | 2.1.283 · 5840 | `` Fixed managed `sandbox` settings being ignored entirely when one nested value was invalid; the invalid value now fails closed and the rest of the block still applies `` | 功能与兼容 | Windows · 批量核对 4 · 需把无效嵌套值与有效托管限制组合，检查解析错误是否导致其他配置丢失。 [验收](Windows验收/CC-283-087b6d794e/验收记录.md) |
| CC-281-33f0dad437 B4153 | 已核对待复现 | 共享 | 2.1.281 · 6050 | `` Fixed `1` answering Yes in `/permissions`' delete and remove-directory confirms while the pointer is on No, which let a held `1` remove one workspace directory after another `` | 功能与兼容 | Windows · 批量核对 4 · 需在权限删除提示默认选择否时重复输入数字键，验证目录清单和焦点未误变。 [验收](Windows验收/CC-281-33f0dad437/验收记录.md) |
| CC-268-8e7de9269d B3481 | 环境受限 | 共享 | 2.1.268 · 6905 | `` Fixed policy-helper warnings not printing on headless (`-p`) runs `` | 功能与兼容 | Windows · 批量核对 4 · 缺真实策略助手输出，待在无交互运行中核对标准错误上的策略告警。 [验收](Windows验收/CC-268-8e7de9269d/验收记录.md) |
| CC-265-54ff609ef5 B3352 | 已核对待复现 | 共享 | 2.1.265 · 7033 | `` Fixed syntax-highlighted code in permission prompts and messages sometimes omitting a character after a Ruby `?`, Erlang `$`, or Perl `$` sigil `` | 功能与兼容 | Windows · 批量核对 4 · 需分语言构造包含问号或美元符号的短片段，核对语法高亮前后字符序列。 [验收](Windows验收/CC-265-54ff609ef5/验收记录.md) |
| CC-252-448925bf75 B3067 | 已核对待复现 | 共享 | 2.1.252 · 7375 | `` Fixed "always allow" not saving in a project that has no .claude/settings.local.json yet `` | 功能与兼容 | Windows · 批量核对 4 · 需在尚无本地设置的临时仓库保存允许规则，再启动新会话确认规则仍命中。 [验收](Windows验收/CC-252-448925bf75/验收记录.md) |
| CC-246-97464ee86c B2912 | 环境受限 | 共享 | 2.1.246 · 7607 | `` Fixed the command sandbox's filesystem configuration not respecting `--setting-sources` `` | 功能与兼容 | Windows · 批量核对 4 · 需原生文件沙箱和多个授权来源，核对排除设置来源后生效的文件边界。 [验收](Windows验收/CC-246-97464ee86c/验收记录.md) |
| CC-243-5585f903ef B2803 | 环境受限 | 共享 | 2.1.243 · 7627 | `` Fixed auto mode staying unavailable at startup when a temporary server-side disable was cached and later flag fetches failed `` | 功能与兼容 | Windows · 批量核对 4 · 需可控的服务端禁用缓存及后续拉取失败，核验自动模式入口是否恢复。 [验收](Windows验收/CC-243-5585f903ef/验收记录.md) |
| CC-234-d2f6d54117 B2616 | 环境受限 | 共享 | 2.1.234 · 7879 | `` Fixed: permission previews now relay only to channel servers admitted by the inbound trust gate, and a server's explicit permission-capability opt-out is honored `` | 功能与兼容 | Windows · 批量核对 4 · 需受信任与未获准的频道测试端，核对权限能力退出声明和审批预览的接收者。 [验收](Windows验收/CC-234-d2f6d54117/验收记录.md) |
| CC-207-88ea36aeb3 B1993 | 已核对待复现 | 共享 | 2.1.207 · 8568 | `` Fixed compound commands with `cd` prompting for permission when the only output redirect was to `/dev/null` `` | 功能与兼容 | Windows · 批量核对 4 · 已有重定向和切换目录的独立检查，需验证仅指向空设备的输出重定向是否误询问。 [验收](Windows验收/CC-207-88ea36aeb3/验收记录.md) |
| CC-199-086857896b B1860 | 环境受限 | 共享 | 2.1.199 · 8755 | `` Fixed plan mode not prompting for state-changing browser tool calls; read-only `browser_batch` calls are now correctly auto-allowed `` | 功能与兼容 | Windows · 批量核对 4 · 需支持浏览器批量调用的连接器，待分别验证计划模式下只读与变更调用。 [验收](Windows验收/CC-199-086857896b/验收记录.md) |
| CC-186-01291fddb9 B1697 | 已核对待复现 | 共享 | 2.1.186 · 8935 | `` Fixed `--tools` allowing feature-gated tools to slip through before flags loaded on a cold first launch `` | 功能与兼容 | Windows · 批量核对 4 · 待冷启动时延迟加载特性开关并限制工具列表，核对首个请求实际声明的工具。 [验收](Windows验收/CC-186-01291fddb9/验收记录.md) |
| CC-173-250db965a7 B1551 | 已核对待复现 | Win | 2.1.173 · 9103 | `` Fixed a spurious "sandbox dependencies missing" startup warning on Windows when sandbox was enabled in settings `` | 功能与兼容 | Windows · 批量核对 5 · 需在无可用沙箱依赖的 Windows 主机分别关闭和开启沙箱，检查启动提示条件。 [验收](Windows验收/CC-173-250db965a7/验收记录.md) |
| CC-154-8199eca1a7 B1310 | 已核对待复现 | 共享 | 2.1.154 · 9393 | `` Fixed `rm -rf $HOME` not being blocked as a dangerous path when `HOME` has a trailing slash `` | 功能与兼容 | Windows · 批量核对 5 · 已定位 Windows 危险路径保护，需仅调用权限判定器检查 HOME 末尾带斜杠时的归一结果，不执行删除。 [验收](Windows验收/CC-154-8199eca1a7/验收记录.md) |
| CC-149-3907f6ce49 B1202 | 已核对待复现 | 共享 | 2.1.149 · 9506 | `` Fixed a permission-analysis gap where the parser trusted stale variable-tracking values for `PWD`/`OLDPWD`/`DIRSTACK` across `cd`/`pushd`/`popd` `` | 功能与兼容 | Windows · 批量核对 5 · 需在切换目录和目录栈操作前后核对路径变量的失效时机，检查审批所见的目录。 [验收](Windows验收/CC-149-3907f6ce49/验收记录.md) |
| CC-133-4d2ea9abd4 B846 | 已核对待复现 | Win | 2.1.133 · 9910 | `` Fixed `Edit`/`Write` allow rules scoped to a drive root (`C:\`) or POSIX `/` matching incorrectly and always prompting `` | 功能与兼容 | Windows · 批量核对 5 · 需用盘根和临时子目录两种规则比对读取和编辑权限，不对盘根写入文件。 [验收](Windows验收/CC-133-4d2ea9abd4/验收记录.md) |
| CC-126-d6c31f292c B723 | 环境受限 | 共享 | 2.1.126 · 10039 | `` **Security:** Fixed `allowManagedDomainsOnly` / `allowManagedReadPathsOnly` being ignored when a higher-priority managed-settings source lacked a `sandbox` block `` | 功能与兼容 | Windows · 批量核对 5 · 缺两层管理策略下发，需验证高优先级无沙箱块时低层的只允许托管来源限制仍生效。 [验收](Windows验收/CC-126-d6c31f292c/验收记录.md) |
| CC-119-7130d26db6 B622 | 已核对待复现 | 共享 | 2.1.119 · 10195 | `` Fixed `/plan` and `/plan open` not acting on the existing plan when entering plan mode `` | 功能与兼容 | Windows · 批量核对 5 · 需在会话已有计划文件时执行计划命令和打开命令，核对是否复用同一文件。 [验收](Windows验收/CC-119-7130d26db6/验收记录.md) |
| CC-98-a37013639d B252 | 已核对待复现 | 共享 | 2.1.98 · 10564 | `` Fixed redirects to `/dev/tcp/...` or `/dev/udp/...` not prompting instead of auto-allowing `` | 功能与兼容 | Windows · 批量核对 5 · 需在只做权限判定的用例中核对网络设备重定向是否触发询问，不建立真实网络连接。 [验收](Windows验收/CC-98-a37013639d/验收记录.md) |
| CC-97-7bf7c09896 B205 | 环境受限 | 共享 | 2.1.97 至 2.1.98 · 10621, 10571 | `` Fixed managed-settings allow rules remaining active after an admin removed them, until process restart `` | 功能与兼容 | Windows · 批量核对 5 · 需管理员可撤回的策略来源，检查同一进程策略刷新后旧允许项是否立即失效。 [验收](Windows验收/CC-97-7bf7c09896/验收记录.md) |

<a id="pending-8"></a>
### 配置与项目说明（36）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-cb6bf4c98c B9305 | 已核对待复现 | 共享 | 2.1.340 · 320 | `` Fixed a mistyped `maxEffortLevel` or `forceLoginMethod` in managed settings being ignored without a warning `` | 功能与兼容 | Windows · 批量核对 5 · 需将错误的努力等级和登录方式分别送入托管配置校验，核对诊断字段及默认值。 [验收](Windows验收/CC-340-cb6bf4c98c/验收记录.md) |
| CC-339-cf5642a988 B9192 | 已迁移 | 共享 | 2.1.339 · 395 | `` Fixed numeric environment variables dropping a unit: `64k` now means 64000, and durations like `60s` are ignored instead of read as 60 `` | 功能与兼容 | Windows · 批量核对 10 · 575e2d6e 有界整数支持千位单位，非法时长回退到默认值，六组网关对照通过。 [验收](Windows验收/CC-339-cf5642a988/验收记录.md) |
| CC-335-9560557654 B8786 | 已核对待复现 | 共享 | 2.1.335 · 842 | `` Fixed `/config` not saying so when "Show tips" or "Reduce motion" could not be saved `` | 功能与兼容 | Windows · 批量核对 5 · 需在保存提示和动画开关时注入写入失败，查验页内错误提示与重启后原值。 [验收](Windows验收/CC-335-9560557654/验收记录.md) |
| CC-335-df2d41073f B8779 | 已核对待复现 | 共享 | 2.1.335 · 835 | `` Fixed `/import` destroying an existing `CLAUDE.md` that isn't saved as UTF-8 `` | 功能与兼容 | Windows · 批量核对 5 · 需在临时项目放置非 UTF-8 项目说明，导入后按原始字节比较，保留写入前副本。 [验收](Windows验收/CC-335-df2d41073f/验收记录.md) |
| CC-334-f615c438b8 B8611 | 已核对待复现 | 共享 | 2.1.334 · 987 | `` Fixed settings changes going unnoticed when the file was replaced just as Claude Code began watching it `` | 功能与兼容 | Windows · 批量核对 5 · 待将原子替换安排在初始读取与监听建立之间，验证没有第二次修改也能刷新。 [验收](Windows验收/CC-334-f615c438b8/验收记录.md) |
| CC-331-8da92166b5 B8052 | 部分覆盖 | Win | 2.1.331 · 1682 | `` Windows: Fixed Claude Code refusing to start when managed settings in the registry contain non-ASCII characters such as Japanese (anthropics/claude-code#93280) `` | 功能与兼容 | Codex（Windows） 0768c737、e4a7a71c 修复托管设置解码和桌面加载，模拟 936 通过，真实注册表启动待验。[验收](Windows验收/CC-331-8da92166b5/验收记录.md) |
| CC-329-5d123818ba B7814 | 已核对待复现 | 共享 | 2.1.329 · 1996 | `` Fixed `/config` saying nothing, or "dismissed", after changing many settings `` | 功能与兼容 | Windows · 批量核对 5 · 需在配置菜单一次修改多个字段后退出，核验摘要、已保存字段与关闭原因。 [验收](Windows验收/CC-329-5d123818ba/验收记录.md) |
| CC-327-4cc5b85b88 B7447 | 已核对待复现 | 共享 | 2.1.327 · 2221 | `` Fixed some `--disallowedTools` rules with parentheses in their content `` | 功能与兼容 | Windows · 批量核对 5 · 需在 CLI 解析层输入内容含括号的拒绝规则，检查拆分后的规则集合及实际匹配。 [验收](Windows验收/CC-327-4cc5b85b88/验收记录.md) |
| CC-326-0ad1604bb9 B7247 | 已核对待复现 | 共享 | 2.1.326 · 2564 | `` Fixed Reduce motion and Show tips in `/config` applying only to the current folder `` | 功能与兼容 | Windows · 批量核对 5 · 在两个项目之间切换并重启，核对动画和提示开关保存到用户层还是项目层。 [验收](Windows验收/CC-326-0ad1604bb9/验收记录.md) |
| CC-326-159a9c7425 B7082 | 已核对待复现 | 共享 | 2.1.326 · 2398 | `` Fixed managed settings with certain key names stopping Claude Code from starting or affecting other managed files `` | 功能与兼容 | Windows · 批量核对 5 · 需测试托管配置中与对象内置属性同名的键，核对有效同级项及进程启动结果。 [验收](Windows验收/CC-326-159a9c7425/验收记录.md) |
| CC-325-cbca87110c B6994 | 已核对待复现 | 共享 | 2.1.325 · 2817 | `` Fixed a case where a committed `.claude/settings.local.json` could be treated as the user's own when Claude Code was started in certain subfolders of a repository `` | 功能与兼容 | Windows · 批量核对 5 · 需在嵌套目录启动并同时准备受版本管理和未跟踪的本地设置，对照信任来源。 [验收](Windows验收/CC-325-cbca87110c/验收记录.md) |
| CC-325-569c51e3d2 B6968 | 已核对待复现 | 共享 | 2.1.325 · 2791 | `` Fixed an unrecognized `teammateMode` settings value being ignored without a warning: `claude -p`, the startup warning and `claude doctor` now list it as a skipped entry (still not applied) `` | 功能与兼容 | Windows · 批量核对 5 · 需核对未识别的 teammateMode 值在非交互、启动和 doctor 三个入口是否都有跳过提示。 [验收](Windows验收/CC-325-569c51e3d2/验收记录.md) |
| CC-325-a69da6975d B6954 | 环境受限 | 共享 | 2.1.325 · 2777 | `` Fixed leftover `.oauth_refresh.lock.owner.tmp.*` files piling up in the config directory `` | 功能与兼容 | Windows · 批量核对 5 · 需能触发 OAuth 刷新锁的独立测试身份，核对异常退出后的所有者临时文件。 [验收](Windows验收/CC-325-a69da6975d/验收记录.md) |
| CC-323-fb554960f9 B6784 | 已核对待复现 | 共享 | 2.1.323 · 3012 | `` Fixed `claude doctor` and `/status` saying a linked managed settings file is still read when it could not be read `` | 功能与兼容 | Windows · 批量核对 5 · 需将托管文件换成链接并比对诊断中的来源与实际读取结果。 [验收](Windows验收/CC-323-fb554960f9/验收记录.md) |
| CC-323-30bae2a091 B6759 | 已核对待复现 | 共享 | 2.1.323 · 2987 | `` Fixed managed settings (`managed-settings.json`, `managed-settings.d`) sometimes being missed at start-up while another program was rewriting the file: start-up now reads such a file a second time `` | 功能与兼容 | Windows · 批量核对 5 · 待在加载主文件和配置片段时模拟短暂空内容和原子替换，记录重读次数和最终策略。 [验收](Windows验收/CC-323-30bae2a091/验收记录.md) |
| CC-323-fa88b96851 B6730 | 已核对待复现 | 共享 | 2.1.323 · 2958 | `` Fixed project settings sometimes being read through a symbolic link that leads to a different folder than the one Claude Code checked `` | 功能与兼容 | Windows · 批量核对 5 · 需在路径核验后替换项目目录链接，检查实际加载来源是否仍是获准目录。 [验收](Windows验收/CC-323-fa88b96851/验收记录.md) |
| CC-319-71ff1795dc B6484 | 环境受限 | 共享 | 2.1.319 · 3393 | `` Fixed a case where `CLAUDE_CODE_AUTO_MODE_SERVER=1` in managed settings was ignored behind an LLM gateway when the gateway's URL is set only there and server-managed settings can't be fetched `` | 功能与兼容 | Windows · 批量核对 5 · 缺服务端托管策略与网关组合，待验证仅托管层提供地址且策略拉取失败的启动行为。 [验收](Windows验收/CC-319-71ff1795dc/验收记录.md) |
| CC-319-b76e6bc41c B6445 | 已核对待复现 | 共享 | 2.1.319 · 3354 | `` Fixed a config file left at the legacy name hiding your setup with no warning: Claude Code now says on stderr when a home holds two config files, and which is in use `` | 功能与兼容 | Windows · 批量核对 5 · 需同时放置新旧两份配置并设置不同标志值，核对生效文件与标准错误提示。 [验收](Windows验收/CC-319-b76e6bc41c/验收记录.md) |
| CC-317-0828029924 B6275 | 已核对待复现 | 共享 | 2.1.317 · 3576 | `` Fixed edits to settings files made in the first second or so after launch not taking effect until a settings file changed again `` | 功能与兼容 | Windows · 批量核对 5 · 需启动后首秒内单次写入配置，持续观察到首次工具调用，不能依靠再次保存触发刷新。 [验收](Windows验收/CC-317-0828029924/验收记录.md) |
| CC-299-fd857cdd2a B5526 | 环境受限 | 共享 | 2.1.299 · 4573 | `` Fixed Ultracode not being announced to scheduled tasks and other delivered headless turns when `ultracode` is on in settings `` | 功能与兼容 | Windows · 批量核对 5 · 需开通相应模型功能及定时投递入口，比对普通消息与后台任务的功能提示。 [验收](Windows验收/CC-299-fd857cdd2a/验收记录.md) |
| CC-290-039a85b13b B4965 | 环境受限 | 共享 | 2.1.290 · 5100 | `` Fixed You should know writing its notes in English regardless of the `language` setting `` | 功能与兼容 | Windows · 批量核对 5 · 缺官方自动笔记功能对应的交付入口，需要以非英语会话检查生成结果。 [验收](Windows验收/CC-290-039a85b13b/验收记录.md) |
| CC-288-59b27ece4b B4844 | 环境受限 | 共享 | 2.1.288 · 5312 | `` Fixed Claude leaving out your organization's design systems when starting slides or a design with the Artifact tool on Team and Enterprise plans or machines with managed settings `` | 功能与兼容 | Windows · 批量核对 5 · 缺组织设计系统与授权的演示文稿宿主，需核对团队和托管来源的发现顺序。 [验收](Windows验收/CC-288-59b27ece4b/验收记录.md) |
| CC-284-88d4d5e8d2 B4442 | 环境受限 | 共享 | 2.1.284 · 5738 | `` Fixed typing a message during an automatic usage-limit wait taking the wait out of the "Continue automatically at usage limit" setting's control when that turn hit the limit again `` | 功能与兼容 | Windows · 批量核对 5 · 缺可控的真实配额等待事件，需在等待期间输入并再次触发额度上限。 [验收](Windows验收/CC-284-88d4d5e8d2/验收记录.md) |
| CC-281-b58be14000 B4162 | 部分覆盖 | 共享 | 2.1.281 · 6059 | `` Fixed `/config` exiting when `respectGitignore` or `copyFullResponse` in `~/.claude.json` holds `null` `` | 功能与兼容 | Windows · 批量核对 5 · B4026 的旧配置组合已含 respectGitignore 与 copyFullResponse，修复后空值组可打开，两个字段的独立交互保存待测。 [验收](Windows验收/CC-281-b58be14000/验收记录.md) |
| CC-280-c0205a7c58 B4019 | 已核对待复现 | 共享 | 2.1.280 · 6196 | `` Fixed Tab silently changing the selected setting's value in the `/config` list; it now does nothing there `` | 功能与兼容 | Windows · 批量核对 5 · 需在配置列表记录 Tab 前后的选中值、焦点和配置差异，排除无意修改。 [验收](Windows验收/CC-280-c0205a7c58/验收记录.md) |
| CC-268-7fbb9b1b3d B3522 | 已核对待复现 | 共享 | 2.1.268 · 6962 | `` [Code Review] Fixed reviews ignoring a directory's CLAUDE.md conventions when the PR edited a root file (e.g. README.md) that only shares a name with a file that CLAUDE.md lists `` | 功能与兼容 | Windows · 批量核对 5 · 需构造项目根文件和子目录同名文件，检查代码审查是否只带入实际变更目录的约定。 [验收](Windows验收/CC-268-7fbb9b1b3d/验收记录.md) |
| CC-257-88c1c33c1e B3078 | 已核对待复现 | 共享 | 2.1.257 · 7275 | `` Fixed settings in a `.claude/` folder created after startup not being picked up until restart `` | 功能与兼容 | Windows · 批量核对 5 · 待在初始化时不存在配置目录的项目内创建设置文件，检查当前会话能否即时发现。 [验收](Windows验收/CC-257-88c1c33c1e/验收记录.md) |
| CC-223-5c150fa66d B2411 | 环境受限 | 共享 | 2.1.223 · 8115 | `` Fixed managed settings: server-delivered settings no longer disable the env block of a machine-local `managed-settings.json` or MDM profile; admin env now merges per key `` | 功能与兼容 | Windows · 批量核对 5 · 需服务端与设备策略同时下发不同环境变量，验证按键合并且高优先级仅覆盖冲突键。 [验收](Windows验收/CC-223-5c150fa66d/验收记录.md) |
| CC-211-90169bcfd7 B2101 | 已核对待复现 | 共享 | 2.1.211 · 8446 | `` Fixed a 300ms delay revealing async content (Settings tabs, Stats, diff views, and other loading states) `` | 功能与兼容 | Windows · 批量核对 5 · 需在设置页、统计和差异视图测量内容已可用到实际显示的延迟，单看网络耗时不足。 [验收](Windows验收/CC-211-90169bcfd7/验收记录.md) |
| CC-211-8a14a39706 B2096 | 已核对待复现 | 共享 | 2.1.211 · 8441 | `` Fixed nested `.claude/rules/*.md` files loading even when setting sources exclude project settings `` | 功能与兼容 | Windows · 批量核对 5 · 在关闭项目设置来源后读取子目录文件，检查嵌套规则是否仍随附件进入请求。 [验收](Windows验收/CC-211-8a14a39706/验收记录.md) |
| CC-202-31c7ba6884 B1886 | 环境受限 | 共享 | 2.1.202 · 8694 | `` Fixed transient mTLS handshake failures when settings were re-applied during an in-place client certificate rotation `` | 功能与兼容 | Windows · 批量核对 5 · 需可轮换证书的双向 TLS 测试服务，验证设置重载期间连接与重试结果。 [验收](Windows验收/CC-202-31c7ba6884/验收记录.md) |
| CC-136-e2b3ba25e3 B902 | 已核对待复现 | 共享 | 2.1.136 · 9894 | `` Fixed `/settings` language change being reverted on Escape after confirming `` | 功能与兼容 | Windows · 批量核对 5 · 需确认语言更改后再按 Esc，检查实际保存值和下一次会话使用的语言。 [验收](Windows验收/CC-136-e2b3ba25e3/验收记录.md) |
| CC-119-a03e069bf8 B618 | 已核对待复现 | 共享 | 2.1.119 · 10191 | `` Fixed verbose output setting not persisting after restart `` | 功能与兼容 | Windows · 批量核对 5 · 待分别由菜单和启动参数修改详细输出，重新启动检查两者的持久化范围。 [验收](Windows验收/CC-119-a03e069bf8/验收记录.md) |
| CC-105-1e4f752105 B360 | 已核对待复现 | 共享 | 2.1.105 · 10498 | `` Fixed `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` in one project's settings permanently disabling usage metrics for all projects on the machine `` | 功能与兼容 | Windows · 批量核对 5 · 需同一宿主先进入禁用流量的项目再进入普通项目，比较本地指标开关，不向外发送遥测。 [验收](Windows验收/CC-105-1e4f752105/验收记录.md) |
| CC-94-c4a063f7a0 B187 | 已核对待复现 | 共享 | 2.1.94 · 10682 | `` Fixed `FORCE_HYPERLINK` environment variable being ignored when set via `settings.json` `env` `` | 功能与兼容 | Windows · 批量核对 5 · 需将 FORCE_HYPERLINK 仅写入设置，检测终端能力缓存建立前后的超链接状态。 [验收](Windows验收/CC-94-c4a063f7a0/验收记录.md) |
| CC-141-5e67732fb8 B1000 | 已核对待复现 | 共享 | 2.1.141 · 9734 | `` Fixed `spinnerVerbs` setting not being honored in turn-completion messages `` | 交互呈现 | Windows · 批量核对 5 · 需使用自定义动词完成一轮，核对完成行与运行中动画是否读取同一配置。 [验收](Windows验收/CC-141-5e67732fb8/验收记录.md) |

<a id="pending-9"></a>
### Git 与工作树（77）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-1e6df0ca27 B9451 | 已核对待复现 | 共享 | 2.1.345 · 124 | `` Fixed `/code-review` asking for permission at every read when the branch or commit isn't checked out `` | 功能与兼容 | Windows · 批量核对 5 · 待在目标分支或提交缺失的临时仓库检查代码审查回退时每次读取是否重复询问。 [验收](Windows验收/CC-345-1e6df0ca27/验收记录.md) |
| CC-341-7275eab3e7 B9352 | 已核对待复现 | 共享 | 2.1.341 · 214 | `` Fixed Claude working outside its worktree after you rewind or edit a message in the desktop app `` | 功能与兼容 | Windows · 批量核对 5 · 在桌面撤回或编辑消息后需验证工作目录、下一次文件写入和持久化路径仍属原工作树。 [验收](Windows验收/CC-341-7275eab3e7/验收记录.md) |
| CC-335-a912cf4237 B8767 | 已核对待复现 | 共享 | 2.1.335 · 823 | `` Fixed starting several worktree-isolated agents at once sometimes failing with "failed to read commondir" `` | 功能与兼容 | Windows · 批量核对 5 · 需同一仓库同时启动多个隔离代理，核对登记冲突、Git 锁和失败后的残留目录。 [验收](Windows验收/CC-335-a912cf4237/验收记录.md) |
| CC-334-261f96a538 B8659 | 已核对待复现 | 共享 | 2.1.334 · 1040 | `` Fixed `--tmux` and `--worktree` after `--`, or as another flag's value, being read as flags (anthropics/claude-code#111498) `` | 功能与兼容 | Windows · 批量核对 5 · 启动入口已有双短横线分隔逻辑，仍需将同名参数作为其他选项的值核对解析结果。 [验收](Windows验收/CC-334-261f96a538/验收记录.md) |
| CC-334-b721fac386 B8626 | 环境受限 | Win | 2.1.334 · 1003 | `` Fixed the LSP tool showing results from git-ignored files with non-ASCII names, and wrong paths on Windows for servers that encode the drive colon as `%3A`; ignored files are now left out there too `` | 功能与兼容 | Windows · 批量核对 5 · 缺 CLI 可加载的语言服务插件，需对照中文忽略路径与驱动器冒号编码的返回位置。 [验收](Windows验收/CC-334-b721fac386/验收记录.md) |
| CC-334-82567bfa4d B8598 | 已核对待复现 | 共享 | 2.1.334 · 973 | `` Fixed `--continue` not restoring the permission mode and worktree of a session that held only slash commands `` | 功能与兼容 | Windows · 批量核对 5 · 需在同一会话中切换权限并进入工作树，退出后以 continue 验证两个状态是否都恢复。 [验收](Windows验收/CC-334-82567bfa4d/验收记录.md) |
| CC-334-f54b47d782 B8567 | 已核对待复现 | 共享 | 2.1.334 · 942 | `` Fixed worktrees starting from the wrong branch or local HEAD after Claude moved into another repository, and with `--worktree` in some bare repositories whose default branch isn't `main` `` | 功能与兼容 | Windows · 批量核对 5 · 需从一个仓库切至另一个仓库再创建工作树，另验裸仓库默认分支非 main 的基准提交。 [验收](Windows验收/CC-334-f54b47d782/验收记录.md) |
| CC-333-236e723d07 B8411 | 已核对待复现 | 共享 | 2.1.333 · 1339 | `` Fixed git summaries naming a flag value or punctuation as the merged branch, and reporting a pull request as merged or closed when it already was `` | 功能与兼容 | Windows · 批量核对 5 · 待用含选项值和标点的合并摘要及已结束的 PR 结果检查分支名和重复状态通知。 [验收](Windows验收/CC-333-236e723d07/验收记录.md) |
| CC-333-4b126a8ddb B8357 | 环境受限 | 共享 | 2.1.333 · 1284 | `` Fixed a Code tab session going back to a worktree it had been moved out of after a restart `` | 功能与兼容 | Windows · 批量核对 5 · 需官方 Code 页签的宿主重启与会话迁出场景，检查旧工作树记录是否重新生效。 [验收](Windows验收/CC-333-4b126a8ddb/验收记录.md) |
| CC-332-adc2d8f081 B8166 | 已核对待复现 | 共享 | 2.1.332 · 1510 | `` Fixed CLAUDE.md and rules files being sent to the model a second time, in most cases, after a session moves into a worktree under `.claude/worktrees` with EnterWorktree or is resumed there `` | 功能与兼容 | Windows · 批量核对 5 · 需在进入和恢复工作树后对比说明文件真实路径及同一请求的重复标记数量。 [验收](Windows验收/CC-332-adc2d8f081/验收记录.md) |
| CC-330-a621314b40 B7916 | 环境受限 | 共享 | 2.1.330 · 1823 | `` Fixed Claude sometimes replying to its commit attribution reminder and ending the turn early after the model changed mid-turn; it can still happen where managed settings set the PR attribution line `` | 功能与兼容 | Windows · 批量核对 5 · 需可触发轮中模型切换及受管理 PR 署名的测试会话，核对提醒与最终回复边界。 [验收](Windows验收/CC-330-a621314b40/验收记录.md) |
| CC-327-6246fd5392 B7528 | 部分覆盖 | 共享 | 2.1.327 · 2306 | `` Fixed exit not saying that a worktree was kept `` | 功能与兼容 | Windows · 批量核对 5 · B8656 的终端恢复路径已输出工作树结果，保留选项需独立核对路径、分支和终端末行。 [验收](Windows验收/CC-327-6246fd5392/验收记录.md) |
| CC-326-c1d971497e B7183 | 样本一致 | 共享 | 2.1.326 · 2500 | `` Fixed the worktree exit dialog counting a new folder as one uncommitted file `` | 功能与兼容 | Codex（Windows） ConPTY 官方显示 1 个新目录，Moss 显示 3 个文件，均保留全部文件。[验收](Windows验收/CC-326-c1d971497e/验收记录.md) |
| CC-326-fd8da22fa9 B7182 | 已核对待复现 | 共享 | 2.1.326 · 2499 | `` Fixed `claude --worktree` showing nothing while a slow worktree is set up `` | 功能与兼容 | Windows · 批量核对 5 · 需要延迟 Git 建树的测试样本，分别采集启动至首屏提示的时延和失败后的清理。 [验收](Windows验收/CC-326-fd8da22fa9/验收记录.md) |
| CC-323-25f8f9cca8 B6795 | 已核对待复现 | 共享 | 2.1.323 · 3023 | `` Fixed the tip after a slow worktree creation suggesting a `sparsePaths` list without `.claude`, which left worktrees without your project settings and rules `` | 功能与兼容 | Windows · 批量核对 5 · 需命中慢工作树建议，检查示例稀疏列表能否保留项目设置和规则目录。 [验收](Windows验收/CC-323-25f8f9cca8/验收记录.md) |
| CC-323-c24f55448d B6781 | 环境受限 | 共享 | 2.1.323 · 3009 | `` Fixed the changed-files list of remote sessions leaving out files added with `git add -N` before the first commit `` | 功能与兼容 | Windows · 批量核对 5 · 需远程会话同步服务与仅暂存意向的新增文件，对照本地差异和远程列表。 [验收](Windows验收/CC-323-c24f55448d/验收记录.md) |
| CC-323-2392462853 B6760 | 已核对待复现 | 共享 | 2.1.323 · 2988 | `` Fixed `.claude/settings.local.json` not being ignored globally when the folder became a git repository later, or on a new machine `` | 功能与兼容 | Windows · 批量核对 5 · 需先加载目录再执行 git init，验证本地设置的忽略规则及下一次启动状态。 [验收](Windows验收/CC-323-2392462853/验收记录.md) |
| CC-323-3e9fadc8d7 B6716 | 已核对待复现 | 共享 | 2.1.323 · 2944 | `` Fixed a permission prompt when Claude read the output of its own background command or agent after entering a worktree `` | 功能与兼容 | Windows · 批量核对 5 · 需在后台输出产生后进入工作树，验证读取同一任务文件不会额外请求批准。 [验收](Windows验收/CC-323-3e9fadc8d7/验收记录.md) |
| CC-321-0f662ab342 B6588 | 已迁移 | 共享 | 2.1.321 · 3236 | `` Fixed the git status given to Claude at session start showing the first listed file as staged when its changes were not staged `` | 功能与兼容 | Windows · 批量核对 5 · 7a49e833 保留第一行索引列空格，区分未暂存和已暂存改动。真实请求均已核验。 [验收](Windows验收/CC-321-0f662ab342/验收记录.md) |
| CC-321-5306625c07 B6587 | 已迁移 | 共享 | 2.1.321 · 3235 | `` Fixed the git status given to Claude at session start reading as clean when git status failed; it now reads as unavailable `` | 功能与兼容 | Windows · 批量核对 5 · 7dd8052f 状态失败显示不可用，保留分支和最近提交，损坏索引对照通过。 [验收](Windows验收/CC-321-5306625c07/验收记录.md) |
| CC-314-81f1643ad8 B6133 | 环境受限 | 共享 | 2.1.314 · 3730 | `` Fixed sandbox protections not applying to a worktree entered by `claude -p --resume` or `--continue` `` | 功能与兼容 | Windows · 批量核对 5 · 需真实原生沙箱下的非交互恢复会话，验证恢复的工作树边界生效。 [验收](Windows验收/CC-314-81f1643ad8/验收记录.md) |
| CC-314-e67798a62c B6124 | 已核对待复现 | 共享 | 2.1.314 · 3721 | `` Fixed background diff refreshes briefly taking the repository's index lock, which could make a git command run at the same moment fail with "Unable to create '.git/index.lock': File exists" `` | 功能与兼容 | Windows · 批量核对 5 · 需在后台差异刷新时采集 Git 调用参数和索引锁占用，核对并行写入是否受阻。 [验收](Windows验收/CC-314-e67798a62c/验收记录.md) |
| CC-309-e9dc259006 B5913 | 已核对待复现 | 共享 | 2.1.309 · 3996 | `` Fixed worktrees and branch checkouts that Claude Code creates so they ignore git replace refs, as its other git operations already do `` | 功能与兼容 | Windows · 批量核对 5 · 待在隔离仓库设置替换引用，比较新工作树、分支检出与原始对象的提交身份。 [验收](Windows验收/CC-309-e9dc259006/验收记录.md) |
| CC-309-99b56e135d B5911 | 已核对待复现 | 共享 | 2.1.309 · 3994 | `` Fixed worktree-isolated sessions accepting some locale-prefixed commands the isolation guard should refuse `` | 功能与兼容 | Windows · 批量核对 5 · 待比较带本地化前缀与普通形式的路径判断，仅在临时工作树运行无副作用检查。 [验收](Windows验收/CC-309-99b56e135d/验收记录.md) |
| CC-302-10aeead0b7 B5740 | 环境受限 | 共享 | 2.1.302 · 4270 | `` Fixed worktree isolation refusing to create or resume worktrees under git 2.56 or later when a stray `.git` file points at a directory that doesn't exist `` | 功能与兼容 | Windows · 批量核对 5 · 需 Git 2.56 或更新版本与失效的 gitdir 指针，核对创建及恢复的失败处理。 [验收](Windows验收/CC-302-10aeead0b7/验收记录.md) |
| CC-301-26e1a62a3a B5697 | 已核对待复现 | 共享 | 2.1.301 · 4344 | `` Fixed `/diff` not noticing a conflicted cherry-pick or revert in reftable repositories when one of its git checks timed out or failed `` | 功能与兼容 | Windows · 批量核对 5 · 需在 reftable 冲突仓库注入一次检查失败，核对差异界面对挑选或还原冲突的识别。 [验收](Windows验收/CC-301-26e1a62a3a/验收记录.md) |
| CC-300-4c00b44206 B5620 | 已核对待复现 | 共享 | 2.1.300 · 4400 | `` Fixed `--worktree` failing in a worktree of a bare repository when origin's default branch can't be fetched; the fallback base is now the current checkout's HEAD, not the main repository's `` | 功能与兼容 | Windows · 批量核对 5 · 需裸仓库的已链接工作树模拟拉取默认分支失败，比较回退 HEAD 与当下检出提交。 [验收](Windows验收/CC-300-4c00b44206/验收记录.md) |
| CC-300-6441c14d5c B5617 | 已核对待复现 | 共享 | 2.1.300 · 4397 | `` Fixed the branch showing as ".invalid" and `--worktree` failing to reopen a worktree in repositories using git's reftable ref storage `` | 功能与兼容 | Windows · 批量核对 5 · 需使用 reftable 存储的仓库检查分支显示和现有工作树再次打开。 [验收](Windows验收/CC-300-6441c14d5c/验收记录.md) |
| CC-300-fd12a92728 B5616 | 已核对待复现 | 共享 | 2.1.300 · 4396 | `` Fixed `--worktree` sessions sometimes starting from the wrong commit when a tag or branch was named like a commit ID, and their starting git status naming a branch other than the new worktree's `` | 功能与兼容 | Windows · 批量核对 5 · 需创建同名标签或分支与提交引用对照，核对新工作树的基准及启动状态。 [验收](Windows验收/CC-300-fd12a92728/验收记录.md) |
| CC-299-8afdb2e3ea B5524 | 已核对待复现 | 共享 | 2.1.299 · 4571 | `` Fixed `--worktree` sessions leaving a folder behind in `.git/worktrees` in repositories using git's reftable ref storage `` | 功能与兼容 | Windows · 批量核对 5 · 退出 reftable 工作树后检查实际目录、Git 登记和管理目录三方残留。 [验收](Windows验收/CC-299-8afdb2e3ea/验收记录.md) |
| CC-299-2c4b615e01 B5520 | 已核对待复现 | 共享 | 2.1.299 · 4567 | `` Fixed worktree-isolated sessions accepting some awk programs the isolation guard should refuse `` | 功能与兼容 | Windows · 批量核对 5 · 需隔离工作树的文本处理样本，核对静态分析无法判定的文件目标是否要求授权。 [验收](Windows验收/CC-299-2c4b615e01/验收记录.md) |
| CC-290-ba0286b0e3 B4987 | 环境受限 | 共享 | 2.1.290 · 5122 | `` Fixed a short form of a `git clone` option keeping the sandbox exemption from a git pattern such as `git *` in `sandbox.excludedCommands`; it is now treated like the long form `` | 功能与兼容 | Windows · 批量核对 5 · 需启用原生沙箱排除规则，比较 git clone 长短选项的实际隔离状态。 [验收](Windows验收/CC-290-ba0286b0e3/验收记录.md) |
| CC-287-cc831831c6 B4722 | 已核对待复现 | 共享 | 2.1.287 · 5384 | `` Fixed the commit attribution reminder being delivered inside a tool result after a compaction `` | 功能与兼容 | Windows · 批量核对 5 · 压缩后需检查署名提醒是否混入工具返回正文，核对请求中的消息角色和位置。 [验收](Windows验收/CC-287-cc831831c6/验收记录.md) |
| CC-286-8607cdf02f B4654 | 已核对待复现 | 共享 | 2.1.286 · 5500 | `` Fixed the commit attribution reminder being re-sent inside tool output when a model fallback lasts only one turn `` | 功能与兼容 | Windows · 批量核对 5 · 待切换至备用模型并重放未完成工具块，核对署名提醒投递次数。 [验收](Windows验收/CC-286-8607cdf02f/验收记录.md) |
| CC-285-64b9212797 B4552 | 已核对待复现 | 共享 | 2.1.285 · 5620 | `` Fixed `.claude/settings.local.json` allow rules being held back outside a git repository when git's trace2 output is configured `` | 功能与兼容 | Windows · 批量核对 5 · 需在非仓库工作目录启用 Git 跟踪输出，对照本地设置的信任判断和规则加载。 [验收](Windows验收/CC-285-64b9212797/验收记录.md) |
| CC-285-c08b37f57a B4505 | 环境受限 | 共享 | 2.1.285 · 5573 | `` Fixed SSH passphrase and new-host prompts from worktree and `/teleport` fetches taking over the terminal; these fetches now fail fast instead of asking `` | 功能与兼容 | Windows · 批量核对 5 · 本地 Git 凭据提示有关闭回归。SSH 首次连接与密码短语仍缺隔离服务及交互端。 [验收](Windows验收/CC-285-c08b37f57a/验收记录.md) |
| CC-283-53141bf2f4 B4358 | 已核对待复现 | 共享 | 2.1.283 · 5841 | `` Fixed Claude's edits to its own auto-memory notes being blocked as sensitive-file writes when Claude Code was started in a subdirectory of a git repository `` | 功能与兼容 | Windows · 批量核对 5 · 需从仓库子目录启动，再写入该项目自动记忆路径，核对是否误触敏感文件提醒。 [验收](Windows验收/CC-283-53141bf2f4/验收记录.md) |
| CC-283-2929b10cec B4355 | 环境受限 | 共享 | 2.1.283 · 5838 | `` Fixed worktree checkouts failing certificate verification (for example on Git LFS downloads) when the CA certificate is passed to git as `GIT_CONFIG_COUNT` environment pairs `` | 功能与兼容 | Windows · 批量核对 5 · 需要独立证书的 Git LFS 服务端，测试环境变量传入 CA 时检出是否继承配置。 [验收](Windows验收/CC-283-2929b10cec/验收记录.md) |
| CC-282-4302c2032c B4268 | 已核对待复现 | 共享 | 2.1.282 · 5918 | `` Fixed managed `permissions`, `autoMode`, `worktree` and `attribution` settings being ignored entirely when one nested value was invalid; the rest of the block now still applies `` | 功能与兼容 | Windows · 批量核对 5 · 需分别给四种托管块注入一个无效字段，同时核对同级有效限制是否保留。 [验收](Windows验收/CC-282-4302c2032c/验收记录.md) |
| CC-273-9e572283b2 B3700 | 已核对待复现 | 共享 | 2.1.273 · 6601 | `` Fixed a long-running session recreating a stub `.git/info/exclude` after the repository's `.git` directory was removed or moved away `` | 功能与兼容 | Windows · 批量核对 5 · 需在临时仓库运行期间移走元数据目录，检查忽略文件刷新是否错误重建目录。 [验收](Windows验收/CC-273-9e572283b2/验收记录.md) |
| CC-269-2e46570dff B3548 | 已核对待复现 | 共享 | 2.1.269 · 6791 | `` Fixed the attribution reminder overriding a CLAUDE.md or memory rule against commit and pull request attribution; lines set by managed settings still apply `` | 功能与兼容 | Windows · 批量核对 5 · 待组合项目规则、记忆文件和受管署名，比较模型收到的提示优先级及冲突文本。 [验收](Windows验收/CC-269-2e46570dff/验收记录.md) |
| CC-269-9cd0d68383 B3537 | 已核对待复现 | 共享 | 2.1.269 · 6780 | `` Fixed the git status Claude is told after a compaction: it is now the current status, not the one from the start of the session `` | 功能与兼容 | Windows · 批量核对 5 · 本次只验证启动快照。需在同一会话更改工作区后触发压缩并检查缓存刷新。 [验收](Windows验收/CC-269-9cd0d68383/验收记录.md) |
| CC-265-1d4f1676a2 B3359 | 已核对待复现 | 共享 | 2.1.265 · 7040 | `` Fixed Claude Code's own git status and diff probes running clean filters configured by a nested repository inside the working tree `` | 功能与兼容 | Windows · 批量核对 5 · 需用只写临时计数文件的本地过滤器，验证嵌套仓库状态和差异探测不会触发额外调用。 [验收](Windows验收/CC-265-1d4f1676a2/验收记录.md) |
| CC-260-fdadc5a589 B3249 | 已核对待复现 | 共享 | 2.1.260 · 7190 | `` Fixed `owner/repo#123` issue references in rendered output linking to github.com when working in a GitLab repository; they now link to the gitlab.com issue `` | 功能与兼容 | Windows · 批量核对 5 · 需模拟 GitLab 远端后渲染项目问题编号，检查生成的主机和路径，不访问外部服务。 [验收](Windows验收/CC-260-fdadc5a589/验收记录.md) |
| CC-259-55b6261e94 B3197 | 已核对待复现 | 共享 | 2.1.259 · 7243 | `` Fixed repository detection dropping a known repo identity after a transient git probe failure `` | 功能与兼容 | Windows · 批量核对 5 · 需先获得仓库身份后模拟一次瞬时读取错误，核验缓存和后续远端识别。 [验收](Windows验收/CC-259-55b6261e94/验收记录.md) |
| CC-251-7ee369d739 B3026 | 环境受限 | 共享 | 2.1.251 · 7412 | `` Fixed `--worktree --tmux` with a merge-request number on a gitlab.com origin trying a doomed GitHub-style fetch first instead of fetching the GitLab ref directly `` | 功能与兼容 | Windows · 批量核对 5 · 需支持 tmux 和 GitLab 合并请求引用的宿主环境，采集首次拉取的目标。 [验收](Windows验收/CC-251-7ee369d739/验收记录.md) |
| CC-246-8feba7c664 B2867 | 已核对待复现 | 共享 | 2.1.246 · 7562 | `` Fixed the background retention sweep removing git worktrees under `.claude/worktrees/` that you created yourself when an old background-session record pointed at them `` | 功能与兼容 | Windows · 批量核对 5 · 需用历史后台会话记录引用手工工作树，在隔离仓库验证清理只回收自动创建的工作树。 [验收](Windows验收/CC-246-8feba7c664/验收记录.md) |
| CC-239-021333903a B2750 | 已核对待复现 | 共享 | 2.1.239 · 7704 | `` Fixed `/resume` in all-projects mode telling you to `cd` into a deleted directory (e.g. a removed worktree); such sessions now resume in the current directory `` | 功能与兼容 | Windows · 批量核对 5 · 需从全项目恢复入口打开目录已删除的会话，核验实际回退目录和继续提示。 [验收](Windows验收/CC-239-021333903a/验收记录.md) |
| CC-234-d6953adad2 B2601 | 已核对待复现 | 共享 | 2.1.234 · 7864 | `` Fixed repository detection mis-reading the host of git remotes with unusual userinfo, producing links and repo-specific behavior for the wrong host `` | 功能与兼容 | Windows · 批量核对 5 · 需用不含真实凭据的合成远端地址，验证用户信息及特殊字符不会改变解析主机。 [验收](Windows验收/CC-234-d6953adad2/验收记录.md) |
| CC-232-88d58ee132 B2535 | 已核对待复现 | 共享 | 2.1.232 · 7944 | `` Fixed nested git repositories inheriting trust from a parent directory; each repository now requires its own trust confirmation `` | 功能与兼容 | Windows · 批量核对 5 · 待在相互嵌套的两个仓库分别切换信任，验证父目录同意不会传递到新仓库。 [验收](Windows验收/CC-232-88d58ee132/验收记录.md) |
| CC-216-1c3a2b850c B2229 | 已核对待复现 | 共享 | 2.1.216 · 8294 | `` Fixed worktree sessions landing in another project's leftover worktree when the working directory did not match the selected project `` | 功能与兼容 | Windows · 批量核对 5 · 需准备同名不同项目的工作树残留，验证项目选择与进程当前目录不一致时的归属。 [验收](Windows验收/CC-216-1c3a2b850c/验收记录.md) |
| CC-207-77b43228db B1995 | 已核对待复现 | 共享 | 2.1.207 · 8570 | `` Fixed `extensions.worktreeConfig` being left in the repo's `.git/config` (breaking go-git tools like `tea`) after the last `worktree.sparsePaths` worktree was removed `` | 功能与兼容 | Windows · 批量核对 5 · 待删除最后一个稀疏工作树后对照仓库原始配置，检查原有扩展配置和新残留。 [验收](Windows验收/CC-207-77b43228db/验收记录.md) |
| CC-203-76a7683316 B1911 | 已核对待复现 | 共享 | 2.1.203 · 8661 | `` Fixed worktree creation rejecting nested repositories in multi-repo workspaces, leaving background sessions unable to isolate and edit `` | 功能与兼容 | Windows · 批量核对 5 · 需在多仓库工作区启动嵌套仓库的后台隔离任务，验证实际检出目录和编辑范围。 [验收](Windows验收/CC-203-76a7683316/验收记录.md) |
| CC-181-220e8a744a B1647 | 已核对待复现 | Win | 2.1.181 · 9002 | `` Fixed ExitWorktree refusing to remove a clean worktree with "Could not verify worktree state" when bare `git` cannot be resolved on Windows `` | 功能与兼容 | Windows · 批量核对 5 · 需通过仅提供托管 Git 路径的临时环境验证 ExitWorktree 在 PATH 不含 git 时能否清理。 [验收](Windows验收/CC-181-220e8a744a/验收记录.md) |
| CC-176-8a51fc5db1 B1577 | 已核对待复现 | 共享 | 2.1.176 · 9068 | `` Fixed `/cd` and worktree moves leaving the session reporting the previous directory's git branch `` | 功能与兼容 | Windows · 批量核对 5 · 需跨不同仓库切换当前目录和工作树，比较监听缓存与后续状态快照。 [验收](Windows验收/CC-176-8a51fc5db1/验收记录.md) |
| CC-174-777c56dc96 B1559 | 已核对待复现 | 共享 | 2.1.174 · 9093 | `` Fixed git commit co-author attribution showing an incorrect model name for some models `` | 功能与兼容 | Windows · 批量核对 5 · 需比较署名中的模型显示名与当前实际响应模型，包含降级和别名路径。 [验收](Windows验收/CC-174-777c56dc96/验收记录.md) |
| CC-157-4082cf4b60 B1351 | 环境受限 | 共享 | 2.1.157 · 9349 | `` Fixed `--worktree` and `--worktree --tmux` returning to the canonical repo root instead of the current linked worktree `` | 功能与兼容 | Windows · 批量核对 5 · 需链接工作树和 tmux 宿主，核对退出后返回实际启动目录而非规范仓库根目录。 [验收](Windows验收/CC-157-4082cf4b60/验收记录.md) |
| CC-153-323645fff6 B1274 | 已核对待复现 | 共享 | 2.1.153 · 9440 | `` Fixed `Agent` tool with `subagent_type: 'claude'` running in an undocumented temporary worktree, which could silently discard outputs written to gitignored paths `` | 功能与兼容 | Windows · 批量核对 5 · 需在隔离代理中写入可丢弃的忽略文件，核对代理类型、工作树创建及结果保留。 [验收](Windows验收/CC-153-323645fff6/验收记录.md) |
| CC-147-dc5c815578 B1179 | 部分覆盖 | Win | 2.1.147 · 9550 | `` Fixed: on Windows, removing a background-job worktree no longer follows NTFS junctions into the main repo `` | 功能与兼容 | Windows · 批量核对 6 · 后台代理与普通会话都已实测，清理目录联接后外部目标文件仍在。独立后台作业的调度流程仍待验。 [验收](Windows验收/CC-147-dc5c815578/验收记录.md) |
| CC-144-01ecbdaf2c B1103 | 已核对待复现 | 共享 | 2.1.144 · 9603 | `` Fixed `/branch` failing with "No conversation to branch" after entering a worktree or in some background sessions `` | 功能与兼容 | Windows · 批量核对 6 · 需进入工作树后在当前会话和后台会话中分别分叉，核对父会话消息来源和新分支首条消息。 [验收](Windows验收/CC-144-01ecbdaf2c/验收记录.md) |
| CC-136-7b93355b7a B886 | 已核对待复现 | 共享 | 2.1.136 · 9878 | `` Fixed Esc not dismissing dialogs in `/install-github-app`, `/desktop`, `/resume`, and `/web-setup` `` | 功能与兼容 | Windows · 批量核对 6 · 需逐个进入安装、桌面、恢复及网页设置弹窗，记录 Esc 是否只退回上一级。 [验收](Windows验收/CC-136-7b93355b7a/验收记录.md) |
| CC-136-63581448a4 B869 | 已核对待复现 | 共享 | 2.1.136 · 9861 | `` Fixed worktree exit dialog warning about uncommitted files in the wrong directory after worktree removal `` | 功能与兼容 | Windows · 批量核对 6 · 需在工作树与原目录放不同改动标记，核对清理后警告显示的实际目录。 [验收](Windows验收/CC-136-63581448a4/验收记录.md) |
| CC-119-72c12e890f B629 | 已核对待复现 | 共享 | 2.1.119 · 10203 | `` Fixed PR not linked to session when working in a git worktree `` | 功能与兼容 | Windows · 批量核对 6 · 需离线回放工作树中创建 PR 的输出，检查记录关联到工作树会话还是主仓库会话。 [验收](Windows验收/CC-119-72c12e890f/验收记录.md) |
| CC-119-1fd06cafc4 B627 | 已核对待复现 | 共享 | 2.1.119 · 10201 | `` Fixed spurious "GitHub API rate limit exceeded" hints when `gh` output contained PR titles mentioning "rate limit" `` | 功能与兼容 | Windows · 批量核对 6 · 需在成功返回的 PR 标题内加入 rate limit 文本，对照真正的 API 限额错误与提示。 [验收](Windows验收/CC-119-1fd06cafc4/验收记录.md) |
| CC-119-9f56fb3fba B625 | 已核对待复现 | 共享 | 2.1.119 · 10198 | `` Fixed Agent tool with `isolation: "worktree"` reusing stale worktrees from prior sessions `` | 功能与兼容 | Windows · 批量核对 6 · 待准备同名代理的遗留工作树，比较新会话的路径、分支和实际起点。 [验收](Windows验收/CC-119-9f56fb3fba/验收记录.md) |
| CC-113-5cf0c0d4fb B477 | 已核对待复现 | 共享 | 2.1.113 · 10330 | `` Fixed `/copy` "Full response" not aligning markdown table columns for pasting into GitHub, Notion, or Slack `` | 功能与兼容 | Windows · 批量核对 6 · 本地终端表格行数已限制，复制整段回复仍需对齐空格和多字节内容的剪贴板检查。 [验收](Windows验收/CC-113-5cf0c0d4fb/验收记录.md) |
| CC-105-58b244157a B345 | 已核对待复现 | 共享 | 2.1.105 · 10483 | `` Fixed duplicate "Creating worktree" text in EnterWorktree/ExitWorktree tool display `` | 功能与兼容 | Windows · 批量核对 6 · 待对进入和退出分别采集首次工具行及完成行，核对重复创建提示出现次数。 [验收](Windows验收/CC-105-58b244157a/验收记录.md) |
| CC-101-7b3fdee4ad B306 | 已核对待复现 | 共享 | 2.1.101 · 10530 | `` Fixed sub-agents running in isolated worktrees being denied Read/Edit access to files inside their own worktree `` | 功能与兼容 | Windows · 批量核对 6 · 需在代理隔离工作树内外分别读取和编辑临时文件，验证代理实际工作目录与授权根一致。 [验收](Windows验收/CC-101-7b3fdee4ad/验收记录.md) |
| CC-101-07c008e3cb B304 | 已核对待复现 | 共享 | 2.1.101 · 10528 | `` Fixed `claude -w <name>` failing with "already exists" after a previous session's worktree cleanup left a stale directory `` | 功能与兼容 | Windows · 批量核对 6 · 需在 Git 已注销而目录残留的条件下重新打开同名工作树，并检查原有文件保留。 [验收](Windows验收/CC-101-07c008e3cb/验收记录.md) |
| CC-335-2a3d62c9ff B8791 | 已迁移 | 共享 | 2.1.335 · 847 | `` Fixed terminal color codes in the git status Claude sees at the start of a conversation when git's `color.ui` is set to `always` `` | 交互呈现 | Windows · 批量核对 6 · c34fdbab 关闭模型上下文两次 Git 查询的颜色，强制配色下状态列和最近提交均为纯文本。 [验收](Windows验收/CC-335-2a3d62c9ff/验收记录.md) |
| CC-323-eda9df5a5e B6837 | 样本一致 | Win | 2.1.323 · 3065 | `` Windows: Fixed Claude Code running a `.cmd` or `.bat` wrapper found beside a program's `.exe` in the same PATH folder (a `git.cmd` next to `git.exe`, say); it now runs the `.exe`, as `cmd.exe` would `` | 交互呈现 | Codex（Windows） 同目录默认选 git.exe，显式将 CMD 置前时按顺序选脚本。工作树与进程标记已验。[验收](Windows验收/CC-323-eda9df5a5e/验收记录.md) |
| CC-311-33136da209 B5998 | 已核对待复现 | 共享 | 2.1.311 · 3873 | `` Fixed the @ file picker ignoring `.ignore`/`.rgignore` negation rules that re-include git-ignored files `` | 交互呈现 | Windows · 批量核对 6 · 需比较同一文件被 Git 忽略、被 ignore 否定、被 rgignore 否定三种情况下的候选。 [验收](Windows验收/CC-311-33136da209/验收记录.md) |
| CC-309-e94756e052 B5942 | 已核对待复现 | 共享 | 2.1.309 · 4025 | `` Fixed Claude notifying unrelated GitHub users by writing role names and placeholders as mentions in PRs, issues and comments `` | 交互呈现 | Windows · 批量核对 6 · 需在本地生成但不发布 PR 和评论正文，核对角色名是否会被格式化成真实用户提及。 [验收](Windows验收/CC-309-e94756e052/验收记录.md) |
| CC-202-c7462db13c B1894 | 已核对待复现 | 共享 | 2.1.202 · 8702 | `` Fixed resuming a session by name, or opening the resume picker, taking minutes and using a large amount of memory in repositories with many git worktrees `` | 交互呈现 | Windows · 批量核对 6 · 待准备多工作树与分散历史记录，分别测按名称恢复和打开选择器的最大内存与耗时。 [验收](Windows验收/CC-202-c7462db13c/验收记录.md) |
| CC-161-71bf1a2aec B1406 | 已核对待复现 | 共享 | 2.1.161 · 9280 | `` Fixed `--resume` picker not showing sessions from the current directory when it isn't a git worktree (e.g., jj workspaces) `` | 交互呈现 | Windows · 批量核对 6 · 非 Git 目录的会话需与同名仓库会话分开，核对选择器按当前目录筛选的文件列表。 [验收](Windows验收/CC-161-71bf1a2aec/验收记录.md) |
| CC-136-44e2004b79 B870 | 已核对待复现 | 共享 | 2.1.136 · 9862 | `` Fixed `@` file picker not matching files created mid-session in small non-git directories `` | 交互呈现 | Windows · 批量核对 6 · 待在非仓库中首次打开候选后新建文件，检查再次输入相同前缀是否命中新文件。 [验收](Windows验收/CC-136-44e2004b79/验收记录.md) |
| CC-101-a67f1ab652 B310 | 已核对待复现 | Win | 2.1.101 · 10534 | `` Fixed several `/resume` picker issues: narrow default view hiding sessions from other projects, unreachable preview on Windows Terminal, incorrect cwd in worktrees, session-not-found errors not surfacing in stderr, terminal title not being set, and resume hint overlapping the prompt input `` | 交互呈现 | Windows · 批量核对 6 · 需组合窄窗口预览、失效会话、工作树目录和终端标题，逐一核对选择器表现。 [验收](Windows验收/CC-101-a67f1ab652/验收记录.md) |

<a id="pending-10"></a>
### 钩子（62）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-333-e3cdbea5c2 [B8430](第二百六十七批验收/验收记录.md) | 已核对待复现 | 共享 | 2.1.333 · 1358 | `` Fixed an SDK host's settings save overwriting a fresh edit of the same settings file when the host's own ConfigChange hook allowed that edit `` | 等待授权期间外部修改样本双方均保留，未命中 SDK 自身 ConfigChange 钩子允许编辑的场景，须另验。 无产品变更 | Windows · 批量核对 10 · 第 267 批已有等待授权时外部修改的对照，尚需由同一 SDK 宿主的 ConfigChange 钩子批准修改后再保存。 [验收](Windows验收/CC-333-e3cdbea5c2/验收记录.md) |
| CC-340-1f218749a0 B9294 | 已核对待复现 | 共享 | 2.1.340 · 309 | `` Fixed HTTP hooks at `localhost` being refused on some computers, and SessionStart hooks' output not reaching Claude after you edit an earlier message in the desktop app `` | 功能与兼容 | Windows · 批量核对 6 · 本地 HTTP 传输与桌面编辑后 SessionStart 上下文是两条路径，待测回环地址解析及编辑重放。 [验收](Windows验收/CC-340-1f218749a0/验收记录.md) |
| CC-340-3836d88a5d B9292 | 环境受限 | 共享 | 2.1.340 · 307 | `` Fixed auto mode refusing many actions that one of your hooks had changed `` | 功能与兼容 | Windows · 批量核对 6 · 缺可用的自动分类器入口。应检查钩子改写参数后分类器读到的有效输入。 [验收](Windows验收/CC-340-3836d88a5d/验收记录.md) |
| CC-339-ed53009f42 B9200 | 已核对待复现 | 共享 | 2.1.339 · 403 | `` Fixed Stop hooks receiving an earlier turn's reply in `last_assistant_message` when a turn ended with no text `` | 功能与兼容 | Windows · 批量核对 6 · 需连续两轮让第二轮无助手正文，检查 Stop 输入是否误带上一轮的最后回复。 [验收](Windows验收/CC-339-ed53009f42/验收记录.md) |
| CC-334-220d7f6b96 B8644 | 已核对待复现 | 共享 | 2.1.334 · 1022 | `` Fixed `CwdChanged` and `FileChanged` hooks: `watchPaths` from HTTP hooks being ignored, and a slower hook from an earlier `cd` replacing the paths of a later one `` | 功能与兼容 | Windows · 批量核对 6 · 需让两个目录变更的 HTTP 钩子逆序完成，核验最终监听路径只包含最新结果。 [验收](Windows验收/CC-334-220d7f6b96/验收记录.md) |
| CC-334-25014261b3 B8631 | 环境受限 | 共享 | 2.1.334 · 1008 | `` Fixed `/hooks` showing no hooks for an event whose plugin hooks have a matcher it does not take `` | 功能与兼容 | Windows · 批量核对 6 · 缺可加载官方插件钩子的真实宿主。核对不支持匹配器的事件是否仍展示已配置钩子。 [验收](Windows验收/CC-334-25014261b3/验收记录.md) |
| CC-334-cbfbe3f2ca B8621 | 已核对待复现 | 共享 | 2.1.334 · 997 | `` Fixed the reason being left out when an Agent SDK `PreCompact` callback hook blocks a compaction `` | 功能与兼容 | Windows · 批量核对 6 · 待用 SDK 回调阻断压缩，核对回调返回原因是否完整进入工具结果和终端。 [验收](Windows验收/CC-334-cbfbe3f2ca/验收记录.md) |
| CC-333-eab165cbf1 B8372 | 已核对待复现 | 共享 | 2.1.333 · 1299 | `` Fixed high CPU use from file watching: an idle session when files could not be looked at, and `FileChanged` hooks on a folder created after startup or a missing path in a busy folder `` | 功能与兼容 | Windows · 批量核对 6 · 需在目录不可访问、监视目标尚不存在和空闲三类场景记录轮询次数与 CPU 使用。 [验收](Windows验收/CC-333-eab165cbf1/验收记录.md) |
| CC-333-d370cfc8f8 B8370 | 已核对待复现 | 共享 | 2.1.333 · 1297 | `` Fixed `FileChanged` hooks firing for only one file when several watched files in the same folder did not exist at startup `` | 功能与兼容 | Windows · 批量核对 6 · 同目录下多个目标均不存在时，待依次创建它们并核验每个目标独立的回调。 [验收](Windows验收/CC-333-d370cfc8f8/验收记录.md) |
| CC-331-e09c514ea4 B8044 | 已核对待复现 | 共享 | 2.1.331 · 1674 | `` Fixed PermissionRequest hooks not saving `Skill(name:*)` allow rules outside local settings `` | 功能与兼容 | Windows · 批量核对 6 · 需将技能前缀授权写入用户设置，再检查重启后的来源及生效范围。 [验收](Windows验收/CC-331-e09c514ea4/验收记录.md) |
| CC-331-e56dbaff45 B8024 | 已核对待复现 | 共享 | 2.1.331 · 1653 | `` Fixed one-line tool results cut with no ellipsis in narrow windows, Markdown stars in the Auto mode tab of /permissions, and a hook's reason to stop a forked skill showing twice `` | 功能与兼容 | Windows · 批量核对 6 · 需结合窄终端单行截短、自动模式文案、独立技能停止理由三组画面逐项确认。 [验收](Windows验收/CC-331-e56dbaff45/验收记录.md) |
| CC-330-fd69ea00c0 B7929 | 已核对待复现 | 共享 | 2.1.330 · 1838 | `` Fixed Edit refusing some valid hook commands in Claude settings files `` | 功能与兼容 | Windows · 批量核对 6 · 需通过 Edit 修改临时设置文件中的合法钩子命令，比对校验错误和最终文件内容。 [验收](Windows验收/CC-330-fd69ea00c0/验收记录.md) |
| CC-328-1d54efa067 B7683 | 已核对待复现 | 共享 | 2.1.328 · 2142 | `` Fixed agent hooks running past their timeout while compacting after a request was refused as too large `` | 功能与兼容 | Windows · 批量核对 6 · 需让请求超限后触发代理压缩，检查耗时是否仍受调用方原始超时约束。 [验收](Windows验收/CC-328-1d54efa067/验收记录.md) |
| CC-327-255e84a45c B7529 | 已核对待复现 | 共享 | 2.1.327 · 2307 | `` Fixed `/hooks` help naming input fields that do not exist `` | 功能与兼容 | Windows · 批量核对 6 · 待对照事件输入结构和帮助字段清单，特别检查可选字段和无该字段的事件。 [验收](Windows验收/CC-327-255e84a45c/验收记录.md) |
| CC-327-fbeb75b5ed B7513 | 已核对待复现 | 共享 | 2.1.327 · 2291 | `` Fixed `/hooks` leaving out hooks given by `--settings` `` | 功能与兼容 | Windows · 批量核对 6 · 需仅通过启动参数传入钩子配置，检查菜单中事件、来源和条目数。 [验收](Windows验收/CC-327-fbeb75b5ed/验收记录.md) |
| CC-327-de2610696b B7493 | 已核对待复现 | 共享 | 2.1.327 · 2271 | `` Fixed focus view keeping a finished reply hidden while a Stop hook was running `` | 功能与兼容 | Windows · 批量核对 6 · 需焦点视图下让 Stop 延迟结束，记录末条回复在钩子结束前是否已可见。 [验收](Windows验收/CC-327-de2610696b/验收记录.md) |
| CC-327-57d5612e94 B7492 | 已核对待复现 | 共享 | 2.1.327 · 2270 | `` Fixed a Stop hook that failed to run being shown as having reported a problem `` | 功能与兼容 | Windows · 批量核对 6 · 需对照命令未能启动与已启动并返回阻断两种故障，检查提示是否区分执行失败和业务拒绝。 [验收](Windows验收/CC-327-57d5612e94/验收记录.md) |
| CC-327-a3cc0397a7 B7491 | 已核对待复现 | 共享 | 2.1.327 · 2269 | `` Fixed failing hooks showing nothing: SubagentStop in background agents, SessionEnd at `/clear` and `/resume`, and CwdChanged and FileChanged in fullscreen `` | 功能与兼容 | Windows · 批量核对 6 · 待在后台代理结束、清空、恢复及全屏目录监听中分别引入可识别错误，核验终端接收位置。 [验收](Windows验收/CC-327-a3cc0397a7/验收记录.md) |
| CC-323-3fdfc0d4a0 B6779 | 已核对待复现 | 共享 | 2.1.323 · 3007 | `` Fixed `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` re-running a turn that a hook's `continue: false` had stopped `` | 功能与兼容 | Windows · 批量核对 6 · 需在中断恢复开启时让钩子明确停止，重启后观察是否再次执行原任务。 [验收](Windows验收/CC-323-3fdfc0d4a0/验收记录.md) |
| CC-323-e100e2493c B6752 | 已核对待复现 | 共享 | 2.1.323 · 2980 | `` Fixed a Stop pressed right after sending a message showing as an error in remote and SDK sessions while a `UserPromptSubmit` or plugin prompt hook was still running `` | 功能与兼容 | Windows · 批量核对 6 · 待模拟提交钩子尚未完成就中止，分别核对远程与 SDK 的取消事件及错误文本。 [验收](Windows验收/CC-323-e100e2493c/验收记录.md) |
| CC-321-6fbcc16579 B6606 | 环境受限 | 共享 | 2.1.321 · 3254 | `` Fixed remote sessions giving no reply after a restart when a `UserPromptSubmit` hook blocked a replayed permission answer; these hooks no longer run on that replay `` | 功能与兼容 | Windows · 批量核对 6 · 需远程宿主重启和待答审批重放，记录提交钩子是否错误拦截已有答复。 [验收](Windows验收/CC-321-6fbcc16579/验收记录.md) |
| CC-321-1d91d8a223 B6569 | 已核对待复现 | 共享 | 2.1.321 · 3217 | `` Fixed apps that embed Claude Code getting their own PreToolUse hook's `ask` reason instead of another hook's when both asked `` | 功能与兼容 | Windows · 批量核对 6 · 需嵌入方与用户钩子同时要求确认，分别检查最终理由和来源。 [验收](Windows验收/CC-321-1d91d8a223/验收记录.md) |
| CC-309-1d8c00a3ff B5916 | 已核对待复现 | 共享 | 2.1.309 · 3999 | `` Fixed ctrl+enter (send now) only queuing a message when pressed before the response had started, and restarting a prompt's hooks while leaving the message queued when pressed while those hooks were running `` | 功能与兼容 | Windows · 批量核对 6 · 待在首个响应块之前和提示钩子运行中各触发立即发送，比较队列与钩子计数。 [验收](Windows验收/CC-309-1d8c00a3ff/验收记录.md) |
| CC-304-68c6d55969 B5796 | 已核对待复现 | 共享 | 2.1.304 · 4203 | `` Fixed a skill's `once` hook also removing another skill's identical hook after it ran `` | 功能与兼容 | Windows · 批量核对 6 · 需两个技能注册相同一次性命令，触发其中一个后核验另一技能的注册仍存在。 [验收](Windows验收/CC-304-68c6d55969/验收记录.md) |
| CC-304-754888aeb1 B5791 | 已核对待复现 | 共享 | 2.1.304 · 4198 | `` Fixed a PreToolUse hook's deny reason being replaced by a timeout error when an Agent SDK callback hook on the same tool call timed out `` | 功能与兼容 | Windows · 批量核对 6 · 需并发设置明确拒绝和延迟超时两个回调，对照最终拒绝理由与工具执行状态。 [验收](Windows验收/CC-304-754888aeb1/验收记录.md) |
| CC-301-053468c704 B5696 | 已核对待复现 | 共享 | 2.1.301 · 4343 | `` Fixed the permission prompt for a plugin or skill hook's `ask` decision not showing which plugin or skill the hook comes from `` | 功能与兼容 | Windows · 批量核对 6 · 需用同一理由分别触发技能与插件审批，检查界面是否能区分来源。 [验收](Windows验收/CC-301-053468c704/验收记录.md) |
| CC-301-479061cff2 B5684 | 环境受限 | 共享 | 2.1.301 · 4330 | `` Fixed switching to a model whose name contains `application-inference-profile` running your `awsAuthRefresh` command and delaying model-switch hooks when the provider is not Bedrock `` | 功能与兼容 | Windows · 批量核对 6 · 缺受控的模型切换和云端刷新宿主。需验证仅模型名称包含特定片段时是否误启动刷新。 [验收](Windows验收/CC-301-479061cff2/验收记录.md) |
| CC-300-711c6d6d0a B5598 | 已核对待复现 | 共享 | 2.1.300 · 4378 | `` Fixed SessionEnd hooks sometimes not running when you exit while a background command is still running `` | 功能与兼容 | Windows · 批量核对 6 · 待在后台命令运行时退出，核对结束钩子的实际调用次数及文件标记。 [验收](Windows验收/CC-300-711c6d6d0a/验收记录.md) |
| CC-296-d735e8db88 B5376 | 已核对待复现 | 共享 | 2.1.296 · 4685 | `` Fixed a prompt sent while SessionStart hooks were still running vanishing when `←` moved the session to the background; it is still not sent, but `↑` now brings it back `` | 功能与兼容 | Windows · 批量核对 6 · 需在启动钩子运行时发送并转入后台，检查召回历史是否仍保留未送出的原始文本。 [验收](Windows验收/CC-296-d735e8db88/验收记录.md) |
| CC-296-26d1f08e3f B5362 | 已核对待复现 | 共享 | 2.1.296 · 4670 | `` Fixed Esc or an interrupt during a `UserPromptSubmit` hook or a mod's `prompt.submit` hook ending headless sessions, clearing the typed prompt, or letting the unchecked prompt through `` | 功能与兼容 | Windows · 批量核对 6 · 需用非交互流和终端分别中断提交钩子，核对会话存活、输入恢复和未审查消息未发送。 [验收](Windows验收/CC-296-26d1f08e3f/验收记录.md) |
| CC-296-f5b092d7d2 B5350 | 环境受限 | 共享 | 2.1.296 · 4658 | `` Fixed managed-settings `PreToolUse` hooks that deny a tool call with `"continue": false`, and managed `prompt` hooks that block one, refusing the call but not ending the turn `` | 功能与兼容 | Windows · 批量核对 6 · 缺托管命令及提示钩子的组合来源，需核对同时拒绝和停止时是否结束当前轮。 [验收](Windows验收/CC-296-f5b092d7d2/验收记录.md) |
| CC-295-ce3333a1cf B5344 | 环境受限 | 共享 | 2.1.295 · 4876 | `` Fixed web searches and `agent` hook evaluations taking much longer at `xhigh` and `max` effort `` | 功能与兼容 | Windows · 批量核对 6 · 需支持最高两种努力等级的模型和独立搜索请求，比较钩子评估与主任务的实际预算。 [验收](Windows验收/CC-295-ce3333a1cf/验收记录.md) |
| CC-295-e0ecb8c06a B5284 | 已核对待复现 | 共享 | 2.1.295 · 4803 | `` Fixed an async SessionStart hook's unchanged context being added to the conversation again on every resume `` | 功能与兼容 | Windows · 批量核对 6 · 已有异步多行结果去重回归。尚需连续恢复同一会话，核对启动上下文的重复注入。 [验收](Windows验收/CC-295-e0ecb8c06a/验收记录.md) |
| CC-294-7870de6eeb B5214 | 已核对待复现 | 共享 | 2.1.294 · 4880 | `` Fixed `prompt` and `agent` hooks written as instructions (such as "Block commands that...") allowing what they should block `` | 功能与兼容 | Windows · 批量核对 6 · 需用相同条件分别驱动 prompt 和 agent 钩子，确认祈使句中的拦截条件是否被正确解释。 [验收](Windows验收/CC-294-7870de6eeb/验收记录.md) |
| CC-288-dc5a6fa1a5 B4855 | 已核对待复现 | 共享 | 2.1.288 · 5323 | `` Fixed PreToolUse and PermissionRequest hooks being skipped when matching them failed or the tool's input could not be serialized to JSON; the call is now blocked `` | 功能与兼容 | Windows · 批量核对 6 · 需分别让匹配器失败和输入序列化失败，检查调用是否中止及拦截原因。 [验收](Windows验收/CC-288-dc5a6fa1a5/验收记录.md) |
| CC-288-b5b81d017f B4854 | 已核对待复现 | 共享 | 2.1.288 · 5322 | `` Fixed `idle_prompt` notification hooks firing while background agents are still running (anthropics/claude-code#93672) `` | 功能与兼容 | Windows · 批量核对 6 · 在后台代理运行期间等待空闲通知，核验主会话是否仍触发 idle_prompt。 [验收](Windows验收/CC-288-b5b81d017f/验收记录.md) |
| CC-287-0e625da2aa B4748 | 已核对待复现 | 共享 | 2.1.287 · 5410 | `` Fixed the transcript's "N hooks ran" summary and the verbose debug log's matched-hooks count including Claude Code's internal callbacks, so one configured hook no longer shows as two `` | 功能与兼容 | Windows · 批量核对 6 · 需混合内部回调和用户钩子，比较终端摘要、调试日志及实际执行计数。 [验收](Windows验收/CC-287-0e625da2aa/验收记录.md) |
| CC-287-821cf1f4b6 B4729 | 环境受限 | 共享 | 2.1.287 · 5391 | `` Fixed `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` not removing the structured-output format from session-title and prompt-hook requests, which Bedrock-backed gateways reject `` | 功能与兼容 | Windows · 批量核对 6 · 缺会拒绝结构化输出的 Bedrock 网关，需核对禁用实验头后的标题和提示钩子请求。 [验收](Windows验收/CC-287-821cf1f4b6/验收记录.md) |
| CC-285-8a203f3c58 B4516 | 已核对待复现 | 共享 | 2.1.285 · 5584 | `` Fixed hooks and SDK permission callbacks seeing a missing or outdated plan on ExitPlanMode when the plan was written in the same response `` | 功能与兼容 | Windows · 批量核对 6 · 同一回复写入计划并立即退出计划模式，需比对 SDK 与钩子收到的计划版本。 [验收](Windows验收/CC-285-8a203f3c58/验收记录.md) |
| CC-284-259f4e25b8 B4438 | 已核对待复现 | 共享 | 2.1.284 · 5734 | `` Fixed the debug log dropping a failed hook's stderr when the hook also wrote to stdout, and logging nothing for a failed hook with no output; failed hooks now also log their status code `` | 功能与兼容 | Windows · 批量核对 6 · 待测试失败钩子的双流和空输出，核对调试记录中的错误文本与返回码。 [验收](Windows验收/CC-284-259f4e25b8/验收记录.md) |
| CC-282-9a29ea4210 B4275 | 已核对待复现 | 共享 | 2.1.282 · 5925 | `` Fixed the prompt's example text flashing and disappearing at startup in projects with a `SessionStart` hook `` | 功能与兼容 | Windows · 批量核对 6 · 在 SessionStart 命令延迟启动时采集输入框的初始帧和最终提示。 [验收](Windows验收/CC-282-9a29ea4210/验收记录.md) |
| CC-280-565541c2ee B4034 | 已核对待复现 | 共享 | 2.1.280 · 6211 | `` Fixed IDE selection being dropped when a sent prompt comes back into the input, such as pressing Esc to edit it, rewinding to it, or pressing Esc while startup hooks run `` | 功能与兼容 | Windows · 批量核对 6 · 需对照撤回、回退和启动钩子运行时中断三种输入恢复路径，核验 IDE 选区。 [验收](Windows验收/CC-280-565541c2ee/验收记录.md) |
| CC-274-51e48c14c2 B3774 | 已核对待复现 | 共享 | 2.1.274 · 6516 | `` Fixed Stop prompt hooks re-sending their whole prompt on every block in a conversation; repeat blocks now name the condition with a 500-character label `` | 功能与兼容 | Windows · 批量核对 6 · 需在同一会话重复触发相同阻断，测量第二次条件标签长度与请求正文。 [验收](Windows验收/CC-274-51e48c14c2/验收记录.md) |
| CC-274-1609e6e9e5 B3752 | 已核对待复现 | 共享 | 2.1.274 · 6494 | `` Fixed hook-driven sessions (such as an active `/goal`) ending with "Prompt is too long" instead of compacting when the context overflowed again after a reactive compaction `` | 功能与兼容 | Windows · 批量核对 6 · 待用持续阻断的目标会话二次触发上下文超限，检查再次压缩与退出条件。 [验收](Windows验收/CC-274-1609e6e9e5/验收记录.md) |
| CC-268-a1becb0228 B3484 | 已核对待复现 | 共享 | 2.1.268 · 6908 | `` Fixed `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS` not extending SessionEnd hooks that have no per-hook `timeout` (they were still cancelled after 1.5 seconds) `` | 功能与兼容 | Windows · 批量核对 6 · 需分别给结束钩子配置显式超时和只设置全局环境变量，检查持续超过 1.5 秒时的行为。 [验收](Windows验收/CC-268-a1becb0228/验收记录.md) |
| CC-267-b2bd750231 B3406 | 已核对待复现 | 共享 | 2.1.267 · 6976 | `` Fixed resuming a large session (transcript over 5 MB): parallel tool calls and their hook output are no longer dropped from the reloaded conversation `` | 功能与兼容 | Windows · 批量核对 6 · 需在大于 5 MB 的记录中保留并行工具与钩子输出，恢复后按调用编号核对。 [验收](Windows验收/CC-267-b2bd750231/验收记录.md) |
| CC-259-0c40561fc3 B3193 | 已核对待复现 | 共享 | 2.1.259 · 7239 | `` Fixed worktree isolation refusing hook-created worktrees on machines where `git rev-parse` fails with a message other than "not a git repository" `` | 功能与兼容 | Windows · 批量核对 6 · 待让创建钩子成功且 Git 仓库探测返回非标准错误，检查隔离入口采用的目录。 [验收](Windows验收/CC-259-0c40561fc3/验收记录.md) |
| CC-246-09f64ce0e7 B2892 | 环境受限 | 共享 | 2.1.246 · 7587 | `` Fixed the `Notification` hook not firing while the sandbox "Network request outside of sandbox" permission prompt is waiting `` | 功能与兼容 | Windows · 批量核对 6 · 需原生沙箱网络授权提示等待期间的通知事件，普通工具审批不能覆盖该入口。 [验收](Windows验收/CC-246-09f64ce0e7/验收记录.md) |
| CC-233-a397d21b27 B2576 | 环境受限 | 共享 | 2.1.233 · 7913 | `` Fixed Notification hooks not firing for permission prompts when running under Claude Desktop or VS Code `` | 功能与兼容 | Windows · 批量核对 6 · 需官方桌面或 IDE 交互宿主，核对挂起工具审批期间的通知投递。 [验收](Windows验收/CC-233-a397d21b27/验收记录.md) |
| CC-212-af55320606 B2134 | 已核对待复现 | 共享 | 2.1.212 · 8391 | `` Fixed a `continue:false` hook's halt being dropped when the tool fails or completes mid-stream, and hook infrastructure errors being misreported as user rejections `` | 功能与兼容 | Windows · 批量核对 6 · 已有阻断返回码回归，待核验工具失败或流式完成时 continue 为假是否仍能停止后续执行。 [验收](Windows验收/CC-212-af55320606/验收记录.md) |
| CC-210-5dbcf1d126 B2065 | 已核对待复现 | 共享 | 2.1.210 · 8482 | `` Fixed a hook callback timeout being misreported to the model as a user rejection, which made unattended sessions stop and wait `` | 功能与兼容 | Windows · 批量核对 6 · 已有超时与调用方取消的策略断言，尚需核对 SDK 回调超时返回模型的实际说明。 [验收](Windows验收/CC-210-5dbcf1d126/验收记录.md) |
| CC-204-3274c984de B1937 | 已核对待复现 | 共享 | 2.1.204 · 8646 | `` Fixed hook events not streaming during SessionStart hooks in headless sessions, which could cause remote workers to be idle-reaped mid-hook `` | 功能与兼容 | Windows · 批量核对 6 · 需采集无界面启动的钩子事件流，确认长初始化期间有中间事件送达。 [验收](Windows验收/CC-204-3274c984de/验收记录.md) |
| CC-199-f448e32ca0 B1853 | 已核对待复现 | 共享 | 2.1.199 · 8748 | `` Fixed `SessionStart`, `Setup`, and `SubagentStart` hooks silently hiding stderr when exiting with code 2 — the error is now shown in the transcript `` | 功能与兼容 | Windows · 批量核对 6 · 异步退出错误已有断言，需逐一检查初始化、设置及子代理启动的标准错误是否进入记录。 [验收](Windows验收/CC-199-f448e32ca0/验收记录.md) |
| CC-183-deeb68be81 B1676 | 已核对待复现 | 共享 | 2.1.183 · 8972 | `` Fixed focus mode showing "Ran N PostToolUse hooks" timing lines under each response `` | 功能与兼容 | Windows · 批量核对 6 · 需比较焦点视图与详细记录下的后置钩子计时行，核对是否每轮重复。 [验收](Windows验收/CC-183-deeb68be81/验收记录.md) |
| CC-149-8f84cf8170 B1200 | 环境受限 | 共享 | 2.1.149 · 9504 | `` Fixed the sandbox write allowlist in git worktrees covering the entire main repository root instead of only the shared `.git` directory (with `hooks/` and `config` denied) `` | 功能与兼容 | Windows · 批量核对 6 · 需要原生沙箱工作树，核验主仓库数据、共享 Git 区、钩子与配置文件的不同写权限。 [验收](Windows验收/CC-149-8f84cf8170/验收记录.md) |
| CC-141-c93ee3309a B1009 | 已核对待复现 | 共享 | 2.1.141 · 9743 | `` Fixed "Allowed by PermissionRequest hook" repeating once per tool call under a collapsed read/search group `` | 功能与兼容 | Windows · 批量核对 6 · 已有未回答审批的调用条件回归，尚缺连续读取工具折叠后的批准说明计数。 [验收](Windows验收/CC-141-c93ee3309a/验收记录.md) |
| CC-141-c746285476 B993 | 已核对待复现 | 共享 | 2.1.141 · 9727 | `` Fixed hooks receiving a non-existent `transcript_path` after `EnterWorktree` switches the working directory `` | 功能与兼容 | Windows · 批量核对 6 · 待切入工作树后立刻触发钩子，检查输入中的记录路径实际存在且归属正确会话。 [验收](Windows验收/CC-141-c746285476/验收记录.md) |
| CC-97-20b030b8f3 B216 | 已核对待复现 | 共享 | 2.1.97 至 2.1.98 · 10632, 10592 | `` Fixed prompt-type Stop/SubagentStop hooks failing on long sessions, and hook evaluator API errors showing "JSON validation failed" instead of the real message `` | 功能与兼容 | Windows · 批量核对 6 · 需构造长记录和模型服务错误，对照真实服务原因与 JSON 校验错误的展示。 [验收](Windows验收/CC-97-20b030b8f3/验收记录.md) |
| CC-92-fa66d57ec8 B157 | 已核对待复现 | 共享 | 2.1.92 · 10701 | `` Fixed prompt-type Stop hooks incorrectly failing when the small fast model returns `ok:false`, and restored `preventContinuation:true` semantics for non-Stop prompt-type hooks `` | 功能与兼容 | Windows · 批量核对 6 · 需对照 Stop 与非 Stop 钩子的否定结果，核对阻断及不再继续的语义。 [验收](Windows验收/CC-92-fa66d57ec8/验收记录.md) |
| CC-301-0ae0b29e34 B5681 | 部分覆盖 | 共享 | 2.1.301 · 4327 | `` Fixed skills, commands and hooks using very large amounts of memory when their arguments fill many placeholders `` | 交互呈现 | Windows · 批量核对 6 · 已有具名参数数量与长度限制，尚需测大量相同占位符填充长实参时的输出总量。 [验收](Windows验收/CC-301-0ae0b29e34/验收记录.md) |
| CC-296-f3bd80fb22 B5358 | 已核对待复现 | 共享 | 2.1.296 · 4666 | `` Fixed hook output being altered when it contained text resembling a plugin hint tag `` | 交互呈现 | Windows · 批量核对 6 · 待使用形似插件提示的普通文本，检查钩子返回正文、终端与模型请求是否一致。 [验收](Windows验收/CC-296-f3bd80fb22/验收记录.md) |
| CC-273-efb855f0ec B3711 | 已核对待复现 | 共享 | 2.1.273 · 6612 | `` Fixed the spinner showing a doubled ellipsis ("……") on compaction status lines such as "Running PreCompact hooks…" `` | 交互呈现 | Windows · 批量核对 6 · 待记录带省略号的压缩状态字符串，核对动画组件是否又添加一次省略号。 [验收](Windows验收/CC-273-efb855f0ec/验收记录.md) |

<a id="pending-11"></a>
### 技能与插件（67）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-bad1cf4534 B9539 | 已核对待复现 | 共享 | 2.1.346 · 36 | `` Fixed `cp` and `sed` asking for permission to edit files in skill, agent, command and `--plugin-dir` folders when they only read them `` | 功能与兼容 | Windows · 批量核对 6 · 需把技能目录当只读来源并把目标放到其他临时目录，检查 cp 和 sed 的审批范围。 [验收](Windows验收/CC-346-bad1cf4534/验收记录.md) |
| CC-346-54eb1aa3eb B9525 | 已核对待复现 | 共享 | 2.1.346 · 22 | `` Fixed picking a built-in command such as `/login` in the `/` menu running a skill of the same name `` | 功能与兼容 | Windows · 批量核对 6 · 待让内置命令和用户技能同名，从菜单选中内置项后核对实际分发对象。 [验收](Windows验收/CC-346-54eb1aa3eb/验收记录.md) |
| <a id="b9452"></a>CC-345-e4cbe48076 B9452 | 样本一致 | 共享 | 2.1.345 · 125 | `` Fixed "Unknown skill" errors when Claude calls a skill it just saved with Write or Edit in an existing skills folder `` | 功能与兼容 | Codex（Windows） 补测 SDK 单文件授权，Write、Edit 均成功。立即调用均未刷新，5.3 秒后均读到新正文。[验收](Windows验收/CC-345-e4cbe48076/验收记录.md) |
| CC-336-2d57fefec3 B8949 | 已核对待复现 | 共享 | 2.1.336 · 697 | `` Fixed skills with `disable-model-invocation: true` being refused in the terminal when you ask for them in a message sent while Claude is working `` | 功能与兼容 | Windows · 批量核对 6 · 需在运行中排队手动技能，对比用户显式调用和模型调用的禁用规则。 [验收](Windows验收/CC-336-2d57fefec3/验收记录.md) |
| CC-336-376e3e9986 B8926 | 已核对待复现 | 共享 | 2.1.336 · 673 | `` Fixed Stop not ending a turn while Claude was still loading some built-in skills `` | 功能与兼容 | Windows · 批量核对 6 · 待在内置技能加载未完成时取消，观察工具是否继续初始化或重复发请求。 [验收](Windows验收/CC-336-376e3e9986/验收记录.md) |
| CC-335-6d83431786 B8795 | 已核对待复现 | 共享 | 2.1.335 · 851 | `` Fixed `/rewind` leaving out the row of a stopped `context: fork` skill when a message was queued as you pressed Esc, so its edits counted under the prompt before `` | 功能与兼容 | Windows · 批量核对 6 · 需在队列切换瞬间中断独立技能，回退列表应分清本次和上次编辑。 [验收](Windows验收/CC-335-6d83431786/验收记录.md) |
| CC-335-13dae4119b B8788 | 环境受限 | 共享 | 2.1.335 · 844 | `` Fixed messages in IDE extensions and the Desktop app waiting up to a minute behind a plugin's unanswered question or a pane waiting for an answer `` | 功能与兼容 | Windows · 批量核对 6 · 缺能挂起插件问答的外部宿主，需核验另一个窗格的正常消息是否等待同一回调。 [验收](Windows验收/CC-335-13dae4119b/验收记录.md) |
| CC-334-e2d890db46 B8669 | 部分覆盖 | 共享 | 2.1.334 · 1050 | `` Fixed skills not reloading when their folder is located under a `.git` directory `` | 功能与兼容 | Codex（Windows） a6c8837e 修复父目录含 .git 的监听，CLI 和独立 Git 项目 CDP 通过。桌面无独立仓库及用户目录仍待查。[验收](Windows验收/CC-334-e2d890db46/验收记录.md) |
| CC-334-a5e158c9e3 B8666 | 环境受限 | 共享 | 2.1.334 · 1047 | `` Fixed LSP tool calls wrongly reporting no server for a file during a plugin reload, and plugin language servers that list an upper-case extension such as `.R` getting documents as plain text `` | 功能与兼容 | Windows · 批量核对 6 · 插件配置入口当前返回空表，缺真实重载期间的文档注册及大写扩展名对照。 [验收](Windows验收/CC-334-a5e158c9e3/验收记录.md) |
| CC-331-11f7302384 B8037 | 环境受限 | Win | 2.1.331 · 1666 | `` Windows: Fixed file writes on FAT32 and exFAT drives asking for permission every time in some plugin sessions `` | 功能与兼容 | Windows · 批量核对 6 · 缺 FAT32 或 exFAT 插件工作目录，需对照相同目标的重复批准与身份识别。 [验收](Windows验收/CC-331-11f7302384/验收记录.md) |
| CC-330-f89accd845 B7891 | 已核对待复现 | 共享 | 2.1.330 · 1798 | `` Fixed `/rewind` sometimes restoring an older version of a file when two queued prompts, or stacked skills, ran together right after a turn that changed it `` | 功能与兼容 | Windows · 批量核对 6 · 需按顺序产生两组排队编辑和堆叠技能变更，逐次回退检查实际文件版本。 [验收](Windows验收/CC-330-f89accd845/验收记录.md) |
| CC-329-6c8799dfcd B7782 | 已核对待复现 | 共享 | 2.1.329 · 1964 | `` Fixed a new skills, commands or agents folder being missed when `--add-dir` names the working directory or Claude Code starts in the home folder `` | 功能与兼容 | Windows · 批量核对 6 · 已有技能目录移除监听测试，尚缺工作目录同时作为附加目录和从主目录启动的新增场景。 [验收](Windows验收/CC-329-6c8799dfcd/验收记录.md) |
| CC-327-cefcaa3dfb B7514 | 已核对待复现 | 共享 | 2.1.327 · 2292 | `` Fixed the `/` menu listing a row for each skill of the same name, though every row ran the first `` | 功能与兼容 | Windows · 批量核对 6 · 需同名技能来自多个来源，对比候选行数和实际执行目标。 [验收](Windows验收/CC-327-cefcaa3dfb/验收记录.md) |
| CC-326-ad2384b33c B7223 | 已核对待复现 | 共享 | 2.1.326 · 2540 | `` Fixed failed or refused skill and agent calls still showing "Initializing…" `` | 功能与兼容 | Windows · 批量核对 6 · 待触发技能与代理的失败和拒绝两种结局，核对工具状态是否退出初始化。 [验收](Windows验收/CC-326-ad2384b33c/验收记录.md) |
| CC-326-8b7424e0e6 B7192 | 已核对待复现 | 共享 | 2.1.326 · 2509 | `` Fixed a first skill, command or agent created during a session not being found right away `` | 功能与兼容 | Windows · 批量核对 6 · 需在无初始目录时分别新建首个技能、命令和代理，测同一会话内首次发现时机。 [验收](Windows验收/CC-326-8b7424e0e6/验收记录.md) |
| CC-326-8c5d098add B7188 | 环境受限 | 共享 | 2.1.326 · 2505 | `` Fixed search in `/resume`, `/plugin`, `/permissions` and `/config` ignoring IME input, dictation and fast typing `` | 功能与兼容 | Windows · 批量核对 6 · 需原生输入法和听写链路，在搜索菜单测试组合输入与连续粘贴。 [验收](Windows验收/CC-326-8c5d098add/验收记录.md) |
| CC-326-8c1a0f697a B7102 | 已核对待复现 | 共享 | 2.1.326 · 2419 | `` Fixed Ctrl+C or Ctrl+D twice in `/skills` quitting Claude Code and dropping changes; it now saves and closes the panel `` | 功能与兼容 | Windows · 批量核对 6 · 在编辑技能设置后连续两次发退出按键，核验是否仅关闭面板且设置已保存。 [验收](Windows验收/CC-326-8c1a0f697a/验收记录.md) |
| CC-325-5e176aa2b6 B7002 | 已核对待复现 | 共享 | 2.1.325 · 2825 | `` Fixed a managed `strictPluginOnlyCustomization` lock on agents and skills not taking effect in sessions that were already running `` | 功能与兼容 | Windows · 批量核对 6 · 已有缓存技能在调用时读取托管权限的断言，仍需运行中同时切换代理和技能策略。 [验收](Windows验收/CC-325-5e176aa2b6/验收记录.md) |
| CC-325-600454d989 B6980 | 环境受限 | 共享 | 2.1.325 · 2803 | `` Fixed `worktree.sparsePaths` and sparse plugin and marketplace clones leaving out the repository's root files on older git versions, such as 2.34 `` | 功能与兼容 | Windows · 批量核对 6 · 缺对应旧版 Git 与插件稀疏检出环境，需分别核对工作树和市场根文件。 [验收](Windows验收/CC-325-600454d989/验收记录.md) |
| CC-325-d1d27a6411 B6932 | 已核对待复现 | 共享 | 2.1.325 · 2755 | `` Fixed `/security-review` and skills' inline git commands stopping with an error in worktrees of bare repositories, `--separate-git-dir` checkouts and Android `repo` checkouts `` | 功能与兼容 | Windows · 批量核对 6 · 需对裸库及独立 Git 元数据目录执行只读技能命令，检查路径与仓库身份。 [验收](Windows验收/CC-325-d1d27a6411/验收记录.md) |
| CC-321-56f580fdc8 B6572 | 已核对待复现 | 共享 | 2.1.321 · 3220 | `` Fixed project skills, commands and agents disappearing from the menu in SDK and desktop sessions after Claude entered a worktree `` | 功能与兼容 | Windows · 批量核对 6 · 待 SDK 和桌面切换工作树后比较项目技能、命令、代理列表与切换前差异。 [验收](Windows验收/CC-321-56f580fdc8/验收记录.md) |
| CC-314-da57b3dbb7 B6163 | 已迁移 | 共享 | 2.1.314 · 3760 | `` Fixed the skill file watcher checking every removed skill kept in `~/.claude/skills/.trash`, which added file system load that grew with each removal `` | 功能与兼容 | Codex（Windows） 3e80518b 排除回收目录，监听集合、CLI 用户技能及 CDP 项目钩子通过。[验收](Windows验收/CC-314-da57b3dbb7/验收记录.md) |
| CC-309-a5713f7c35 B5930 | 已核对待复现 | 共享 | 2.1.309 · 4013 | `` Fixed a skill in an `--add-dir` folder being unreachable when another skill already held its name; it is now offered as `<folder>:<name>` `` | 功能与兼容 | Windows · 批量核对 6 · 需两个目录声明同名技能，核验附加来源的限定名及其实际可调用性。 [验收](Windows验收/CC-309-a5713f7c35/验收记录.md) |
| CC-302-17435ef0d7 B5743 | 环境受限 | Win | 2.1.302 · 4273 | `` Windows: Fixed every file write being refused or asked about for projects on exFAT or FAT32 drives, including in sessions started with `--plugin-dir` `` | 功能与兼容 | Windows · 批量核对 6 · 缺非 NTFS 项目卷，需对比普通会话和插件会话实际文件标识、重复审批及拒绝。 [验收](Windows验收/CC-302-17435ef0d7/验收记录.md) |
| CC-301-44b8afb2c8 B5693 | 已核对待复现 | 共享 | 2.1.301 · 4340 | `` Fixed skills no longer being listed to the model after using `/rewind` `` | 功能与兼容 | Windows · 批量核对 7 · 回退后需检查下一次请求里的技能清单及增量缓存，核对已加载技能是否重新出现。 [验收](Windows验收/CC-301-44b8afb2c8/验收记录.md) |
| CC-299-f0306a7ec1 B5538 | 环境受限 | 共享 | 2.1.299 · 4586 | `` Fixed cloud sessions and `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` sometimes answering a finished turn again after a restart, when a tool ended the turn and a skill loaded in the same step `` | 功能与兼容 | Windows · 批量核对 7 · 缺云端重启与中断重放入口，需在工具结束与技能载入同一步时核对轮次是否重复。 [验收](Windows验收/CC-299-f0306a7ec1/验收记录.md) |
| CC-293-fbc9f01c42 B5195 | 已核对待复现 | 共享 | 2.1.293 · 4915 | `` Fixed a skill name in pasted text being treated as typed when an accent typed or pasted right after the paste merged into its last letter `` | 功能与兼容 | Windows · 批量核对 7 · 需将组合重音追加至粘贴的技能名，检查输入来源是否仍标记为粘贴。 [验收](Windows验收/CC-293-fbc9f01c42/验收记录.md) |
| CC-292-9fa31177d9 B5123 | 已核对待复现 | 共享 | 2.1.292 · 4981 | `` Fixed a compaction summary that repeated `/name` letting Claude invoke a skill that is reserved for the user `` | 功能与兼容 | Windows · 批量核对 7 · 需在压缩摘要出现用户专用命令后核对模型直接调用的拒绝结果。 [验收](Windows验收/CC-292-9fa31177d9/验收记录.md) |
| CC-292-9a088a8d7a B5100 | 已核对待复现 | 共享 | 2.1.292 · 4957 | `` Fixed a skill's or slash command's `allowed-tools` rule coming back in a later turn when you leave auto mode or plan mode partway through that turn `` | 功能与兼容 | Windows · 批量核对 7 · 需在技能执行中途退出计划模式，核对临时允许规则是否被下一轮继承。 [验收](Windows验收/CC-292-9a088a8d7a/验收记录.md) |
| CC-290-4212bbb4c8 B4999 | 已核对待复现 | 共享 | 2.1.290 · 5134 | `` Fixed skills not being found when asked for by the name in SKILL.md when their folder has a different name (for example a non-English name): the skill listing now shows both names `` | 功能与兼容 | Windows · 批量核对 7 · 需用非英文目录与不同的声明名称分别调用，比较清单和解析结果。 [验收](Windows验收/CC-290-4212bbb4c8/验收记录.md) |
| CC-287-dc92341242 B4750 | 环境受限 | 共享 | 2.1.287 · 5412 | `` Fixed repositories added mid-session in cloud and SDK sessions not loading their skills and plugins, and loading CLAUDE.md late, after Claude changed directory `` | 功能与兼容 | Windows · 批量核对 7 · 缺云端仓库动态挂载环境，待核对 SDK 新增工作目录后的技能和说明文件首轮加载。 [验收](Windows验收/CC-287-dc92341242/验收记录.md) |
| CC-287-8367d3c153 B4740 | 已核对待复现 | 共享 | 2.1.287 · 5402 | `` Fixed `--output-format stream-json` and the SDK not streaming the turns of a `context: fork` skill run by typing `/<skill>` as the prompt, as they do for the Skill tool's fork `` | 功能与兼容 | Windows · 批量核对 7 · 需比较命令行直接调用与工具调用的独立技能，核对流式子轮次和父调用标识。 [验收](Windows验收/CC-287-8367d3c153/验收记录.md) |
| CC-282-77aad45d3f B4286 | 已核对待复现 | 共享 | 2.1.282 · 5936 | `` Fixed a key typed right after `/` in `/skills` moving the skill list instead of reaching the search box `` | 功能与兼容 | Windows · 批量核对 7 · 需在技能页连续输入斜杠和首字符，记录搜索框和列表各接收到的键。 [验收](Windows验收/CC-282-77aad45d3f/验收记录.md) |
| CC-280-1cff70630c B4013 | 环境受限 | 共享 | 2.1.280 · 6190 | `` Fixed a skill you switched off showing the same red ✘ as a plugin that failed to load in `/plugin` and `/skills`; off now shows a dim ◯ `` | 功能与兼容 | Windows · 批量核对 7 · 需可用的插件管理页面及故障插件，核对主动停用与加载异常的视觉标记。 [验收](Windows验收/CC-280-1cff70630c/验收记录.md) |
| CC-280-50f11cdcb8 B4009 | 已核对待复现 | 共享 | 2.1.280 · 6186 | `` Fixed skills in `~/.claude/skills/` being moved to `~/.claude/skills/.trash/` when a `manifest.json` in that folder listed their names `` | 功能与兼容 | Windows · 批量核对 7 · 需在临时技能目录放置同名清单，检查启动前后源文件与回收目录的实际内容。 [验收](Windows验收/CC-280-50f11cdcb8/验收记录.md) |
| CC-280-4d9c2f8762 B3998 | 已核对待复现 | 共享 | 2.1.280 · 6175 | `` Fixed Ctrl+C or Ctrl+D pressed twice in most dialogs (`/model`, `/effort`, `/config`, `/status`, `/usage`, `/plugin`, `/sandbox`, `/permissions`, `/artifacts`, `/mobile`, `/login`, `/upgrade`, `/usage-credits`, `/install-github-app`, `/setup-bedrock`, `/setup-vertex`) quitting Claude Code instead of closing the dialog `` | 功能与兼容 | Windows · 批量核对 7 · 逐个验证连续退出键只关闭弹窗，检查外层进程和未发送内容。 [验收](Windows验收/CC-280-4d9c2f8762/验收记录.md) |
| CC-277-e29a1ad72e B3955 | 已核对待复现 | 共享 | 2.1.277 · 6334 | `` Fixed project skills from the main repository not loading in `--worktree` sessions when `.claude/skills` is untracked `` | 功能与兼容 | Windows · 批量核对 7 · 需用主仓库未跟踪技能启动链接工作树，比对技能清单、源路径及调用结果。 [验收](Windows验收/CC-277-e29a1ad72e/验收记录.md) |
| CC-265-ad1e9f48e7 B3362 | 环境受限 | 共享 | 2.1.265 · 7043 | `` Fixed `/add-dir <subdirectory>` refusing to load a subdirectory's agents when managed settings lock only skills to plugins, and promising agents when only agents are locked `` | 功能与兼容 | Windows · 批量核对 7 · 需分别锁定技能和代理的托管策略，对照添加子目录后的实际可用项。 [验收](Windows验收/CC-265-ad1e9f48e7/验收记录.md) |
| CC-260-c217b303b6 B3247 | 环境受限 | 共享 | 2.1.260 · 7188 | `` Fixed IDE line selections being dropped when running a skill or slash command (the "N lines selected" context now reaches Claude) `` | 功能与兼容 | Windows · 批量核对 7 · 缺 IDE 选区事件源，待对比常规输入与技能命令所附的选择内容。 [验收](Windows验收/CC-260-c217b303b6/验收记录.md) |
| CC-259-819eeb6beb B3190 | 已核对待复现 | 共享 | 2.1.259 · 7236 | `` Fixed frontmatter `model:` on custom commands and skills being ignored in interactive sessions `` | 功能与兼容 | Windows · 批量核对 7 · 需在交互会话里让技能与命令声明不同模型，核对实际网关模型和结束后的会话选择。 [验收](Windows验收/CC-259-819eeb6beb/验收记录.md) |
| CC-259-6255245596 B3185 | 环境受限 | 共享 | 2.1.259 · 7231 | `` Fixed auto mode running a turn on a model it doesn't support when a command or skill's frontmatter `model:` named one; the turn now keeps the session model `` | 功能与兼容 | Windows · 批量核对 7 · 当前没有对应自动模式分类器，需测试技能声明不支持的模型时是否沿用会话模型。 [验收](Windows验收/CC-259-6255245596/验收记录.md) |
| CC-257-5aa0781070 B3115 | 已核对待复现 | 共享 | 2.1.257 · 7312 | `` Fixed `/add-dir` rejecting a directory inside the current working directory; it now loads that directory's skills, commands, and agents like `--add-dir` does at startup `` | 功能与兼容 | Windows · 批量核对 7 · 需比较运行时添加子目录与启动参数添加时发现的技能、命令和代理。 [验收](Windows验收/CC-257-5aa0781070/验收记录.md) |
| CC-238-cc09ce401e B2699 | 已核对待复现 | 共享 | 2.1.238 · 7754 | `` Fixed custom, project, and plugin output styles drifting back to the default voice mid-session `` | 功能与兼容 | Windows · 批量核对 7 · 待在长会话压缩前后比较项目和用户输出风格提示的保留情况。 [验收](Windows验收/CC-238-cc09ce401e/验收记录.md) |
| CC-236-3291ff250f B2675 | 已核对待复现 | 共享 | 2.1.236 · 7810 | `` Fixed skills hot-reload in SDK/VS Code sessions raising an error on every skills change after the session's working directory was deleted (2.1.229+) `` | 功能与兼容 | Windows · 批量核对 7 · 需在临时工作目录消失后触发技能监听，核对是否每次变更都重复报错。 [验收](Windows验收/CC-236-3291ff250f/验收记录.md) |
| CC-233-813cbb108e B2579 | 已迁移 | 共享 | 2.1.233 · 7916 | `` Fixed skill/command argument substitution to prevent argument values from being re-expanded as template markers `` | 功能与兼容 | Windows · 批量核对 7 · 683b9c3f 在原模板上一次替换，具名及位置参数值按字面量保留，技能与命令入口均已验证。 [验收](Windows验收/CC-233-813cbb108e/验收记录.md) |
| CC-221-be12ab1e7d B2358 | 环境受限 | 共享 | 2.1.221 · 8168 | `` Fixed plugin- and org-delivered skills named after terminal-only built-ins (e.g. `/help`, `/feedback`) being un-invocable in non-interactive sessions `` | 功能与兼容 | Windows · 批量核对 7 · 缺组织投递或插件技能，需在非交互入口验证与内置命令同名的分派。 [验收](Windows验收/CC-221-be12ab1e7d/验收记录.md) |
| CC-216-28184e89bb B2258 | 环境受限 | 共享 | 2.1.216 · 8323 | `` Updated the bundled dataviz skill: reordered the default chart palette and fixed guidance that suggested direct labels for four-series charts `` | 功能与兼容 | Windows · 批量核对 7 · 缺公告对应的 dataviz 技能包版本，待对照四系列图的配色次序及标签建议。 [验收](Windows验收/CC-216-28184e89bb/验收记录.md) |
| CC-216-4f399d424e B2247 | 已核对待复现 | 共享 | 2.1.216 · 8312 | `` Fixed skills and commands changed during a session not appearing in the slash menu until restart `` | 功能与兼容 | Windows · 批量核对 7 · 已有目录删除监听断言，需验证原位置修改文件后斜杠菜单的实际刷新。 [验收](Windows验收/CC-216-4f399d424e/验收记录.md) |
| CC-207-71788a5f27 B1996 | 已核对待复现 | 共享 | 2.1.207 · 8571 | `` Fixed malformed bracket patterns in rules globs, skill paths, `.ignore`, and `.worktreeinclude` breaking file reads, file suggestions, and worktree creation `` | 功能与兼容 | Windows · 批量核对 7 · 已有 Grep 未闭合字符组对照，尚需分别在忽略规则、工作树包含清单及技能路径测试。 [验收](Windows验收/CC-207-71788a5f27/验收记录.md) |
| CC-205-36dacba3d2 B1950 | 已核对待复现 | 共享 | 2.1.205 · 8632 | `` Fixed project verify skills being rewritten on every session instead of only when a documented command changed `` | 功能与兼容 | Windows · 批量核对 7 · 需连续启动两次并记录验证技能文件的修改时间，再对比文档命令发生变化时的结果。 [验收](Windows验收/CC-205-36dacba3d2/验收记录.md) |
| CC-202-f90883cf11 B1896 | 已核对待复现 | 共享 | 2.1.202 · 8704 | `` Fixed re-invoking an already-loaded skill appending a duplicate copy of its instructions to context `` | 功能与兼容 | Windows · 批量核对 7 · 需同会话重复调用技能，统计模型收到的正文副本数，区分调用回执与说明内容。 [验收](Windows验收/CC-202-f90883cf11/验收记录.md) |
| CC-149-be74c6f07e B1211 | 已核对待复现 | 共享 | 2.1.149 · 9515 | `` Fixed the status bar showing the user's baseline `/effort` setting instead of the effort level applied by skill/agent `effort:` frontmatter `` | 功能与兼容 | Windows · 批量核对 7 · 需让技能与代理声明不同 effort 等级，采集执行期间和返回后的状态栏。 [验收](Windows验收/CC-149-be74c6f07e/验收记录.md) |
| CC-147-8d127e09c3 B1181 | 环境受限 | 共享 | 2.1.147 · 9552 | `` Fixed auto mode suppressing `AskUserQuestion` when the user or a skill explicitly relies on it; the auto-mode classifier now sees the user's answers as intent signal `` | 功能与兼容 | Windows · 批量核对 7 · 需有自动模式分类器的宿主，核对依赖用户答案的显式提问和后续意图识别。 [验收](Windows验收/CC-147-8d127e09c3/验收记录.md) |
| CC-147-a06a2f9536 B1180 | 已核对待复现 | 共享 | 2.1.147 · 9551 | `` Fixed `/background` refusing sessions whose only typed input was a skill or custom slash command `` | 功能与兼容 | Windows · 批量核对 7 · 需仅输入自定义命令后转后台，检查是否能正确判断已有用户消息。 [验收](Windows验收/CC-147-a06a2f9536/验收记录.md) |
| CC-144-4e52d824b6 B1111 | 已核对待复现 | 共享 | 2.1.144 · 9611 | `` Fixed file descriptor exhaustion when a build runs inside a skill directory — non-`.md` files no longer trigger skill reloads `` | 功能与兼容 | Windows · 批量核对 7 · 需在技能目录触发大量非 Markdown 构建输出，核验重载次数及文件句柄峰值。 [验收](Windows验收/CC-144-4e52d824b6/验收记录.md) |
| CC-139-0dbd22a5ce B951 | 已迁移 | 共享 | 2.1.139 · 9828 | `` Fixed skill argument names containing regex metacharacters breaking argument substitution `` | 功能与兼容 | Windows · 批量核对 7 · 2bb2c484 已转义参数名中的正则字符。点号、加号及左方括号回归通过，技能和命令均复测。 [验收](Windows验收/CC-139-0dbd22a5ce/验收记录.md) |
| CC-119-d8a3154371 B623 | 已核对待复现 | 共享 | 2.1.119 · 10196 | `` Fixed skills invoked before auto-compaction being re-executed against the next user message `` | 功能与兼容 | Windows · 批量核对 7 · 需先调用技能再触发自动压缩，核对下一用户输入有无再次执行旧技能。 [验收](Windows验收/CC-119-d8a3154371/验收记录.md) |
| CC-119-1060d4cbde B614 | 已核对待复现 | 共享 | 2.1.119 · 10187 | `` Fixed `/skills` Enter key closing the dialog instead of pre-filling `/<skill-name>` in the prompt `` | 功能与兼容 | Windows · 批量核对 7 · 需在技能菜单按回车，核对输入框命令预填和焦点位置。 [验收](Windows验收/CC-119-1060d4cbde/验收记录.md) |
| CC-111-78abe823e3 B450 | 已核对待复现 | 共享 | 2.1.111 · 10384 | `` Fixed Claude calling a non-existent `commit` skill and showing "Unknown skill: commit" for users without a custom `/commit` command `` | 功能与兼容 | Windows · 批量核对 7 · 需在没有自定义提交技能时检查工具说明是否仍列出不可调用的名称。 [验收](Windows验收/CC-111-78abe823e3/验收记录.md) |
| CC-101-a060c24c15 B314 | 环境受限 | 共享 | 2.1.101 · 10538 | `` Fixed several plugin issues: slash commands resolving to the wrong plugin with duplicate `name:` frontmatter, `/plugin update` failing with `ENAMETOOLONG`, Discover showing already-installed plugins, directory-source plugins loading from a stale version cache, and skills not honoring `context: fork` and `agent` frontmatter fields `` | 功能与兼容 | Windows · 批量核对 7 · 缺官方插件安装和目录市场宿主，尚需同名命令、超长目录及独立技能配置组合。 [验收](Windows验收/CC-101-a060c24c15/验收记录.md) |
| CC-326-70fe4fe336 B7187 | 已核对待复现 | 共享 | 2.1.326 · 2504 | `` Fixed the `/` menu, `/skills` and `/plugin` repeating rows and losing the cursor when two skills or commands in one place share a name `` | 交互呈现 | Windows · 批量核对 7 · 同目录放置同名技能和命令，检查搜索刷新后是否重复及光标是否保持。 [验收](Windows验收/CC-326-70fe4fe336/验收记录.md) |
| CC-321-09488341b3 B6612 | 已核对待复现 | 共享 | 2.1.321 · 3260 | `` Fixed skill and command names holding a Bamum letter that some fonts draw as blank: they are now refused `` | 交互呈现 | Windows · 批量核对 7 · 需构造含显示为空白的 Unicode 字母的名称，核验列表及调用名称的校验。 [验收](Windows验收/CC-321-09488341b3/验收记录.md) |
| CC-281-dd31dd9fb7 B4183 | 已核对待复现 | 共享 | 2.1.281 · 6080 | `` Fixed the selected tab in tabbed dialogs (`/config`, `/plugin`, `/permissions`) showing no highlight while the tab bar has focus when color is off (`NO_COLOR`) `` | 交互呈现 | Windows · 批量核对 7 · 需禁用颜色并聚焦标签栏，核对选中标签是否有其他可见区分。 [验收](Windows验收/CC-281-dd31dd9fb7/验收记录.md) |
| CC-280-04640068bb B4018 | 已核对待复现 | 共享 | 2.1.280 · 6195 | `` Fixed PgUp/PgDn in the `/skills` menu wrapping past the first or last skill instead of stopping there `` | 交互呈现 | Windows · 批量核对 7 · 需在首尾各执行一次翻页，核对列表是否错误绕回。 [验收](Windows验收/CC-280-04640068bb/验收记录.md) |
| CC-149-5e0a03dceb B1210 | 已核对待复现 | 共享 | 2.1.149 · 9514 | `` Fixed argument-hint and progressive arg suggestions not appearing after Tab-completing a skill whose frontmatter `name:` differs from its directory basename `` | 交互呈现 | Windows · 批量核对 7 · 需用与目录名不同的技能声明名补全，核对参数提示与依次填入后的剩余提示。 [验收](Windows验收/CC-149-5e0a03dceb/验收记录.md) |
| CC-147-83ccde91d6 B1192 | 环境受限 | 共享 | 2.1.147 · 9563 | `` Fixed several spacing and layout glitches in the `/plugin`, `/status`, `/mobile`, `/sandbox`, and `/permissions` menus `` | 交互呈现 | Windows · 批量核对 7 · 部分公告页面在当前宿主缺失，需同一宽度对照插件、状态和移动端菜单。 [验收](Windows验收/CC-147-83ccde91d6/验收记录.md) |
| CC-118-6891a7b630 B571 | 已核对待复现 | 共享 | 2.1.118 · 10232 | `` Fixed unreadable text in the "new messages" scroll pill and `/plugin` badges `` | 交互呈现 | Windows · 批量核对 7 · 需分别切换明暗和无彩模式，核对新消息提示及徽标的文字对比度。 [验收](Windows验收/CC-118-6891a7b630/验收记录.md) |

<a id="pending-12"></a>
### 桌面与编辑器（48）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-6b5896f769 B9524 | 环境受限 | 共享 | 2.1.346 · 18 | `` Fixed changes you make in VS Code's diff being dropped when you answer Yes in the terminal, and an edit that waits for your approval being rejected when another agent finishes `` | 功能与兼容 | Windows · 批量核对 7 · 需 VS Code 差异编辑和异步代理完成事件，检查批准后保留 IDE 改动的版本。 [验收](Windows验收/CC-346-6b5896f769/验收记录.md) |
| CC-341-ba8226fdf7 B9351 | 已核对待复现 | 共享 | 2.1.341 · 213 | `` Fixed memory growing by a gigabyte or more when Claude edits large files many times in one turn, in the desktop app, VS Code and `claude -p` `` | 功能与兼容 | Windows · 批量核对 7 · 待在同轮多次改动大文件时测量保留的快照和工具结果，核对轮次结束后是否回收。 [验收](Windows验收/CC-341-ba8226fdf7/验收记录.md) |
| CC-341-0c010a0dfc B9347 | 环境受限 | 共享 | 2.1.341 · 209 | `` Fixed "Always allow" rules being asked for again after you accept a plan in the desktop app or an IDE `` | 功能与兼容 | Windows · 批量核对 7 · 需官方桌面接受计划并跨轮复用授权，核对持久化范围和二次提示。 [验收](Windows验收/CC-341-0c010a0dfc/验收记录.md) |
| CC-340-ebbb768b12 B9297 | 环境受限 | 共享 | 2.1.340 · 312 | `` Fixed Claude being told, in side chats and forks in the desktop app, that running background commands had stopped `` | 功能与兼容 | Windows · 批量核对 7 · 需桌面侧聊及分叉宿主，检查仍在运行的后台任务是否被提示为已终止。 [验收](Windows验收/CC-340-ebbb768b12/验收记录.md) |
| CC-337-9b97374bc9 B9108 | 环境受限 | 共享 | 2.1.337 · 557 | `` Fixed auto mode refusing actions in VS Code, the desktop app's Code tab and background agents when its safety check can't run: Claude now asks you to approve most of them `` | 功能与兼容 | Windows · 批量核对 7 · 需自动审批宿主模拟分类器不可用，检查是否交由用户确认。 [验收](Windows验收/CC-337-9b97374bc9/验收记录.md) |
| CC-337-3c72f68a17 B9092 | 环境受限 | 共享 | 2.1.337 · 541 | `` Fixed read-only side chats in the desktop app's Code tab telling Claude that CLAUDE.md and rules files were no longer present `` | 功能与兼容 | Windows · 批量核对 7 · 需桌面只读侧聊端，核对是否错误声称项目约定已从上下文移除。 [验收](Windows验收/CC-337-3c72f68a17/验收记录.md) |
| CC-336-2eccd92e1b B8944 | 已核对待复现 | 共享 | 2.1.336 · 691 | `` Fixed CLAUDE.md edits being missed by the next message after a `/btw` asked right after resuming in VS Code or Desktop `` | 功能与兼容 | Windows · 批量核对 7 · 需恢复会话后立即发起侧问答并改动项目说明，对比下一轮请求所带内容。 [验收](Windows验收/CC-336-2eccd92e1b/验收记录.md) |
| CC-336-6712020e89 B8936 | 环境受限 | 共享 | 2.1.336 · 683 | `` Fixed computer use in the desktop app often taking an extra step before Claude could ask to use an app `` | 功能与兼容 | Windows · 批量核对 7 · 缺官方桌面电脑操作会话，待核对应用状态变化后的实际动作次数。 [验收](Windows验收/CC-336-6712020e89/验收记录.md) |
| CC-334-43899163e2 B8657 | 环境受限 | 共享 | 2.1.334 · 1038 | `` Fixed the LSP tool giving the line of an annotation or comment instead of the symbol's name `` | 功能与兼容 | Windows · 批量核对 7 · 需可用的 IDE 语言服务器，对比注解所在行和符号声明行。 [验收](Windows验收/CC-334-43899163e2/验收记录.md) |
| CC-334-8c760fcbb6 B8642 | 已核对待复现 | 共享 | 2.1.334 · 1019 | `` Fixed `claude auth status` reversing Hebrew and Arabic folder names, which left the VS Code session history empty (anthropics/claude-code#99816) `` | 功能与兼容 | Windows · 批量核对 7 · 需临时含希伯来文和阿拉伯文的目录，对比机器可读认证状态中的路径顺序。 [验收](Windows验收/CC-334-8c760fcbb6/验收记录.md) |
| CC-333-bd2d010168 B8410 | 环境受限 | 共享 | 2.1.333 · 1338 | `` Fixed Claude Desktop's Code tab showing no notice until a reload when a background command or agent finished while Claude was idle `` | 功能与兼容 | Windows · 批量核对 7 · 需官方桌面空闲窗口，验证后台任务结束事件到达时能否立即刷新。 [验收](Windows验收/CC-333-bd2d010168/验收记录.md) |
| CC-333-b0a488d8db B8392 | 已核对待复现 | 共享 | 2.1.333 · 1320 | `` Fixed the desktop app and other SDK hosts not being told when some "Always allow" rules could not be saved to their settings file `` | 功能与兼容 | Windows · 批量核对 7 · 待在只读设置目录选择始终允许，核对 SDK 返回的保存错误和会话临时权限。 [验收](Windows验收/CC-333-b0a488d8db/验收记录.md) |
| CC-333-d447258c06 B8368 | 已核对待复现 | 共享 | 2.1.333 · 1295 | `` Fixed @-mentions in the desktop app's Code tab attaching the wrong file, or none, after Claude changed folder in a command `` | 功能与兼容 | Windows · 批量核对 7 · 数字区间已有桌面验证，仍需切换到含同名文件的第二个目录再比较附件正文。 [验收](Windows验收/CC-333-d447258c06/验收记录.md) |
| CC-332-3fc8c3ea63 B8165 | 环境受限 | 共享 | 2.1.332 · 1509 | `` Fixed a usage limit being reported as reached to Remote Control, IDE and SDK clients after it had already reset `` | 功能与兼容 | Windows · 批量核对 7 · 需额度重置事件以及可订阅的远程、IDE 和 SDK 客户端，核对旧状态清理。 [验收](Windows验收/CC-332-3fc8c3ea63/验收记录.md) |
| CC-330-69f230d221 B7925 | 环境受限 | 共享 | 2.1.330 · 1834 | `` Fixed some Claude Desktop sessions on third-party providers, other than scheduled tasks, ending a turn with "Prompt is too long" when a PDF larger than the context window followed a long conversation `` | 功能与兼容 | Windows · 批量核对 7 · 需第三方提供方的长会话与超窗口 PDF，观察是否仍能删减附件。 [验收](Windows验收/CC-330-69f230d221/验收记录.md) |
| CC-330-1832ac7b6d B7918 | 部分覆盖 | 共享 | 2.1.330 · 1825 | `` Fixed LSP tool calls and diagnostics failing when several calls or edits arrived while a language server was still starting `` | 功能与兼容 | Windows · 批量核对 7 · 启动退出和静默超时已有回归。并发请求与编辑发生在初始化过程中仍需独立验证。 [验收](Windows验收/CC-330-1832ac7b6d/验收记录.md) |
| CC-328-438d2dd7d9 B7652 | 环境受限 | 共享 | 2.1.328 · 2111 | `` Fixed Send now in the desktop app and SDK hosts telling Claude that a stopped web search found no results `` | 功能与兼容 | Windows · 批量核对 7 · 需要嵌入宿主在搜索期间立即发送，核对取消是否被当成搜索无结果。 [验收](Windows验收/CC-328-438d2dd7d9/验收记录.md) |
| CC-327-babf0ca607 B7488 | 环境受限 | 共享 | 2.1.327 · 2266 | `` Fixed messages sent from another session with "later" priority joining the running turn, instead of waiting for it to end, in Remote Control and Claude Desktop sessions `` | 功能与兼容 | Windows · 批量核对 7 · 需要能发送延迟消息的跨会话宿主，核验到达时间与实际入模轮次。 [验收](Windows验收/CC-327-babf0ca607/验收记录.md) |
| CC-326-92d1872cac B7237 | 环境受限 | 共享 | 2.1.326 · 2554 | `` Fixed Claude Desktop's Code tab blaming the internet connection when a certificate's signature couldn't be verified `` | 功能与兼容 | Windows · 批量核对 7 · 需受控证书签名失败的测试端，检查桌面对无效证书和网络中断的提示是否不同。 [验收](Windows验收/CC-326-92d1872cac/验收记录.md) |
| CC-326-e653e71387 B7233 | 已核对待复现 | 共享 | 2.1.326 · 2550 | `` Fixed typing landing in the wrong place in a question's note after going back to it or editing it in an external editor `` | 功能与兼容 | Windows · 批量核对 7 · 待在问题备注中多次返回及打开外部编辑器，核对光标与新插入文字的位置。 [验收](Windows验收/CC-326-e653e71387/验收记录.md) |
| CC-325-fa120e9456 B6949 | 部分覆盖 | Win+Linux | 2.1.325 · 2772 | `` Fixed the IDE welcome dialog showing Cmd+Esc for Quick Launch on Windows and Linux `` | 功能与兼容 | Windows · 批量核对 7 · 4878d602 按 IDE 和平台选择快捷键，已核对官方默认绑定，真实 IDE 待验。 [验收](Windows验收/CC-325-fa120e9456/验收记录.md) |
| CC-317-c733699d97 B6319 | 已核对待复现 | Win | 2.1.317 · 3620 | `` Windows: Fixed the session scratchpad and other temporary paths growing with your project's path length in sessions not started by Claude Desktop, which made repositories cloned into them hit the 260-character path limit `` | 功能与兼容 | Windows · 批量核对 7 · 待对比短路径与深工程目录下生成的会话临时路径长度和检出结果。 [验收](Windows验收/CC-317-c733699d97/验收记录.md) |
| CC-316-e1c39c8dfc B6225 | 环境受限 | 共享 | 2.1.316 · 3662 | `` Fixed `CLAUDE_CODE_AUTO_MODE_SERVER=1` being ignored in sessions started by a host application (such as Claude Desktop) behind a proxy or LLM gateway with experimental betas turned off `` | 功能与兼容 | Windows · 批量核对 7 · 缺自动模式宿主与网关组合，需核实关闭实验头后的服务端模式选择。 [验收](Windows验收/CC-316-e1c39c8dfc/验收记录.md) |
| CC-314-c0f42001f8 B6147 | 已核对待复现 | 共享 | 2.1.314 · 3744 | `` Fixed Claude being told only that a command was declined after you stopped it with Esc or Stop in a cloud session or the IDE; it now also hears that the command may have run `` | 功能与兼容 | Windows · 批量核对 7 · 需分别在命令启动前和开始运行后中断，对照回执是否说明可能已产生影响。 [验收](Windows验收/CC-314-c0f42001f8/验收记录.md) |
| CC-314-33e0d0fdc7 B6116 | 环境受限 | 共享 | 2.1.314 · 3713 | `` Fixed an administrator's TLS trust settings in managed settings not being applied in Claude Desktop sessions `` | 功能与兼容 | Windows · 批量核对 7 · 需管理员下发的 TLS 信任设置和受控证书服务，核对宿主实际使用的信任链。 [验收](Windows验收/CC-314-33e0d0fdc7/验收记录.md) |
| CC-310-44e446e63d B5978 | 已核对待复现 | 共享 | 2.1.310 · 3963 | `` Fixed a question's auto-continue timeout firing the moment the external editor closed after a long edit `` | 功能与兼容 | Windows · 批量核对 7 · 需长时间停留在外部编辑器，确认回到问题界面后剩余计时仍可用。 [验收](Windows验收/CC-310-44e446e63d/验收记录.md) |
| CC-309-1744efe18d B5925 | 已核对待复现 | 共享 | 2.1.309 · 4008 | `` Fixed sessions renamed with `/rename` appearing to other sessions under a generated name after a VS Code window reload or a non-interactive `--resume` `` | 功能与兼容 | Windows · 批量核对 7 · 需重载 IDE 或非交互恢复后从另一会话读取自定义标题，核验是否被生成标题覆盖。 [验收](Windows验收/CC-309-1744efe18d/验收记录.md) |
| CC-300-2f5ae11a15 B5607 | 环境受限 | 共享 | 2.1.300 · 4387 | `` Fixed the diff view in Claude Desktop and Remote Control sessions not noticing a conflicted cherry-pick or revert in reftable repositories `` | 功能与兼容 | Windows · 批量核对 7 · 需要远程和桌面会话配合 reftable 冲突仓库，检查差异视图中的冲突状态。 [验收](Windows验收/CC-300-2f5ae11a15/验收记录.md) |
| CC-299-c1761ab9fb B5479 | 已核对待复现 | 共享 | 2.1.299 · 4526 | `` Fixed images attached while Claude is working (VS Code, desktop app, SDK) being sent at full size, which led to repeated image errors in long conversations `` | 功能与兼容 | Windows · 批量核对 7 · 待在执行期间排队发送图片，核对实际入模尺寸及长会话重复图片错误。 [验收](Windows验收/CC-299-c1761ab9fb/验收记录.md) |
| CC-299-19c3f2fbeb B5446 | 环境受限 | 共享 | 2.1.299 · 4493 | `` Fixed scheduled wakeups (ScheduleWakeup) not firing while a background task was running in Agent SDK, IDE and `claude remote-control` sessions `` | 功能与兼容 | Windows · 批量核对 7 · 需能触发定时唤醒的 SDK 或远程宿主，对照后台任务执行期间的唤醒投递。 [验收](Windows验收/CC-299-19c3f2fbeb/验收记录.md) |
| CC-296-92799e774d B5380 | 环境受限 | 共享 | 2.1.296 · 4689 | `` Fixed `/code-review` ending on a raw JSON array in cloud sessions, the Agent SDK and IDE integrations; the findings now print as a numbered list `` | 功能与兼容 | Windows · 批量核对 7 · 需有代码审查返回结构化结果的宿主，核对结尾正文是否为编号清单。 [验收](Windows验收/CC-296-92799e774d/验收记录.md) |
| CC-290-187fea2ebf B4996 | 环境受限 | Win | 2.1.290 · 5131 | `` Fixed slow or failed startup since 2.1.285 under SDK hosts such as the VS Code extension when managed settings deny reads of many paths on a slow filesystem (notably Windows drives under WSL) `` | 功能与兼容 | Windows · 批量核对 7 · 需真实慢文件系统与大量托管拒绝规则，测量宿主启动到第一次请求的耗时。 [验收](Windows验收/CC-290-187fea2ebf/验收记录.md) |
| CC-284-e09a8edfca B4440 | 已核对待复现 | 共享 | 2.1.284 · 5736 | `` Fixed sessions launched without the `SendMessage` tool (such as by Claude Desktop) still being told to message other sessions with it `` | 功能与兼容 | Windows · 批量核对 7 · 需关闭跨会话工具后检查工具清单与系统说明是否一致，避免向模型建议不可用操作。 [验收](Windows验收/CC-284-e09a8edfca/验收记录.md) |
| CC-280-636bb29a27 B4005 | 已核对待复现 | 共享 | 2.1.280 · 6182 | `` Fixed a model switch made from a host app (Claude Desktop, VS Code, SDK) while Claude is working causing a prompt-cache miss on the next prompt `` | 功能与兼容 | Windows · 批量核对 7 · 待在正在运行的请求期间切换模型，对照下一轮模型、缓存及正在执行的工具。 [验收](Windows验收/CC-280-636bb29a27/验收记录.md) |
| CC-277-aae2366380 B3916 | 环境受限 | 共享 | 2.1.277 · 6295 | `` Fixed being unexpectedly logged out when an older Claude Code build (for example an IDE extension's bundled CLI) runs on the same machine as the current one `` | 功能与兼容 | Windows · 批量核对 7 · 需独立的双版本安装与测试身份，核对旧客户端运行后新会话登录状态。 [验收](Windows验收/CC-277-aae2366380/验收记录.md) |
| CC-268-4fe313b4c7 B3460 | 环境受限 | 共享 | 2.1.268 · 6884 | `` Fixed entitled users being told a model is restricted after restart or in the Desktop Code tab when a cached model-access denial was stale `` | 功能与兼容 | Windows · 批量核对 7 · 缺模型访问授权可变的测试账号，待验证重启后旧拒绝缓存何时失效。 [验收](Windows验收/CC-268-4fe313b4c7/验收记录.md) |
| CC-234-4b7c65d363 B2613 | 环境受限 | 共享 | 2.1.234 · 7876 | `` Fixed a case where an IDE diff tab closing during a permission re-prompt could answer the new prompt with the previous input `` | 功能与兼容 | Windows · 批量核对 7 · 需 IDE 差异标签在重新询问时关闭，对照旧标签和新提示的输入归属。 [验收](Windows验收/CC-234-4b7c65d363/验收记录.md) |
| CC-217-1c99532f01 B2267 | 环境受限 | 共享 | 2.1.217 · 8269 | `` Fixed corporate mTLS, TLS-verify, OAuth scope, and proxy settings being ignored in Claude Desktop sessions `` | 功能与兼容 | Windows · 批量核对 7 · 需企业证书、代理和受限 OAuth 测试账号，分别验证宿主继承的配置项。 [验收](Windows验收/CC-217-1c99532f01/验收记录.md) |
| CC-208-74340bfbcc B2034 | 已核对待复现 | 共享 | 2.1.208 · 8538 | `` Fixed "Change directory" in SDK hosts (e.g. Claude Desktop) failing with "A turn is in progress" on idle sessions that have a running background task `` | 功能与兼容 | Windows · 批量核对 7 · 待仅有后台任务运行时切换 SDK 目录，核验空闲状态与下一轮读取根目录。 [验收](Windows验收/CC-208-74340bfbcc/验收记录.md) |
| CC-163-4bb24b7083 B1459 | 已核对待复现 | 共享 | 2.1.163 · 9227 | `` Fixed clicking Stop on a background-task chip in the desktop app not clearing the chip when the underlying process was already gone `` | 功能与兼容 | Windows · 批量核对 7 · 需先让后台进程自然退出后点击停止，检查任务列表与输入框标签同步移除。 [验收](Windows验收/CC-163-4bb24b7083/验收记录.md) |
| CC-162-bd483c0ae2 B1430 | 部分覆盖 | 共享 | 2.1.162 · 9251 | `` Fixed the LSP tool's `workspaceSymbol` operation returning no results; it now accepts a `query` parameter and passes it to the language server `` | 功能与兼容 | Windows · 批量核对 7 · 67a4b251 支持 workspaceSymbol 查询参数并保留默认空查询，官方真实插件和 Moss 模块通过，插件发现待验。 [验收](Windows验收/CC-162-bd483c0ae2/验收记录.md) |
| CC-111-9319f89324 B445 | 已核对待复现 | 共享 | 2.1.111 · 10379 | `` Fixed LSP diagnostics from before an edit appearing after it, causing the model to re-read files it just edited `` | 功能与兼容 | Windows · 批量核对 7 · 待在编辑前后分别发布不同版本的诊断，核验过期条目不会再次发送。 [验收](Windows验收/CC-111-9319f89324/验收记录.md) |
| CC-101-9329e53a50 B295 | 环境受限 | 共享 | 2.1.101 · 10519 | `` Fixed a command injection vulnerability in the POSIX `which` fallback used by LSP binary detection `` | 功能与兼容 | Windows · 批量核对 7 · 当前为原生 Windows，需在 POSIX 宿主验证语言服务程序定位的参数传递边界。 [验收](Windows验收/CC-101-9329e53a50/验收记录.md) |
| CC-326-ba74bba0ba B7216 | 环境受限 | 共享 | 2.1.326 · 2533 | `` Fixed Claude editing `~/.claude/keybindings.json`, which has no effect in Claude Desktop, when asked to change a shortcut there `` | 交互呈现 | Windows · 批量核对 7 · 需要官方桌面会话与终端各自配置目录，核实快捷键修改落点。 [验收](Windows验收/CC-326-ba74bba0ba/验收记录.md) |
| CC-281-fca996c50c B4164 | 已核对待复现 | 共享 | 2.1.281 · 6061 | `` Fixed one-line pastes showing on their own lines in the sent message for prompts from VS Code or Remote Control and for expanded paste placeholders `` | 交互呈现 | Windows · 批量核对 7 · 待比较扩展输入、远程输入与展开占位符三种单行粘贴的最终消息布局。 [验收](Windows验收/CC-281-fca996c50c/验收记录.md) |
| CC-274-4908e3444e B3758 | 环境受限 | 共享 | 2.1.274 · 6500 | `` Fixed clickable links to local file paths doing nothing in VS Code and other terminals that require a `file://` URI `` | 交互呈现 | Windows · 批量核对 7 · 需能消费本地文件 URI 的 IDE 与外部终端，核对带空格路径的链接目标。 [验收](Windows验收/CC-274-4908e3444e/验收记录.md) |
| CC-144-e25d963612 B1105 | 已核对待复现 | 共享 | 2.1.144 · 9605 | `` Fixed model selection not applying when changed via the IDE model picker or `applyFlagSettings` after startup `` | 交互呈现 | Windows · 批量核对 7 · 需在启动后应用设置并切换模型，核验后续实际请求使用的模型。 [验收](Windows验收/CC-144-e25d963612/验收记录.md) |
| CC-132-d79d392d10 B814 | 环境受限 | 共享 | 2.1.132 · 9926 | `` Fixed external SIGINT (e.g. IDE stop button, `kill -INT`) not running graceful shutdown — terminal modes are now restored and the `--resume` hint is printed instead of an abrupt exit `` | 交互呈现 | Windows · 批量核对 7 · 需外部信号发送端和终端模式采集，比较 IDE 停止与键盘退出时恢复提示。 [验收](Windows验收/CC-132-d79d392d10/验收记录.md) |

<a id="pending-13"></a>
### 终端界面（239）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-d39e9802f9 B9304 | 已核对待复现 | 共享 | 2.1.340 · 319 | `` Fixed Ctrl+C and Ctrl+D doing nothing at some prompts, such as the ones about Chrome and Remote Control `` | 功能与兼容 | Windows · 批量核对 7 · 需在首次运行和浏览器提示分别发退出键，核验当前对话框和进程状态。 [验收](Windows验收/CC-340-d39e9802f9/验收记录.md) |
| CC-339-f819a2494b B9190 | 已核对待复现 | 共享 | 2.1.339 · 393 | `` Fixed Ctrl+B not moving a command to the background when pressed in the command's first seconds `` | 功能与兼容 | Windows · 批量核对 7 · 待在命令开始第一秒内转入后台，核对交接前后是否使用同一任务编号。 [验收](Windows验收/CC-339-f819a2494b/验收记录.md) |
| CC-339-c6400b90d4 B9186 | 已核对待复现 | 共享 | 2.1.339 · 389 | `` Fixed a multi-line paste being sent line by line when a slow connection interrupts it `` | 功能与兼容 | Windows · 批量核对 7 · 待拆分多行粘贴的开始、正文与结束标记并插入延迟，对照实际提交次数。 [验收](Windows验收/CC-339-c6400b90d4/验收记录.md) |
| CC-335-0ab1fd8231 B8783 | 已核对待复现 | 共享 | 2.1.335 · 839 | `` Fixed `/model` listing no gateway models when the gateway returned `"display_name": null` for one of them `` | 功能与兼容 | Windows · 批量核对 7 · 需让测试网关同时返回空显示名和有效模型，检查选择器是否保留有效条目。 [验收](Windows验收/CC-335-0ab1fd8231/验收记录.md) |
| CC-335-08c6e935f6 B8780 | 已核对待复现 | 共享 | 2.1.335 · 836 | `` Fixed dropping an image whose file name has an apostrophe pasting its path instead of attaching it, in terminals that quote dropped paths `` | 功能与兼容 | Windows · 批量核对 7 · 待对带单引号文件名生成的终端拖入文本进行解析，核对图片与字符串附件类型。 [验收](Windows验收/CC-335-08c6e935f6/验收记录.md) |
| CC-334-13c3fc03af B8662 | 已核对待复现 | 共享 | 2.1.334 · 1043 | `` Fixed pasted text being swallowed when a key chord such as Ctrl+X was waiting for its second key `` | 功能与兼容 | Windows · 批量核对 7 · 待在组合键等待第二个按键时触发粘贴，核对正文是否完整保留。 [验收](Windows验收/CC-334-13c3fc03af/验收记录.md) |
| CC-334-752b07caa3 B8639 | 已核对待复现 | 共享 | 2.1.334 · 1016 | `` Fixed full-width digits not choosing an option in questions with previews `` | 功能与兼容 | Windows · 批量核对 7 · 需在带预览的问题中按全角数字，比较选择结果与 ASCII 数字。 [验收](Windows验收/CC-334-752b07caa3/验收记录.md) |
| CC-334-1b201e1463 B8591 | 已核对待复现 | 共享 | 2.1.334 · 966 | `` Fixed @-mentions picked from the menu finding no agent when the agent's name contains "agent-" `` | 功能与兼容 | Windows · 批量核对 7 · 需从菜单插入含标点的代理名，比较菜单值和最终解析出的代理标识。 [验收](Windows验收/CC-334-1b201e1463/验收记录.md) |
| CC-333-b114dcdd89 B8428 | 已核对待复现 | 共享 | 2.1.333 · 1356 | `` Fixed ctrl+x tab switching to a hidden panel instead of focusing the one on screen when several panels are open `` | 功能与兼容 | Windows · 批量核对 7 · 需同时打开多个面板再隐藏其中一个，检查组合键是否只切换到可见目标。 [验收](Windows验收/CC-333-b114dcdd89/验收记录.md) |
| CC-333-b368012a3b B8359 | 已核对待复现 | 共享 | 2.1.333 · 1286 | `` Fixed a queued message being sent without the interrupted tool's result when pressing Esc while a tool was running `` | 功能与兼容 | Windows · 批量核对 8 · 工具运行中按 Esc 后核对被中断的结果块与排队输入的先后顺序。 [验收](Windows验收/CC-333-b368012a3b/验收记录.md) |
| CC-332-861bbb7af2 B8213 | 已核对待复现 | 共享 | 2.1.332 · 1560 | `` Fixed pasted links and relative paths ending in an image file name appearing late and swallowing an Enter pressed right after `` | 功能与兼容 | Windows · 批量核对 8 · 分别粘贴图片链接与相对路径后立即回车，需核验异步识别完成前的提交行为。 [验收](Windows验收/CC-332-861bbb7af2/验收记录.md) |
| CC-330-f4bd90d3aa B7928 | 已核对待复现 | 共享 | 2.1.330 · 1837 | `` Fixed markdown hiding a character or two after bold or italic text when a backslash came before an emoji later in the paragraph `` | 功能与兼容 | Windows · 批量核对 8 · 需将反斜线、表情和强调标记放在同段，逐字符核对闭合标记后的文本。 [验收](Windows验收/CC-330-f4bd90d3aa/验收记录.md) |
| CC-328-9b227ff4a0 B7678 | 已核对待复现 | 共享 | 2.1.328 · 2137 | `` Fixed `/exit` and Ctrl+D describing running work differently, and `/exit` warning about a workflow that had stopped `` | 功能与兼容 | Windows · 批量核对 8 · 在有活动任务和已完成工作流时，需比较退出命令与快捷键对任务清单的描述。 [验收](Windows验收/CC-328-9b227ff4a0/验收记录.md) |
| CC-328-5bfdb4ec38 B7659 | 已核对待复现 | 共享 | 2.1.328 · 2118 | `` Fixed an image path pasted into a `!` command becoming an attachment `` | 功能与兼容 | Windows · 批量核对 8 · 待在 Shell 模式粘贴本地图片路径，检查命令参数与附件列表是否重复处理。 [验收](Windows验收/CC-328-5bfdb4ec38/验收记录.md) |
| CC-327-6d8cb90bdd B7530 | 已核对待复现 | 共享 | 2.1.327 · 2308 | `` Fixed question dialogs naming ctrl+g after the external editor key was rebound `` | 功能与兼容 | Windows · 批量核对 8 · 需重绑外部编辑器按键，核对问题对话框显示的快捷键及真实触发键。 [验收](Windows验收/CC-327-6d8cb90bdd/验收记录.md) |
| CC-327-77941236f6 B7446 | 环境受限 | 共享 | 2.1.327 · 2220 | `` Fixed a half-typed `!` command running on an extra Enter after the usage limit menu `` | 功能与兼容 | Windows · 批量核对 8 · 缺真实额度等待入口，需检查退出菜单后多余回车是否执行未完的命令。 [验收](Windows验收/CC-327-77941236f6/验收记录.md) |
| CC-326-ba036cbc41 B7286 | 环境受限 | 共享 | 2.1.326 · 2603 | `` Fixed joined emoji pushing rows out of place in GNU screen `` | 功能与兼容 | Windows · 批量核对 8 · 需 GNU screen 终端，核对连接符表情的光标宽度与后续行位置。 [验收](Windows验收/CC-326-ba036cbc41/验收记录.md) |
| CC-326-e058d1aad9 B7231 | 已核对待复现 | 共享 | 2.1.326 · 2548 | `` Fixed Esc over typed text cancelling a pending `/loop` `` | 功能与兼容 | Windows · 批量核对 8 · 待在存在待触发循环和非空草稿时按 Esc，核对清空输入和取消循环的优先级。 [验收](Windows验收/CC-326-e058d1aad9/验收记录.md) |
| CC-326-06d7bb8b4a B7229 | 已核对待复现 | 共享 | 2.1.326 · 2546 | `` Fixed a rebound `chat:submit` key doing nothing while the slash command or @ file menu was open `` | 功能与兼容 | Windows · 批量核对 8 · 需改绑提交键并展开命令和文件候选菜单，核验确认事件归属。 [验收](Windows验收/CC-326-06d7bb8b4a/验收记录.md) |
| CC-326-fd849b35f4 B7105 | 已核对待复现 | 共享 | 2.1.326 · 2422 | `` Fixed an edited typed answer to Claude's question sending the old text when you moved on without pressing Enter `` | 功能与兼容 | Windows · 批量核对 8 · 编辑自定义答案后直接切换问题，核验最终提交是否保留最新正文。 [验收](Windows验收/CC-326-fd849b35f4/验收记录.md) |
| CC-326-aeee46505e B7104 | 已核对待复现 | 共享 | 2.1.326 · 2421 | `` Fixed pasted text and images being dropped when ↑ recalls a draft cleared with Esc Esc `` | 功能与兼容 | Windows · 批量核对 8 · 待连续两次 Esc 后上键召回，比较文本和图片引用及实际附件内容。 [验收](Windows验收/CC-326-aeee46505e/验收记录.md) |
| CC-326-13656aec93 B7103 | 环境受限 | 共享 | 2.1.326 · 2420 | `` Fixed the usage limit menu erasing your draft and opening while you were typing `` | 功能与兼容 | Windows · 批量核对 8 · 需模拟真实额度事件与持续输入重叠，核对菜单时机和输入缓冲内容。 [验收](Windows验收/CC-326-13656aec93/验收记录.md) |
| CC-326-23560eeaf7 B7089 | 环境受限 | 共享 | 2.1.326 · 2405 | `` Fixed an extra Enter at the end of setup accepting the offer to make auto mode the default `` | 功能与兼容 | Windows · 批量核对 8 · 需首次启动时可用的自动模式邀请，核实上一页遗留回车未被当成授权。 [验收](Windows验收/CC-326-23560eeaf7/验收记录.md) |
| CC-325-3d7ccc00a2 B6962 | 已核对待复现 | 共享 | 2.1.325 · 2785 | `` Fixed a second Enter in the exit dialog stopping background work after the move to the background was refused `` | 功能与兼容 | Windows · 批量核对 8 · 待让转后台失败后再次回车，核验运行任务是否仍然保留。 [验收](Windows验收/CC-325-3d7ccc00a2/验收记录.md) |
| CC-323-be3db36535 B6808 | 环境受限 | 共享 | 2.1.323 · 3036 | `` Fixed a wait chosen in the usage limit menu silently moving to a later reset when its request was refused; the menu now opens `` | 功能与兼容 | Windows · 批量核对 8 · 需连续两次限额和不同重置时间，复验等待选择是否需要用户再次确认。 [验收](Windows验收/CC-323-be3db36535/验收记录.md) |
| CC-323-6e81ebc524 B6691 | 已核对待复现 | 共享 | 2.1.323 · 2919 | `` Fixed the last key of a key chord, such as Enter in ctrl+x enter, acting on a dialog's text field when the chord's own action isn't available there `` | 功能与兼容 | Windows · 批量核对 8 · 组合键在当前弹窗无可用动作时，核验末键是否又被文本框单独消费。 [验收](Windows验收/CC-323-6e81ebc524/验收记录.md) |
| CC-316-a448392e03 B6220 | 已核对待复现 | 共享 | 2.1.316 · 3657 | `` Fixed prompts containing invisible characters needing a second Enter to send; plain prompts now send cleaned on the first Enter, and commands still wait for review `` | 功能与兼容 | Windows · 批量核对 8 · 需比较带不可见字符的普通输入与命令输入，分别记录清理后的首次提交行为。 [验收](Windows验收/CC-316-a448392e03/验收记录.md) |
| CC-311-5780a1b495 B6024 | 环境受限 | 共享 | 2.1.311 · 3899 | `` Fixed long hidden thinking being cut off as idle on Google Vertex AI, Microsoft Foundry and Claude Platform on AWS, where the endpoint sends thinking progress updates `` | 功能与兼容 | Windows · 批量核对 8 · 需 Vertex、Foundry 或 AWS 模型端的推理进度事件，核对长时间无可见正文的空闲超时。 [验收](Windows验收/CC-311-5780a1b495/验收记录.md) |
| CC-304-9650090be3 B5793 | 已核对待复现 | 共享 | 2.1.304 · 4200 | `` Fixed notes typed into a multiple-choice question with previews being cut off with "…" in terminals under about 100 columns, hiding what was typed (anthropics/claude-code#82768) `` | 功能与兼容 | Windows · 批量核对 8 · 在不足 100 列的窗口输入长备注，比较预览显示与最终提交值。 [验收](Windows验收/CC-304-9650090be3/验收记录.md) |
| CC-296-e3df8bbd1f B5361 | 已核对待复现 | 共享 | 2.1.296 · 4669 | `` Fixed toasts and notifications waiting unseen for as long as the `/diff` panel or dialog was open `` | 功能与兼容 | Windows · 批量核对 8 · 需在差异面板保持打开时投递通知，核验展示时间和清除顺序。 [验收](Windows验收/CC-296-e3df8bbd1f/验收记录.md) |
| CC-295-fd9806921f B5254 | 已核对待复现 | 共享 | 2.1.295 · 4773 | `` Fixed Esc not stopping a self-paced `/loop` that was moved to the background with `←`; cancelling a pending wakeup now shows a notice `` | 功能与兼容 | Windows · 批量核对 8 · 将自主循环转后台后按 Esc，需核对待唤醒项与取消提示。 [验收](Windows验收/CC-295-fd9806921f/验收记录.md) |
| CC-293-fa39f63d5b B5194 | 已核对待复现 | 共享 | 2.1.293 · 4914 | `` Fixed pasted text that begins and ends with the same words sometimes being sent to Claude as if it had been typed `` | 功能与兼容 | Windows · 批量核对 8 · 需两次粘贴首尾相同但中间内容不同的文本，核对去重和提交正文。 [验收](Windows验收/CC-293-fa39f63d5b/验收记录.md) |
| CC-292-cffce898f6 B5118 | 已核对待复现 | 共享 | 2.1.292 · 4976 | `` Fixed `/add-dir` path box letting Shift+Enter or a paste add a line break, and treating fast-typed "tab", "up" or "down" as those keys `` | 功能与兼容 | Windows · 批量核对 8 · 待在添加目录框分别粘贴换行和连续输入方向键名称，检查单行限制与键名识别。 [验收](Windows验收/CC-292-cffce898f6/验收记录.md) |
| CC-290-ab3b46628d B5026 | 环境受限 | 共享 | 2.1.290 · 5161 | `` Fixed file names containing line breaks being displayed incorrectly in file tool errors and permission prompts `` | 功能与兼容 | Windows · 批量核对 8 · 原生 Windows 文件名不支持换行，需在支持该名称的文件系统复验路径显示和错误提示。 [验收](Windows验收/CC-290-ab3b46628d/验收记录.md) |
| CC-289-e19ced9c80 B4901 | 已核对待复现 | 共享 | 2.1.289 · 5255 | `` Fixed text with a tab, a stray escape and a C1 control, or a short text with a tab and CRLF line endings, drawing over the rows below it `` | 功能与兼容 | Windows · 批量核对 8 · 需以制表符、控制字符、CRLF 三组组合检查渲染行宽和下一行位置。 [验收](Windows验收/CC-289-e19ced9c80/验收记录.md) |
| CC-284-0469fcda64 B4445 | 已核对待复现 | 共享 | 2.1.284 · 5741 | `` Fixed `/loop` status updates in self-paced mode often not being shown because Claude wrote them only in its reasoning; Claude now writes each update, and the outcome when the loop stops, as visible text `` | 功能与兼容 | Windows · 批量核对 8 · 需对比循环推理块和可见输出，核验每次进度更新及最终停止理由。 [验收](Windows验收/CC-284-0469fcda64/验收记录.md) |
| CC-283-d76c44e761 B4346 | 环境受限 | 共享 | 2.1.283 · 5829 | `` Fixed permission dialogs in screen-reader mode reading quoted commands and paths as if they were the dialog's own text `` | 功能与兼容 | Windows · 批量核对 8 · 需真实屏幕阅读器捕获审批窗口的朗读顺序，区分引用内容和对话框提示。 [验收](Windows验收/CC-283-d76c44e761/验收记录.md) |
| CC-281-8cbf8be316 B4178 | 已核对待复现 | 共享 | 2.1.281 · 6075 | `` Fixed Esc interrupting the running turn instead of deselecting the selected agent-panel row `` | 功能与兼容 | Windows · 批量核对 8 · 待在选中代理行时按 Esc，确认先取消选中并保留当前轮。 [验收](Windows验收/CC-281-8cbf8be316/验收记录.md) |
| CC-281-09ae686cd8 B4166 | 已核对待复现 | 共享 | 2.1.281 · 6063 | `` Fixed pressing Shift+Tab twice quickly landing on the wrong permission mode `` | 功能与兼容 | Windows · 批量核对 8 · 快速重复切换两次，需比对最终权限模式和逐次切换的一致性。 [验收](Windows验收/CC-281-09ae686cd8/验收记录.md) |
| CC-281-81dbc142ee B4154 | 环境受限 | 共享 | 2.1.281 · 6051 | `` Fixed Alt+T and `/config` offering to turn thinking off on models that can't; thinking now stays on there, with a one-line reason in place of the switch `` | 功能与兼容 | Windows · 批量核对 8 · 需声明不允许关闭推理的模型，分别核对快捷键和配置菜单的可用状态。 [验收](Windows验收/CC-281-81dbc142ee/验收记录.md) |
| CC-280-53d526444f B4003 | 已核对待复现 | 共享 | 2.1.280 · 6180 | `` Fixed the invisible-character cleanup removing the zero-width non-joiner that Persian and Arabic text uses to attach a suffix to a Latin word or number, such as the plural of "PDF" `` | 功能与兼容 | Windows · 批量核对 8 · 待在波斯语和阿拉伯语中组合数字、拉丁字母与零宽非连接符，逐码位比较输入和请求。 [验收](Windows验收/CC-280-53d526444f/验收记录.md) |
| CC-274-ded08d4ab2 B3761 | 已核对待复现 | 共享 | 2.1.274 · 6503 | `` Fixed AskUserQuestion preview mode dropping the highlighted option when submitting a note with Enter `` | 功能与兼容 | Windows · 批量核对 8 · 需在预览中选中选项后输入备注并回车，检查选项和说明是否同时提交。 [验收](Windows验收/CC-274-ded08d4ab2/验收记录.md) |
| CC-269-34c702b638 B3542 | 环境受限 | 共享 | 2.1.269 · 6785 | `` Fixed the managed settings approval dialog not naming the collector for a gRPC telemetry endpoint set without a scheme `` | 功能与兼容 | Windows · 批量核对 8 · 需要托管配置审批界面和无协议前缀的 gRPC 采集器地址，核对来源展示。 [验收](Windows验收/CC-269-34c702b638/验收记录.md) |
| CC-265-c82705e635 B3371 | 已核对待复现 | 共享 | 2.1.265 · 7052 | `` Fixed the `/config` dialog changing height when switching between its tabs `` | 功能与兼容 | Windows · 批量核对 8 · 需在不同设置标签之间切换，记录终端边界及标签栏相对位置。 [验收](Windows验收/CC-265-c82705e635/验收记录.md) |
| CC-261-9c1b515abe B3282 | 已核对待复现 | 共享 | 2.1.261 · 7087 | `` Fixed typed or pasted characters occasionally landing out of order or being dropped during fast input or key repeat `` | 功能与兼容 | Windows · 批量核对 8 · 需交错发送高速按键和方括号粘贴事件，比较输入缓冲顺序及最终请求。 [验收](Windows验收/CC-261-9c1b515abe/验收记录.md) |
| CC-259-4888bcbcb7 B3196 | 已核对待复现 | 共享 | 2.1.259 · 7242 | `` Fixed the file edit permission dialog sometimes showing a changed line cut short with no indication `` | 功能与兼容 | Windows · 批量核对 8 · 需在编辑确认界面使用超长单行变更，核对截短标记及查看全文入口。 [验收](Windows验收/CC-259-4888bcbcb7/验收记录.md) |
| CC-248-6d28efbabb B2959 | 已核对待复现 | 共享 | 2.1.248 · 7472 | `` Fixed model names in `/model` and fast-mode switch notices to render as code, so suffixes like `[1m]` display literally instead of as a link `` | 功能与兼容 | Windows · 批量核对 8 · 待提供带方括号后缀的模型名，核对菜单与切换提示的字面显示。 [验收](Windows验收/CC-248-6d28efbabb/验收记录.md) |
| CC-243-8cef5b3037 B2822 | 已核对待复现 | 共享 | 2.1.243 · 7646 | `` Fixed Ctrl+R history search and up-arrow history breaking when `~/.claude/history.jsonl` contains a malformed entry `` | 功能与兼容 | Windows · 批量核对 8 · 追加失败测试不含损坏历史记录。需在有效记录间插入异常行并比对两种历史入口。 [验收](Windows验收/CC-243-8cef5b3037/验收记录.md) |
| CC-243-e7f5e8adf2 B2810 | 环境受限 | 共享 | 2.1.243 · 7634 | `` Fixed `spellcheck` not underlining a misspelled word typed directly after an emoji `` | 功能与兼容 | Windows · 批量核对 8 · 需支持拼写标注的交互终端，比较表情后单词的码位偏移和标线位置。 [验收](Windows验收/CC-243-e7f5e8adf2/验收记录.md) |
| CC-239-68114ed1bd B2774 | 已核对待复现 | 共享 | 2.1.239 · 7728 | `` Fixed Ctrl+Backspace deleting one character instead of a word in search boxes `` | 功能与兼容 | Windows · 批量核对 8 · 需在搜索框输入多个词并按 Ctrl+Backspace，核验删除范围与光标。 [验收](Windows验收/CC-239-68114ed1bd/验收记录.md) |
| CC-235-9682740fab B2647 | 已核对待复现 | 共享 | 2.1.235 · 7837 | `` Fixed notebook cell delete/replace approval dialogs silently omitting the existing cell content when the notebook or cell could not be read; the dialog now says why `` | 功能与兼容 | Windows · 批量核对 8 · 待让单元读取失败并打开删除或替换确认，检查是否说明缺失原因。 [验收](Windows验收/CC-235-9682740fab/验收记录.md) |
| CC-234-4eb81023ba B2605 | 已核对待复现 | 共享 | 2.1.234 · 7868 | `` Fixed a `---` horizontal rule in rendered markdown running into the line after it `` | 功能与兼容 | Windows · 批量核对 8 · 待以分隔线紧跟普通段落和列表的输入检查独立换行。 [验收](Windows验收/CC-234-4eb81023ba/验收记录.md) |
| CC-223-f9abef65bb B2405 | 已核对待复现 | 共享 | 2.1.223 · 8109 | `` Fixed permission prompts so commands padded with tabs or invisible Unicode can no longer hide part of the command from the approval dialog `` | 功能与兼容 | Windows · 批量核对 8 · 需在审批预览中核验制表符和不可见字符的可见提示，逐段比对原始命令。 [验收](Windows验收/CC-223-f9abef65bb/验收记录.md) |
| CC-219-3833459658 B2331 | 环境受限 | 共享 | 2.1.219 · 8211 | `` Fixed screen-reader mode rewriting the entire input line on every keystroke instead of echoing only the typed character `` | 功能与兼容 | Windows · 批量核对 8 · 缺真实读屏环境，需记录连续输入时读屏事件是否反复朗读整行。 [验收](Windows验收/CC-219-3833459658/验收记录.md) |
| CC-207-b58271030a B1990 | 环境受限 | 共享 | 2.1.207 · 8565 | `` Fixed remote managed settings from a non-interactive run (`claude -p`, the SDK) being permanently recorded as consented without ever showing the security consent dialog `` | 功能与兼容 | Windows · 批量核对 8 · 需能下发远程策略的独立组织账号，核对无交互启动是否写入持久同意记录。 [验收](Windows验收/CC-207-b58271030a/验收记录.md) |
| CC-187-3a4d74c78b B1727 | 环境受限 | 共享 | 2.1.187 · 8908 | `` Fixed Esc, Ctrl-C, and Ctrl-D not working while `/share` is uploading `` | 功能与兼容 | Windows · 批量核对 8 · 缺独立的分享上传服务，需在等待响应时分别按 Esc、Ctrl+C 和 Ctrl+D 并检查取消。 [验收](Windows验收/CC-187-3a4d74c78b/验收记录.md) |
| CC-187-ac6314d6dd B1718 | 已核对待复现 | 共享 | 2.1.187 · 8899 | `` Fixed pasted Korean/CJK text turning into mojibake in terminals that deliver paste as per-byte extended-key events `` | 功能与兼容 | Windows · 批量核对 8 · 需分字节投递韩文和中文扩展按键事件，检查解码缓存跨块边界。 [验收](Windows验收/CC-187-ac6314d6dd/验收记录.md) |
| CC-181-d81d3d6a26 B1651 | 环境受限 | 共享 | 2.1.181 · 9006 | `` Fixed Ctrl+V showing "No image found in clipboard" instead of pasting when the clipboard contains text `` | 功能与兼容 | Windows · 批量核对 8 · 需有可隔离的系统剪贴板，分别验证普通文本和截图粘贴，保留用户剪贴板。 [验收](Windows验收/CC-181-d81d3d6a26/验收记录.md) |
| CC-147-c6220e3b60 B1167 | 已核对待复现 | 共享 | 2.1.147 · 9538 | `` Fixed `&` in `!` command output displaying as `&amp;`, which broke copy-pasting URLs from commands like `gcloud auth login` on headless machines `` | 功能与兼容 | Windows · 批量核对 8 · 待用含查询参数的离线 URL 作为命令输出，检查终端显示与复制是否保留与号。 [验收](Windows验收/CC-147-c6220e3b60/验收记录.md) |
| CC-143-f16c29e54d B1067 | 已核对待复现 | 共享 | 2.1.143 · 9653 | `` Fixed Esc/Ctrl+C not cancelling a pending `/loop` wakeup while Claude is idle between iterations `` | 功能与兼容 | Windows · 批量核对 8 · 在两次自主迭代之间取消唤醒，核对调度清单和下一次触发。 [验收](Windows验收/CC-143-f16c29e54d/验收记录.md) |
| CC-141-98f0d13e78 B1026 | 环境受限 | Win | 2.1.141 · 9760 | `` Fixed Windows Alt+V image paste reporting "no image found" when the clipboard contains a screenshot `` | 功能与兼容 | Windows · 批量核对 8 · 需 Windows 截图剪贴板和可交互终端，验证 Alt+V 读取图片的真实格式。 [验收](Windows验收/CC-141-98f0d13e78/验收记录.md) |
| CC-141-556af4e803 B996 | 已核对待复现 | 共享 | 2.1.141 · 9730 | `` Fixed prompts cancelled with Ctrl+C/Esc before any response being dropped from Up-arrow history `` | 功能与兼容 | Windows · 批量核对 8 · 已有历史追加失败测试，需在首个响应之前取消并用上键核对历史。 [验收](Windows验收/CC-141-556af4e803/验收记录.md) |
| CC-139-b369d02435 B950 | 已核对待复现 | 共享 | 2.1.139 · 9827 | `` Fixed fuzzy-match highlighting splitting emoji and astral-plane characters mid-pair `` | 功能与兼容 | Windows · 批量核对 8 · 待在模糊匹配起止位放置辅助平面字符，检查分段高亮是否保留完整代理对。 [验收](Windows验收/CC-139-b369d02435/验收记录.md) |
| CC-139-9899811616 B947 | 部分覆盖 | 共享 | 2.1.139 · 9824 | `` Fixed two-file diff snippets over-reporting the number of truncated lines by one `` | 功能与兼容 | Windows · 批量核对 8 · e6657b4c 修正差异摘要在行边界重复计数，整行和超长行测试通过，跨轮外部变更附件尚未命中。 [验收](Windows验收/CC-139-9899811616/验收记录.md) |
| CC-139-2fd027b2cb B940 | 已核对待复现 | 共享 | 2.1.139 · 9817 | `` Fixed pasting or dropping multiple images only inserting the last one `` | 功能与兼容 | Windows · 批量核对 8 · 需逐张检查连续粘贴和同时拖入多张图时的占位编号、发送顺序及附件数量。 [验收](Windows验收/CC-139-2fd027b2cb/验收记录.md) |
| CC-136-2c6fc98ecf B904 | 已核对待复现 | 共享 | 2.1.136 · 9896 | `` Fixed "Chat about this" on an `AskUserQuestion` dialog erasing the question text `` | 功能与兼容 | Windows · 批量核对 8 · 需在问题界面切换至继续讨论，比较原问题与回填输入的完整性。 [验收](Windows验收/CC-136-2c6fc98ecf/验收记录.md) |
| CC-136-bb41301b89 B882 | 已核对待复现 | 共享 | 2.1.136 · 9874 | `` Fixed tool error truncation marker showing a negative count for surrogate-pair strings `` | 功能与兼容 | Windows · 批量核对 8 · 待用大量双码元字符触发工具错误截短，核验剩余数量非负与实际截断位置。 [验收](Windows验收/CC-136-bb41301b89/验收记录.md) |
| CC-132-85e7811f3f B821 | 已核对待复现 | 共享 | 2.1.132 · 9933 | `` Fixed pasting text starting with `/` silently swallowing the input or triggering an unknown-command reply `` | 功能与兼容 | Windows · 批量核对 8 · 需在空输入框粘贴斜杠开头的文本，确认保留内容并检查命令分发事件。 [验收](Windows验收/CC-132-85e7811f3f/验收记录.md) |
| CC-129-e80d301705 B798 | 已核对待复现 | 共享 | 2.1.129 · 9975 | `` Fixed `/agents` Library list arrow-key navigation: the highlighted agent now stays visible when the list exceeds the viewport `` | 功能与兼容 | Windows · 批量核对 8 · 待在超过视口高度的代理列表连续移动选中行，核对可见范围。 [验收](Windows验收/CC-129-e80d301705/验收记录.md) |
| CC-128-c9992093d7 B765 | 已核对待复现 | 共享 | 2.1.128 · 10009 | `` Fixed tab navigation in `/config` stranding focus — the tab header now stays focused so arrows and Esc keep working `` | 功能与兼容 | Windows · 批量核对 8 · 需从设置内容切回标签栏，核验方向键和 Esc 的接收组件。 [验收](Windows验收/CC-128-c9992093d7/验收记录.md) |
| CC-128-ecc5430b05 B764 | 已核对待复现 | 共享 | 2.1.128 · 10008 | `` Fixed fenced code blocks inside list items carrying leading whitespace into the clipboard on copy-paste `` | 功能与兼容 | Windows · 批量核对 8 · 待复制列表内的代码块，检查嵌套缩进是否被当成正文空格。 [验收](Windows验收/CC-128-ecc5430b05/验收记录.md) |
| CC-119-67e4a057ad B600 | 已核对待复现 | Win+Mac | 2.1.119 · 10173 | `` Fixed pasting CRLF content (Windows clipboards, Xcode console) inserting an extra blank line between every line `` | 功能与兼容 | Windows · 批量核对 8 · 需要包含多种 CRLF 与单独回车的粘贴输入，核对行数及首尾换行。 [验收](Windows验收/CC-119-67e4a057ad/验收记录.md) |
| CC-118-4d7b2af3f4 B578 | 已核对待复现 | 共享 | 2.1.118 · 10239 | `` Fixed typeahead showing "No commands match" error when pasting file paths that start with `/` `` | 功能与兼容 | Windows · 批量核对 8 · 待在路径粘贴时记录命令建议和文件候选的出现顺序，检查异常提示。 [验收](Windows验收/CC-118-4d7b2af3f4/验收记录.md) |
| CC-113-6d414fb022 B483 | 已核对待复现 | 共享 | 2.1.113 · 10336 | `` Fixed exit confirmation dialog mislabeling one-shot scheduled tasks as recurring — now shows a countdown `` | 功能与兼容 | Windows · 批量核对 8 · 退出前同时创建一次性与重复测试任务，比较提示中的数量和类型。 [验收](Windows验收/CC-113-6d414fb022/验收记录.md) |
| CC-113-cd960109f6 B481 | 已核对待复现 | 共享 | 2.1.113 · 10334 | `` Fixed the "copied N chars" toast overcounting emoji and other multi-code-unit characters `` | 功能与兼容 | Windows · 批量核对 8 · 需分别对表情、组合字符和普通文本检查复制提示的长度单位。 [验收](Windows验收/CC-113-cd960109f6/验收记录.md) |
| CC-113-29d92f2ff8 B475 | 已核对待复现 | 共享 | 2.1.113 · 10328 | `` Fixed markdown tables breaking when a cell contains an inline code span with a pipe character `` | 功能与兼容 | Windows · 批量核对 8 · 已有表格行数回归，未覆盖单元内行内代码竖线的列拆分。 [验收](Windows验收/CC-113-29d92f2ff8/验收记录.md) |
| CC-94-57c81fe2a1 B184 | 已核对待复现 | 共享 | 2.1.94 · 10679 | `` Fixed Shift+Space inserting the literal word "space" instead of a space character in search inputs `` | 功能与兼容 | Windows · 批量核对 8 · 待在搜索框发送 Shift+Space，检查实际输入为一个空格。 [验收](Windows验收/CC-94-57c81fe2a1/验收记录.md) |
| CC-92-0df5328cec B163 | 已核对待复现 | 共享 | 2.1.92 · 10707 | `` Fixed `ctrl+e` jumping to the end of the next line when already at end of line in multiline prompts `` | 功能与兼容 | Windows · 批量核对 8 · 多行输入已位于行尾时调用移至行尾动作，需核对光标是否越行。 [验收](Windows验收/CC-92-0df5328cec/验收记录.md) |
| CC-89-cc99eecb0a B95 | 已核对待复现 | 共享 | 2.1.89 · 10785 | `` Fixed Devanagari and other combining-mark text being truncated in assistant output `` | 功能与兼容 | Windows · 批量核对 8 · 待用天城文和组合附标对照终端实际显示宽度与输出末尾。 [验收](Windows验收/CC-89-cc99eecb0a/验收记录.md) |
| CC-89-062a31be7d B93 | 已核对待复现 | 共享 | 2.1.89 · 10783 | `` Fixed notification `invalidates` not clearing the currently-displayed notification immediately `` | 功能与兼容 | Windows · 批量核对 8 · 需在现有通知显示期间投递使其失效的新事件，核验当前通知及时清除。 [验收](Windows验收/CC-89-062a31be7d/验收记录.md) |
| CC-337-9aabaa21c4 B9105 | 已核对待复现 | 共享 | 2.1.337 · 554 | `` Fixed missing terminal titles with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` set: each takes a model request, and `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` stops them (anthropics/claude-code#106307) `` | 交互呈现 | Windows · 批量核对 8 · 需分别设置非必要流量开关与标题禁用开关，记录标题写入及模型请求数。 [验收](Windows验收/CC-337-9aabaa21c4/验收记录.md) |
| CC-336-a8d8acf2a8 B8919 | 已核对待复现 | 共享 | 2.1.336 · 666 | `` Fixed shortened command output sometimes ending in part of a color code, such as `[38;2;105;120`, shown as text `` | 交互呈现 | Windows · 批量核对 8 · 待在颜色转义序列中间截断长输出，检查末尾有无残缺的可见控制码。 [验收](Windows验收/CC-336-a8d8acf2a8/验收记录.md) |
| CC-335-df0fcdacf5 B8781 | 已核对待复现 | 共享 | 2.1.335 · 837 | `` Fixed `/keybindings` and `/plan open` reporting a file as opened, and Ctrl+G doing nothing, when no editor is installed `` | 交互呈现 | Windows · 批量核对 8 · 在临时环境移除编辑器发现路径，核对打开失败时的提示和 Ctrl+G 行为。 [验收](Windows验收/CC-335-df0fcdacf5/验收记录.md) |
| CC-334-3371baf528 B8634 | 已核对待复现 | 共享 | 2.1.334 · 1011 | `` Fixed path suggestions, in the prompt and the `/add-dir` dialog, showing results for older text over what you typed since `` | 交互呈现 | Windows · 批量核对 8 · 需让前一次路径查询晚于第二次返回，核对输入框和添加目录界面采用最新结果。 [验收](Windows验收/CC-334-3371baf528/验收记录.md) |
| CC-334-cf576ed1a7 B8627 | 已核对待复现 | 共享 | 2.1.334 · 1004 | `` Fixed `/stats` leaving out today where daylight saving time skips midnight, and showing no models after switching date range while scrolled `` | 交互呈现 | Windows · 批量核对 8 · 需切换至午夜跳时的时区，核对日期范围及模型列表滚动位置。 [验收](Windows验收/CC-334-cf576ed1a7/验收记录.md) |
| CC-334-9ac1bdbfb8 B8577 | 环境受限 | 共享 | 2.1.334 · 952 | `` Fixed the computer use permissions panel: it now updates as you grant each permission, names your terminal, and opens one window for Accessibility `` | 交互呈现 | Windows · 批量核对 8 · 缺 macOS 辅助功能授权环境，待在逐项授权时检查面板刷新与系统窗口数量。 [验收](Windows验收/CC-334-9ac1bdbfb8/验收记录.md) |
| CC-333-607c3d20f3 B8361 | 环境受限 | Win | 2.1.333 · 1288 | `` Fixed the prompt staying on "Pasting…" and ignoring Enter on WSL and Windows when the clipboard never answered `` | 交互呈现 | Windows · 批量核对 8 · 需可控制阻塞的剪贴板读取进程，核对超时后输入框能否重新提交。 [验收](Windows验收/CC-333-607c3d20f3/验收记录.md) |
| CC-331-64f7679660 B8026 | 已核对待复现 | 共享 | 2.1.331 · 1655 | `` Fixed the first-run theme list showing too few themes in short windows, and /usage and other tall screens coming out garbled there `` | 交互呈现 | Windows · 批量核对 8 · 待在低高度终端检查主题候选、长页面可滚动区域和底栏位置。 [验收](Windows验收/CC-331-64f7679660/验收记录.md) |
| CC-330-6e99c2bcba B7915 | 已核对待复现 | 共享 | 2.1.330 · 1822 | `` Fixed the system prompt keeping the earlier model's instructions when the model was changed after `/context` but before the first message `` | 交互呈现 | Windows · 批量核对 8 · 需在查看上下文后、首条消息前切换模型，比较模型专属系统指令。 [验收](Windows验收/CC-330-6e99c2bcba/验收记录.md) |
| CC-330-645b99739f B7887 | 环境受限 | Win+Linux | 2.1.330 · 1794 | `` Fixed the first prompt after a sleep of two minutes or more waiting three minutes on a connection that had died, on Linux and WSL `` | 交互呈现 | Windows · 批量核对 8 · 需 Linux 或 WSL 休眠与断开的持久连接，验证唤醒后第一次调用的等待时间。 [验收](Windows验收/CC-330-645b99739f/验收记录.md) |
| CC-329-fcd26f5cd3 B7821 | 已核对待复现 | 共享 | 2.1.329 · 2003 | `` Fixed prompt suggestions sometimes showing placeholder text such as `_(no suggestion)_` `` | 交互呈现 | Windows · 批量核对 8 · 待模拟空建议的占位标记响应，检查输入框是否误显示原始标记。 [验收](Windows验收/CC-329-fcd26f5cd3/验收记录.md) |
| CC-329-cb021add17 B7764 | 已核对待复现 | 共享 | 2.1.329 · 1946 | `` Fixed `/code-review` stopping at a permission prompt, on most models, to look for a `~/.claude/CLAUDE.md` that doesn't exist `` | 交互呈现 | Windows · 批量核对 8 · 需在用户说明文件缺失时执行审查，检查是否对不存在的文件发起读取审批。 [验收](Windows验收/CC-329-cb021add17/验收记录.md) |
| CC-328-34281b779f B7662 | 环境受限 | 共享 | 2.1.328 · 2121 | `` Fixed wrong or missing colors inside GNU screen `` | 交互呈现 | Windows · 批量核对 8 · 缺 GNU screen 环境，需复核颜色能力探测和实际终端色阶。 [验收](Windows验收/CC-328-34281b779f/验收记录.md) |
| CC-328-ebe4370389 B7660 | 已核对待复现 | 共享 | 2.1.328 · 2119 | `` Fixed Ctrl+C showing no exit warning while the `?` shortcuts list is open `` | 交互呈现 | Windows · 批量核对 8 · 在帮助列表打开时按 Ctrl+C，核对首次警告和二次退出。 [验收](Windows验收/CC-328-ebe4370389/验收记录.md) |
| CC-327-de224e916f B7532 | 已核对待复现 | 共享 | 2.1.327 · 2310 | `` Fixed `/config` saying the dialog was dismissed instead of "Set theme to …" after changing the theme `` | 交互呈现 | Windows · 批量核对 8 · 需从配置面板切换主题后关闭，核验退出摘要是否准确反映更改。 [验收](Windows验收/CC-327-de224e916f/验收记录.md) |
| CC-327-cd8f39f4e9 B7526 | 环境受限 | 共享 | 2.1.327 · 2304 | `` Fixed a number and Enter typed too early at an agent's plan approval in screen reader mode causing the next number to be dropped too `` | 交互呈现 | Windows · 批量核对 8 · 需启用读屏模式的代理计划审批，核对提前输入数字及回车对下一条输入的影响。 [验收](Windows验收/CC-327-cd8f39f4e9/验收记录.md) |
| CC-327-f7afbedd04 B7518 | 已核对待复现 | 共享 | 2.1.327 · 2296 | `` Fixed up and down losing the cursor's column over a short or blank line `` | 交互呈现 | Windows · 批量核对 8 · 待跨越短行和空行上下移动，检查回到长行后能否恢复目标列。 [验收](Windows验收/CC-327-f7afbedd04/验收记录.md) |
| CC-327-c692f98729 B7505 | 已核对待复现 | 共享 | 2.1.327 · 2283 | `` Fixed lists that load their rows late sometimes ignoring Enter and the arrow keys `` | 交互呈现 | Windows · 批量核对 8 · 需延迟加载可选行，核验列表出现后回车与方向键的分发。 [验收](Windows验收/CC-327-c692f98729/验收记录.md) |
| CC-327-54d6f56170 B7504 | 已核对待复现 | 共享 | 2.1.327 · 2282 | `` Fixed Esc being ignored on a permission prompt that had just appeared `` | 交互呈现 | Windows · 批量核对 8 · 需要在权限提示出现的首帧投递 Esc，核对是否取消当前审批。 [验收](Windows验收/CC-327-54d6f56170/验收记录.md) |
| CC-327-ec6a1a3620 B7496 | 已核对待复现 | 共享 | 2.1.327 · 2274 | `` Fixed `/statusline` writing to `~/.claude/settings.json` when `CLAUDE_CONFIG_DIR` points to another folder `` | 交互呈现 | Windows · 批量核对 8 · 待指定独立配置根目录后修改状态栏配置，比较实际写入路径和默认目录。 [验收](Windows验收/CC-327-ec6a1a3620/验收记录.md) |
| CC-327-349b8af865 B7485 | 环境受限 | 共享 | 2.1.327 · 2263 | `` Fixed Claude reporting a background agent as still running when it had waited 30 seconds or more on a permission prompt in the desktop app, on the web and in the SDK `` | 交互呈现 | Windows · 批量核对 8 · 需跨端带审批等待的后台代理，观察超过 30 秒时的真实状态提示。 [验收](Windows验收/CC-327-349b8af865/验收记录.md) |
| CC-327-b3ca00ee51 B7460 | 已核对待复现 | 共享 | 2.1.327 · 2234 | `` Fixed pasted images being dropped when the prompt starts with a file path such as `/tmp/a.txt` `` | 交互呈现 | Windows · 批量核对 8 · 需在绝对路径开头的输入中粘贴图片，核对发送时的文件和媒体块。 [验收](Windows验收/CC-327-b3ca00ee51/验收记录.md) |
| CC-326-ac95599f93 B7268 | 已核对待复现 | 共享 | 2.1.326 · 2585 | `` Fixed the spinner tip flashing back and the screen bouncing as a reply finished `` | 交互呈现 | Windows · 批量核对 8 · 待在响应结束时采集连续终端帧，检查提示闪烁和内容位置变化。 [验收](Windows验收/CC-326-ac95599f93/验收记录.md) |
| CC-326-4af17986ae B7235 | 已核对待复现 | 共享 | 2.1.326 · 2552 | `` Fixed "paste again to expand" hiding the middle of a paste longer than 10,000 characters in fullscreen mode, and a prompt collapsing while you type past that length `` | 交互呈现 | Windows · 批量核对 8 · 待全屏展开超过一万字符的重复粘贴，比较中间段及提交前后长度。 [验收](Windows验收/CC-326-4af17986ae/验收记录.md) |
| CC-326-eaea113f7a B7234 | 已核对待复现 | 共享 | 2.1.326 · 2551 | `` Fixed the "paste again to expand" hint hiding the mode and "esc to interrupt" after a paste was sent or deleted `` | 交互呈现 | Windows · 批量核对 8 · 需在长粘贴提交后采集底栏，确认模式和中断提示未被遮挡。 [验收](Windows验收/CC-326-eaea113f7a/验收记录.md) |
| CC-326-3adc15c0ad B7225 | 已核对待复现 | 共享 | 2.1.326 · 2542 | `` Fixed long `/btw` answers looking finished and ignoring PgUp, PgDn, Home, End and the mouse wheel `` | 交互呈现 | Windows · 批量核对 8 · 需让侧问答超过多个视口，核对翻页、首尾跳转和鼠标滚动。 [验收](Windows验收/CC-326-3adc15c0ad/验收记录.md) |
| CC-326-d056a8b2a2 B7222 | 已核对待复现 | 共享 | 2.1.326 · 2539 | `` Fixed the "done" line showing after a turn that failed or was refused at a permission prompt `` | 交互呈现 | Windows · 批量核对 8 · 待在工具失败、拒绝和成功三种结局比较完成行出现条件。 [验收](Windows验收/CC-326-d056a8b2a2/验收记录.md) |
| CC-326-83b8957657 B7218 | 已核对待复现 | 共享 | 2.1.326 · 2535 | `` Fixed the suggested next prompt sometimes being a bare tag, such as `<signal type="empty" />` `` | 交互呈现 | Windows · 批量核对 8 · 需让测试网关仅返回空标签，检查建议栏与提交输入是否过滤。 [验收](Windows验收/CC-326-83b8957657/验收记录.md) |
| CC-326-795f3eee68 B7212 | 已核对待复现 | 共享 | 2.1.326 · 2529 | `` Fixed `claude -p` showing nothing in the terminal while it retried an overloaded or failing API request, or when it failed with its text output redirected or captured `` | 交互呈现 | Windows · 批量核对 8 · 待以可重试的本地故障响应对照终端与输出重定向，核验等待期间和最终错误提示。 [验收](Windows验收/CC-326-795f3eee68/验收记录.md) |
| CC-326-1f7152a82d B7210 | 已核对待复现 | 共享 | 2.1.326 · 2527 | `` Fixed `[Image #N]` landing in the middle of a word when typing right after pasting, and a pasted image not being sent after deleting its placeholder and pasting it back with Ctrl+Y `` | 交互呈现 | Windows · 批量核对 9 · 需在粘贴后立即输入并撤回图片占位符，再用 Ctrl+Y 恢复，核对光标、图片编号和发送内容。 [验收](Windows验收/CC-326-1f7152a82d/验收记录.md) |
| CC-326-0f8bf3b5eb B7202 | 已核对待复现 | 共享 | 2.1.326 · 2519 | `` Fixed the screen going blank and dropping keys after picking a model in `/model`, and `/model <alias>` and `/effort <level>` briefly hiding the prompt and dropping letters typed right after `` | 交互呈现 | Windows · 批量核对 9 · 需在模型及努力等级切换后连续输入，核查提示框恢复和首批字符的顺序。 [验收](Windows验收/CC-326-0f8bf3b5eb/验收记录.md) |
| CC-326-cabe9106ea B7193 | 已核对待复现 | 共享 | 2.1.326 · 2510 | `` Fixed `/clear --help` and other built-in commands running at an idle prompt instead of showing usage; added `/help <command>` `` | 交互呈现 | Windows · 批量核对 9 · 待在只有隔离历史的 CLI 中核对内置命令帮助入口，确认没有实际执行清空操作。 [验收](Windows验收/CC-326-cabe9106ea/验收记录.md) |
| CC-326-890671c67a B7191 | 已核对待复现 | 共享 | 2.1.326 · 2508 | `` Fixed `/model` showing your saved model as "Default (recommended)": Default now names your plan's default model, and choosing it in the terminal switches you back to that default `` | 交互呈现 | Windows · 批量核对 9 · 需对照已保存模型、计划默认模型和选择默认项后的首个实际请求。 [验收](Windows验收/CC-326-890671c67a/验收记录.md) |
| CC-326-00ce47e526 B7174 | 已核对待复现 | 共享 | 2.1.326 · 2491 | `` Fixed stopped and failed agents looking like running ones in the agent rows under the prompt, or showing "Done" when run in parallel, and a stopped agent's last command still showing "Running…" `` | 交互呈现 | Windows · 批量核对 9 · 启动多个并行任务后分别停止和模拟失败，待比较底栏、任务行和最后命令的终态。 [验收](Windows验收/CC-326-00ce47e526/验收记录.md) |
| CC-326-7df20ebb43 B7106 | 已核对待复现 | 共享 | 2.1.326 · 2423 | `` Fixed going back to a question you answered from its list putting the cursor on the first option, where Enter replaced your answer `` | 交互呈现 | Windows · 批量核对 9 · 需先选择非首项，再返回并直接确认，检查已选答案和焦点是否一致。 [验收](Windows验收/CC-326-7df20ebb43/验收记录.md) |
| CC-326-b7c9e67e0a B7097 | 已核对待复现 | 共享 | 2.1.326 · 2414 | `` Fixed `claude purge` hiding its prompts when stdout is redirected, where one unseen Enter could delete a project's data; they now show on the terminal `` | 交互呈现 | Windows · 批量核对 9 · 需在临时项目重定向标准输出，核对主动清理命令是否仍向控制终端显示问题。 [验收](Windows验收/CC-326-b7c9e67e0a/验收记录.md) |
| CC-325-0a1487b685 B6953 | 已核对待复现 | 共享 | 2.1.325 · 2776 | `` Fixed `claude -p` text output on a terminal passing control sequences other than text styling; pipes and files are unchanged `` | 交互呈现 | Windows · 批量核对 9 · 需用无副作用的模拟输出比较交互终端和管道，核验除文字样式外的控制序列处理。 [验收](Windows验收/CC-325-0a1487b685/验收记录.md) |
| CC-325-25916b2e44 B6940 | 已核对待复现 | 共享 | 2.1.325 · 2763 | `` Fixed focus view hiding the reply to your prompt when a scheduled task replied after it `` | 交互呈现 | Windows · 批量核对 9 · 需在用户回复与定时任务回复相邻时切换焦点视图，核对前者仍可见。 [验收](Windows验收/CC-325-25916b2e44/验收记录.md) |
| CC-323-6d36350fc7 B6794 | 已核对待复现 | 共享 | 2.1.323 · 3022 | `` Fixed the model picker and `/model` showing a picked effort level that `CLAUDE_CODE_EFFORT_LEVEL` overrides `` | 交互呈现 | Windows · 批量核对 9 · 需同时设置环境变量与菜单选择，核对界面有效等级和请求实际值。 [验收](Windows验收/CC-323-6d36350fc7/验收记录.md) |
| CC-323-38fdebe860 B6790 | 环境受限 | 共享 | 2.1.323 · 3018 | `` Fixed screen reader mode dropping dictated or pasted text, and emoji, typed into an answer to a question or permission prompt `` | 交互呈现 | Windows · 批量核对 9 · 缺原生读屏、听写和粘贴的组合环境，需逐项核对答案框的字符保留。 [验收](Windows验收/CC-323-38fdebe860/验收记录.md) |
| CC-323-5e53beb274 B6711 | 环境受限 | 共享 | 2.1.323 · 2939 | `` Fixed a case where some `lsof` commands ran without a permission prompt `` | 交互呈现 | Windows · 批量核对 9 · 需具备 lsof 的原生系统及公告对应选项组合，核对实际询问结果。 [验收](Windows验收/CC-323-5e53beb274/验收记录.md) |
| CC-323-856b75eafc B6683 | 已核对待复现 | 共享 | 2.1.323 · 2911 | `` Fixed a memory spike at the next prompt after Claude changed a very large file `` | 交互呈现 | Windows · 批量核对 9 · 大文件补丁已有计数回归，仍需在下一次提示载入外部变更时采集内存峰值。 [验收](Windows验收/CC-323-856b75eafc/验收记录.md) |
| CC-321-0b6df44b36 B6610 | 已核对待复现 | 共享 | 2.1.321 · 3258 | `` Fixed prompt suggestions making extra API requests when the model replied with a tool call `` | 交互呈现 | Windows · 批量核对 9 · 需让建议模型返回工具调用并统计后续请求，核实未重复生成建议。 [验收](Windows验收/CC-321-0b6df44b36/验收记录.md) |
| CC-321-69f01c0a7d B6592 | 环境受限 | 共享 | 2.1.321 · 3240 | `` Fixed screen reader mode y/n questions taking as yes a stray "y" at the end of text typed as the question opened `` | 交互呈现 | Windows · 批量核对 9 · 需在读屏终端中向弹窗出现前的输入末尾追加字母，核实不会触发权限确认。 [验收](Windows验收/CC-321-69f01c0a7d/验收记录.md) |
| CC-321-d12585a98e B6577 | 已核对待复现 | 共享 | 2.1.321 · 3225 | `` Fixed a command's panel sometimes not coming back after a dialog closed, leaving no panel or prompt on screen until the next redraw `` | 交互呈现 | Windows · 批量核对 9 · 待在命令面板上再开弹窗并退出，核对面板恢复与键盘焦点。 [验收](Windows验收/CC-321-d12585a98e/验收记录.md) |
| CC-319-43224745da B6461 | 已核对待复现 | 共享 | 2.1.319 · 3370 | `` Fixed needless permission prompts for read-only commands wrapped in a plain `timeout DURATION`, such as `timeout 30 rg foo` `` | 交互呈现 | Windows · 批量核对 9 · 需对照普通只读程序与 timeout 加时长包装后的审批行为，保留路径规则检查。 [验收](Windows验收/CC-319-43224745da/验收记录.md) |
| CC-319-974d8621d3 B6453 | 环境受限 | 共享 | 2.1.319 · 3362 | `` Fixed Ctrl+G not opening the external editor while typing an "Other" answer to a question in screen reader mode `` | 交互呈现 | Windows · 批量核对 9 · 缺读屏与外部编辑器联动的会话，需在自定义答案编辑时验证 Ctrl+G。 [验收](Windows验收/CC-319-974d8621d3/验收记录.md) |
| CC-319-3469fb23af B6430 | 已核对待复现 | 共享 | 2.1.319 · 3339 | `` Fixed `/context` sending its full visual grid to Claude on every later turn; Claude now reads only the table `` | 交互呈现 | Windows · 批量核对 9 · 需比较执行上下文查看命令后两轮请求里的可视网格和文字表格副本数。 [验收](Windows验收/CC-319-3469fb23af/验收记录.md) |
| CC-318-ec3fc0db36 B6338 | 已核对待复现 | 共享 | 2.1.318 · 3471 | `` Fixed permission prompts being answered by keys typed just after sending a message, or before a slow prompt appeared `` | 交互呈现 | Windows · 批量核对 9 · 需延迟权限提示并预先发送键盘事件，核对确认键不会被新对话框复用。 [验收](Windows验收/CC-318-ec3fc0db36/验收记录.md) |
| CC-317-843de75987 B6320 | 环境受限 | 共享 | 2.1.317 · 3621 | `` Gateway: Fixed the status line and `/usage` showing a developer's own spend limit as 100% used after their group's pooled budget ran out `` | 交互呈现 | Windows · 批量核对 9 · 需独立团队共享额度和个人额度的网关测试账号，核对两类状态提示。 [验收](Windows验收/CC-317-843de75987/验收记录.md) |
| CC-317-26a6bf5b60 B6301 | 已核对待复现 | 共享 | 2.1.317 · 3602 | `` Fixed Ctrl+C stopping all running background agents when pressed to clear typed text at the prompt `` | 交互呈现 | Windows · 批量核对 9 · 需在有草稿及后台代理时按 Ctrl+C，核对只清空输入且后台进程继续。 [验收](Windows验收/CC-317-26a6bf5b60/验收记录.md) |
| CC-316-e70893e662 B6233 | 已核对待复现 | 共享 | 2.1.316 · 3670 | `` Fixed first-run setup dropping words from the security notes and the terminal-setup explanation in narrow terminals `` | 交互呈现 | Windows · 批量核对 9 · 待在极窄窗口重放首次设置，逐段核对安全提示与终端配置说明末尾。 [验收](Windows验收/CC-316-e70893e662/验收记录.md) |
| CC-314-601f000ba9 B6125 | 已核对待复现 | 共享 | 2.1.314 · 3722 | `` Fixed markdown tables jumping between grid and stacked layouts on half-typed rows while streaming, and long tables falling back to raw pipes `` | 交互呈现 | Windows · 批量核对 9 · 已有完整长表格回归，尚需对照逐字符流入半行时的布局切换和未完表格。 [验收](Windows验收/CC-314-601f000ba9/验收记录.md) |
| CC-311-43d4d2f442 B6035 | 环境受限 | 共享 | 2.1.311 · 3910 | `` Fixed plan approval in screen reader mode sending feedback you had dismissed with Escape `` | 交互呈现 | Windows · 批量核对 9 · 需读屏模式计划审批和非空反馈，再取消并核对反馈未发出。 [验收](Windows验收/CC-311-43d4d2f442/验收记录.md) |
| CC-311-eb754c2028 B6018 | 已核对待复现 | 共享 | 2.1.311 · 3893 | `` Fixed pasting text that mentions an image file, such as `! open /tmp/shot.png` or `/review look at /tmp/shot.png`, attaching the image and dropping its path from the prompt `` | 交互呈现 | Windows · 批量核对 9 · 待将图片路径置于完整命令和普通句子中，比较输入正文与附件列表。 [验收](Windows验收/CC-311-eb754c2028/验收记录.md) |
| CC-309-c5e62b003e B5941 | 已核对待复现 | 共享 | 2.1.309 · 4024 | `` Fixed the "Waiting for API response" hint flickering behind gateways that send only keepalive pings: routes off Anthropic's backend now wait 45 seconds `` | 交互呈现 | Windows · 批量核对 9 · 需要可控心跳间隔的本地模型服务，对照不同路由的等待提示触发时间。 [验收](Windows验收/CC-309-c5e62b003e/验收记录.md) |
| CC-307-8b029ed167 B5866 | 已核对待复现 | 共享 | 2.1.307 · 4076 | `` Fixed the `prompt-caching-scope` beta header being sent behind custom `ANTHROPIC_BASE_URL` gateways and on Foundry, where it has no effect `` | 交互呈现 | Windows · 批量核对 9 · 需分别检查自定义网关和托管提供方请求头，重点核对缓存作用域开关。 [验收](Windows验收/CC-307-8b029ed167/验收记录.md) |
| CC-304-27398544fc B5790 | 已核对待复现 | 共享 | 2.1.304 · 4197 | `` Fixed `/effort status`, `/effort ultracode` and the prompt's effort indicator showing a guessed effort level when `CLAUDE_CODE_EFFORT_LEVEL` is `auto` or `unset` and no level is sent `` | 交互呈现 | Windows · 批量核对 9 · 待比较环境值 auto、unset 和缺省时的提示等级及请求是否携带 effort。 [验收](Windows验收/CC-304-27398544fc/验收记录.md) |
| CC-304-58f341c985 B5767 | 环境受限 | Win | 2.1.304 · 4174 | `` Fixed `rm -r` of a mounted drive or a folder at its top level (`/Volumes`, `/media`, WSL's `/mnt/c`) not getting the safety prompt that `rm -rf /Applications` gets `` | 交互呈现 | Windows · 批量核对 9 · 缺原生挂载盘和 WSL 挂载点样本。只对路径分类器做判定，不执行删除。 [验收](Windows验收/CC-304-58f341c985/验收记录.md) |
| CC-302-a4e2a1925d B5739 | 已核对待复现 | 共享 | 2.1.302 · 4269 | `` Fixed an emoji that a link starts inside wrapping one column too wide, which hid it in question previews and turned tables into lists `` | 交互呈现 | Windows · 批量核对 9 · 需将超链接样式边界放在连接表情内部，对照问题预览和表格中的单元宽度。 [验收](Windows验收/CC-302-a4e2a1925d/验收记录.md) |
| CC-299-e60a52af67 B5507 | 已核对待复现 | 共享 | 2.1.299 · 4554 | `` Fixed permission prompts cutting off or wrapping too early when the reason text contains keycap or joined emoji `` | 交互呈现 | Windows · 批量核对 9 · 待在审批原因加入键帽与连接表情，比较终端列数和换行位置。 [验收](Windows验收/CC-299-e60a52af67/验收记录.md) |
| CC-299-c4eef3f678 B5502 | 已核对待复现 | 共享 | 2.1.299 · 4549 | `` Fixed Enter answering a question or permission prompt that had been held back while you typed an unsent message `` | 交互呈现 | Windows · 批量核对 9 · 需在未发送草稿阻挡弹窗期间按回车，核对草稿提交和新问题的确认顺序。 [验收](Windows验收/CC-299-c4eef3f678/验收记录.md) |
| CC-299-6a570b66bc B5495 | 已核对待复现 | 共享 | 2.1.299 · 4542 | `` Fixed text cut in the middle beside wide characters leaving a cell unused or being cut twice, and an emoji vanishing where a color changed inside it `` | 交互呈现 | Windows · 批量核对 9 · 需把颜色切换点置于双宽字符和表情中间，检查截断结果的显示格数。 [验收](Windows验收/CC-299-6a570b66bc/验收记录.md) |
| CC-296-0743302a3a B5388 | 已核对待复现 | 共享 | 2.1.296 · 4697 | `` Fixed `claude purge` leaving a prompt in the history file when its text held a Unicode line or paragraph separator (U+2028, U+2029) `` | 交互呈现 | Windows · 批量核对 9 · 待在隔离历史文件内构造 Unicode 行及段分隔符，验证清理仅影响目标提示。 [验收](Windows验收/CC-296-0743302a3a/验收记录.md) |
| CC-295-614dea5617 B5250 | 已核对待复现 | 共享 | 2.1.295 · 4769 | `` Fixed Claude stopping at the end of the current tool when text typed in the prompt cancelled backgrounding with `←`; Claude now keeps working in the foreground `` | 交互呈现 | Windows · 批量核对 9 · 后台切换未完成时输入新字符，需核实工具结束后原任务仍在前台继续。 [验收](Windows验收/CC-295-614dea5617/验收记录.md) |
| CC-295-7437a2b1d0 B5245 | 已核对待复现 | 共享 | 2.1.295 · 4764 | `` Fixed a link address shown as text being hidden by a colour or conceal style a reply left on, including where it wraps in a table or a question preview `` | 交互呈现 | Windows · 批量核对 9 · 需在链接前设置样式并在窄窗口换行，核验表格和问题预览中的地址可见性。 [验收](Windows验收/CC-295-7437a2b1d0/验收记录.md) |
| CC-293-90c95cc0af B5171 | 已核对待复现 | 共享 | 2.1.293 · 4891 | `` Fixed `/model` effort ←/→ wrapping past the highest or lowest level, which could accidentally save Low as a model's default effort `` | 交互呈现 | Windows · 批量核对 9 · 待在模型菜单的等级两端连续使用方向键，核对选中值和持久化默认值。 [验收](Windows验收/CC-293-90c95cc0af/验收记录.md) |
| CC-292-a886ad4e04 B5119 | 环境受限 | 共享 | 2.1.292 · 4977 | `` Fixed fast typing, input-method text and decomposed accents being dropped while a prompt footer row was selected, and `!` leaving the row selected `` | 交互呈现 | Windows · 批量核对 9 · 需要原生 IME 与底栏选中状态，分别输入组合重音和感叹号，检查焦点切换。 [验收](Windows验收/CC-292-a886ad4e04/验收记录.md) |
| CC-292-98c0055d8b B5116 | 已核对待复现 | 共享 | 2.1.292 · 4974 | `` Fixed some pasted text reaching Claude as typed text when several pastes overlapped in one prompt `` | 交互呈现 | Windows · 批量核对 9 · 待快速连续粘贴多段文本，按发送结果中的输入来源与完整性验证重叠片段。 [验收](Windows验收/CC-292-98c0055d8b/验收记录.md) |
| CC-290-765617057f B5015 | 已核对待复现 | 共享 | 2.1.290 · 5150 | `` Fixed two pastes that overlap in one prompt being sent to the model partly as typed text instead of as one pasted block `` | 交互呈现 | Windows · 批量核对 9 · 需保留同一提示内两段部分重叠的粘贴记录，比较展开次序和正文边界。 [验收](Windows验收/CC-290-765617057f/验收记录.md) |
| CC-290-7c9cd058bf B4961 | 已核对待复现 | 共享 | 2.1.290 · 5096 | `` Fixed Read deny rules not applying to image paths pasted or dragged into the prompt, or to file names listed for an @-mentioned folder `` | 交互呈现 | Windows · 批量核对 9 · 已有目录链接权限目标回归，仍要验证拖入图片与文件夹提及都遵守 Read 拒绝规则。 [验收](Windows验收/CC-290-7c9cd058bf/验收记录.md) |
| CC-288-61d0d69c95 B4862 | 环境受限 | 共享 | 2.1.288 · 5330 | `` Fixed `/permissions` in screen reader mode: typing a rule's number now picks it instead of opening the search box `` | 交互呈现 | Windows · 批量核对 9 · 缺读屏权限列表的数字选择入口，需对比编号选择与搜索框焦点。 [验收](Windows验收/CC-288-61d0d69c95/验收记录.md) |
| CC-288-7452bccf4f B4857 | 已核对待复现 | 共享 | 2.1.288 · 5325 | `` Fixed the "What should Claude do instead?" hint showing on the Interrupted row after sending queued messages with ctrl+enter `` | 交互呈现 | Windows · 批量核对 9 · 待以立即发送提交排队消息，检查中断行是否仍错误要求替代操作。 [验收](Windows验收/CC-288-7452bccf4f/验收记录.md) |
| CC-288-a35794ab1d B4845 | 环境受限 | Win | 2.1.288 · 5313 | `` Fixed the keyboard not working on Windows after Claude Code restarts itself (first sign-in to a Claude apps gateway, provider setup, `/tui`) `` | 交互呈现 | Windows · 批量核对 9 · 需 Windows 自重启及首次登录环境，验证重启后终端键盘模式恢复。 [验收](Windows验收/CC-288-a35794ab1d/验收记录.md) |
| CC-282-de34236e6d B4278 | 已核对待复现 | 共享 | 2.1.282 · 5928 | `` Fixed a stale character left in the last column of a diff when a redrawn line's CJK character or emoji wrapped to the next row `` | 交互呈现 | Windows · 批量核对 9 · 待在差异末列用宽字符和表情交替重绘，核验上一帧最后一格已清除。 [验收](Windows验收/CC-282-de34236e6d/验收记录.md) |
| CC-281-8930d334ba B4177 | 已核对待复现 | 共享 | 2.1.281 · 6074 | `` Fixed a mouse click on an agent-panel row leaving the keyboard cursor on the previously selected row `` | 交互呈现 | Windows · 批量核对 9 · 需点击不同代理行后使用方向键，核对鼠标与键盘的选中对象。 [验收](Windows验收/CC-281-8930d334ba/验收记录.md) |
| CC-281-3a2dee98ed B4155 | 已核对待复现 | 共享 | 2.1.281 · 6052 | `` Fixed `/context` total leaving out messages added since the last response; it now matches its categories and can read higher than the status line `` | 交互呈现 | Windows · 批量核对 9 · 需在上次响应后追加消息再查看上下文，比较分类合计与实际发送前的总数。 [验收](Windows验收/CC-281-3a2dee98ed/验收记录.md) |
| CC-280-6196b89f30 B4000 | 已核对待复现 | 共享 | 2.1.280 · 6177 | `` Fixed a stray `n` closing dialogs and a stray `y` confirming them; Enter and Esc accept and cancel (bind `y`/`n` to `confirm:yes`/`confirm:no` in `keybindings.json` to restore) `` | 交互呈现 | Windows · 批量核对 9 · 需比较未绑定与显式绑定的确认键，核验普通字母输入不会误关闭弹窗。 [验收](Windows验收/CC-280-6196b89f30/验收记录.md) |
| CC-275-efac4981d0 B3833 | 已核对待复现 | 共享 | 2.1.275 · 6388 | `` Fixed a restored memory file's age note changing between requests after a compaction or resume, which caused prompt cache misses `` | 交互呈现 | Windows · 批量核对 9 · 需在恢复及压缩前后比对同一记忆文件的时间说明与请求缓存前缀。 [验收](Windows验收/CC-275-efac4981d0/验收记录.md) |
| CC-274-8d941cfdc7 B3785 | 已核对待复现 | 共享 | 2.1.274 · 6527 | `` Fixed the Edit permission prompt preview sometimes showing a different location than the approved edit in files with multi-byte characters `` | 交互呈现 | Windows · 批量核对 9 · 需在多字节文本前置变更后比较预览行号与获准编辑的实际位置。 [验收](Windows验收/CC-274-8d941cfdc7/验收记录.md) |
| CC-273-a1002aec14 B3734 | 已核对待复现 | 共享 | 2.1.273 · 6651 | `` [Code Review] Fixed a whole REVIEW.md being ignored because of an @-mention, a code span wrapped across lines, or a backticked HTML tag; only lines linking to changed files are withheld `` | 交互呈现 | Windows · 批量核对 9 · 待构造包含跨行代码及提及的审查说明，检查与变更文件无关的段落是否保留。 [验收](Windows验收/CC-273-a1002aec14/验收记录.md) |
| CC-273-c91e500bac B3703 | 部分覆盖 | 共享 | 2.1.273 · 6604 | `` Fixed `permissions.blockReadsOutsideWorkingDirectories`: a memory directory chosen by a repository's settings is no longer loaded into the prompt, recalled, indexed, or used by memory extraction `` | 交互呈现 | Codex（Windows） 74427129 限制开启时不加载项目本地指定的自动记忆，CLI 和桌面通过，后台索引和提取未完整实测。[验收](Windows验收/CC-273-c91e500bac/验收记录.md) |
| CC-271-8e7f7af547 B3648 | 已核对待复现 | 共享 | 2.1.271 · 6706 | `` Fixed text fields outside the main prompt moving a leading `!` to the end of what you typed (`!foo` came out as `foo!`) `` | 交互呈现 | Windows · 批量核对 9 · 在非主输入框首位输入感叹号并接续文字，需比对实际编辑缓冲中的顺序。 [验收](Windows验收/CC-271-8e7f7af547/验收记录.md) |
| CC-271-d703eebf49 B3647 | 已核对待复现 | 共享 | 2.1.271 · 6705 | `` Fixed the `/add-dir` path input: the left and right arrow keys now move the cursor, and Enter adds only the typed path instead of also adding the highlighted completion `` | 交互呈现 | Windows · 批量核对 9 · 需在添加目录时移动光标后确认，核对只使用手工输入而非候选值。 [验收](Windows验收/CC-271-d703eebf49/验收记录.md) |
| CC-269-5f0942b0cd B3549 | 已核对待复现 | 共享 | 2.1.269 · 6792 | `` Fixed prompt suggestions being dropped for text in Japanese, Chinese, Thai and other languages written without spaces between words `` | 交互呈现 | Windows · 批量核对 9 · 待提供中日韩文与泰文的无空格短建议，核查显示条件和可选中状态。 [验收](Windows验收/CC-269-5f0942b0cd/验收记录.md) |
| CC-269-c020fc41b0 B3530 | 已核对待复现 | 共享 | 2.1.269 · 6773 | `` Fixed the prompt cache being partially invalidated on the turn after a response was cut off at the output-token limit and automatically resumed `` | 交互呈现 | Windows · 批量核对 9 · 需让模型达到输出上限并自动续写，比较后一轮请求复用的缓存前缀。 [验收](Windows验收/CC-269-c020fc41b0/验收记录.md) |
| CC-268-1d0443da05 B3468 | 已核对待复现 | 共享 | 2.1.268 · 6892 | `` Fixed `@` file and `/` command suggestions not appearing after recalling a previous prompt with the up arrow and editing it `` | 交互呈现 | Windows · 批量核对 9 · 待从历史召回后增加文件或命令前缀，确认候选菜单跟随编辑位置出现。 [验收](Windows验收/CC-268-1d0443da05/验收记录.md) |
| CC-267-2da264114a B3399 | 环境受限 | 共享 | 2.1.267 · 6969 | `` Fixed `/context` and other local command output rendering blank on mobile clients `` | 交互呈现 | Windows · 批量核对 9 · 需移动客户端与会话输出同步，检查本地命令的非空内容是否正确送达。 [验收](Windows验收/CC-267-2da264114a/验收记录.md) |
| CC-265-51f234de5b B3363 | 环境受限 | 共享 | 2.1.265 · 7044 | `` Fixed two-key keyboard shortcuts cancelling silently when the second key arrived more than a second later, as happens inside tmux; they now wait 3 seconds and show a notice when they time out `` | 交互呈现 | Windows · 批量核对 9 · 需 tmux 或有可控键盘延迟的终端，验证两键间隔及超时提示。 [验收](Windows验收/CC-265-51f234de5b/验收记录.md) |
| CC-265-e3f966a365 B3350 | 已核对待复现 | 共享 | 2.1.265 · 7031 | `` Fixed resume after the previous process died while a tool was running: the last prompt is no longer rewritten, and the interrupted tool call is kept and marked interrupted `` | 交互呈现 | Windows · 批量核对 9 · 待在临时进程运行工具时中止，恢复后比较原始提示及未完成工具标记。 [验收](Windows验收/CC-265-e3f966a365/验收记录.md) |
| CC-261-b555b859db B3301 | 已核对待复现 | 共享 | 2.1.261 · 7106 | `` Fixed a rare layout glitch where a box could render with the wrong height after its container switched between row and column direction `` | 交互呈现 | Windows · 批量核对 9 · 待重放同一容器在行列方向之间切换，比较子组件高度缓存与实际布局。 [验收](Windows验收/CC-261-b555b859db/验收记录.md) |
| CC-261-c1a62f8e31 B3286 | 已核对待复现 | 共享 | 2.1.261 · 7091 | `` Fixed being unable to delete the character immediately before an inline `[Image #N]` chip in the prompt input `` | 交互呈现 | Windows · 批量核对 9 · 已有粘贴占位符导航测试，尚缺图片标记紧邻前一字符时的删除范围。 [验收](Windows验收/CC-261-c1a62f8e31/验收记录.md) |
| CC-257-33796e679f B3138 | 环境受限 | 共享 | 2.1.257 · 7335 | `` Fixed the managed-settings approval prompt showing the generic warning instead of its telemetry wording when the settings also turn detailed tracing or raw API body logging off, or trace export on `` | 交互呈现 | Windows · 批量核对 9 · 需托管遥测配置，分别核对关闭详细记录和开启追踪导出时的审批文案。 [验收](Windows验收/CC-257-33796e679f/验收记录.md) |
| CC-257-bc76c5b614 B3113 | 环境受限 | 共享 | 2.1.257 · 7310 | `` Fixed a `permissions.ask` rule being skipped in auto mode when the matching command ran inside a compound command or subshell, letting it run without the confirmation prompt `` | 交互呈现 | Windows · 批量核对 9 · 需同入口自动模式，核验显式 ask 对复合命令和子 Shell 的实际优先级。 [验收](Windows验收/CC-257-bc76c5b614/验收记录.md) |
| CC-257-63e92d1d5d B3095 | 已核对待复现 | 共享 | 2.1.257 · 7292 | `` Fixed a phantom duplicate slash-command row rendering below the in-flight turn while a command's auto-continued response streamed `` | 交互呈现 | Windows · 批量核对 9 · 需在斜杠命令自动续写期间记录排队行和正在运行行，按消息编号去重。 [验收](Windows验收/CC-257-63e92d1d5d/验收记录.md) |
| CC-257-e685a2b2cc B3082 | 已核对待复现 | 共享 | 2.1.257 · 7279 | `` Fixed the working spinner stopping while a response streams behind a slash-command panel `` | 交互呈现 | Windows · 批量核对 9 · 待在面板打开期间持续流入模型结果，核验工作动画和流式事件同步。 [验收](Windows验收/CC-257-e685a2b2cc/验收记录.md) |
| CC-248-4ec7011af9 B2974 | 已核对待复现 | 共享 | 2.1.248 · 7487 | `` Fixed the permission mode indicator staying hidden behind the "Press Ctrl-C again to exit" hint when you press shift+tab right after ctrl+c `` | 交互呈现 | Windows · 批量核对 9 · 需在首次退出警告显示时切换模式，核对权限提示是否重新可见。 [验收](Windows验收/CC-248-4ec7011af9/验收记录.md) |
| CC-247-d5543daaa6 B2924 | 环境受限 | 共享 | 2.1.247 · 7522 | `` Fixed `/terminal-setup` overwriting your entire Zed `keymap.json` instead of merging in its keybinding `` | 交互呈现 | Windows · 批量核对 9 · 缺隔离的 Zed 安装环境，需比较已有键位内容、注入项和安装后文件。 [验收](Windows验收/CC-247-d5543daaa6/验收记录.md) |
| CC-246-44b03370c0 B2876 | 已核对待复现 | 共享 | 2.1.246 · 7571 | `` Fixed custom theme diff colors (`diffAdded`/`diffRemoved` and their dimmed variants) being ignored in diffs and the `/theme` preview `` | 交互呈现 | Windows · 批量核对 9 · 需以自定义明暗差异色渲染同一补丁，核对正常和弱化样式的颜色来源。 [验收](Windows验收/CC-246-44b03370c0/验收记录.md) |
| CC-246-205162ad1e B2860 | 已核对待复现 | 共享 | 2.1.246 · 7555 | `` Fixed markdown rendering being disabled for a whole message when its first 500 characters contained no markdown, and for `+`/`N)` lists and setext headings `` | 交互呈现 | Windows · 批量核对 9 · 需把首个 Markdown 结构放到第 500 字符之后，另验加号列表、带括号编号和下划线标题。 [验收](Windows验收/CC-246-205162ad1e/验收记录.md) |
| CC-243-ea97312e92 B2813 | 已核对待复现 | 共享 | 2.1.243 · 7637 | `` Fixed auth, model-availability, and other client-generated error messages rendering like model output instead of as error lines `` | 交互呈现 | Windows · 批量核对 9 · 需对照客户端生成的认证、模型错误与真实模型正文在终端的角色和样式。 [验收](Windows验收/CC-243-ea97312e92/验收记录.md) |
| CC-239-d4edfc4c49 B2773 | 已核对待复现 | 共享 | 2.1.239 · 7727 | `` Fixed masked (password-style) inputs such as the login code field letting their text be pasted back with Ctrl+Y elsewhere or saved to prompt history when cleared with double Esc `` | 交互呈现 | Windows · 批量核对 9 · 待在掩码字段输入合成测试值并清空，核对撤销缓冲和提示历史不保留测试值。 [验收](Windows验收/CC-239-d4edfc4c49/验收记录.md) |
| CC-239-214b9ae89a B2758 | 已核对待复现 | 共享 | 2.1.239 · 7712 | `` Fixed custom theme overrides for the effort/ultracode status badge colors being ignored `` | 交互呈现 | Windows · 批量核对 9 · 需给徽标指定不同主题覆盖值，比较实际绘制颜色和预览色。 [验收](Windows验收/CC-239-214b9ae89a/验收记录.md) |
| CC-238-1e31d0acbb B2710 | 已核对待复现 | 共享 | 2.1.238 · 7765 | `` Fixed the `/model` and `/effort` cache-miss warning appearing when the prompt cache had already expired `` | 交互呈现 | Windows · 批量核对 9 · 待缓存过期后切换模型和努力等级，核验是否仍显示失效警告。 [验收](Windows验收/CC-238-1e31d0acbb/验收记录.md) |
| CC-236-3b7391b837 B2670 | 环境受限 | 共享 | 2.1.236 · 7805 | `` Fixed the managed-settings approval prompt sometimes not appearing at startup while still capturing the first keypress as approval `` | 交互呈现 | Windows · 批量核对 9 · 需真实的托管设置确认流程，核对显示先于按键接收及首键不会误批准。 [验收](Windows验收/CC-236-3b7391b837/验收记录.md) |
| CC-235-d67e0769c3 B2649 | 环境受限 | 共享 | 2.1.235 · 7839 | `` Fixed the prompt footer not showing the "Update installed" restart notice after a background auto-update `` | 交互呈现 | Windows · 批量核对 9 · 需可隔离的后台安装完成事件和终端宿主，验证底栏重启提示。 [验收](Windows验收/CC-235-d67e0769c3/验收记录.md) |
| CC-234-f8779cd704 B2609 | 已核对待复现 | 共享 | 2.1.234 · 7872 | `` Fixed queued messages reappearing in the prompt history while still queued, Esc while selecting a queued message no longer interrupts the turn, and `!` mode no longer sticks after a mid-turn submit `` | 交互呈现 | Windows · 批量核对 9 · 需在同轮多条排队输入时检查历史去重、Esc 焦点和 Shell 模式复位。 [验收](Windows验收/CC-234-f8779cd704/验收记录.md) |
| CC-234-b8fa16989e B2599 | 已核对待复现 | 共享 | 2.1.234 · 7862 | `` Fixed markdown rendering becoming extremely slow for some messages containing unusual Unicode sequences `` | 交互呈现 | Windows · 批量核对 9 · 需在限额测试中组合长 Unicode 段落与格式标记，测量渲染时间和是否保留尾部。 [验收](Windows验收/CC-234-b8fa16989e/验收记录.md) |
| CC-232-3d60a495fd B2547 | 已核对待复现 | 共享 | 2.1.232 · 7956 | `` Fixed content-sized overlays containing truncated text rendering one column too wide, and start-truncated text collapsing to an ellipsis `` | 交互呈现 | Windows · 批量核对 9 · 需在按内容定宽的弹窗比较前截断和后截断，检查省略符宽度及左右边距。 [验收](Windows验收/CC-232-3d60a495fd/验收记录.md) |
| CC-222-686242bbef B2394 | 环境受限 | 共享 | 2.1.222 · 8141 | `` Fixed screen readers re-reading the whole input line on every backspace in `--ax-screen-reader` mode — end-of-line deletions now echo just the deleted characters `` | 交互呈现 | Windows · 批量核对 9 · 需屏幕阅读器和按键语音记录，检查末尾退格的朗读范围。 [验收](Windows验收/CC-222-686242bbef/验收记录.md) |
| CC-216-a09d5f9580 B2240 | 已迁移 | Win | 2.1.216 · 8305 | `` Fixed read-only commands on Windows accessing network paths without a permission prompt `` | 交互呈现 | Codex（Windows） 9d88c890 让 Bash UNC 读取在 bypass 模式也走不可绕过安全检查。[验收](Windows验收/CC-216-a09d5f9580/验收记录.md) |
| CC-212-073dad617b B2138 | 环境受限 | 共享 | 2.1.212 · 8395 | `` Fixed auto-mode denial notifications rendering broken characters when a long denial reason was truncated mid-emoji `` | 交互呈现 | Windows · 批量核对 9 · 需自动模式长拒绝提示，检查表情代理对边界与最终可见字符。 [验收](Windows验收/CC-212-073dad617b/验收记录.md) |
| CC-211-3062a99f5a B2099 | 已核对待复现 | 共享 | 2.1.211 · 8444 | `` Fixed edits that leave the input as "?" being silently swallowed and toggling the shortcuts panel `` | 交互呈现 | Windows · 批量核对 9 · 待编辑现有文本直至只剩问号，核对与直接键入帮助快捷键的分派差别。 [验收](Windows验收/CC-211-3062a99f5a/验收记录.md) |
| CC-211-b9ea6cff87 B2090 | 环境受限 | 共享 | 2.1.211 · 8435 | `` Fixed permission previews relayed to chat channels not neutralizing bidirectional-override, zero-width, and look-alike quote characters, so tool inputs cannot visually alter the approval message `` | 交互呈现 | Windows · 批量核对 9 · 需受控聊天频道审批宿主，核对方向控制符、零宽符和形似引号的文本显示。 [验收](Windows验收/CC-211-b9ea6cff87/验收记录.md) |
| CC-206-66353b37d6 B1974 | 环境受限 | 共享 | 2.1.206 · 8603 | `` Fixed server-provided model rows being misplaced in the `/model` picker when an entitlement or allowlist restriction drops the row they were positioned against `` | 交互呈现 | Windows · 批量核对 9 · 缺模型授权列表变化的网关，待比较筛选前后的服务端模型插入位置。 [验收](Windows验收/CC-206-66353b37d6/验收记录.md) |
| CC-206-394cc42eb9 B1973 | 环境受限 | 共享 | 2.1.206 · 8602 | `` Fixed `/model` picker rows printing a price for a different model than the row named, and stopped quoting first-party list prices on providers that don't bill them `` | 交互呈现 | Windows · 批量核对 9 · 需不同计费方式的提供方与测试价格表，逐行对照模型标识和实际价格。 [验收](Windows验收/CC-206-394cc42eb9/验收记录.md) |
| CC-206-47129888b0 B1968 | 已核对待复现 | 共享 | 2.1.206 · 8597 | `` Fixed `claude --resume` and `--continue` not responding to keyboard input on startup `` | 交互呈现 | Windows · 批量核对 9 · 待在恢复启动的第一帧输入，比较 continue 与指定会话恢复时的按键响应。 [验收](Windows验收/CC-206-47129888b0/验收记录.md) |
| CC-196-d5e6e19cda B1784 | 环境受限 | 共享 | 2.1.196 · 8807 | `` Fixed the rate-limit warning flickering off and rate-limit telemetry being over-counted when multiple parallel requests were in flight at the moment a usage limit was hit `` | 交互呈现 | Windows · 批量核对 9 · 需并发请求同时触发真实额度事件，检查告警开关和统计次数。 [验收](Windows验收/CC-196-d5e6e19cda/验收记录.md) |
| CC-191-f393045789 B1733 | 已核对待复现 | 共享 | 2.1.191 · 8866 | `` Fixed scroll position jumping to the bottom while reading earlier output during a streaming response `` | 交互呈现 | Windows · 批量核对 9 · 需在主动上滚期间保持流式输出，核对滚动锚点及新消息提示。 [验收](Windows验收/CC-191-f393045789/验收记录.md) |
| CC-186-1800a73cb8 B1696 | 样本一致 | 共享 | 2.1.186 · 8934 | `` Fixed `~~strikethrough~~` showing literal tildes in assistant messages instead of rendering as strikethrough `` | 交互呈现 | Windows · 批量核对 9 · 官方 2.1.346 与 Moss 在 Windows 终端均保留双波浪线，未观察到删除线样式。 [验收](Windows验收/CC-186-1800a73cb8/验收记录.md) |
| CC-181-82e6004f5c B1657 | 已核对待复现 | 共享 | 2.1.181 · 9012 | `` Fixed tab-indented code rendering with incorrect indentation in the Write (create-file) preview `` | 交互呈现 | Windows · 批量核对 9 · 需在创建文件预览中分别使用制表符和等宽空格缩进，比较代码与行号对齐。 [验收](Windows验收/CC-181-82e6004f5c/验收记录.md) |
| CC-181-c275dd89a1 B1653 | 已核对待复现 | 共享 | 2.1.181 · 9008 | `` Fixed AskUserQuestion preview content being cut off at the dialog edge instead of word-wrapping `` | 交互呈现 | Windows · 批量核对 9 · 待以窄宽度打开问题预览，检查长文本换行后的末尾内容。 [验收](Windows验收/CC-181-c275dd89a1/验收记录.md) |
| CC-169-4fa6d15dcc B1491 | 已核对待复现 | 共享 | 2.1.169 · 9148 | `` Fixed Up/Down arrows jumping to command history past the wrapped rows of a long input line — they now move through each visual row first, and history recall enters at the near edge `` | 交互呈现 | Windows · 批量核对 9 · 需先在单个长输入的视觉折行间上下移动，再检查首尾边界是否才进入历史。 [验收](Windows验收/CC-169-4fa6d15dcc/验收记录.md) |
| CC-157-41fb7d9a98 B1357 | 环境受限 | Win | 2.1.157 · 9355 | `` WSL: fixed image paste (`alt+v` keybinding), screenshot paste on Windows 11, and added support for dragging images from Windows Explorer `` | 交互呈现 | Windows · 批量核对 9 · 需 WSL、Windows 截图剪贴板和资源管理器拖入，核验图片内容及实际路径。 [验收](Windows验收/CC-157-41fb7d9a98/验收记录.md) |
| CC-157-e067fbd7f7 B1352 | 环境受限 | 共享 | 2.1.157 · 9350 | `` Fixed the `/model` picker showing an incorrect "Newer version available" hint when the selected model is already the newest in its family; the pinned-model row now shows the model's description instead of its raw ID `` | 交互呈现 | Windows · 批量核对 9 · 需含固定版本和最新模型元数据的服务端目录，核验更新提示和描述。 [验收](Windows验收/CC-157-e067fbd7f7/验收记录.md) |
| CC-154-5ad3865b3c B1323 | 已核对待复现 | 共享 | 2.1.154 · 9406 | `` Fixed plan file names including `[Image #N]` / `[Pasted text #N]` placeholders when a plan-mode prompt starts with pasted images or text `` | 交互呈现 | Windows · 批量核对 9 · 待以图片或粘贴占位符开始计划请求，检查实际文件名是否取自有效文字。 [验收](Windows验收/CC-154-5ad3865b3c/验收记录.md) |
| CC-154-d21ef56bd6 B1319 | 已核对待复现 | 共享 | 2.1.154 · 9402 | `` Fixed number key shortcuts not working for options shown below the divider in option dialogs `` | 交互呈现 | Windows · 批量核对 9 · 需在含分隔线的选项中使用末尾数字键，检查显示编号与实际选择。 [验收](Windows验收/CC-154-d21ef56bd6/验收记录.md) |
| CC-152-32c08a303b B1240 | 已核对待复现 | 共享 | 2.1.152 · 9478 | `` Fixed the loading spinner showing "still thinking"/"almost done thinking" while a tool is running, and reset the thinking status to "thinking" after each tool `` | 交互呈现 | Windows · 批量核对 9 · 需记录工具开始、结束和下一段推理切换时的状态文字。 [验收](Windows验收/CC-152-32c08a303b/验收记录.md) |
| CC-152-98f3b80327 B1239 | 环境受限 | 共享 | 2.1.152 · 9477 | `` Fixed the sandbox-enabled warning not appearing in condensed startup mode — it now shows in every layout `` | 交互呈现 | Windows · 批量核对 9 · 需真实启用沙箱的精简启动模式，比较告警在不同首屏布局中的可见性。 [验收](Windows验收/CC-152-98f3b80327/验收记录.md) |
| CC-149-1d4497df72 B1207 | 已核对待复现 | 共享 | 2.1.149 · 9511 | `` Fixed the thinking spinner staying amber across tool calls and onto fresh thinking bursts `` | 交互呈现 | Windows · 批量核对 9 · 需在多次工具调用与推理交替时核对动画颜色和新一轮计时重置。 [验收](Windows验收/CC-149-1d4497df72/验收记录.md) |
| CC-147-8f88583283 B1186 | 已核对待复现 | 共享 | 2.1.147 · 9557 | `` Fixed pasted text being delivered to agents as an unreadable `[Pasted text #N]` placeholder instead of the actual content `` | 交互呈现 | Windows · 批量核对 9 · 已有占位符删除和导航回归，尚缺把长粘贴发给代理后核对实际正文。 [验收](Windows验收/CC-147-8f88583283/验收记录.md) |
| CC-147-6e6164e20e B1182 | 已核对待复现 | 共享 | 2.1.147 · 9553 | `` Fixed `/theme` "New custom theme" and color editor dialogs not responding to Esc `` | 交互呈现 | Windows · 批量核对 10 · 需分别在新主题弹窗和颜色编辑器按 Esc，核对返回层级与未保存值。 [验收](Windows验收/CC-147-6e6164e20e/验收记录.md) |
| CC-143-91e2367f50 B1069 | 已核对待复现 | 共享 | 2.1.143 · 9655 | `` Fixed `NO_COLOR`/`FORCE_COLOR` in settings.json `env` stripping Claude Code's own UI colors — they now apply to subprocesses only `` | 交互呈现 | Windows · 批量核对 10 · 负数配色已有启动回归，仍需比较设置来源的 NO_COLOR 和 FORCE_COLOR 对父界面与子进程的不同影响。 [验收](Windows验收/CC-143-91e2367f50/验收记录.md) |
| CC-141-425e61372c B999 | 已核对待复现 | 共享 | 2.1.141 · 9733 | `` Fixed prompt suggestions being silently disabled when an output style was configured `` | 交互呈现 | Windows · 批量核对 10 · 需在用户及项目输出风格生效时比对建议请求数与可见建议。 [验收](Windows验收/CC-141-425e61372c/验收记录.md) |
| CC-141-57eb02d9e5 B998 | 已核对待复现 | 共享 | 2.1.141 · 9732 | `` Fixed alternative `chat:submit` keybindings (e.g. `meta+enter`, `ctrl+enter`) not working when `enter` is rebound to `chat:newline` `` | 交互呈现 | Windows · 批量核对 10 · 将 Enter 改为换行后需验证两个备选提交键仍可各自提交，且换行不会发送。 [验收](Windows验收/CC-141-57eb02d9e5/验收记录.md) |
| CC-141-a435888107 B994 | 已核对待复现 | 共享 | 2.1.141 · 9728 | `` Fixed markdown tables with cell wrapping falling back to the vertical key-value layout instead of rendering as a bordered grid (regression in 2.1.136) `` | 交互呈现 | Windows · 批量核对 10 · 已有大表行数测试，待在多列长单元格下核对网格与纵向展示的切换阈值。 [验收](Windows验收/CC-141-a435888107/验收记录.md) |
| CC-141-bfec1a44cb B992 | 已核对待复现 | 共享 | 2.1.141 · 9726 | `` Fixed pressing Enter while a permission/dialog prompt is open also submitting text in the input box `` | 交互呈现 | Windows · 批量核对 10 · 需在输入有草稿时打开审批框并按回车，核对仅确认当前弹窗。 [验收](Windows验收/CC-141-bfec1a44cb/验收记录.md) |
| CC-141-f521623d50 B991 | 已核对待复现 | 共享 | 2.1.141 · 9725 | `` Fixed switching permission mode while a tool-permission prompt is open not auto-dismissing the prompt when the new setting permits the tool `` | 交互呈现 | Windows · 批量核对 10 · 待审批期间切换至允许该工具的模式，检查挂起的审批能否重新判定并关闭。 [验收](Windows验收/CC-141-f521623d50/验收记录.md) |
| CC-139-58847ebe52 B952 | 已核对待复现 | 共享 | 2.1.139 · 9829 | `` Fixed ProgressBar rendering a full block for an almost-full fractional cell `` | 交互呈现 | Windows · 批量核对 10 · 需检查进度接近满格时末单元的分数字符与百分比，区分进度达到整格和四舍五入。 [验收](Windows验收/CC-139-58847ebe52/验收记录.md) |
| CC-139-b735af6858 B949 | 已核对待复现 | 共享 | 2.1.139 · 9826 | `` Fixed border-embedded text overflowing on CJK/emoji due to visual cell width miscalculation `` | 交互呈现 | Windows · 批量核对 10 · 需在边框嵌入中日韩及表情字符，逐行核对实际列宽与边角位置。 [验收](Windows验收/CC-139-b735af6858/验收记录.md) |
| CC-139-86b2800f6e B941 | 已核对待复现 | 共享 | 2.1.139 · 9818 | `` Fixed hyperlinks using unreadable dark navy on dark themes — they now adapt to the active theme `` | 交互呈现 | Windows · 批量核对 10 · 需在深浅主题及无彩终端检查链接颜色对比度与实际跳转目标。 [验收](Windows验收/CC-139-86b2800f6e/验收记录.md) |
| CC-139-8709ec489d B937 | 已核对待复现 | 共享 | 2.1.139 · 9814 | `` Fixed a typing cursor blinking on tab names, list pointers, and select rows in dialogs `` | 交互呈现 | Windows · 批量核对 10 · 在标签、指针和选择行之间移动焦点，需核对非编辑区是否错误绘制闪烁光标。 [验收](Windows验收/CC-139-8709ec489d/验收记录.md) |
| CC-136-a60d1a6b4f B900 | 已核对待复现 | 共享 | 2.1.136 · 9892 | `` Fixed prompt suggestions being auto-submitted by Enter on an empty input instead of requiring Tab or arrow to accept `` | 交互呈现 | Windows · 批量核对 10 · 需在空白输入有建议时分别按 Enter、Tab 和方向键，比较确认和实际发送。 [验收](Windows验收/CC-136-a60d1a6b4f/验收记录.md) |
| CC-136-a04ce82309 B899 | 已核对待复现 | 共享 | 2.1.136 · 9891 | `` Fixed scrolling to bottom re-engaging auto-follow with `autoScrollEnabled: false` `` | 交互呈现 | Windows · 批量核对 10 · 关闭自动滚动后手动滚到底部，再流入新文本，检查是否仍保留用户设置。 [验收](Windows验收/CC-136-a04ce82309/验收记录.md) |
| CC-136-466d3cf4ce B892 | 已核对待复现 | 共享 | 2.1.136 · 9884 | `` Fixed `CronList` output missing qualifiers and the scheduled prompt `` | 交互呈现 | Windows · 批量核对 10 · 需同时建立单次与重复任务，核对列表是否包含调度限制、正文和时区。 [验收](Windows验收/CC-136-466d3cf4ce/验收记录.md) |
| CC-136-d1714be7c9 B885 | 已核对待复现 | 共享 | 2.1.136 · 9877 | `` Fixed a stray leading space on the second line of wrapped text at the column boundary `` | 交互呈现 | Windows · 批量核对 10 · 需让单词与空格恰好落在终端边界，检查第二行首格是否多出一个空格。 [验收](Windows验收/CC-136-d1714be7c9/验收记录.md) |
| CC-136-dad39dd547 B871 | 已核对待复现 | 共享 | 2.1.136 · 9863 | `` Fixed `@`-mention file picker not finding files in directories with more than 100 entries `` | 交互呈现 | Windows · 批量核对 10 · 待在临时目录创建超过一百项，比较前缀搜索能否命中枚举尾部的文件。 [验收](Windows验收/CC-136-dad39dd547/验收记录.md) |
| CC-132-4319a713b9 B827 | 已核对待复现 | 共享 | 2.1.132 · 9939 | `` Fixed `/effort` picker not reflecting the `CLAUDE_CODE_EFFORT_LEVEL` env var override `` | 交互呈现 | Windows · 批量核对 10 · 需同时设置环境等级与已保存等级，核对努力等级选择器的实际选中项。 [验收](Windows验收/CC-132-4319a713b9/验收记录.md) |
| CC-132-ce76c76b2e B819 | 已核对待复现 | 共享 | 2.1.132 · 9931 | `` Fixed cursor landing mid-grapheme on Ctrl+E/A/K/U/arrow keys when an Indic conjunct or ZWJ emoji wraps across lines `` | 交互呈现 | Windows · 批量核对 10 · 需把印地语组合字与连接表情放在折行处，核对首尾移动、剪切和逐字符移动。 [验收](Windows验收/CC-132-ce76c76b2e/验收记录.md) |
| CC-128-abf0f4ccd0 B778 | 环境受限 | 共享 | 2.1.128 · 10022 | `` Fixed sub-agent progress summaries missing the prompt cache (~3× `cache_creation` reduction) `` | 交互呈现 | Windows · 批量核对 10 · 缺能独立报告缓存计费的子代理服务，需比对进度摘要前后缓存创建和读取量。 [验收](Windows验收/CC-128-abf0f4ccd0/验收记录.md) |
| CC-126-e3a3fd88d9 B734 | 已核对待复现 | Win | 2.1.126 · 10050 | `` Fixed Japanese/Korean/Chinese text rendering as garbled characters on Windows in no-flicker mode `` | 交互呈现 | Windows · 批量核对 10 · 需原生 Windows 无闪烁渲染路径，按实际显示字符核对中日韩文本与宽度。 [验收](Windows验收/CC-126-e3a3fd88d9/验收记录.md) |
| CC-122-2f3d7e6c70 B704 | 已核对待复现 | 共享 | 2.1.122 · 10078 | `` Fixed `spinnerTipsOverride.excludeDefault` not suppressing the time-based spinner tips `` | 交互呈现 | Windows · 批量核对 10 · 待在仅自定义提示且禁用默认提示时触发时间提示，检查显示内容。 [验收](Windows验收/CC-122-2f3d7e6c70/验收记录.md) |
| CC-119-d251e432da B621 | 已核对待复现 | 共享 | 2.1.119 · 10194 | `` Fixed list items containing a sentence-final number wrapping the number onto its own line `` | 交互呈现 | Windows · 批量核对 10 · 需用接近行尾的数字结句列表，核对标点与数字是否被拆成单行。 [验收](Windows验收/CC-119-d251e432da/验收记录.md) |
| CC-119-b2ab7e139a B610 | 已核对待复现 | 共享 | 2.1.119 · 10183 | `` Fixed `@`-file Tab completion replacing the entire prompt when used inside a slash command with an absolute path `` | 交互呈现 | Windows · 批量核对 10 · 待在带绝对路径的命令参数中补全文件，检查前后正文和光标的保留。 [验收](Windows验收/CC-119-b2ab7e139a/验收记录.md) |
| CC-117-a43dab6ade B539 | 已核对待复现 | 共享 | 2.1.117 · 10265 | `` Fixed prompt-input undo (`Ctrl+_`) doing nothing immediately after typing, and skipping a state on each undo step `` | 交互呈现 | Windows · 批量核对 10 · 已有直接撤销回归，需在输入后立即发 Ctrl+_，核对每步恢复内容。 [验收](Windows验收/CC-117-a43dab6ade/验收记录.md) |
| CC-111-828e112d03 B447 | 已核对待复现 | 共享 | 2.1.111 · 10381 | `` Fixed `/context` grid rendering with extra blank lines between rows `` | 交互呈现 | Windows · 批量核对 10 · 需对照不同宽度下的上下文网格行数、空行及总量说明。 [验收](Windows验收/CC-111-828e112d03/验收记录.md) |
| CC-110-011078e9c0 B410 | 环境受限 | 共享 | 2.1.110 · 10415 | `` Fixed dropped keystrokes after the CLI relaunches (e.g. `/tui`, provider setup wizards) `` | 交互呈现 | Windows · 批量核对 10 · 需可自动重启的提供方设置向导和真实控制台，核验进程切换时的按键交接。 [验收](Windows验收/CC-110-011078e9c0/验收记录.md) |
| CC-97-6ede378587 B228 | 环境受限 | Win | 2.1.97 · 10644 | `` Fixed Korean/Japanese/Unicode text becoming garbled when copied in no-flicker mode on Windows `` | 交互呈现 | Windows · 批量核对 10 · 需真实 Windows 剪贴板和无闪烁终端，对照中日韩源文本、选区及粘贴结果。 [验收](Windows验收/CC-97-6ede378587/验收记录.md) |
| CC-90-c8bf96af49 B129 | 已核对待复现 | 共享 | 2.1.90 · 10745 | `` Fixed headers disappearing when scrolling `/model`, `/config`, and other selection screens `` | 交互呈现 | Windows · 批量核对 10 · 待在短窗口滚动模型与设置列表，检查标题是否仍固定在视口内。 [验收](Windows验收/CC-90-c8bf96af49/验收记录.md) |

<a id="pending-14"></a>
### 启动与其他运行时（95）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-7dc019db26 B9538 | 已核对待复现 | 共享 | 2.1.346 · 35 | `` Fixed forking a `/btw` side question with `f` asking the question a second time `` | 功能与兼容 | Windows · 批量核对 10 · 需用侧问答的分叉快捷键，比较问题文本、会话编号与实际模型请求次数。 [验收](Windows验收/CC-346-7dc019db26/验收记录.md) |
| CC-346-dfa3f2bce4 B9534 | 已核对待复现 | 共享 | 2.1.346 · 31 | `` Fixed `/code-review` of a branch in a shallow clone reporting changes that the branch never made `` | 功能与兼容 | Windows · 批量核对 10 · 需用浅克隆与完整仓库审查同一分支，核对共同基准和变更文件集合。 [验收](Windows验收/CC-346-dfa3f2bce4/验收记录.md) |
| CC-345-48cae90b28 B9430 | 环境受限 | 共享 | 2.1.345 · 101 | `` Fixed `npm install` on Node.js 18 and 20 installing 2.1.197, a version from June: unless you pin a version, you now get the current one `` | 功能与兼容 | Windows · 批量核对 10 · 缺官方安装包发布渠道和 Node 18、20 隔离安装矩阵，未更改本机运行时。 [验收](Windows验收/CC-345-48cae90b28/验收记录.md) |
| CC-341-ba93abcce2 B9371 | 已核对待复现 | 共享 | 2.1.341 · 233 | `` Fixed missing items in very long lists, tables inside lists showing as plain text, and Hindi, Bengali and similar text being cut at the right edge of the window `` | 功能与兼容 | Windows · 批量核对 10 · 需组合超长列表、内嵌表格和南亚组合字符，逐项核对尾部及右边界。 [验收](Windows验收/CC-341-ba93abcce2/验收记录.md) |
| CC-341-d49a018056 B9369 | 已核对待复现 | 共享 | 2.1.341 · 231 | `` Fixed words like "down" or "escape" acting as keys in menus and questions when you type quickly or dictate `` | 功能与兼容 | Windows · 批量核对 10 · 在短时间内输入方向键名称，核验编辑框收到文字而非导航动作。 [验收](Windows验收/CC-341-d49a018056/验收记录.md) |
| CC-340-b719a6c566 B9311 | 已核对待复现 | 共享 | 2.1.340 · 326 | `` Fixed descriptions of running commands not showing in Hindi, Thai and some other languages `` | 功能与兼容 | Windows · 批量核对 10 · 需采集印地语、泰语和中文命令描述在运行中与完成后的显示情况。 [验收](Windows验收/CC-340-b719a6c566/验收记录.md) |
| CC-340-d953903cce B9308 | 已核对待复现 | 共享 | 2.1.340 · 323 | `` Fixed Claude Code not starting when `NODE_OPTIONS` has `--inspect` in it `` | 功能与兼容 | Windows · 批量核对 10 · 待在隔离调试端口下验证 NODE_OPTIONS 的检查器选项与 CLI 启动兼容性。 [验收](Windows验收/CC-340-d953903cce/验收记录.md) |
| CC-339-23f2010311 B9199 | 环境受限 | 共享 | 2.1.339 · 402 | `` Fixed `/code-review` showing "Invalid tool parameters" instead of accepting its findings when one had a label that was too long `` | 功能与兼容 | Windows · 批量核对 10 · 需带超长标签的审查结果和对应审查宿主，核对工具参数拒绝和结果展示。 [验收](Windows验收/CC-339-23f2010311/验收记录.md) |
| CC-339-355732c6d9 B9178 | 已核对待复现 | 共享 | 2.1.339 · 381 | `` Fixed a partly shown reply disappearing when the connection drops and Claude can't finish it `` | 功能与兼容 | Windows · 批量核对 10 · 旧批中途断流有回退对照，仍需覆盖无法继续重试时已显示片段的最终保留。 [验收](Windows验收/CC-339-355732c6d9/验收记录.md) |
| CC-337-714296bcd9 B9102 | 环境受限 | 共享 | 2.1.337 · 551 | `` Fixed newly built artifact pages that log timed entries, such as doses or feeds, saving the time the page loaded instead of the time of the entry; pages built earlier still do `` | 功能与兼容 | Windows · 批量核对 10 · 缺生成带时间记录页面的官方制品宿主，待核验页面加载时刻与实际新增记录时刻。 [验收](Windows验收/CC-337-714296bcd9/验收记录.md) |
| CC-337-87a0594526 B9082 | 已核对待复现 | 共享 | 2.1.337 · 531 | `` Fixed some menus, dialogs and surveys ignoring keys pressed just after they open `` | 功能与兼容 | Windows · 批量核对 10 · 待在首帧连续发送键盘输入，分别检查菜单、对话框和问卷的焦点时机。 [验收](Windows验收/CC-337-87a0594526/验收记录.md) |
| CC-337-2600d7dd8d B9081 | 已核对待复现 | Win | 2.1.337 · 530 | `` Fixed commands on Windows sometimes outliving Claude Code when it exits on a heavily loaded machine `` | 功能与兼容 | Windows · 批量核对 10 · 已有 Shell 退出等待回归，尚缺高负载 Windows 上退出后的进程树存活对照。 [验收](Windows验收/CC-337-2600d7dd8d/验收记录.md) |
| CC-336-06ed7c5e82 B8943 | 环境受限 | 共享 | 2.1.336 · 690 | `` Fixed computer use asking people to install Claude in Chrome for websites when Claude has another browser `` | 功能与兼容 | Windows · 批量核对 10 · 需官方电脑操作宿主和另一个可用浏览器，验证扩展安装引导是否误出现。 [验收](Windows验收/CC-336-06ed7c5e82/验收记录.md) |
| CC-334-bc682f3700 B8625 | 已核对待复现 | 共享 | 2.1.334 · 1001 | `` Fixed missing checkboxes on task list items that start with a heading, quote, list or code block `` | 功能与兼容 | Windows · 批量核对 10 · 需以标题、引用、嵌套列表和代码块开头的任务项检查勾选框数量和位置。 [验收](Windows验收/CC-334-bc682f3700/验收记录.md) |
| CC-334-92e6177e22 B8578 | 环境受限 | 共享 | 2.1.334 · 953 | `` Fixed Claude asking which design system to use for every deck or design after you turned your organization's default design system off for yourself `` | 功能与兼容 | Windows · 批量核对 10 · 缺组织设计系统及可关闭默认项的测试身份，需核对再次制作时的交互。 [验收](Windows验收/CC-334-92e6177e22/验收记录.md) |
| CC-333-d9f8bfebd7 B8437 | 环境受限 | 共享 | 2.1.333 · 1365 | `` Fixed a `$BROWSER` that stays in the foreground being closed after ten minutes or when Claude Code exits `` | 功能与兼容 | Windows · 批量核对 10 · 需可控制前台生命周期的浏览器处理程序，分别验证长时间运行与父进程退出后的状态。 [验收](Windows验收/CC-333-d9f8bfebd7/验收记录.md) |
| CC-333-02d77d83cf B8405 | 环境受限 | 共享 | 2.1.333 · 1333 | `` Fixed Claude asking more questions, like which design system to use, after you answered questions for a new artifact `` | 功能与兼容 | Windows · 批量核对 10 · 缺制品创建向导及其后续问答流程，需比对确认后的新增问题数量。 [验收](Windows验收/CC-333-02d77d83cf/验收记录.md) |
| CC-332-1c4526e605 B8195 | 已核对待复现 | 共享 | 2.1.332 · 1539 | `` Fixed replies that start with phrases like "You've used" or "You've hit your" showing as a red usage limit error `` | 功能与兼容 | Windows · 批量核对 10 · 需将正常回复中相似的额度短语与真实限额消息对照，检查错误分类和颜色。 [验收](Windows验收/CC-332-1c4526e605/验收记录.md) |
| CC-330-30015d4b9f B7931 | 环境受限 | 共享 | 2.1.330 · 1840 | `` Fixed line breaks and class stereotypes missing from Mermaid diagrams in HTML artifacts `` | 功能与兼容 | Windows · 批量核对 10 · 缺官方 HTML 制品渲染宿主，待核对 Mermaid 类图换行和构造型的显示。 [验收](Windows验收/CC-330-30015d4b9f/验收记录.md) |
| CC-330-2e84bf8024 B7921 | 已核对待复现 | 共享 | 2.1.330 · 1828 | `` Fixed `/stats` counting new activity in UTC days instead of your local time zone `` | 功能与兼容 | Windows · 批量核对 10 · 需用本地午夜前后两条活动记录，比对按本地日和 UTC 日汇总的差异。 [验收](Windows验收/CC-330-2e84bf8024/验收记录.md) |
| CC-330-8cf0d72cd6 B7901 | 已核对待复现 | 共享 | 2.1.330 · 1808 | `` Fixed incomplete backups of `~/.claude.json` being kept, and displacing good ones, when the disk was full `` | 功能与兼容 | Windows · 批量核对 10 · 已有可恢复备份选择回归，仍需隔离磁盘满时验证不完整副本不会挤掉可用副本。 [验收](Windows验收/CC-330-8cf0d72cd6/验收记录.md) |
| CC-329-78d0a41bc7 B7795 | 已核对待复现 | 共享 | 2.1.329 · 1977 | `` Fixed `claude --help` output being cut short when piped to another program `` | 功能与兼容 | Windows · 批量核对 10 · 需将帮助输出经管道送入慢读者，比较直接输出与管道末行是否完整。 [验收](Windows验收/CC-329-78d0a41bc7/验收记录.md) |
| CC-327-d842ac4c6c B7503 | 已核对待复现 | 共享 | 2.1.327 · 2281 | `` Fixed a second `x` on a task's details in `/tasks` stopping the next task too `` | 功能与兼容 | Windows · 批量核对 10 · 待连续触发两次停止，核验第二次按键不会作用于列表中的相邻任务。 [验收](Windows验收/CC-327-d842ac4c6c/验收记录.md) |
| CC-326-7b783d8ded B7289 | 已核对待复现 | 共享 | 2.1.326 · 2606 | `` Fixed long single-line messages showing "(0 lines hidden)" instead of how much text is hidden `` | 功能与兼容 | Windows · 批量核对 10 · 需对超长单行采集折叠提示，检查隐藏量是否准确区分字符与行。 [验收](Windows验收/CC-326-7b783d8ded/验收记录.md) |
| CC-326-eb567d2685 B7275 | 已核对待复现 | 共享 | 2.1.326 · 2592 | `` Fixed the "Pushed to" summary naming the fetched branch when a command fetched or pulled first, and "Merged PR" or "Closed PR" showing when `gh` refused the action and the exit code was hidden `` | 功能与兼容 | Windows · 批量核对 10 · 需回放先拉取后推送的输出和远端拒绝的结果，逐条核对分支名与 PR 状态。 [验收](Windows验收/CC-326-eb567d2685/验收记录.md) |
| CC-326-6848c361f0 B7273 | 已核对待复现 | 共享 | 2.1.326 · 2590 | `` Fixed `/status` showing installation warnings twice `` | 功能与兼容 | Windows · 批量核对 10 · 待在安装诊断产生同一警告的两个来源时，检查状态页展示次数。 [验收](Windows验收/CC-326-6848c361f0/验收记录.md) |
| CC-326-92b4b571b7 B7214 | 已核对待复现 | 共享 | 2.1.326 · 2531 | `` Fixed bold text showing as raw `**` in Japanese, Chinese and Korean replies when it starts or ends with punctuation `` | 功能与兼容 | Windows · 批量核对 10 · 需对中文、日文和韩文紧邻标点的加粗文本逐段核验样式和标记移除。 [验收](Windows验收/CC-326-92b4b571b7/验收记录.md) |
| CC-325-5e3273423d B6946 | 已核对待复现 | 共享 | 2.1.325 · 2769 | `` Fixed `/stats` showing an Active days total that was one day too high `` | 功能与兼容 | Windows · 批量核对 10 · 需核对单日、跨午夜和结束日边界，比较有活动的日期去重计数。 [验收](Windows验收/CC-325-5e3273423d/验收记录.md) |
| CC-323-7f6f627d27 B6835 | 已核对待复现 | 共享 | 2.1.323 · 3063 | `` Fixed `claude -p` printing notes about `deniedModels` and `availableModels` entries on every run; `/status` and `claude doctor` still list them `` | 功能与兼容 | Windows · 批量核对 10 · 待以无效的允许和拒绝模型条目分别启动 CLI 和诊断入口，比较输出次数。 [验收](Windows验收/CC-323-7f6f627d27/验收记录.md) |
| CC-323-d195902461 B6764 | 已核对待复现 | 共享 | 2.1.323 · 2992 | `` Fixed a collapsed tool call looking as if it ran after you rejected it with a reason: it now shows "Not run · rejected" `` | 功能与兼容 | Windows · 批量核对 10 · 需在拒绝时提供明确理由，检查工具折叠行是否标为未运行。 [验收](Windows验收/CC-323-d195902461/验收记录.md) |
| CC-323-e331773045 B6690 | 已核对待复现 | 共享 | 2.1.323 · 2918 | `` Fixed accents and other combining marks sometimes landing left of the text, leaving stale copies on screen, or silently disappearing when text wraps `` | 功能与兼容 | Windows · 批量核对 10 · 待将组合重音放到折行处，核验光标移动和局部重绘后是否仍与主字符对应。 [验收](Windows验收/CC-323-e331773045/验收记录.md) |
| CC-321-67f9d967cb B6565 | 已核对待复现 | 共享 | 2.1.321 · 3213 | `` Fixed `claude -p` sometimes telling Claude that background commands get 30 minutes when they are stopped after 10 `` | 功能与兼容 | Windows · 批量核对 10 · 需对照非交互工具描述中的时长与真实后台任务停止上限。 [验收](Windows验收/CC-321-67f9d967cb/验收记录.md) |
| CC-319-97cefd7ebb B6465 | 环境受限 | 共享 | 2.1.319 · 3374 | `` Fixed detailed beta tracing not presenting `CLAUDE_CODE_CLIENT_CERT` to collectors that require a client certificate `` | 功能与兼容 | Windows · 批量核对 10 · 缺要求客户端证书的跟踪采集端，需仅用测试证书核验握手和事件到达。 [验收](Windows验收/CC-319-97cefd7ebb/验收记录.md) |
| CC-319-a45594bbc8 B6428 | 已核对待复现 | 共享 | 2.1.319 · 3337 | `` Fixed slash commands typed after a leading space, tab or newline being sent to Claude as plain text instead of running `` | 功能与兼容 | Windows · 批量核对 10 · 待分别在斜杠命令前加空格、制表符和换行，记录是否本地分发及是否发往模型。 [验收](Windows验收/CC-319-a45594bbc8/验收记录.md) |
| CC-318-b3dbbe35d1 B6369 | 已核对待复现 | 共享 | 2.1.318 · 3503 | `` Fixed retention cleanup leaving a home that only runs `claude -p` with no `~/.claude.json` backup: it now takes a fresh backup before deleting the last good one `` | 功能与兼容 | Windows · 批量核对 10 · 需模拟只有非交互运行的独立主目录，在旧备份过期时核对是否先创建有效新备份。 [验收](Windows验收/CC-318-b3dbbe35d1/验收记录.md) |
| CC-318-446be0a3d0 B6365 | 已核对待复现 | 共享 | 2.1.318 · 3499 | `` Fixed a duplicate notification when Claude left the status field out of a PushNotification call `` | 功能与兼容 | Windows · 批量核对 10 · 需向通知入口传入缺少状态的负载，检查同一事件是否重复排队。 [验收](Windows验收/CC-318-446be0a3d0/验收记录.md) |
| CC-314-422b635b59 B6148 | 已核对待复现 | 共享 | 2.1.314 · 3745 | `` Fixed blank lines at the top of a code block disappearing when the code block opens a quote `` | 功能与兼容 | Windows · 批量核对 10 · 需把带前置空行的代码块放入引用，比较起始行和原始空白。 [验收](Windows验收/CC-314-422b635b59/验收记录.md) |
| CC-312-dbdbb1be5c B6080 | 已核对待复现 | 共享 | 2.1.312 · 3827 | `` Fixed a command with an invalid name stopping all commands from loading, which could leave `claude -p` with no output `` | 功能与兼容 | Windows · 批量核对 10 · 待在多个有效自定义命令之间加入无效名称，检查其他命令仍可列出且非交互运行有输出。 [验收](Windows验收/CC-312-dbdbb1be5c/验收记录.md) |
| CC-311-854dfc2e19 B6015 | 已核对待复现 | 共享 | 2.1.311 · 3890 | `` Fixed ↑ in an agent's chat tab recalling a message that was still waiting to be delivered, so resending it sent a second copy `` | 功能与兼容 | Windows · 批量核对 10 · 在代理聊天中排入消息后立即召回，需检查未投递消息是否重复进入历史和发送队列。 [验收](Windows验收/CC-311-854dfc2e19/验收记录.md) |
| CC-300-66e2edac57 B5603 | 已核对待复现 | 共享 | 2.1.300 · 4383 | `` Fixed a completed parent agent dropping off the breadcrumb (its child shown re-rooted at top level) while you were viewing the child `` | 功能与兼容 | Windows · 批量核对 10 · 保持子代理详情可见并完成父任务，核对导航路径是否继续显示父子关系。 [验收](Windows验收/CC-300-66e2edac57/验收记录.md) |
| CC-299-edc9ce7401 B5485 | 已核对待复现 | 共享 | 2.1.299 · 4532 | `` Fixed scheduled tasks being announced for the wrong minute: the scheduling tools now report each job's actual next run time `` | 功能与兼容 | Windows · 批量核对 10 · 需在分钟边界对照工具显示时间和调度器实际选定的下次运行时间。 [验收](Windows验收/CC-299-edc9ce7401/验收记录.md) |
| CC-299-f423f8594e B5458 | 已核对待复现 | 共享 | 2.1.299 · 4505 | `` Fixed document blocks being dropped from your own message sent while Claude is working `` | 功能与兼容 | Windows · 批量核对 10 · 需在处理上一轮时排队含文档的输入，核验消息块类型、顺序和实际附件数量。 [验收](Windows验收/CC-299-f423f8594e/验收记录.md) |
| CC-295-bf294ae492 B5301 | 已核对待复现 | Win | 2.1.295 · 4822 | `` Fixed short command output with Windows line endings (CRLF) being drawn on a single line `` | 功能与兼容 | Windows · 批量核对 10 · 待使用短命令分别输出 CRLF、LF 和无尾换行，检查渲染后各行是否仍分开。 [验收](Windows验收/CC-295-bf294ae492/验收记录.md) |
| CC-295-e70f4ebdcb B5280 | 已核对待复现 | 共享 | 2.1.295 · 4799 | `` Fixed bold text being drawn faint in piped output when it directly follows dim text `` | 功能与兼容 | Windows · 批量核对 10 · 需将弱化和加粗片段连续输出至管道，核验样式复位和后一个片段的亮度。 [验收](Windows验收/CC-295-e70f4ebdcb/验收记录.md) |
| CC-295-1b85adbfb1 B5257 | 环境受限 | 共享 | 2.1.295 · 4776 | `` Fixed a custom agent named `worker` being shown as "Agent" in auto-mode denial notices and in the activity lists of task detail views `` | 功能与兼容 | Windows · 批量核对 10 · 需可用的自动模式分类器，检查名为 worker 的自定义代理在拒绝消息和活动列表中的标签。 [验收](Windows验收/CC-295-1b85adbfb1/验收记录.md) |
| CC-295-0089018cdd B5251 | 已核对待复现 | 共享 | 2.1.295 · 4770 | `` Fixed `--tools` and `--restricted` not applying to built-in tools that register after launch, and deprecated tool names reaching tools outside the caller's tool set `` | 功能与兼容 | Windows · 批量核对 10 · 工具池已有主代理过滤回归，尚需启动后动态注册及旧工具名和受限模式组合。 [验收](Windows验收/CC-295-0089018cdd/验收记录.md) |
| CC-290-7edf3502d2 B5083 | 环境受限 | 共享 | 2.1.290 · 5232 | `` [Code Review] Fixed blocking review comments sometimes opening with a "nit" label that contradicted their severity `` | 功能与兼容 | Windows · 批量核对 10 · 需代码审查服务返回阻断级意见，核对评论起始标签与判定严重度。 [验收](Windows验收/CC-290-7edf3502d2/验收记录.md) |
| CC-287-0136a46b80 B4731 | 已核对待复现 | 共享 | 2.1.287 · 5393 | `` Fixed `--include-partial-messages` sending a cut-short reply's `message_stop` late or never, so apps could show the reply as still in progress `` | 功能与兼容 | Windows · 批量核对 10 · 待重放输出截短的流式回复，按消息编号检查结束事件的顺序和次数。 [验收](Windows验收/CC-287-0136a46b80/验收记录.md) |
| CC-286-56707240c8 B4656 | 已核对待复现 | 共享 | 2.1.286 · 5502 | `` Fixed a row with no details, such as an action row with a long name, pushing every other row's details to the right in list screens `` | 功能与兼容 | Windows · 批量核对 10 · 需在带详情的选择列表中插入超长无详情操作行，检查其余列是否整体偏移。 [验收](Windows验收/CC-286-56707240c8/验收记录.md) |
| CC-282-a15297432e B4292 | 已核对待复现 | 共享 | 2.1.282 · 5942 | `` Fixed screen-reader mode, quoted lists and very long lists dropping the blank lines at the top of a code block that opens a list item, directly or inside a quote `` | 功能与兼容 | Windows · 批量核对 10 · 在引用与长列表开头放带空白的代码块，分别检查普通和读屏渲染路径。 [验收](Windows验收/CC-282-a15297432e/验收记录.md) |
| CC-282-3ddc0777c3 B4273 | 已核对待复现 | 共享 | 2.1.282 · 5923 | `` Fixed tool input validation errors naming only an unknown, missing or mistyped parameter when other parameters in the same call were also invalid; those are now listed too `` | 功能与兼容 | Windows · 批量核对 10 · 待一次提交包含未知、缺失和类型错误的多个字段，核对校验反馈是否列举完整。 [验收](Windows验收/CC-282-3ddc0777c3/验收记录.md) |
| CC-281-d74b742d44 B4174 | 已核对待复现 | 共享 | 2.1.281 · 6071 | `` Fixed bulleted lists of plain numbers (like `- 316.`) showing as letters, roman numerals or the wrong numbers `` | 功能与兼容 | Windows · 批量核对 10 · 需将带句点的纯数字作为无序列表内容，检查序号未被重新解释。 [验收](Windows验收/CC-281-d74b742d44/验收记录.md) |
| CC-281-d262f373ef B4173 | 已核对待复现 | 共享 | 2.1.281 · 6070 | `` Fixed an extra blank line above a list item whose text starts on the line after its bullet, in screen-reader mode, quoted lists and long lists `` | 功能与兼容 | Windows · 批量核对 10 · 待比较项目标记与正文换行分隔时的普通、引用及读屏布局。 [验收](Windows验收/CC-281-d262f373ef/验收记录.md) |
| CC-280-500fe66865 B4014 | 已核对待复现 | 共享 | 2.1.280 · 6191 | `` Fixed multi-select option descriptions being indented under the option number instead of under the label `` | 功能与兼容 | Windows · 批量核对 10 · 需在多选列表中混合短标签和长说明，比较说明缩进与标签文本列。 [验收](Windows验收/CC-280-500fe66865/验收记录.md) |
| CC-275-1acc04b314 B3907 | 环境受限 | 共享 | 2.1.275 · 6476 | `` [Code Review] Fixed reviews occasionally dropping part of their analysis when one of the reviewing agents returned its findings in an unexpected format `` | 功能与兼容 | Windows · 批量核对 10 · 需代码审查并发返回有效与异常结构，检查有效发现是否仍被保留。 [验收](Windows验收/CC-275-1acc04b314/验收记录.md) |
| CC-274-6d03b3f977 B3760 | 已核对待复现 | 共享 | 2.1.274 · 6502 | `` Fixed AskUserQuestion preview notes being attached to a previously chosen option instead of the highlighted one `` | 功能与兼容 | Windows · 批量核对 10 · 已有自定义答案处理断言，仍需切换选项后立即提交备注，核对绑定目标。 [验收](Windows验收/CC-274-6d03b3f977/验收记录.md) |
| CC-271-46a61edc5b B3643 | 环境受限 | Win | 2.1.271 · 6701 | `` Fixed custom agents, slash commands and output styles beyond the first not loading from a virtual drive that reports inode 0, such as an encrypted vault mounted as a Windows drive `` | 功能与兼容 | Windows · 批量核对 10 · 需要能报告 inode 为零的挂载卷，逐项核对多份命令、代理和输出风格的发现数量。 [验收](Windows验收/CC-271-46a61edc5b/验收记录.md) |
| CC-268-109c05123b B3520 | 环境受限 | 共享 | 2.1.268 · 6960 | `` [Code Review] Fixed reviews sometimes ending as incomplete when one of the agents verifying a finding failed midway; the review now replaces that agent and reaches a verdict `` | 功能与兼容 | Windows · 批量核对 10 · 需代码审查中的验证代理在执行中失败，检查替代代理及最终判定。 [验收](Windows验收/CC-268-109c05123b/验收记录.md) |
| CC-261-b4bfb84aab B3297 | 环境受限 | 共享 | 2.1.261 · 7102 | `` Fixed feature flags gated to a newer version occasionally applying to an older Claude Code version running on the same machine `` | 功能与兼容 | Windows · 批量核对 10 · 需不同版本共享特性缓存的隔离安装，核对版本门槛及旧版本读取行为。 [验收](Windows验收/CC-261-b4bfb84aab/验收记录.md) |
| CC-260-9e0f3a979e B3248 | 已核对待复现 | 共享 | 2.1.260 · 7189 | `` Fixed repository detection for GitLab projects in nested subgroups (e.g. `gitlab.com/group/subgroup/project`) `` | 功能与兼容 | Windows · 批量核对 10 · 需离线对照含多层 GitLab 子组的 SSH 与 HTTPS 地址，验证主机与完整项目路径。 [验收](Windows验收/CC-260-9e0f3a979e/验收记录.md) |
| CC-257-31c3698206 B3130 | 已核对待复现 | 共享 | 2.1.257 · 7327 | `` Fixed Claude not being told when you stop a background command from the tasks panel or a connected client `` | 功能与兼容 | Windows · 批量核对 10 · 从任务面板和连接客户端分别停止后台命令，核验模型接收的通知及终止原因。 [验收](Windows验收/CC-257-31c3698206/验收记录.md) |
| CC-246-0aa5c6d887 B2880 | 已核对待复现 | 共享 | 2.1.246 · 7575 | `` Fixed prompts beginning with `/--` (e.g. Lean doc comments) being rejected as an unknown slash command instead of being sent to Claude `` | 功能与兼容 | Windows · 批量核对 10 · 需比较以斜杠和双短横线开头的注释与真实命令，检查是否作为普通文本投递。 [验收](Windows验收/CC-246-0aa5c6d887/验收记录.md) |
| CC-246-ac6256ab3d B2878 | 已核对待复现 | 共享 | 2.1.246 · 7573 | `` Fixed `/stats` activity heatmap showing each day's activity one cell off (Sunday's count under Monday) in timezones east of UTC `` | 功能与兼容 | Windows · 批量核对 10 · 需固定东八区周日和周一零点前后记录，核对热力图日期列及活动数。 [验收](Windows验收/CC-246-ac6256ab3d/验收记录.md) |
| CC-236-d7da5f4fa5 B2666 | 已核对待复现 | 共享 | 2.1.236 · 7801 | `` Fixed `SendMessage` calls being rejected when a malformed closing tag left the message text inside the summary field `` | 功能与兼容 | Windows · 批量核对 10 · 旧批未触发摘要标签异常。需以格式不完整的消息回放核对正文与摘要字段恢复。 [验收](Windows验收/CC-236-d7da5f4fa5/验收记录.md) |
| CC-235-773b0d36f5 B2648 | 已核对待复现 | 共享 | 2.1.235 · 7838 | `` Fixed slash commands run while Claude is responding showing HTML entities instead of the actual characters `` | 功能与兼容 | Windows · 批量核对 10 · 需在回复尚未结束时执行带特殊字符的本地命令，比较展示文字和实体编码。 [验收](Windows验收/CC-235-773b0d36f5/验收记录.md) |
| CC-232-4c10b1f3f0 B2544 | 环境受限 | 共享 | 2.1.232 · 7953 | `` Fixed mTLS client certificate rotation requiring a restart; Claude Code now reloads the rotated cert and key automatically on connection errors `` | 功能与兼容 | Windows · 批量核对 10 · 需支持轮换测试证书的双向 TLS 服务，核验连接失败后是否重载证书和私钥。 [验收](Windows验收/CC-232-4c10b1f3f0/验收记录.md) |
| CC-218-d192b37134 B2298 | 已核对待复现 | 共享 | 2.1.218 · 8241 | `` Fixed rare negative or incorrect turn duration measurements after a system clock adjustment by timing turns with a monotonic clock `` | 功能与兼容 | Windows · 批量核对 10 · 需用模拟时钟分别前拨和回拨，检查工具与轮次耗时是否始终非负。 [验收](Windows验收/CC-218-d192b37134/验收记录.md) |
| CC-218-585ba74903 B2293 | 环境受限 | 共享 | 2.1.218 · 8236 | `` Fixed VoiceOver reading "new line" instead of echoing the typed space at the end of the input in `--ax-screen-reader` mode `` | 功能与兼容 | Windows · 批量核对 10 · 缺 macOS VoiceOver 朗读环境，需检查行尾输入空格时实际语音事件。 [验收](Windows验收/CC-218-585ba74903/验收记录.md) |
| CC-218-b66ac94e9d B2291 | 已核对待复现 | 共享 | 2.1.218 · 8234 | `` Fixed an engine teardown race that could start and abandon a phantom turn, and made input pushed after close consistently rejected `` | 功能与兼容 | Windows · 批量核对 10 · 需在引擎关闭与消息投递的临界点记录新轮次创建、取消及调用方收到的错误。 [验收](Windows验收/CC-218-b66ac94e9d/验收记录.md) |
| CC-211-dc072e4740 B2112 | 已核对待复现 | 共享 | 2.1.211 · 8457 | `` Fixed routines with no schedule reporting a next run time in the year 1 `` | 功能与兼容 | Windows · 批量核对 10 · 需对照无调度与有调度的任务显示，核验无效的下一次时间不会渲染成日期。 [验收](Windows验收/CC-211-dc072e4740/验收记录.md) |
| CC-210-0f6e73748f B2060 | 环境受限 | 共享 | 2.1.210 · 8477 | `` Fixed the `ultracode` keyword opt-in firing on non-human-originated input such as webhook payloads and relayed PR comments `` | 功能与兼容 | Windows · 批量核对 10 · 需支持该特性和非人工输入来源的宿主，核对转发消息中的关键词是否误触发模式。 [验收](Windows验收/CC-210-0f6e73748f/验收记录.md) |
| CC-208-2c5c1bc568 B2023 | 已迁移 | 共享 | 2.1.208 · 8525 | `` Fixed `CLAUDE_CODE_MAX_OUTPUT_TOKENS` and similar env vars silently using the mantissa of scientific-notation values (`1e6` became `1`) `` | 功能与兼容 | Windows · 批量核对 10 · 575e2d6e 修正有界整数解析，科学计数法和千位单位不再只取前缀，非法时长回退默认值。 [验收](Windows验收/CC-208-2c5c1bc568/验收记录.md) |
| CC-207-6e44d0eaea B2002 | 环境受限 | 共享 | 2.1.207 · 8577 | `` Fixed Deep research runs labeling every Fetch-phase agent "unknown" — chips now show the source hostname `` | 功能与兼容 | Windows · 批量核对 10 · 需深度研究的多来源抓取会话，检查各代理标签是否关联实际来源主机。 [验收](Windows验收/CC-207-6e44d0eaea/验收记录.md) |
| CC-206-108b5cbdd7 B1980 | 已核对待复现 | 共享 | 2.1.206 · 8609 | `` Fixed `/status` listing the same broken-install warning twice `` | 功能与兼容 | Windows · 批量核对 10 · 与 B7273 共享状态诊断入口，需另验损坏安装单条告警的显示次数。 [验收](Windows验收/CC-206-108b5cbdd7/验收记录.md) |
| CC-154-0e408f4cbd B1295 | 已核对待复现 | 共享 | 2.1.154 · 9378 | `` `/simplify` now runs a cleanup-only review (reuse, simplification, efficiency, altitude) and applies the fixes, instead of running the full `/code-review --fix` bug-hunting review `` | 功能与兼容 | Windows · 批量核对 10 · 需对比简化命令的实际审查范围和编辑结果，检查是否意外启动完整缺陷审查。 [验收](Windows验收/CC-154-0e408f4cbd/验收记录.md) |
| CC-153-922e610675 B1255 | 环境受限 | 共享 | 2.1.153 · 9421 | `` Claude Code now shows a one-time notice when your npm global install can't auto-update; `/doctor` lists the fixes `` | 功能与兼容 | Windows · 批量核对 10 · 需不可写的 npm 全局安装和隔离更新检查，核对首次提醒及后续诊断建议。 [验收](Windows验收/CC-153-922e610675/验收记录.md) |
| CC-152-10c9df5385 B1242 | 已核对待复现 | 共享 | 2.1.152 · 9480 | `` Fixed clicking a link inside an expanded tool result collapsing the section instead of opening the link `` | 功能与兼容 | Windows · 批量核对 10 · 需点击已展开结果中的链接，检查事件只触发链接打开而不折叠内容。 [验收](Windows验收/CC-152-10c9df5385/验收记录.md) |
| CC-152-33697e0332 B1241 | 已核对待复现 | 共享 | 2.1.152 · 9479 | `` Fixed focus mode showing a spurious "N messages hidden" count on turns with no hidden activity `` | 功能与兼容 | Windows · 批量核对 10 · 在焦点视图仅保留可见活动时检查隐藏消息计数，另设真实隐藏项作为对照。 [验收](Windows验收/CC-152-33697e0332/验收记录.md) |
| CC-147-b660a52f54 B1191 | 已核对待复现 | 共享 | 2.1.147 · 9562 | `` Fixed slash commands followed by a tab or newline being treated as an unknown command `` | 功能与兼容 | Windows · 批量核对 10 · 需将同一命令后的空格分别换成制表符和换行，对比命令名称与参数分界。 [验收](Windows验收/CC-147-b660a52f54/验收记录.md) |
| CC-145-d064b95715 B1157 | 环境受限 | 共享 | 2.1.145 · 9584 | `` Fixed `/review` using a deprecated `projectCards` GraphQL query that errored on repos with Classic Projects `` | 功能与兼容 | Windows · 批量核对 10 · 缺具备相应项目元数据的 GitHub 审查服务，待核验查询兼容性。 [验收](Windows验收/CC-145-d064b95715/验收记录.md) |
| CC-144-123df265c6 B1104 | 已核对待复现 | 共享 | 2.1.144 · 9604 | `` Fixed pressing Escape in the AskUserQuestion notes field aborting the turn instead of returning to answer selection `` | 功能与兼容 | Windows · 批量核对 10 · 需在答案备注编辑中按 Esc，检查返回选择列表且未中止外层会话。 [验收](Windows验收/CC-144-123df265c6/验收记录.md) |
| CC-141-97ca0a8dd4 B1005 | 已核对待复现 | 共享 | 2.1.141 · 9739 | `` Fixed error overlay dumping minified bundle source that hid the original error message `` | 功能与兼容 | Windows · 批量核对 10 · 待在压缩后的测试构建中触发可控渲染错误，检查覆盖层优先展示有效错误信息。 [验收](Windows验收/CC-141-97ca0a8dd4/验收记录.md) |
| CC-141-0bbc5a1ccf B1001 | 已核对待复现 | 共享 | 2.1.141 · 9735 | `` Fixed AskUserQuestion popup hiding the last line of preceding chat content `` | 功能与兼容 | Windows · 批量核对 10 · 待在短终端的末行显示消息后打开问题框，核验原文末行及滚动位置。 [验收](Windows验收/CC-141-0bbc5a1ccf/验收记录.md) |
| CC-139-9d65f68194 B953 | 已核对待复现 | 共享 | 2.1.139 · 9830 | `` Fixed task polling and `fs.watch` being resurrected when the last subscriber leaves while a fetch is in flight `` | 功能与兼容 | Windows · 批量核对 10 · 需在任务查询未返回时移除最后一个订阅者，检查轮询和文件监听是否再次注册。 [验收](Windows验收/CC-139-9d65f68194/验收记录.md) |
| CC-138-48764598f2 B909 | 环境受限 | 共享 | 2.1.138 · 9840 | `` Internal fixes `` | 功能与兼容 | Windows · 批量核对 10 · 上游条目仅写 Internal fixes，未标明模块、输入和预期行为，缺少可判定的具体问题描述。 [验收](Windows验收/CC-138-48764598f2/验收记录.md) |
| CC-117-a2861a606c B541 | 已核对待复现 | 共享 | 2.1.117 · 10267 | `` Fixed rare spurious escape/return triggers when key names arrive as coalesced text over slow connections `` | 功能与兼容 | Windows · 批量核对 10 · 需按慢速连接的事件分块重放按键名称文本，确认不会生成伪退出和提交事件。 [验收](Windows验收/CC-117-a2861a606c/验收记录.md) |
| CC-105-f566be8813 B346 | 已核对待复现 | 共享 | 2.1.105 · 10484 | `` Fixed queued user prompts disappearing from focus mode `` | 功能与兼容 | Windows · 批量核对 10 · 需在焦点模式中排入多条未投递输入，对照列表展示和模型实际接收时机。 [验收](Windows验收/CC-105-f566be8813/验收记录.md) |
| CC-105-fddcc1e6a8 B342 | 已核对待复现 | 共享 | 2.1.105 · 10480 | `` Fixed leading whitespace being trimmed from assistant messages, breaking ASCII art and indented diagrams `` | 功能与兼容 | Windows · 批量核对 10 · 待以缩进图形、代码与常规段落开头的助手消息比较首行前导空白。 [验收](Windows验收/CC-105-fddcc1e6a8/验收记录.md) |
| CC-101-5958e951bd B313 | 已核对待复现 | 共享 | 2.1.101 · 10537 | `` Fixed `/context` Free space and Messages breakdown disagreeing with the header percentage `` | 功能与兼容 | Windows · 批量核对 10 · 需在固定上下文长度下比较空闲容量和消息分类数与页头百分比的舍入结果。 [验收](Windows验收/CC-101-5958e951bd/验收记录.md) |
| CC-101-efb8528605 B309 | 环境受限 | 共享 | 2.1.101 · 10533 | `` Fixed `RemoteTrigger` tool's `run` action sending an empty body and being rejected by the server `` | 功能与兼容 | Windows · 批量核对 10 · 缺 RemoteTrigger 服务端入口，需在隔离触发器上验证运行请求的非空负载及回执。 [验收](Windows验收/CC-101-efb8528605/验收记录.md) |
| CC-91-37b34056cd B145 | 环境受限 | Win | 2.1.91 · 10726 | `` Fixed Windows version cleanup not protecting the active version's rollback copy `` | 功能与兼容 | Windows · 批量核对 10 · 需可隔离的多版本 Windows 安装和回滚副本，核对清理候选不会含当前可恢复版本。 [验收](Windows验收/CC-91-37b34056cd/验收记录.md) |
| CC-326-3093c03b91 B7236 | 环境受限 | 共享 | 2.1.326 · 2553 | `` Fixed the arrow keys and `q` not working in a pager that `claude --help` is piped to, as in `claude --help \| less` `` | 交互呈现 | Windows · 批量核对 10 · 需交互式分页器与独立控制终端，检查方向键和退出键由分页器接收。 [验收](Windows验收/CC-326-3093c03b91/验收记录.md) |
| CC-187-54544b0fa0 B1722 | 已核对待复现 | 共享 | 2.1.187 · 8903 | `` Fixed agent stop notifications not correctly attributing who stopped the agent, and improved wording ("finished"/"stopped" instead of "came to rest") `` | 交互呈现 | Windows · 批量核对 10 · 需对照用户及父代理分别发起停止时的通知来源、任务状态和最终描述。 [验收](Windows验收/CC-187-54544b0fa0/验收记录.md) |
| CC-149-8b54e18d6c B1209 | 已核对待复现 | 共享 | 2.1.149 · 9513 | `` Fixed slash-command argument-hint clipping trailing typed characters when the hint overflows the input box `` | 交互呈现 | Windows · 批量核对 10 · 待把参数提示推至输入框末列，检查超宽时不会截去已输入的尾部。 [验收](Windows验收/CC-149-8b54e18d6c/验收记录.md) |
| CC-144-feedc922bb B1129 | 已核对待复现 | 共享 | 2.1.144 · 9629 | `` Fixed custom `spinnerVerbs` applying to the post-turn duration message — past-tense built-ins like "Worked for 5s" are restored there `` | 交互呈现 | Windows · 批量核对 10 · 需自定义运行中动词后完成当前轮，检查完成文案仍使用独立的结束时态。 [验收](Windows验收/CC-144-feedc922bb/验收记录.md) |

<a id="pending-1"></a>
### 会话与历史（6）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-341-18f527a717 B9375 | 已核对待复现 | Win | 2.1.341 · 237 | `` Windows: Fixed commands that Claude runs continuing after you quit the app, and background commands after you rewind `` | 功能与兼容 | Windows · 批量核对 10 · 已有退出等待子树的断言，仍需真实桌面退出和回退会话后检查后台命令存活。 [验收](Windows验收/CC-341-18f527a717/验收记录.md) |
| CC-339-7944b6d7e4 B9185 | 已核对待复现 | Win | 2.1.339 · 388 | `` Fixed more menus, lists and forms ignoring keys and clicks just after they open, and background sessions on Windows doing the same `` | 功能与兼容 | Windows · 批量核对 10 · 待在控件首次出现时立即发键盘和点击事件，核验前后台会话各自的事件接收。 [验收](Windows验收/CC-339-7944b6d7e4/验收记录.md) |
| CC-333-438ee624e0 B8362 | 已核对待复现 | Win | 2.1.333 · 1289 | `` Windows: Fixed an idle session using a full CPU core after a folder it watched was deleted `` | 功能与兼容 | Windows · 批量核对 10 · 需在监听目录被移除后长时间采集空闲 CPU，核对重试频率和监听清理。 [验收](Windows验收/CC-333-438ee624e0/验收记录.md) |
| CC-325-2d20eae57c B7009 | 样本一致 | Win | 2.1.325 · 2832 | `` Fixed an in-session `/resume` on Windows dropping a project's saved trust when the session was recorded with a different drive-letter case `` | 功能与兼容 | Codex（Windows） B7008 修后会话内 /resume 保留原项目信任，未生成新盘符键。[验收](Windows验收/CC-325-2d20eae57c/验收记录.md) |
| CC-325-02b5e1ea10 B7008 | 已迁移 | Win | 2.1.325 · 2831 | `` Fixed `/resume` on Windows refusing or hiding sessions whose folder was recorded with a different drive-letter case or slashes `` | 功能与兼容 | Codex（Windows） 20083ddc 修复全项目选择时同目录盘符大小写、斜杠误判，终端恢复通过。[验收](Windows验收/CC-325-02b5e1ea10/验收记录.md) |
| CC-217-143991cb0f B2272 | 已核对待复现 | Win | 2.1.217 · 8274 | `` Fixed background shells sometimes becoming impossible to stop after a session is sent to the background (`/background` or `←`) or when the session exits on a heavily loaded machine, most visible on Windows `` | 功能与兼容 | Windows · 批量核对 10 · 已有子树回收检查，仍需 Windows 高负载下转后台、停止及退出的组合验证。 [验收](Windows验收/CC-217-143991cb0f/验收记录.md) |

<a id="pending-2"></a>
### 任务与子代理（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-51ce2b7636 B9469 | 环境受限 | Win | 2.1.345 · 142 | `` Windows: Fixed subagents and workflows failing when your computer wakes from sleep `` | 功能与兼容 | Windows · 批量核对 10 · 需支持真实休眠唤醒的 Windows 测试机，核对代理和工作流在恢复后的状态与报错。 [验收](Windows验收/CC-345-51ce2b7636/验收记录.md) |
| CC-203-e9993be701 B1924 | 已核对待复现 | Win | 2.1.203 · 8674 | `` Fixed background task output on Windows being permanently replaced by an empty file after `/clear` `` | 功能与兼容 | Windows · 批量核对 10 · 需在临时会话清空前后对比后台输出文件内容、读取偏移和后续写入。 [验收](Windows验收/CC-203-e9993be701/验收记录.md) |

<a id="pending-3"></a>
### 模型与请求（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-333-c35bcbb9ca B8363 | 环境受限 | Win | 2.1.333 · 1290 | `` Windows: Fixed tool calls being refused at the root of some network and virtual drives `` | 功能与兼容 | Windows · 批量核对 10 · 缺特定网络盘或虚拟卷根目录，需在卷根和普通子目录对比文件工具权限判定。 [验收](Windows验收/CC-333-c35bcbb9ca/验收记录.md) |
| CC-277-035909006c B3953 | 已核对待复现 | Win | 2.1.277 · 6332 | `` Fixed PDF page reads on Windows failing when the working folder's path is long (about 120 characters or more) `` | 功能与兼容 | Windows · 批量核对 10 · 待用同一测试 PDF 在短目录和超过 120 字符的目录分别读取指定页，核对临时图片和结果。 [验收](Windows验收/CC-277-035909006c/验收记录.md) |

<a id="later"></a>
## 暂缓（731）

原状态为「待迁移（第二批）」。保留重新评估条件，当前不排期。

<a id="later-5"></a>
### Shell 与进程（52）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-e0642e8a57 [B9303](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.340 · 318 | `` Fixed `claude respawn --all` repeating shell commands that had already run, and leaving finished background sessions on the old version after an update `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-335-4ee2074434 [B8776](第九十三批验收/验收记录.md) | 暂缓 | Win | 2.1.335 · 832 | `` Fixed the report URL from `/insights` not opening on Windows or when the path contains spaces `` | /insights 未注册。本地报告文件生成与打开需先提供报告入口，含 Windows 文件占用。 |  |
| CC-334-c479c4f488 [B8602](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 977 | `` Fixed plugin install records: a failed read of the list during an install no longer drops other plugins' records, and project or local installs are recorded for the launch folder after a shell `cd` `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-332-7b0731d070 [B8205](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1551 | `` Fixed a typed slash command's inline shell commands not running in Code Mode after a background script's output arrived `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-331-6b1412b904 [B8046](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1676 | `` Fixed Code Mode losing the middle of a long script output; Claude now gets a path to the uncut text (anthropics/claude-code#111373) `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-327-3bc4ad6034 [B7509](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2287 | `` Fixed the shell flashing on screen when ← opens the agents view in fullscreen mode `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-327-8fd4a051fb [B7507](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2285 | `` Fixed a blank screen and stray mouse codes in the shell after quitting with ctrl+c just after ← opens the agents view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-326-9ea4ca69ef [B7278](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2595 | `` Fixed the Ctrl+R search, the model picker, plan approval, question previews, background shell output and `/plugin` install choices being cut off in short fullscreen windows `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-a6b5d3b9e5 [B7265](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2582 | `` Fixed mouse escape codes being typed into the shell after exiting fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-2ba08175c5 [B7262](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2579 | `` Fixed the custom status line disappearing and the screen jumping on Ctrl+C, in `!` shell mode and while pasting an image `` | 自定义终端状态行与脚本输入。桌面没有同一渲染入口，第二批用脚本采样核验。 |  |
| CC-326-6b42619389 [B7257](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2574 | `` Fixed a multi-line shell command filling the screen in fullscreen while it runs `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-897cc6e309 [B7256](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2573 | `` Fixed finished tool groups in fullscreen counting a search or listing also as a shell command, and the tool timer there counting time at a permission prompt or queued behind another command `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-2ea0588195 [B7139](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2456 | `` Fixed mods being unable to use Bash, Read and other tools through `$.tool.call` and `$.tool.check` in Code Mode `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-326-8965fa610f [B7078](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2394 | `` Fixed background sessions losing the LLM gateway your shell exported after a crash, after a reopen from another folder, or when the background service lacks it: they now stop before any model request `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-323-44c51d3162 [B6833](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3061 | `` Fixed false "needs input" notifications in `claude agents` after replying to a blocked session, and repeated ones after a background turn ended with no text and only basic tools such as Bash or Read `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-323-20c1dbc671 [B6832](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3060 | `` Fixed background sessions ignoring a `DISABLE_ERROR_REPORTING` set only in your shell when the background service started without it `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-319-233d339660 [B6489](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3398 | `` Fixed a case where idle background sessions started through a shell-exported LLM gateway left the gateway after an update `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-312-1bc10ceec5 [B6086](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.312 · 3833 | `` Fixed agent view reopening in shell mode after exiting with Ctrl+D from an empty `!` input `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-301-313d811136 [B5698](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4345 | `` Fixed workflow scripts asking for permission or being refused when read, edited or re-run after a Bash `cd` in the same session `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-300-e64d63d6aa [B5630](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4410 | `` Fixed `claude daemon stop --any` printing "stopped" while a stuck background service kept running: it now waits, force-kills the service, and says so with exit 1 if it is still there `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-299-f54dfa19a2 [B5542](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4590 | `` Fixed a user-installed mod's `$.env.set` changing the environment or shell prefix that command hooks from managed settings start with `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-289-c72a2ea7c8 [B4883](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5237 | `` Fixed a deny or ask rule on a nested part of a compound shell command not holding over a user-installed mod's approval on managed machines `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-285-15bb28cafc [B4549](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5617 | `` Fixed `claude attach`, `logs`, `stop`, `respawn` and `rm` starting a new session with the command name as its prompt when options came before it, such as from a shell alias `` | 依赖未启用的后台会话服务。后台命令分派、参数与帮助。 |  |
| CC-282-22a1970295 [B4277](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5927 | `` Fixed garbled, misplaced rows in the non-fullscreen renderer after the screen got shorter while still taller than the terminal, e.g. deleting a prompt line while a shell command streams output `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-281-9f3df40bbc [B4171](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6068 | `` Fixed vim mode `cw` on a space, an empty line, a word's last letter or a one-letter word also changing the next word; word motions stopping inside words in Hindi, Bengali and other scripts; and `.`, `p` or `P` that inserts text starting with `!` switching to shell mode, losing text or editing the wrong character `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-281-8173c8736f [B4170](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6067 | `` Fixed vim mode: `dj`/`dk`/`dG`/`dgg` and their `c`/`y` forms acting on part of a line; `1G` going to the last line; `d0`/`c0`/`y0` doing nothing; the cursor being off by one after `.` repeats an insert; and `o`/`p` on a `!`-prefixed line switching to shell mode `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-275-e24c65ca46 [B3840](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6395 | `` Fixed vim mode placing the cursor one character right after a dot-repeated "!" or a fast-typed "i!" switched a non-empty prompt into shell mode `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-271-34b8f4cf0a [B3652](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.271 · 6710 | `` Fixed the terminal's replies to capability queries (`^[[?1;2c`) appearing at the shell prompt or in an editor when Claude Code exits, is suspended, or opens an editor right after starting `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-260-429df580a7 [B3242](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.260 · 7183 | `` Fixed Ctrl+Z in fullscreen leaving the shell on the alternate screen, drawn over the paused interface `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-257-645cd7c36f [B3136](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7333 | `` Fixed leftover `cc-daemon-*` folders in the system temp directory after an interrupted background daemon start; the `cleanupPeriodDays` retention sweep now removes them `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-257-40316527d3 [B3105](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7302 | `` Fixed fullscreen mode not letting you click `!` shell command output to expand it `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-251-05c0df2016 [B3034](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7420 | `` Fixed backgrounded sessions (`←`, `/background`, `--bg`) losing a Vertex/Bedrock gateway (`ANTHROPIC_*_BASE_URL` + `CLAUDE_CODE_SKIP_*_AUTH`) exported in the shell, so every request failed `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-216-db0b7cf9d0 [B2231](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8296 | `` Fixed `claude daemon stop --any` potentially terminating an unrelated process via a stale legacy daemon lockfile `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-214-0c3a3c2c9f [B2199](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8358 | `` Fixed a displaced background daemon deleting its successor's control socket on shutdown, which made the next client kill the healthy replacement daemon `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-212-16578b6253 [B2136](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.212 · 8393 | `` Fixed `/background` and `claude --bg` failing with "EUNKNOWN: unknown error, uv_spawn" on Windows when Group Policy blocks PowerShell 5.1; the daemon now prefers PowerShell 7 `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-206-d61bad4ed1 [B1977](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.206 · 8606 | `` Fixed `claude rm` leaving the removed job in the daemon roster, causing the row to reappear in `claude agents` `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-206-d537a78f25 [B1970](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.206 · 8599 | `` Fixed `CLAUDE_CODE_EXTRA_BODY` being silently ignored by `claude agents` / `--bg` background workers; the shell-exported override now follows the dispatching session `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-203-e6541f99b3 [B1926](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8676 | `` Fixed the terminal flickering and jumping while typing in bash mode when a shell-history suggestion was shown `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-203-0706109f10 [B1907](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.203 · 8657 | `` Fixed background agents inheriting a stale `PATH` from the daemon instead of the dispatching shell, causing missing tools on Windows `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-200-edb5389876 [B1870](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8721 | `` Fixed background-agent daemon handover so a reinstalled older build can no longer take over the daemon; build recency is now judged by the version's embedded build timestamp `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-198-b84d38ab29 [B1825](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.198 · 8780 | `` Fixed pressing `←` inside `claude attach <id>` exiting to the shell instead of opening the agent view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-178-735184fcad [B1602](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.178 · 9044 | `` Fixed `claude agents` workers failing with `401 Invalid bearer token` when the daemon was started from a shell with a custom API gateway via `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-176-dbbd18741a [B1585](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.176 · 9076 | `` Fixed the Windows background-service daemon not starting when `~/.claude/daemon` has the ReadOnly attribute set `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-174-8192152626 [B1557](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.174 · 9091 | `` Fixed background sessions inheriting another session's `ANTHROPIC_*` provider env (gateway URL, custom headers, `/model` aliases) from the shell that started the background daemon `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-160-7bd93a5f5c [B1375](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.160 · 9301 | `` Fixed `claude --bg` occasionally failing with "socket missing" when the background daemon was cold-starting on a loaded machine `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-153-f10e59f5c2 [B1269](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9435 | `` Fixed `claude agents` and `claude --bg` running on a stale daemon started before binary-takeover support, even after upgrading `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-149-c837de2648 [B1206](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.149 · 9510 | `` Fixed `otelHeadersHelper` failing silently when the script path contains spaces; helper failures are now reported in `/doctor` and the debug log `` | 后续评估。依赖导出器配置及诊断提示。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-143-b590fcd696 [B1089](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.143 · 9675 | `` Fixed: background daemon spawn now falls back to the running binary when the `~/.local/bin/claude` launcher is missing or non-executable `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-143-56e1182b9e [B1070](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.143 · 9656 | `` Fixed agent view spawning repeated PowerShell processes on Windows when listing sessions `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-142-67b4f56161 [B1045](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9691 | `` Fixed `claude agents` "v to open in editor" using the daemon's default editor instead of your shell's `$EDITOR`/`$VISUAL` `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-141-a375374d61 [B986](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.141 · 9720 | `` Fixed `claude daemon status` and `/doctor` on Windows throwing when the daemon pipe key file is locked or unreadable — now shows the underlying error instead of an opaque failure `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-111-1a70efac34 [B453](第七十批验收/验收记录.md) | 暂缓 | Win | 2.1.111 · 10387 | `` Fixed bare URLs in bash/PowerShell/MCP tool output being unclickable when the terminal wraps them across lines `` | 终端超链接与复制协议。桌面 Markdown 走独立渲染器，第二批校验链接或复制行为。 |  |

<a id="later-6"></a>
### 文件与搜索（11）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-4b84728076 [B9309](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.340 · 324 | `` Fixed workflows sometimes stopping with a "bad file descriptor" error `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-340-d4846d692a [B9290](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.340 · 305 | `` Fixed Code Mode stopping when it took over 20 seconds to read or edit a file; it now waits up to 5 minutes `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-8a822e1e04 [B7638](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2097 | `` Fixed an @-mentioned small file not being attached in Code Mode after a script had read or written it `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-323-cdca671952 [B6766](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2994 | `` Fixed WebFetch not rechecking organization policy and `CLAUDE_CODE_DISABLE_WEB_FETCH` at each call `` | WebFetch 启用及无数据超时。未检出 CLAUDE_CODE_DISABLE_WEB_FETCH  入口。 |  |
| CC-323-1df30b9201 [B6741](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2969 | `` Fixed a mod's hot reload sometimes ignoring a file created just after a failed reload `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-311-7b2ad51a8c [B6014](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3889 | `` Fixed the Write tool's file preview skipping rows and miscounting hidden lines when a line is wider than the terminal `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-299-161c07488d [B5482](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4529 | `` Fixed a mod's hot reload ignoring a fix saved right after a failed reload; saving a mod file without changing it no longer reloads the mod `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-292-e140b0cbdc [B5124](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4982 | `` Fixed Write, Edit, NotebookEdit and LSP rows, and single Read, Grep and Glob rows, hiding why a mod denied the call: the row now shows the reason `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-290-6cdb88b448 [B5013](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5148 | `` Fixed `CLAUDE_CODE_USER_DIALOG_TIMEOUT_MS=5m` being read as 5 ms and cancelling remote dialogs at once; values with a unit suffix now fall back to `dialogExpiry` `` | 对话框超时配置及单位解析。未检出 CLAUDE_CODE_USER_DIALOG_TIMEOUT_MS  入口。 |  |
| CC-280-ca4027d03f [B4036](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6213 | `` Fixed `claude agents` showing a blank, unresponsive screen instead of an error when the temp directory is full, not writable or owned by another user `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-120-cd91521d81 [B649](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.120 · 10147 | `` Fixed Write tool output collapsing instead of expanding when clicking "+N lines" in fullscreen `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |

<a id="later-7"></a>
### 权限与安全（14）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-330-c7a7f9c5d9 [B7902](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1809 | `` Fixed a long pause in Code Mode after code that read hundreds of files in projects with path-scoped rules or Read deny rules `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-327-87040e34d2 [B7449](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2223 | `` Fixed a running Code Mode script in auto mode getting permission prompts and denials once Claude started a second script that auto mode also allowed `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-316-01c1f9a12c [B6222](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.316 · 3659 | `` Fixed a managed `autoMode.allow` list without `"$defaults"` getting the built-in exceptions back from a host app's `--settings`, a first rule added in `/permissions`, or `/auto-mode-setup` `` | autoMode · 没有对应自动分类规则列表，后续一起验证默认规则的合并和替换。 |  |
| CC-302-8809413419 [B5731](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.302 · 4261 | `` Fixed `classifier_category` missing from OpenTelemetry `tool_decision` events for most auto mode classifier blocks, and new `tool_decision` attributes pushing out `tool_use_id`, `tool_source` and `tool_parameters` when `OTEL_LOGRECORD_ATTRIBUTE_COUNT_LIMIT` is low `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-267-9e89eed369 [B3402](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.267 · 6972 | `` Fixed Workflow `agent()` calls with large output schemas being refused in auto mode instead of being checked by the safety classifier `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-223-2bc8f13e59 [B2406](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.223 · 8110 | `` Fixed workflow scripts being able to use dynamic `import()` to run code outside the workflow sandbox `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-196-8425c55424 [B1788](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8811 | `` Fixed `claude agents --dangerously-skip-permissions` silently falling back to auto mode instead of showing the bypass disclaimer and applying bypass mode to spawned agents `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-191-98a5168988 [B1741](第一百五十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.191 · 8874 | `` Fixed `/permissions` Recently-denied tab: approving a denial now persists on close instead of being silently discarded `` | 现有权限列表无最近拒绝页，增设后核对批准结果关闭时的持久化。 |  |
| CC-186-217914b4cd [B1692](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8930 | `` Fixed misaligned option numbers in permission prompts when the option text overflows `` | 普通卡使用直接按钮，无终端选项序号。CLI 长文换行排后续。 |  |
| CC-142-f1feb7cf43 [B1048](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9694 | `` Fixed `claude --bg --dangerously-skip-permissions` not persisting across retire/wake `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-140-e9750ed45d [B967](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.140 · 9778 | `` Fixed managed `extraKnownMarketplaces` auto-update policy not being persisted to `known_marketplaces.json` `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-140-11b967dea2 [B962](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.140 · 9773 | `` Fixed `/goal` silently hanging when `disableAllHooks` or `allowManagedHooksOnly` is set — now shows a clear message instead of an indicator that never resolves `` | Moss -p 未识别 /goal。待有目标评估器后验证钩子限制、后台任务和同名钩子。 |  |
| CC-119-e17fb0b18b [B606](第一百五十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.119 · 10179 | `` Fixed auto mode overriding plan mode with conflicting "Execute immediately" instructions `` | 引入 auto 与计划模式切换后检查系统提示，保留计划阶段只读语义。 |  |
| CC-90-3216d3d4e5 [B126](第一百五十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.90 · 10742 | `` Fixed auto mode not respecting explicit user boundaries ("don't push", "wait for X before Y") even when the action would otherwise be allowed `` | 引入自动审查后验证用户明示的暂停或禁止要求，现有规则不判断自然语言意图。 |  |

<a id="later-8"></a>
### 配置与项目说明（2）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-329-a7f040101e [B7804](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1986 | `` Fixed mods that list only some tools silently turning Code Mode off; such a mod no longer keeps it off, so use managed settings for that `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-407911f739 [B7641](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2100 | `` Fixed Claude in Code Mode not being told to run workflows only when you ask, or the workflow size you set in `/config` `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |

<a id="later-9"></a>
### Git 与工作树（23）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-98b2bc6f16 [B9520](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 13 | `` Fixed deleting a background session in `claude agents` also deleting a worktree that another session uses, with its uncommitted changes `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-334-7365253d6d [B8597](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 972 | `` Fixed a running workflow's progress not being saved after the session moved to another folder or worktree `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-334-d6479f4738 [B8592](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 967 | `` Fixed `/cd` not loading the new folder's CLAUDE.md after entering and leaving a worktree `` | /cd 未注册。缺会话内目录迁移入口。联验历史、工作区信任、设置和上下文后再开放。 |  |
| CC-330-bbba203bdb [B7927](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1836 | `` Fixed `claude daemon logs` never exiting inside a git repository when there is no log file `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-327-eab9acc691 [B7498](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2276 | `` Fixed `claude agents` and `claude rm` refusing to remove a fully pushed session ("The worktree has unpushed commits") when its worktree has a file or folder named `HEAD` at the top level `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-300-e6620600e8 [B5612](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4392 | `` Fixed OpenTelemetry `tool_result` events missing `git_commit_id` after `git commit -q` in repositories using reftable ref storage `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-296-ce929d3c6b [B5386](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4695 | `` Fixed OpenTelemetry `tool_result` events missing `git_commit_id` after `git commit -q` or `git -C <dir> commit` `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-290-b5b7f99dd3 [B4958](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5093 | `` Fixed agent view losing a background session's `/loop` run count, countdown and live status line after the session enters a worktree that it creates `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-287-6c352f36a5 [B4716](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5378 | `` Fixed background sessions that could not be reopened from `claude agents` after the agent exited and removed the worktree the session was started in `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-268-c8e255ea11 [B3470](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.268 · 6894 | `` Fixed `claude agents` session delete getting stuck when a worktree can't be removed: the message names the cause and next step, and for a git worktree ctrl+x again deletes the directory anyway `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-248-a4eed3c293 [B2980](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7493 | `` Fixed a backgrounded worktree session losing its checkout: the background session now holds the worktree's lock while it runs, so cleanup and `git worktree remove` leave it alone `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-248-9d19a77362 [B2965](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7478 | `` Fixed `claude agents` and `claude rm` refusing to delete a session ("has commits that are not pushed anywhere") when its worktree branch was already merged into your checked-out default branch (e.g. local `main`) but not yet pushed `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-216-b0ef721a08 [B2230](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8295 | `` Fixed background sessions whose worktree has no git repository being undeletable `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-214-353b7b3bb4 [B2202](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8361 | `` Fixed background sessions dispatched from a non-git folder being impossible to delete from the agents view `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-211-8f2ba1edb5 [B2106](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.211 · 8451 | `` Fixed `claude agents` jobs becoming permanently undeletable when git no longer recognizes their worktree — the row now shows why the delete was refused instead of silently reappearing `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-210-564f7eab08 [B2076](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.210 · 8494 | `` Fixed killed background sessions leaving a permanent `git worktree lock` behind; the periodic sweep now releases locks whose owning process is gone `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-207-996bd141e7 [B1999](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.207 · 8574 | `` Fixed background sessions that entered a git worktree resuming blank after a cold reopen from the agent list `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-203-fefdc14f7f [B1923](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8673 | `` Fixed the `@` directory picker in `claude agents` not showing registered git worktrees `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-166-532a7525d0 [B1483](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.166 · 9202 | `` Fixed background agent sessions that entered a git worktree crash-looping with "No conversation found" when reopened from `claude agents` `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-161-a0b11c2501 [B1410](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.161 · 9284 | `` Fixed Workflow agents spawned with `isolation: "worktree"` in background sessions being blocked from editing files inside their own worktree `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-142-6966f3eafd [B1040](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9686 | `` Fixed background sessions not recognizing pre-existing git worktrees, blocking Edit while EnterWorktree refused to create a duplicate `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |
| CC-116-3ad2b7cd8e [B520](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.116 · 10302 | `` Fixed `/update` and `/tui` not working after entering a worktree mid-session `` | /tui 未注册。终端更新重启交互缺入口，需验工作树和存活任务。 |  |
| CC-97-7f55636cd6 [B229](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.97 · 10645 | `` Fixed Bedrock SigV4 authentication failing when `AWS_BEARER_TOKEN_BEDROCK` or `ANTHROPIC_BEDROCK_BASE_URL` are set to empty strings (as GitHub Actions does for unset inputs) `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |

<a id="later-10"></a>
### 钩子（51）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-be0ef1b044 [B9527](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 24 | `` Fixed Claude not getting a folder's `AGENTS.md` after you `/cd` into it, and `InstructionsLoaded` hooks not firing for a subfolder's `AGENTS.md` when Claude reads a file there `` | /cd 未注册。缺会话内目录迁移入口。联验历史、工作区信任、设置和上下文后再开放。 |  |
| CC-345-13011811e8 [B9442](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 114 | `` Fixed hooks in a project's settings getting the wrong `$CLAUDE_PROJECT_DIR` after `/cd`, and a CLAUDE.md that a `SessionStart` hook creates not being read `` | /cd 未注册。缺会话内目录迁移入口。联验历史、工作区信任、设置和上下文后再开放。 |  |
| CC-337-f4ecfe7747 [B9113](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 562 | `` Fixed a press, typed text or pick on a mod's button, link, field or list being lost when a hook was still running and the mod redrew `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-336-415c72a786 [B8950](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 698 | `` Fixed a plugin's hooks sometimes being dropped after `/reload-plugins` `` | /reload-plugins 未注册。缺交互重载入口。待联测技能、工具、钩子刷新与多进程安装。 |  |
| CC-336-89caa94594 [B8890](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 637 | `` Fixed a background session repeating work after a restart: a turn you stopped with Esc, a prompt you took back with Esc, or a turn that ended on purpose, such as a `/goal` at its Stop-hook limit `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-333-d721c53a8b [B8388](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1316 | `` Fixed the spinner staying on "Running SessionStart hooks…" until the turn ended after a mod's `session.compact` hook replaced an auto-compaction (anthropics/claude-code#106462) `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-332-befaa7b8ea [B8215](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1562 | `` Fixed interrupting a turn while a mod's `turn.step` hook was waiting showing "user-cancel" as an error instead of "Interrupted" `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-328-9223ce2a13 [B7665](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2124 | `` Fixed `/goal` removing a skill's Stop hook, or ending early on another hook's result, when both had the same wording `` | Moss -p 未识别 /goal。待有目标评估器后验证钩子限制、后台任务和同名钩子。 |  |
| CC-328-f87771db72 [B7632](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2091 | `` Fixed Code Mode losing a loaded skill, hook context or a note typed with a permission approval when resuming a session in which one reply ran several scripts `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-327-687a9d1dab [B7494](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2272 | `` Fixed Claude getting a long managed PostToolUse hook output twice when a mod added context to the tool call `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-326-385c8a3d5a [B7117](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2434 | `` Fixed `/goal clear` or a new `/goal` not sticking when typed while Stop hooks were running and background work was still in progress `` | Moss -p 未识别 /goal。待有目标状态后核对错误暂停、Stop、清除和运行中替换。 |  |
| CC-326-f153a58f54 [B7092](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2408 | `` Fixed PreToolUse hooks in managed settings leaving no OpenTelemetry `tool_decision` event or `permission_denials` entry when they refused a direct tool call `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-325-2f3fe00137 [B6969](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2792 | `` Fixed `--worktree` skipping a `WorktreeCreate` hook from a plugin in `CLAUDE_CODE_PLUGIN_SEED_DIR` on the first run in a new home directory `` | 工作树创建时的插件预置目录。未检出 CLAUDE_CODE_PLUGIN_SEED_DIR  入口。 |  |
| CC-323-33f3e4693c [B6754](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2982 | `` Fixed text-output `claude -p` runs printing nothing to stderr when a `--plugin-dir` mod's hook hangs or crashes the hooks worker `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-323-b408c895f7 [B6727](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2955 | `` Fixed a permission prompt from a mod's `tool.check` hook naming every plugin hooked on the tool instead of the one that asked `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-318-7b0eb1c9a5 [B6368](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.318 · 3502 | `` Fixed a mod's `turn.step` hook making a stopped reply finish as a success in headless runs `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-300-b5c81e9e36 [B5622](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4402 | `` Fixed a mod's `prompt.edit` hook not being raised for a newline entered with the `chat:newline` keybinding (Ctrl+J, or a rebound Enter) `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-300-dbccaf2fcb [B5613](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4393 | `` Fixed a prompt that a mod's `prompt.submit` hook rewrote or dropped still being recorded as typed in the OpenTelemetry `user_prompt` event and interaction span, and in session title requests `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-299-5193ffff0e [B5486](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4533 | `` Fixed mods' hooks being handed values with `__proto__` keys silently removed, which could skip a `tool.check` guard on a tool call another mod made `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-299-a0cf9f3b3c [B5483](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4530 | `` Fixed mods loaded from source files being refused when a hook hands `$` to a function declaration imported from another file of the mod `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-299-f25e811014 [B5470](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4517 | `` Fixed a value a mod's hook passes to `next()`, returns, or sends to a `$` method being refused whole when one of its getters throws a `RangeError`; now only that key is refused `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-299-d8e0f34499 [B5467](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4514 | `` Fixed `claude plugin test` pausing a hook's time budget while a served `$` method it had called kept making `$` calls after answering `` | 本地 CLI 缺少 plugin test 测试入口。此改动依赖官方 mod 测试运行器，随插件作者工具链列入第二批。 |  |
| CC-299-e758239219 [B5461](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4508 | `` Fixed a mod hook, with or without a `.catch`, being run again without end when it waits on another mod's noun that does its work outside the call `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-296-98447bd77a [B5368](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4676 | `` Fixed `$.agent.register` succeeding from a mod's hook that was still running after the mod was reloaded or removed; the call is now refused `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-65bb34d5b4 [B5300](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4820 | `` Fixed a plugin that adds very large interfaces getting another plugin unloaded when the plugin hooks worker stalls `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-4f830ff138 [B5297](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4817 | `` Fixed a prompt that a mod's `prompt.submit` hook rewrote or dropped still being saved as typed to prompt history and to the transcript's queued-prompt records `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-295-0d33ce0af5 [B5273](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4792 | `` Fixed `claude plugin test` passing a `session.append` hook that removes tool call, tool result or thinking blocks that a real session keeps `` | 本地 CLI 缺少 plugin test 测试入口。此改动依赖官方 mod 测试运行器，随插件作者工具链列入第二批。 |  |
| CC-295-31668d66b1 [B5272](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4791 | `` Fixed plugins whose hooks module nests code thousands of levels deep failing to load or validate with a bare stack-overflow message `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-feb5aa1c1b [B5271](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4790 | `` Fixed calls a mod makes while it reloads during a plugin hooks worker restart getting past another mod's guard hook that has a `.catch`; such calls are now refused `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-ada887e3f1 [B5255](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4774 | `` Fixed commands and hooks in background sessions inheriting `FORCE_COLOR=3`, which put color escape codes into the output Claude reads `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-295-1940eaeb4d [B5253](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4772 | `` Fixed a mod's hook being handed a deeply nested tool input cut short with no error, so a guard could pass content it never saw `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-293-99321c6c75 [B5185](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4905 | `` Fixed a mod's hooks on `classic.*` events being skipped while the plugin hooks worker restarts, which left settings hooks to answer without them `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-292-63d71f46b4 [B5144](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 5002 | `` Fixed a mod's guard hook with a `.catch` being skipped silently for calls another mod's hook makes beneath the guard's own `$` call; its `.catch` is now asked `` | 此分支需要 Mods 插件参与工具或权限判断。迁移模块运行器时需先定义权限和中断边界，届时逐项回归。 |  |
| CC-292-0451f865a3 [B5142](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 5000 | `` Fixed tool calls made while the plugin hooks worker restarts being answered without the plugins' permission hooks `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-292-de48cf6f25 [B5139](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4997 | `` Fixed a mod's hook that called `next(e)` and then failed while the turn was interrupted letting the call through; the call is now rejected `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-292-827294b52e [B5135](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4993 | `` Fixed a mod's `config.set`, `state.set`, `env.set` or `agent.spawn` hook that denies after calling `next(e)` being answered as a refusal: the hook is now reported as failed, by name `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-292-f3e67ffce9 [B5134](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4992 | `` Fixed plugin interface calls made while the plugin hooks worker restarts running without the hooks other plugins put on them `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-292-a80bc4a206 [B5131](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4989 | `` Fixed `claude plugin validate` listing a matcher or state value for a hooks module that the engine reads from elsewhere `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-292-b9fad464e5 [B5130](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4988 | `` Fixed plugins whose hooks module makes many `$.state` calls through one const taking minutes to load or validate `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-290-42422e1eb1 [B4963](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5098 | `` Fixed plugin hooks stalling each redraw when a mod draws a long multi-line text holding non-Latin characters `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-290-4fbbb8c376 [B4950](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5085 | `` Fixed a mod's `prompt.submit` hook that drops a prompt after calling `next(e)` being ignored silently: the hook is now reported as failed, by name `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-290-9aa8d85fb5 [B4942](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5077 | `` Fixed `claude plugin validate` and plugin loading refusing a hooks module that destructures an option named like one of its top-level functions `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-289-7e7176ca8d [B4900](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5254 | `` Fixed sessions ending with "unrecoverable interface error" when a value a mod's `ui.render` hook wrote made a row throw while drawn; the engine now draws its own row instead `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-288-10c9040f40 [B4829](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5297 | `` Fixed OpenTelemetry `claude_code.tool.blocked_on_user` spans reporting `unknown` source or decision in `-p` and SDK sessions and for PreToolUse hook approvals `` | 后续评估。交互及工具追踪为空实现，涉及父子跨度与耗时。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-288-a64bd397cf [B4812](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5280 | `` Fixed session titles, memory recall and prompt hooks failing on Mantle or behind gateways that reject structured outputs; added `CLAUDE_CODE_DISABLE_STRUCTURED_OUTPUTS` to turn structured outputs off `` | 网关结构化输出兼容开关。未检出 CLAUDE_CODE_DISABLE_STRUCTURED_OUTPUTS  入口。 |  |
| CC-287-16e754f504 [B4706](第六十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5368 | `` Fixed hooks configured with `asyncRewake` waking Claude over and over with "found issues" notifications when the hook's script file is missing; the broken hook is now reported once `` | 异步回调对退出码 2 直接入队，没有缺失脚本仅报告一次的处理。具体 Shell 退出码需单验。 |  |
| CC-281-7f28e0237b [B4127](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6024 | `` Fixed `claude --bg` starting a background session, and running its project hooks, in a directory that had not passed the workspace trust prompt; it now asks for trust first, or exits when not run interactively `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-280-a9d4700505 [B4032](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6209 | `` Fixed background sessions (`claude --bg`) being unable to run git, hooks, plugins and other helper programs when an environment variable handed to the session contained a NUL character `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-248-1dec98d974 [B2966](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7479 | `` Fixed background sessions waiting silently when a `PermissionRequest` or `PreToolUse` hook prints an invalid answer: the `claude agents` row now names the hook and the schema error `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-239-e782159fa0 [B2759](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7713 | `` Fixed OpenTelemetry trace fragmentation: tool executions deferred by a `PreToolUse` hook now resume in the original turn's trace instead of starting a new trace `` | 后续评估。交互及工具追踪为空实现，涉及父子跨度与耗时。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-203-9614ba7185 [B1922](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8672 | `` Fixed background sessions started from a non-git directory unable to edit files when a `WorktreeCreate` hook was configured `` | 依赖未启用的后台会话服务。后台作业的独立工作树、隔离与删除。 |  |

<a id="later-11"></a>
### 技能与插件（156）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-94c7245c92 [B9433](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 105 | `` Fixed plugins being uninstalled after a rename when their marketplace can't be read, and no longer loading after a marketplace's update brought a bad `marketplace.json` `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-337-daa0eaaf77 [B9112](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 561 | `` Fixed removing a marketplace in `/plugin` turning off its plugins when the removal was refused, or uninstalling a plugin that the confirmation didn't list `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-337-e7b32feb74 [B9093](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 542 | `` Fixed the `/plugin` usage page leaving out a plugin's skills: it now lists them and counts their context cost as the skill listing does `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-337-bc305aef6a [B9087](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 536 | `` Fixed `/plugin tag` hanging on "Preparing the tag…" after an unexpected error, and drawing parts of its report as Markdown `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-337-34cad14255 [B9085](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 534 | `` Fixed `/plugin help` closing without leaving its list of commands on screen `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-336-d68687c9f3 [B8945](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 692 | `` Fixed `/plugin install`, `/plugin list` and `claude plugin list` saying that a plugin couldn't load when only part of it didn't load `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-336-7ec37d8314 [B8930](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 677 | `` Fixed `claude plugin update` saying a plugin was at the latest version when its marketplace couldn't be refreshed `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-336-80b9b85ae1 [B8911](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 658 | `` Fixed `claude plugin eval` scoring a plugin that managed settings require without loading it; the plugin now loads, or the case fails with an error `` | 插件评估命令和用例格式。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-336-9d48180bb4 [B8896](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 643 | `` Fixed `claude plugin update` failing for GitHub plugins where SSH isn't set up: it now falls back to HTTPS (anthropics/claude-code#103638) `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-335-baf0a35f76 [B8809](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.335 · 865 | `` Mods: Fixed a toast pushing a warning off the notification line outside fullscreen, a `placement: "full"` pane docking after a long wait, and ctrl+x ctrl+a saying "plugin panel hidden" with no panel `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-335-7927be6ee1 [B8787](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.335 · 843 | `` Fixed `claude plugin list` and VS Code's Manage plugins showing the wrong on or off state for a plugin that managed settings decide `` | 仅核对 plugin list 的管理策略显示，VS Code 端排除。 |  |
| CC-334-3dde7469e5 [B8630](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 1007 | `` Fixed `/plugin list` marking a working plugin as "couldn't load" when a namesake from another marketplace failed, and a disabled favorite being listed twice in the Installed tab `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-334-d96ca3544d [B8623](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 999 | `` Fixed `claude plugin details` not listing agents that `plugin.json` names by file (anthropics/claude-code#99999) `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-334-884ff46528 [B8622](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 998 | `` Fixed the git commands printed by `claude plugin tag` failing when the repository path has a space `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-334-798a405b94 [B8584](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 959 | `` Fixed `claude plugin update` not saying that a plugin's npm or bun packages could not be installed when the plugin is a folder of its marketplace's repository `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-333-6c5abe7abc [B8418](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1346 | `` Fixed `/reload-plugins`, `plugin marketplace add` and most background updates installing only one of a plugin's optional dependencies in the first session on a new machine `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-333-1ef5776054 [B8374](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1301 | `` Fixed high CPU use when a `--plugin-dir` mod's folder held many build files that aren't code or JSON `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-333-2c7d1db53c [B8360](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1287 | `` Fixed plugin marketplace adds and updates failing, removing the marketplace or leaving it incomplete when two sessions download it at once `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-332-5f75113cd5 [B8193](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1537 | `` Fixed the plugin "not cached" error pointing to `/plugin` instead of `/reload-plugins`, the command that reloads plugins `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-331-c799cb8073 [B8042](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1672 | `` Fixed `claude plugin install`, `marketplace add` and similar commands hanging with no output when managed settings needed an approval that could not be asked for `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-331-773d07c52a [B8036](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1665 | `` Fixed an interrupted or failed plugin update leaving a partial plugin folder that later loaded with skills or other components missing (anthropics/claude-code#102186) `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-330-0b2471f1a8 [B7905](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1812 | `` Fixed Code Mode in auto mode dropping earlier thinking and rewriting the prompt cache when a mod added a note after a script loaded a skill `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-0f85a7b05e [B7676](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2135 | `` Fixed the `/usage` plugin total stopping at 2,000 tokens on 1M context models, and low token estimates in `/usage` and `/plugin` when no model is picked `` | /usage 未注册。本地分摊与提示待设计，已有成本命令不代表按来源归因。 |  |
| CC-328-14a4e87977 [B7675](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2134 | `` Fixed holding Enter in `/plugin` turning off several installed plugins `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-328-eba0d078bd [B7674](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2133 | `` Fixed typing and arrow keys not working on the `/plugin` Installed tab after a search with no results or a click on the tab row `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-328-3ab5ad8481 [B7673](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2132 | `` Fixed `/plugin` asking to uninstall the wrong plugin, or ignoring Esc, after leaving a plugin while a change was still running `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-328-98fc255903 [B7672](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2131 | `` Fixed `/plugin` reopening a skill, or closing the open page, when a slow save or removal finished after you went back `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-328-80ba2f2cec [B7661](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2120 | `` Fixed Ctrl+R search in fullscreen mode and the `/theme` color editor picking the wrong row when keys arrive together, and keys being dropped there and in the search of `/config` and `/plugin` `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-327-66b5df51c2 [B7473](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2247 | `` Fixed a crash when a burst of keys reached the search box in `/plugin` `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-327-a7608e2e38 [B7445](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2219 | `` Fixed a click followed by Enter in `/plugin` installing or disabling a plugin `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-326-1a45c46224 [B7189](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2506 | `` Fixed the cursor disappearing after clearing a search on the `/plugin` Installed tab `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-326-8e4accc652 [B7137](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2454 | `` Fixed skills and slash commands failing to load in Code Mode under auto mode when an inline `!` command needs approval; Claude is now asked to run it `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-325-f8f12ef122 [B6952](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2775 | `` Fixed `claude plugin eval --output-dir ''` writing the report into the current folder; it now exits with an error `` | 插件评估命令和用例格式。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-323-a7c9d99e59 [B6750](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2978 | `` Fixed plugins with a version list in `enabledPlugins` staying off with no message: `/plugin` and `claude plugin list` now say why `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-323-e629e4ba63 [B6746](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2974 | `` Fixed one malformed entry in a plugin marketplace's `renames` map making Claude Code ignore the marketplace's other renames `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-321-8972ec64a4 [B6562](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3210 | `` Fixed plugin auto-updates and `/plugin` marketplace updates downloading a plugin again for each worktree or folder of a repository `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-321-48f6806d0e [B6559](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3207 | `` Fixed `--plugin-dir .` and `--plugin-dir ./builtin` writing generated type files for Claude Code's built-in plugins into a `builtin` folder `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-319-2bf07935a5 [B6496](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3405 | `` Fixed `claude plugin update` and `/plugin` "Update now" not installing dependencies added by the new plugin version `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-319-a2f5549037 [B6458](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3367 | `` Fixed a mod's hot reload in `.claude/skills` missing a file that was deleted just after it appeared, and missing its return `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-319-ce31207ab5 [B6455](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.319 · 3364 | `` Fixed `claude plugin eval` warnings suggesting `max: 0` for a tool that must not be called, which could never pass `` | 插件评估命令和用例格式。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-318-8efb1a09b9 [B6343](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.318 · 3476 | `` Fixed `claude plugin validate` passing a custom-named marketplace file that `claude plugin marketplace add` rejects `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-314-3b64c5426e [B6167](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3764 | `` Fixed `~/.claude/skills/.trash` and `~/.claude/plugins/.trash` growing without limit: each now holds about 1024 entries, whatever `cleanupPeriodDays` says `` | 本地技能回收限制需独立验证，官方插件目录不适用。 |  |
| CC-311-d6d0062f4d [B6025](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3900 | `` Fixed `/ide` saying it had installed the JetBrains plugin when nothing was installed `` | /ide 未注册。非 VS Code 的编辑器选择与自动连接交互暂缓。 |  |
| CC-311-40155da452 [B6023](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3898 | `` Fixed a finished `/code-review`, or another skill that runs in a sub-agent, running a second time when a cloud or background session restarts `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-307-344a627bdc [B5877](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.307 · 4087 | `` Fixed `/help` and the `/` command menu showing long model-facing descriptions for bundled skills such as `/claude-api` instead of their short descriptions `` | 终端命令帮助或对话框呈现。第二批对照命令和选项列表、提示及选中状态。 |  |
| CC-302-757a6ef018 [B5738](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.302 · 4268 | `` Fixed `claude plugin details <name>@builtin` suggesting `claude plugin list`, which never shows built-in plugins, when the plugin isn't found; it now points to `/plugin` `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-299-40f91d6bfe [B5531](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4578 | `` Fixed `claude plugin validate` rejecting a mod's `$.state` references when `plugin.json` has no `types` key and the contract is at `./types/index.d.ts` `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-299-4d30bd322e [B5506](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4553 | `` Fixed `claude plugin eval` passing runs that the API refused: a run that ends on an API error now scores 0 without grading and makes the suite exit 1 `` | 插件评估命令和用例格式。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-299-3686407f16 [B5493](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4540 | `` Fixed `/reload-plugins` not loading a plugin installed from another terminal a moment earlier `` | /reload-plugins 未注册。缺交互重载入口。待联测技能、工具、钩子刷新与多进程安装。 |  |
| CC-296-c768ba5832 [B5391](第六十八批验收/验收记录.md) | 暂缓 | Win | 2.1.296 · 4700 | `` Windows: Fixed `claude plugin install` failing for GitHub `owner/repo` plugin sources on machines with no GitHub SSH key; the clone is now retried over HTTPS `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-296-33a1026397 [B5370](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4678 | `` Fixed `claude plugin marketplace add`, `marketplace update` and `plugin install` failing with an internal error for a marketplace named like `constructor`; `add` now refuses such names clearly `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-295-a9e6c069e8 [B5294](第六十八批验收/验收记录.md) | 暂缓 | Win | 2.1.295 · 4814 | `` Fixed `plugin install` and `uninstall` at project or local scope on Windows missing the install record, or adding a second one, when only the drive letter's case differs `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-295-c7b719d7e9 [B5289](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4808 | `` Fixed generated type files being written into a `--plugin-dir` plugin's folder in `-p` and SDK sessions; they are now written only where a mod is being developed `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-295-b167e4032c [B5277](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4796 | `` Fixed a mod's hot reload missing a save made while `/reload-plugins` or session start was reading the mod's files `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-a0ede7de5e [B5239](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4758 | `` Fixed `claude plugin marketplace add` reporting success for a marketplace whose name no plugin can be installed under; such an add is now refused `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-295-0ea2bc43ed [B5238](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4757 | `` Fixed `/plugin`'s Errors tab removing a marketplace that failed to load, and uninstalling its plugins, on Enter without asking first `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-293-91b20dc730 [B5186](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4906 | `` Fixed `claude plugin test` failing for mods that call `$.session.append`; tests can read the appended rows back with the new `mock.session` `` | 本地 CLI 缺少 plugin test 测试入口。此改动依赖官方 mod 测试运行器，随插件作者工具链列入第二批。 |  |
| CC-292-4c84d8c9de [B5141](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4999 | `` Fixed an organization's plugin being unloaded on its own reload, or after another plugin crashed, when it returned a `$` name that a user-installed mod had added; the mod is now unloaded instead `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-292-c23b3e5ed9 [B5132](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4990 | `` Fixed `claude plugin validate` listing a `$.state` value read through a top-level `var` that was declared again or reassigned; such a module is now refused `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-292-5836ee45ed [B5103](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4960 | `` Fixed `claude plugin` commands such as `marketplace add` and `install` running before an organization's managed settings had loaded on a first run `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-290-351cd537f6 [B4985](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5120 | `` Fixed `claude plugin test` refusing to run after an upgrade because of an out-of-date saved setting `` | 本地 CLI 缺少 plugin test 测试入口。此改动依赖官方 mod 测试运行器，随插件作者工具链列入第二批。 |  |
| CC-290-f8d9453072 [B4953](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5088 | `` Fixed a case where a user-installed mod could get an organization's plugin unloaded; the mod is now the one unloaded `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-289-de990455d3 [B4904](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5258 | `` Fixed `claude plugin validate` failing an Anthropic marketplace's own plugin and listing a clean `plugin.json` in `--json` `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-289-439c971620 [B4898](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5252 | `` Fixed `claude plugin validate` skipping the plugin when the folder also holds a marketplace manifest `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-289-2ef8ba496d [B4890](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5244 | `` Fixed a plugin's rows above the prompt showing a stale row while the Background tasks dialog was open in fullscreen `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-289-5205175b68 [B4888](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5242 | `` Fixed `plugin list`, `plugin eval` and `plugin update` showing a stale copy of a plugin installed from a local folder marketplace, and hot reload for a symlinked `--plugin-dir` `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-288-18e24b0a77 [B4882](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5355 | `` Fixed `claude plugin test` reporting mods as turned off remotely when it had only read an out-of-date saved setting `` | 本地 CLI 缺少 plugin test 测试入口。此改动依赖官方 mod 测试运行器，随插件作者工具链列入第二批。 |  |
| CC-288-f6147b01d7 [B4824](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5292 | `` Fixed background sessions ending when a plugin was reloaded or disabled while one of its timers or reads was still running `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-288-3cc8b0b953 [B4823](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5291 | `` Fixed plugins loaded with `--plugin-dir` not showing "Configure options" in `/plugin` `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-287-0643f9139c [B4744](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5406 | `` Fixed a plugin reload that overlapped the startup `--plugin-url` download corrupting the session's cached copy of the plugin archive `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-287-ed4788b7d8 [B4742](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5404 | `` Fixed `claude plugin marketplace add --sparse` and `git-subdir` plugin installs failing with "transport 'http' not allowed" when the repository is served over plain http `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-286-db13c81be8 [B4659](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.286 · 5505 | `` Fixed `/plugin`'s Discover tab showing a marketplace name unquoted in its "Checking … for new plugins" line when its rows already show that name in quotes `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-285-cd068773f9 [B4515](第六十八批验收/验收记录.md) | 暂缓 | Win+Mac | 2.1.285 · 5583 | `` Fixed installing a plugin with `claude plugin install` or `/plugin` putting it into an installed plugin's cache or data folder when their ids differ only in `.`, `-`, `@` or (macOS, Windows) capitals; the install is now refused `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-285-b8075d4354 [B4501](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5569 | `` Fixed `claude plugin disable` and `enable` with a full `name@marketplace` id changing a settings entry in another letter case instead of the installed plugin's own `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-284-52c232d410 [B4437](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5733 | `` Fixed a failed first `claude plugin install` leaving the plugin enabled and recorded when a dependency's version range could not be met `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-284-a7f4226819 [B4427](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5723 | `` Fixed tab bars in dialogs such as `/config` and `/plugin` breaking the title and tab labels mid-word in a narrow terminal; a tab that doesn't fit now moves to the next line whole `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-284-adbfc8e275 [B4424](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5720 | `` Fixed `sparsePaths` plugin marketplaces cloning empty and replacing a working local copy on older git (before 2.39), which failed every refresh with "marketplace.json file is no longer present" `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-284-96abad17aa [B4419](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5715 | `` Fixed the `/plugin` configure screen: boolean options are now a true/false choice instead of free text, number options refuse invalid input, and ←/→ change an options field instead of switching tabs `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-283-267fea5cac [B4345](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5828 | `` Fixed `installed_plugins.json` being rewritten, losing records, when it holds a record this version cannot read; `claude plugin` commands now name the record and say how to recover `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-283-a169fb9a77 [B4344](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5827 | `` Fixed `installed_plugins.json` showing no plugins when it holds a record under an invalid plugin id; such a file loads again `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-283-457387d7e9 [B4341](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5824 | `` Fixed `claude plugin uninstall` removing the other of two installed plugins whose ids differ only in case, with its options and secrets, when the one named had no `enabledPlugins` entry at that scope `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-283-ec5e9dd332 [B4340](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5823 | `` Fixed `claude plugin marketplace remove` not saying which installed plugins it uninstalled with the marketplace; it now lists them `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-283-a5f23dc2a4 [B4338](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5821 | `` Fixed `claude plugin validate` passing plugins whose `outputStyles`, `themes`, `monitors`, or `lspServers` paths are missing or point outside the plugin directory `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-283-832037709a [B4337](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5820 | `` Fixed `claude plugin validate` saying Claude Code accepts a plugin or marketplace name it cannot install; such names in `marketplace.json` now fail validation `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-282-8c91525b22 [B4287](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5937 | `` Fixed the terminal cursor jumping from the `/skills` search box to the skill list while typing, which could hide the caret and put IME input in the wrong place `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-282-55f581861b [B4285](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5935 | `` Fixed plugin uninstall deleting a plugin's saved options and secrets when the list of installed plugins could not be read after the removal; they are now kept and the uninstall says so `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-b5e0517dc4 [B4188](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6085 | `` Fixed lists such as a skill's state options in `/plugin` not being answerable by typing a number in screen-reader mode `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-b6463d6471 [B4184](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6081 | `` Fixed the mouse wheel over the `/plugin` Installed list scrolling the pane behind it instead of the list `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-7702a86036 [B4179](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6076 | `` Fixed PgUp and PgDn doing nothing in a dialog's list (for example `/skills`) in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-281-5c71c8b26b [B4152](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6049 | `` Fixed a `y` held while `/plugin` checks a marketplace source adding the marketplace the instant the "Add marketplace?" question appears, before it can be read `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-e966bfa388 [B4151](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6048 | `` Fixed `/plugin` starting a second uninstall or update of the same plugin when Enter was pressed again while the first was still running `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-24d34fa66e [B4150](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6047 | `` Fixed the `/plugin` Errors tab showing no confirmation after its last error is resolved `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-f7b41587c5 [B4149](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6046 | `` Fixed `known_marketplaces.json` recording a marketplace as refreshed when its remote could not be reached and `CLAUDE_CODE_PLUGIN_KEEP_MARKETPLACE_ON_FAILURE` kept the existing clone `` | 插件市场更新失败后保留缓存及刷新时间。未检出 CLAUDE_CODE_PLUGIN_KEEP_MARKETPLACE_ON_FAILURE  入口。 |  |
| CC-281-dc3938bba9 [B4148](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6045 | `` Fixed `claude plugin validate` reporting `privacyPolicyUrl`, `supportUrl` and other listing metadata keys in plugin.json as unknown fields `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-281-1b016805e5 [B4147](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6044 | `` Fixed `claude plugin update` failing for project-scoped plugins when `--scope` is omitted — it now resolves the scope the plugin is installed at instead of assuming user `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-4a77701cd2 [B4146](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6043 | `` Fixed `claude plugin uninstall` refusing to remove a project-scope plugin that isn't enabled, saying it is "enabled at project scope" while `claude plugin disable` says it is already disabled `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-281-47d37b9573 [B4145](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6042 | `` Fixed `--plugin-dir` on a folder of plugins that also has a `.claude-plugin/marketplace.json` loading one empty plugin instead of the plugins in it `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-280-9792f19f3a [B4038](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6215 | `` Fixed background plugin marketplace auto-update ignoring git credential helpers, so private-repo marketplaces were re-cloned every run or never updated `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-280-d0614e9ffc [B4008](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6185 | `` Fixed `installed_plugins.json` keeping the install-time commit after updating a plugin from a GitHub repository or git URL that tracks a branch or tag `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-277-fc4d564096 [B3947](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6326 | `` Fixed plugin reload previews keeping every previewed copy of a plugin archive unpacked until exit, and overwriting the cached `--plugin-url` archive a reload falls back to when its download fails `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-277-85f7a9f917 [B3945](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6324 | `` Fixed uninstalled plugins reappearing as "failed to load" rows in `/plugin` Installed, and Remove not clearing such a row `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-277-78b8673b36 [B3944](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6323 | `` Fixed `/plugin` closing with no message when every install in a multi-select failed `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-277-ee800e06f0 [B3942](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6321 | `` Fixed `/plugin` not stripping terminal control characters from messages on the Installed tab, such as the error of a failed plugin update `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-277-ae9d7ba79b [B3940](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6319 | `` Fixed one malformed `strictKnownMarketplaces` or `blockedMarketplaces` entry silently disabling the whole enterprise marketplace policy `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-277-2c16e6ad4e [B3926](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6305 | `` Fixed background sessions (`claude --bg`) exiting when a plugin's LSP server exited or closed its stdin `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-277-896ea27d3b [B3920](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6299 | `` Fixed `claude plugin install` sometimes failing and breaking the installed copy when reinstalling a plugin version that a session or another program was using; an unchanged copy is now left alone `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-275-32014f1f10 [B3857](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6412 | `` Fixed plugin reload previews replacing a running session's extracted plugin files when the plugin was loaded from a `--plugin-dir` or `--plugin-url` archive `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-275-62300cdbe7 [B3838](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6393 | `` Fixed plugin and marketplace messages, logs and `claude plugin marketplace list` showing a password or token stored in a git, ssh or marketplace URL `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-275-ee347bd4e5 [B3837](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6392 | `` Fixed `claude plugin marketplace update` deleting a GitHub marketplace's local copy when the fetch failed and the marketplace was named after its repository `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-271-ff81e60444 [B3637](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.271 · 6695 | `` Fixed `/reload-skills` reporting a skill count that disagreed with the slash menu after `/cd` `` | Moss -p 未识别 /reload-skills。核对手动刷新、目录切换后的计数与重发提示。 |  |
| CC-268-fe35c94429 [B3477](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.268 · 6901 | `` Fixed `claude plugin validate` rejecting plugin paths whose directory name begins with two dots, which the plugin loader accepts `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-265-c4349e4416 [B3367](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.265 · 7048 | `` Fixed `/plugin` Discover/Browse and `claude plugin list --json --available` showing no description or display name for marketplace plugins whose metadata lives only in their `plugin.json` `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-265-542f8c3e3e [B3365](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.265 · 7046 | `` Fixed a plugin's default component folder that the OS cannot check, such as a symlink loop, being silently skipped; it is now reported in `/plugin` with the error code `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-251-a7fb6c6a83 [B3021](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.251 · 7407 | `` Fixed background sessions occasionally starting without any plugin skills (and staying that way) when another Claude Code process was refreshing the plugin marketplace at the same moment `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-246-60f1317c5d [B2888](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7583 | `` Fixed `claude plugin install <name>` exiting silently (or hanging in a terminal) instead of reporting an error when `~/.claude/plugins/known_marketplaces.json` is empty or corrupted `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-246-c3aecae9d3 [B2873](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7568 | `` Fixed `/reload-plugins` reporting 0 skills for plugins that define skills under `skills/*/SKILL.md` `` | /reload-plugins 未注册。缺交互重载入口。待联测技能、工具、钩子刷新与多进程安装。 |  |
| CC-246-da7d8c002c [B2872](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7567 | `` Fixed plugin installation failing when `plugin.json` was saved with a UTF-8 byte-order mark (BOM) `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-246-ff75fa988c [B2871](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7566 | `` Fixed `claude plugin update` failing for an installed plugin given its bare name (only the fully-qualified name worked) `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-246-954df11646 [B2869](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7564 | `` Fixed the plugin cache creating duplicate SHA-named directories for the same plugin `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-243-00337fc916 [B2818](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.243 · 7642 | `` Fixed `/reload-plugins` keeping the LSP tool after the last LSP plugin is disabled; it now also warns before an LSP plugin change that would re-read the conversation `` | /reload-plugins 未注册。缺交互重载入口。待联测技能、工具、钩子刷新与多进程安装。 |  |
| CC-243-c1f148dd37 [B2817](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.243 · 7641 | `` Fixed plugin dependencies declared with a `marketplace` field never resolving when both plugins are loaded together via `--plugin-dir` `` | 插件依赖、版本约束与孤立依赖清理。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-234-7d0109b5cc [B2603](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.234 · 7866 | `` Fixed `strictKnownMarketplaces` allowlists accepting SCP-style git marketplace sources whose host differs from the one git would actually connect to `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-232-d5fc194b08 [B2549](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.232 · 7958 | `` Fixed a startup race that could silently unregister a plugin marketplace due to concurrent writes to `known_marketplaces.json` `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-228-5c0df68b49 [B2478](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.228 · 8029 | `` Fixed background plugin-cache cleanup deleting a plugin's cache when its only version is a symlinked development checkout `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-224-e821033e62 [B2432](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.224 · 8083 | `` Fixed plugin install records being silently corrupted when the same plugin is installed in multiple projects `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-218-29f6952a2b [B2294](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.218 · 8237 | `` Fixed plugin and settings panels not moving the terminal cursor to the focused row, so screen readers and magnifiers can follow arrow-key navigation `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-210-85e408393c [B2071](第六十八批验收/验收记录.md) | 暂缓 | Win | 2.1.210 · 8489 | `` Fixed plugin cache writes leaving temp files behind on failure and failing on locked-file renames on Windows and network filesystems `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-200-5251bac577 [B1874](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8725 | `` Fixed `claude agents --plugin-dir <dir>` not showing the plugin's agents and skills in the agent view when the flag is placed after `agents` `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-196-97bf24f311 [B1796](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8819 | `` Fixed plugin dependency version pins not being honored when the marketplace was added as a local folder path backed by a git repo `` | 插件依赖、版本约束与孤立依赖清理。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-196-7bb395fb69 [B1791](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8814 | `` Fixed `claude plugin validate` skipping local plugins whose source is "." and stopping after the first error class `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-195-5278b5af56 [B1772](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.195 · 8837 | `` Fixed `/plugin` Enable/Disable not working when a plugin's `plugin.json` `name` differs from its marketplace entry name `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-186-27a75aba73 [B1695](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8933 | `` Fixed `/plugin` Installed showing a "more above" indicator when already scrolled to the top `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-178-464a05a689 [B1607](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.178 · 9049 | `` Fixed `CLAUDE_CODE_PLUGIN_KEEP_MARKETPLACE_ON_FAILURE=1` preventing fresh marketplace installs from cloning `` | 插件市场更新失败后保留缓存及刷新时间。未检出 CLAUDE_CODE_PLUGIN_KEEP_MARKETPLACE_ON_FAILURE  入口。 |  |
| CC-172-8bff29aacc [B1541](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9128 | `` Fixed the `/plugin` marketplace list losing its cursor after backing out of a long plugin list, and Esc from the plugin browser returning to the wrong tab `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-147-8e4cc6a6b5 [B1187](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.147 · 9558 | `` Fixed plugin component counts in `claude plugin details` and `/plugin` being doubled when a plugin's manifest listed paths overlapping its default directories `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-145-499a5fec52 [B1158](第二十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.145 · 9585 | `` Fixed `claude plugin validate` not flagging `skills:` entries that point at a file instead of a directory — the error now suggests the parent directory `` | 本地 CLI 缺少 plugin validate 校验入口。此改动依赖官方插件清单校验器，随插件作者工具链列入第二批。 |  |
| CC-144-9d098b5f33 [B1114](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9614 | `` Fixed plugins enabled in your own settings showing "not cached" errors after first load on a fresh machine; plugins enabled only by a project's `.claude/settings.json` now show an actionable `claude plugin install` hint `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-142-0c41b40a75 [B1054](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9700 | `` Fixed plugin advisories not naming every `plugin.json` key that shadows a default folder `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-142-d5b3e93f56 [B1053](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9699 | `` Fixed `/plugin` browse pane showing "0 installs" for newly published plugins `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-142-f92d404f10 [B1052](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.142 · 9698 | `` Fixed plugin cache cleanup deleting the active plugin version directory when no installation metadata is present `` | 官方安装记录、作用域与版本缓存。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-141-0e76c767b9 [B1016](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9750 | `` Fixed `claude plugin install` failing for plugins whose marketplace `ref` no longer exists upstream when a `sha` is also pinned `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-139-3b53a8abf5 [B958](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.139 · 9835 | `` Fixed `claude plugin update` not preserving cross-plugin symlinks inside a marketplace `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-139-6ecfbbef4c [B954](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.139 · 9831 | `` Fixed plugin dependency resolution leaving a stale count when the manifest name differs from the source identifier `` | 插件依赖、版本约束与孤立依赖清理。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-139-30be384eae [B933](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.139 · 9810 | `` Fixed plugin details failing to load when the marketplace key differs from the manifest name `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-136-96cb258f02 [B881](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9873 | `` Fixed plugin uninstall and enable/disable not matching slugs case-insensitively `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-136-93b628159c [B878](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9870 | `` Fixed a `skills` entry in `plugin.json` hiding the plugin's default `skills/` directory, and listing a file path now shows an error instead of failing silently `` | 插件清单、目录或压缩包加载。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-128-36f80b2630 [B779](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10023 | `` Fixed `/plugin update` never detecting new versions of npm-sourced plugins `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-128-b3e2c8c03e [B762](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10006 | `` Fixed `/plugin` Components panel showing "Marketplace 'inline' not found" for plugins loaded via `--plugin-dir` `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-126-9919b8bc84 [B738](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.126 · 10054 | `` Fixed `/plugin` Uninstall reporting "Enabled" instead of "Uninstalled" `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-120-42e2f1a471 [B651](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.120 · 10149 | `` Fixed `/plugin` marketplace failing to load when one entry uses an unrecognized source format — that entry is shown but installing it prompts you to update `` | 官方市场源、拉取与策略。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-118-83a558d9c1 [B579](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.118 · 10240 | `` Fixed `plugin install` on an already-installed plugin not re-resolving a dependency installed at the wrong version `` | 插件依赖、版本约束与孤立依赖清理。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-116-dd79815c04 [B519](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.116 · 10301 | `` Fixed `/plugin` Installed tab showing the same item twice when it appears under Needs attention or Favorites `` | 官方插件管理面板和明细命令。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-113-6fd6761b5b [B489](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.113 · 10342 | `` Fixed `plugin install` succeeding when a dependency version conflicts with an already-installed plugin — now reports `range-conflict` `` | 插件依赖、版本约束与孤立依赖清理。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-110-904c1d9934 [B418](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.110 · 10423 | `` Fixed `/skills` menu not scrolling when the list overflows the modal in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-110-4f2ce42d0f [B405](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.110 · 10410 | `` Fixed plugin install not honoring dependencies declared in `plugin.json` when the marketplace entry omits them; `/plugin` install now lists auto-installed dependencies `` | 插件依赖、版本约束与孤立依赖清理。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |
| CC-97-38f3e18d37 [B219](第六十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.97 · 10635 | `` Fixed `claude plugin update` reporting "already at the latest version" for git-based marketplace plugins when the remote had newer commits `` | 命令行插件安装、启停与更新。Moss 使用独立 App 体系，接入插件兼容层时核对。 |  |

<a id="later-12"></a>
### 桌面与编辑器（17）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-340-90f750737e [B9298](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.340 · 313 | `` Fixed `/goal clear` doing nothing in the desktop app while Claude is working `` | Moss -p 未识别 /goal。待有目标状态后核对错误暂停、Stop、清除和运行中替换。 |  |
| CC-336-d447d36e0e [B8934](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 681 | `` Fixed managed `OTEL_RESOURCE_INCLUDE_HOST=0` being ignored in some sessions started by the Claude desktop app `` | 后续评估。涉及内容记录授权、字段脱敏或截断。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-334-eb65be6bb7 [B8585](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 960 | `` Fixed OTLP/HTTP exports in Claude Desktop sessions still sending an expired sign-in token after the token was renewed `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-326-5eef96ba3b [B7271](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2588 | `` Fixed Esc not leaving the "Connect to your IDE automatically?" question in `/ide`, where Ctrl+C twice quit Claude Code `` | /ide 未注册。非 VS Code 的编辑器选择与自动连接交互暂缓。 |  |
| CC-325-369eea3f0f [B6988](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2811 | `` Fixed the OpenTelemetry `user_prompt` event leaving out earlier messages' text when queued messages merged into one turn in VS Code, or when one message had an image `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-321-c2cdd4f089 [B6574](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3222 | `` Fixed OpenTelemetry repository attributes (`vcs.*`) missing from Claude Desktop sessions that start on a pre-started process `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-299-dafa0ea715 [B5529](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4576 | `` Fixed `$.ui.open` reporting a mod's pane as placed in sessions where no surface draws it, such as Claude Code for VS Code and `claude -p` `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-281-0fb94df3fe [B4160](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6057 | `` Fixed `/ide` showing "No available IDEs detected" while also listing a running IDE `` | /ide 未注册。非 VS Code 的编辑器选择与自动连接交互暂缓。 |  |
| CC-229-2d07f8a44d [B2508](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.229 · 8006 | `` Fixed OpenTelemetry export from Claude Desktop sessions being rejected by the Desktop-managed gateway when that gateway is also the telemetry endpoint `` | 后续评估。涉及 OTLP 连接、代理、超时或响应处理。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-179-86b15f09c1 [B1613](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.179 · 9019 | `` Fixed mouse-wheel scrolling in WSL2 under Windows Terminal and VS Code (regression in 2.1.172) `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-166-2641458be5 [B1477](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.166 · 9195 | `` Fixed flickering in JetBrains IDE terminals (IntelliJ, PyCharm, WebStorm, etc.) on 2026.1+ by enabling synchronized output `` | 原文依赖终端能力协商、OSC 链接、通知、进度或同步输出。Moss 桌面聊天走 React 的状态与链接组件。 |  |
| CC-144-f3f0ea40fe [B1097](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.144 · 9597 | `` Fixed garbled terminal output after a missed window-resize event (e.g. dragging a VS Code split-pane divider) — now self-heals on the next frame instead of requiring Ctrl+L `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-143-dba0659f24 [B1081](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.143 · 9667 | `` Fixed background sessions silently capturing IDE file references into the warm spare's input, which caused the reference to be prepended to the next prompt dispatched from `claude agents` `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-139-7b43d6968b [B945](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.139 · 9822 | `` Fixed scroll behavior in Windows Terminal and VS Code when attached to background sessions `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-132-92a35d6c08 [B824](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.132 · 9936 | `` Fixed scroll-wheel handling in JetBrains IDE 2025.2 terminals (spurious arrow keys, wrong-direction events, runaway acceleration) `` | 适用入口为终端的粘贴、键盘协议、原生光标或集成终端鼠标事件；桌面聊天直接接收浏览器事件。 |  |
| CC-98-1359edc609 [B254](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.98 · 10568 | `` Fixed capital letters being dropped to lowercase on xterm and VS Code integrated terminal when the kitty keyboard protocol is active `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-94-846aa97c9e [B185](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.94 · 10680 | `` Fixed hyperlinks opening two browser tabs when clicked inside tmux running in an xterm.js-based terminal (VS Code, Hyper, Tabby) `` | 终端的超链接、粘贴缓冲区或复制协议的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |

<a id="later-13"></a>
### 终端界面（330）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-346-dbd853dd82 [B9542](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.346 · 39 | `` Fixed copied text missing or repeating lines in fullscreen mode when you scroll or drag past the edge while selecting, or make the window shorter `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-345-672d6690a9 [B9458](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 131 | `` Fixed copied text being repeated or out of order when you scroll while selecting in fullscreen mode `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-341-4463b96cf4 [B9370](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.341 · 232 | `` Fixed fullscreen mode sometimes not copying the text you selected, and not following new output after you scroll to the bottom `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-341-2b1d1e2a7e [B9368](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.341 · 230 | `` Fixed the terminal being left unusable when `claude attach` is killed, and the keyboard staying stuck after another program exits; pressing Enter now brings it back `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-339-0c1437e917 [B9188](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.339 · 391 | `` Fixed the mouse wheel scrolling lists and panels that the pointer isn't over in fullscreen `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-339-8091cf2d3b [B9183](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.339 · 386 | `` Fixed text that you paste, dictate or type in Japanese, Chinese or Korean at a permission prompt being lost: it now goes to your message `` | 普通卡未接管输入，需另测终端输入法、粘贴和听写转入消息。 |  |
| CC-337-6b7da92887 [B9107](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 556 | `` Fixed Ctrl+C twice exiting Claude Code from the thinking mode picker instead of closing the picker `` | 终端列表与对话框按键。第二批在 PTY 复测选择、焦点和退出。 |  |
| CC-337-c26a4a49ce [B9098](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 547 | `` Fixed Ctrl+R starting a prompt history search behind an open slash-command screen while Claude is working, outside fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-337-19e44f77da [B9086](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.337 · 535 | `` Fixed clicks in fullscreen mode being ignored just after a tab, link, suggestion or agent row appears, or after you press "N more" in a list `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-336-533fa52058 [B8946](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 693 | `` Fixed fullscreen mode sometimes needing a second click on buttons and on links that mods draw `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-336-8a2eb4fb16 [B8920](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 667 | `` Fixed vim mode's ciw and ciW doing nothing on an empty prompt, so the text typed next ran as vim commands `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-336-97e9b33a6e [B8902](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.336 · 649 | `` Fixed old tool results staying in memory after `/clear`, and after compaction outside fullscreen `` | 清屏后旧结果的内存释放需堆快照核验。 |  |
| CC-334-59410ffd44 [B8652](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 1031 | `` Fixed the Bedrock setup's profile picker listing `[services …]` and other sections of `~/.aws/config` that are not profiles `` | 依赖平台登录向导和配置文件。第二批独立验证向导与资料选择。 |  |
| CC-334-878641e93f [B8629](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 1006 | `` Fixed colors being lost in command output (some 256-color and true colors, or any sent with underline) and, for colors written with colons, on the later lines of a multi-line status line `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-334-5a663a18f6 [B8619](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 995 | `` Fixed the cursor landing one character off on wrapped prompt lines that start with a full-width space `` | 提示符字符宽度和光标定位。第二批在 CLI 复核字符序列与换行。 |  |
| CC-334-17baf3966c [B8617](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 993 | `` Fixed Vim mode keys acting unlike Vim: `b` skipping empty lines, `db` joining lines, `dF` taking an extra character, `ci"` at escaped quotes, `;` after `t`, and arrow keys after `r` or `f` `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-334-de68b53a3b [B8616](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 992 | `` Fixed Vim mode's `p`, `x`, `s`, `r`, `~`, text objects and Visual-mode edits breaking an image or pasted-text placeholder, which dropped its content from the prompt `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-334-c0aa407b80 [B8614](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 990 | `` Fixed one-line JSON tool output not expanding on click in fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-334-150db3c175 [B8607](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 982 | `` Fixed Code Mode drawing tool calls as empty rows, hiding a script's error, and calling a finished script lost after a resume, when a mod adds to or rewrites tool results `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-334-ce0d2bcdf7 [B8600](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.334 · 975 | `` Fixed `/model` not naming the effort level in screen reader mode `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-333-162ae1cacc [B8438](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1366 | `` Fixed a mod's `CodeBlock` drawing being lost to scrollback, or a sent prompt staying hidden, when a reply has more blocks after the code fence `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-333-8b40bfd9e6 [B8436](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1364 | `` Fixed flashes when a mod draws and answers in time (100 ms; 16 ms for prompt text): blank rows, spinner or turn summary, a finished tool row shown as running, and prompt text shown without its colors `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-333-f74cda202c [B8427](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1355 | `` Fixed a crash in fullscreen mode when many long tool results collapsed at once, such as after turning verbose output off `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-333-b77f9ca68f [B8384](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1311 | `` Fixed the model retirement warning being cut off in narrow terminals, and the top of the fullscreen view staying blank after repeated Ctrl+O on tall terminals `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-332-95c6d2fba4 [B8209](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1556 | `` Fixed unbinding a chord in `keybindings.json` still leaving its first key waiting for a second when it was spelled `meta` and bound as `alt`, or the reverse `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-332-77aad8a352 [B8202](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1548 | `` Fixed Code Mode leaving a message unanswered when it was typed during a command and Esc was pressed before Claude replied; the message now starts a new turn, which a second Esc stops `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-332-e8dd81e40b [B8200](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1546 | `` Fixed stale and repeated rows in the fullscreen Ctrl+R history picker when prompts share a timestamp `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-332-9c682271d4 [B8185](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1529 | `` Fixed selecting text in fullscreen pushing the footer's right-hand label onto a second row, which moved the text under the mouse and could copy the wrong line `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-331-f080a91b3b [B8027](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1656 | `` Fixed `/bug` in fullscreen hiding its Yes and No answers behind a long report, and Yes staying out of view in very short windows `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-330-72dc9e4df5 [B7932](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1841 | `` Fixed the Project instructions picker in `/config` showing only one of its four choices in a 24-row fullscreen window `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-330-269b7b2145 [B7892](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1799 | `` Fixed text and images added when approving a permission prompt being dropped when the approved command or tool then failed `` | CLI 批准可附文字和图片，失败路径未带回。普通桌面卡无此入口，需 CLI 交互复现。 |  |
| CC-329-2d11918e64 [B7823](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 2005 | `` Fixed characters disappearing from the prompt when its text held a color code that sets several styles and a keyword or command was highlighted `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-329-b5549627b4 [B7820](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 2002 | `` Fixed long code blocks losing a blank line and repeating another in scrollback `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-329-8de59e7baa [B7818](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 2000 | `` Fixed the "Jump to bottom" pill staying hidden after copying text and scrolling away, the row under it going blank when its label changed, and quick PageUp presses scrolling too far in fullscreen `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-329-d477991af7 [B7792](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1974 | `` Fixed panels and questions being cut off at the prompt in fullscreen, `/help`, history search and the background tasks list losing rows or titles in short windows, and tables wrapping in dialogs `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-329-b4a204cd95 [B7766](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1948 | `` Fixed Code Mode hiding a script's finished edits and the stopped command after Esc, and losing them on exit `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-e2231fd96d [B7677](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2136 | `` Fixed Esc on the Bedrock access keys step closing `/login` instead of going back `` | 依赖平台登录向导和配置文件。第二批独立验证向导与资料选择。 |  |
| CC-328-b4c93908d6 [B7663](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2122 | `` Fixed many background notifications cutting into the top border of open dialogs in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-328-8862cd6ea6 [B7658](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2117 | `` Fixed text copied in fullscreen mode including the quote bar, losing spaces at line wraps when a drag scrolled upward, or missing words under the "Jump to bottom" pill `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-328-bf098f88ab [B7640](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2099 | `` Fixed Claude starting a turn by itself in Code Mode when Esc was followed by a command such as `/model` `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-f95ea39120 [B7629](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2088 | `` Fixed Code Mode stopping a script when a permission prompt outside auto or bypass mode, a plan approval or a question stayed open for ten minutes `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-c1d3742c9a [B7617](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2076 | `` Fixed a paste or a terminal's reply being typed into the prompt when a slow connection cut it in two `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-327-903c9cdbaf [B7510](第三十四批验收/验收记录.md) | 暂缓 | Win+Linux | 2.1.327 · 2288 | `` Fixed terminal display faults: most scrambled scrollback in Ghostty on resize, link addresses hidden in Windows Terminal under old tmux and in VTE 0.50.0, and no selection highlight with 16 colors `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-327-28d0f2d5e3 [B7508](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.327 · 2286 | `` Fixed Ctrl+C right after the trust question leaving the terminal in fullscreen `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-bf51f2966c [B7292](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2609 | `` Fixed the `?` shortcuts list running its columns together in narrow terminals and being cut off at the bottom in short fullscreen windows `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-1d4ecbb2e1 [B7285](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2602 | `` Fixed text being drawn out of place after skin-tone or joined emoji, symbols such as ✌ and ☝, and Hindi, Tamil and other Indic vowel signs in terminals that draw them wider `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-326-f5900dfedd [B7284](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2601 | `` Fixed the `/effort` slider ignoring mouse clicks in fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-6a0a651b61 [B7283](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2600 | `` Fixed the unused part of `/usage` bars looking full in the light and ANSI themes `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-326-7ff19e92f2 [B7282](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2599 | `` Fixed code in diffs and file previews being invisible when the theme and the terminal background differ `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-326-e44b500733 [B7281](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2598 | `` Fixed code keywords, added diff lines, the slow-reply spinner and "thinking" being hard to read in some themes and terminals `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-326-558940c677 [B7279](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2596 | `` Fixed the `/context` grid, API errors such as "Credit balance too low", "Waiting for API response" and retry notices, "esc to interrupt" and "Interrupted" being cut off or jumbled in narrow terminals `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-326-f52fcbbd7c [B7276](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2593 | `` Fixed URLs that wrap over several lines not being clickable in terminals with link support that Claude Code doesn't recognize, and labeled links in the Rex terminal `` | 终端超链接与复制协议。桌面 Markdown 走独立渲染器，第二批校验链接或复制行为。 |  |
| CC-326-a14cd34721 [B7274](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2591 | `` Fixed the footer's PR badge showing the previous branch's pull request after switching branches `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-326-891434a65e [B7272](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2589 | `` Fixed first-run terminal setup saying nothing about what it changed or could not set up `` | 终端快捷键和首次引导入口，第二批在临时终端配置下验收。 |  |
| CC-326-d8e2cefba7 [B7269](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2586 | `` Fixed the "Reading 1 file…" line blinking out and the prompt jumping when a tool call finished streaming `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-326-4df7e2fd03 [B7267](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2584 | `` Fixed `claude logs` painting over and mixing with what was already in the terminal `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-326-dccef98d75 [B7266](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2583 | `` Fixed the Ctrl+Z message printing over the prompt box outside fullscreen `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-3377a91aa3 [B7264](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2581 | `` Fixed "esc to interrupt" missing beside a custom status line and showing while Esc would go to a panel or footer item `` | 自定义终端状态行与脚本输入。桌面没有同一渲染入口，第二批用脚本采样核验。 |  |
| CC-326-bdbe4e9ea6 [B7261](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2578 | `` Fixed the prompt disappearing in short fullscreen windows while a survey or notice showed above it `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-f9cc597e7f [B7260](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2577 | `` Fixed the jump-to-bottom pill disappearing in fullscreen while more of the reply was still below `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-d58c373dbf [B7259](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2576 | `` Fixed a running command showing no output or timer when its collapsed row was clicked open in fullscreen mode `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-c7085649e3 [B7255](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2572 | `` Fixed the fullscreen tool group headline naming a finished or queued call instead of the running one `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-d17afcfd90 [B7254](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2571 | `` Fixed fullscreen giving no sign that a permission prompt or question was waiting while you were scrolled up `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-25c04a8706 [B7253](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2570 | `` Fixed the terminal progress bar showing Claude as working while it waited for your answer or was suspended with Ctrl+Z, and disappearing in Ghostty after 15 seconds while Claude was still working `` | 终端状态栏、标题、通知或首次设置的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-326-2811a1e912 [B7252](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2569 | `` Fixed terminals that support the Program Status Protocol (OSC 7501) not seeing Claude Code as waiting on you while the folder trust prompt is open (anthropics/claude-code#105801) `` | 原文依赖终端能力协商、OSC 链接、通知、进度或同步输出。Moss 桌面聊天走 React 的状态与链接组件。 |  |
| CC-326-cdb98a7c00 [B7250](第三十四批验收/验收记录.md) | 暂缓 | Win | 2.1.326 · 2567 | `` Fixed `/terminal-setup` not naming the tmux settings that Shift+Enter needs, and promising Shift+Enter in Windows Terminal before 1.25, where it sends the prompt `` | 终端状态栏、标题、通知或首次设置的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-326-428069c53a [B7248](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2565 | `` Fixed typing and spinners redrawing the whole pane in tmux 3.7 `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-326-85ffc0ce2a [B7245](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2562 | `` Fixed `/tui default` saying it had switched back to the classic renderer when a setting kept fullscreen on; after a `/tui` that can't switch, Claude Code now says what keeps the renderer `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-740d25bbbd [B7244](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2561 | `` Fixed the effort level notice reappearing after every permission prompt or dialog, and the usage limit warning and other notices not appearing while the context warning showed `` | 提示区刷新、选择或状态文案。桌面独立渲染，第二批对照交互。 |  |
| CC-326-31e5b46e75 [B7240](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2557 | `` Fixed `/copy` and `/export` saying "copied to clipboard" over SSH when the terminal may not have copied anything `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-326-4be042b5bc [B7232](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2549 | `` Fixed "Esc again to clear" staying on screen after a second Esc would no longer clear the prompt `` | 提示区刷新、选择或状态文案。桌面独立渲染，第二批对照交互。 |  |
| CC-326-0c8635e14f [B7227](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2544 | `` Fixed pressing Ctrl+R again in fullscreen prompt search not moving to the next older match `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-d7c25b3ca8 [B7207](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2524 | `` Fixed Up, Down, End and mouse clicks putting the cursor on the wrong row of a prompt that wraps `` | 提示符字符宽度和光标定位。第二批在 CLI 复核字符序列与换行。 |  |
| CC-326-c4785efe01 [B7201](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2518 | `` Fixed the pinned prompt in fullscreen showing an older question while a reply streams, and being copied with the reply when you drag a selection past the top `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-e3eae4c2d6 [B7199](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2516 | `` Fixed fullscreen text jumping when a reply finishes while you're scrolled up or after answering an Edit or Write prompt, and losing your place or jumping turns when resizing `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-326-5baeff7ad9 [B7198](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2515 | `` Fixed a long queued message hiding Claude's reply while it streams, and erasing it from scrollback in the classic renderer `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-326-3b76f171ac [B7197](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2514 | `` Fixed a line of a long list or code block going missing from scrollback, and text jumping a row, while a response streams `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-326-e70651aba2 [B7190](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2507 | `` Fixed a mod's `Text` with `wrap="truncate-end"` losing rows on the terminal when it holds a line feed `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-326-1776ac9e46 [B7091](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.326 · 2407 | `` Fixed a note typed on a permission prompt being sent to Claude after Tab had hidden it `` | 普通卡未提供批准备注编辑器，计划修订走单独拒绝回调。CLI 需测 Tab 切换。 |  |
| CC-325-39773482e1 [B6987](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2810 | `` Fixed a missing OpenTelemetry `user_prompt` event for a message sent while tool calls run. The event has `delivery.mode: "mid_turn"` and the running turn's `prompt.id` `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-325-65235a4c45 [B6985](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2808 | `` Fixed words typed with a Yes at a permission dialog or plan approval not reaching Claude in Code Mode `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-325-de32747921 [B6945](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2768 | `` Fixed the red error shown when Claude tries a command only you can run: a dim line now says it runs only when you type it at the prompt `` | 提示区刷新、选择或状态文案。桌面独立渲染，第二批对照交互。 |  |
| CC-325-9272f0e590 [B6942](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.325 · 2765 | `` Fixed long options in lists and permission prompts being partly overwritten when they wrap, and first-run screens losing lines on narrow terminals `` | 长标签在 DOM 中完整，终端重绘与首次启动窄窗口排后续。 |  |
| CC-323-f8519a5012 [B6830](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3058 | `` Fixed `claude agents` losing a typed prompt: Esc now needs a second press to clear it, and ctrl+y restores it `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-323-1a803a89f1 [B6801](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3029 | `` Fixed the Option-key hint appearing while typing ø or π inside words on Danish, Norwegian, Faroese and Greek keyboard layouts `` | 终端键位提示。第二批在默认和重绑环境检查显示与按键一致。 |  |
| CC-323-ab220f7caa [B6797](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3025 | `` Fixed `/upgrade` and Ctrl+clicked links in fullscreen failing silently when no browser can open: the address is now shown `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-323-299ae56df5 [B6789](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3017 | `` Fixed screen reader mode cutting off an announcement when the system clock moved forward while it was being read `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-323-2c205397bd [B6775](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3003 | `` Fixed a misspelled keybinding modifier, such as `ctl+k`, binding the bare key; the binding is now ignored `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-323-8a53107ad6 [B6768](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2996 | `` Fixed a multi-row status line being pushed off screen by a long prompt in the fullscreen renderer `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-323-4e6c2cb336 [B6761](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2989 | `` Fixed `/diff` waiting for Claude to finish before closing the diff panel in fullscreen `` | 终端差异面板，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-321-e31d872f07 [B6576](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3224 | `` Fixed screen reader mode delaying the prompt at startup when the system clock moved back while Claude Code was starting `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-314-83cb97367d [B6156](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3753 | `` Fixed ↓ selecting footer items hidden by the ? help menu, the command list or a paste hint `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-314-ca28394de1 [B6155](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3752 | `` Fixed vim mode `aw` and `iw` taking the line break at the end of a line `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-314-d18108c1e1 [B6154](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3751 | `` Fixed vim mode `p` over a character selection ignoring whether the yanked text was whole lines `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-314-06622d0719 [B6150](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.314 · 3747 | `` Fixed vim mode `dw`, `dW`, `yw` and `yW` carrying on past the end of the line, and made `w` and `W` stop on empty lines `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-312-d8955f1fdc [B6088](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.312 · 3835 | `` Fixed `/verify` showing a long description meant for Claude in `/help` and the `/` command menu instead of a short one `` | 终端命令帮助或对话框呈现。第二批对照命令和选项列表、提示及选中状态。 |  |
| CC-312-01b90d1110 [B6087](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.312 · 3834 | `` Fixed vim mode `d`, `c` and `y` with a `gj` or `gk` count larger than the lines left deleting or copying text; like Vim, they now only move the cursor `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-311-2e0777fcb0 [B6031](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3906 | `` Fixed `/usage` never showing large prompt-cache misses under "What's contributing to your limits usage?" `` | /usage 未注册。本地分摊与提示待设计，已有成本命令不代表按来源归因。 |  |
| CC-311-75e16a568f [B6027](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.311 · 3902 | `` Fixed the diff pane opening by itself after an edit in wide fullscreen terminals when it had nothing to show `` | 终端差异面板，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-310-a6ee0bf5d1 [B5975](第一百一十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.310 · 3960 | `` Fixed background cleanup deleting some recent files, such as pasted images, when `cleanupPeriodDays` is set to a very large value `` | 超大值会话可写，粘贴图片清理边界仍需独立夹具。 |  |
| CC-305-32fabf440f [B5844](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.305 · 4138 | `` Fixed screen reader mode: search boxes now say "Search:" instead of a symbol VoiceOver read as "telephone recorder", and highlighted prompt text, such as Ctrl+R search matches and "ultrathink", no longer has spaces inside words `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-305-23ca840c34 [B5842](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.305 · 4136 | `` Fixed `/usage` rows being cut off in narrow terminals `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-304-a77e70ce94 [B5786](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.304 · 4193 | `` Fixed `claude --help` text for `--tools`, `--resume`, `--debug`, `--json-schema`, `--disable-slash-commands`, `--system-prompt-snapshot` and `claude update` to match actual behavior `` | CLI 命令说明和建议。第二批对照帮助输出，确保示例可用、机器可读输出不变。 |  |
| CC-302-a118202d38 [B5737](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.302 · 4267 | `` Fixed URLs written in backticks being clickable only on their first row when they wrap; the whole URL is now one link in terminals that support hyperlinks `` | 终端超链接与复制协议。桌面 Markdown 走独立渲染器，第二批校验链接或复制行为。 |  |
| CC-301-fe97784e7e [B5699](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4346 | `` Fixed dim text on the dark ANSI theme and 16-color terminals: faint inside filled boxes, not faint under selection and search highlights, and list descriptions dimmed like other secondary text `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-301-bb986e0c03 [B5691](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4338 | `` Fixed a Markdown table with only a header row drawing nothing when too wide for the terminal, including in plans on the plan approval card `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-301-58eddfdacb [B5690](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4336 | `` Fixed Esc discarding a typed AskUserQuestion answer in vim mode: the free-text field now supports vim NORMAL mode, and Esc cancels only from NORMAL `` | Vim 模式下的按键和退出时机仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-301-fe5642aaa2 [B5689](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.301 · 4335 | `` Fixed vim mode sometimes staying in INSERT after Escape on a slow or busy machine `` | Vim 模式下的按键和退出时机仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-300-2753e0780c [B5634](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4414 | `` Fixed secondary (dim) text looking the same as normal text under the dark ANSI theme and on 16-color terminals `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-299-ec1349ee11 [B5532](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4579 | `` Fixed a mod's `dimColor` text looking the same as plain text under the dark ANSI theme and on 16-color terminals `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-299-503cbd6681 [B5511](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4558 | `` Fixed a prompt starting with `/`, sent with the Agent SDK's `verbatimPrompts` option, running as a slash command when `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` re-ran it after a restart `` | verbatimPrompts · 缺少 SDK 原样提交参数，待 SDK 斜杠命令路由一起验证。 |  |
| CC-299-5492a059dd [B5494](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4541 | `` Fixed blank rows appearing under CJK and emoji text squeezed into a one-cell column, as in a very narrow terminal `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-299-784f7fba66 [B5472](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4519 | `` Fixed wrapped text mixing CJK or emoji with Latin words losing its last line or leaving a blank row at some terminal widths `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-299-3ea0f2bfb7 [B5465](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4512 | `` Fixed a mod's `tool.describe` or `prompt.section` answer that changed after `$.ui.invalidate` never reaching Claude; the new answer is now sent on the next turn `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-299-182b3b139d [B5460](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4507 | `` Fixed the fullscreen "Update installed" notice being hidden behind the idle "/clear to save tokens" hint; it now shows beside the hint `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-299-d6e7571aeb [B5447](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.299 · 4494 | `` Fixed a mod's `prompt.submit` rewrite being silently dropped, sending the prompt as typed, for some prompts with a pasted image or an image that can't be read `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-296-60eab5c9df [B5375](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4684 | `` Fixed a prompt sent just after `←` being run twice, once unseen in the foreground, when the background service was slow to answer `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-296-b566d6600d [B5366](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.296 · 4674 | `` Fixed workflow scripts silently truncating results, agent options and other values nested deeper than about 20,000 levels, and deeply nested results writing huge task output files `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-295-e5c6372b73 [B5303](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4824 | `` Fixed the terminal freezing for seconds or minutes while syntax highlighting code with very long lines, long runs of blank lines, or unclosed strings and heredocs `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-295-a6bc720751 [B5281](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4800 | `` Fixed replies whose quotes nest deeper every few lines freezing the terminal for seconds and using gigabytes of memory `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-295-ab343f944b [B5270](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4789 | `` Fixed the terminal freezing, with ctrl+c ignored, when a response ran to tens of thousands of lines `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-295-fda442567d [B5268](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4787 | `` Fixed vim mode's `~` moving the cursor past the last character of a line, so `x` after it did nothing, and `3~` running on into the next line `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-293-20ca843adc [B5200](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4920 | `` Fixed vim mode: after deleting whole lines in Visual mode (`V` then `d`) the cursor lands on the first non-blank, and `.` after it acts on the cursor's line `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-293-2deccf5d2b [B5199](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4919 | `` Fixed vim mode `>>` and `<<` on a line of only spaces leaving the cursor past the end of the line, where a following `x` deleted nothing `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-293-c981cd211a [B5198](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.293 · 4918 | `` Fixed keybindings.json checks: a lone " " (space key) is no longer reported as an error, and keys like "ctrl+ k" now get a warning `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-292-fe2555e1f9 [B5117](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.292 · 4975 | `` Fixed vim mode leaving the cursor past the end of a line, j/k losing their column on shorter lines, and `f`/`t`/`F`/`T`/`;`/`,` jumping to, or deleting up to, a match on another line of the prompt `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-290-d5c305c8c5 [B4937](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5072 | `` Fixed the background daemon's log passing terminal control characters to the screen under `claude daemon run` and `claude daemon logs`; they now show as `\uXXXX` escapes `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-289-211b3a2efe [B4902](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5256 | `` Fixed right-aligned content in a mod's pane or band drawing under the close mark or `[-]`, which now also keep one column in from the terminal's edge `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-289-7268afa0c2 [B4884](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5238 | `` Fixed the terminal freezing on short code blocks with many unclosed `<script>` tags or deeply nested `${` substitutions `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-287-e3d17c3653 [B4737](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5399 | `` Fixed times in `claude agents` changing every second in screen reader mode; they now change at most every 10 seconds `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-287-f9c791e0fb [B4730](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5392 | `` Fixed screen reader mode leaving out the top lines of a second approval prompt, a changed /config row or the rejected-plan line when the previous screen was taller than the terminal window `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-287-6291d576be [B4727](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5389 | `` Fixed screen reader mode leaving out the changed lines in file edit approval prompts and other diffs `` | 桌面有文件差异内容。终端屏幕阅读器的变更行朗读需专测。 |  |
| CC-287-e00a643278 [B4725](第九十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5387 | `` Fixed screen reader mode showing a "Tab to amend" hint on approval prompts, where Tab does nothing `` | 普通卡没有 Tab 修改提示，终端无障碍提示排后续。 |  |
| CC-287-2bcd020c27 [B4723](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.287 · 5385 | `` Fixed screen reader mode leaving the cursor away from the typed text in search boxes (such as /resume and /permissions) and sign-in code fields `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-286-1b7fb2269e [B4655](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.286 · 5501 | `` Fixed a click on the space between words of a collapsed row (such as "Thought for 4s") highlighting the row without expanding it in fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-285-5d774a0d94 [B4555](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5623 | `` Fixed `&nbsp;` showing as literal text in the terminal when a reply uses it to indent text, such as row labels in a markdown table `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-285-cba2774a72 [B4554](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5622 | `` Fixed the `/claude-api` eval runner scaffold counting responses cut off at `max_tokens` in the score averages; they are now marked truncated and counted separately `` | 该项属于官方 /claude-api 的评估与性能脚手架。Moss 未内置该技能，若后续引入可独立评估。 |  |
| CC-285-7d89128d25 [B4539](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.285 · 5607 | `` Fixed vim mode: after editing in the external editor (Ctrl+G), `x` or `r` in NORMAL mode no longer breaks a pasted-text placeholder at the end of the prompt `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-284-d32afaa2ff [B4432](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5728 | `` Fixed vim mode leaving the cursor on an image placeholder's opening bracket after `dd` on the last line or `yy` at the end of the prompt, where `r` or `x` would break or delete the image `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-284-f55b988e0d [B4431](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5727 | `` Fixed vim mode `.` not repeating text typed very fast (for example over ssh or in tmux) or pasted without bracketed paste, and leaving the prompt in INSERT mode after repeating a change with nothing typed (such as `cw` then Esc) `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-284-06920fa8d8 [B4429](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5725 | `` Fixed `/keybindings` writing Backspace and Delete bindings for a footer action that does nothing into the generated `keybindings.json` `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-284-1e55de0fc3 [B4428](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5724 | `` Fixed the `/model` picker showing "+1 model" below the list after scrolling to the last model; the count now covers only the models below the visible rows `` | 终端命令帮助或对话框呈现。第二批对照命令和选项列表、提示及选中状态。 |  |
| CC-284-01e93e7fa1 [B4426](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.284 · 5722 | `` Fixed fullscreen scroll position jumping to the previous message or to the bottom when a reply finished streaming while scrolled up `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-283-596ced9bf7 [B4363](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5846 | `` Fixed vim mode `J` joining lines with different spacing than Vim (such as a space before `)` or after a tab), and `3J` or Visual-mode `J` on the last line not moving the cursor as Vim does `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-283-505fbd4eb8 [B4362](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5845 | `` Fixed vim mode cursor placement: recalling a prompt over 10,000 characters in normal mode no longer leaves the cursor past the end, and `V` then `p` now lands on the first non-blank `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-283-a2e78d65c0 [B4361](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5844 | `` Fixed vim mode `.` dropping a Shift+Enter newline, leaving the cursor inside an accented letter, and repeating an older change after `3J` or Visual-mode `J` on the last line `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-283-a937b50e1f [B4354](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5837 | `` Fixed keys typed quickly together (type-ahead, key repeat, bursts over ssh or tmux) sometimes being handled against stale state `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-283-dfb1c718c8 [B4353](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5836 | `` Fixed footer hints still saying "Enter to view" after `footer:openSelected` was rebound or unbound in `keybindings.json` `` | 终端键位提示。第二批在默认和重绑环境检查显示与按键一致。 |  |
| CC-283-e31a016663 [B4352](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5835 | `` Fixed `keybindings.json` silently accepting a misspelled modifier such as `ctl+k`; it now warns in the debug log and suggests the fix `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-283-ae41edd259 [B4348](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.283 · 5831 | `` Fixed markdown links in the Warp terminal rendering as plain text instead of clickable hyperlinks `` | 终端超链接与复制协议。桌面 Markdown 走独立渲染器，第二批校验链接或复制行为。 |  |
| CC-282-9895ef025b [B4297](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5947 | `` Fixed vim mode leaving the cursor past the end of a prompt recalled from history or pulled back from the queue in normal mode, so `x` did nothing `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-282-92eb99ba9d [B4296](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5946 | `` Fixed vim mode ignoring a count typed before `.` when repeating `x`, `s`, `p`, `d` or `c`, and whole-line `p`/`P`, `o`, `O`, `J`, `>>` and `<<` acting on the wrong line when a line above wraps `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-282-9cf36f1456 [B4295](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5945 | `` Fixed vim mode cursor placement: after `dd`, `dj`, `dG` or a whole-line `p`/`P` it lands on the first non-blank, `yy` no longer moves it, and Esc after an emoji no longer leaves it inside the emoji `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-282-819e8925c9 [B4294](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5944 | `` Fixed vim mode `>>` indenting empty lines, `r` with a count longer than the line changing text, `2J` joining one line too many, and a count on the last line (`2dd`, `2>>`) shifting or deleting it `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-282-322c3b4cff [B4290](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5940 | `` Fixed a doubled ` · ` separator in the `/tasks` dialog footer when the stop-all-agents shortcut is unbound in `keybindings.json` `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-282-4e518f7b88 [B4280](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.282 · 5930 | `` Fixed the send-now hint showing ctrl+enter on terminals that send it as a newline (Windows Terminal before 1.25); it now shows ctrl+x ctrl+s there `` | Windows Terminal 的快捷键编码、超链接或终端设置提示。桌面聊天使用 DOM 输入与链接；CLI 留第二批单验。 |  |
| CC-282-6e37499ba7 [B4279](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5929 | `` Fixed the cursor landing before the end of a prompt recalled from history when the prompt contains a tab `` | 提示符字符宽度和光标定位。第二批在 CLI 复核字符序列与换行。 |  |
| CC-282-c1f57bf16f [B4276](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.282 · 5926 | `` Fixed a blank screen flashing before the first frame when starting in fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-281-1999825195 [B4186](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6083 | `` Fixed long list rows, such as in the /remote-control menu, wrapping onto a second line in narrow terminals; they're now cut with … `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-281-0440daff0e [B4185](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6082 | `` Fixed the hover highlight lingering on a list row in fullscreen mode after scrolling or filtering moved it away from the mouse `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-281-705df55b2a [B4172](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6069 | `` Fixed the prompt cursor moving one character too far after an accent typed as its own key `` | 提示符字符宽度和光标定位。第二批在 CLI 复核字符序列与换行。 |  |
| CC-281-1ae795642c [B4161](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6058 | `` Fixed the terminal being left in a broken state (crash or garbled input) when `/setup-bedrock` or `/setup-vertex` restarts Claude Code to apply new settings `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-280-d28ff68340 [B4012](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6189 | `` Fixed the mouse wheel not scrolling selection lists with hidden options (such as `/model` and `/permissions`) in fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-280-db76a75d82 [B4002](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.280 · 6179 | `` Fixed the prompt line staying scrambled on Windows terminals after invisible characters were removed on Enter; the screen is now repainted so you review the exact text that will be sent `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-280-da482b4265 [B3999](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6176 | `` Fixed a click that only brought the terminal window to the front also triggering the item under the pointer — in search pickers, tab bars, agent/workflow rows, slash-command links and suggestion dropdowns `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-277-ade0d5c253 [B3950](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6329 | `` Fixed typed or pasted text occasionally coming out scrambled in the `claude agents` dispatch input during key repeat or very fast input `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-277-f99569f0fb [B3936](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6315 | `` Fixed the "copied" notice not appearing after drag-selecting text in the fullscreen `/resume` picker and other panels that cover the prompt area `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-277-dadd0cbddb [B3929](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.277 · 6308 | `` Fixed a crash ("unrecoverable interface error") when the prompt held text containing terminal color codes, for example a prompt recalled from history or text loaded from the external editor `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-275-36f45ded65 [B3841](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6396 | `` Fixed fullscreen mode freezing or blanking for several seconds when scrolling up past a large file diff `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-275-c9360173a1 [B3836](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.275 · 6391 | `` Fixed fullscreen mode placing background-task completion notices beneath a long turn's collapsed tool row instead of where they arrived; each notice now closes the open row `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-271-9c80c1137a [B3650](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.271 · 6708 | `` Fixed a fullscreen rendering glitch where text kept a stale background color after the box around it lost its background `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-269-b9f1ed5663 [B3569](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6812 | `` Fixed the interface being drawn twice after returning from an external editor (Ctrl+G) outside fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-269-8a7d9e50e7 [B3568](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6811 | `` Fixed the cursor block staying visible after returning from an external editor in fullscreen mode on rxvt-unicode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-269-316ee585de [B3567](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6810 | `` Fixed the terminal's block cursor showing under the interface in rxvt-unicode after leaving or re-entering fullscreen `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-269-e2d663954f [B3566](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6809 | `` Fixed stray characters like `22c`, or a terminal's color or version reply, being typed into the prompt at startup over slow connections (ssh, browser terminals) `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-269-4fd4b7532c [B3557](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6800 | `` Fixed the prompt box's top border splitting into extra lines when viewing a background agent whose name or description has line breaks or is wider than the terminal `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-269-b246f41225 [B3534](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6777 | `` Fixed the terminal's replies to capability queries (`^[[?1;2c`) appearing as stray text at startup in some terminals `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-269-5654aa0e06 [B3532](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.269 · 6775 | `` Fixed F1/F2/F4 not working in kitty-protocol terminals and Delete in st, Alt+arrows acting as Escape in rxvt-unicode, and Shift+punctuation typing the unshifted key in WezTerm (regression in 2.1.247) `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-268-f82fd79c04 [B3474](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.268 · 6898 | `` Fixed the spinner wrapping onto several lines when the current task's label is long; the label and the "Next:" task line now stay within one terminal row `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-260-93d0dc6893 [B3233](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.260 · 7174 | `` Fixed flags, joined emoji and accented letters splitting across wrapped lines, and stale text staying on screen when a flag or joined emoji falls in the terminal's last two columns (now shown as `…`) `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-257-f6fa583a2f [B3126](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7323 | `` Fixed the Edit permission prompt's diff view rendering emoji and multi-code-point characters with incorrect widths `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-257-88789e59d5 [B3107](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7304 | `` Fixed `claude agents --json` briefly switching the terminal to raw mode and undoing another program's terminal settings on exit `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-257-510627890a [B3080](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7277 | `` Fixed `keybindings.json` rebinds of Ctrl+G being ignored in `claude agents`; its Ctrl+S / Ctrl+T are now rebindable via the new `Agents` context `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-248-f898db86ff [B2972](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7485 | `` Fixed `claude logs` leaving mouse tracking, bracketed paste and the alternate screen switched on in the terminal it was run from `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-248-4b87ce772c [B2960](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.248 · 7473 | `` Fixed `claude agents` skipping the workspace trust prompt when the `CI` environment variable is set `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-247-09cb645485 [B2922](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.247 · 7520 | `` Fixed text like `<35;150;7M` being inserted into the prompt when a mouse report arrived split across reads right after the escape prefix `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-247-fbc8696340 [B2921](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.247 · 7519 | `` Fixed Ctrl keyboard shortcuts not firing under non-Latin (e.g. Cyrillic) keyboard layouts in kitty-protocol terminals `` | 适用入口为终端的粘贴、键盘协议、原生光标或集成终端鼠标事件；桌面聊天直接接收浏览器事件。 |  |
| CC-246-3d75df9458 [B2883](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7578 | `` Fixed fullscreen mode moving keyboard focus onto the control under the pointer when you clicked the terminal window only to bring it back into focus `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-246-2408d46762 [B2881](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7576 | `` Fixed the `@` file picker staying open after the typed text stopped matching a real path `` | 终端候选行独立绘制。第二批检查补全内容、换行与高亮。 |  |
| CC-246-feb1c0d08a [B2877](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7572 | `` Fixed a `keybindings.json` binding with an unknown action name silently deadening that key; it is now skipped so the default binding keeps working, and a warning is logged under `--debug` `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-246-6b9cb9ecfc [B2875](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.246 · 7570 | `` Fixed `/rename` replacing the theme's prompt border color (including a custom theme's `promptBorder`) with the default cyan; the border now keeps your theme's color unless you pick one with `/color` `` | 终端主题、动画与全屏偏好。桌面有独立主题入口，第二批核对 CLI 设置。 |  |
| CC-243-277ba0da84 [B2823](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.243 · 7647 | `` Fixed Ctrl+[ not leaving vim INSERT mode in terminals that encode modified keys (modifyOtherKeys / kitty protocol) `` | Vim 模式下的按键和退出时机仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-239-3c31f9b876 [B2766](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7720 | `` Fixed the `/workflows` detail dialog overflowing the terminal and losing its header off-screen when opened while Claude is still responding `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-239-ad2cf4402f [B2764](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7718 | `` Fixed fullscreen mode answering a permission prompt or pressing a button when you clicked the terminal window only to bring it back into focus `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-239-1d4fd7b6c3 [B2760](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7714 | `` Fixed vim mode in the agent view: Escape now switches to NORMAL mode and keeps your text instead of clearing the prompt `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-239-501aff6c28 [B2757](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7711 | `` Fixed mouse movement in browser-based terminals inserting text like `"35;150;7M"` into the prompt when a mouse report arrived split across writes `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-239-42409af8cd [B2752](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7706 | `` Fixed the fullscreen renderer prompt reappearing on every launch when it could never be answered; it now stops after being shown on three launches `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-239-460fcdfd29 [B2751](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.239 · 7705 | `` Fixed the `dark-ansi` theme rendering expanded tool results in fullscreen mode with text the same color as the background `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-238-489bab1268 [B2706](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.238 · 7761 | `` Fixed text-wrapping in permission prompt diffs: lines containing wide multi-code-point characters (such as emoji) or tabs are no longer clipped `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-238-6273e2d6e6 [B2705](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.238 · 7760 | `` Fixed held Backspace being ignored on terminals that send Ctrl+H for Backspace when keystrokes arrive in large bursts (slow SSH/mosh links) `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-236-499bbdccbf [B2669](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.236 · 7804 | `` Fixed a blank band that could remain above the prompt after clearing a multi-line prompt, and panes not repainting after resizing the terminal away and back, in fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-236-00c78e84be [B2668](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.236 · 7803 | `` Fixed fullscreen mode sometimes not showing a newly sent message until the next update after the terminal was resized `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-236-9dde76c3dc [B2665](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.236 · 7800 | `` Fixed the `/model` picker rendering taller than the terminal: it now shows only as many models as fit the window, with the rest reachable by scrolling `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-236-63d13eca7e [B2664](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.236 · 7799 | `` Fixed the fullscreen renderer failing permanently after a single failed start: it now falls back to the classic renderer instead of exiting on every subsequent launch `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-235-04fa55cc21 [B2644](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.235 · 7834 | `` Fixed prompt input highlights (slash commands, keywords, mentions) appearing shifted by one or more characters in some multi-line prompts `` | 提示符字符宽度和光标定位。第二批在 CLI 复核字符序列与换行。 |  |
| CC-235-f267ed44c7 [B2643](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.235 · 7833 | `` Fixed nested markdown list items misaligning at depth 3+ and added a hanging indent to wrapped list items in the terminal UI `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-234-7410082959 [B2604](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.234 · 7867 | `` Fixed modal text such as the `/login` OAuth URL losing characters when copied in fullscreen `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-229-2caf2a706c [B2495](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.229 · 7993 | `` Fixed a RangeError crash when a progress bar or markdown table rendered in a very narrow terminal window (could also crash `claude --continue`/`--resume` at startup) `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-229-9834f2e7cb [B2493](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.229 · 7991 | `` Fixed long responses partly disappearing while streaming and being printed twice in the terminal `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-221-2ec9847235 [B2361](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.221 · 8171 | `` Fixed Vim mode: undoing back to an empty prompt now arms the "press ← again" confirm before returning to the agent view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-219-c3663d358e [B2330](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.219 · 8210 | `` Fixed Vim mode: pressing ← on an empty prompt now returns to the agent view from NORMAL mode, not just INSERT `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-219-0e350b88bb [B2327](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.219 · 8207 | `` Fixed copy-on-select inside GNU screen printing base64 into the terminal instead of copying the selection `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-218-fb455c6cc1 [B2285](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.218 · 8228 | `` Fixed multi-line paste collapsing into one line with `j` in place of newlines in terminals that encode pasted newlines as Ctrl+J `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-217-db977b52ce [B2268](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.217 · 8270 | `` Fixed screen reader mode's startup announcement being cut off by the first prompt render, and the thinking status row re-rendering every few seconds to update elapsed time and token counts `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-216-32fb2dc4fd [B2244](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8309 | `` Fixed the `/config` settings list in fullscreen mode clipping its keyboard-hint footer `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-216-060cc6cc6f [B2243](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8308 | `` Fixed dialogs in fullscreen mode stretching past the right-hand edge of their panel `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-216-87c8e06018 [B2236](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.216 · 8301 | `` Fixed mouse and focus garbage in the terminal while a GUI editor from `/memory`, `/plan`, `/keybindings`, or Ctrl+G is open; `/memory` no longer waits for the editor to close `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-212-394c9129d7 [B2153](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8410 | `` Fixed the welcome banner keeping its old panel widths after a combined width+height terminal resize in fullscreen mode `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-212-852de20edc [B2152](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.212 · 8409 | `` Fixed the plan-approval dialog footer splitting "ctrl+g to edit in <editor>" apart when the file path is long `` | 终端底栏独立于桌面输入区。第二批比对窄屏、焦点切换和状态提示。 |  |
| CC-211-28b7e1cc4c [B2104](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.211 · 8449 | `` Fixed screen reader users losing the audible terminal bell after `/terminal-setup` or onboarding terminal setup `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-208-8b8d2f74e0 [B2035](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.208 · 8539 | `` Fixed the workflow save dialog showing `~/.claude/workflows/` instead of the `CLAUDE_CONFIG_DIR` location for user-scope saves `` | 需接入官方脚本发现、Workflow 工具及配置，再验收该入口。Moss 桌面已有 App 工作流入口。 |  |
| CC-208-c41fe85d68 [B2026](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.208 · 8530 | `` Fixed Bedrock streaming requests failing with a misleading "Truncated event message received" when a gateway transforms the response — the error now names the content-type and points at the proxy `` | 专用平台协议和能力。第二批对照对应 SDK 的请求、响应及错误。 |  |
| CC-207-aaedde41d4 [B1989](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.207 · 8564 | `` Fixed the terminal freezing and keystrokes lagging while streaming responses containing very long lists, tables, paragraphs, or code blocks `` | 终端排版和重绘。第二批用窄窗口或原文的长内容在 CLI 复测。 |  |
| CC-206-478d5d662e [B1976](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.206 · 8605 | `` Fixed keyboard input being ignored in the agents view when a setup prompt appeared before a bare `claude --resume` on Windows `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-200-9dfac6aa8d [B1878](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8729 | `` Fixed rendering flicker under tmux 3.4+ by enabling synchronized terminal output `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-200-83caf226b4 [B1873](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.200 · 8724 | `` Fixed control bytes from background-agent output reaching the terminal in the agent view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-199-8df4a56cc5 [B1854](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.199 · 8749 | `` Fixed `claude --dangerously-skip-permissions daemon <subcommand>` being treated as a chat prompt instead of running the subcommand `` | 依赖未启用的后台会话服务。后台命令分派、参数与帮助。 |  |
| CC-198-372c6267bf [B1832](第一百四十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.198 · 8787 | `` Fixed `/branch` deriving its default fork name from the compaction summary instead of the first real prompt `` | 默认分支名取首条用户消息。优化命名时区分压缩摘要和真实提问。 |  |
| CC-198-d556269105 [B1830](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.198 · 8785 | `` Fixed double-click word selection in fullscreen mode to select the entire URL including the scheme `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-198-9d1389b3a6 [B1820](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.198 · 8775 | `` Fixed markdown tables overflowing and wrapping their right border when rendered in fullscreen mode `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-191-721f379a89 [B1739](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.191 · 8872 | `` Fixed `claude agents` job rows showing full filesystem paths for pasted images instead of the `[Image #N]` placeholder `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-186-a90e76b8ec [B1700](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8938 | `` Fixed mouse-selected text staying highlighted after deleting it in `claude agents` `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-183-68e07ada2b [B1668](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.183 · 8964 | `` Fixed the terminal cursor being stranded above the prompt after navigating history in vim mode with the native cursor enabled `` | Vim 模式入口和历史导航仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-181-0640cc391c [B1650](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.181 · 9005 | `` Fixed Ctrl+C in fullscreen after a native terminal selection (modifier+drag) overwriting the clipboard with the app's prior selection `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-178-144d2bfd34 [B1610](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.178 · 9052 | `` Fixed statusline links with custom URI schemes (e.g. `vscode://`) not opening when clicked in `claude agents` `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。排除 VS Code。 |  |
| CC-178-b6f777819c [B1609](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.178 · 9051 | `` Fixed vim mode undo: `u` now steps through NORMAL/VISUAL-mode commands one at a time instead of merging commands in quick succession into a single undo step `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-176-088e0e9df4 [B1573](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.176 · 9064 | `` Fixed `/copy` and mouse-selection copy not reaching the system clipboard inside tmux over SSH, and tmux paste buffer not loading on versions older than 3.2 `` | 终端的超链接、粘贴缓冲区或复制协议的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-172-f6ff8fdac7 [B1539](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9126 | `` Fixed workflow validation rejecting scripts whose prompt strings or comments merely mention `Date.now()`/`Math.random()` `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-172-7777140fd3 [B1530](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.172 · 9117 | `` Fixed `/model` suggestions in the `claude agents` dispatch input rendering with a misleading slash prefix and showing models disabled for your org `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-169-0aeea2bc98 [B1500](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.169 · 9157 | `` Fixed agents view leaving a stale/garbled frame after navigating back from an agent on WSL in Windows Terminal `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-169-1cfad412a3 [B1497](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.169 · 9154 | `` Fixed footer hints (e.g. "esc to interrupt") not showing for users with a custom statusline `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-166-9e3f0fd959 [B1486](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.166 · 9205 | `` Fixed the cursor sticking at the end of the first line when typing a multiline prompt in the `claude agents` dispatch and reply inputs `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-166-d36d3a0cb1 [B1478](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.166 · 9196 | `` Fixed Shift+non-ASCII characters (e.g. Shift+ä → Ä) being dropped in terminals using the Kitty keyboard protocol (WezTerm, Ghostty, kitty) `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-163-f3202446b7 [B1460](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.163 · 9228 | `` Fixed keyboard input becoming permanently unresponsive after a paste operation whose end marker is dropped by the terminal `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-163-ea96895f90 [B1458](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.163 · 9226 | `` Fixed terminal misalignment and a multi-second hang when exiting the agent view by pressing Esc `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-162-cbb6fe4824 [B1431](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.162 · 9252 | `` Fixed `claude agents` cutting live status text (tool args, replies, prompts, exec output) at 60–120 columns on wide terminals; the status detail now uses the full terminal width `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-161-4e52fa378a [B1401](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.161 · 9275 | `` Fixed the `/effort` dialog, workflow animations, and prompt keyword shimmer not honoring the "Reduce motion" setting `` | 终端主题、动画与全屏偏好。桌面有独立主题入口，第二批核对 CLI 设置。 |  |
| CC-160-8a17fd8eba [B1389](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.160 · 9315 | `` Fixed vim mode `p` pasting on the line below instead of at the cursor when the register was yanked with `v$` `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-160-d0f0034af3 [B1383](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.160 · 9309 | `` Fixed valid `file:///C:/...` links being rewritten to a broken path on Windows terminals with hyperlink support `` | Windows Terminal 的快捷键编码、超链接或终端设置提示。桌面聊天使用 DOM 输入与链接；CLI 留第二批单验。 |  |
| CC-160-287715fd0c [B1382](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.160 · 9308 | `` Fixed CJK IME composition appearing at the bottom-left of the screen instead of at the input caret in the `claude agents` view `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-157-4f0a6887cf [B1355](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9353 | `` Fixed a rare duplicate line appearing in scrollback after the terminal UI redraws `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-157-3f9be7a50e [B1353](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9351 | `` Fixed literal markdown markers (backticks, asterisks) appearing in the in-progress message text in fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-157-3a3ae14f52 [B1348](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9346 | `` Fixed copy-on-select in `claude agents` not reaching the system clipboard inside tmux with `set-clipboard on` (regression in 2.1.153) `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-157-5be823d5c8 [B1345](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.157 · 9343 | `` Fixed `claude agents` pressing Esc not cancelling a slow "opening…", leaving the list unresponsive `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-154-94fd5162ee [B1330](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9413 | `` Fixed the task panel below the prompt showing a stray unselectable "main" row when only a workflow is running `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-154-093c8fd856 [B1324](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9407 | `` Fixed a phantom expand/click affordance on colored tool output: short ANSI-colored lines that fit on screen no longer show a "ctrl+o to expand" hint `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-154-9b51eec6cc [B1321](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9404 | `` Fixed a stray leading space on wrapped lines when the previous line ended exactly at the terminal width `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-154-d4b7f0096e [B1312](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.154 · 9395 | `` Fixed unreadable highlighted-row text in `claude agents` when the Claude Code theme doesn't match the terminal background `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-153-a52ab71002 [B1272](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9438 | `` Fixed `claude --help` rendering unwrapped output on terminals narrower than 92 columns `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-153-b48bfd9780 [B1271](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.153 · 9437 | `` Fixed malformed `file://` links in Claude's responses not being clickable in the terminal `` | 终端超链接与复制协议。桌面 Markdown 走独立渲染器，第二批校验链接或复制行为。 |  |
| CC-152-52e6fc3fcb [B1243](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.152 · 9481 | `` Fixed markdown table cell borders inheriting the color of inline code, wrapped continuation lines losing their style, and empty header cells showing a label in the narrow-terminal stacked layout `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-149-b1caf1090b [B1219](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.149 · 9523 | `` Fixed tapping the "Jump to bottom" pill in fullscreen mode not dismissing it immediately `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-147-6b49fce11f [B1169](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.147 · 9540 | `` Fixed `/help` rendering a broken tab header and showing only one command per page on small terminals when not in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-145-3d4929b45a [B1150](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.145 · 9577 | `` Fixed the spinner and elapsed-time display freezing until a keypress after the terminal was resized or refocused `` | 终端帧缓冲与重绘路径。桌面走 Chromium，第二批用 PTY 重放窗口和滚动变化。 |  |
| CC-144-a00182d775 [B1120](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.144 · 9620 | `` Fixed ghost characters at the left edge when switching panes in Agent View on Windows Terminal with CJK content `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-144-4cda68dde6 [B1119](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.144 · 9619 | `` Fixed on Windows, pressing ← in `claude agents` leaving the list unresponsive to keyboard input `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-143-9fc1246bd5 [B1065](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.143 · 9651 | `` Fixed right-click paste in `claude agents` on Windows Terminal and WSL `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-142-e2f74fa7e7 [B1046](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.142 · 9692 | `` Fixed `claude agents` deadlocking on Windows with network-drive working directories; Ctrl+C now works during startup `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-141-1648e60837 [B1025](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9759 | `` Fixed custom `voice:pushToTalk` keybindings and `"space": null` unbinds being silently ignored `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-141-035c0cda49 [B1004](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9738 | `` Fixed light-ansi theme using invisible white for diff context lines on light backgrounds — now uses black `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-141-a32afb9696 [B1003](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9737 | `` Fixed multi-line statusline output dropping or corrupting rows when any line exceeds terminal width `` | 自定义终端状态行与脚本输入。桌面没有同一渲染入口，第二批用脚本采样核验。 |  |
| CC-141-1888888839 [B997](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9731 | `` Fixed Ctrl+C not interrupting a running turn while in vim INSERT/VISUAL mode `` | Vim 模式下的按键和退出时机仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-140-34de9b1cdb [B971](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.140 · 9782 | `` Fixed native terminal cursor not staying at the input caret when the terminal loses focus `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-139-be935def98 [B956](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.139 · 9833 | `` Fixed keybindings using only the cmd/super/win modifier being flagged as unparseable `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-136-dc57ba819a [B903](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9895 | `` Fixed `/terminal-setup` only appearing in autocomplete on exact name match instead of partial prefixes `` | 终端快捷键和首次引导入口，第二批在临时终端配置下验收。 |  |
| CC-136-7c15539395 [B901](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9893 | `` Fixed keyboard shortcut hints not reflecting rebound keys from `keybindings.json` `` | 终端键位提示。第二批在默认和重绑环境检查显示与按键一致。 |  |
| CC-136-71fa8fd80d [B894](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9886 | `` Fixed wide markdown tables leaving a stale bordered render in terminal scrollback while streaming `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-136-74506f643c [B893](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9885 | `` Fixed "Jump to bottom" overlay leaving color artifacts on CJK characters in fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-136-f6dd3900ba [B880](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9872 | `` Fixed trailing whitespace in copied terminal output during streaming `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-136-67a4cfac19 [B875](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9867 | `` Fixed welcome banner ellipsis causing column overflow on CJK terminals `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-136-610f594b75 [B873](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9865 | `` Fixed Backspace and Ctrl+Backspace getting swapped after using Ctrl+G to open an external editor on terminals with persistent extended-key modes `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-136-dcf9ce8a37 [B872](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9864 | `` Fixed failed tool calls not being click-to-expand in fullscreen mode when their output was truncated `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-132-08a0f2eb5d [B829](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.132 · 9941 | `` Fixed slash command autocomplete popup being capped at ~3–5 visible commands instead of scaling with terminal height `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-132-cac7793a1f [B826](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.132 · 9938 | `` Fixed `/terminal-setup` showing a contradictory error in Windows Terminal — Shift+Enter is natively supported there `` | Windows Terminal 的快捷键编码、超链接或终端设置提示。桌面聊天使用 DOM 输入与链接；CLI 留第二批单验。 |  |
| CC-132-46227ac331 [B822](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.132 · 9934 | `` Fixed pasting dumping stray escape sequences into the prompt when focus events or mouse-tracking reports interleave with the bracketed paste `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-132-9be7ab0822 [B820](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.132 · 9932 | `` Fixed vim operators corrupting text containing decomposed (NFD) accented characters `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-132-217084ecf3 [B818](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.132 · 9930 | `` Fixed fullscreen mode showing a blank screen after laptop sleep/wake or Ctrl+Z/`fg` until the next keystroke or stream output `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-129-7d2bb374be [B800](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.129 · 9977 | `` Fixed bold headers with keycap/ZWJ/skin-tone emoji losing trailing characters in fullscreen mode `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-128-afefdf115b [B773](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10017 | `` Fixed terminal progress indicator (OSC 9;4) flickering off between tool calls — stays visible across the full turn `` | 原文依赖终端能力协商、OSC 链接、通知、进度或同步输出。Moss 桌面聊天走 React 的状态与链接组件。 |  |
| CC-128-fd333c34f7 [B772](第三十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10016 | `` Fixed vim mode: `Space` in NORMAL mode now moves the cursor right, matching standard vi/vim behavior `` | Vim 命令与选区、寄存器及重复编辑仅在终端启用 Vim 编辑模式时适用。Moss 桌面使用原生文本框；保留 CLI 专项验收。 |  |
| CC-128-f5e93087c9 [B766](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10010 | `` Fixed markdown link labels being lost on terminals without OSC 8 hyperlink support — links now render as `label (url)` instead of just the URL `` | 原文依赖终端能力协商、OSC 链接、通知、进度或同步输出。Moss 桌面聊天走 React 的状态与链接组件。 |  |
| CC-128-f14d78f222 [B761](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10005 | `` Fixed long URLs not being individually clickable on every wrapped row in fullscreen mode `` | 终端鼠标与链接，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-128-32b84146cf [B757](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10001 | `` Fixed stray "4;0;" desktop notification on every `/exit` in Kitty and other terminals that interpret OSC 9 as a notification `` | 原文依赖终端能力协商、OSC 链接、通知、进度或同步输出。Moss 桌面聊天走 React 的状态与链接组件。 |  |
| CC-128-94d0e2d4e7 [B756](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.128 · 10000 | `` Fixed focus mode briefly dimming the previous response when submitting a new prompt `` | 终端主题、动画与全屏偏好。桌面有独立主题入口，第二批核对 CLI 设置。 |  |
| CC-126-bf26a0d54a [B735](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.126 · 10051 | `` Fixed `Ctrl+L` clearing the prompt input — it now only forces a screen redraw, matching readline behavior `` | 终端 Ctrl+L 只重绘，取代行 436。第二批用 PTY 断言输入保留。 |  |
| CC-121-e14bc318e2 [B691](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.121 · 10125 | `` Fixed `/focus` showing "Unknown command" when the fullscreen renderer is off — now explains how to enable it `` | Moss -p 未识别 /focus。需先有聚焦显示模式，再核对切换、提示与快捷键。 |  |
| CC-121-6a72d1101c [B690](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.121 · 10124 | `` Fixed `/usage` dialog content being clipped when no-flicker mode is off `` | /usage 未注册。CLI 保留独立 cost 与 stats。合并面板、布局与复制待统一入口。 |  |
| CC-121-f164bfb452 [B683](第三十四批验收/验收记录.md) | 暂缓 | Win+Linux | 2.1.121 · 10117 | `` Fixed scrollback duplication when pressing Ctrl+L or triggering a redraw in non-fullscreen mode on tmux, GNOME Terminal, Windows Terminal, and Konsole `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-120-6e231c5f78 [B650](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.120 · 10148 | `` Fixed slash command picker jumping while typing, and improved highlight to only match contiguous substrings in blue `` | 终端候选行独立绘制。第二批检查补全内容、换行与高亮。 |  |
| CC-120-cbee861582 [B648](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.120 · 10146 | `` Fixed long selection menus clipping below the terminal in fullscreen mode — the focused option now stays on screen as you scroll `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-119-3a59080487 [B603](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.119 · 10176 | `` Fixed scrolling up in fullscreen mode snapping back to the bottom every time a tool finishes `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-119-4d558b5d72 [B601](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.119 · 10174 | `` Fixed multi-line paste losing newlines in terminals using kitty keyboard protocol sequences inside bracketed paste `` | 适用入口为终端的粘贴、键盘协议、原生光标或集成终端鼠标事件；桌面聊天直接接收浏览器事件。 |  |
| CC-116-5e9776bdfe [B514](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.116 · 10296 | `` Fixed modal search dialogs overflowing the screen at short terminal heights, hiding the search box and keyboard hints `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-116-9dd1522a95 [B512](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.116 · 10294 | `` Fixed Ctrl+Z hanging the terminal when Claude Code is launched via a wrapper process (e.g. `npx`, `bun run`) `` | 终端事件、辅助功能及复制输出。第二批按原文复测相应终端环境。 |  |
| CC-116-3d212a7f48 [B510](第三十四批验收/验收记录.md) | 暂缓 | Win+Mac | 2.1.116 · 10292 | `` Fixed Ctrl+- not triggering undo in terminals using the Kitty keyboard protocol (iTerm2, Ghostty, kitty, WezTerm, Windows Terminal) `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-116-ee430c07b1 [B509](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.116 · 10291 | `` Fixed Devanagari and other Indic scripts rendering with broken column alignment in the terminal UI `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-113-6561b25491 [B486](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.113 · 10339 | `` Fixed prompt cursor disappearing when `NO_COLOR` is set `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-113-ce44d90609 [B484](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.113 · 10337 | `` Fixed slash/@ completion menu not sitting flush against the prompt border in fullscreen mode `` | 终端对话框与列表，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-110-3e725fa22f [B404](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.110 · 10409 | `` Fixed high CPU usage in fullscreen when text is selected while a tool is running `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-105-eb4360cf09 [B361](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.105 · 10499 | `` Fixed washed-out 16-color palette when using Ghostty, Kitty, Alacritty, WezTerm, foot, rio, or Contour over SSH/mosh `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-105-75dbf2ded1 [B359](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.105 · 10497 | `` Fixed malformed keybinding entry values in `keybindings.json` being silently loaded instead of rejected with a clear error `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-105-03a77dd424 [B358](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.105 · 10496 | `` Fixed `/help` dropping the tab bar, Shortcuts heading, and footer at short terminal heights `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-105-b095e48ee0 [B355](第八十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.105 · 10493 | `` Fixed `/model` picker on AWS Bedrock in non-US regions persisting invalid `us.*` model IDs to `settings.json` when inference profile discovery is still in-flight `` | 托管平台的模型地区、可用性和选择。第二批复核，不改第三方自定义模型。 |  |
| CC-105-e854f41ebd [B344](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.105 · 10482 | `` Fixed alt+enter not inserting a newline in terminals using ESC-prefix alt encoding, and Ctrl+J not inserting a newline (regression in 2.1.100) `` | 终端按键、鼠标或转义序列。桌面采用 DOM 输入，第二批按原文复测 PTY 事件。 |  |
| CC-105-0717f8e4a0 [B341](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.105 · 10479 | `` Fixed leading whitespace getting copied when selecting multi-line assistant responses in fullscreen mode `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-101-6425c85f73 [B321](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.101 · 10545 | `` Fixed custom keybindings (`~/.claude/keybindings.json`) not loading on Bedrock, Vertex, and other third-party providers `` | 终端 keybindings.json 的解析与提示。第二批用临时键位文件检查警告与实际绑定。 |  |
| CC-97-0fbf8e838a [B226](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.97 · 10642 | `` Fixed custom status line not displaying in `NO_FLICKER` mode on terminals shorter than 24 rows `` | 终端状态与工具行，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-97-88efe28281 [B225](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.97 · 10641 | `` Fixed slow mouse-wheel scrolling in `NO_FLICKER` mode on Windows Terminal `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-97-1f2b1022cd [B222](第三十四批验收/验收记录.md) | 暂缓 | 共享 | 2.1.97 · 10638 | `` Fixed scroll rendering artifacts in `NO_FLICKER` mode when running inside zellij `` | CLI 终端仿真器、复用器或滚动缓冲区的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-97-ddde43321f [B221](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.97 至 2.1.98 · 10637, 10580 | `` Fixed copying wrapped URLs in fullscreen mode inserting spaces at line breaks `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-94-e74bae5539 [B188](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.94 · 10683 | `` Fixed native terminal cursor not tracking the selected tab in dialogs, so screen readers and magnifiers can follow tab navigation `` | 终端读屏和光标定位需用真实终端辅助技术验证。桌面使用 DOM 焦点，第二批单验。 |  |
| CC-94-48cbb1597f [B186](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.94 · 10681 | `` Fixed an alt-screen rendering bug where content height changes mid-scroll could leave compounding ghost lines `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-92-21bc43d016 [B161](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.92 · 10705 | `` Fixed misleading "esc to interrupt" hint appearing alongside "esc to clear" when a text selection exists in fullscreen mode during processing `` | 终端文本选区与复制，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-91-16712c4c17 [B142](第三十四批验收/验收记录.md) | 暂缓 | Win+Mac | 2.1.91 · 10723 | `` Fixed `cmd+delete` not deleting to start of line on iTerm2, kitty, WezTerm, Ghostty, and Windows Terminal `` | CLI 对终端控制字节、Meta 与 Kitty 键盘事件的解析的交互专项。桌面主会话使用 Electron 聊天区；保留在对应宿主验收。 |  |
| CC-90-3296a047d4 [B127](第七十批验收/验收记录.md) | 暂缓 | 共享 | 2.1.90 · 10743 | `` Fixed click-to-expand hover text being nearly invisible on light terminal themes `` | 终端列宽、换行与字符样式。桌面由 DOM 排版，第二批按原文对照窄屏或主题。 |  |
| CC-90-4f83e78f50 [B125](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.90 · 10741 | `` Fixed collapsed search/read summary badge appearing multiple times in fullscreen scrollback when a CLAUDE.md file auto-loads during a tool call `` | 终端滚动与窗口重绘，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-89-620e51caac [B98](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.89 · 10788 | `` Fixed Shift+Enter submitting instead of inserting a newline on Windows Terminal Preview 1.25 `` | Windows Terminal 的快捷键编码、超链接或终端设置提示。桌面聊天使用 DOM 输入与链接；CLI 留第二批单验。 |  |
| CC-89-04c9794e20 [B96](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.89 · 10786 | `` Fixed rendering artifacts on main-screen terminals after layout shifts `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-89-beb80aa320 [B94](第八十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.89 · 10784 | `` Fixed prompt briefly disappearing after submit when background messages arrived during processing `` | 提示区刷新、选择或状态文案。桌面独立渲染，第二批对照交互。 |  |
| CC-89-fce1eb0af6 [B92](第三十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.89 · 10782 | `` Fixed collapsed search/read group badges duplicating in terminal scrollback during heavy parallel tool use `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |

<a id="later-14"></a>
### 启动与其他运行时（55）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-345-815f59b86d [B9464](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.345 · 137 | `` Fixed OpenTelemetry's active time counting the time that a computer slept during a reply (anthropics/claude-code#109242) `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-335-76a2f76e3e [B8774](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.335 · 830 | `` Fixed `claude stop` and `claude rm` sometimes exiting with no output and no effect right after the background service died `` | 依赖未启用的后台会话服务。服务交接、锁和进程归属。 |  |
| CC-333-2660063599 [B8435](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1363 | `` Fixed a crash or freeze when a mod drew a `Code` block in a row beside long text or another `Code` block `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-333-a4759064c0 [B8397](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.333 · 1325 | `` Fixed messaging a running workflow agent starting a second copy of it outside the workflow `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-332-56f62f4557 [B8211](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1558 | `` Fixed OpenTelemetry reporting a failed `mcp_server_connection` event at each start for a built-in server that isn't turned on for the account `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-332-311724da18 [B8204](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.332 · 1550 | `` Fixed Code Mode sometimes waiting for minutes on a command that had already been stopped `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-331-d1afe7479f [B8048](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.331 · 1678 | `` Fixed Code Mode with `--bare` not telling Claude what its scripts can call `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-330-98a8d120ce [B7907](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1814 | `` Fixed `/context` undercounting system tools in Code Mode before Claude's first reply `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-330-b5811d68a6 [B7903](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.330 · 1810 | `` Fixed the built-in chart tool failing when Claude called it in Code Mode `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-cc4a40eddd [B7813](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1995 | `` Fixed arrow keys in the save-workflow form moving the selection in the workflow view behind it `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-329-65b450bed9 [B7807](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1989 | `` Fixed a Code Mode script's call with no argument failing with a missing-parameter error on tools that need none `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-329-0f2bc1977c [B7806](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.329 · 1988 | `` Fixed a Code Mode script's `let x;` keeping the value that an earlier script gave `x` `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-b76120d883 [B7682](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2141 | `` Fixed one malformed `OTEL_RESOURCE_ATTRIBUTES` entry dropping the variable's other labels from metric points, events, and spans. Now only that entry is left off `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-328-a42b17f46b [B7681](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2140 | `` Fixed a mod saved just after a turn began sometimes reloading mid-turn instead of at the turn's end `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-328-8e96e65333 [B7637](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2096 | `` Fixed Code Mode refusing scripts that use both a top-level `await` and a top-level `return` `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-034dd56a65 [B7636](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2095 | `` Fixed Code Mode refusing valid scripts that start with a `{` block `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-52ec823072 [B7635](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2094 | `` Fixed Code Mode scripts not being told when a failing command's long output was cut `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-328-94fc563eb4 [B7634](第二十五批验收/验收记录.md) | 暂缓 | 共享 | 2.1.328 · 2093 | `` Fixed Code Mode silently using `undefined` for top-level variables that an earlier failed script never set `` | 依赖 Code Mode 脚本运行器。官方对自配网关保留普通工具，Moss 当前也仅注册普通工具；待主功能迁移后验证本行分支。 |  |
| CC-323-56d2424185 [B6824](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 3052 | `` Fixed one malformed `OTEL_RESOURCE_ATTRIBUTES` entry dropping all of that variable's attributes from the OpenTelemetry resource; the others are now kept, and `/status` names the one left off `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-323-ad53779293 [B6740](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.323 · 2968 | `` Fixed mods being able to reword Claude Code's own confirmation questions `` | 依赖官方 hooks 模块注册事件。Moss 本地无法加载同一模块；待有对应运行器后核验本行行为。 |  |
| CC-321-b3dd5d6220 [B6620](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.321 · 3268 | `` Fixed Claude not being told when you stop or pause a running workflow, so it no longer says the workflow is still running `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-317-209e764069 [B6280](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.317 · 3581 | `` Fixed Claude deleting your most recently updated `/team-onboarding` guide when asked to delete one without naming which `` | Moss -p 未识别 /team-onboarding。生成指南与删除确认依赖同一入口。 |  |
| CC-304-f87e8b4e21 [B5771](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.304 · 4178 | `` Fixed a click on a mod's button being lost when buttons with the same label and no `key` were redrawn unchanged `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-304-8ec4f0ac47 [B5770](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.304 · 4177 | `` Fixed a failed mod reload removing the tools and commands of the version that stays loaded, and its messages being wrong or silent about whether the previous version is still loaded `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-300-40556f7ba2 [B5599](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.300 · 4379 | `` Fixed `claude --help` naming a removed tool in its description of `--restricted` `` | CLI 命令说明和建议。第二批对照帮助输出，确保示例可用、机器可读输出不变。 |  |
| CC-295-58d8355e62 [B5282](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4801 | `` Fixed a mod's hot reload missing a save made within a few milliseconds of its last reload, which left the mod on its old version until the next save `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-295-d627c38330 [B5244](第六十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.295 · 4763 | `` Fixed `/tui` exiting without a message, or with a raw system error, when Claude Code could not be started again `` | 终端渲染器切换，与桌面聊天分开。按原文在交互终端复测。 |  |
| CC-290-1b7a9929da [B4962](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5097 | `` Fixed a case where a user-installed mod could make an organization's guard skip its check; such a mod is now unloaded `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-290-c1bee4ba80 [B4955](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5090 | `` Fixed a mod's inline pane being redrawn without end when its tree changed height at every drawing `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-290-bbcf3b1f90 [B4951](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5086 | `` Fixed a mod's pane or band being redrawn without end when it followed its end over a tree that changed height at every drawing `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-290-bf29978dd4 [B4949](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.290 · 5084 | `` Fixed a mod being unloaded without a message when a refresh followed its failed reload; its failure line now says the version loaded before is unloaded `` | 依赖 Mods 模块加载、工作进程或重载。Moss 的本地入口未识别测试插件，先排入运行器的第二批。 |  |
| CC-289-17ea18fbbd [B4905](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5259 | `` Fixed a mod's band that fails to draw briefly telling the cards under it to step aside `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-289-d4c2c407b5 [B4903](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.289 · 5257 | `` Fixed a mod's `Client` that fails while drawn taking down everything the mod drew around it; it now fails alone and raises `ui.fault` `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-288-403cb2e517 [B4818](第二十七批验收/验收记录.md) | 暂缓 | 共享 | 2.1.288 · 5286 | `` Fixed a mod's button sometimes running a different button's action when pressed on a view drawn before Claude Code restarted `` | 依赖 Mods 界面事件与组件。Moss 桌面使用自己的插件面板和 App UI；先有模块加载与渲染接入，才能验收此项。 |  |
| CC-281-82ebab047b [B4182](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.281 · 6079 | `` Fixed /workflows moving the pointer to a different run, and `x` stopping it, when a new run started while the list was open `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-280-ad4af7c86c [B4011](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.280 · 6188 | `` Fixed `/workflows` briefly showing a one-row list before opening the only run `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-257-38b99d746d [B3096](第一百零九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.257 · 7293 | `` Fixed `policyHelper` `timeoutMs` and `refreshIntervalMs` values above the timer maximum (2147483647) causing failures or re-runs every millisecond; they are now clamped `` | policyHelper · 没有受管策略命令入口，计时上限和环境隔离需与该能力同时验收。 |  |
| CC-232-a12f1cd621 [B2550](第九十三批验收/验收记录.md) | 暂缓 | 共享 | 2.1.232 · 7959 | `` Fixed `/update` and `/tui` refusing to restart while work that survives the relaunch was running `` | /tui 未注册。终端更新重启交互缺入口，需验工作树和存活任务。 |  |
| CC-229-a6897e6937 [B2504](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.229 · 8002 | `` Fixed dynamic workflows inside CPU-limited containers using the host machine's core count instead of the container's CPU limit `` | 依赖 Workflow 运行的调度、状态或回执。Moss 当前无法发起同类脚本运行，待接入后逐项回归。 |  |
| CC-214-00ac0d6d49 [B2214](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.214 · 8373 | `` Fixed OTel log events emitted outside the turn's async context missing the interaction span's trace context `` | 后续评估。交互及工具追踪为空实现，涉及父子跨度与耗时。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-210-ac4e927c76 [B2072](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.210 · 8490 | `` Fixed background workers crash-looping when a client resets its connection to the background service `` | 依赖未启用的后台会话服务。会话工作进程重启与接管。 |  |
| CC-206-d093ddfc9e [B1979](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.206 · 8608 | `` Fixed left arrow not stepping back out of a phase or agent in the workflow detail view `` | 官方界面以脚本运行、阶段和子代理为数据源。待接入本地 Workflow 运行记录后，复用 Moss 桌面任务面板。 |  |
| CC-203-3914e8474d [B1915](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.203 · 8665 | `` Fixed the `claude agents` composer discarding your typed message when a slash command isn't available there `` | 依赖未启用的后台会话服务。派发面板输入、补全与草稿。 |  |
| CC-202-e1baca1a74 [B1891](第二十八批验收/验收记录.md) | 暂缓 | 共享 | 2.1.202 · 8699 | `` Fixed workflow scripts with unicode quote escapes in strings being corrupted before parsing; workflow parse errors now show the offending line instead of always blaming TypeScript `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-199-19933aa313 [B1847](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.199 · 8742 | `` Fixed `claude stop` being silently undone when it raced a background-agent respawn — the respawn now honors the stop `` | 依赖未启用的后台会话服务。移交期间避免遗失、误发或重复执行。 |  |
| CC-196-2838970fd9 [B1795](第五十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.196 · 8818 | `` Fixed `/deep-research` misreporting verifier failures as "all claims refuted" instead of `unverified` `` | Moss -p 未识别 /deep-research。研究流程缺少内置入口，后续核对触发、范围与验证失败。 |  |
| CC-195-04c3f9e648 [B1773](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.195 · 8838 | `` Fixed background jobs disappearing from `claude agents` or losing data when written by a newer Claude Code version `` | 依赖未启用的后台会话服务。重启后的上下文、版本及恢复定位。 |  |
| CC-187-ff70c058e9 [B1726](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.187 · 8907 | `` Fixed `claude --help` not listing the `--bg`/`--background` flag `` | 依赖未启用的后台会话服务。后台命令分派、参数与帮助。 |  |
| CC-186-58c0ae81aa [B1698](第六十二批验收/验收记录.md) | 暂缓 | 共享 | 2.1.186 · 8936 | `` Fixed background job status in `claude agents` showing a stale "needs input" message after replying `` | 依赖未启用的后台会话服务。后台列表状态、分组与通知。 |  |
| CC-161-fcbf8e723f [B1408](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.161 · 9282 | `` Fixed OpenTelemetry log events (`user_prompt`, `api_request`, `tool_result`, `tool_decision`) being silently dropped when emitted before telemetry initialization completed `` | 后续评估。事件字段与日志关联依赖事件采集。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-141-4d1b142835 [B987](第二十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.141 · 9721 | `` Fixed `claude agents` showing the agent-type list instead of the dashboard when launched through a wrapper that adds flags `` | 官方 agents 管理可附接的后台会话。Moss 同名命令列出 Agent 定义；接入该 CLI 协议后再核验本行。 |  |
| CC-139-01868c89cd [B957](第六十一批验收/验收记录.md) | 暂缓 | 共享 | 2.1.139 · 9834 | `` Fixed `claude_code.active_time.total` OpenTelemetry metric not being emitted in `--print` mode `` | 后续评估。计量、资源标签或 Prometheus 指标。Moss 暂无对应导出链路，启用前再评估。 |  |
| CC-136-05c5e9479d [B898](第七十六批验收/验收记录.md) | 暂缓 | 共享 | 2.1.136 · 9890 | `` Fixed mid-input slash command autocomplete not working after an initial slash command `` | 终端候选行独立绘制。第二批检查补全内容、换行与高亮。 |  |
| CC-113-fafd994ecc [B482](第九十三批验收/验收记录.md) | 暂缓 | Win | 2.1.113 · 10335 | `` Fixed `/insights` crashing with `EBUSY` on Windows `` | /insights 未注册。本地报告文件生成与打开需先提供报告入口，含 Windows 文件占用。 |  |
| CC-98-5e8efb33e3 [B278](第五十九批验收/验收记录.md) | 暂缓 | 共享 | 2.1.98 · 10608 | `` Fixed `CLAUDE_CODE_MAX_CONTEXT_TOKENS` to honor `DISABLE_COMPACT` when it is set. `` | 上下文窗口覆盖。桌面已有会话限额，CLI 配置不同。未检出 CLAUDE_CODE_MAX_CONTEXT_TOKENS  入口。 |  |

<a id="later-0"></a>
### MCP（1）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-296-2c90791dc6 [B5390](第一百二十批验收/验收记录.md) | 暂缓 | Win | 2.1.296 · 4699 | `` Windows: Fixed stdio MCP servers being force-killed at shutdown; stdin now closes first and the process tree is killed only if the server is still running after 300 ms `` | Windows 有强制终止分支，需真机验证关闭顺序。 |  |

<a id="later-1"></a>
### 会话与历史（14）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-333-15ce62355a [B8409](第五十六批验收/验收记录.md) | 暂缓 | Win | 2.1.333 · 1337 | `` Fixed the desktop app's Code tab looking idle after `/goal` in local, SSH and WSL sessions `` | Moss -p 未识别 /goal。待有目标状态后验收空闲开销和桌面运行标记。 |  |
| CC-333-6371a814dd [B8366](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.333 · 1293 | `` Fixed lines going missing from terminal scrollback outside fullscreen mode in long sessions, and above a tall permission prompt on Windows or with reduced motion `` | 复核入口为终端会话渲染器的屏幕缓冲、重绘或列宽计算。桌面聊天由 React 渲染；命令行终端行为列入第二批单验。 |  |
| CC-248-05711a1589 [B2957](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.248 · 7470 | `` Windows: Fixed the `claude agents` list not responding to the keyboard after detaching from a session, or when launched in a terminal tab left in win32-input-mode `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-246-264fd1eace [B2865](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.246 · 7560 | `` Fixed opening a just-started session in `claude agents` while its worker was still booting (common on Windows) stopping it with "was stopped while the respawn was in flight" `` | 本项依赖官方后台会话服务与派发命令。Moss 桌面自行管理本地会话；接入该 CLI 后台入口时再核验。 |  |
| CC-221-a0619c07ca [B2354](第八十七批验收/验收记录.md) | 暂缓 | Win | 2.1.221 · 8164 | `` Fixed Bedrock authentication with AWS SSO named profiles failing in desktop-managed sessions on Windows machines that set a stray `HOME` environment variable `` | 专用 AWS 客户端的凭据或区域流程。第二批按 SDK 配置核验。 |  |
| CC-176-47de4ae0bf [B1583](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.176 · 9074 | `` Fixed background sessions to neutralize Windows network paths in persisted state before respawn `` | 依赖未启用的后台会话服务。工作进程的提供方、凭据与选项传递。 |  |
| CC-160-2249293eb9 [B1379](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.160 · 9305 | `` Fixed Esc, arrow keys, and typing becoming unresponsive on Windows when attached to a background session or in the agent view while the host is under heavy CPU load `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-160-0baef8ca5f [B1376](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.160 · 9302 | `` Fixed an issue on Windows where the directory a background session was started in could not be deleted after `claude rm` until the background daemon exited `` | 依赖未启用的后台会话服务。服务启动、冷启动及目录访问。 |  |
| CC-153-de4b46e5d3 [B1281](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.153 · 9447 | `` Fixed the IME candidate window appearing at the bottom of the screen instead of next to the input caret in attached background sessions on Windows `` | 依赖未启用的后台会话服务。后台列表的焦点、导航和渲染。 |  |
| CC-147-04a9bf9570 [B1185](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.147 · 9556 | `` Fixed stale and doubled rows in the agent view list on Windows when background session results contain wide (CJK) characters `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-147-6901b65027 [B1178](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.147 · 9549 | `` Fixed full-screen strobing in attached background sessions on Windows Terminal while Claude is streaming `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-144-27a388abf5 [B1117](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.144 · 9617 | `` Fixed scrolling in attached background sessions on Windows — PgUp/PgDn, mouse wheel, and Ctrl+O transcript navigation now work `` | 依赖未启用的后台会话服务。附着终端、日志及键鼠状态。 |  |
| CC-143-7b9e40dc26 [B1074](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.143 · 9660 | `` Fixed stale-fragment rendering when scrolling in attached background sessions on Windows Terminal `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-132-1f7b8e992b [B832](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.132 · 9944 | `` Fixed dead keyboard input on Windows after re-opening a background session from `claude agents` `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |

<a id="later-2"></a>
### 任务与子代理（5）

| 编号与依据 | 状态 | 环境 | 版本 · 原文行 | 官方症状 | 原注与已有证据 | 负责人 · 结论 · 提交 · 验收 |
|---|---|---|---|---|---|---|
| CC-296-c8e7239c0a [B5385](第二十八批验收/验收记录.md) | 暂缓 | Win | 2.1.296 · 4694 | `` Fixed the Workflow tool refusing script files with CRLF line endings, such as files checked out on Windows `` | 依赖 Workflow 脚本解释器与校验。Moss 本地工具列表无此工具，需在接入解释器后验证该分支。 |  |
| CC-286-5d4e9fab3f [B4687](第六十二批验收/验收记录.md) | 暂缓 | Win | 2.1.286 · 5533 | `` Windows: Fixed `claude --bg` and the agents view refusing a folder that `claude` already trusts when its trust record was saved with different letter case `` | 依赖未启用的后台会话服务。作业启动与唤醒时的信任和权限。 |  |
| CC-183-503b91a658 [B1669](第三十七批验收/验收记录.md) | 暂缓 | Win | 2.1.183 · 8965 | `` Fixed fullscreen TUI corruption (statusline mid-screen, duplicated spinner rows, merged text) in Windows Terminal under heavy nested-subagent load `` | 复核入口为 Windows Terminal 或 WSL 终端的滚动、输入重绘或附着会话；Moss 桌面聊天使用浏览器滚动和输入组件。 |  |
| CC-176-e7904f57c7 [B1581](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.176 · 9072 | `` Fixed the agents view input showing no text cursor on Windows `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |
| CC-143-9786c96e2a [B1086](第二十九批验收/验收记录.md) | 暂缓 | Win | 2.1.143 · 9672 | `` Fixed: on Windows, pressing ← in `claude agents` while a response was streaming could leave the agents list unresponsive to all input `` | 此项涉及后台会话终端面板、附接或按键。Moss 桌面用 Electron 会话列表；CLI 尚无该终端界面，排入第二批。 |  |

<a id="win-review"></a>
## Windows 验证记录

原清单来自 c9e73495，验证基线为 3f9365eb，最终修复为 8c8ee68a。按 CC 编号核对 290 项，行号均与第 343 批一致。61 项同时属于上面的两组工作单，另 229 项只留存证据。此处的链接指向主修行，历史记录不派工。

原生场景 8 项、定向回归 26 项、前轮实测或专项回归 30 项。部分验证 13 项，未直接验证 3 项，仅列关联文件 210 项。按断言复用已有结果。部分、跳过、仅列文件均不得标作 Windows 全项通过。

数字对应下方的[用例附录](#win-tests)。原清单引用的以下材料未随 c9e73495 提交，保留相对位置供找回。标注“见场景记录”的事项目前可核对原清单摘要。

- `Windows原生验收/290项复核/验收记录.md`
- `Windows原生验收/扩展验收/验收记录.md`
- `Windows原生验收/290项复核/测试回放.json`
- `Windows原生验收/290项复核/官方对照与PDF回放.json`

### 本轮原生场景（8 条）

| 工作簿 | CC 编号 | 主修或历史状态 | 已核对内容或缺口 | 回放索引 |
|---|---|---|---|---|
| <a id="win2256"></a>B2256 | CC-216-2a1e917cc2 | 行为变更 · 已迁移 | 开发者模式实测硬链接、符号链接、桌面撤销及外部文件保护。 | 74 |
| <a id="win3455"></a>B3455 | CC-268-dd7a7d5948 | Fix / Bug · 已迁移 | 五组官方对照一致。Windows 绝对路径规则不会由链接自动扩大到真实路径。 | 88 |
| <a id="win3639"></a>B3639 | CC-271-2bd4e67264 | Fix / Bug · 已迁移 | 真实 ConPTY 从 B 切回 A，只有 A 读过的文件可编辑，B 及未读文件均被拒绝。 | 见场景记录 |
| <a id="win4121"></a>B4121 | CC-281-c33c3e7ab8 | Fix / Bug · 已迁移 | Poppler 25.11.0 真实渲染，首图生成后中断，未完成目录已清理。 | 12 |
| <a id="win5574"></a>B5574 | CC-299-7ad89ace48 | 行为变更 · 已迁移 | Windows ConPTY 退出提示含对应的 --resume 会话 ID。 | 见场景记录 |
| <a id="win7669"></a>B7669 | CC-328-922fd7f3f7 | Fix / Bug · 已迁移 | ConPTY 空文件名提示 File name is required，修正后 win290.txt 落盘。 | 见场景记录 |
| <a id="win8643"></a>B8643 | CC-334-e985ac4eeb | [macOS](<Claude Code 迁移台账-macOS.md#b8643>) | --continue 跳过更新的纯元数据会话，真实 I/O 失败待验。 | 见场景记录 |
| <a id="win8814"></a>B8814 | CC-335-14eeba51f2 | [macOS](<Claude Code 迁移台账-macOS.md#b8814>) | 实测空终端留下 mode 记录，修复 --continue 后与官方一样恢复更早的有效会话。 | 见场景记录 |

### 本轮定向回归（26 条）

| 工作簿 | CC 编号 | 主修或历史状态 | 已核对内容或缺口 | 回放索引 |
|---|---|---|---|---|
| <a id="win10"></a>B10 | CC-299-aea527fc76 | Fix / Bug · 已迁移 | UTF-16LE 和 BOM 写回字节回归通过。 | 5、6 |
| <a id="win31"></a>B31 | CC-296-45490b1f74 | Fix / Bug · 已迁移 | 非 UTF-8 文本编码写回测试通过。 | 6 |
| <a id="win43"></a>B43 | CC-333-42f746498f | Fix / Bug · 已迁移 | 奇数长度 UTF-16LE 写回回归通过。 | 6 |
| <a id="win124"></a>B124 | CC-90-4e6b63f87d | Fix / Bug · 已迁移 | 同步钩子退出码 2 阻断，JSON 允许不覆盖拒绝。 | 1 |
| <a id="win270"></a>B270 | CC-98-18e391f911 | Fix / Bug · 已迁移 | 新用例覆盖过期工作树和未跟踪草稿。 | 0 |
| <a id="win777"></a>B777 | CC-128-01771caec6 | Fix / Bug · 已迁移 | Git Bash 实测中文、空格、空参数、引号、换行等参数边界。 | 47 |
| <a id="win2028"></a>B2028 | CC-208-fd633dc3e3 | Fix / Bug · 已迁移 | CRLF 和空白行输入回归通过。 | 69 |
| <a id="win2192"></a>B2192 | CC-214-49769c55c2 | Fix / Bug · 已迁移 | 管道排空等待按未确认字节计算的测试通过。 | 68 |
| <a id="win2213"></a>B2213 | CC-214-1a21af4233 | Fix / Bug · 已迁移 | 退出码 2 且 JSON 无效时仍阻断。 | 1 |
| <a id="win2768"></a>B2768 | CC-239-1891e1b3c1 | Fix / Bug · 已迁移 | 目录失效回退到项目或主目录，Git Bash 使用 pwd -PW 对照，阻断仍有效。 | 1 |
| <a id="win2967"></a>B2967 | CC-248-58f950b315 | Fix / Bug · 已迁移 | 钩子错误 JSON 与普通日志的区分测试通过。 | 1 |
| <a id="win3994"></a>B3994 | CC-280-7ff5796f67 | Fix / Bug · 已迁移 | 真实文件和目录链接安全提示断言通过。 | 96 |
| <a id="win4201"></a>B4201 | CC-281-83e922d9b7 | 改进 · 已迁移 | 独立配置和临时目录后，启动文件及链接受保护，普通文件可编辑。 | 102 |
| <a id="win4952"></a>B4952 | CC-290-11174a906c | Fix / Bug · 已迁移 | 开发者模式下图片链接替换和越界检查均已通过。 | 110、3、20 |
| <a id="win5033"></a>B5033 | CC-290-7feb629190 | Fix / Bug · 已迁移 | 真实文件链接与配置目标均执行专用保护。 | 96 |
| <a id="win5292"></a>B5292 | CC-295-117a1c5fc8 | Fix / Bug · 已迁移 | 异步钩子单行和多行 JSON 均只交付一次。 | 1 |
| <a id="win5609"></a>B5609 | CC-300-af075a2e28 | Fix / Bug · 已迁移 | 恢复截断历史后保留原字节，桌面重试回执分行。 | 27 |
| <a id="win6134"></a>B6134 | CC-314-a33a957ab6 | Fix / Bug · 已迁移 | Monitor 遵守 Bash 拒绝和询问，忽略 Bash 自动放行和改写。 | 1 |
| <a id="win6350"></a>B6350 | CC-318-7b61dcb130 | Fix / Bug · 已迁移 | 空闲退出时已删会话不被重建，其他会话可解析。 | 27 |
| <a id="win6482"></a>B6482 | CC-319-c8489d5ee5 | Fix / Bug · 已迁移 | 目录联接点改指时跳过外部文件，解除后可恢复原文件。 | 74 |
| <a id="win6787"></a>B6787 | CC-323-39720db899 | Fix / Bug · 已迁移 | 调试日志普通 latest 文件保留，链接刷新回归通过。 | 125 |
| <a id="win6834"></a>B6834 | CC-323-3116dacfb3 | Fix / Bug · 已迁移 | 受限模型回退与提示的单测通过，未向真实付费模型发送请求。 | 2 |
| <a id="win8338"></a>B8338 | CC-333-78f507063d | Fix / Bug · 已迁移 | Windows 输出排空时间上限的回归通过。 | 68 |
| <a id="win8804"></a>B8804 | CC-335-03dcf70080 | [Windows](#b8804) | 真实 Git 复查新文件、新提交与暂存区。终端确认窗口未单独验证。 | 0 |
| <a id="win9176"></a>B9176 | CC-339-98b7590029 | [Windows](#b9176) | 真实 Git 清理前复查，其他工作流分支沿用台账边界。 | 0 |
| <a id="win9441"></a>B9441 | CC-345-132b7760db | [Windows](#b9441) | 异步 exit 2 保留 stderr，未补齐全部交互终端显示分支。 | 1 |

### 前轮实测或专项回归（30 条）

| 工作簿 | CC 编号 | 主修或历史状态 | 已核对内容或缺口 | 回放索引 |
|---|---|---|---|---|
| <a id="win91"></a>B91 | CC-89-f3bbd6494c | Fix / Bug · 已迁移 | 上轮 HOME 路径与复合命令的钩子匹配通过。 | 22 |
| <a id="win288"></a>B288 | CC-101-fd46f556a6 | 改进 · 已迁移 | 前轮同名标题列出两个候选并退出 1。 | 见场景记录 |
| <a id="win376"></a>B376 | CC-108-0cce0e56cc | Fix / Bug · 已迁移 | 上轮 Git Bash 环境脚本尾注释及 CRLF 用例通过。 | 40 |
| <a id="win381"></a>B381 | CC-108-05ef441574 | [Windows](#b381) | 前轮本地不存在的会话 ID 退出 1，未涉及远端。 | 见场景记录 |
| <a id="win414"></a>B414 | CC-110-4cc2d86258 | Fix / Bug · 已迁移 | 前轮真实 CLI 缺失文件返回一次失败及前置上下文。 | 见场景记录 |
| <a id="win505"></a>B505 | CC-116-3286900865 | 行为变更 · 已迁移 | 前轮主 Agent 真实 CLI 三种钩子各一次。 | 见场景记录 |
| <a id="win678"></a>B678 | CC-121-e7fe1bf515 | Fix / Bug · 已迁移 | 上轮 Git Bash 启动目录丢失后恢复，首次命令未执行。 | 40 |
| <a id="win816"></a>B816 | CC-132-d0484c97b7 | [macOS](<Claude Code 迁移台账-macOS.md#b816>) | 前轮重载孤立代理字符成功，未重放截断源。 | 见场景记录 |
| <a id="win834"></a>B834 | CC-132-ea90925b0d | [macOS](<Claude Code 迁移台账-macOS.md#b834>) | MCP 工具发现超时、保留旧目录等回归通过。 | 48 |
| <a id="win917"></a>B917 | CC-139-36e5038487 | 行为变更 · 部分覆盖 | 前轮 stdio 子进程收到正确中文项目路径。 | 见场景记录 |
| <a id="win948"></a>B948 | CC-139-4350fbf65c | [Windows](#b948) | 前轮盘符和中文路径内容、计数正确。 | 见场景记录 |
| <a id="win1115"></a>B1115 | CC-144-8759925f85 | Fix / Bug · 已迁移 | 前轮 CLI 项目配置错误位置和原因正确。 | 见场景记录 |
| <a id="win1519"></a>B1519 | CC-170-5245b00530 | [Windows](#b1519) | 前轮模拟编辑器环境三轮落盘，未运行实际插件。 | 见场景记录 |
| <a id="win1746"></a>B1746 | CC-191-60436edfde | 改进 · 部分覆盖 | 目录分页失败重试回归通过，未覆盖所有资源列表。 | 48 |
| <a id="win2135"></a>B2135 | CC-212-3f379ade6d | Fix / Bug · 已迁移 | 前轮沙箱外实际父子进程均退出，未强制终止整个 CLI。 | 0 |
| <a id="win2262"></a>B2262 | CC-217-4ac38798c6 | 新功能 · 部分覆盖 | 关联桌面历史测试通过，未逐个验证所有外部编辑器状态。 | 27、75、76 |
| <a id="win3847"></a>B3847 | CC-275-90189ead02 | [macOS](<Claude Code 迁移台账-macOS.md#b3847>) | 前轮缺正文附件会话按 ID 恢复通过，预览和后台待验。 | 见场景记录 |
| <a id="win4508"></a>B4508 | CC-285-35bb470c80 | [macOS](<Claude Code 迁移台账-macOS.md#b4508>) | 前轮移除不存在的 MCP 时已清理 ESC。 | 见场景记录 |
| <a id="win4550"></a>B4550 | CC-285-fed612a24c | Fix / Bug · 已迁移 | 前轮本地服务列表显示 WebSocket 地址和拒连状态。 | 见场景记录 |
| <a id="win4551"></a>B4551 | CC-285-685191c1eb | Fix / Bug · 已迁移 | 前轮省略类型的 stdio 命令和参数正常。 | 见场景记录 |
| <a id="win5443"></a>B5443 | CC-299-deaedb3a33 | [macOS](<Claude Code 迁移台账-macOS.md#b5443>) | 前轮空配置不报错，未覆盖 doctor。 | 见场景记录 |
| <a id="win6003"></a>B6003 | CC-311-1861b3ee68 | [macOS](<Claude Code 迁移台账-macOS.md#b6003>) | 前轮 CLI 移除显示实际项目键，终端菜单未单测。 | 见场景记录 |
| <a id="win6286"></a>B6286 | CC-317-a2e6b0803b | Fix / Bug · 已迁移 | 前轮 stdio 空令牌移除并保留非空测试值。 | 见场景记录 |
| <a id="win6937"></a>B6937 | CC-325-3dc5f20915 | Fix / Bug · 已迁移 | 上轮 Git Bash 当前目录丢失后没有在启动目录重放命令。 | 40 |
| <a id="win7885"></a>B7885 | CC-330-59466de4d3 | Fix / Bug · 已迁移 | 前轮实测 3 个和 5 个独立进程同时更新设置，所有规则保留，未走完整 SDK 审批。 a2a07736 补充 Windows 锁目录短暂 EPERM 重试，五轮并发及桌面保存通过。[补验](Windows验收/CC-330-59466de4d3/验收记录.md) | 97 |
| <a id="win7913"></a>B7913 | CC-330-b4998236b4 | Fix / Bug · 已迁移 | 上轮真实 CLI 首次加载 FIRST，续接后读到 SECOND。 | 73 |
| <a id="win8593"></a>B8593 | CC-334-48ec1abc09 | Fix / Bug · 已迁移 | 上轮带冒号的中文标题按原会话 ID 续接成功。 | 136 |
| <a id="win8784"></a>B8784 | CC-335-6859470e4c | [macOS](<Claude Code 迁移台账-macOS.md#b8784>) | 前轮含零宽连接符中文标题恢复成功。 | 见场景记录 |
| <a id="win9348"></a>B9348 | CC-341-be9a0e5480 | [macOS](<Claude Code 迁移台账-macOS.md#b9348>) | 前轮三轮 ID 续接完整，本轮另测空记录回退。 | 见场景记录 |
| <a id="win9563"></a>B9563 | CC-346-86d2d025e5 | 行为变更 · 已迁移 | 前轮 MCP get 的 TOKEN 被遮盖，普通变量保留。 | 54 |

### 部分验证，仍有缺口（13 条）

| 工作簿 | CC 编号 | 主修或历史状态 | 已核对内容或缺口 | 回放索引 |
|---|---|---|---|---|
| <a id="win81"></a>B81 | CC-89-8bef99c59c | [macOS](<Claude Code 迁移台账-macOS.md#b81>) | 前轮按 ID 恢复普通和 70 KB 输入，延迟标记仍缺。 | 见场景记录 |
| <a id="win985"></a>B985 | CC-141-89b7b70c35 | [macOS](<Claude Code 迁移台账-macOS.md#b985>) | 前轮本地模型切换通过，未验证外部提供商专属选模。 | 见场景记录 |
| <a id="win1116"></a>B1116 | CC-144-bea1d5a73b | [macOS](<Claude Code 迁移台账-macOS.md#b1116>) | 前轮桌面本地网关模型切换后回顾请求通过。 | 见场景记录 |
| <a id="win1426"></a>B1426 | CC-162-51bfb39e5c | [Windows](#b1426) | 搜索结果读取拒绝过滤回归已跑，更多 Windows 反向场景未确认。 | 15 |
| <a id="win1632"></a>B1632 | CC-181-548e8afe39 | Fix / Bug · 已迁移 | 短写恢复和并发替换回归通过，真实网络盘不可用。 | 62 |
| <a id="win2730"></a>B2730 | CC-238-a7b2de7504 | 行为变更 · 部分覆盖 | 辅助程序权限关联回归，未覆盖全部来源。 | 见场景记录 |
| <a id="win3195"></a>B3195 | CC-259-fc4431d215 | [macOS](<Claude Code 迁移台账-macOS.md#b3195>) | 前轮 stdio 断开显示失败，列举中途断开待验。 | 见场景记录 |
| <a id="win3850"></a>B3850 | CC-275-e24ebd94d2 | [Windows](#b3850) | 搜索回归已跑，超 20 MB 文件建议未独立回放。 | 见场景记录 |
| <a id="win4392"></a>B4392 | CC-283-4daab5bad2 | 其他 · 部分覆盖 | 技能关联回归，全部保留名入口未逐个复测。 | 见场景记录 |
| <a id="win4772"></a>B4772 | CC-287-5dfcd2fb30 | 改进 · 部分覆盖 | 前轮输出阈值与存储通过，内存峰值未量化。 | 见场景记录 |
| <a id="win5723"></a>B5723 | CC-302-3c2afc7a8f | [Windows](#b5723) | 图片相关回归已跑，特殊设备路径未全部验证。 | 见场景记录 |
| <a id="win6555"></a>B6555 | CC-321-3b1b0b4258 | Fix / Bug · 已迁移 | 本地 NotebookEdit 测试通过，UNC、WSL 无实测环境。 | 121 |
| <a id="win8038"></a>B8038 | CC-331-4b7376bc29 | [macOS](<Claude Code 迁移台账-macOS.md#b8038>) | 关联撤销测试通过，持续只读的真实分支未覆盖。 | 见场景记录 |

### 未直接验证（3 条）

| 工作簿 | CC 编号 | 主修或历史状态 | 已核对内容或缺口 | 回放索引 |
|---|---|---|---|---|
| <a id="win2039"></a>B2039 | CC-208-8862b7f751 | [macOS](<Claude Code 迁移台账-macOS.md#b2039>) | 未做长会话堆内存测量。 | 见场景记录 |
| <a id="win7625"></a>B7625 | CC-328-a114945f90 | [Windows](#b7625) | 持续限流与重启组合未直接复现。 | 见场景记录 |
| <a id="win8154"></a>B8154 | CC-332-367f631359 | Fix / Bug · 已迁移 | 两条 FIFO 测试均跳过。 | 132 |

### 仅列关联文件，未逐条判定（210 条）

本节摘要仅为旧台账 I 列原有记录。Windows 尚未逐条判定。

| 工作簿 | CC 编号 | 主修或历史状态 | 旧台账原注 | 回放索引 |
|---|---|---|---|---|
| <a id="win7"></a>B7 | CC-208-c8471af193 | Fix / Bug · 已迁移 | Read 空文件、Grep 无效正则及分页总数、Glob 空字符均已核验。Moss 的 -o 计数单列于报告。 | 3、4 |
| <a id="win13"></a>B13 | CC-332-711d366a5d | Fix / Bug · 已迁移 | TaskGet 过滤已完成阻塞项。删除与更新共用任务锁，最高 ID 在列表锁内复核，并保留关联任务的并发编辑。 | 7、8 |
| <a id="win20"></a>B20 | CC-119-4015aad326 | Fix / Bug · 已迁移 | TaskList 按数字编号排序。已比对空列表、12 项、完成与删除后的结果。 | 9 |
| <a id="win21"></a>B21 | CC-208-df5a782c2c | Fix / Bug · 已迁移 | Edit 接受可安全完成的局部替换。桌面和官方回执已对照。 | 10 |
| <a id="win27"></a>B27 | CC-295-067eeaebd1 | Fix / Bug · 已迁移 | Bash 描述字段别名。桌面和官方回执已对照。 | 11 |
| <a id="win28"></a>B28 | CC-295-da17dfe3e7 | Fix / Bug · 已迁移 | Read 将空白页码作为省略处理。 | 12 |
| <a id="win29"></a>B29 | CC-295-d7dfc3f25a | 改进 · 已迁移 | 接受可确定的 -l、-c、-r 并告诉模型规范写法。冲突、无效值和额外未知参数继续报错。 | 13 |
| <a id="win32"></a>B32 | CC-301-d8509c5cf2 | Fix / Bug · 已迁移 | Read 拒绝把四类二进制文件当文本。桌面和官方回执已对照。 | 14 |
| <a id="win34"></a>B34 | CC-327-7f0f1e7a7d | Fix / Bug · 已迁移 | Grep 分页按文件路径稳定排序。桌面和官方回执已对照。 | 15 |
| <a id="win37"></a>B37 | CC-327-1d256cd2d3 | Fix / Bug · 已迁移 | Read 超限时报告实际文件大小。桌面和官方回执已对照。 | 16 |
| <a id="win46"></a>B46 | CC-334-a4222866f7 | Fix / Bug · 已迁移 | Bash 正确解释带环境赋值的命令退出码。桌面和官方回执已对照。 | 17 |
| <a id="win47"></a>B47 | CC-334-5ce514f4af | Fix / Bug · 已迁移 | 搜索文件过滤条件。桌面和官方回执已对照。 | 15、18 |
| <a id="win53"></a>B53 | CC-336-3fbadadf1c | Fix / Bug · 已迁移 | Stop 结束被立即发送转入后台的命令。 | 19 |
| <a id="win59"></a>B59 | CC-346-c9bdc95d55 | Fix / Bug · 已迁移 | 局部引用后的写回保留外部修改。 | 20 |
| <a id="win60"></a>B60 | CC-346-50b1cb80e0 | Fix / Bug · 已迁移 | 桌面选择文件的真实路径随消息发送。 | 21 |
| <a id="win61"></a>B61 | CC-346-76673d70ee | Fix / Bug · 已迁移 | 本地搜索匹配 CRLF 行尾。 | 15 |
| <a id="win62"></a>B62 | CC-346-cc75f2e1aa | Fix / Bug · 已迁移 | 桌面分段读取大 Notebook。 | 3 |
| <a id="win107"></a>B107 | CC-89-db7b7a226e | 行为变更 · 部分覆盖 | 已核实 additionalContext 的 10000 字符边界与 2000 字符预览。systemMessage 等来源未全覆盖。 | 23 |
| <a id="win108"></a>B108 | CC-89-015900646e | 行为变更 · 已迁移 | 拒绝 0，未配置无错且永久保留。明确设置正整数时按天清理，临时会话仍不落盘。 | 24、25 |
| <a id="win138"></a>B138 | CC-91-7286d856aa | 新功能 · 部分覆盖 | 技能和自定义命令已按策略禁用内联 Shell。补验桌面 Skill 开关两组，独立 Claude 插件命令未验。 | 26 |
| <a id="win141"></a>B141 | CC-91-2a879e2736 | Fix / Bug · 已迁移 | 父记录缺失时按官方五秒窗口找回最近的同链前文；大文件先保留候选。桌面实际请求与 CLI 顺序通过。 | 27 |
| <a id="win206"></a>B206 | CC-97-996a27733e | Fix / Bug · 已迁移 | CLI、SDK 和桌面同步增删目录，等待模型时撤权也生效。拒绝规则优先。独立子代理未实测。 | 28 |
| <a id="win210"></a>B210 | CC-97-a9c0bc5672 | Fix / Bug · 已迁移 | 短 Retry-After 保留指数退避。回环网关与桌面限流重试后可恢复。 | 29 |
| <a id="win256"></a>B256 | CC-98-791a289a87 | Fix / Bug · 已迁移 | Bash 前缀和通配符兼容空格与制表符。精确允许保留原文。 | 30 |
| <a id="win257"></a>B257 | CC-98-146649b45c | Fix / Bug · 已迁移 | 管道拒绝优先。桌面全部执行权限仍遵守拒绝，其余非交互操作自动批准。 | 31、32 |
| <a id="win260"></a>B260 | CC-98-9533c648b4 | Fix / Bug · 已迁移 | 文件名按扩展名解析，支持绝对路径和 ~，缺少的父目录可创建。CLI、桌面会话终端核对五种路径。 | 33 |
| <a id="win289"></a>B289 | CC-101-86cd147620 | 改进 · 已迁移 | 忽略普通未知事件时同文件的模型及已知 hook 继续生效，修改无关设置会保留原事件。三种来源和真实 Electron 的 hook 回执均通过。 | 34 |
| <a id="win297"></a>B297 | CC-101-e7dcf1fde5 | [macOS](<Claude Code 迁移台账-macOS.md#b297>) | 普通本地会话的分支时间倒序、同时间、旁支结尾与大文件已核验。含保留片段的压缩或带显式回退检查点的分支选择仍需核对。 | 27 |
| <a id="win298"></a>B298 | CC-101-a9c9fed0c2 | Fix / Bug · 已迁移 | 时间回退仅接受相同 isSidechain 的消息；2.1.91 会串入旁支，2.1.101、2.1.346 和修复后的 Moss 均保留主对话。 | 27 |
| <a id="win300"></a>B300 | CC-101-a3345b516b | Fix / Bug · 已迁移 | 306 秒才返回响应头的本地模型可在 Node CLI、Bun 和 macOS 桌面完成回答。短超时仍会终止。 | 35 |
| <a id="win301"></a>B301 | CC-101-46fb0e5dab | Fix / Bug · 已迁移 | 钩子要求询问时，Bash 显式拒绝优先。桌面无弹窗，授权服务零调用。 | 36 |
| <a id="win311"></a>B311 | CC-101-87a66be2b6 | Fix / Bug · 已迁移 | 内置程序无法启动时回退系统 rg，桌面连续搜索通过。 | 37 |
| <a id="win327"></a>B327 | CC-105-732a1359f4 | 新功能 · 已迁移 | PreCompact 退出 2 或返回 block 时保留拒绝原因且不发送摘要请求。退出 1 和成功仍可压缩。 | 38 |
| <a id="win336"></a>B336 | CC-105-dd7b335013 | 改进 · 已迁移 | 正文转换时剔除样式、脚本、noscript 和 iframe。已比对模型实际收到的文本。 | 39 |
| <a id="win383"></a>B383 | CC-108-786aa7ca37 | Fix / Bug · 已迁移 | 自引用和两条消息组成的环都能找回前文；普通本地会话的环位于文件末尾也通过。超过五秒仍提示历史不完整。 | 27 |
| <a id="win384"></a>B384 | CC-108-68ec9fa73c | Fix / Bug · 已迁移 | 队列按文件记录失败并继续处理。三种错误日志与并发会话写入验证通过。 | 27 |
| <a id="win409"></a>B409 | CC-110-243fc56b54 | [macOS](<Claude Code 迁移台账-macOS.md#b409>) | 主记录过期后下轮清理旧子代理，未知文件和工作流另查。 | 25 |
| <a id="win413"></a>B413 | CC-110-74829d94a6 | Fix / Bug · 已迁移 | SDK 拦截改写后的禁写路径。仅明确开放且未禁用时可切换绕过模式。 | 41 |
| <a id="win522"></a>B522 | CC-117-4c17fc70a3 | 行为变更 · 已迁移 | 主 Agent 加载可信内联服务，已有同名服务优先。默认 Markdown 扫描恢复用户和项目定义。 | 42 |
| <a id="win536"></a>B536 | CC-117-d87623129f | Fix / Bug · 已迁移 | 按 UTF-16 单位截取 HTML 前 1,048,576 个字符后转换，超限时追加截断说明。边界、回执和桌面历史已核验。 | 39 |
| <a id="win590"></a>B590 | CC-119-fd903ffb76 | 行为变更 · 已迁移 | 后置钩子获得工具执行毫秒数，已核实成功、失败及桌面失败，前置钩子延迟不计入。 | 43 |
| <a id="win710"></a>B710 | CC-122-333ae4741d | Fix / Bug · 已迁移 | 普通 hook 配置写错时保留有效指令及同文件设置。CLI 的 23 种输入、23 种写回结果与官方一致，macOS 桌面 6 种配置通过。 | 34 |
| <a id="win750"></a>B750 | CC-128-b432dc3430 | 行为变更 · 已迁移 | 5 组 REA 对照，另测桌面同步与异步钩子的继承变量。Bash、MCP、LSP 核实入口。 | 44 |
| <a id="win760"></a>B760 | CC-128-ea36a1ce62 | Fix / Bug · 已迁移 | 管道文本超出 10 Mi 个 UTF-16 单元即退出，未发送模型请求。 | 45 |
| <a id="win763"></a>B763 | CC-128-9b76c02362 | Fix / Bug · 已迁移 | 结构化成功响应保留图片和 JSON，不重复回传文本。 | 46 |
| <a id="win863"></a>B863 | CC-136-e8090ec93a | Fix / Bug · 已迁移 | 计划模式下匹配 Edit 允许规则仍需确认。桌面拒绝后未写文件。 | 49 |
| <a id="win1018"></a>B1018 | CC-141-7554d8cb2e | [macOS](<Claude Code 迁移台账-macOS.md#b1018>) | 项目文件跳过坏条目，保留正常服务。插件另查。 | 50 |
| <a id="win1019"></a>B1019 | CC-141-1404937081 | Fix / Bug · 已迁移 | 保留 shell 参数操作符，真正缺失的变量仍报告。 | 50 |
| <a id="win1066"></a>B1066 | CC-143-808a343066 | Fix / Bug · 已迁移 | 16 组 REA 对照，另测桌面两轮同步阻止，CDP 验证配置上限 2。 | 51 |
| <a id="win1149"></a>B1149 | CC-145-bdfbb00bfb | Fix / Bug · 已迁移 | 本地提示缺少的必填参数与用法，保留显式空值。 | 52 |
| <a id="win1177"></a>B1177 | CC-147-a28270cde4 | [macOS](<Claude Code 迁移台账-macOS.md#b1177>) | 资源和提示词翻页通过，模板列表仍待核实。 | 53 |
| <a id="win1264"></a>B1264 | CC-153-4fed46a586 | [macOS](<Claude Code 迁移台账-macOS.md#b1264>) | 本地严格模式、项目来源、允许与拒绝策略已复测。远程和企业独占分支仅做单测，bare 未进入工具。 | 42 |
| <a id="win1265"></a>B1265 | CC-153-1217faa780 | 行为变更 · 部分覆盖 | 显式定义在严格模式保留内联连接。受阻事件接入通知，桌面警告呈现和 SDK 入口仍需单验。 | 42 |
| <a id="win1305"></a>B1305 | CC-154-561999c133 | 行为变更 · 已迁移 | 管道查询未批准服务显示待审批，list/get 都不启动进程。 | 54 |
| <a id="win1325"></a>B1325 | CC-154-fa6f5519ca | [macOS](<Claude Code 迁移台账-macOS.md#b1325>) | 文件按条过滤并提示，保留有效策略。已验 CLI、桌面及临时受管目录，官方系统策略和 doctor 待验。 | 55 |
| <a id="win1409"></a>B1409 | CC-161-80beffce08 | [macOS](<Claude Code 迁移台账-macOS.md#b1409>) | list 和 get 保留变量，add 与 URL 明文另查。 | 54 |
| <a id="win1428"></a>B1428 | CC-162-5968005c77 | [macOS](<Claude Code 迁移台账-macOS.md#b1428>) | MCP 说明边界保留完整代理对，分类器请求未验。 | 56 |
| <a id="win1429"></a>B1429 | CC-162-793f617a10 | Fix / Bug · 已迁移 | 低于 1000ms 回退，get 标注，CLI 与桌面验证。 | 57、58 |
| <a id="win1461"></a>B1461 | CC-163-2a82612649 | [Windows](#b1461) | 已验变量、子 shell 和嵌套替换。未识别程序保留全触发，待扩充样本。 | 22 |
| <a id="win1481"></a>B1481 | CC-166-85a12631b6 | [Windows](#b1481) | 八项托管偏好类型错误时忽略该项，保留有效拒绝。CLI 和桌面读写对照通过。其他字段、真实策略下发待核。 | 59 |
| <a id="win1561"></a>B1561 | CC-174-edcab80101 | [Windows](#b1561) | 同进程 CLI 监视器实测只追加新增或说明变化的技能，正文变化不重发。桌面重启有效，同实例未刷新，待核工作区监视和钩子。 | 27 |
| <a id="win1571"></a>B1571 | CC-176-95f54349fe | Fix / Bug · 已迁移 | 读写和编辑钩子支持工作目录、主目录及文件名条件，CLI 和桌面已验。 | 60 |
| <a id="win1590"></a>B1590 | CC-178-8353f3f1d4 | 行为变更 · 已迁移 | 读文件发现重名技能时按相对目录区分，保留根技能。多个子目录重名时短名不执行。沙箱另见 CC-319-3d3f3d55f9。 | 61 |
| <a id="win1600"></a>B1600 | CC-178-0a97e2838c | Fix / Bug · 已迁移 | 无界面可直接调用无额外授权的目录限定技能。带工具声明时短名允许不放行，完整名允许生效。 | 61 |
| <a id="win1636"></a>B1636 | CC-181-c36dba7e81 | Fix / Bug · 已迁移 | 配置含 null 项目时，CLI 启动及本地 MCP 写入正常。14 组读写与三版官方一致，macOS 桌面可在该项目继续对话。 | 63 |
| <a id="win1645"></a>B1645 | CC-181-aee8c65b77 | Fix / Bug · 已迁移 | list/get 检查工具列表并显示失败详情，避免误报健康。 | 54 |
| <a id="win1670"></a>B1670 | CC-183-7c51ad52be | Fix / Bug · 已迁移 | 正常结束且无可见正文时补问一次，保留工具结果，跳过已交付的结构化输出。 | 64 |
| <a id="win1740"></a>B1740 | CC-191-b3c2a723a4 | Fix / Bug · 已迁移 | 逗号和竖线列表精确匹配工具名，显式正则仍按整体处理。CLI 和桌面均验证拒绝阻止执行。 | 65 |
| <a id="win1782"></a>B1782 | CC-196-399df57a74 | 行为变更 · 已迁移 | 未信任目录的仓库自批无效，用户明确批准仍可连接。 | 54 |
| <a id="win1866"></a>B1866 | CC-200-25c617fa2c | Fix / Bug · 已迁移 | 非数组禁用列表按空处理，切换时修正。CLI 六组和桌面同路径两组通过。Moss 无官方内置服务启用列表分支。 | 66 |
| <a id="win1898"></a>B1898 | CC-202-2a6e8b05db | 改进 · 部分覆盖 | 项目 URL 缺类型提示 http、sse、ws。其他来源另验。 | 50 |
| <a id="win1902"></a>B1902 | CC-203-1ef1438bb3 | 新功能 · 已迁移 | 普通 MCP 读取额外工作目录，集合变化时发通知。保留专用目录限制。初始目录提交 92d5c032，详见两批验收。 | 67 |
| <a id="win2022"></a>B2022 | CC-208-40a21f1318 | Fix / Bug · 已迁移 | JSON、stream-json 快速管道均可收到完整正文和最终 result。已验证排空结束回调与实际写入回调，保留关闭和超时分支。 | 68 |
| <a id="win2029"></a>B2029 | CC-208-028d53f274 | Fix / Bug · 已迁移 | set_model 非字符串参数返回 invalid_request 和原模型，后续请求仍可处理。 | 69 |
| <a id="win2146"></a>B2146 | CC-212-b5a4e43378 | Fix / Bug · 已迁移 | CLI 恢复实际工作树并读对文件，ExitWorktree keep 成功，重启回主目录，分叉不继承。 | 0 |
| <a id="win2159"></a>B2159 | CC-212-b4a0ce07bf | Fix / Bug · 已迁移 | 网页读取、原生搜索将 400 和 529 返回为工具错误。搜索保留先前的有效结果，单个请求错误也不会关闭后续搜索。桌面测试 6 次调用中 4 次失败。 | 70、71 |
| <a id="win2190"></a>B2190 | CC-214-023f9c8f9b | Fix / Bug · 已迁移 | --settings 文件限制为 2 MiB。打开后复查类型和长度，拒绝设备、目录和管道。超限链接报告传入路径。 | 72 |
| <a id="win2217"></a>B2217 | CC-214-09bb73790e | 行为变更 · 已迁移 | src/** 限根目录，**/src/** 可递归。deny 和 ask 仍匹配嵌套目录。 | 60 |
| <a id="win2220"></a>B2220 | CC-214-0b839f4d3a | 行为变更 · 部分覆盖 | 非交互分叉使用 fork 和子编号，匹配器、流式及继续恢复通过。桌面复制和交互分叉另验。 | 73 |
| <a id="win2283"></a>B2283 | CC-218-9773679362 | [Windows](#b2283) | 无效工具 JSON 以有界诊断返回，阻止误用默认参数。CLI 和桌面计数验证，Windows 路径仅模拟。 | 77、78 |
| <a id="win2302"></a>B2302 | CC-218-e0351a7b3d | Fix / Bug · 已迁移 | 主、子 Agent 按定义所属项目核对钩子和内联 MCP 信任。仅信任子目录不授权父目录定义。 | 42、79 |
| <a id="win2320"></a>B2320 | CC-219-575b4868cf | 新功能 · 部分覆盖 | 显式配置跳过错误项，流式报告名称和类型，交互提示待验。 | 50 |
| <a id="win2324"></a>B2324 | CC-219-e0847bf7c4 | 新功能 · 部分覆盖 | 项目命令和地址空白可诊断，HTTP 状态与菜单另验。 | 50 |
| <a id="win2477"></a>B2477 | CC-228-5b61de2407 | Fix / Bug · 已迁移 | 清理跳过项目记忆，嵌套旧文件复测保留。 | 25 |
| <a id="win2573"></a>B2573 | CC-233-1421f2bf2f | 新功能 · 已迁移 | 缓存时长可由环境变量配置，默认 15 分钟。500 毫秒时同一 URL 三读两次回源，0 保留默认值。桌面仍使用原网页工具。 | 39 |
| <a id="win2598"></a>B2598 | CC-234-9654d2776f | Fix / Bug · 已迁移 | 丢弃缺少文字的文本块，保留思考块并补齐缺失字段。CLI 和桌面 CDP 均通过。 | 78 |
| <a id="win2729"></a>B2729 | CC-238-c6db15a213 | 行为变更 · 已迁移 | list/get 对禁用项显示 Disabled，进程日志无启动。 | 54 |
| <a id="win2731"></a>B2731 | CC-238-11e6f8b374 | 行为变更 · 部分覆盖 | 项目助手过滤凭据变量，用户助手改用配置目录。插件有测试，独立 Agent、复杂值及其他平台待验。 | 80 |
| <a id="win2740"></a>B2740 | CC-239-fa9df8468f | Fix / Bug · 已迁移 | 从失效目录启动 CLI 提示更换目录，退出 1，无原始堆栈。正常帮助和失效目录 --version 仍成功。 | 81 |
| <a id="win2743"></a>B2743 | CC-239-f755b0444d | Fix / Bug · 已迁移 | 空闲期间自动释放过期网页；分时写入两页，不再访问 URL 时占用由 4096 降至 2048 再到 0 字节，与两版官方缓存类一致。 | 39 |
| <a id="win2816"></a>B2816 | CC-243-b58de6f0f2 | [Windows](#b2816) | 已验替换后接参数和反引号。复杂包装命令仍保守触发，待单验。 | 22 |
| <a id="win2886"></a>B2886 | CC-246-f2f04cefdc | Fix / Bug · 已迁移 | 缺少工具 ID 时在发出工具前回退。无效或内部保留 ID 返回错误回执，工具未执行。 | 82 |
| <a id="win2887"></a>B2887 | CC-246-d940a9d197 | Fix / Bug · 已迁移 | 旧正文超过 10,485,760 个 UTF-16 单位时跳过差异、保留写入和行数，边界值仍生成补丁。三版官方、Moss CLI 和 macOS 桌面已核验。 | 83 |
| <a id="win3004"></a>B3004 | CC-251-3f5ed7bf81 | Fix / Bug · 已迁移 | 链接路径与真实目录双向匹配拒绝规则，已验文件列表、内容和计数。 | 15 |
| <a id="win3028"></a>B3028 | CC-251-4bf3f34bf3 | [Windows](#b3028) | 启动和 MCP 跳过含空字节的目录。SDK、IDE 和钩子中途更新待验。 | 84 |
| <a id="win3062"></a>B3062 | CC-251-d4f7d42809 | 行为变更 · 已迁移 | 两种项目设置均不能重定向配置及临时目录。保留用户值及相似键，覆盖大小写变体。 | 85 |
| <a id="win3100"></a>B3100 | CC-257-1505c6ced7 | [macOS](<Claude Code 迁移台账-macOS.md#b3100>) | 设置来源的 MCP 重连和启用复查策略，已禁用服务必须先启用。REA 15 次回执一致。插件专属策略及真实受管配置热更新未验。 | 86 |
| <a id="win3103"></a>B3103 | CC-257-acaf1cbe13 | Fix / Bug · 已迁移 | 托管限制下重载保留命令行和会话的拒绝、询问，清除临时允许。CLI 与桌面均验证写入受阻。 | 28 |
| <a id="win3118"></a>B3118 | CC-257-9baefdc94e | Fix / Bug · 已迁移 | 项目配置读取拒绝管道、设备和超过 2 MiB 的文件。新增和删除保留原文件。动态输入另走原路径。 | 66 |
| <a id="win3119"></a>B3119 | CC-257-d394c430be | Fix / Bug · 已迁移 | 未换行片段超 256M 字符立即停止，已验真实上限。解析失败不再回显正文。 | 69 |
| <a id="win3180"></a>B3180 | CC-259-f061e99f24 | Fix / Bug · 已迁移 | 并发保存遵守配置锁。修复后十组共 60 次 MCP 添加全部落盘，原有项目保留。自动保存遇到锁占用跳过。 | 63 |
| <a id="win3218"></a>B3218 | CC-260-a413f46c87 | [Windows](#b3218) | CLI 沙箱正确识别括号路径，读写拒绝生效。桌面文件工具通过，桌面 Bash 沙箱初始化失败待查。 | 87 |
| <a id="win3219"></a>B3219 | CC-260-17e3bce884 | Fix / Bug · 已迁移 | 隔离编译异常的文件规则，拒绝与询问保护字面路径，允许不扩大授权。13 组 CLI 及桌面拒绝、成功对照通过。 | 88 |
| <a id="win3235"></a>B3235 | CC-260-11074f5c12 | Fix / Bug · 已迁移 | 原文件和具名备份均缺失时回退报错，桌面保留会话。CLI 重开能找到原目录备份。部分恢复策略差异见验收记录。 | 74 |
| <a id="win3236"></a>B3236 | CC-260-68bcfaeaa7 | Fix / Bug · 已迁移 | 撤销一轮后从读文件缓存移除该轮涉及的路径。外部修改后，保留轮次的文件仍有提醒，已撤销轮次的文件须主动再读。CLI、桌面与官方对照通过。 | 89 |
| <a id="win3237"></a>B3237 | CC-260-d4f1a9cbb3 | [Windows](#b3237) | 工作树目录消失时清除失效状态并回主目录。仅 .git 缺失官方仍入工作树，旧说明的首次失败未命中。 | 0 |
| <a id="win3250"></a>B3250 | CC-260-d2fd155d2d | Fix / Bug · 已迁移 | 授权后才检查搜索路径是否存在。拒绝时不再返回路径缺失或目录类型。 | 15 |
| <a id="win3257"></a>B3257 | CC-260-3454b12cb7 | 改进 · 已迁移 | 混用转义和普通括号时，路径规则建议使用正斜杠或字符类。已验路径字符串。 | 90 |
| <a id="win3347"></a>B3347 | CC-265-b6f5506cd8 | 新功能 · 部分覆盖 | Moss 沿用 64 MiB 上限，低于官方 1 GiB。工具与钩子均提示部分保存。 | 23 |
| <a id="win3374"></a>B3374 | CC-265-87da640bb0 | Fix / Bug · 已迁移 | 非交互 CLI 与经该进程的 SDK 保留上轮 Bash 目录。子目录消失回启动目录，五组对照通过。云端未验。 | 0 |
| <a id="win3451"></a>B3451 | CC-268-9ab6ed9d01 | Fix / Bug · 已迁移 | 整次网页读取（含同源重定向）共用截止时间。正常、超时、禁用上限和非法值与三版官方一致，桌面显示失败数并可继续回答。 | 39 |
| <a id="win3458"></a>B3458 | CC-268-3a920fe5ad | [macOS](<Claude Code 迁移台账-macOS.md#b3458>) | get 保留变量占位符，其他菜单与登录错误仍需核实。 | 54 |
| <a id="win3480"></a>B3480 | CC-268-b515af4f89 | Fix / Bug · 已迁移 | 普通 print 询问触发授权钩子。计划模式改写仍受 Moss 限制。 | 0 |
| <a id="win3551"></a>B3551 | CC-269-72dacc203e | Fix / Bug · 已迁移 | 路径拒绝现计入 SDK 回执。三类工具各记一次，缺失文件不计。 | 91 |
| <a id="win3615"></a>B3615 | CC-271-a308f3b0bb | Fix / Bug · 已迁移 | 受管 MCP 文件损坏或读失败仍保持独占，启动告警一次。REA 回放官方解析分支，Moss CLI 六组及桌面配置入口通过。 | 86 |
| <a id="win3622"></a>B3622 | CC-271-4427a642a6 | Fix / Bug · 已迁移 | grep 模式和选项值展开前复核目录。按官方 2.1.346，空匹配也检查目录，单文件规则不扩展为整目录拒绝。与第 218 批同一修复。 | 31 |
| <a id="win3628"></a>B3628 | CC-271-a40e7fc5ce | Fix / Bug · 已迁移 | 非流式回退可解析错标 text/plain 的消息。普通 JSON 和错误页对照及桌面 CDP 通过。 | 92 |
| <a id="win3629"></a>B3629 | CC-271-b433e3ba8d | Fix / Bug · 已迁移 | 通知触发的连续读取按 1、2、4 秒退避，封顶 30 秒。独立清单、断线和桌面实测通过。 | 93 |
| <a id="win3801"></a>B3801 | CC-274-90932df013 | 行为变更 · 部分覆盖 | 项目文件拒绝宿主专用 sdk 条目，未扩展到代理文件。 | 50 |
| <a id="win3851"></a>B3851 | CC-275-de9a6a82a1 | Fix / Bug · 已迁移 | 带文件快照的恢复按名称去重，硬链接失败后验长再发布，拒绝短副本。Moss /branch 未携带快照，另记入口差异。 | 74 |
| <a id="win3921"></a>B3921 | CC-277-4b18e0b69a | Fix / Bug · 已迁移 | Grep 与 Glob 启动时区分进程、内存、进程句柄和系统句柄不足，真实无匹配仍正常返回。 | 94 |
| <a id="win3922"></a>B3922 | CC-277-684867c86b | Fix / Bug · 已迁移 | Write 把现有目录识别为目录并提示补文件名，保留其中的文件。 | 5 |
| <a id="win3954"></a>B3954 | CC-277-eb9dd54638 | Fix / Bug · 已迁移 | 按会话恢复累计费用和用量，流式、分叉和坏快照通过。 | 95 |
| <a id="win4025"></a>B4025 | CC-280-38481db63c | Fix / Bug · 已迁移 | 设置重读及编辑后自动检查、历史快照跳过管道。CDP 复测正常改动及管道。 | 97、20 |
| <a id="win4031"></a>B4031 | CC-280-6831040f41 | Fix / Bug · 已迁移 | 后台 Shell 保留良性退出码及原因。CLI 和桌面已验直接启动。 | 98 |
| <a id="win4107"></a>B4107 | CC-281-0eaa1fd86c | Fix / Bug · 已迁移 | 阻止已结束的工具块重放。截断文本保留前文并最多续写三次，桌面实测通过。 | 82 |
| <a id="win4108"></a>B4108 | CC-281-704f070244 | Fix / Bug · 已迁移 | 网关漏发块起始时保留已完成的文本或工具回执。官方云搜索不在迁移范围。 | 82 |
| <a id="win4116"></a>B4116 | CC-281-5294176e98 | Fix / Bug · 已迁移 | 纯文本助手历史恢复后能继续对话。10 组 stream-json 输入、3 组旧文件与两版官方请求一致。macOS 桌面重开三种会话后均收到回复。 | 99 |
| <a id="win4124"></a>B4124 | CC-281-2f580475c8 | Fix / Bug · 已迁移 | 通配符匹配前排除含 NUL 的规则。CLI 和桌面均验有效转义及误拒绝。 | 100 |
| <a id="win4129"></a>B4129 | CC-281-8659a51af8 | Fix / Bug · 已迁移 | 四种文件工具遇空字节路径均返回单次工具错误，会话可继续。桌面已验 Read。 | 101 |
| <a id="win4267"></a>B4267 | CC-282-378100c9bc | [Windows](#b4267) | 八个顶层托管布尔锁按官方限制值处理错误类型，保留同级拒绝并提示字段。嵌套和特殊锁待核。 | 103 |
| <a id="win4269"></a>B4269 | CC-282-edc3d540d9 | [Windows](#b4269) | 仅允许托管规则时，用户、仓库、附加目录技能和旧命令不再预授权工具。官方插件清单待核。 | 104 |
| <a id="win4309"></a>B4309 | CC-282-cdcc950618 | 行为变更 · 部分覆盖 | 本地保留名前缀允许仍无法执行对应技能和命令。claude-ai 限制后续撤销，远程同步及插件授权未验。 | 105 |
| <a id="win4310"></a>B4310 | CC-282-7919e3ec38 | 行为变更 · 部分覆盖 | 本地 anthropic-skills 命名空间的技能和命令不再加载。claude-ai 后续撤销限制，插件和工作流未核实。 | 105 |
| <a id="win4349"></a>B4349 | CC-283-9b7cfc9f57 | Fix / Bug · 已迁移 | 增删拒写均退出 1，用户和本地配置不误报成功。 | 106 |
| <a id="win4415"></a>B4415 | CC-284-412c48a9f2 | [macOS](<Claude Code 迁移台账-macOS.md#b4415>) | SDK 坏图在原位换成说明，七组保留首问与重启后的第二问。三种坏文档在官方也会被网关持续拒绝，待查。 | 107 |
| <a id="win4520"></a>B4520 | CC-285-1c04ce9fa3 | Fix / Bug · 已迁移 | 同步钩子退出后，子进程继承管道时等待静默窗口。有尾部数据继续收集，残缺的阻断结果向用户显示原因。 | 108 |
| <a id="win4557"></a>B4557 | CC-285-8bd3642884 | [Windows](#b4557) | Edit、Write 拒绝特殊文件，校验后目标变为设备链接也会拒绝。未单验 IDE 差异审批。 | 109、72 |
| <a id="win5012"></a>B5012 | CC-290-c55e9dc58e | Fix / Bug · 已迁移 | 只读命令的选项通配符按目录执行 Read 拒绝和工作区外限制。已验 find、grep、rg 等和桌面。普通通配符仍按 Moss 规则确认。 | 31 |
| <a id="win5067"></a>B5067 | CC-290-4229d493de | 行为变更 · 已迁移 | 两个项目来源均不能改写附件开关，核对用户和启动环境禁用时实际请求不含引用文件内容。 | 85 |
| <a id="win5108"></a>B5108 | CC-292-8c09d38051 | Fix / Bug · 已迁移 | 直接目标不可读时区分权限和其他 I/O 错误，后者提示重试。桌面已验真实权限错误。 | 94 |
| <a id="win5113"></a>B5113 | CC-292-7cafb170c6 | Fix / Bug · 已迁移 | 立即发送时保留后台代理，同模式纯文本按序合并。REA 与桌面 CDP 一致。 | 111、112 |
| <a id="win5216"></a>B5216 | CC-295-dc7f5ee63c | 新功能 · 已迁移 | 命令及 HTTP 失败策略覆盖工具和独立执行器。实测命令缺失、超时、非零退出及 HTTP 500，拒绝均无摘要请求。 | 113 |
| <a id="win5351"></a>B5351 | CC-296-7ee1ecf091 | [Windows](#b5351) | 本地 MCP 旧字段可替换结果，新字段优先。尚需验证受管设置在不同会话中的加载及优先级。 | 114 |
| <a id="win5403"></a>B5403 | CC-296-fc593110d6 | 行为变更 · 已迁移 | 首轮说明上限改为 4096，服务器说明共用安全截断。 | 56 |
| <a id="win5533"></a>B5533 | CC-299-641bf6a2cb | [Windows](#b5533) | 计划模式下钩子允许文件写入仍需确认。Shell、MCP 和 mod 分支未验。 | 49 |
| <a id="win5536"></a>B5536 | CC-299-d0def6ae07 | Fix / Bug · 已迁移 | 回退后触及输出或上下文上限，保留正文并续写，耗尽显示错误。 | 82 |
| <a id="win5554"></a>B5554 | CC-299-128262e796 | 改进 · 已迁移 | 误加 anthropic-skills: 时建议可用技能名，隐藏或被拒绝的技能不给建议，不自动执行。 | 115 |
| <a id="win5652"></a>B5652 | CC-300-f4b8f0dcb7 | 行为变更 · 已迁移 | 两类钩子丢弃未知键。无效参数或受限目标仍阻断，报错措辞有差异。 | 36 |
| <a id="win5677"></a>B5677 | CC-301-785d04bfc5 | Fix / Bug · 已迁移 | 异常退出码且零结果时提示重试，不再返回内部命令行。SIGINT 差异见记录。 | 94 |
| <a id="win5907"></a>B5907 | CC-309-19629eda21 | Fix / Bug · 已迁移 | 禁用后第二次授权不再启动 MCP。显式启用后恢复，模型残留的工具名另查。 | 116 |
| <a id="win6004"></a>B6004 | CC-311-80fcb81d5b | Fix / Bug · 已迁移 | 连接失败只显示一次 ENOENT，重复错误码有单测。 | 54 |
| <a id="win6036"></a>B6036 | CC-311-d4d258730f | Fix / Bug · 已迁移 | 普通及无人值守 429/529 均先检查禁止重试头，桌面展示错误和手动重试。 | 29 |
| <a id="win6077"></a>B6077 | CC-312-0bc073215e | Fix / Bug · 已迁移 | 仅显示开头时标记路径。Write 在校验与落盘前要求完整读取，续读一页不能解除保护。 | 117、118 |
| <a id="win6274"></a>B6274 | CC-317-ed464e3b29 | Fix / Bug · 已迁移 | 本地 -p 保存会话或配置遇磁盘或配额错误时报告。文本和 JSON 退出 1，流式通知。 | 119 |
| <a id="win6292"></a>B6292 | CC-317-b16a160d17 | Fix / Bug · 已迁移 | 超时仅保留完整记录，标记不完整并隐藏总量。没有可用结果时返回超时错误。 | 15、94 |
| <a id="win6317"></a>B6317 | CC-317-9fd3ca2cce | 行为变更 · 已迁移 | 重复 Read 重新读取文本、相同范围和 Notebook。文件同长度、同时间戳也能读到新内容。 | 3 |
| <a id="win6339"></a>B6339 | CC-318-968359c115 | [macOS](<Claude Code 迁移台账-macOS.md#b6339>) | 锁冲突下 remove 不再误报成功，网络盘与登出另验。 | 63 |
| <a id="win6341"></a>B6341 | CC-318-5d5700ae38 | Fix / Bug · 已迁移 | 增删必须持锁，超时未落盘，锁释放后保留并发字段。 | 106 |
| <a id="win6372"></a>B6372 | CC-318-2c7bde60dc | Fix / Bug · 已迁移 | 损坏配置时退出码为 1，保留原文件并提示恢复。打印、MCP 列表、添加项目服务器共 15 种组合与两版官方一致。 | 63 |
| <a id="win6373"></a>B6373 | CC-318-cadaeaa145 | Fix / Bug · 已迁移 | 空、空白或全 NUL 且没有可恢复备份时按默认配置启动。有备份仍提示修复。桌面真实会话完成首轮请求且未生成损坏副本。 | 63 |
| <a id="win6374"></a>B6374 | CC-318-07b52a15d5 | Fix / Bug · 已迁移 | 按官方规则优先选择有项目或启动状态的备份，识别旧目录、副本截断和只读目标。临时锁定备份目录后，8 条提示逐条执行，恢复内容一致。 | 63 |
| <a id="win6444"></a>B6444 | CC-319-5073641b59 | Fix / Bug · 已迁移 | 保存后只忽略内容相同的通知。立即外加拒绝后，CLI 和桌面均拦截下一次写入。 | 120 |
| <a id="win6451"></a>B6451 | CC-319-852b2194eb | Fix / Bug · 已迁移 | 审批期间 notebook 换序后拒绝过期编辑，重新读取可继续；执行前重查目标，缺失 ID 不再误删相邻单元格。 | 121 |
| <a id="win6519"></a>B6519 | CC-319-3d3f3d55f9 | 行为变更 · 已迁移 | 开启沙箱后不再因文件操作发现下级技能，直接从目标目录启动仍可用。未验证会话内切换。 | 122 |
| <a id="win6556"></a>B6556 | CC-321-c665712ffd | [Windows](#b6556) | 写入前复核重复匹配、空旧字符串及 notebook 类型。CLI 和 Electron 已核对普通文件，真实 UNC、WSL 和 /net 挂载待验。 | 10 |
| <a id="win6568"></a>B6568 | CC-321-202404d3b0 | Fix / Bug · 已迁移 | 同次调用的不同钩子输出分文件，相同内容复用，桌面已读回两份原文。 | 23 |
| <a id="win6575"></a>B6575 | CC-321-1ab2890889 | Fix / Bug · 已迁移 | 摘要模型未返回文本或仅返回空白时，工具回执失败并提示重试。桌面会话显示失败数量并继续。 | 70 |
| <a id="win6595"></a>B6595 | CC-321-aab1909f11 | Fix / Bug · 已迁移 | 同一并发组排队的 Bash 各自从组起始目录执行。后续轮次保留成功的切换。CLI 限并发和桌面验证通过。 | 123 |
| <a id="win6615"></a>B6615 | CC-321-77f6144aea | Fix / Bug · 已迁移 | NotebookEdit 写入前失败时走工具失败分支。CLI 与 Electron 核对了失败钩子、模型回执及磁盘结果。 | 121 |
| <a id="win6684"></a>B6684 | CC-323-7e228edca4 | [macOS](<Claude Code 迁移台账-macOS.md#b6684>) | 第 210 批已保留手动修改。删除后明确新增权限仅写本次变更，后台自动保存与其他字段待核。 | 124 |
| <a id="win6686"></a>B6686 | CC-323-1b3eff1880 | [Windows](#b6686) | Edit 拒绝设备与管道，对报告零长度的文件应用 10 MiB 读取上限。Bash 和 Linux /proc 仍需核对。 | 109、72 |
| <a id="win6689"></a>B6689 | CC-323-ceceb0f10b | [Windows](#b6689) | 原目录删除后工作树保留或移除均正确退出并清除恢复标记。CLI 和桌面通过，交互式 /resume 和退出选择框未单验。 | 0 |
| <a id="win6712"></a>B6712 | CC-323-e6860e9100 | Fix / Bug · 已迁移 | 终端不把内联文本输入、重定向或追加误报为读取文件。普通读取保持原样。CLI 和桌面验证。 | 17 |
| <a id="win6732"></a>B6732 | CC-323-7cb6572256 | Fix / Bug · 已迁移 | 要求沙箱的参数设置整份被拒绝时，启动前报出字段并退出。34 组对照，20 组拒绝且零模型请求。SDK 内联单测通过。 | 2 |
| <a id="win6757"></a>B6757 | CC-323-5970f2c2c2 | Fix / Bug · 已迁移 | 数据表中保留空单元格，后续值按原列送给摘要模型。含合并单元格、嵌套表与多段文本的回退行为已对照。 | 39 |
| <a id="win6803"></a>B6803 | CC-323-ea7efdca61 | Fix / Bug · 已迁移 | 临时结果在正常退出、中断和终止时清理，普通会话保留。 | 23 |
| <a id="win6859"></a>B6859 | CC-323-e06886b1da | 改进 · 部分覆盖 | 会话目录读取失败计错，缺失忽略。其他清理分支另验。 | 25 |
| <a id="win6972"></a>B6972 | CC-325-c8e44ae5c4 | [macOS](<Claude Code 迁移台账-macOS.md#b6972>) | 预热及桌面多会话按项目读写配置，stdio 与 WebSocket 不再串用。目录移动后来源标记待核。 | 126 |
| <a id="win7076"></a>B7076 | CC-326-bc409e3be6 | Fix / Bug · 已迁移 | Bash 写入或删除文件时不再折叠为读取或搜索。交互终端和桌面验证重定向、排序和删除。 | 17 |
| <a id="win7108"></a>B7108 | CC-326-376e12b829 | Fix / Bug · 已迁移 | CLI 列表误收提示词时提醒，疑似工具授权歧义时停止。管道及多值规则已测，交互终端待复核。 | 127 |
| <a id="win7150"></a>B7150 | CC-326-2244205fe1 | Fix / Bug · 已迁移 | add-json 区分对象、传输和字段错误，错误输入不落盘。 | 50 |
| <a id="win7404"></a>B7404 | CC-326-19401c2553 | 行为变更 · 已迁移 | 拒绝等待初始化与后台或工作树 tmux 的冲突组合，避免误建工作树。保留 -- 后的正文。 | 81 |
| <a id="win7432"></a>B7432 | CC-327-54856002e3 | 新功能 · 已迁移 | add-json 支持管道，子会话拒绝读取，保留 1 MiB 上限。 | 128 |
| <a id="win7441"></a>B7441 | CC-327-be4fcfa746 | Fix / Bug · 已迁移 | 项目级 MCP 增删只改指定服务，保留其他顶层字段、原始占位符和未识别服务。无效 JSON 保持原文。 | 66 |
| <a id="win7442"></a>B7442 | CC-327-553c0e590e | Fix / Bug · 已迁移 | 命名导出使用独占创建。已有文件保持原文并提示使用 /export。交互对话框默认改名，明确确认才替换。CLI 和桌面会话终端验证。 | 33 |
| <a id="win7557"></a>B7557 | CC-327-21e70dad90 | 行为变更 · 已迁移 | 没有 mcpServers 且顶层已有合法服务时，add-json 退出并保留原文件。显式设置 mcpServers 后可以添加。 | 66 |
| <a id="win7612"></a>B7612 | CC-328-20ed87741f | Fix / Bug · 已迁移 | macOS 桌面和 CLI 的 Bash 工具在 zsh 运行前关闭 EQUALS 扩展。五组命令与官方一致；Linux zsh 和 Windows 的相应 POSIX shell 仍待原生验证。 | 40 |
| <a id="win7618"></a>B7618 | CC-328-c40cfb4a9a | Fix / Bug · 已迁移 | 项目定时任务文件无法读取时拒绝增删，保留原文。核对了正常、首次保存、只读列表和会话内任务。 | 129 |
| <a id="win7619"></a>B7619 | CC-328-898ebd7e19 | Fix / Bug · 已迁移 | 项目任务保存时保留可修复的坏记录；桌面运行视图跳过坏记录，低层配置仍可修复 cron。已核对创建、列举、删除、触发。 | 129、130 |
| <a id="win7749"></a>B7749 | CC-329-47e66a8222 | [macOS](<Claude Code 迁移台账-macOS.md#b7749>) | 重读失败后保留原件，显式保存报错，自动保存跳过。已验证权限丢失、损坏文件和模拟超时，网络盘未验。 | 63 |
| <a id="win7886"></a>B7886 | CC-330-ae73d5104f | Fix / Bug · 已迁移 | 按文件、会话 ID 和 --continue 恢复缺失或损坏的时间戳。20 个 CLI 场景与 2.1.346 一致；桌面四例实际收到上下文。 | 27 |
| <a id="win7914"></a>B7914 | CC-330-d658191a9f | Fix / Bug · 已迁移 | 本地 -p 的三种输出格式收到 ENOSPC 或 EDQUOT 后提示并退出 1。 | 68 |
| <a id="win8031"></a>B8031 | CC-331-b4615620d6 | [Windows](#b8031) | CLI 结束钩子读取前等待写入，桌面四轮一致。SubagentStop 只验证等待顺序，真实子代理待验。 | 131 |
| <a id="win8157"></a>B8157 | CC-332-b5477acbc4 | Fix / Bug · 已迁移 | 分段匹配消除多星号回溯，CLI、桌面均验。绕过模式的规则差异另查。 | 100 |
| <a id="win8346"></a>B8346 | CC-333-0250bb8b63 | Fix / Bug · 已迁移 | 桌面运行时重建后仍按会话限速。两轮 CDP 验证各 3 次，暂缓内容只交付一次。 | 133、51 |
| <a id="win8356"></a>B8356 | CC-333-f77d5c8ddf | Fix / Bug · 已迁移 | 普通 Edit 和 NotebookEdit 遇到缺失文件时不登记新建标记；桌面撤销保留用户放回的文件，真正新建的文件仍可撤销。 | 74 |
| <a id="win8376"></a>B8376 | CC-333-250fc7cc54 | Fix / Bug · 已迁移 | 只写收件箱追加失败时保留原文。标已读失败仅重试确认，避免重复触发，也保留并发追加消息。终端与桌面通过。 | 134 |
| <a id="win8387"></a>B8387 | CC-333-5ee5bb2722 | Fix / Bug · 已迁移 | 文件头重试按 CRLF 和 LF 拆行，保留正文。CLI 和桌面验证冒号、glob 描述，其他入口由共享解析覆盖。 | 135 |
| <a id="win8390"></a>B8390 | CC-333-3f9a886ab2 | Fix / Bug · 已迁移 | 12 项关联任务在同一回复中删除后，面板只余保留项及新建 #14。锁超时后的删除和回执与官方一致。 | 8 |
| <a id="win8606"></a>B8606 | CC-334-ef58b196bd | Fix / Bug · 已迁移 | 按 NUL 分隔 Git 忽略列表。两种 quotePath 设置下，CLI 和桌面都复制中文名及空格文件。 | 0 |
| <a id="win8641"></a>B8641 | CC-334-fa5a9fc1ec | Fix / Bug · 已迁移 | HTML 识别忽略大小写，保留原头。多地址连接失败列出每个地址的错误。CLI 与桌面通过。 | 39 |
| <a id="win8782"></a>B8782 | CC-335-5f84c6e841 | [Windows](#b8782) | 启动读不到配置时提示并停止写回。CLI 与桌面保留只写文件，模拟 I/O 错误通过，真实磁盘超时未验。 | 63 |
| <a id="win9193"></a>B9193 | CC-339-28c83de61f | [Windows](#b9193) | --settings 和 --debug-file 展开家目录，等号与空格形式均验证了配置生效和日志位置。其他参数未测。 | 125 |
| <a id="win9197"></a>B9197 | CC-339-2ad5b23e51 | Fix / Bug · 已迁移 | 提示词引号解析与失败图片均通过，桌面命令已接入。 | 52 |
| <a id="win9299"></a>B9299 | CC-340-0a46939b2c | Fix / Bug · 已迁移 | SIGKILL 后前台和后台均报告失败，正常 grep 无匹配和 diff 差异仍成功。 | 98、17 |
| <a id="win9349"></a>B9349 | CC-341-970c0f15de | Fix / Bug · 已迁移 | 空会话 /compact 在文本、JSON 和流式结果返回错误原文，退出码与官方一致。 | 107 |
| <a id="win9359"></a>B9359 | CC-341-ea61936969 | [Windows](#b9359) | 增删规则和目录使用最新设置，删除文件后不恢复旧授权。错误规则、异常根节点、钩子阻止写入待核。 | 124 |
| <a id="win9439"></a>B9439 | CC-345-a0f3d0f8e7 | Fix / Bug · 已迁移 | 校验拒绝的 Edit、Write、NotebookEdit 不进入首次备份；实际写盘报错仍保留备份。桌面预览和文件内容已对照。 | 74 |
| <a id="win9531"></a>B9531 | CC-346-4be6ca72c7 | Fix / Bug · 已迁移 | 已声明 tools 的服务即使遗漏或关闭 listChanged 也接收更新，无需重连。 | 116 |

<a id="win-tests"></a>
## 用例附录

共 145 个文件，707 个用例通过，10 个跳过，0 个失败。括号中的 pass 表示通过，skip 表示没有执行。

### 0 · `src/cli/print.test.ts`

```text
(pass) worktree includes keep unquoted names in the root and ignored directories
(pass) stale cleanup preserves untracked drafts even when git status hides them
(pass) worktree cleanup rechecks a late file before removing a session
(pass) worktree cleanup rechecks a late commit before removing a session
(pass) worktree cleanup rechecks a late index before removing a session
(pass) keeping a restored worktree exits even when its original directory is gone
(pass) print restores a saved worktree only when continuing the original session
(pass) only an unanswered prompt can be retried once with its stored UUID
(pass) text results print immediately with a blank line between completed turns
(pass) only a shell timer can label exit 143 as a timeout
(pass) shutdown waits for a pending shell tree kill after the tool result settles
(pass) print keeps the current shell directory between turns until it disappears
(pass) plain print offers only unresolved asks to PermissionRequest hooks
(pass) separate queued prompts at text boundaries without changing their input blocks
(pass) non-text boundaries do not gain text or separators
```

### 1 · `src/utils/hooks.exitCode.test.ts`

```text
(pass) Monitor honors Bash-only blocks and prompts but not permission grants or rewrites
(pass) a hook matching both tools runs once as Monitor and can update its input
(pass) a late Bash allow cannot erase a Monitor rewrite
(pass) command hooks can still block after the working directory disappears
(pass) agent hooks run for tool and prompt events without a transcript
(pass) async hooks deliver single and multiline responses once, including after an async header
(pass) async exit 2 reports stderr without blocking or replacing hook context
(pass) exit 2 blocks even with an allow, additional context or invalid JSON
(pass) exit 2 keeps the explicit deny reason
(pass) malformed hook objects report a parse error while plain logs stay readable
```

### 2 · `src/utils/settings/printSettingsErrors.test.ts`

```text
(pass) model aliases check the resolved deployment and fall back without the blocked override
(pass) print mode never passes a blocked model override to the query engine
(pass) restricted model warning stays on one line and names the actual fallback
(pass) a rejected settings file retains explicit sandbox intent across cached reads
(pass) print mode distinguishes skipped entries from rejected files
(pass) print mode caps diagnostics per source
```

### 3 · `src/tools/FileReadTool/largeText.test.ts`

```text
(pass) Read suggests format-aware alternatives for binary files and keeps native formats
(pass) default size error, bounded first page, exact continuation, explicit range and EOF
(pass) Read distinguishes an empty file, a selected blank line and EOF (allow_large=false)
(pass) Read distinguishes an empty file, a selected blank line and EOF (allow_large=true)
(pass) offset zero selects the first text line and publishes one-based line numbers
(pass) notebook cell ranges keep original IDs, budget only the selected cells and preserve full-read requirements
(pass) matches the measured first page of the official CLI fixture
(pass) an oversized file can fit completely, and its opt-in cache cannot satisfy an ordinary read
(pass) a repeated range reads current bytes even when length and mtime stay the same
(pass) a long first line yields a UTF-8 prefix and identifies the missing part
(pass) allow_large uses the configured counter on numbered text and rechecks the range budget
(pass) ordinary ranged reads bound long lines before token counting and can skip them
(pass) small model windows, current assistant usage and simultaneous large reads share the budget
(pass) cancellation leaves the file cache empty, notebook limits and PDF page validation still apply
(pass) resume preserves explicit text ranges without promoting incomplete results
(pass) desktop resume invalidates older reads only after successful mutations
(pass) resume restores successful whole reads and skips partial or unconfirmed large reads
```

### 4 · `src/tools/GlobTool/nullBytes.test.ts`

```text
(pass) Glob validates pattern then path before path expansion
(pass) the search process rejects invalid working directories, targets and caller arguments
```

### 5 · `src/tools/FileWriteTool/byteOrderMark.test.ts`

```text
(pass) memory descriptions keep inline hashes without changing the body or line endings
(pass) whole-file replacement preserves the original BOM once, unless the replacement is empty
(pass) Write identifies a directory before the read-before-write check
```

### 6 · `src/utils/textFileEncoding.test.ts`

```text
(pass) edits validate every UTF-8 byte and allow a literal replacement character
(pass) odd UTF-16LE is readable but only a whole-file replacement may discard its last byte
(pass) streaming preserves a UTF-8 character split across chunks and flags incomplete tails
```

### 7 · `src/tools/TaskGetTool/blockers.test.ts`

```text
(pass) TaskGet shows open blockers in stored order, including reopened tasks
```

### 8 · `src/utils/taskDeletion.test.ts`

```text
(pass) dependency cleanup preserves a concurrent edit to the surviving task
(pass) deletion rechecks the high water mark under the allocator lock
(pass) overlapping deletions retain the largest ID and remove dependencies from a shared survivor
(pass) deletion waits for the target writer even if the high water mark is already sufficient
(pass) a target lock that outlasts retries allows deletion, but a locked dependent reports failure
```

### 9 · `src/tools/TaskListTool/order.test.ts`

```text
(pass) TaskList returns numeric ID order after a deletion and a status change
```

### 10 · `src/tools/FileEditTool/staleEdit.test.ts`

```text
(pass) external changes number later hunks using the current file
(pass) Edit rechecks file contents and notebook type when it applies the edit
(pass) Edit preserves untouched line endings in mixed files
(pass) Edit rechecks the current text at write time and preserves unrelated external lines
```

### 11 · `src/tools/BashTool/descriptionAlias.test.ts`

```text
(pass) Bash normalizes its description alias without changing the original tool call
(pass) an explicit Bash description takes precedence and keeps its type check
(pass) Bash advertises its canonical schema and validates rewritten arguments
```

### 12 · `src/tools/FileReadTool/pages.test.ts`

```text
(pass) a cancelled page read stops before inspecting the PDF or starting Poppler
(pass) Poppler errors display the requested path without classifying its folder names
(pass) the diagnostic outside the file name still determines the cause
(pass) Read omits blank pages from execution input and preserves the original tool call
(pass) Read preserves nonblank page strings and advertises an optional string
(pass) hook rewrites use the same normalization and still reject malformed and oversized ranges
(pass) PDF lists preserve ascending ranges and count all selected pages against the limit
(pass) Read drops nonpositive numeric limits before hooks and keeps its public positive-integer schema
(pass) Read ignores a model-supplied description without advertising it or accepting other keys
(pass) Read unwraps a single range value before checking bounds and the length alias
(pass) Read normalizes only a scalar model offset in history, before range repair
```

### 13 · `src/tools/GrepTool/repairGrepInput.test.ts`

```text
(pass) only unambiguous grep flags repair to valid public parameters
(pass) repair an unambiguous file_path before flags without changing the raw call or public schema
```

### 14 · `src/tools/FileReadTool/binaryExtensions.test.ts`

```text
(pass) Read routes binary document and image extensions before decoding text
```

### 15 · `src/tools/GrepTool/searchResults.test.ts`

```text
(pass) search path errors are only raised during authorized execution
(pass) Grep rejects null bytes before path expansion
(pass) search failure and partial stdout never become a successful empty or partial list
(pass) file pagination distinguishes shown, total, zero matches and a page beyond the end
(pass) line anchors handle Windows and Unix input while explicit carriage returns search raw endings
(pass) count mode preserves full totals across pagination and names matching lines vs occurrences
(pass) only-matching retrieves text from long lines, and content totals survive an empty page
(pass) Grep and Glob explicitly warn about partial rows without claiming complete totals
(pass) Glob reports the complete matching count before applying its display limit
(pass) search exclusions follow the directory through aliases in both directions
(pass) search roots can consume a wildcard directory in a read denial
(pass) rooted globs in a subdirectory still respect workspace read exclusions
(pass) count and content paginate in path order, preserving lines, context and CRLF
(pass) a late binary notice keeps earlier matches on the same page
(pass) zero symmetric context leaves explicit sides active and positive context takes precedence
```

### 16 · `src/utils/readFileSize.test.ts`

```text
(pass) a decoder failure in a chunk or final flush rejects without hanging the reader
(pass) whole-file size errors report the file size on both sides of the streaming threshold
```

### 17 · `src/tools/BashTool/commandSemantics.test.ts`

```text
(pass) cat with inline input does not count as reading a file
(pass) file writes and deletes do not collapse into read or search summaries
(pass) sleep with arguments stays in the foreground only when it leads the command
(pass) distinguishes a killed process from an ordinary search exit code
(pass) interprets simple assignment prefixes for search and diff commands
```

### 18 · `src/utils/globFilters.test.ts`

```text
(pass) dot-relative patterns are rooted, including exclusions
(pass) Grep splits comma and whitespace lists but preserves brace alternatives
```

### 19 · `src/utils/turnInputQueue.test.ts`

```text
(pass) foreground inboxes isolate sessions, close atomically, and preserve cancelled inputs
(pass) accepted input is incorporated before the next model request and closing rejects late arrivals
(pass) handoff backgrounds only a registered foreground agent, including a late registration
(pass) full Stop kills only live handed-off shells in this session, once
```

### 20 · `src/utils/attachments.fileChanges.test.ts`

```text
(pass) history retains only the text selected by the user, not automatic compact reads
(pass) history retains the directory listing without consulting the directory again
(pass) ranged mentions and successive external saves each deliver the selected lines and one change reminder
(skip) a pipe substituted before stat does not consume the edited file snapshot
(skip) a pipe substituted after stat does not consume the edited file snapshot
(pass) unchanged files, whole-file mentions and edits without a mention
(pass) mentions after a partial read attach the requested lines or the full file
(pass) only a range reaching EOF before its limit can suppress another mention
(pass) a first ranged mention discloses only the selection
(pass) denied reads neither attach the range nor disclose external edits
(pass) if a full reread exceeds its budget, a range cannot make an old whole-file write current
(pass) the truncated attachment retry stays inside the requested range
(pass) finishing an attachment read cannot restore a discarded session baseline
(pass) changed image attachments reject a link replaced after the first stable read
(pass) oversized text mentions carry the size without marking the file read
(pass) an unpublished first page cannot make the next file mention appear already read
(pass) a failed bounded retry only reports size for a size or token error
```

### 21 · `ui/tests/file-mention.test.ts`

```text
(pass) encodes selections for the runtime mention parser
(pass) tracks the mention at the caret and lets a quoted directory continue
```

### 22 · `src/utils/hooks/bashCondition.test.ts`

```text
(pass) checks each command without requiring AST permissions to be enabled
(pass) distinguishes nested commands from literal text and other arguments
(pass) resolves standalone HOME arguments without expanding arbitrary variables
(pass) keeps hooks active on ambiguous expansion, wrappers and parser limits
```

### 23 · `src/utils/toolResultStorage.bounded.test.ts`

```text
(pass) temporary cleanup leaves reused, edited and replaced files alone
(pass) bounded UTF-8 previews and storage preserve characters and disclose truncation
(pass) bounded file snapshots leave source logs unchanged and remain independent of later writes
(pass) replays are content-checked, concurrent writers share a complete result, and links are rejected
(pass) cancellation and non-regular sources do not publish a result
(pass) truncated JSON uses a text file and every result instruction describes only the saved portion
(pass) complete output stays readable, traversal IDs are contained, and disk failure returns a bounded preview
(pass) blocking hook errors keep both ends and save the full reason above the threshold
(pass) a blocked snapshot directory cannot discard a hook denial or claim a saved log
(pass) oversized hook output is persisted with a bounded model preview
(pass) hooks on one call retain distinct context and only reuse matching snapshots
(pass) partial hook outputs use fresh paths and disclose truncation
(pass) hook output storage failure keeps a bounded preview
(pass) Bash and PowerShell adapters retain snapshot completeness in model-facing results
```

### 24 · `src/services/mossConfiguration.test.ts`

```text
(pass) project retention rejects zero without changing the saved configuration
(pass) configuration schema is generated from the runtime and project writes preserve unrelated keys
```

### 25 · `src/utils/cleanup.project.test.ts`

```text
(pass) history retention can be omitted or configured in whole positive days
(pass) no expiry without a period, then expire only files older than configured
(pass) session expiry only prunes old child transcripts after their parent has gone
(pass) expiry does not traverse a linked results directory
(pass) session cleanup excludes project memory and reserved storage
```

### 26 · `src/utils/promptShellExecution.test.ts`

```text
(pass) mask blocks, repeated inline forms, and preserve literal Markdown
(pass) managed disable wins before resolving shell permissions
```

### 27 · `src/utils/__tests__/concurrentSessions.storage.test.ts`

```text
(pass) retains a large skill listing in the main transcript and resumes without resending
(pass) announces only changed descriptions in the receiving history, including after compaction
(pass) preserves legacy listings only in the receiving agent transcript
(pass) exit metadata does not recreate a deleted transcript or skip other sessions
(pass) continues draining other sessions when one transcript cannot be appended
(pass) separates the first queued record from an unterminated tail only on append
(pass) keeps the separator through desktop retry and isolates synchronous metadata writes
(pass) concurrent session storage isolation > routes interleaved appends from two sessions to their own files
(pass) concurrent session storage isolation > removeTranscriptMessage in one session never touches the other file
(pass) reports missing ancestry and cycles, and accepts a real root or a compression boundary
(pass) restores persisted parallel hook context once and only for the matching tool turn
(pass) recovers a missing parent within five seconds on the same side of the transcript
(pass) skips already visited candidates across repeated breaks at the same timestamp
(pass) reconnects a cyclic parent to an earlier turn without repeating a message
(pass) keeps timestamp candidates when prefiltering a large transcript encounters a missing parent
(pass) resumes the active main branch while leaving all branches available for listing
(pass) breaks timestamp ties after compaction using transcript order
(pass) retains the last matching leaf when no leaf has a readable timestamp
```

### 28 · `src/utils/permissions/permissionSetup.test.ts`

```text
(pass) workspace permission initialization > managed-only reload revokes temporary grants but preserves CLI and session restrictions
(pass) workspace permission initialization > embedded refresh updates directory and deny together in just one session
(pass) workspace permission initialization > relative settings paths are revoked against their original base
(pass) workspace permission initialization > only settings-backed directories follow the settings list
(pass) workspace permission initialization > initializes CLI permissions without desktop workspace directories
(pass) workspace permission initialization > preserves explicitly supplied desktop workspace directories
(pass) bypass permissions setting > allows the CLI mode when the setting is absent
(pass) bypass permissions setting > blocks the CLI mode when disabled in settings
(pass) bypass permissions setting > downgrades direct bypass initialization when disabled
```

### 29 · `src/services/api/__tests__/retryBudget.test.ts`

```text
(pass) one logical request shares attempt and monotonic wait accounting across retry loops
(pass) long Retry-After ends immediately instead of sleeping or retrying earlier than requested
(pass) short Retry-After values cannot defeat exponential backoff
(pass) explicit capacity refusals stop before retry, overload recovery or fallback
(pass) unattended persistent retry remains bounded and reports its actual attempts and allowance
(pass) retry events contain bounded wait facts and cancellation prevents the next attempt
(pass) thinking compatibility retry consumes the same hard attempt limit
```

### 30 · `src/tools/BashTool/exactWhitespace.test.ts`

```text
(pass) Bash prefix and wildcard rules honor horizontal whitespace and word boundaries
(pass) wildcard rules keep the original quote style when matching whitespace
(pass) exact allow rules require the original horizontal spacing
```

### 31 · `src/tools/BashTool/pipeDeny.test.ts`

```text
(pass) pipeline deny precedes the directory change prompt for cd sub | cd sub | echo ok
(pass) pipeline deny precedes the directory change prompt for cd sub | git --version
(pass) Read deny takes precedence over approval for find . -name rules/*.txt
(pass) Read deny takes precedence over approval for grep -v rules/* example.txt
(pass) Read deny takes precedence over approval for grep -e rules/one.t?t example.txt
(pass) Read deny takes precedence over approval for rg -g rules/one.[t]xt HELLO example.txt
(pass) Read deny takes precedence over approval for grep -f rules/*.missing example.txt
(pass) Read deny takes precedence over approval for git grep -e rules/*.txt -- example.txt
(pass) Read deny takes precedence over approval for grep -e "rules"/*.txt example.txt
(pass) Read deny takes precedence over approval for grep -e rules/*.txt example.txt | wc -l
(pass) quoted and escaped patterns stay literal, including beside a separate glob
(pass) a glob checks its directory without enumerating files or inferring approval
(pass) outside-directory blocking follows current settings and explicit workspace roots
```

### 32 · `src/utils/__tests__/desktopPermissionMode.test.ts`

```text
(pass) desktop bypass permission mode > considers non-interactive tools for auto-approval in allow-all mode
(pass) desktop bypass permission mode > preserves tools that collect user input
(pass) desktop bypass permission mode > uses the normal permission pipeline in default mode
(pass) desktop bypass permission mode > checks specific denials even when the whole tool normally prompts
```

### 33 · `src/utils/exportFile.test.ts`

```text
(pass) competing exports publish only one complete transcript and leave no staging files
(pass) only explicit overwrite replaces an existing export and preserves its permissions
(pass) exports honor absolute and home-relative paths and keep the supplied extension
```

### 34 · `src/utils/settings/hookValidation.test.ts`

```text
(pass) future events do not discard sibling settings, including after a cache reset or a write
(pass) an all-unknown hook map disappears only from the effective settings
(pass) an unsupported configuration containing a guard remains invalid
(pass) an explicit settings replacement still removes omitted events
(pass) salvages malformed ordinary matchers and entries in order and preserves them on writes
(pass) drops a malformed hooks field or null event on write, but preserves other rejected event values
(pass) keeps malformed approval hooks under strict validation while processing ordinary events
```

### 35 · `src/utils/__tests__/undiciCompat.test.ts`

```text
(pass) accepts bare HTTPS proxy hosts in non-terminal processes without changing other URLs
(pass) Undici dispatcher compatibility > lets the SDK time model requests under Bun while retaining the ordinary fetch options
(pass) Undici dispatcher compatibility > wraps a current dispatcher for runtimes using the legacy fetch handler contract
(pass) Undici dispatcher compatibility > keeps the dispatcher when the runtime does not expose the compatibility wrapper
```

### 36 · `src/services/tools/toolHooks.rewrites.test.ts`

```text
(pass) plan approval echoes are not edits and real edits stay validated
(pass) hook rewrites are checked before permission approval, including value constraints
(pass) only hook answers drop unknown fields, including inside arrays
(pass) a hook ask respects deny on the effective input without opening a prompt
(pass) permission rewrites and in-place mutation cannot bypass final validation
(pass) final arguments are checked against deny rules and newly applicable ask rules
(pass) a second approval rewrite is rejected instead of looping or executing a different action
(pass) valid collected answers survive, and reserved sed edits only enter through permission callbacks
(pass) cancel during permission preparation prevents an allowed result from reaching execution
```

### 37 · `src/utils/ripgrepFallback.test.ts`

```text
(pass) concurrent searches recover when the bundled ripgrep disappears
```

### 38 · `src/utils/hooks.preCompact.test.ts`

```text
(pass) PreCompact bounds each instruction before joining hooks and displaying their output
(pass) a blocked auto compact preserves the callback reason and issues one warning
```

### 39 · `src/tools/WebFetchTool/pagination.test.ts`

```text
(pass) cursor uses converted UTF-16 offsets and preserves surrogate pairs across three pages
(pass) dotless hosts explain the refusal without sending a request or echoing credentials
(pass) WebFetch checks the URL length before parsing it or requesting permission
(pass) schema accepts the original call and rejects invalid offsets
(pass) cache hits retain one page version, cache misses disclose refetch, EOF skips the model
(pass) WebFetch uses its configured lifetime for reads, its tool description and idle cache eviction
(pass) cross-host redirects preserve the requested cursor for the next permission check
(pass) WebFetch shares one deadline across redirect hops and preserves caller cancellation
(pass) a binary response retains the complete attachment on a continuation request
(pass) untyped PDF responses persist with a readable suffix and unchanged bytes
(pass) offsets address converted HTML text using the original URL cache key
(pass) keeps connection failures from all addresses when Axios wraps an empty aggregate
(pass) HTML conversion accepts mixed-case MIME types without rewriting the header
(pass) HTML conversion omits style, script, noscript and iframe content before pagination
(pass) HTML conversion limits the parser input in UTF-16 units and reports the full download size
(pass) table rows keep empty columns, inline breaks and literal pipes
```

### 40 · `src/utils/shell/bashProvider.test.ts`

```text
(pass) Bash refuses to replay a command in the launch directory after losing its cwd
(pass) Bash recovers a missing launch directory without replaying the command or moving another session
(pass) bash runs the command after a trailing hook comment
(skip) zsh runs the command after a trailing hook comment
(skip) zsh passes leading equals signs literally in Bash tool commands
```

### 41 · `src/utils/permissions/hookMode.test.ts`

```text
(pass) hook updates cannot enable unavailable bypass or persist it for later
```

### 42 · `src/tools/AgentTool/agentMcp.test.ts`

```text
(pass) strict mode only keeps explicit main agent inline servers
(pass) explicit subagents are exempt only from the strict source restriction
(pass) project inline servers require trust even for headless sessions
(pass) agent inline servers have a single name and cannot claim host transports
```

### 43 · `src/utils/hooks.duration.test.ts`

```text
(pass) post-tool hook schemas preserve zero duration and accept callers without timings
```

### 44 · `src/utils/subprocessEnv.test.ts`

```text
(pass) session subprocess environment > adds connector credentials only inside the active session context
(pass) session subprocess environment > replaces root connector credentials with the worker assignment
(pass) child telemetry filtering is independent of the credential scrub flag (0)
(pass) child telemetry filtering is independent of the credential scrub flag (1)
```

### 45 · `src/utils/process.stdin.test.ts`

```text
(pass) piped text limit counts decoded characters across chunks (extra: 0)
(pass) piped text limit counts decoded characters across chunks (extra: 1)
```

### 46 · `src/services/mcp/structuredImages.test.ts`

```text
(pass) structured MCP results retain images and omit duplicate fallback text
```

### 47 · `src/services/mcp/mcpShellCommand.test.ts`

```text
(pass) MCP command paths and arguments are quoted independently
(pass) POSIX shell prefix preserves argument boundaries
```

### 48 · `src/services/mcp/liveToolCatalog.test.ts`

```text
(pass) a transient failure on a later page restarts the whole walk
(pass) permanent discovery errors and cancellation do not retry
(pass) complete pagination commits atomically; failure keeps old schema and revision marked stale
(pass) repeated cursors end discovery after the last unique page
(pass) duplicate names and malformed schemas cannot replace a complete catalog
(pass) concurrent refresh is coalesced; cancellation after a page prevents commit
(pass) empty completed catalog is a real deletion; bounded timeout leaves prior snapshot intact
(pass) notifications during a refresh discard the candidate and coalesce into one fresh read
```

### 49 · `src/utils/permissions/planWrite.test.ts`

```text
(pass) plan writes still ask after allow rules, hook approval or a switch from bypass
```

### 50 · `src/services/mcp/projectConfig.test.ts`

```text
(pass) reserved desktop server cannot start via direct inspection or cached discovery
(pass) reserved workspace server warns without affecting siblings or source configuration
(pass) configuration errors identify fields without repeating values
(pass) explicit CLI config keeps SDK servers and reports invalid siblings
(pass) shell parameter operators survive MCP expansion without missing-variable warnings
(pass) project file warnings isolate invalid entries without relaxing managed validation
```

### 51 · `src/query/stopHookLimit.test.ts`

```text
(pass) stop hook cap uses the integer environment setting, including disabled limits
(pass) only goal bookkeeping preserves consecutive stop blocks across tools
```

### 52 · `src/services/mcp/promptArguments.test.ts`

```text
(pass) reserved MCP names still discover prompts but do not expose commands
(pass) MCP prompts receive positional arguments without shell expansion
```

### 53 · `src/services/mcp/discoveryPages.test.ts`

```text
(pass) resource and prompt discovery follows cursors even through empty pages
(pass) discovery does not publish a partial list on failure or walk endlessly
```

### 54 · `src/cli/handlers/mcpInspection.test.ts`

```text
(pass) MCP display preserves variable names without showing defaults
(pass) health details are single-line, deduplicated and redact configured values
(pass) sensitive header and environment names are masked without hiding ordinary values
(pass) health checks require explicit approval from a trusted source
```

### 55 · `src/utils/settings/mcpPolicyValidation.test.ts`

```text
(pass) unrelated writes preserve rejected MCP entries on disk
(pass) invalid MCP entries preserve managed policy and an empty allowlist
```

### 56 · `src/services/mcp/descriptionLimit.test.ts`

```text
(pass) MCP descriptions preserve complete UTF-16 pairs at the limit
```

### 57 · `src/services/mcp/mcpTimeout.test.ts`

```text
(pass) server timeouts take precedence from 1000ms and stay within timer limits
(pass) progress timeout resets idle deadline but never moves total deadline
(pass) first-byte deadline is used before any progress arrives
(pass) elicitation timeout is distinguishable from an accepted response
```

### 58 · `ui/tests/desktop-mcp-settings.test.ts`

```text
(pass) desktop MCP settings > normalizes stdio and streamable HTTP server configs
(pass) desktop MCP settings > preserves explicit true and false across desktop settings reloads
(pass) desktop MCP settings > drops malformed entries without discarding valid servers
```

### 59 · `src/utils/settings/managedPreferences.test.ts`

```text
(pass) invalid managed preferences do not discard valid policies
```

### 60 · `src/utils/hooks/fileCondition.test.ts`

```text
(pass) directory globs are relative to the hook cwd unless recursion is explicit
(pass) file hooks respect the home root and keep absolute and dotfile patterns
```

### 61 · `src/skills/qualifyNestedSkill.test.ts`

```text
(pass) only a colliding nested project skill takes the relative directory name
(pass) do not qualify a duplicate root, outside directory or already occupied name
(pass) all colliding directories need qualification even without a root skill
(pass) a different project cannot claim a short name or force a collision
(pass) a nested skill with paths cannot replace an active conditional skill
```

### 62 · `src/utils/fileWriteVerification.test.ts`

```text
(pass) interrupted in-place saves recover original bytes and preserve concurrent edits
(pass) failed publication only falls back for supported rename errors
(pass) text writes verify published byte length after encoding and line-ending conversion
```

### 63 · `src/utils/configBackup.test.ts`

```text
(pass) MCP edits never bypass a held config lock and retry on release
(pass) prefers a snapshot with saved state over newer blank and damaged files
(pass) ranks account metadata, other settings and partial copies when no snapshot has saved state
(pass) scans legacy paths only when the new directory has no candidate
(pass) keeps a nonblank copy reaching the read limit as a candidate without parsing the prefix
(pass) startup accepts a blank global config only when there is no backup to recover
(pass) background config writes respect another process holding the lock, including first creation
(pass) a failed config re-read skips the save and allows a later retry
(pass) a startup I/O error protects the config even after the disk recovers
(pass) shutdown after invalid startup configuration preserves the file through both kinds of config save
(pass) a global config save preserves malformed project entries while removing legacy history
```

### 64 · `src/query/silentReply.test.ts`

```text
(pass) only completed replies without visible text can be nudged
(pass) background requests do not need a visible reply
(pass) a structured result suppresses nudges only until the next user request
```

### 65 · `src/utils/hooks/matchers.test.ts`

```text
(pass) simple hook lists match exact tool names with mixed separators
(pass) regex hook patterns keep commas, alternations and invalid pattern handling
(pass) hyphenated hook names match exactly unless an explicit regex is used
```

### 66 · `src/services/mcp/projectConfigEdits.test.ts`

```text
(pass) MCP toggles ignore non-array disable lists and repair them on explicit changes
(pass) discovered MCP configs enforce the project edit size limit, dynamic inputs are separate
(skip) MCP discovery and edits refuse pipes and devices, preserving ordinary symlinks
(pass) project MCP edits preserve unrelated raw settings and refuse malformed files
(pass) adding a server refuses a flat plugin server list until its owner chooses a format
```

### 67 · `src/services/mcp/rootChanges.test.ts`

```text
(pass) only changed ordinary roots notify once and keep the workspace first
```

### 68 · `src/utils/process.stdout.test.ts`

```text
(pass) stdout error ENOSPC during shutdown (local print: true)
(pass) stdout error EDQUOT during shutdown (local print: true)
(pass) stdout error EPIPE during shutdown (local print: true)
(pass) stdout error EIO during shutdown (local print: true)
(pass) stdout error ENOSPC during shutdown (local print: false)
(pass) shutdown delivers the last JSON record to a pipe reader
(pass) stdout drain scales with unconfirmed UTF-8 bytes and caps at thirty seconds
```

### 69 · `src/cli/structuredIO.test.ts`

```text
(pass) malformed stream input reports the type and size without echoing the payload
(pass) model error responses preserve the request, rejection code and unchanged model
(pass) blank CRLF and whitespace lines do not interrupt stream-json input
(pass) measure the unfinished line, not the whole chunk, and drain a final line without LF
(pass) prepend during a fragmented message keeps the original input intact
```

### 70 · `src/tools/WebFetchTool/summary.test.ts`

```text
(pass) the page reader requires a text answer and preserves the text of a successful reply
(pass) an API error from the page reader is a failed tool call
```

### 71 · `src/tools/WebSearchTool/backend.test.ts`

```text
(pass) WebSearch backend selection > orders explicit credentials before detected native search
(pass) WebSearch backend selection > does not expose WebSearch when no configured or detected backend exists
(pass) WebSearch backend selection > honors an explicitly selected external provider
(pass) WebSearch backend selection > uses the desktop session capability instead of a model-name heuristic
(pass) native search keeps partial results and reports a model error when no results arrived
(pass) external WebSearch providers > calls Tavily directly and preserves result snippets
(pass) external WebSearch providers > calls Brave directly with domain filters
```

### 72 · `src/utils/fsOperations.readBytes.test.ts`

```text
(pass) bounded byte reads accept the exact limit and reject overflow instead of returning a prefix
(pass) sync settings reads enforce both the reported and actual byte limit
(pass) reads are bounded even when the file grows after fstat
(pass) rejects directories, missing files and cancelled reads
(pass) sync and async edit reads bound data from files reporting size zero
(skip) a FIFO does not block the bounded read before its type is checked
```

### 73 · `src/cli/printResume.test.ts`

```text
(pass) SessionStart accepts fork as a distinct source and rejects unknown sources
(pass) print resume keeps the startup environment for the default project only
(pass) resume hooks use the selected session without switching other tasks
```

### 74 · `src/utils/fileHistory.rewind.test.ts`

```text
(pass) file history rewind > rewind checks real parents before restoring or removing files
(pass) file history rewind > skips hard links on restore and deletion
(pass) file history rewind > skips symbolic links on restore and deletion
(pass) file history rewind > publishes complete backups once and refuses to rewind from a truncated copy
(pass) file history rewind > requires the saved copy of a missing file only if the file existed at the checkpoint
(pass) file history rewind > CLI resume finds earlier backups while desktop reads from its own session directory
(pass) file history rewind > keeps a file put back after a non-creating edit found it missing
(pass) file history rewind > rechecks the first backup before writing and keeps the backup on a write error
(pass) file history rewind > restores every original file when a later backup cannot be applied
```

### 75 · `src/utils/__tests__/desktopTranscriptWrites.test.ts`

```text
(pass) holds partial UTF-8 writes and serializes retries without duplicating bytes or crossing files
```

### 76 · `ui/tests/session-history-service.test.ts`

```text
(pass) preserves delivery receipts across transcript refresh without matching repeated prompt text
(pass) keeps all three observed outputs after canonical JSONL replaces the live user UUID and after restart
(pass) recovers the latest valid local transcript after interruption and persists its engine ID
(pass) keeps cached history when recovery only finds an unrelated transcript and skips remote drafts
(pass) uses the snapshot fallback when JSONL is absent and restores snapshot metadata
(pass) shows cached history while the transcript is missing and retries when it appears
(pass) applies a pending rewind as an explicit history replacement
(pass) defers transcript replacement during active background work, then invalidates the stale runtime
(pass) does not replace a more complete turn with a partially written transcript
(pass) reloads old compaction summaries for details without turning them into visible user messages
(pass) recovers annotation cards from engine JSONL without showing hidden model context
(pass) retains the readable desktop copy when the agent transcript contains only metadata
```

### 77 · `src/services/tools/unparsedToolInput.test.ts`

```text
(pass) unparseable tool arguments fail before permissive schemas and authorization
```

### 78 · `src/utils/messagesNormalization.test.ts`

```text
(pass) discard malformed text but preserve valid text, thinking and signatures from a gateway
(pass) overlong tool names fit the wire limit without dispatching a matching prefix
(pass) tool history repairs malformed parameter names without editing the original input
(pass) tool history keeps the last parameter when repaired names collide
(pass) invalid streamed parameters cannot turn into an empty tool call
(pass) malformed tool names get an unavailable name without changing sibling calls
(pass) a thinking history reset preserves new signatures and old text across resume
(pass) wrap non-object tool inputs only in API history and bound the preview
(pass) empty text cannot turn an orphaned thinking block into a standalone reply
(pass) remove only empty text beside valid assistant blocks without rewriting history
(pass) send error images with a failure notice without changing the transcript
(pass) assistant response boundaries > keeps repeated df requests after the previous answer when response ID is undefined
(pass) assistant response boundaries > keeps repeated df requests after the previous answer when response ID is null
(pass) assistant response boundaries > keeps repeated df requests after the previous answer when response ID is ""
(pass) assistant response boundaries > does not replay the summary instruction after successful edits in an older transcript
(pass) assistant response boundaries > still merges streamed blocks with a real shared response ID across tool results
(pass) assistant response boundaries > preserves all results for adjacent blocks from an older stream without IDs
```

### 79 · `src/tools/AgentTool/agentTrust.test.ts`

```text
(pass) trust in a child workspace does not authorize a parent agent
```

### 80 · `src/services/mcp/headersHelper.test.ts`

```text
(pass) a plugin header helper receives context without inheriting test credentials from execa
```

### 81 · `src/entrypoints/cli.test.ts`

```text
(pass) a deleted working directory gives an actionable error without breaking --version
(pass) rejects --await-initialize --worktree sample --tmux before starting a session
(pass) rejects -w sample --tmux=classic --await-initialize before starting a session
(pass) rejects --tmux --await-initialize --worktree=sample before starting a session
(pass) rejects --await-initialize --bg before starting a session
(pass) rejects --background --await-initialize before starting a session
```

### 82 · `src/services/api/__tests__/streamingFallback.test.ts`

```text
(pass) token counting bounds each attempt without extending a shorter timeout or limiting chat
(pass) fast model title generation lets the endpoint choose reasoning and retains JSON output
(pass) tool summaries never expose API errors as successful labels
(pass) away summary leaves reasoning to the configured endpoint
(pass) prompt hooks preserve reasoning and still honor negative decisions
(pass) agent generator omits forced thinking and accepts a complete definition
(pass) native search leaves room for reasoning and requires actual search results
(pass) a parameter error is not evidence of unsupported native search
(pass) independent stream recovery policy > bounds tool search recovery for 400 ToolSearch is not supported
(pass) independent stream recovery policy > bounds tool search recovery for 422 invalid request
(pass) independent stream recovery policy > bounds tool search recovery for 400 prompt is too long
(pass) independent stream recovery policy > bounds tool search recovery for 403 forbidden
(pass) independent stream recovery policy > non-streaming max_tokens keeps the recovered reply before the continuation signal
(pass) independent stream recovery policy > non-streaming model_context_window_exceeded keeps the recovered reply before the continuation signal
(pass) independent stream recovery policy > a missing tool id triggers recovery before emitting an unpairable tool call
(pass) independent stream recovery policy > never replays a closed tool after content_block_stop
(pass) independent stream recovery policy > never replays a closed tool after content_block_delta
(pass) independent stream recovery policy > never replays a closed tool after content_block_start
(pass) independent stream recovery policy > a different tool id may reuse an index
(pass) independent stream recovery policy > retain interrupted text for continuation
(pass) independent stream recovery policy > recognize a duplicate stop for a completed text block
(pass) independent stream recovery policy > retain the completed text when the next content_block_delta lacks a start
(pass) independent stream recovery policy > retain the completed text when the next content_block_stop lacks a start
(pass) independent stream recovery policy > a missing start before any output still falls back
(pass) independent stream recovery policy > accept message_stop without a terminal delta
(pass) independent stream recovery policy > accept a terminal delta without message_stop
(pass) independent stream recovery policy > finalizes all streamed blocks with captured native usage despite zero billing placeholders
(pass) independent stream recovery policy > 404 recovery shares the streaming request attempt budget
(pass) independent stream recovery policy > an emitted tool call prevents automatic replay even when recovery is enabled
(pass) independent stream recovery policy > streaming tools %s and recovery disabled %s are independent
(pass) independent stream recovery policy > streaming tools %s and recovery disabled %s are independent
(pass) independent stream recovery policy > streaming tools %s and recovery disabled %s are independent
(pass) independent stream recovery policy > streaming tools %s and recovery disabled %s are independent
(pass) independent stream recovery policy > legacy settings recover empty HTTP 200 after a previous tool succeeded
(pass) independent stream recovery policy > legacy settings recover non-SSE HTTP 200 after a previous tool succeeded
(pass) independent stream recovery policy > legacy settings recover message_start only after a previous tool succeeded
(pass) independent stream recovery policy > legacy settings recover unfinished tool arguments after a previous tool succeeded
(pass) independent stream recovery policy > keeps the explicit environment opt-out authoritative
(pass) independent stream recovery policy > an explicit opt-out prevents recovery from replaying an emitted tool call
(pass) independent stream recovery policy > the opt-out still permits a fresh call with the same tool and arguments
(pass) independent stream recovery policy > a valid empty end_turn does not trigger recovery
(pass) independent stream recovery policy > a failed fallback reports an error once instead of looping
```

### 83 · `src/tools/FileWriteTool/largeUpdate.test.ts`

```text
(pass) Write skips the diff above the old text limit and still counts the replaced lines
```

### 84 · `src/services/mcp/sessionRoots.test.ts`

```text
(pass) ordinary MCP roots are validated within each session and encoded once
```

### 85 · `src/utils/settings/projectEnvironment.test.ts`

```text
(pass) projectSettings cannot redirect directories, hook scripts or attachment preferences
(pass) localSettings cannot redirect directories, hook scripts or attachment preferences
```

### 86 · `src/services/mcp/managedConfig.test.ts`

```text
(pass) reconnect requires an explicit enable and gives managed policy priority
(pass) reconnect rechecks current policy for settings servers only
(pass) MCP URL policies fold host case without folding paths or queries
(pass) broken managed MCP files retain exclusive control and warn once
(pass) managed MCP discovery distinguishes inaccessible ancestors from failed reads
```

### 87 · `src/utils/sandbox/sandboxRules.test.ts`

```text
(pass) Windows sandbox paths retain UNC separators without changing tool-wide rules
(pass) sandbox keeps nested and escaped parentheses in filesystem rules
```

### 88 · `src/utils/permissions/filePattern.test.ts`

```text
(pass) a broken pattern only guards its literal path and cannot grant access
(pass) a broken file pattern does not affect other rules
(pass) exceptions to restrictions only apply to their own source
(pass) rooted restrictions follow directory links without granting access
```

### 89 · `src/utils/rewindFileTracking.test.ts`

```text
(pass) rewind drops paths used by removed file tools and attachments, including nested instructions
(pass) the path budget keeps startup instructions and discards unaccounted reads on overflow
```

### 90 · `src/utils/settings/permissionPathHint.test.ts`

```text
(pass) ambiguous escaped parentheses explain how to spell a file path
```

### 91 · `src/services/tools/pathDenials.test.ts`

```text
(pass) report path-scoped Read denial once, without prompting or mutating input
(pass) report path-scoped Edit denial once, without prompting or mutating input
(pass) report path-scoped Write denial once, without prompting or mutating input
```

### 92 · `src/services/api/nonStreamingReply.test.ts`

```text
(pass) recover a complete Messages reply served as plain text exactly once
(pass) keep non-message responses on the existing error path
```

### 93 · `src/services/mcp/listChangeHandler.test.ts`

```text
(pass) list changes during requests back off to 30 seconds, then reset after a quiet refresh
(pass) a failed request releases the slot and stale timers never refresh a replacement transport
(pass) separate list kinds do not block one another
```

### 94 · `src/utils/ripgrep.errors.test.ts`

```text
(pass) tool searches distinguish spawn resource failures from empty results
(pass) other system errors and partial results do not claim the search never started
(pass) an unreadable search root distinguishes permission failures from retryable errors
(pass) other diagnostics do not imply an unreadable search root
(pass) unexpected exit with no results requests a retry without quoting process diagnostics
(pass) an unexpected exit after output does not claim no results were read
(pass) timeout with partial stdout is still an error, and preserves only complete lines
(pass) tool searches preserve only complete records and distinguish cancellation
(pass) timeout without a complete line fails and partial count records use the normal parser
(pass) a buffer overflow with a kill signal does not turn into usable timeout results
(pass) buffer exhaustion preserves a newline-terminated last row but never returns success
```

### 95 · `src/cli/sessionCostState.test.ts`

```text
(pass) restore the latest valid cost snapshot for the source session only
```

### 96 · `src/utils/permissions/filesystemPathExplanation.test.ts`

```text
(pass) symlink permission explanations expose the canonical target
(pass) a settings symlink protects its target path
(pass) symlinked writes outside the workspace remain prompts under auto-edit and tool-wide allow
(pass) isolated workers can replace inherited working directories with a hard scope
```

### 97 · `src/utils/settings/boundedSettings.test.ts`

```text
(pass) cold concurrent Windows writers retain all permission rules
(pass) settings never merge without the file lock and release it on error or a no-op
(pass) settings keep scalars at depth 64 and skip deeper containers
(pass) deep arrays keep their positions and leave sibling permission rules active
(pass) saving another setting drops deep values but keeps unrelated raw fields
(pass) accepts 64 container levels including the root without warnings
(pass) accepts the byte limit and leaves an oversized file untouched on update
(skip) a settings file replaced by a pipe cannot block or be overwritten
```

### 98 · `src/tasks/LocalShellTask/completion.test.ts`

```text
(pass) background status retains the meaning of non-error exit codes
(pass) errors, signals and interrupted commands cannot become benign search results
```

### 99 · `src/utils/messages/mappers.test.ts`

```text
(pass) stream-json history accepts assistant text and preserves existing blocks
(pass) stream-json assigns distinct transcript and response IDs to injected tool calls
(pass) history drops standalone placeholders and retains siblings of a substantive response
```

### 100 · `src/utils/permissions/shellRuleMatching.test.ts`

```text
(pass) rejects NUL in rules before interpreting internal escape markers
(pass) many wildcard segments finish even when the final word differs
(pass) anchors both ends and consumes each segment once
(pass) retains escaped literals and case insensitive comparisons
```

### 101 · `src/tools/fileToolPath.test.ts`

```text
(pass) path backfill preserves invalid input for validation and expands ordinary paths
(pass) invalid paths fail the tool before pages, permissions, or filesystem access
```

### 102 · `src/tools/AgentTool/agentsFlag.test.ts`

```text
(pass) agent CLI rejects invalid entries together and keeps empty prompts
(pass) agent CLI bounds diagnostics and strips control characters
(pass) agent files require print mode, preserve BOM JSON and validate on resume
(pass) agent launch file and its real path are protected independently of ordinary files
```

### 103 · `src/utils/settings/managedBooleanLocks.test.ts`

```text
(pass) managed lock fallbacks preserve sibling restrictions and stay scoped to managed reads
(pass) device policy handles quoted booleans, null and invalid values per field
```

### 104 · `src/skills/managedSkillPermissions.test.ts`

```text
(pass) cached skills follow managed permission policy at invocation time
```

### 105 · `src/skills/reservedSkillName.test.ts`

```text
(pass) local skills and commands cannot claim the anthropic-skills namespace
```

### 106 · `src/cli/handlers/mcpAdd.test.ts`

```text
(pass) stdio preserves child flags, empty values and the last environment assignment
(pass) HTTP accepts the alias, repeated headers and OAuth settings
```

### 107 · `src/utils/processUserInput/blankPrompt.test.ts`

```text
(pass) non-interactive whitespace gets a local warning before attachments and prompt hooks
(pass) local command failures return their error text to non-interactive callers
(pass) SDK prompts ending in an image load automatic context without replaying earlier mentions
(pass) SDK image failures leave the surrounding prompt and valid images in place
```

### 108 · `src/utils/hooks/hookOutputDrain.test.ts`

```text
(pass) hook output distinguishes normal EOF and a stream closed without EOF
(pass) quiet inherited pipes may return ordinary text, but cannot supply an unfinished document
```

### 109 · `src/tools/FileEditTool/specialTargets.test.ts`

```text
(skip) Edit and Write recheck special targets after approval
```

### 110 · `src/tools/FileReadTool/imageRead.test.ts`

```text
(pass) image reads always pass a hard input cap, even when callers request a larger one
(pass) a misleading image extension or incomplete header never produces an image block
(pass) normal PNG reads still work; oversized input, empty images and cancellation fail explicitly
(pass) image reads use the approved canonical target when a link changes after resolution
(pass) image reads reject a link whose current target is outside the workspace
```

### 111 · `src/utils/abortController.test.ts`

```text
(pass) Send now cancels the foreground tool but leaves its background agent running
(pass) successful streaming tool cleanup preserves background work and subsequent Stop still cancels it
(pass) abandoned tool work is cancelled: Symbol(tool_execution_discarded)
(pass) abandoned tool work is cancelled: sibling_error
(pass) abandoned tool work is cancelled: interrupt
(pass) registration after Stop remains cancelled and worker cancellation releases both listeners
```

### 112 · `ui/tests/session-queued-delivery.test.mjs`

```text
(pass) accepts the original prefix once, retaining independent IDs even when text matches
(pass) groups adjacent plain boss messages without crossing mode changes or commands
(pass) respects session, workspace, capability, target and confirmation before interrupting
(pass) rechecks the workspace and decisions after a deferred handoff; Stop cancels registered delivery
(pass) preserves per-item resources and skips already received IDs on retry
```

### 113 · `src/utils/hooks/hookFailurePolicy.test.ts`

```text
(pass) hook failure policy > outside hooks retain explicit refusals and parent cancellation
(pass) hook failure policy > command accepts continue and the existing ignore spelling
(pass) hook failure policy > command timeout blocks only when configured and the parent is active
(pass) hook failure policy > http accepts continue and the existing ignore spelling
(pass) hook failure policy > http timeout blocks only when configured and the parent is active
(pass) hook failure policy > accepts onFailure on command hooks
(pass) hook failure policy > blocks only configured non-blocking failures
```

### 114 · `src/services/tools/toolHooks.outputRewrite.test.ts`

```text
(pass) built-in rewrites require the output shape and retain extra fields
(pass) PostToolUse accepts updatedToolOutput for any tool output value
(pass) PostToolUse replaces output for built-in tools, including falsy values
```

### 115 · `src/tools/SkillTool/skillSuggestion.test.ts`

```text
(pass) suggest only an available skill after one exact prefix
(pass) never suggest disabled or denied skills
```

### 116 · `src/services/mcp/lifecycle.integration.test.ts`

```text
(pass) HTTP MCP only replays ambiguous calls for read-only or idempotent tools
(pass) a cached tool cannot restart a disabled server after disconnect
(pass) cached startup defers MCP launch, and first actual use refreshes the catalog once per connection
(pass) real global-scope services isolate state, defer cached startup, and release child processes
(pass) cancel during real MCP handshake closes the process and never reconnects during cleanup
(pass) real idle recycling reconnects stateless services while preserving stateful sessions, and revocation blocks stale tools
(pass) tools change on a live connection even without the optional listChanged flag
(pass) real paginated catalogs refresh on the same transport, retain failures, and reject stale tool adapters
```

### 117 · `src/tools/FileWriteTool/startOnly.test.ts`

```text
(pass) a ranged reread cannot authorize replacing a file shown only in part
```

### 118 · `src/utils/attachments.nestedMemory.test.ts`

```text
(pass) nested instruction limits follow the active context window
(pass) nested instructions keep full disk state but only send the start and a continuation offset
(pass) managed instructions and exact limits retain all text, long single lines restart at 1
```

### 119 · `src/utils/printWriteFailures.test.ts`

```text
(pass) reports only full disk and quota errors, preserving the first code per destination
(pass) streaming clients get one typed notice with the owning session of each transcript
```

### 120 · `src/utils/settings/internalWrites.test.ts`

```text
(pass) settings echo marks apply once to the exact bytes that were written
(pass) failed, replaced and expired writes cannot hide later edits
(pass) only a matching regular settings file suppresses its change event
```

### 121 · `src/tools/NotebookEditTool/notebookEdits.test.ts`

```text
(pass) converting notebook cells preserves metadata, drops type-specific fields and protects attachments
(pass) Read and NotebookEdit preserve UTF-8 BOM notebooks
(pass) editing preserves the presence and style of the final notebook newline
(pass) the tool result reports the original Markdown type when the model omits it
(pass) rejects missing and malformed notebooks so the runtime can dispatch failure hooks
(pass) refuses an edit when the notebook changes after validation
(pass) refuses deletion when the named cell disappeared even with the same timestamp
(pass) deleting a Markdown cell reports its stored type even if the input says code
(pass) execution protects the first cell when a replace or delete has no cell ID
```

### 122 · `src/skills/sandboxDiscovery.test.ts`

```text
(pass) sandbox settings block nested discovery without caching a miss
```

### 123 · `src/services/tools/StreamingToolExecutor.test.ts`

```text
(pass) queued Bash siblings keep the batch cwd while the next group sees the change
(pass) task creation preserves declaration order (streaming=false)
(pass) task creation preserves declaration order (streaming=true)
(pass) StreamingToolExecutor abort lifecycle > failure of ls missing preserves the next call
(pass) StreamingToolExecutor abort lifecycle > failure of grep xyz missing preserves the next call
(pass) StreamingToolExecutor abort lifecycle > failure of mkdir existing cancels the next call
(pass) StreamingToolExecutor abort lifecycle > releases its parent abort listener after normal completion
(pass) StreamingToolExecutor abort lifecycle > releases its parent abort listener when discarded
```

### 124 · `src/utils/permissions/permissionPersistence.test.ts`

```text
(pass) remembering a rule does not restore externally revoked access
(pass) duplicate adds and missing deletes leave the external file intact
(pass) deleting a rule uses the new file and matches legacy spellings
(pass) incremental removals and directory updates use current disk values
(pass) a removed file starts fresh, an empty file retains the last parse
(pass) a failed write does not change a malformed file or cached settings
(pass) an explicit empty object clears old settings, unlike a blank file
(pass) a no-op refreshes the current session without dropping other cached parses
```

### 125 · `src/utils/debug.test.ts`

```text
(pass) both debug-file forms expand only a leading home directory
(pass) debug logging preserves a regular file named latest
(pass) debug logging refreshes latest when supported and preserves logs without symlink privileges
```

### 126 · `src/utils/projectConfigPath.test.ts`

```text
(pass) embedded sessions read and save only their own project config
```

### 127 · `src/cli/listOptionPrompt.test.ts`

```text
(pass) ambiguous tool grants stop before consuming piped input
(pass) other lists warn and preserve input
(pass) a path mixed with a known tool is ambiguous
(pass) valid lists, repeated flags and explicit boundaries remain distinct
(pass) a diagnostic cannot replay terminal escapes or an unbounded prompt
```

### 128 · `src/cli/handlers/mcpStdin.test.ts`

```text
(pass) MCP JSON stdin counts bytes before decoding split UTF-8
(pass) MCP stdin refuses child sessions before consuming input
```

### 129 · `src/utils/cronTasks.test.ts`

```text
(pass) cron descriptions do not promise intervals longer than the field cycle
(pass) one-shot jobs do not repeat when delivery succeeds and the watcher stays silent
(pass) one-shot jobs do not repeat when delivery throws and the watcher stays silent
(pass) failed startup notification leaves missed jobs on disk
(pass) disabled scheduling still permits cleanup of saved project tasks only
(pass) a durable cron edit preserves an unreadable project file and session tasks still work
(pass) saving a project schedule keeps editable mistakes on disk without scheduling them
(pass) desktop cron storage > always persists desktop tasks with exact ownership, including legacy durable:false calls
(pass) desktop cron storage > CronCreate persists one task with its deadline when durable is %s
(pass) desktop cron storage > CronCreate persists one task with its deadline when durable is %s
(pass) desktop cron storage > CronCreate persists one task with its deadline when durable is %s
(pass) desktop cron storage > rejects invalid, past, or unreachable deadlines without writing a task
(pass) desktop cron storage > retained expired records do not consume the active job limit
(pass) desktop cron storage > lists legacy session-only tasks as persistent after a host restart
(pass) desktop cron storage > Agent list/delete and desktop use the same authoritative file
(pass) desktop cron storage > parallel creators cannot overwrite one another or mix owning sessions
(pass) desktop cron storage > worker environment overrides retain the desktop scheduler identity
(pass) does not silently ignore a desktop deadline in server
(pass) does not silently ignore a desktop deadline in cli
(pass) server host provider owns cloud persistence without desktop storage
```

### 130 · `ui/tests/moss-cron-scheduler.test.ts`

```text
(pass) Moss cron expressions > supports ranges, lists, steps, and Sunday aliases
(pass) Moss cron expressions > uses standard OR semantics when day-of-month and day-of-week are restricted
(pass) cron execution session storage > preserves separate runs with a legacy unique index: %s
(pass) cron execution session storage > preserves separate runs with a legacy unique index: %s
(pass) desktop cron lifecycle > each scheduled or manual run starts empty and the task opens its latest execution
(pass) desktop cron lifecycle > sends once and waits for the reply across repeated ticks and manual requests
(pass) desktop cron lifecycle > runs valid schedules alongside malformed records and can repair a stored cron typo
(pass) desktop cron lifecycle > legacy IPC deletes by preload taskId without losing concurrent scheduler updates
(pass) desktop cron lifecycle > runs without a window and coalesces missed periods into one execution
(pass) desktop cron lifecycle > does not fire immediately just because the creation minute matches cron
(pass) desktop cron lifecycle > preserves and persists all tasks across restarts, including legacy session-only tasks
(pass) desktop cron lifecycle > one today-only reminder survives restart and stops at midnight while retaining history
(pass) desktop cron lifecycle > never catches up expired tasks after restart (recurring: %s)
(pass) desktop cron lifecycle > never catches up expired tasks after restart (recurring: %s)
(pass) desktop cron lifecycle > an expiry reached during session creation prevents execution
(pass) desktop cron lifecycle > expiry during execution retains the result without rescheduling (failure: %s)
(pass) desktop cron lifecycle > expiry during execution retains the result without rescheduling (failure: %s)
(pass) desktop cron lifecycle > retains expired paused tasks and uses explicit deadlines instead of the default age limit
(pass) desktop cron lifecycle > keeps a busy task due after its scheduled minute has passed
(pass) desktop cron lifecycle > does not expire future one-shot reminders after 24 hours and catches up overdue ones
(pass) desktop cron lifecycle > keeps failed one-shots paused, reports the error, and allows manual retry
(pass) desktop cron lifecycle > pauses an interrupted run after restart instead of repeating possible side effects
(pass) desktop cron lifecycle > serializes manual/automatic runs and never resurrects a concurrent deletion
(pass) desktop cron lifecycle > preserves a pause made during execution and resumes from the next future occurrence
(pass) desktop cron lifecycle > migrates ownership and retains all legacy jobs regardless of the old persistence flag
(pass) run receipts preserve failure and interrupted status independently of project lifecycle
```

### 131 · `src/utils/hooks/stopTranscript.test.ts`

```text
(pass) CLI stop hooks wait for buffered transcript writes only when needed
```

### 132 · `src/utils/readFileInRange.pipe.test.ts`

```text
(skip) aborting a FIFO read closes the reader even without a writer
(skip) a FIFO can connect later and pause before writing, respecting range and byte limits
```

### 133 · `src/query/hookWake.test.ts`

```text
(pass) fast hooks share a cap, but a slow hook only resets its own command
(pass) desktop sessions count separately and deliver held output once on the next turn
```

### 134 · `src/tools/AgentTeamsLifecycle.test.ts`

```text
(pass) Agent Teams lifecycle > delivers text without an explicit summary and bounds the preview
(pass) Agent Teams lifecycle > retries failed read marks without repeating a turn or swallowing new mail
(pass) Agent Teams lifecycle > polls past malformed messages and marks the intended valid message
(pass) Agent Teams lifecycle > binds team polling to the current embedded session store
(pass) Agent Teams lifecycle > binds pane and in-process spawns to a shared task
(pass) Agent Teams lifecycle > keeps shared task completion explicit and removes failed members
(pass) Agent Teams lifecycle > serializes concurrent in-process member activity updates
(pass) Agent Teams lifecycle > atomically assigns distinct incarnations when two sessions request one name
(pass) Agent Teams lifecycle > creates one DAG task per teammate and auto-approves idle shutdown
(pass) Agent Teams lifecycle > blocks idle-member deletion and emits a terminal receipt before cleanup
```

### 135 · `src/utils/frontmatterParser.test.ts`

```text
(pass) path expansion respects nested alternatives and independent suffixes
(pass) recognizes a single UTF-8 BOM before Markdown frontmatter
(pass) recovers unquoted colons and globs in CRLF headers without changing the body
(pass) leaves Markdown without a valid opening delimiter untouched
```

### 136 · `src/utils/sessionUrl.test.ts`

```text
(pass) hostless colon titles fall through to the local session search
(pass) explicit session identifiers still take precedence over title lookup
```

### 137 · `src/utils/windowsPaths.gitBash.test.ts`

```text
(pass) Git Bash accepts both separators in an explicit executable path
```

### 138 · `src/services/tools/permissionDeniedHooks.test.ts`

```text
(pass) PermissionDenied hook schema carries retry
(pass) PermissionDenied JSON output is converted to a retry signal
(pass) PermissionDenied runner preserves retry and hook context for the caller
(pass) PermissionDenied hooks are limited to automatic denial sources
```

### 139 · `src/utils/__tests__/sessionResumeCore.test.ts`

```text
(pass) sanitizeMessagesForResume > drops resume-unsafe Moss image preview payloads and synthetic API errors
(pass) sanitizeMessagesForResume > drops signed thinking state after an API failure while preserving visible progress
(pass) sanitizeMessagesForResume > preserves signed thinking state when the previous turn did not fail
```

### 140 · `src/utils/mcpOutputStorage.test.ts`

```text
(pass) MCP resource blobs use readable web asset extensions
(pass) unknown blobs require a supported signature and a matching end marker
(pass) Office recognition uses only a bounded root content type manifest
```

### 141 · `src/services/mcp/toolResultSize.test.ts`

```text
(pass) MCP tool discovery validates result size annotations and caps the persistence threshold at 500,000
(pass) annotated text results reach character-based persistence without a token-count request
```

### 142 · `src/services/mcp/connectionPool.test.ts`

```text
(pass) MCP connection ownership and budgets > deduplicates one generation, isolates sessions, and disposing A leaves B alive
(pass) MCP connection ownership and budgets > cancels queued and in-flight starts without resurrecting disposed resources
(pass) MCP connection ownership and budgets > reclaims a factory result that arrives after cancellation
(pass) MCP connection ownership and budgets > enforces global startup, active and queue limits and recovers capacity
(pass) MCP connection ownership and budgets > queued factories retain their original session context
(pass) MCP connection ownership and budgets > idle recycling is opt-in and never interrupts active requests
(pass) MCP connection ownership and budgets > hundreds of runtime generations release all slots and listeners
(pass) MCP connection ownership and budgets > changing idle policy applies to existing restart-safe connections without resetting last use or stateful policy
(pass) MCP connection ownership and budgets > updating idle settings during startup waits for initialization to finish
```

### 143 · `src/utils/mossmd.symlinkPermissions.test.ts`

```text
(pass) only strips sentence punctuation after Markdown include names
(pass) checks approved rule links, directory links and includes before opening a file
(pass) a project cannot grant itself additional directories or relax the user boundary
(pass) nested project and local files check both link and target and retain siblings
```

### 144 · `src/utils/__tests__/conversationRecovery.file-resume.test.ts`

```text
(pass) explicit desktop transcript resumes without a source UUID or default-project lookup
```
