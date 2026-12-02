# Moss 本地 Go 服务调整计划

首版实现资源监控。Moss Host 启动时连接或拉起同一配置目录的 `moss-hostd`，随即登记要采集的进程。打开「更多功能 → 概览 → 资源监控」即可读取已有样本。

## 职责与生命周期

| 组件 | 职责 |
| --- | --- |
| Moss Host | 为每次 Host 启动生成独立 ID，登记主进程、窗口及 App 后端 PID，并每 15 秒更新目标列表。根据窗口、App supervisor 与后端租约标注业务归属，汇总 CPU、内存和告警。重启 App、释放后台占用继续由 Host 校验权限。 |
| Go 服务 | 共享一次系统进程枚举，按每个 Host 登记的根 PID 和额外 PID 选择其进程树。用 PID 和进程启动标识关联样本，计算区间 CPU、记录驻留内存，在内存中保留每个 Host 最近 15 分钟的原始帧。 |
| 资源监控页 | 通过现有 IPC 请求最新值与增量历史。页面关闭时停止刷新，Host 的续约和 Go 的定时采集继续运行。 |

正常桌面启动命令为 `moss-hostd -home <配置目录>`。Host 通过 HTTP 全量替换目标列表，列表变化后可继续使用同一个服务实例。Go 收到首次登记后开始采样，约 1 秒后补第二帧以得到 CPU 差值，之后约每 10 秒采样一次。首帧即可显示内存，CPU 在取得两次有效计数后显示，100% 表示占满一个逻辑核。

同一用户、同一配置目录共享一个服务。Unix 使用 `flock`，Windows 使用 `LockFileEx`。持锁者发布端点，进程退出后由操作系统释放锁。每个 Host 的登记独立到期，最后一次登记后约 60 秒所有 Host 均未续约，服务退出。Go 意外退出后 Host 可以重新连接、拉起并登记目标，新实例重新积累内存历史。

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

## 后续迁移顺序

1. **指标汇总与导出。** 在原始采样经过验证后，增加聚合和 Prometheus 指标出口。Host 主动提供模型调用、工具耗时和结果；用有界的指标标签聚合，具体会话通过 Trace 查询。桌面与云端分别选择适合的指标抓取连接方式。
2. **更新检查与下载。** 先复用本体和市场 App 的版本查询、流式下载、取消和摘要校验，再评估后台检查调度。迁移时继承现有代理、信任、缓存和重试行为。Host 负责确认新增权限、激活版本和协调退出安装。[本体更新](../ui/src/update-ipc.mjs) · [市场 App 更新](../ui/src/apps/app-marketplace.mjs)
3. **后台控制。** 根据实测负载再挑选心跳传输、任务调度或进程控制。引入第一项有副作用的接口时，同时定义调用者授权、任务归属、幂等键和恢复行为，每项操作只由一个组件写入最终状态。
