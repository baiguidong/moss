# Moss 世界

## 房间与会话

「更多 → Moss 世界」打开上次浏览的房间。内置模板只有「林间办公室」和「云端会客厅」，第一次打开默认显示林间办公室。模板始终可用。自定义房间属于当前账号，打开、查询、保存都无需选择项目。

在全景或物件特写中点「设计」，Moss 会打开会话输入框，不会自动发送消息。会话保留常规工具、权限、历史和提问流程，默认带上 `bob` 技能、房间编号、聚焦物件和房间工具。其他会话没有这些房间工具。主页侧栏的会话筛选菜单按房间关联将设计会话归入「Moss 世界」，改名后仍能在这里继续设计。手动置顶的会话也会出现在「最近会话」。「返回房间」回到这条会话对应的房间。

| 会话工具 | 行为 |
| --- | --- |
| `WorldList` | 列出两个模板、自定义房间以及会话当前关联的房间编号 |
| `WorldQuery` | 按编号查询房间，默认查询当前房间。返回版本、边界、支撑面、家具和陈设。指定 `objectId` 可读取一件陈设的建模脚本 |
| `WorldSave` | 基于模板保存时创建一间命名的自定义房间。在自定义房间里只修改提交的字段。用户明确要求另存时用 `copy` 创建副本 |
| `WorldDelete` | 在会话里确认一次，按编号、版本和准确名称删除指定自定义房间。删除当前房间后回到其模板 |

模型根据用户意图选择工具。用户给了房间名就沿用，没给时根据设计取名，需要澄清时通过会话提问。修改前先查询，版本过期时重新查询。删除一件陈设通过 `WorldSave.remove` 完成。会话进度显示房间名、物件名或数量以及操作状态，展开后可以查看参数和结果。

新设计会话默认使用普通权限，保留更严格的计划模式和禁止询问模式。计划模式下房间工具只能列出和查询。房间写入由主会话的专用工具完成，普通会话工具仍受原有权限约束。删除整间房始终要求单次确认，即使用户把会话切换到完全访问。等待确认期间可继续查看或修改房间，主机会在删除前重新检查账号、会话、房间名称和版本。用户取消时房间保留，工具返回取消结果。

## 数据和渲染

- [room-templates.ts](room-templates.ts) 定义几何、材质、基准位置和镜头。[templates.ts](templates.ts) 按需加载两套 Three.js 渲染器。
- [world-rooms.mjs](../../ui/src/world-rooms.mjs) 在主机的 `MOSS_HOME/world-rooms` 中按账号存储房间库，串行校验版本并原子写入。会话目录的 `world-room.json` 记录关联与进入时的几何快照。房间独立于会话生命周期。
- [world-preferences.ts](../../ui/src/renderer-react/lib/world-preferences.ts) 读取同一账号旧版本机布局。主机记录已导入编号，防止删除过的房间在下次打开时恢复。昼夜、雨天与亮度保留在本机。
- [WorldRoomTool.ts](../../src/tools/WorldRoomTool/WorldRoomTool.ts) 定义工具输入。[worldRoomEngine.ts](../../src/tools/WorldRoomTool/worldRoomEngine.ts) 与渲染器共用 [placement.js](placement.js) 校验陈设位置。支持数值 Pipe 子集，每件最多 100 个零件，可用 box、sphere、cyl、cone、torus 和有序的 rot、move、mat。新增物品按地面或桌面坐标放置，自动贴合底面。
- [moss-world.tsx](../../ui/src/renderer-react/components/moss-world.tsx) 首次读取房间列表后加载选中的模板。主机只发送当前房间的建模脚本，其他房间仅传递列表信息。主窗口切到会话后，独立窗口仍可同步看效果。当前会话、通知和待办由已有订阅驱动。
- [runtime.js](runtime.js) 在交互和镜头切换时及时绘制。人物转身和打印等短动画目标为每秒 30 帧，工作中或下雨时为 15 帧，其余环境动画约 8 帧。窗口隐藏或尺寸为零时暂停。系统开启「减少动态效果」时，仅在场景变化、窗口尺寸变化或用户操作时重绘。
- 顶部「物件」可切换特写，点自定义陈设也能进入。拖动旋转、滚轮或双指缩放，按 Esc 或「全景」回到原视角。切换模板或退出时释放场景，缺少 WebGL 时可以使用列表。

## 本地验证

从仓库根目录执行以下命令。修改 Bob 静态资源时才需要运行 `bun worlds/studio/build.mjs --publish`。

```sh
bun run build:electron-direct
bun test ./src/tools/WorldRoomTool/WorldRoomTool.test.ts
bun run --cwd ui check
bun test --cwd ui ./tests/world-design.test.ts ./tests/world-preferences.test.ts ./tests/world-state.test.ts
bun run --cwd ui build:renderer
bun run --cwd ui vite --host 127.0.0.1 --port 5273
```

在另一个终端执行测试。浏览器使用[模拟房间](http://127.0.0.1:5273/tests/fixtures/moss-world.html)，只记录进入会话时的场景。macOS Electron 测试使用临时账号和本机模拟模型，经过实际会话、工具执行与存储流程。

```sh
export WORLD_TEST_URL=http://127.0.0.1:5273/tests/fixtures/moss-world.html
node worlds/studio/verify-design.mjs
node worlds/studio/verify-live.mjs
node worlds/studio/verify-office.mjs
node worlds/studio/verify-environment.mjs
node worlds/studio/verify-interactions.mjs
node worlds/studio/verify-skyline.mjs
ui/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron worlds/studio/verify-idle.mjs
VITE_DEV_SERVER_URL=http://127.0.0.1:5273 ui/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ui/tests/world-design.electron.mjs
```

浏览器测试在合成后的场景截图上检查像素。帧率测试统计 WebGL 主帧缓冲的绘制次数，模拟页面隐藏和恢复，检查缩放与数据更新会唤醒场景。它不测量整机功耗。
