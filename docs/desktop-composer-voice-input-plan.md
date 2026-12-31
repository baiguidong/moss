# 桌面主会话语音输入实施文档

## 目标

为 Moss 桌面端主会话输入框增加语音输入能力。

用户点击输入框中的麦克风按钮后开始说话，识别出的文字持续写入当前输入框。用户仍然通过原有的发送按钮或 Enter 发送消息。

语音输入属于 Composer 的输入方式，不直接创建会话、不直接发送 Agent 请求，也不新增 Host Contract。

本次实现不增加第三方 npm 依赖、模型文件或远程官方 `voice_stream` 依赖。桌面端通过随包的平台 helper 调用系统语音识别 API。Windows 桌面安装版保留麦克风入口，点击时再检查组件和语言包，失败后允许直接重试。

## 范围

### 本次实施

- Moss 桌面端主会话 Composer
- 输入框内的麦克风按钮
- 录音、听写状态和错误状态
- 中间结果和最终结果写回当前输入框
- macOS 和 Windows 系统原生听写 provider
- 桌面设置中的 X-ASR 中英离线听写，模型和运行库按需安装
- 桌面 WebUI 浏览器可用的默认听写能力
- App 自定义转写 provider 的内部扩展点，暂不接入具体 App

### 不在本次范围

- 移动端专用麦克风按钮
- `moss.voice/v1` 或其他新的会话 Host Contract
- 语音结果自动发送
- Moss 自己实现云端语音转写服务
- Moss 保存原始音频
- 修改 Android 或 iOS 输入法
- 恢复 Claude Code 风格的 `voice_stream` 远程链路

WebUI 手机模式直接使用系统输入法自带的语音输入。Moss 只接收输入法写入文本框的文字，不显示额外的麦克风按钮，也不实现移动端录音和转写。

## 当前代码边界

桌面 Composer 的输入状态由 `ui/src/renderer-react/App.tsx` 管理，具体输入框和工具栏位于 `ui/src/renderer-react/components/chat-area.tsx`。

语音识别完成后应调用现有的 `onChange` 输入更新路径，不能调用 `window.agentDesktop.send`、`sendAgentPrompt` 或任何会话发送接口。

之前临时增加的以下内容已经删除，本方案不再恢复它们：

- `packages/host-contracts/src/voice.mjs`
- `moss.voice/v1` 的生成类型和校验器
- Host Contract README 中的语音方法
- `ui/src/main.mjs` 中的会话语音协议注册和 Handler。平台 helper IPC 不属于 Host Contract

## 用户流程

1. 用户打开主会话输入框。
2. 用户点击麦克风按钮。
3. 启动时显示进度，音频就绪后麦克风高亮。再次点击结束听写，等待最后一段文字。
4. 中间识别结果显示在输入框中。
5. 最终识别结果写入当前光标位置。
6. 用户可以继续编辑、删除或补充文字。
7. 用户通过原有发送操作提交文字。

如果识别失败，输入框中已经存在的文字和附件必须保留，按钮恢复可用状态，并通过全局错误提示显示可理解的错误信息。错误信息不写入 Composer 内容区域。

## Provider 抽象

在 UI 或共享的桌面输入层增加语音转写 provider 抽象。provider 只负责产生文本，不负责会话发送。

```ts
export type VoiceInputProvider = {
  id: string
  source: 'system' | 'app'
  isAvailable: () => boolean | Promise<boolean>
  start: (callbacks: {
    onReady: () => void
    onInterim: (text: string) => void
    onFinal: (text: string) => void
    onError: (error: Error) => void
    onEnd: () => void
  }) => Promise<{
    stop: () => void
    cancel: () => void
  }>
}
```

本次 provider 选择规则如下：

1. Electron 桌面端使用 macOS 或 Windows 原生 provider
2. 桌面 WebUI 使用浏览器听写 provider
3. 手机模式和不支持语音识别的宿主隐藏按钮。Windows 桌面区分入口是否可用和系统引擎是否可用

provider 的生命周期必须与当前 Composer 绑定。切换会话、关闭窗口、卸载 App 或组件销毁时，应取消未完成的识别请求。

## 默认听写 provider

