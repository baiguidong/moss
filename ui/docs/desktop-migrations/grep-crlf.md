# 工作区搜索识别 Windows 换行

在本地工作会话中，Agent 使用 Grep 搜索行尾时，正文、计数和文件列表应同时包含 LF 和 CRLF 文件。桌面沿用现有搜索工具行。

用同一组样本对照官方 2.1.346 默认 Grep。普通行尾锚点匹配两种换行，显式搜索回车或十六进制回车只匹配 CRLF 文件。Moss 在专用 Grep 的 ripgrep 参数中选择对应模式，其他使用 ripgrep 的文件枚举调用继续使用各自的参数。[官方修复](https://github.com/anthropics/claude-code/blob/893f3ddb7d81e4f69d56404760e73ce9845cf182/CHANGELOG.md#L20)

评审覆盖显式回车、混合换行、多行模式和无结尾换行。定向回归先在旧实现复现遗漏，再通过全部 6 项测试。真实 Electron 和回环模型验证相同内容的两份文件在正文均返回第 2 行，计数各为 1，文件列表均可见。可用 `ui/scripts/test-session-migrations.mjs --grep-crlf` 重放。
