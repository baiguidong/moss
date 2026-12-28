# Windows 验证结果清单

验收基线为 3f9365eb 和本轮修复，最终提交 8c8ee68a。验收结果未写入 Excel。本文的行号对应仓库版「迁移事项」。本地 Excel 版本较早，建议按 B 列 CC 编号检索。J 列记录平台单验需求。

[验收记录](验收记录.md) · [前轮记录](../扩展验收/验收记录.md) · [工具回放](测试回放.json) · [官方对照与 PDF](官方对照与PDF回放.json)

以下按证据来源分组。前两组列明本轮确认的具体场景。前轮和部分验证组保留其适用范围。用例通过仅覆盖测试名所述的断言。每个事项只在正文出现一次，末列索引对应文末测试文件。

## 本轮原生场景（8 条）

| 台账行 | B 列事项编号 | 已核对内容或缺口 | 回放索引 |
| --- | --- | --- | --- |
| B2256 | CC-216-2a1e917cc2 | 开发者模式实测硬链接、符号链接、桌面撤销及外部文件保护。 | 74 |
| B3455 | CC-268-dd7a7d5948 | 五组官方对照一致。Windows 绝对路径规则不会由链接自动扩大到真实路径。 | 88 |
| B3639 | CC-271-2bd4e67264 | 真实 ConPTY 从 B 切回 A，只有 A 读过的文件可编辑，B 及未读文件均被拒绝。 | 见场景记录 |
| B4121 | CC-281-c33c3e7ab8 | Poppler 25.11.0 真实渲染，首图生成后中断，未完成目录已清理。 | 12 |
| B5574 | CC-299-7ad89ace48 | Windows ConPTY 退出提示含对应的 --resume 会话 ID。 | 见场景记录 |
| B7669 | CC-328-922fd7f3f7 | ConPTY 空文件名提示 File name is required，修正后 win290.txt 落盘。 | 见场景记录 |
| B8643 | CC-334-e985ac4eeb | --continue 跳过更新的纯元数据会话，真实 I/O 失败待验。 | 见场景记录 |
| B8814 | CC-335-14eeba51f2 | 实测空终端留下 mode 记录，修复 --continue 后与官方一样恢复更早的有效会话。 | 见场景记录 |

## 本轮定向回归（26 条）

| 台账行 | B 列事项编号 | 已核对内容或缺口 | 回放索引 |
| --- | --- | --- | --- |
| B10 | CC-299-aea527fc76 | UTF-16LE 和 BOM 写回字节回归通过。 | 5、6 |
| B31 | CC-296-45490b1f74 | 非 UTF-8 文本编码写回测试通过。 | 6 |
| B43 | CC-333-42f746498f | 奇数长度 UTF-16LE 写回回归通过。 | 6 |
| B124 | CC-90-4e6b63f87d | 同步钩子退出码 2 阻断，JSON 允许不覆盖拒绝。 | 1 |
| B270 | CC-98-18e391f911 | 新用例覆盖过期工作树和未跟踪草稿。 | 0 |
| B777 | CC-128-01771caec6 | Git Bash 实测中文、空格、空参数、引号、换行等参数边界。 | 47 |
| B2028 | CC-208-fd633dc3e3 | CRLF 和空白行输入回归通过。 | 69 |
| B2192 | CC-214-49769c55c2 | 管道排空等待按未确认字节计算的测试通过。 | 68 |
| B2213 | CC-214-1a21af4233 | 退出码 2 且 JSON 无效时仍阻断。 | 1 |
| B2768 | CC-239-1891e1b3c1 | 目录失效回退到项目或主目录，Git Bash 使用 pwd -PW 对照，阻断仍有效。 | 1 |
| B2967 | CC-248-58f950b315 | 钩子错误 JSON 与普通日志的区分测试通过。 | 1 |
| B3994 | CC-280-7ff5796f67 | 真实文件和目录链接安全提示断言通过。 | 96 |
| B4201 | CC-281-83e922d9b7 | 独立配置和临时目录后，启动文件及链接受保护，普通文件可编辑。 | 102 |
| B4952 | CC-290-11174a906c | 开发者模式下图片链接替换和越界检查均已通过。 | 110、3、20 |
| B5033 | CC-290-7feb629190 | 真实文件链接与配置目标均执行专用保护。 | 96 |
| B5292 | CC-295-117a1c5fc8 | 异步钩子单行和多行 JSON 均只交付一次。 | 1 |
| B5609 | CC-300-af075a2e28 | 恢复截断历史后保留原字节，桌面重试回执分行。 | 27 |
| B6134 | CC-314-a33a957ab6 | Monitor 遵守 Bash 拒绝和询问，忽略 Bash 自动放行和改写。 | 1 |
| B6350 | CC-318-7b61dcb130 | 空闲退出时已删会话不被重建，其他会话可解析。 | 27 |
| B6482 | CC-319-c8489d5ee5 | 目录联接点改指时跳过外部文件，解除后可恢复原文件。 | 74 |
| B6787 | CC-323-39720db899 | 调试日志普通 latest 文件保留，链接刷新回归通过。 | 125 |
| B6834 | CC-323-3116dacfb3 | 受限模型回退与提示的单测通过，未向真实付费模型发送请求。 | 2 |
| B8338 | CC-333-78f507063d | Windows 输出排空时间上限的回归通过。 | 68 |
| B8804 | CC-335-03dcf70080 | 真实 Git 复查新文件、新提交与暂存区。终端确认窗口未单独验证。 | 0 |
| B9176 | CC-339-98b7590029 | 真实 Git 清理前复查，其他工作流分支沿用台账边界。 | 0 |
| B9441 | CC-345-132b7760db | 异步 exit 2 保留 stderr，未补齐全部交互终端显示分支。 | 1 |

## 前轮实测或专项回归（30 条）

