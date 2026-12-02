# Moss 本地 Go 服务调整计划

首版实现资源监控。Moss Host 启动时连接或拉起同一配置目录的 `moss-hostd`，随即登记要采集的进程。打开「更多功能 → 概览 → 资源监控」即可读取已有样本。

## 职责与生命周期

| 组件 | 职责 |
| --- | --- |
| Moss Host | 为每次 Host 启动生成独立 ID，登记主进程、窗口及 App 后端 PID，并每 15 秒更新目标列表。根据窗口、App supervisor 与后端租约标注业务归属，汇总 CPU、内存和告警。重启 App、释放后台占用继续由 Host 校验权限。 |
| Go 服务 | 共享一次系统进程枚举，按每个 Host 登记的根 PID 和额外 PID 选择其进程树。用 PID 和进程启动标识关联样本，计算区间 CPU、记录驻留内存，在内存中保留每个 Host 最近 15 分钟的原始帧。 |
| 资源监控页 | 通过现有 IPC 请求最新值与增量历史。页面关闭时停止刷新，Host 的续约和 Go 的定时采集继续运行。 |

正常桌面启动命令为 `moss-hostd -home <配置目录>`。Host 通过 HTTP 全量替换目标列表，列表变化后可继续使用同一个服务实例。Go 收到首次登记后开始采样，约 1 秒后补第二帧以得到 CPU 差值，之后约每 10 秒采样一次。首帧即可显示内存，CPU 在取得两次有效计数后显示，100% 表示占满一个逻辑核。

同一用户、同一配置目录共享一个服务。Unix 使用 `flock`，Windows 使用 `LockFileEx`。持锁者发布端点，进程退出后由操作系统释放锁。每个 Host 的登记独立到期，所有 Host 均未续约且无后台下载时，服务在约 60 秒空闲后退出。Go 意外退出后 Host 可以重新连接、拉起并登记目标，新实例重新积累内存历史。

## HTTP 接口

服务使用 Go 标准库 `net/http`。Linux 和 macOS 通过用户私有 Unix socket 连接，Windows 通过限定当前用户的本地命名管道连接。端点发现文件为 `MOSS_HOME/hostd/endpoint`。接口及数据类型见 [OpenAPI 契约](../services/hostd/openapi.json)，对应的代码入口为 [Go 路由](../services/hostd/routes.go) 和 [Host 客户端](../ui/src/resource-monitor/hostd-client.mjs)。

| 方法与路径 | 用途 |
| --- | --- |
| `GET /v1/health` | 查询协议和构建版本、PID、实例标识。 |
| `PUT /v1/resources/targets/{host}` | 用 `{"rootPid":123,"pids":[456]}` 登记或续约。调用方生成 Host ID，并在本次生命周期内沿用；同一 ID 的根 PID 固定。 |
| `GET /v1/resources/snapshot?host={host}&since=0` | 读取指定 Host 的最新帧。可选的 `since` 是毫秒时间戳，传入时同时返回游标之后的早期帧。 |

### 本地验证

从仓库根目录构建，并在一个终端前台运行服务。

```sh
node ui/scripts/build-hostd.mjs
ui/dist/hostd/moss-hostd -home /tmp/moss-hostd-demo
```

在另一个 Unix 终端登记当前 shell。等待约两秒后查询，便可看到最新内存、区间 CPU 和首次采样。

```sh
socket=$(cat /tmp/moss-hostd-demo/hostd/endpoint)
curl --unix-socket "$socket" http://localhost/v1/health
curl --unix-socket "$socket" -X PUT -H 'Content-Type: application/json' \
  -d "{\"rootPid\":$$,\"pids\":[]}" "http://localhost/v1/resources/targets/shell-$$"
sleep 2
curl --unix-socket "$socket" "http://localhost/v1/resources/snapshot?host=shell-$$&since=0"
```

```sh
go -C services/hostd test ./...
node --test services/hostd/integration.test.mjs
bun test ui/tests/resource-monitor.test.ts ui/tests/resource-monitor-ipc.test.ts ui/tests/resource-monitor-view.test.tsx
```

桌面开发入口和 WebUI 构建会编译本机 Go 服务，桌面打包和 WebUI 镜像分别放入目标平台的二进制。兼容排查时可在启动 Host 前设置 `MOSS_RESOURCE_SAMPLER=legacy` 使用原 Node 采样器。[桌面打包](../ui/scripts/after-pack.mjs) · [WebUI 镜像](../docker/webui/Dockerfile)

## 市场 App 普通更新包的后台下载

市场普通包通过本地 HTTP 提交给 Go，退出 Moss 后仍能下载。再次打开市场后可以从已校验的文件继续安装。

Go 将校验通过的产物发布到私有任务目录，再由 Host 把文件交给现有安装器。Go 负责下载字节、进度、取消、大小与摘要校验。Moss 持有市场来源、App 身份、版本、权限和安装状态，继续负责签名检查、用户确认和激活。[市场下载分支](../ui/src/apps/app-marketplace.mjs) · [文件安装入口](../ui/src/apps/app-runtime.mjs)

### 1. 任务契约

沿用本地 socket 或命名管道。由 Host 绑定当前业务所有者，向 Go 传递可跨 Host 重启恢复的、不含业务含义的 owner 标识。资源采集使用的随机 Host ID 只覆盖本次进程生命周期。任务提交、查询、取消和事件订阅使用同一 owner 范围，桌面和 WebUI 均经过现有 Host 权限检查。

