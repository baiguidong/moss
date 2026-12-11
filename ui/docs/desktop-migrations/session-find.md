# 当前会话查找

## 方案和来源

Claude Code 2.1.339 的 Webview 将渲染文本和节点位置配对，按字面查找，支持跨行内节点、大小写归一、当前项高亮、前后回绕以及 10,000 处上限。REA 6.5.0 分析官方 2.1.341 VSIX，并抽取 dht 和 cht（Webview 字节 2817977、2818060）执行跨节点、中文、标点和上限断言。[官方更新](https://github.com/anthropics/claude-code/blob/60c5be488794b0b88473ba56ddf8653690572753/CHANGELOG.md#L358)

Moss 的消息列表会卸载旧行。查找按当前加载的用户正文和助手 Markdown 建立索引，条目保留消息 ID、文本块和块内位置。助手索引与渲染器使用相同的 Markdown/GFM 解析流程。定位先挂载消息，再由 React 高亮对应文字；匹配长代码时展示含该位置的完整源码。查找框说明历史范围。桌面提供放大镜、⌘/Ctrl+F、Enter、Shift+Enter 和 Esc。

## 评审记录

逐项检查了虚拟列表定位、同一回答内的重复匹配、跨粗体的文字、流式追加、代码折叠、会话切换、原输入焦点和快捷键范围。仅在输入非空查询时才解析消息。索引随消息对象释放。查找共用客户端的现有消息列表，无需 IPC 或模型调用。

## 验收标准与结果

- 两项单测覆盖中文、大小写、标点、代码、GFM、用户原文、工具步骤排除及 10,000 处上限。
- 在生产 Electron 中构造超过 13 万字的会话，先确认早期消息已卸载，再搜索一个横跨粗体的词；核对第一处的两个高亮节点和同一回答中的第二处。前进、后退均能回绕。
- 定位代码第 40 行之后的内容、搜索零命中、接收新回答后实时出现匹配、Esc 恢复先前输入焦点、从放大镜重新查找用户消息，均通过。查找期间的本地模型请求数没有增加。
- `bun test ui/tests/session-find.test.ts`、`bun run --cwd ui check`、`bun run --cwd ui build:renderer` 和 `node ui/scripts/test-session-migrations.mjs --session-find` 均通过。
