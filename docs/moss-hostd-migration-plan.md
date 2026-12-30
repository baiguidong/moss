# Moss 本地后台服务迁移计划

目标是让 moss-hostd 持有完整的后台业务状态，桌面 Core 负责窗口、用户交互、Electron 特有能力及现有 App 协议的过渡适配。Go 服务按 Moss 配置目录加锁，通过私有 socket 或命名管道提供标准 HTTP 和 OpenAPI。服务能力以实际运行的二进制的 health 响应为准。

## 迁移顺序与行为基准

| 阶段 | JS 行为基准 | Go 交付和切换点 | 验收 |
| --- | --- | --- | --- |
| 1. 跨平台进程核验 | `packages/app-runtime/src/process/process-info.mjs`、`lease.mjs` | Windows、Linux、macOS 共用资源监控的只读占用检查。批量核验 PID、旧租约的启动时间和启动标记。逐项区分已退出、活跃、不可读取。后续在进程管理阶段接管有副作用的操作 | 同一个存活进程用 CIM 和 Go 读取，比较原租约时间、标记和状态。覆盖宿主退出、PID 复用、权限不足、无标记、空批次和旧 hostd |
| 2a. 客户端更新发现 | `ui/src/update-capabilities.mjs`、`update-release-service.mjs`、`update-ipc.mjs`、`update-coordinator.mjs` | 先移植平台/架构、安装类型、稳定版筛选、版本比较和资产选择，再接管网络检查、唤醒节流和定时器。Core 将运行环境与偏好交给服务 | 复用 release fixture 比较候选版本、资产和错误；开发版、便携版、代理/证书、离线场景分别测试 |
| 2b. 下载和暂存 | `update-download-service.mjs`、`update-differential.mjs`、`windows-update-stage.mjs` | 移植现有全量/差分逻辑、SHA-512、取消及重试。Go 管理任务、临时文件和安装暂存状态 | 损坏 blockmap、磁盘不足、取消、断网、重启及重复提交；比较最终文件摘要和临时文件清理 |
| 2c. 完整更新生命周期 | `update-coordinator.mjs`、`auto-updater-service.mjs`、`update-install-lifecycle.mjs` 与平台助手 | Go 持久化状态和调度，Core 展示及保存会话。沿用既有平台安装助手，确保旧 hostd 退出、切换版本、新 Core 和新 hostd 报告就绪后提交 | 真实旧版升级到新版、安装失败回滚、反复点击、更新中关闭窗口。用最终 macOS 和 Windows 包验证，恢复时仅一个写入者 |
| 3. App 后台进程管理 | `packages/app-runtime/src/process/index.mjs`、`lease.mjs`、`process-info.mjs` | 按获取租约、启动、握手、心跳、退出、退避重启和残留清理移植。替代 Node 父子 IPC 的通道先与现有 bootstrap 做端到端联调，再切换进程所有权 | 原 App fixture 原样启动并完成调用、取消和关闭；覆盖旧租约、双 Host、子进程树、崩溃循环和宿主退出 |
| 4. App 安装与更新 | `ui/src/apps/app-marketplace.mjs`、`app-package-review.mjs`、`ui/src/app-platform.mjs` | 接续已有 Go 下载任务，接管包校验、暂存、原子激活、安装修订号和条件回滚。Core 提交用户授权 | 同包重试、并发安装、权限变更、旧包恢复、发布者和校验和；逐项比对注册表、当前版本及实例状态 |
| 5. 存储与诊断 | `ui/src/storage-usage.mjs`、`ui/src/resource-monitor/stall-diagnostics.mjs` | 迁移目录统计、保留与清理任务，扩展现有心跳为可选现场采样。Core 关联 renderer 长任务和用户导出操作 | 硬链接去重、部分扫描、权限不足；诊断默认关闭、时间窗口、导出字段和历史记录兼容 |

## 每次移植的工作方式