Electron 桌面端使用平台原生 helper。实现时按以下顺序探测：

1. macOS helper 使用 Apple Speech framework 和 AVFoundation
2. Windows 点击后启动 PowerShell，通过 `System.Speech` 查找与 `navigator.language` 匹配的已安装识别器，优先完整区域匹配，再尝试同一语言。浏览器未提供语言时使用 Windows 界面语言
3. 桌面 WebUI 使用浏览器暴露的 `SpeechRecognition` 或 `webkitSpeechRecognition`

Windows 的 `Win+H` 和 `System.Speech` 走不同的系统接口。Moss 的系统听写使用本地 Windows 桌面识别器。中文准确率取决于安装的识别器和录音质量。要排查安装版，在 `Moss.exe` 所在目录打开 PowerShell，检查已安装的识别语言。此命令不会打开麦克风。

```powershell
powershell.exe -NoProfile -NonInteractive -File ".\resources\native-voice\windows\voice-input.ps1" -Probe
```

探测默认按系统界面语言匹配。可在当前 PowerShell 会话中先执行 `$env:MOSS_VOICE_LANGUAGE = 'zh-CN'` 指定中文。返回的 `available` 表示有匹配的引擎，`win-language` 表示语言不匹配，`win-no-engine` 表示未找到识别器，`win-component` 表示语音组件无法加载或枚举。设备可用性和权限仍需点击麦克风验证。

Windows 系统听写和 X-ASR 共用 Electron 的麦克风采集，向 Chromium 请求降噪、自动增益和回声消除。收到首帧就点亮麦克风。系统听写将 16 kHz 单声道采样转换为有符号 16 位小端 PCM，经标准输入连续送入 PowerShell。启动期间的语音也会进入识别器。停止时先送完剩余采样，再补 1.2 秒静音并关闭管道，等待最后一句。取消时立即结束进程。音频只在内存中流转。

Windows 拒绝识别一段语音时，清除该段临时文字，保留已确认的内容。全程没有识别结果时，`win-no-speech` 提示检查默认输入设备和音量，`win-rejected` 提示靠近麦克风重试或选择 X-ASR。排查漏字时可以在同一台机器上比较两种引擎，分别测试连续说话、句中短暂停顿和说完立即停止。

macOS 和 Windows 的原生 API 由独立 helper 负责，Electron 主进程只管理 helper 生命周期、权限错误和 IPC 事件。浏览器语音识别只用于 WebUI，不作为 Electron 桌面安装包的回退路径。默认 provider 应报告自己的可用性和错误原因，避免静默失败。

macOS helper 在桌面能力探测阶段常驻预热，只加载进程和系统框架，不请求麦克风权限。用户点击按钮后通过 IPC 启动识别，停止或取消时复用同一个 helper，避免每次点击重新启动系统语音框架。

Mac 多声道麦克风的音频先混成单声道再交给 Apple Speech。收到第一帧音频后点亮按钮，启动采集 5 秒还没有音频时提示检查设备。点击停止立即释放麦克风。系统首次加载本地识别资源较慢，停止时还没有任何文字的会话最多再等待 30 秒，收到文字后恢复 5 秒收尾超时。等待期间可按 Esc 取消。

系统原生识别是否使用系统厂商的网络服务由操作系统和隐私设置决定。Moss 不上传原始音频，也不连接官方 `voice_stream`。本方案不承诺所有语言都能离线识别，系统未安装相应语言包或语音服务被禁用时应隐藏按钮或提示不可用。

`audio-capture-napi` 只属于另一套音频采集适配，不提供语音转文字能力，也不作为本次实现的运行时依赖。

默认 provider 的具体行为要求如下：

- 支持中文和当前 Moss 界面语言
- 支持中间结果和最终结果
- 结束时释放识别对象和麦克风资源
- 不把原始音频写入磁盘
- 不把转写文本直接发送到会话
- 能区分用户主动停止、识别自然结束、权限拒绝和网络错误

## 可选的 X-ASR 离线听写