| 台账行 | B 列事项编号 | 已核对内容或缺口 | 回放索引 |
| --- | --- | --- | --- |
| B91 | CC-89-f3bbd6494c | 上轮 HOME 路径与复合命令的钩子匹配通过。 | 22 |
| B288 | CC-101-fd46f556a6 | 前轮同名标题列出两个候选并退出 1。 | 见场景记录 |
| B376 | CC-108-0cce0e56cc | 上轮 Git Bash 环境脚本尾注释及 CRLF 用例通过。 | 40 |
| B381 | CC-108-05ef441574 | 前轮本地不存在的会话 ID 退出 1，未涉及远端。 | 见场景记录 |
| B414 | CC-110-4cc2d86258 | 前轮真实 CLI 缺失文件返回一次失败及前置上下文。 | 见场景记录 |
| B505 | CC-116-3286900865 | 前轮主 Agent 真实 CLI 三种钩子各一次。 | 见场景记录 |
| B678 | CC-121-e7fe1bf515 | 上轮 Git Bash 启动目录丢失后恢复，首次命令未执行。 | 40 |
| B816 | CC-132-d0484c97b7 | 前轮重载孤立代理字符成功，未重放截断源。 | 见场景记录 |
| B834 | CC-132-ea90925b0d | MCP 工具发现超时、保留旧目录等回归通过。 | 48 |
| B917 | CC-139-36e5038487 | 前轮 stdio 子进程收到正确中文项目路径。 | 见场景记录 |
| B948 | CC-139-4350fbf65c | 前轮盘符和中文路径内容、计数正确。 | 见场景记录 |
| B1115 | CC-144-8759925f85 | 前轮 CLI 项目配置错误位置和原因正确。 | 见场景记录 |
| B1519 | CC-170-5245b00530 | 前轮模拟编辑器环境三轮落盘，未运行实际插件。 | 见场景记录 |
| B1746 | CC-191-60436edfde | 目录分页失败重试回归通过，未覆盖所有资源列表。 | 48 |
| B2135 | CC-212-3f379ade6d | 前轮沙箱外实际父子进程均退出，未强制终止整个 CLI。 | 0 |
| B2262 | CC-217-4ac38798c6 | 关联桌面历史测试通过，未逐个验证所有外部编辑器状态。 | 27、75、76 |
| B3847 | CC-275-90189ead02 | 前轮缺正文附件会话按 ID 恢复通过，预览和后台待验。 | 见场景记录 |
| B4508 | CC-285-35bb470c80 | 前轮移除不存在的 MCP 时已清理 ESC。 | 见场景记录 |
| B4550 | CC-285-fed612a24c | 前轮本地服务列表显示 WebSocket 地址和拒连状态。 | 见场景记录 |
| B4551 | CC-285-685191c1eb | 前轮省略类型的 stdio 命令和参数正常。 | 见场景记录 |
| B5443 | CC-299-deaedb3a33 | 前轮空配置不报错，未覆盖 doctor。 | 见场景记录 |
| B6003 | CC-311-1861b3ee68 | 前轮 CLI 移除显示实际项目键，终端菜单未单测。 | 见场景记录 |
| B6286 | CC-317-a2e6b0803b | 前轮 stdio 空令牌移除并保留非空测试值。 | 见场景记录 |
| B6937 | CC-325-3dc5f20915 | 上轮 Git Bash 当前目录丢失后没有在启动目录重放命令。 | 40 |
| B7885 | CC-330-59466de4d3 | 前轮实测 3 个和 5 个独立进程同时更新设置，所有规则保留，未走完整 SDK 审批。 | 97 |
| B7913 | CC-330-b4998236b4 | 上轮真实 CLI 首次加载 FIRST，续接后读到 SECOND。 | 73 |
| B8593 | CC-334-48ec1abc09 | 上轮带冒号的中文标题按原会话 ID 续接成功。 | 136 |
| B8784 | CC-335-6859470e4c | 前轮含零宽连接符中文标题恢复成功。 | 见场景记录 |
| B9348 | CC-341-be9a0e5480 | 前轮三轮 ID 续接完整，本轮另测空记录回退。 | 见场景记录 |
| B9563 | CC-346-86d2d025e5 | 前轮 MCP get 的 TOKEN 被遮盖，普通变量保留。 | 54 |

## 部分验证，仍有缺口（13 条）

| 台账行 | B 列事项编号 | 已核对内容或缺口 | 回放索引 |
| --- | --- | --- | --- |
| B81 | CC-89-8bef99c59c | 前轮按 ID 恢复普通和 70 KB 输入，延迟标记仍缺。 | 见场景记录 |
| B985 | CC-141-89b7b70c35 | 前轮本地模型切换通过，未验证外部提供商专属选模。 | 见场景记录 |
| B1116 | CC-144-bea1d5a73b | 前轮桌面本地网关模型切换后回顾请求通过。 | 见场景记录 |
| B1426 | CC-162-51bfb39e5c | 搜索结果读取拒绝过滤回归已跑，更多 Windows 反向场景未确认。 | 15 |
| B1632 | CC-181-548e8afe39 | 短写恢复和并发替换回归通过，真实网络盘不可用。 | 62 |
| B2730 | CC-238-a7b2de7504 | 辅助程序权限关联回归，未覆盖全部来源。 | 见场景记录 |
| B3195 | CC-259-fc4431d215 | 前轮 stdio 断开显示失败，列举中途断开待验。 | 见场景记录 |
| B3850 | CC-275-e24ebd94d2 | 搜索回归已跑，超 20 MB 文件建议未独立回放。 | 见场景记录 |
| B4392 | CC-283-4daab5bad2 | 技能关联回归，全部保留名入口未逐个复测。 | 见场景记录 |
| B4772 | CC-287-5dfcd2fb30 | 前轮输出阈值与存储通过，内存峰值未量化。 | 见场景记录 |
| B5723 | CC-302-3c2afc7a8f | 图片相关回归已跑，特殊设备路径未全部验证。 | 见场景记录 |
| B6555 | CC-321-3b1b0b4258 | 本地 NotebookEdit 测试通过，UNC、WSL 无实测环境。 | 121 |
| B8038 | CC-331-4b7376bc29 | 关联撤销测试通过，持续只读的真实分支未覆盖。 | 见场景记录 |

## 未直接验证（3 条）

| 台账行 | B 列事项编号 | 已核对内容或缺口 | 回放索引 |
| --- | --- | --- | --- |
| B2039 | CC-208-8862b7f751 | 未做长会话堆内存测量。 | 见场景记录 |
| B7625 | CC-328-a114945f90 | 持续限流与重启组合未直接复现。 | 见场景记录 |
| B8154 | CC-332-367f631359 | 两条 FIFO 测试均跳过。 | 132 |

