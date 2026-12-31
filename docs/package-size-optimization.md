# Moss 安装包体积优化方案

更新时间为 2026-12-31。本文记录 `v0.1.76` 桌面安装包的体积基线、内置 App 的平台差异，以及在保持功能和离线能力的前提下可以继续处理的项目。

## 结论

当前安装包的主要体积来自四个部分：Electron/Chromium、本地 Node/Python 运行时、渲染器和生产依赖、内置 App 归档。主程序源码和内置 skill 只占很小一部分。

优先顺序如下：

1. 先对 Core 做平台裁剪和依赖排除。这部分对 macOS、Windows 都有效，而且不改变用户功能。
2. 内置 App 继续使用已验证的 `source` 移除和 esbuild 方案。带模型或媒体引擎的 App 采用按需下载，同时提供完整离线包。
3. 将 Node、Python、Windows Git 运行时拆成可验证的按需组件。Node 仍需随桌面版提供，Python 和 Git 可以优先改成首次使用下载。
4. 任何需要联网才能首次使用的方案都要保留 full/offline 发布形态，不能直接替换现有离线安装包。

## 当前发布基线

数据来自已发布的 `v0.1.76` 和当时的内置 App 市场索引。安装包大小是下载文件大小，App 大小是 App ZIP 大小。App 解压到用户目录后会占用更多磁盘空间。

| 平台 | 安装包 | 内置 App ZIP | App 占比 |
|---|---:|---:|---:|
| macOS arm64 | 535.8 MB | 183.91 MB，10 个 | 34.3% |
| Windows x64 Portable | 380.3 MB | 40.50 MB，8 个 | 10.6% |
| Windows x64 Setup | 380.6 MB | 40.50 MB，8 个 | 10.6% |

Windows 没有 `moss.document` 和 `moss.pdf` 的旧版平台包，所以 Windows 的 App 数量和 macOS 不同。这是平台发布矩阵造成的差异，不是 Core 打包脚本临时删除了 App。

## 内置 App 基线和已验证结果

### 当前 v0.1.76 的 App

| App | macOS arm64 | Windows x64 |
|---|---:|---:|
| `moss.pdf` | 83.56 MB | 未发布旧版平台包 |
| `moss.document` | 67.59 MB | 未发布旧版平台包 |
| `moss.computer-use` | 18.16 MB | 25.91 MB |
| `moss.spreadsheets` | 5.39 MB | 5.39 MB |
| `moss.browser-use` | 5.14 MB | 5.14 MB |
| `moss.visualize` | 1.68 MB | 1.68 MB |
| `moss.presentations` | 1.01 MB | 1.01 MB |
| `moss.templates` | 0.66 MB | 0.66 MB |
| `moss.buddy` | 0.39 MB | 0.39 MB |
| `moss.app-builder` | 0.32 MB | 0.32 MB |
| **合计** | **183.91 MB** | **40.50 MB** |

因此，macOS 的主要 App 优化目标是 PDF 和文档，两个 App 合计 151.15 MB，占 macOS App 总量的 82.2%。电脑操控不是主要体积来源，Windows 包即使移除全部当前 App，最多也只能减少约 40.5 MB。

### PDF App

PDF App 已在 `moss-apps` 的 `0.3.7` 方案中完成一次实测优化，结果如下。

| 平台 | 优化后 ZIP |
|---|---:|
| macOS arm64 | 27.7 MB |
| Linux x64 | 29.5 MB |
| Windows x64 | 30.8 MB |

相对旧版 macOS 83.6 MB，减少约 66.9%。方案使用 esbuild 合并纯 JavaScript，去掉 `source/`，只保留 PDF.js 的 CMap、标准字体、WASM、ICCS 数据，保留 `@napi-rs/canvas`、中英文 Tesseract 模型以及 LSTM OCR 核心。CDP PDF 测试、离线 OCR 和三平台包签名校验已通过。

### 文档 App

文档 App 的体积主要来自 Pandoc 和 Typst 两个本地引擎，JavaScript 后端只有约 3.4 MB。删除 `source/` 的收益较小，真正的收益来自引擎压缩。

`moss.document@0.4.7` 已验证以下方案。