在「设置 → 通用 → 对话 → 语音输入」选择「下载并启用」。默认继续用系统听写，首次启动和打开设置只检查本地状态。下载可取消，安装失败可以重试。安装成功后即可听写，切回系统时保留离线包。确认删除后释放磁盘并恢复默认。Linux 暂无原生系统听写，未启用 X-ASR 时不显示麦克风。WebUI 和手机端不展示离线包管理。

| 运行中的桌面程序 | 下载合计，十进制近似值 |
| --- | ---: |
| Windows x64 | 143 MB |
| macOS ARM64 | 144 MB |
| macOS x64 | 146 MB |
| Linux ARM64 | 148 MB |
| Linux x64 | 145 MB |

运行库按 Electron 的 `process.platform` 和 `process.arch` 选择。没有匹配的预编译库时禁用下载。模型来自 [X-ASR](https://github.com/Gilgamesh-J/X-ASR) 的中英流式带标点 INT8 版本，由 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) 发布。运行库使用 npm 上的平台专用 sherpa-onnx 1.13.8，包含 ONNX Runtime。应用只存下载地址、版本和固定 SHA-256。发布检查拒绝把模型和推理库放进应用资源。

安装在本机 `MOSS_HOME/voice` 目录。下载时将两个压缩包写入临时目录，核对字节数和 SHA-256，再调用系统 tar 解压，要求 400 MB 可用空间。启动独立进程加载模型，验证通过后才安装并切换。下载依赖 npm 和 GitHub，安装后断网可用。选中离线引擎时遇到损坏或启动失败会报错，只有用户手动切换才能使用系统服务。

只有已选 X-ASR 时，指针进入麦克风或按钮获得焦点才预热模型，预热不申请麦克风权限。点击麦克风后，桌面渲染进程通过 AudioWorklet 产生 16 kHz 单声道音频。主进程按会话标识把音频交给本地子进程，收音和加载模型可同时进行。收到第一帧时点亮麦克风。停止时立即释放麦克风并向解码器补 1.28 秒静音样本，等待最后一句。识别进程空闲两分钟后退出。原始音频只在内存流转。

验收时检查全新安装无下载、断网可启动、取消和校验失败清理、安装后重启仍选中、连续两次听写、手动取消、切回系统和删除。对 Windows 安装版另测非英文用户名下的 DLL 加载、麦克风权限及默认输入设备。对 macOS 安装版另测 Intel 与 Apple Silicon 的运行库和权限。

## Composer 集成

### 状态

Composer 增加以下本地状态：

- `idle` 空闲，可点击启动
- `starting` 等待音频就绪，可点击取消
- `listening` 正在听写，可点击停止
- `stopping` 等待最终结果，暂时禁用按钮

每次中间结果都基于最近一次确认的草稿替换同一选区，最终结果确认后再移动插入位置。按 Esc 撤回未确认的文字。手动编辑、发送或切换会话会取消听写，后续回调不能覆盖新内容。出错后回到 `idle` 并显示提示。

### 光标和文本合并

开始听写时记录：

- 当前输入文本
- `selectionStart`
- `selectionEnd`

识别结果写入时：

- 用听写内容替换当前选区
- 没有选区时插入到光标位置
- 与前后文字之间按需要补一个空格或换行
- 识别结束后将光标移动到插入内容末尾

如果用户在听写期间手动编辑了输入框，应以最新输入为准，避免用旧快照覆盖用户内容。

### 按钮

在 Composer 工具栏增加麦克风按钮，使用现有图标和 Tooltip 规范。

- 空闲时显示麦克风图标
- 启动和收尾时在麦克风周围显示进度，听写中高亮麦克风并显示脉冲。系统偏好减少动态效果时保留静态高亮
- 错误时恢复为可重试状态
- 错误通过全局通知浮层显示，不占用输入框内容区域
- 只读输入框、忙碌输入框、应用页面、不可编辑会话中禁用
- 手机 WebUI、没有可用 provider 的桌面宿主和不支持语音识别的浏览器中不渲染
- 不影响文件、技能、专家和 App 选择控件

主会话和新会话 Composer 应复用同一个组件能力。移动端 Composer 不显示该按钮。

## App 自定义转写扩展

本次只实现内部 provider 接口，不新增公开协议。后续客户 App 可以通过现有 App capability 体系声明语音转写能力，再由桌面 Core 将其适配为 `VoiceInputProvider`。

App provider 的职责可以包括：

- 自己请求麦克风权限
- 自己录音
- 使用客户提供的本地或远程 STT
- 返回中间结果和最终结果

App provider 不应直接修改 Composer 状态，也不应直接发送会话消息。Core 统一处理文本插入、取消和错误。provider 间的回退属于后续扩展。

后续接入 App provider 时，Core 可以在 provider 启动失败或不可用时选择其他 provider。当前实现没有 App provider，也没有 provider 间的运行时回退。

## 权限和隐私

- 麦克风权限只在用户点击麦克风按钮后请求
- 首次授权失败时显示平台相关的设置入口提示
- 识别期间显示明确的听写状态
- 不保存原始音频
- 系统原生 provider 的网络行为由 macOS 或 Windows 决定，Moss 不连接官方 `voice_stream`
- App provider 的权限由 App manifest 和现有 App 授权机制管理
- 语音结果只进入当前输入框，用户点击发送后才进入会话

## 建议文件变更

预计涉及以下文件：

- `ui/src/renderer-react/components/chat-area.tsx`
- `ui/src/renderer-react/lib/voice-input.ts`
- `ui/src/native-voice-input.mjs`
- `ui/build/native-voice/macos/moss-speech.swift`
- `ui/build/native-voice/windows/voice-input.ps1`
- `ui/scripts/build-native-voice.mjs` 和 `ui/scripts/after-pack.mjs`
- `ui/tests/voice-input.test.ts`
- `ui/tests/native-voice-input.test.mjs`
- `ui/src/voice/`、`ui/src/renderer-react/components/voice-input-settings.tsx`
- `ui/src/renderer-react/lib/voice-capture.ts` 和 `ui/src/renderer-react/lib/voice-processor.js`
- `ui/tests/x-asr-install.test.mjs` 和 `ui/tests/x-asr-controller.test.mjs`

Electron 主进程通过 `ui/src/native-voice-input.mjs` 管理平台 helper。语音识别逻辑放在 `ui/build/native-voice/macos/moss-speech.swift` 和 `ui/build/native-voice/windows/voice-input.ps1`，不要放进会话发送 Handler。

## 测试计划

### 单元测试

- provider 可用性探测
- provider 优先级选择
- 没有可用 provider 时不显示麦克风按钮
- provider 错误后的状态恢复
- 中间结果和最终结果的文本合并
- 光标位置、选区替换和已有文本保留
- 听写取消后不产生残留文本

### UI 测试

- 点击后先进入启动状态，收到音频就绪事件才高亮麦克风
- 中间结果出现在输入框
- 最终结果留在输入框且不会自动发送
- 继续编辑和发送行为保持原样
- 只读、忙碌和移动端场景下按钮状态正确
- 权限错误和识别错误可见且可重试

### 手工验收

- macOS、Windows 桌面主会话，验证系统原生 helper、权限请求和已安装语言
- Linux 桌面没有本次原生 provider 时不显示按钮
- 支持听写 API 的桌面浏览器 WebUI
- 不支持听写 API 的浏览器不显示按钮
- WebUI 手机模式不显示按钮并继续使用系统输入法
- 中文和英文输入，具体语言由 `navigator.language` 传给宿主
- 输入框已有文字时从光标中间开始听写
- 识别过程中切换会话或关闭窗口
- 手机端使用系统输入法语音输入，不出现 Moss 专用麦克风按钮

## 完成标准

- 桌面主会话可以点击麦克风并把语音结果写入输入框
- 语音结果不会自动发送
- 原有输入文本、光标、附件和 Composer 选择状态不丢失
- 手机端继续使用系统输入法，不增加额外语音链路
- 不新增 `moss.voice/v1` 或其他会话协议
- 不新增第三方 npm 依赖、模型文件或官方 `voice_stream` 依赖
- Windows 缺少组件或语言包时保留入口并提供错误提示，用户修复环境后可以直接重试
- App provider 接口已保留，具体 App 接入留待后续
- UI 测试和 `bun run --cwd ui check` 通过