1. 从实际 IPC 入口列出调用链、分支顺序、默认值、持久化文件、错误和可观察副作用。找出现有 JS 测试与历史数据样本。
2. 用相同输入运行 JS 与 Go，比对返回值和状态变化。下载、安装、清理、终止进程等操作在两个隔离目录或替身上运行，生产调用只有一个执行者。
3. 在 OpenAPI 中声明请求、响应、错误和能力标识。让现有 Core 调用点通过薄适配层接入，SSE 唤醒界面刷新，断线重连从服务读取当前状态。
4. 在升级兼容期内让旧 hostd 走原 JS 实现。已经提交的有副作用操作使用原请求 ID 查询结果，避免因超时再次执行。保留可读取旧版的数据格式，单向格式变更需要单独的恢复方案。
5. 用最终包验证，再记录平台、版本和结论。Windows 进程核验关注 PowerShell 启动数及 snapshot P95；更新关注候选、摘要、安装和回滚；监督进程关注重复启动和遗留子进程。

## 交付状态

| 功能 | 当前执行者和验证情况 |
| --- | --- |
| 三平台进程核验 | 资源监控从租约取出宿主和子进程 PID，通过 `POST /v1/processes/inspect` 批量提交。hostd 核验启动时间和子进程标记，Core 复用已有占用分类。旧版 hostd 走本机原有 JS 读取器。遇到同一毫秒内的时间精度差异，用原 CIM 读取器复核。释放、终止与恢复仍走原管理入口。 |
| 客户端更新发现 | 现行 JS 的 macOS ZIP、Windows 安装版和便携版都已有固定候选 ID 样本；撤回、404、网络故障及元数据缺失已有区分测试。工作树中的手动检查与后台检查均经 hostd 执行检查和撤回判断，遇到旧版服务使用原 JS。 |
| 后台执行 | 下载、更新交接、托管 App 监督、安装事务、磁盘扫描及清理已接入桌面正常入口。对应能力与兼容范围见下文。 |

### 第一阶段验收记录

- 在 macOS 上通过 hostd 的 Go 单测与 race 检查、hostd 集成测试的本机用例、19 项桌面资源监控与进程恢复测试，以及桌面类型与契约检查。
- Windows x64 测试二进制与 Windows ARM64 服务已交叉编译。原生 CIM 对照用例在 `services/hostd/integration.test.mjs`，由 CI 的 `package-windows-x64` 运行。该用例在 macOS 跳过，Windows 真机结果、PowerShell 启动次数和资源快照 P95 待记录。
- 复查 Windows 性能时，在相同配置目录和 App 集合下覆盖打开资源页、持续刷新、存在外部宿主及子进程已退出四种情况。记录核验期间的 PowerShell 启动次数和 `resource-monitor:snapshot` 延迟；启动、终止与恢复操作另行计数。

### 下一步对照的更新行为

从 `ui/src/update-ipc.mjs` 的手动检查、启动后 5 秒检查、每 6 小时检查和系统唤醒入口开始。先保留共用的 60 秒后台节流、打包状态、CI 和禁用环境变量等条件，再迁移 `update-release-service.mjs` 的 `check` 和 `withdrawn`。发现候选、判断已是最新、缺少适用安装包、查询出错是四种独立结果。现有桌面网络请求使用 Electron 的代理与证书配置，切换前需用相同网络条件比较。

用 `ui/tests/update-release-service.test.ts` 的三个安装包样本比对完整结果，尤其是候选 ID、SHA-512、暂存标志和说明文本。该 ID 会被下载缓存、已就绪记录和安装尝试引用。后台检查还会核对就绪包是否撤回，HTTP 404 或确实撤回才允许清除就绪状态，临时网络错误保留本地包。

### 三平台核验与更新发现进展

- Windows 用进程句柄，Linux 使用绑定 PID 的 procfs 目录，macOS 使用 sysctl。三者都向 Core 返回原租约可比较的启动标识、标记匹配结果和进程状态。Unix 同时判断子进程组是否仍然存在。
- `POST /v1/updates/check` 与 `POST /v1/updates/withdrawn` 使用相同的 Go 规则处理发行页、元数据和候选标识。普通 JSON 请求由 Go 访问固定的 Moss 发布仓库。桌面使用同一接口的双向 NDJSON 模式，按 hostd 请求的 URL 交给 Electron 读取，以继承代理、证书及逐跳重定向校验。
- macOS 上的进程和更新 JS/Go 对照已通过。Linux、Windows 的原生进程测试使用同一份集成用例。定时触发的迁移记录见下节，下载和安装由桌面协调器管理。
- 在独立 Electron 配置目录中，用当前网络同时运行原 JS 和新 Go 检查，读取真实 GitHub v0.1.50。二者均选出 `Moss-0.1.50-arm64-mac.zip`，候选 ID、SHA-512 和完整返回值一致。普通 JSON 接口也完成了一次真实查询。本机自测通过 5 项 hostd 集成测试、69 项相关桌面测试、Go race 检查和桌面类型检查。