- `includeSource: false`，内置发布包不带可编辑源码
- Pandoc 和 Typst 使用 Brotli q6 分片
- 保留旧 gzip 分片兼容
- Windows x64 增加原生引擎和离线验证
- DOCX、HTML、PDF 离线转换通过

| 平台 | 优化后 ZIP |
|---|---:|
| macOS arm64 | 50.93 MB |
| Linux x64 | 48.81 MB |
| Windows x64 | 51.72 MB |

macOS 从约 67.6 MB 降到 50.9 MB，减少约 24.7%。Pandoc 和 Typst 不能从完整离线包中删除，否则会丢失格式转换和 PDF 排版功能。后续可增加“核心包 + 首次使用下载引擎”的在线形态，同时保留当前离线形态。

### 其他 App 的处理优先级

下表是对其他 App 的文件级盘点。数字是当前发布包范围和预计可节省量，属于分析值，正式修改前需要针对每个 App 生成新包并跑功能回归。

| App | 当前包 | 预计可节省 | 主要处理 |
|---|---:|---:|---|
| `moss.anything-rag` | 237–245 MB | 130–135 MB | 删除 source 中重复模型分片，裁剪 ONNX Runtime 和非目标平台 native |
| `moss.media-tools` | 190.8 MB | 125–140 MB | Whisper 模型改为首次使用下载，另发离线包 |
| `moss.media-studio` | 192–219 MB | 125–140 MB | 与 media-tools 共用按需 Whisper 模型 |
| `moss.transcription` | 152–193 MB | 135–145 MB | Whisper 模型改为按需下载 |
| `moss.player` | 143–180 MB | 33–35 MB | 删除未使用的 `ffplay`，再评估 FFmpeg 精简 |
| `moss.arcade` | 29.9 MB | 15.3 MB | 关闭 source，避免重复携带游戏 HTML |
| `moss.frp` | 32.1–32.6 MB | 13.7 MB | 关闭 source 中重复的 `frps-server` |
| `moss.claude-code` | 17.8 MB | 8–12 MB | 只保留当前平台 ripgrep 和音频 native |
| `moss.hyperframes` | 59.7 MB | 5–15 MB | 移除调试文件、source map 和构建期文件 |
| `moss.code-map` | 44.8–45.7 MB | 0.5–2 MB | 只保留运行所需原生二进制 |
| `moss.file-cleaner` | 40–103 MB | 0.5–5 MB | 裁剪 Czkawka 平台二进制和冗余资源 |
| `moss.bob` | 约 1–3 MB | 约 2.45 MB | 已实测 source 移除收益，按版本复测 |

建议顺序是 Anything RAG、音视频模型、player、Arcade/FRP、Claude Code，最后再处理 HyperFrames 和小型 App。模型改为按需下载后，功能仍保留，但首次使用需要网络。离线用户使用 full/offline 包。

## 内置 App 之外的安装包拆解

### Electron/Chromium

当前 macOS Electron Framework 解压约 260 MB，是安装包最大的固定成本。它包含 Chromium、V8、SwiftShader、ICU、FFmpeg 和 locale 资源，其中 Chromium 主体不能删除。

Electron Framework 当前带有约 45.2 MB 的 locale 文件，其中很多是 Chromium 的性别变体目录。electron-builder 已支持 `electronLanguages`，可以先只保留 `en-US`、`zh-CN` 和应用实际使用的语言，再做 macOS、Windows 原生菜单和错误页回归。预计可减少约 20–40 MB 的安装包下载体积，具体数值必须以实际构建测量为准。

### Renderer 和 App 依赖

干净构建的 `ui/dist/renderer` 约 27 MB，当前已经通过发布前清理避免历史 Vite chunk 累积。剩余可以检查以下内容。

- `@open-file-viewer/core` 原始目录约 110 MB，`mermaid` 约 76 MB，`pdfjs-dist` 约 37 MB。它们的主要代码已经被 Vite 打进 renderer，仍作为生产依赖复制进 `app.asar` 的可能性很高。保留 `package.json` 声明和构建期依赖，增加打包排除规则，验证所有 renderer 路由后可去掉这部分重复文件。
- `node-pty` 原始目录约 63 MB，主要大文件是 Windows x64/arm64 的 PDB 和重复 native 预构建。macOS 包只需 macOS native 文件，Windows x64 包只需 Windows x64 文件。按目标平台清理 PDB、另一平台预构建和构建源码，预计可减少约 30–55 MB 的安装包下载体积。
- renderer 里仍有两套 Mermaid/Cytoscape 相关 chunk。统一版本并保持按路由懒加载，预计再减少约 1–5 MB。
- `ui/src` 约 7.4 MB，但 renderer 已经构建完成。主进程运行时主要需要 `.mjs`、少量 `.cjs` 和 JSON，测试、TypeScript/TSX 源码、文档和类型声明可以改为显式 allowlist。预计可减少约 1–3 MB 的安装包下载体积。