| 方法与路径 | 行为 |
| --- | --- |
| `POST /v1/jobs` | Moss 先保存更新意图与请求键，再提交 `kind=download`、HTTPS URL、预期字节数及 SHA-256。Go 持久化后返回 `202` 和 `jobId`。同一 owner 重发相同请求键和参数得到原任务，参数冲突返回 `409`。 |
| `GET /v1/jobs/{id}` | 返回状态、已下载字节、总字节数、修订号，以及成功时的产物引用或失败时的错误码。Moss 丢失提交响应时可用原请求键重发以找回 ID。 |
| `POST /v1/jobs/{id}/cancel` | 取消排队或执行中的任务，清理临时文件。重复取消或与完成同时发生时返回实际状态，终态只确定一次。 |
| `GET /v1/jobs` | 列出当前 owner 保留的任务，供市场恢复各版本的下载状态。 |
| `DELETE /v1/jobs/{id}` | 释放已结束任务及其产物。 |
| `GET /v1/events` | 每个 Host 为当前 owner 打开一条 SSE 流，复用给所有下载任务。事件携带 `jobId`、任务修订号、状态与进度。 |

将方法、请求、响应、错误和 SSE 事件样例写入 OpenAPI，并在 Go 路由表集中注册。健康接口声明任务能力，以便新版 Moss 识别仍被其他窗口使用的旧服务。兼容期间按能力选择下载路径，同一请求只交给一个执行者。[OpenAPI](../services/hostd/openapi.json) · [Go 路由](../services/hostd/routes.go)

### 2. 实现 Go 下载和恢复

- 状态依次为 `queued → running → verifying → succeeded`，取消与失败分别进入 `canceled`、`failed`。在配置目录的私有任务目录保存状态及产物。下载写入同目录的临时文件，流式计算摘要，校验字节数后原子发布。沿用市场包的大小上限、网络超时、重定向限制与下载来源策略，验证代理和证书行为。[现有下载工具](../ui/src/download-utils.mjs)
- 状态持久化后再发终态事件。排队和运行中的任务使 Go 保持运行，最后一个任务结束且所有 Host 已离线时，从该时刻开始计算约 60 秒空闲时间。关闭市场页面、断开 SSE、退出 Host 都与显式取消分开处理。
- Go 重启时核对任务记录和产物。已发布且通过校验的文件可以恢复为成功。其余执行中断的任务清理残片并标记为可重试。首期重试从头下载。Moss 用新的尝试键发起显式重试；已完成产物在交接期间保留，安装结束或放弃后释放，为遗留文件采用 48 小时回收期限，服务启动及运行期间定期清理。

### 3. 打通 Go → Moss → 页面

Moss 先建立 SSE 订阅，随后逐个查询本地待处理的 `jobId`。按每个任务的修订号合并查询响应和推送，避免旧进度覆盖新终态。断线重连或服务实例变化时重复此流程。进度允许合并，下载结果以可查询的持久状态为准。

Go 用标准库刷新 SSE 响应，给事件流单独管理写超时和心跳。Node 单独实现流式读取、退出时关闭与退避重连。现有 JSON 客户端会在 5 秒后中止请求，服务端当前写超时为 10 秒，SSE 使用独立的写期限、心跳和流式读取。[Host 客户端](../ui/src/resource-monitor/hostd-client.mjs) · [HTTP 服务](../services/hostd/main.go)

Moss 将事件映射为市场页已有的下载和校验进度。Host 保存的更新意图将产物关联到目录来源、App 和版本。重新打开 Moss 时显示“已下载，可继续安装”，继续时重新核对当前安装版本、权限、签名与安装修订号。多个 Host 看到同一结果时使用现有安装并发检查；接收完成事件本身只更新状态。[市场安装流程](../ui/src/apps/app-marketplace.mjs)

### 4. 验收与后续迁移

| 交付顺序 | 验收条件 |
| --- | --- |
| Go 接口与执行器 | 用本地可控下载源和 `httptest` 覆盖成功、提交响应丢失、并发重复提交、取消与完成竞争、摘要错误、超限和半途断流。失败时只有错误状态可见。 |
| 通知与恢复 | 两个 Host 同时订阅，按 owner 收到进度。断开连接跨过完成时刻，重连仍能取回结果。让下载超过空闲宽限期后完成，验证 Host 退出后的保活、结果落盘和最终退出。强杀 Go 后重启，验证残片清理及显式重试。 |
| 市场接入 | 在桌面和 WebUI 从现有更新入口发起普通包下载，关闭页面再打开、完整退出再启动都能看到正确状态。验证进度、权限确认、安装状态冲突和回滚；大包下载期间测量 Node 峰值 RSS，确认下载分支已移除整包 Buffer。资源采集、完整离线包及原安装测试作为回归。 |

通过这条链路后，依次评估 Moss 本体全量包和 Agent 定时任务。本体更新可复用下载执行器并增加 SHA-512，先验证代理、断流取消和平台安装路径，再评估差分包。Agent 定时任务可以由 Go 按计划发出到期事件，Moss 根据会话状态领取并执行；届时再定义离线错过触发的补跑与去重规则。Prometheus 指标导出可独立演进。[本体下载](../ui/src/update-download-service.mjs) · [定时任务](../ui/src/moss-cron-scheduler.mjs)