### 后台更新检查调度

- Windows、Linux、macOS 共用 `POST /v1/updates/schedule/next`。hostd 按桌面启动时间计算 5 秒首检与每 6 小时的周期检查，并与系统唤醒共用 60 秒节流。桌面保留打包、禁用更新与 CI 的开关判断，手动检查直接进入原协调器。
- 桌面通过一个可取消的本地 HTTP 请求等待到期。系统唤醒时更新唤醒时间并重新等待。桌面退出会释放计时器，hostd 重启后使用桌面内存中的上次触发时间接续。连接旧版 hostd 时采用兼容计时器。
- macOS 集成测试覆盖真实 5 秒触发、强制结束 hostd 后重连、重复唤醒节流和退出清理。Go 单测覆盖 6 小时周期与 60 秒边界，桌面测试覆盖旧服务兼容。Windows 和 Linux x64 已交叉编译，原生验证由 CI 接续。
- 下一步是 2b 客户端更新包下载与暂存，按现有 JS 的全量和差分路径逐项对照。

### 2b 更新包下载与校验

- 支持 `updateTransfer` 的 hostd 通过 `POST /v1/updates/transfer` 解压分块表，按照现有 electron-updater 规则合并区段，从旧包复制可复用数据，流式写入临时文件并核对 SHA-512。`POST /v1/updates/verify` 负责缓存复用、恢复和安装前的文件校验。桌面通过 Electron 获取网络字节，沿用代理、证书、重定向和 Range 校验。旧版 hostd 使用原 JS 路径。
- macOS ZIP、便携包与 Windows 安装版的显式全量下载均已接入。Windows NSIS 差分入口使用同一套 Go 重建逻辑，再交给 electron-updater 检查发布者并发布待安装文件。
- 在 macOS 独立 Electron 配置中从 GitHub 实际下载 v0.1.50 ARM64 ZIP（566255474 字节），Go 写入和再次读取校验均成功。差分样本逐字节对照 JS，各自只请求缺少的 4 字节。覆盖错误 Range、损坏分块表、摘要不符、取消、停滞超时、临时文件清理和重试。Windows、Linux x64 已交叉编译；Windows 原生安装升级仍待验证。
- 后续接管平台安装暂存，包括 macOS 应用解包、签名和架构检查，以及 Windows 暂存目录与版本标记。版本切换、启动确认和失败回滚属于 2c。

### 2b 平台安装暂存

- `POST /v1/updates/stage` 准备新版，`POST /v1/updates/stage/prepared` 在重启或安装前复核就绪状态。当前版本的切换继续交给已有启动器。旧 hostd 或属于另一安装目录的 hostd 使用兼容路径。
- macOS 保留原有 `mac-update-stage.json`，包含更新包 ID、解压目录、当前安装的 inode 和新版签名的 CDHash。Go 创建独立快照、校验 SHA-512、解压和检查签名、版本、架构。JS 与 Go 暂存记录的双向读取、重试、hostd 重启和失败清理均通过本机对照。
- Windows 由 Go 管理暂存目录、校验版本标记并发布版本目录。Electron 调用已经过原下载流程验证的 NSIS 安装程序解压，通过本地 HTTP 报告结果。`.moss-prepared` 继续供原启动器使用。
- 本机以真实 GitHub v0.1.50 ARM64 发布包完成下载、暂存和就绪复核。Windows 事务测试覆盖版本不匹配清理、重复调用和完整安装程序回退。已接入 Windows 打包验证脚本，Windows 原生结果待 CI。下一阶段为版本切换、启动确认与回滚。

### 2c 客户端更新交接