## 仅列关联文件，未逐条判定（210 条）

| 台账行 | B 列事项编号 | 台账 I 列原有记录，不能据此判定 Windows 通过 | 回放索引 |
| --- | --- | --- | --- |
| B7 | CC-208-c8471af193 | Read 空文件、Grep 无效正则及分页总数、Glob 空字符均已核验。Moss 的 -o 计数单列于报告。 | 3、4 |
| B13 | CC-332-711d366a5d | TaskGet 过滤已完成阻塞项。删除与更新共用任务锁，最高 ID 在列表锁内复核，并保留关联任务的并发编辑。 | 7、8 |
| B20 | CC-119-4015aad326 | TaskList 按数字编号排序。已比对空列表、12 项、完成与删除后的结果。 | 9 |
| B21 | CC-208-df5a782c2c | Edit 接受可安全完成的局部替换。桌面和官方回执已对照。 | 10 |
| B27 | CC-295-067eeaebd1 | Bash 描述字段别名。桌面和官方回执已对照。 | 11 |
| B28 | CC-295-da17dfe3e7 | Read 将空白页码作为省略处理。 | 12 |
| B29 | CC-295-d7dfc3f25a | 接受可确定的 -l、-c、-r 并告诉模型规范写法。冲突、无效值和额外未知参数继续报错。 | 13 |
| B32 | CC-301-d8509c5cf2 | Read 拒绝把四类二进制文件当文本。桌面和官方回执已对照。 | 14 |
| B34 | CC-327-7f0f1e7a7d | Grep 分页按文件路径稳定排序。桌面和官方回执已对照。 | 15 |
| B37 | CC-327-1d256cd2d3 | Read 超限时报告实际文件大小。桌面和官方回执已对照。 | 16 |
| B46 | CC-334-a4222866f7 | Bash 正确解释带环境赋值的命令退出码。桌面和官方回执已对照。 | 17 |
| B47 | CC-334-5ce514f4af | 搜索文件过滤条件。桌面和官方回执已对照。 | 15、18 |
| B53 | CC-336-3fbadadf1c | Stop 结束被立即发送转入后台的命令。 | 19 |
| B59 | CC-346-c9bdc95d55 | 局部引用后的写回保留外部修改。 | 20 |
| B60 | CC-346-50b1cb80e0 | 桌面选择文件的真实路径随消息发送。 | 21 |
| B61 | CC-346-76673d70ee | 本地搜索匹配 CRLF 行尾。 | 15 |
| B62 | CC-346-cc75f2e1aa | 桌面分段读取大 Notebook。 | 3 |
| B107 | CC-89-db7b7a226e | 已核实 additionalContext 的 10000 字符边界与 2000 字符预览。systemMessage 等来源未全覆盖。 | 23 |
| B108 | CC-89-015900646e | 拒绝 0，未配置无错且永久保留。明确设置正整数时按天清理，临时会话仍不落盘。 | 24、25 |
| B138 | CC-91-7286d856aa | 技能和自定义命令已按策略禁用内联 Shell。补验桌面 Skill 开关两组，独立 Claude 插件命令未验。 | 26 |
| B141 | CC-91-2a879e2736 | 父记录缺失时按官方五秒窗口找回最近的同链前文；大文件先保留候选。桌面实际请求与 CLI 顺序通过。 | 27 |
| B206 | CC-97-996a27733e | CLI、SDK 和桌面同步增删目录，等待模型时撤权也生效。拒绝规则优先。独立子代理未实测。 | 28 |
| B210 | CC-97-a9c0bc5672 | 短 Retry-After 保留指数退避。回环网关与桌面限流重试后可恢复。 | 29 |
| B256 | CC-98-791a289a87 | Bash 前缀和通配符兼容空格与制表符。精确允许保留原文。 | 30 |
| B257 | CC-98-146649b45c | 管道拒绝优先。桌面全部执行权限仍遵守拒绝，其余非交互操作自动批准。 | 31、32 |
| B260 | CC-98-9533c648b4 | 文件名按扩展名解析，支持绝对路径和 ~，缺少的父目录可创建。CLI、桌面会话终端核对五种路径。 | 33 |
| B289 | CC-101-86cd147620 | 忽略普通未知事件时同文件的模型及已知 hook 继续生效，修改无关设置会保留原事件。三种来源和真实 Electron 的 hook 回执均通过。 | 34 |
| B297 | CC-101-e7dcf1fde5 | 普通本地会话的分支时间倒序、同时间、旁支结尾与大文件已核验。含保留片段的压缩或带显式回退检查点的分支选择仍需核对。 | 27 |
| B298 | CC-101-a9c9fed0c2 | 时间回退仅接受相同 isSidechain 的消息；2.1.91 会串入旁支，2.1.101、2.1.346 和修复后的 Moss 均保留主对话。 | 27 |
| B300 | CC-101-a3345b516b | 306 秒才返回响应头的本地模型可在 Node CLI、Bun 和 macOS 桌面完成回答。短超时仍会终止。 | 35 |
| B301 | CC-101-46fb0e5dab | 钩子要求询问时，Bash 显式拒绝优先。桌面无弹窗，授权服务零调用。 | 36 |
| B311 | CC-101-87a66be2b6 | 内置程序无法启动时回退系统 rg，桌面连续搜索通过。 | 37 |
| B327 | CC-105-732a1359f4 | PreCompact 退出 2 或返回 block 时保留拒绝原因且不发送摘要请求。退出 1 和成功仍可压缩。 | 38 |
| B336 | CC-105-dd7b335013 | 正文转换时剔除样式、脚本、noscript 和 iframe。已比对模型实际收到的文本。 | 39 |
| B383 | CC-108-786aa7ca37 | 自引用和两条消息组成的环都能找回前文；普通本地会话的环位于文件末尾也通过。超过五秒仍提示历史不完整。 | 27 |
| B384 | CC-108-68ec9fa73c | 队列按文件记录失败并继续处理。三种错误日志与并发会话写入验证通过。 | 27 |
| B409 | CC-110-243fc56b54 | 主记录过期后下轮清理旧子代理，未知文件和工作流另查。 | 25 |
| B413 | CC-110-74829d94a6 | SDK 拦截改写后的禁写路径。仅明确开放且未禁用时可切换绕过模式。 | 41 |
| B522 | CC-117-4c17fc70a3 | 主 Agent 加载可信内联服务，已有同名服务优先。默认 Markdown 扫描恢复用户和项目定义。 | 42 |
| B536 | CC-117-d87623129f | 按 UTF-16 单位截取 HTML 前 1,048,576 个字符后转换，超限时追加截断说明。边界、回执和桌面历史已核验。 | 39 |
| B590 | CC-119-fd903ffb76 | 后置钩子获得工具执行毫秒数，已核实成功、失败及桌面失败，前置钩子延迟不计入。 | 43 |
| B710 | CC-122-333ae4741d | 普通 hook 配置写错时保留有效指令及同文件设置。CLI 的 23 种输入、23 种写回结果与官方一致，macOS 桌面 6 种配置通过。 | 34 |
| B750 | CC-128-b432dc3430 | 5 组 REA 对照，另测桌面同步与异步钩子的继承变量。Bash、MCP、LSP 核实入口。 | 44 |
| B760 | CC-128-ea36a1ce62 | 管道文本超出 10 Mi 个 UTF-16 单元即退出，未发送模型请求。 | 45 |
| B763 | CC-128-9b76c02362 | 结构化成功响应保留图片和 JSON，不重复回传文本。 | 46 |
| B863 | CC-136-e8090ec93a | 计划模式下匹配 Edit 允许规则仍需确认。桌面拒绝后未写文件。 | 49 |
| B1018 | CC-141-7554d8cb2e | 项目文件跳过坏条目，保留正常服务。插件另查。 | 50 |
| B1019 | CC-141-1404937081 | 保留 shell 参数操作符，真正缺失的变量仍报告。 | 50 |
| B1066 | CC-143-808a343066 | 16 组 REA 对照，另测桌面两轮同步阻止，CDP 验证配置上限 2。 | 51 |
| B1149 | CC-145-bdfbb00bfb | 本地提示缺少的必填参数与用法，保留显式空值。 | 52 |
| B1177 | CC-147-a28270cde4 | 资源和提示词翻页通过，模板列表仍待核实。 | 53 |
| B1264 | CC-153-4fed46a586 | 本地严格模式、项目来源、允许与拒绝策略已复测。远程和企业独占分支仅做单测，bare 未进入工具。 | 42 |
| B1265 | CC-153-1217faa780 | 显式定义在严格模式保留内联连接。受阻事件接入通知，桌面警告呈现和 SDK 入口仍需单验。 | 42 |
| B1305 | CC-154-561999c133 | 管道查询未批准服务显示待审批，list/get 都不启动进程。 | 54 |
| B1325 | CC-154-fa6f5519ca | 文件按条过滤并提示，保留有效策略。已验 CLI、桌面及临时受管目录，官方系统策略和 doctor 待验。 | 55 |
| B1409 | CC-161-80beffce08 | list 和 get 保留变量，add 与 URL 明文另查。 | 54 |
| B1428 | CC-162-5968005c77 | MCP 说明边界保留完整代理对，分类器请求未验。 | 56 |
| B1429 | CC-162-793f617a10 | 低于 1000ms 回退，get 标注，CLI 与桌面验证。 | 57、58 |
| B1461 | CC-163-2a82612649 | 已验变量、子 shell 和嵌套替换。未识别程序保留全触发，待扩充样本。 | 22 |
| B1481 | CC-166-85a12631b6 | 八项托管偏好类型错误时忽略该项，保留有效拒绝。CLI 和桌面读写对照通过。其他字段、真实策略下发待核。 | 59 |
| B1561 | CC-174-edcab80101 | 同进程 CLI 监视器实测只追加新增或说明变化的技能，正文变化不重发。桌面重启有效，同实例未刷新，待核工作区监视和钩子。 | 27 |
| B1571 | CC-176-95f54349fe | 读写和编辑钩子支持工作目录、主目录及文件名条件，CLI 和桌面已验。 | 60 |
| B1590 | CC-178-8353f3f1d4 | 读文件发现重名技能时按相对目录区分，保留根技能。多个子目录重名时短名不执行。沙箱另见 CC-319-3d3f3d55f9。 | 61 |
| B1600 | CC-178-0a97e2838c | 无界面可直接调用无额外授权的目录限定技能。带工具声明时短名允许不放行，完整名允许生效。 | 61 |
| B1636 | CC-181-c36dba7e81 | 配置含 null 项目时，CLI 启动及本地 MCP 写入正常。14 组读写与三版官方一致，macOS 桌面可在该项目继续对话。 | 63 |
| B1645 | CC-181-aee8c65b77 | list/get 检查工具列表并显示失败详情，避免误报健康。 | 54 |
| B1670 | CC-183-7c51ad52be | 正常结束且无可见正文时补问一次，保留工具结果，跳过已交付的结构化输出。 | 64 |
| B1740 | CC-191-b3c2a723a4 | 逗号和竖线列表精确匹配工具名，显式正则仍按整体处理。CLI 和桌面均验证拒绝阻止执行。 | 65 |
| B1782 | CC-196-399df57a74 | 未信任目录的仓库自批无效，用户明确批准仍可连接。 | 54 |
| B1866 | CC-200-25c617fa2c | 非数组禁用列表按空处理，切换时修正。CLI 六组和桌面同路径两组通过。Moss 无官方内置服务启用列表分支。 | 66 |
| B1898 | CC-202-2a6e8b05db | 项目 URL 缺类型提示 http、sse、ws。其他来源另验。 | 50 |
| B1902 | CC-203-1ef1438bb3 | 普通 MCP 读取额外工作目录，集合变化时发通知。保留专用目录限制。初始目录提交 92d5c032，详见两批验收。 | 67 |
| B2022 | CC-208-40a21f1318 | JSON、stream-json 快速管道均可收到完整正文和最终 result。已验证排空结束回调与实际写入回调，保留关闭和超时分支。 | 68 |
| B2029 | CC-208-028d53f274 | set_model 非字符串参数返回 invalid_request 和原模型，后续请求仍可处理。 | 69 |
| B2146 | CC-212-b5a4e43378 | CLI 恢复实际工作树并读对文件，ExitWorktree keep 成功，重启回主目录，分叉不继承。 | 0 |
| B2159 | CC-212-b4a0ce07bf | 网页读取、原生搜索将 400 和 529 返回为工具错误。搜索保留先前的有效结果，单个请求错误也不会关闭后续搜索。桌面测试 6 次调用中 4 次失败。 | 70、71 |
| B2190 | CC-214-023f9c8f9b | --settings 文件限制为 2 MiB。打开后复查类型和长度，拒绝设备、目录和管道。超限链接报告传入路径。 | 72 |
| B2217 | CC-214-09bb73790e | src/** 限根目录，**/src/** 可递归。deny 和 ask 仍匹配嵌套目录。 | 60 |
| B2220 | CC-214-0b839f4d3a | 非交互分叉使用 fork 和子编号，匹配器、流式及继续恢复通过。桌面复制和交互分叉另验。 | 73 |
| B2283 | CC-218-9773679362 | 无效工具 JSON 以有界诊断返回，阻止误用默认参数。CLI 和桌面计数验证，Windows 路径仅模拟。 | 77、78 |
| B2302 | CC-218-e0351a7b3d | 主、子 Agent 按定义所属项目核对钩子和内联 MCP 信任。仅信任子目录不授权父目录定义。 | 42、79 |
| B2320 | CC-219-575b4868cf | 显式配置跳过错误项，流式报告名称和类型，交互提示待验。 | 50 |
| B2324 | CC-219-e0847bf7c4 | 项目命令和地址空白可诊断，HTTP 状态与菜单另验。 | 50 |
| B2477 | CC-228-5b61de2407 | 清理跳过项目记忆，嵌套旧文件复测保留。 | 25 |
| B2573 | CC-233-1421f2bf2f | 缓存时长可由环境变量配置，默认 15 分钟。500 毫秒时同一 URL 三读两次回源，0 保留默认值。桌面仍使用原网页工具。 | 39 |
| B2598 | CC-234-9654d2776f | 丢弃缺少文字的文本块，保留思考块并补齐缺失字段。CLI 和桌面 CDP 均通过。 | 78 |
| B2729 | CC-238-c6db15a213 | list/get 对禁用项显示 Disabled，进程日志无启动。 | 54 |
| B2731 | CC-238-11e6f8b374 | 项目助手过滤凭据变量，用户助手改用配置目录。插件有测试，独立 Agent、复杂值及其他平台待验。 | 80 |
| B2740 | CC-239-fa9df8468f | 从失效目录启动 CLI 提示更换目录，退出 1，无原始堆栈。正常帮助和失效目录 --version 仍成功。 | 81 |
| B2743 | CC-239-f755b0444d | 空闲期间自动释放过期网页；分时写入两页，不再访问 URL 时占用由 4096 降至 2048 再到 0 字节，与两版官方缓存类一致。 | 39 |
| B2816 | CC-243-b58de6f0f2 | 已验替换后接参数和反引号。复杂包装命令仍保守触发，待单验。 | 22 |
| B2886 | CC-246-f2f04cefdc | 缺少工具 ID 时在发出工具前回退。无效或内部保留 ID 返回错误回执，工具未执行。 | 82 |
| B2887 | CC-246-d940a9d197 | 旧正文超过 10,485,760 个 UTF-16 单位时跳过差异、保留写入和行数，边界值仍生成补丁。三版官方、Moss CLI 和 macOS 桌面已核验。 | 83 |
| B3004 | CC-251-3f5ed7bf81 | 链接路径与真实目录双向匹配拒绝规则，已验文件列表、内容和计数。 | 15 |
| B3028 | CC-251-4bf3f34bf3 | 启动和 MCP 跳过含空字节的目录。SDK、IDE 和钩子中途更新待验。 | 84 |
| B3062 | CC-251-d4f7d42809 | 两种项目设置均不能重定向配置及临时目录。保留用户值及相似键，覆盖大小写变体。 | 85 |
| B3100 | CC-257-1505c6ced7 | 设置来源的 MCP 重连和启用复查策略，已禁用服务必须先启用。REA 15 次回执一致。插件专属策略及真实受管配置热更新未验。 | 86 |
| B3103 | CC-257-acaf1cbe13 | 托管限制下重载保留命令行和会话的拒绝、询问，清除临时允许。CLI 与桌面均验证写入受阻。 | 28 |
| B3118 | CC-257-9baefdc94e | 项目配置读取拒绝管道、设备和超过 2 MiB 的文件。新增和删除保留原文件。动态输入另走原路径。 | 66 |
| B3119 | CC-257-d394c430be | 未换行片段超 256M 字符立即停止，已验真实上限。解析失败不再回显正文。 | 69 |
| B3180 | CC-259-f061e99f24 | 并发保存遵守配置锁。修复后十组共 60 次 MCP 添加全部落盘，原有项目保留。自动保存遇到锁占用跳过。 | 63 |
| B3218 | CC-260-a413f46c87 | CLI 沙箱正确识别括号路径，读写拒绝生效。桌面文件工具通过，桌面 Bash 沙箱初始化失败待查。 | 87 |
| B3219 | CC-260-17e3bce884 | 隔离编译异常的文件规则，拒绝与询问保护字面路径，允许不扩大授权。13 组 CLI 及桌面拒绝、成功对照通过。 | 88 |
| B3235 | CC-260-11074f5c12 | 原文件和具名备份均缺失时回退报错，桌面保留会话。CLI 重开能找到原目录备份。部分恢复策略差异见验收记录。 | 74 |
| B3236 | CC-260-68bcfaeaa7 | 撤销一轮后从读文件缓存移除该轮涉及的路径。外部修改后，保留轮次的文件仍有提醒，已撤销轮次的文件须主动再读。CLI、桌面与官方对照通过。 | 89 |
| B3237 | CC-260-d4f1a9cbb3 | 工作树目录消失时清除失效状态并回主目录。仅 .git 缺失官方仍入工作树，旧说明的首次失败未命中。 | 0 |
| B3250 | CC-260-d2fd155d2d | 授权后才检查搜索路径是否存在。拒绝时不再返回路径缺失或目录类型。 | 15 |
| B3257 | CC-260-3454b12cb7 | 混用转义和普通括号时，路径规则建议使用正斜杠或字符类。已验路径字符串。 | 90 |
| B3347 | CC-265-b6f5506cd8 | Moss 沿用 64 MiB 上限，低于官方 1 GiB。工具与钩子均提示部分保存。 | 23 |
| B3374 | CC-265-87da640bb0 | 非交互 CLI 与经该进程的 SDK 保留上轮 Bash 目录。子目录消失回启动目录，五组对照通过。云端未验。 | 0 |
| B3451 | CC-268-9ab6ed9d01 | 整次网页读取（含同源重定向）共用截止时间。正常、超时、禁用上限和非法值与三版官方一致，桌面显示失败数并可继续回答。 | 39 |
| B3458 | CC-268-3a920fe5ad | get 保留变量占位符，其他菜单与登录错误仍需核实。 | 54 |
| B3480 | CC-268-b515af4f89 | 普通 print 询问触发授权钩子。计划模式改写仍受 Moss 限制。 | 0 |
| B3551 | CC-269-72dacc203e | 路径拒绝现计入 SDK 回执。三类工具各记一次，缺失文件不计。 | 91 |
| B3615 | CC-271-a308f3b0bb | 受管 MCP 文件损坏或读失败仍保持独占，启动告警一次。REA 回放官方解析分支，Moss CLI 六组及桌面配置入口通过。 | 86 |
| B3622 | CC-271-4427a642a6 | grep 模式和选项值展开前复核目录。按官方 2.1.346，空匹配也检查目录，单文件规则不扩展为整目录拒绝。与第 218 批同一修复。 | 31 |
| B3628 | CC-271-a40e7fc5ce | 非流式回退可解析错标 text/plain 的消息。普通 JSON 和错误页对照及桌面 CDP 通过。 | 92 |
| B3629 | CC-271-b433e3ba8d | 通知触发的连续读取按 1、2、4 秒退避，封顶 30 秒。独立清单、断线和桌面实测通过。 | 93 |
| B3801 | CC-274-90932df013 | 项目文件拒绝宿主专用 sdk 条目，未扩展到代理文件。 | 50 |
| B3851 | CC-275-de9a6a82a1 | 带文件快照的恢复按名称去重，硬链接失败后验长再发布，拒绝短副本。Moss /branch 未携带快照，另记入口差异。 | 74 |
| B3921 | CC-277-4b18e0b69a | Grep 与 Glob 启动时区分进程、内存、进程句柄和系统句柄不足，真实无匹配仍正常返回。 | 94 |
| B3922 | CC-277-684867c86b | Write 把现有目录识别为目录并提示补文件名，保留其中的文件。 | 5 |
| B3954 | CC-277-eb9dd54638 | 按会话恢复累计费用和用量，流式、分叉和坏快照通过。 | 95 |
| B4025 | CC-280-38481db63c | 设置重读及编辑后自动检查、历史快照跳过管道。CDP 复测正常改动及管道。 | 97、20 |
| B4031 | CC-280-6831040f41 | 后台 Shell 保留良性退出码及原因。CLI 和桌面已验直接启动。 | 98 |
| B4107 | CC-281-0eaa1fd86c | 阻止已结束的工具块重放。截断文本保留前文并最多续写三次，桌面实测通过。 | 82 |
| B4108 | CC-281-704f070244 | 网关漏发块起始时保留已完成的文本或工具回执。官方云搜索不在迁移范围。 | 82 |
| B4116 | CC-281-5294176e98 | 纯文本助手历史恢复后能继续对话。10 组 stream-json 输入、3 组旧文件与两版官方请求一致。macOS 桌面重开三种会话后均收到回复。 | 99 |
| B4124 | CC-281-2f580475c8 | 通配符匹配前排除含 NUL 的规则。CLI 和桌面均验有效转义及误拒绝。 | 100 |
| B4129 | CC-281-8659a51af8 | 四种文件工具遇空字节路径均返回单次工具错误，会话可继续。桌面已验 Read。 | 101 |
| B4267 | CC-282-378100c9bc | 八个顶层托管布尔锁按官方限制值处理错误类型，保留同级拒绝并提示字段。嵌套和特殊锁待核。 | 103 |
| B4269 | CC-282-edc3d540d9 | 仅允许托管规则时，用户、仓库、附加目录技能和旧命令不再预授权工具。官方插件清单待核。 | 104 |
| B4309 | CC-282-cdcc950618 | 本地保留名前缀允许仍无法执行对应技能和命令。claude-ai 限制后续撤销，远程同步及插件授权未验。 | 105 |
| B4310 | CC-282-7919e3ec38 | 本地 anthropic-skills 命名空间的技能和命令不再加载。claude-ai 后续撤销限制，插件和工作流未核实。 | 105 |
| B4349 | CC-283-9b7cfc9f57 | 增删拒写均退出 1，用户和本地配置不误报成功。 | 106 |
| B4415 | CC-284-412c48a9f2 | SDK 坏图在原位换成说明，七组保留首问与重启后的第二问。三种坏文档在官方也会被网关持续拒绝，待查。 | 107 |
| B4520 | CC-285-1c04ce9fa3 | 同步钩子退出后，子进程继承管道时等待静默窗口。有尾部数据继续收集，残缺的阻断结果向用户显示原因。 | 108 |
| B4557 | CC-285-8bd3642884 | Edit、Write 拒绝特殊文件，校验后目标变为设备链接也会拒绝。未单验 IDE 差异审批。 | 109、72 |
| B5012 | CC-290-c55e9dc58e | 只读命令的选项通配符按目录执行 Read 拒绝和工作区外限制。已验 find、grep、rg 等和桌面。普通通配符仍按 Moss 规则确认。 | 31 |
| B5067 | CC-290-4229d493de | 两个项目来源均不能改写附件开关，核对用户和启动环境禁用时实际请求不含引用文件内容。 | 85 |
| B5108 | CC-292-8c09d38051 | 直接目标不可读时区分权限和其他 I/O 错误，后者提示重试。桌面已验真实权限错误。 | 94 |
| B5113 | CC-292-7cafb170c6 | 立即发送时保留后台代理，同模式纯文本按序合并。REA 与桌面 CDP 一致。 | 111、112 |
| B5216 | CC-295-dc7f5ee63c | 命令及 HTTP 失败策略覆盖工具和独立执行器。实测命令缺失、超时、非零退出及 HTTP 500，拒绝均无摘要请求。 | 113 |
| B5351 | CC-296-7ee1ecf091 | 本地 MCP 旧字段可替换结果，新字段优先。尚需验证受管设置在不同会话中的加载及优先级。 | 114 |
| B5403 | CC-296-fc593110d6 | 首轮说明上限改为 4096，服务器说明共用安全截断。 | 56 |
| B5533 | CC-299-641bf6a2cb | 计划模式下钩子允许文件写入仍需确认。Shell、MCP 和 mod 分支未验。 | 49 |
| B5536 | CC-299-d0def6ae07 | 回退后触及输出或上下文上限，保留正文并续写，耗尽显示错误。 | 82 |
| B5554 | CC-299-128262e796 | 误加 anthropic-skills: 时建议可用技能名，隐藏或被拒绝的技能不给建议，不自动执行。 | 115 |
| B5652 | CC-300-f4b8f0dcb7 | 两类钩子丢弃未知键。无效参数或受限目标仍阻断，报错措辞有差异。 | 36 |
| B5677 | CC-301-785d04bfc5 | 异常退出码且零结果时提示重试，不再返回内部命令行。SIGINT 差异见记录。 | 94 |
| B5907 | CC-309-19629eda21 | 禁用后第二次授权不再启动 MCP。显式启用后恢复，模型残留的工具名另查。 | 116 |
| B6004 | CC-311-80fcb81d5b | 连接失败只显示一次 ENOENT，重复错误码有单测。 | 54 |
| B6036 | CC-311-d4d258730f | 普通及无人值守 429/529 均先检查禁止重试头，桌面展示错误和手动重试。 | 29 |
| B6077 | CC-312-0bc073215e | 仅显示开头时标记路径。Write 在校验与落盘前要求完整读取，续读一页不能解除保护。 | 117、118 |
| B6274 | CC-317-ed464e3b29 | 本地 -p 保存会话或配置遇磁盘或配额错误时报告。文本和 JSON 退出 1，流式通知。 | 119 |
| B6292 | CC-317-b16a160d17 | 超时仅保留完整记录，标记不完整并隐藏总量。没有可用结果时返回超时错误。 | 15、94 |
| B6317 | CC-317-9fd3ca2cce | 重复 Read 重新读取文本、相同范围和 Notebook。文件同长度、同时间戳也能读到新内容。 | 3 |
| B6339 | CC-318-968359c115 | 锁冲突下 remove 不再误报成功，网络盘与登出另验。 | 63 |
| B6341 | CC-318-5d5700ae38 | 增删必须持锁，超时未落盘，锁释放后保留并发字段。 | 106 |
| B6372 | CC-318-2c7bde60dc | 损坏配置时退出码为 1，保留原文件并提示恢复。打印、MCP 列表、添加项目服务器共 15 种组合与两版官方一致。 | 63 |
| B6373 | CC-318-cadaeaa145 | 空、空白或全 NUL 且没有可恢复备份时按默认配置启动。有备份仍提示修复。桌面真实会话完成首轮请求且未生成损坏副本。 | 63 |
| B6374 | CC-318-07b52a15d5 | 按官方规则优先选择有项目或启动状态的备份，识别旧目录、副本截断和只读目标。临时锁定备份目录后，8 条提示逐条执行，恢复内容一致。 | 63 |
| B6444 | CC-319-5073641b59 | 保存后只忽略内容相同的通知。立即外加拒绝后，CLI 和桌面均拦截下一次写入。 | 120 |
| B6451 | CC-319-852b2194eb | 审批期间 notebook 换序后拒绝过期编辑，重新读取可继续；执行前重查目标，缺失 ID 不再误删相邻单元格。 | 121 |
| B6519 | CC-319-3d3f3d55f9 | 开启沙箱后不再因文件操作发现下级技能，直接从目标目录启动仍可用。未验证会话内切换。 | 122 |
| B6556 | CC-321-c665712ffd | 写入前复核重复匹配、空旧字符串及 notebook 类型。CLI 和 Electron 已核对普通文件，真实 UNC、WSL 和 /net 挂载待验。 | 10 |
| B6568 | CC-321-202404d3b0 | 同次调用的不同钩子输出分文件，相同内容复用，桌面已读回两份原文。 | 23 |
| B6575 | CC-321-1ab2890889 | 摘要模型未返回文本或仅返回空白时，工具回执失败并提示重试。桌面会话显示失败数量并继续。 | 70 |
| B6595 | CC-321-aab1909f11 | 同一并发组排队的 Bash 各自从组起始目录执行。后续轮次保留成功的切换。CLI 限并发和桌面验证通过。 | 123 |
| B6615 | CC-321-77f6144aea | NotebookEdit 写入前失败时走工具失败分支。CLI 与 Electron 核对了失败钩子、模型回执及磁盘结果。 | 121 |
| B6684 | CC-323-7e228edca4 | 第 210 批已保留手动修改。删除后明确新增权限仅写本次变更，后台自动保存与其他字段待核。 | 124 |
| B6686 | CC-323-1b3eff1880 | Edit 拒绝设备与管道，对报告零长度的文件应用 10 MiB 读取上限。Bash 和 Linux /proc 仍需核对。 | 109、72 |
| B6689 | CC-323-ceceb0f10b | 原目录删除后工作树保留或移除均正确退出并清除恢复标记。CLI 和桌面通过，交互式 /resume 和退出选择框未单验。 | 0 |
| B6712 | CC-323-e6860e9100 | 终端不把内联文本输入、重定向或追加误报为读取文件。普通读取保持原样。CLI 和桌面验证。 | 17 |
| B6732 | CC-323-7cb6572256 | 要求沙箱的参数设置整份被拒绝时，启动前报出字段并退出。34 组对照，20 组拒绝且零模型请求。SDK 内联单测通过。 | 2 |
| B6757 | CC-323-5970f2c2c2 | 数据表中保留空单元格，后续值按原列送给摘要模型。含合并单元格、嵌套表与多段文本的回退行为已对照。 | 39 |
| B6803 | CC-323-ea7efdca61 | 临时结果在正常退出、中断和终止时清理，普通会话保留。 | 23 |
| B6859 | CC-323-e06886b1da | 会话目录读取失败计错，缺失忽略。其他清理分支另验。 | 25 |
| B6972 | CC-325-c8e44ae5c4 | 预热及桌面多会话按项目读写配置，stdio 与 WebSocket 不再串用。目录移动后来源标记待核。 | 126 |
| B7076 | CC-326-bc409e3be6 | Bash 写入或删除文件时不再折叠为读取或搜索。交互终端和桌面验证重定向、排序和删除。 | 17 |
| B7108 | CC-326-376e12b829 | CLI 列表误收提示词时提醒，疑似工具授权歧义时停止。管道及多值规则已测，交互终端待复核。 | 127 |
| B7150 | CC-326-2244205fe1 | add-json 区分对象、传输和字段错误，错误输入不落盘。 | 50 |
| B7404 | CC-326-19401c2553 | 拒绝等待初始化与后台或工作树 tmux 的冲突组合，避免误建工作树。保留 -- 后的正文。 | 81 |
| B7432 | CC-327-54856002e3 | add-json 支持管道，子会话拒绝读取，保留 1 MiB 上限。 | 128 |
| B7441 | CC-327-be4fcfa746 | 项目级 MCP 增删只改指定服务，保留其他顶层字段、原始占位符和未识别服务。无效 JSON 保持原文。 | 66 |
| B7442 | CC-327-553c0e590e | 命名导出使用独占创建。已有文件保持原文并提示使用 /export。交互对话框默认改名，明确确认才替换。CLI 和桌面会话终端验证。 | 33 |
| B7557 | CC-327-21e70dad90 | 没有 mcpServers 且顶层已有合法服务时，add-json 退出并保留原文件。显式设置 mcpServers 后可以添加。 | 66 |
| B7612 | CC-328-20ed87741f | macOS 桌面和 CLI 的 Bash 工具在 zsh 运行前关闭 EQUALS 扩展。五组命令与官方一致；Linux zsh 和 Windows 的相应 POSIX shell 仍待原生验证。 | 40 |
| B7618 | CC-328-c40cfb4a9a | 项目定时任务文件无法读取时拒绝增删，保留原文。核对了正常、首次保存、只读列表和会话内任务。 | 129 |
| B7619 | CC-328-898ebd7e19 | 项目任务保存时保留可修复的坏记录；桌面运行视图跳过坏记录，低层配置仍可修复 cron。已核对创建、列举、删除、触发。 | 129、130 |
| B7749 | CC-329-47e66a8222 | 重读失败后保留原件，显式保存报错，自动保存跳过。已验证权限丢失、损坏文件和模拟超时，网络盘未验。 | 63 |
| B7886 | CC-330-ae73d5104f | 按文件、会话 ID 和 --continue 恢复缺失或损坏的时间戳。20 个 CLI 场景与 2.1.346 一致；桌面四例实际收到上下文。 | 27 |
| B7914 | CC-330-d658191a9f | 本地 -p 的三种输出格式收到 ENOSPC 或 EDQUOT 后提示并退出 1。 | 68 |
| B8031 | CC-331-b4615620d6 | CLI 结束钩子读取前等待写入，桌面四轮一致。SubagentStop 只验证等待顺序，真实子代理待验。 | 131 |
| B8157 | CC-332-b5477acbc4 | 分段匹配消除多星号回溯，CLI、桌面均验。绕过模式的规则差异另查。 | 100 |
| B8346 | CC-333-0250bb8b63 | 桌面运行时重建后仍按会话限速。两轮 CDP 验证各 3 次，暂缓内容只交付一次。 | 133、51 |
| B8356 | CC-333-f77d5c8ddf | 普通 Edit 和 NotebookEdit 遇到缺失文件时不登记新建标记；桌面撤销保留用户放回的文件，真正新建的文件仍可撤销。 | 74 |
| B8376 | CC-333-250fc7cc54 | 只写收件箱追加失败时保留原文。标已读失败仅重试确认，避免重复触发，也保留并发追加消息。终端与桌面通过。 | 134 |
| B8387 | CC-333-5ee5bb2722 | 文件头重试按 CRLF 和 LF 拆行，保留正文。CLI 和桌面验证冒号、glob 描述，其他入口由共享解析覆盖。 | 135 |
| B8390 | CC-333-3f9a886ab2 | 12 项关联任务在同一回复中删除后，面板只余保留项及新建 #14。锁超时后的删除和回执与官方一致。 | 8 |
| B8606 | CC-334-ef58b196bd | 按 NUL 分隔 Git 忽略列表。两种 quotePath 设置下，CLI 和桌面都复制中文名及空格文件。 | 0 |
| B8641 | CC-334-fa5a9fc1ec | HTML 识别忽略大小写，保留原头。多地址连接失败列出每个地址的错误。CLI 与桌面通过。 | 39 |
| B8782 | CC-335-5f84c6e841 | 启动读不到配置时提示并停止写回。CLI 与桌面保留只写文件，模拟 I/O 错误通过，真实磁盘超时未验。 | 63 |
| B9193 | CC-339-28c83de61f | --settings 和 --debug-file 展开家目录，等号与空格形式均验证了配置生效和日志位置。其他参数未测。 | 125 |
| B9197 | CC-339-2ad5b23e51 | 提示词引号解析与失败图片均通过，桌面命令已接入。 | 52 |
| B9299 | CC-340-0a46939b2c | SIGKILL 后前台和后台均报告失败，正常 grep 无匹配和 diff 差异仍成功。 | 98、17 |
| B9349 | CC-341-970c0f15de | 空会话 /compact 在文本、JSON 和流式结果返回错误原文，退出码与官方一致。 | 107 |
| B9359 | CC-341-ea61936969 | 增删规则和目录使用最新设置，删除文件后不恢复旧授权。错误规则、异常根节点、钩子阻止写入待核。 | 124 |
| B9439 | CC-345-a0f3d0f8e7 | 校验拒绝的 Edit、Write、NotebookEdit 不进入首次备份；实际写盘报错仍保留备份。桌面预览和文件内容已对照。 | 74 |
| B9531 | CC-346-4be6ca72c7 | 已声明 tools 的服务即使遗漏或关闭 listChanged 也接收更新，无需重连。 | 116 |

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
