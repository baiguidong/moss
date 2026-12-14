# Read 首次读取时忽略空白页码

Moss 2.1.88 的本地 Agent 读取 Markdown 时，只要模型发出 `pages: ""`，就会在打开文件前报页码格式错误。用 REA 回放官方发行包，Claude Code 2.1.88 和 2.1.294 均可复现，2.1.295 和 2.1.346 的同一次调用能返回正文。[官方 2.1.295 修复记录](https://github.com/anthropics/claude-code/blob/893f3ddb7d81e4f69d56404760e73ce9845cf182/CHANGELOG.md#L4812)

## 方案与评审

官方 2.1.295 的会话历史保留模型发出的参数。在执行前后的工具钩子中，空字符串、纯空格和制表换行对应的 `pages` 字段都已省略，而 `" 1 "` 保留原值。Moss 在 Read 的输入 schema 解析执行副本时移除全空白页码。桌面、CLI 和钩子改写的输入共用此规则，独立的 `mcp serve` 入口也用 Read 的 schema 解析后再校验和执行。

评审核对了三个边界。模型看到的 `pages` 仍是可选字符串。非空字符串继续走页码格式与 20 页上限校验。`null` 和数字继续触发类型错误。桌面沿用现有 Read 工具行，首次成功即可展开正文。

## 验收标准与结果

| 场景 | 通过标准 |
|---|---|
| 页码省略、空串、纯空格、制表换行 | Markdown 首次返回正文。两页 PDF 走整份读取。执行前后钩子都收不到 `pages` 字段。 |
| 页码为 `"1"` 或 `" 1 "` | 钩子收到原字符串。两页 PDF 只提取第 1 页。 |
| 页码为 `"abc"` 或 `null` | 分别报告格式错误、类型错误。 |
| 会话回传 | 模型历史里的每个原始值和字段是否存在都保持一致。 |

通过本地回环模型在官方 2.1.295、Moss CLI 和真实 Electron 会话各执行 16 次调用，逐项核对了回执和钩子。单独从桌面输入框触发一次空页码读取，界面只出现一条 Read 记录，显示「10 行输出」，展开后可见样本正文的最后一行。另通过 stdio 在官方与 Moss 的 `mcp serve` 各验收 4 例。

定向回归 18 项通过，核心套件 673 项通过，按仓库默认配置跳过 Filesystem 与 Git 两项外部 MCP 集成。桌面套件 2,035 项通过，桌面类型与契约检查、Node 构建均通过。可在仓库根目录重跑定向回归。

```sh
bun test ./src/tools/FileReadTool/pages.test.ts ./src/tools/FileReadTool/largeText.test.ts ./src/utils/attachments.fileChanges.test.ts
```