- Core 完成会话保存后向配套 hostd 提交候选 ID。服务核对运行实例和二进制文件身份，写入 `hostd/update-handoff.json` 后退出并释放配置目录锁。等待周期检查的长连接可以中断，进行中的后台任务会阻止交接。
- macOS 助手交换应用目录，Windows 启动器等待新版确认后才切换当前版本。新版 Core 验证配套 hostd，主窗口请求会话列表后确认就绪。新版启动失败或超时时，助手尝试恢复原版本。旧客户端和完整安装程序沿用其平台安装流程。
- 本机两个不同版本的 Go 二进制已验证交接、旧实例拒绝、新实例就绪及恢复旧版本。原生安装包的验证结果以对应提交的 CI 作业为准。

### 第 3–5 阶段的切换进度

| 环节 | 桌面正常入口 | 已验证的边界 |
| --- | --- | --- |
| App 启动租约 | Go 原子发布与旧版兼容的租约，按 PID 和启动标记记录子进程，按租约 ID 释放。Core 在冲突时沿用既有残留恢复规则。 | 真实 Node Backend 握手、旧 JS Host 读取和争抢、正常退出后清理 |
| App 安装包摘要 | 安装及市场复核可通过 Go 流式计算 SHA-256，保留 JS 的文件数、单文件与总大小限制、签名载荷及返回顺序。 | 包含硬链接和非 ASCII 文件名的目录与原 JS 结果一致 |
| 存储概览 | Go 遍历当前配置目录，按实际分配空间统计并去重硬链接，向 Core 返回分组统计。Core 继续按会话、账户及应用注册表分类。 | 与 JS 比较完整概览，覆盖归档会话和硬链接 |
| 卡顿诊断 | 开启后的现场事件经原 Core 白名单过滤，Go 原子写入并保留最近 100 条，按选定时间范围导出 ZIP。 | 旧 JSON 记录可读，ZIP 文件名和导出字段一致，多余字段被过滤 |

当前各阶段的执行者和兼容入口见下文。

### 第 3 阶段 App 父进程切换

使用配套资源目录和托管 Node 的桌面安装，hostd 从已安装版本的清单解析 Backend 入口，核对启动租约后成为 App 的操作系统父进程。SDK Bootstrap 使用每次启动独立的本地 socket 或命名管道。Core 继续使用原有信封协议授权调用。hostd 发送心跳、判断超时，监督 POSIX 进程组或 Windows Job Object。缺少配套运行布局时，沿用原有 Node 启动方式。

本机通过真实 App 的父 PID、启动握手、调用、取消、心跳、退出及租约清理对照。缓存清理在 Go 1.25 及以上使用受配置目录约束的文件操作，低版本保留已有 JS 实现。

### 第 4 阶段安装事务

桌面经过包校验、用户授权及安装前复核后，将版本、预期修订号和注册表项提交给 `POST /v1/apps/installation`。Go 串行更新版本指针、修订号和注册表。服务重启时先重放事务日志；同一请求重试时返回已提交的修订号。条件回滚要求当前指针、注册表和修订号仍与失败的安装一致。卸载先移走旧目录，再从固定暂存路径清理。