这些项目不涉及用户功能，但需要 `verify:package`、Electron 启动、终端、PDF/Office 预览和 App UI 回归。

### 托管运行时

当前资源归档大小如下。

| 运行时 | macOS arm64 | Windows x64 |
|---|---:|---:|
| Node | 50.0 MB | 35.7 MB |
| Python | 25.1 MB | 21.9 MB |
| Git | 不随 macOS 包提供 | 由 Windows runtime 方案管理 |
| **现有归档合计** | **约 75.1 MB** | **约 57.6 MB，未计可能的 Git 变体** |

Node 是 App runtime 和主流程的重要依赖，不能简单移除。Python 主要服务图片、文档和数据工作流，Windows Git 主要服务仓库操作，可以改成首次使用下载，并使用已有 SHA-256 校验和缓存。预计可以减少约 20–50 MB 的安装包下载体积，但这会改变首次使用行为，所以必须同时保留离线包。

### 其他资源

- ripgrep 已在 `after-pack` 按平台删除非目标目录，macOS 约 4.2 MB，Windows 约 5.2 MB，剩余收益很小。
- 内置 skill 约 56 KB，app-market 配置约 12 KB，shared 运行时约 180 KB，不能作为主要优化目标。
- host-contracts、app-sdk 和 app-runtime 合计约 2.4 MB，是 App 校验和运行时协议，删除会影响 App 功能，收益有限。
- Bob 每个平台约 1.2–1.3 MB，已经按目标平台复制，继续裁剪的收益很低。
- `cli.js`、hostd、屏幕捕获和语音 helper 是桌面终端及系统能力所需文件，不能当作冗余资源删除。

## 推荐实施顺序

### 第一阶段，Core 低风险裁剪

1. 为 Electron 配置 `electronLanguages`，保留中文和英文，完成 macOS/Windows UI 回归。
2. 在 `after-pack` 清理 `node-pty` 的非目标平台预构建、PDB、源码和测试文件。
3. 在 renderer 已完成构建的前提下，排除 `@open-file-viewer/core`、`mermaid`、`pdfjs-dist` 的重复生产目录，保留构建期依赖和许可证。
4. 把 `files: ["src/**/*"]` 改成经过验证的主进程运行时 allowlist。

这组改动预计可以从每个平台安装包中节省约 50–100 MB，具体数字以构建结果为准，功能不需要下线。

### 第二阶段，内置 App 资源处理

1. 将 Core 的 pinned 版本更新到已验证的 PDF `0.3.7` 和文档 `0.4.7`。
2. 处理 Anything RAG 的模型分片、音视频 Whisper 模型、player 的 ffplay、Arcade/FRP 的重复 source。
3. 每个 App 都保留 source 在源码仓库，release 包按 `includeSource: false` 生成。

### 第三阶段，按需运行时

1. 将 Python 和 Windows Git 改为可验证的按需下载。
2. 保留 full/offline 安装包，允许离线环境一次安装全部运行时和 App。
3. 为首次下载、断点恢复、哈希校验和无网络错误增加 UI 与自动化测试。

## 验证要求

每次体积优化都要同时记录压缩包大小和解压后大小，并跑以下回归。

- `bun run --cwd ui check`
- `bun run --cwd ui verify:package --platform=darwin --arch=arm64`
- `bun run --cwd ui verify:package --platform=win32 --arch=x64`
- 终端、PDF、Office 预览、App UI 和 native tool bridge 测试
- 无网络条件下的离线包验证
- SHA-256、签名、自动更新和 blockmap 验证

任何“按需下载”只应作为新增发行形态，不能直接替换完整离线安装包。这样可以在减少默认安装体积的同时保留全部功能和离线能力。