已用隔离配置目录从桌面发布入口验证安装、发布者校验失败、授权复核拒绝、陈旧修订冲突、恢复旧版本及卸载。2c 的 macOS DMG 和 Windows EXE 验收见 [主分支 CI](https://github.com/baiguidong/moss/actions/runs/47016432530)。

### 第 3–5 阶段桌面入口

- 使用托管 Node 的 App 退出时，Go 沿用 JS 的失败时间窗、指数退避上限及崩溃循环阈值，并在重试到期时通知 Core。Core 在重新启动前复核当前版本、授权和待执行的任务。Go 识别并清理带有托管标记的旧子进程租约，兼容路径继续读取历史租约。
- 安装本地、内置和市场 ZIP 时，Go 在私有暂存目录内按文件流式解包，沿用原来的大小限制、可执行位和重复路径检查。需要旧文件名解码的 ZIP 交给原解码器。目录安装也经过 Go 暂存、SDK 清单和发布者复核、不可变版本发布，再进入安装事务。
- 会话清理预览及确认时的目录指纹、逻辑字节数、最终文件删除由 Go 执行。Core 在删除前再次检查忙闲、归档、工作区归属与父子会话资格。文件在预览之后变化会使预览失效。诊断数据继续由用户在高级设置中启用。

### Agent 后台 Shell 托管（[#7](https://github.com/baiguidong/moss/issues/7)）

桌面、WebUI 执行端和 Node CLI 的 Bash、PowerShell 与监控工具使用执行机上的 `moss-hostd`。CLI 构建把服务放到 `bin/cli.js` 同级。服务声明 `managedShells` 能力后，客户端通过私有套接字或命名管道访问 [Shell 接口](../services/hostd/openapi.json)。旧服务未声明能力时可在发起创建之前兼容本地执行。创建回执丢失时按原 ID 核验，禁止再起一份本地进程。用户自行打开的终端和已退役的直连会话不在此范围。

- `POST /v1/shells/start` 在创建进程前原子登记。运行时从会话上下文设置 `X-Moss-Owner`、Agent 身份和工具请求摘要。重复请求复用登记结果，后台相同命令和已知安装目录冲突会被拦截。Electron 以实际目标目录、平台和架构互斥，同目录不同版本也不能同时写入。跨归属冲突只返回资源占用。
- `background` 保留原 ID。`get` 可按版本等待变化，`list` 返回全部活动记录及每页最多 200 条历史，继续查询使用上一页末条的 `beforeVersion`。Agent 通过 `BackgroundTaskList` 查自己名下的任务、状态和历史，主会话可包含子 Agent。批量 `BackgroundTaskStop` 仅处理调用者自己的指定 ID。任务处于运行中时，下载进度仍可能未知。
- `stop` 等待托管单元为空。Windows 挂起创建、绑定独立 Job、再恢复运行，核验 Job 活动进程数为零。macOS 和 Linux 使用独立进程组，主动另建会话的后代可能脱离。Linux 具备委派权限和内核支持时优先用 cgroup v2。终止被拒绝或超时保留 `stop_failed`，失联显示 `unknown`，只有收到 `confirmed` 才能提交终态。自然完成和停止竞争时保留实际终态。
- 关闭面板、切换会话和正常退出桌面保留主会话受管后台任务。显式删除会话先核验并停止，无法确认时保留会话。重连后从 hostd 获取当前快照。若原 hostd 异常退出，旧实例的未结束记录标为 `unknown`，继续阻止冲突启动，不使用旧 PID 补杀。
- `<MOSS_HOME>/hostd/shells` 以原子替换的 JSON 文件保存元数据，不记录命令全文或环境变量。已结束记录保留 7 天，未确认记录不按历史过期。任务输出仍使用原会话的临时文件，实际可读时间取决于临时目录的保留策略。

在仓库根目录运行以下回归。Windows 原生验收需在 Windows 执行前两项，确认测试中的托管类型为 `windows-job`。慢写夹具应在根进程先退出后仍增长，停止指定任务后只有该文件停止增长，同名的另一个任务不受影响。接着检查两个桌面请求并发停止时只有一条终态通知，以及重启后旧实例的未知任务无法误杀其他进程。

```sh
go -C services/hostd test -v -run '^TestShell' .
node --test --test-name-pattern 'managed shells' services/hostd/integration.test.mjs
bun test ./src/utils/shell/managedShell.test.ts
bun run --cwd ui test:session-task-inbox
bun run --cwd ui test:managed-shells-cdp
```

最后一项通过 CDP 连接隔离的 Electron 测试实例，使用本地模型夹具、离线 npm 生命周期脚本和限时慢写进程。在真实聊天输入框发送请求，核对桌面任务行、Agent 工具返回、hostd 回执和文件字节变化。默认结果在 `output/managed-shells-cdp/validation.json` 和同目录的 PNG 截图中。可通过 `MOSS_SHELL_CDP_OUTPUT` 指定单独的证据目录。

完成构建后可用 `node ui/scripts/test-managed-shells-cdp.mjs writers navigation` 单独验证双任务停止、运行图标与减少动态效果设置，以及 10 个任务并发时的列表滚动和输入框位置。其余场景可按需组合 `install`（同目标安装互斥）、`natural`（前台转后台与退出历史）、`monitor`（监控失败）、`restart`（桌面正常重启）、`offline`（托管服务暂停恢复）和 `crash`（托管实例失效）。`offline` 需要 Unix 信号，Windows 默认跳过这一组。测试使用隔离配置目录里的服务实例。
