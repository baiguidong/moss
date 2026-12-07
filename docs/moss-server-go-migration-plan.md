# Moss Server 控制面 Go 迁移计划

2026-12-07 · 已完成 181 生产控制面切换及上线验收

交付目标是在现有 Compose 服务 `server:43127` 上用一个 Go 可执行文件承载 Moss 控制面。管理员、桌面端、WebUI 和已安装 App 使用现有账号、数据和协议完成原有操作。生产切换只替换 `server` 服务。WebUI、Worker、App Host、App Gateway 和业务 App 镜像作为现有调用方参与验收。

## 上线记录

2026-12-07 北京时间 12:52，181 的 Compose 服务 `server:43127` 已切换至 `moss-control-go:parity-20261207`。容器内由 tini 启动 `/opt/moss/app/bin/moss-server`。从停止 Node、制作恢复点，到 Nginx HTTPS 再次就绪共 3.213 秒。该计时包含备份和探测开销。

| 环境 | 实测结果 |
| --- | --- |
| 生产登录和 WebUI | 切换前的令牌、刷新和新登录均成功。原版 Web Gateway 经 Worker 进入已有 WebUI，认证接口和页面正常。3 台已登记主机全部上报新心跳 |
| 生产 App 和云盘 | 两个已发布 App 的 MCP 预览均返回 200，各调用一次 `current_time` 并匹配成功审计。切换前创建的测试分享在 Go 下可下载。已清理测试文件、分享及工具绑定 |
| 容器范围 | 切换前后核对运行中容器的 ID，只有 `server` 被重建。Nginx 重新加载了 upstream |
| 隔离镜像演练 | 使用 MySQL、原版 App Host、App Gateway、容器型 App 和 Nginx。Node → Go 在 1.386 秒后恢复 HTTPS，Go 写入并发布新版本，1.652 秒回切 Node 并读取新版本。通过 ZIP 导入、prepare、repair、运行态、审计 JSON 和 CSV |
| 存储恢复 | 真实 Silo 分别搭配 SQLite 和 MySQL，撤销分享后在途下载中断。SQLite 还通过了持久化取消中断后的后台清理及配额释放 |
| 自动回归 | 核心 630 项通过、2 项跳过。Node 服务端 63 项通过。Go 竞态检测、静态检查、服务端类型检查及 Compose 部署验证通过。已生成 Linux amd64、arm64 产物，镜像运行验收在 amd64 完成 |

生产主机的 `/root/moss-control-20261207/` 保存了切换前的 Compose 配置、基于实际运行 bundle 和管理后台构建的 Node 回退镜像上下文，以及 `recovery/` 中的数据库和文件恢复点。正常回退可在 181 执行 `bash /root/moss-control-20261207/rollback.sh`，该脚本复用当前数据，仅重建控制面并刷新 Nginx。已用隔离数据验证带写入回切。生产镜像保存在 181 本机，尚未发布到镜像仓库。

后续已在 181 隔离环境验证三个 Go 服务共用 Alpine 3.22 镜像，覆盖 MySQL、Nginx、ZIP 导入、App Host prepare/repair、发布、审计和带写入回退。源码构建默认使用该镜像。上述 12:52 生产切换使用 Debian 12 控制面镜像。

## 已验证的迁移范围

参考产物来自 181 运行容器，SHA-256 为 `e86ab15695e610b88b44682a9b593a6bbcc5f8c2bc5bddaad55f0ca80a6b7519`。下表记录隔离环境中的实测范围。

| 功能 | 验证结果 |
| --- | --- |
| 数据与认证 | SQLite、MySQL 8.4.8 空库初始化，构造的 v1–v13 schema 升级至 v14 并重复初始化。Node → Go → Node 之间续用旧密码、令牌、授权码、refresh token 和加密凭据，覆盖并发刷新及撤销 |
| 组织、角色和用户 | Node、Go 各执行同一套 40 个写入、读取和拒绝请求，覆盖部门树、角色保护、账号软删除、部门管理员可见范围、改密、额度、最后一个管理员和降权后用旧令牌删除用户 |
| Worker 管理 | 本地真实 Web Gateway 通过受限 Unix socket 返回节点列表、未知节点更新错误及有效入网票据 |
| Host 和模型 | 隔离 SQLite 和 MySQL 上用设备令牌跨版本登记、心跳、收取和确认命令。验证设备撤销和恢复、邮箱指派、策略、定时任务修订、用量去重及批次回滚。New API 测试上游验证 Node 和 Go 分别建号、双方读取已加密的模型 key；模型账户的真实上游验收见下行 |
| 真实 New API | 181 同镜像、独立 MySQL 库及原版同步服务通过 Node → Go → Node 建号、模型目录、密钥复用、余额、充值。两版同步停用均收到上游 HTTP 403，同时 Moss 账号已停用。原版 `new-api-user-sync` 按 Compose 的 5 秒轮询配置将上游账号同步为停用，重新启用后也验证了上游状态 |
| 系统设置与 WebUI 快照 | SQLite、MySQL 黑盒对照设置默认值、模型目录、旧字段读入、部分更新、未知字段保留、快照上下限校验、文件权限和回切后的内容。错误 JSON 文件的诊断文案尚未逐字对照 |
| OpenIM | 两种数据库配合测试上游验证会话、目录分页和 revision、消息与群组回调、禁用与删除后的八平台登出、单平台登出失败及重试、超时。已验证 Node、Go 互认群组绑定 |
| RAGFlow | 两种数据库配合测试上游验证旧凭据接管、网关身份、并发开户、密码及 API key 轮换、失败清理与健康检查超时。已验证回切 Node 能读取 Go 写的凭据 |
| Agent Mail | 两种数据库通过旧版租约接管、错误租约拒绝、幂等发送、设备邮箱校验、回复线程、长轮询和回切后的完成操作 |
| 云盘与分享 | 真实 Silo 分别配合 SQLite 和 MySQL 通过旧上传续传和完成、Range 下载、目录移动、配额、取消与删除。旧版加密分享在 Go 验码后下载，Node 能读取并撤销 Go 创建的分享 |
| 已发布 App | 原版 App Gateway 与财务演示 App 在 SQLite 环境验证绑定、MCP 调用、能力拒绝和审计。同一环境还验证了连接、Skill 和 Prompt 预览以及审计 CSV。SQLite 和 MySQL 均通过签名市场、离线缓存、实例安装、配置、发布、受众授权、版本暂存、回滚和卸载 |
| 历史归档和个人资源 | SQLite、MySQL 均通过历史会话、cron 关联、转录、旧偏好、任务、记忆和会话摘要，验证了桌面技能 ZIP 的校验、替换、旧文件清理和 Node 回切 |
| 受管资源和 Hub | 原版桌面资源客户端在 SQLite 上验证 Hub 卡片、安装、两用户授权、缓存、更新、撤权和下载。两种数据库均通过旧策略转换、slug 与 ID 冲突和回切 |
| Trace | 两种数据库通过旧 JSONL、事件、调用详情和预览、SQLite 索引游标复用、消息签名、追加转录、访问权限、删除及回切 |
| 存储运维 | 真实 Silo 隔离容器验证四个存储 CLI，覆盖分段上传回读、文件大小与 revision、未完成上传、目标 metadata 及服务运行时的所有者锁 |

候选构建使用 `bun run build:server:go`。从仓库根目录可以复跑本地协议测试。以下命令沿用本次封存产物所在目录。

```sh
stage=tmp/go-migration-baseline
mkdir -p "$stage"
sh server/scripts/extract-node-reference.sh "$stage/moss-server.mjs"
go -C services/moss-server test -race ./...
go -C services/moss-server vet ./...
bun run build:server:go
go -C services/cloud-worker build -o "$PWD/$stage/web-gateway" ./cmd/web-gateway
go -C services/server-app-gateway build -o "$PWD/$stage/app-gateway" .
go -C services/server-app-gateway build -o "$PWD/$stage/finance-demo" ./cmd/finance-demo
MOSS_PARITY_FRESH_GO=1 node server/scripts/test-go-control-plane.mjs \
  "$stage/moss-server.mjs" bin/moss-server-go "$stage/app-gateway" "$stage/finance-demo" "$stage/web-gateway"
```

在 Docker 测试主机使用 `sh server/scripts/test-go-mysql.sh <stage>` 和 `sh server/scripts/test-go-silo.sh <stage>` 可复跑存储测试。stage 需含线上参考 `moss-server.mjs`、对应架构的 `moss-server-linux-amd64` 和 `schema.test`（在 Go 模块中用 `go test -c` 编译）、`server/scripts/*parity.mjs`、`test-go-control-plane.mjs` 与部署脚本 `silo-init.sh`。真实 New API 另用 `sh server/scripts/test-go-new-api.sh <stage>`，stage 还需包含 `deploy/server/scripts/new-api-user-sync.sh`。三个脚本均使用独立内部网络及一次性容器。

镜像级演练入口为 `sh server/scripts/test-go-image.sh <stage> <candidate-image>`，stage 另需包含 `deploy/server/nginx.conf`。OpenIM、RAGFlow 的外部联调使用测试上游，181 此次部署未启用这两项集成。

## 起点和估算

部署主机 `10.0.1.181` 的控制面使用 MySQL。本地评估时，`server/src` 下有 78 个非测试 TypeScript 文件，约 1.86 万行，另有约 6,000 行测试和辅助代码。数据库代码支持 MySQL 和 SQLite，当前工作区的 schema 版本是 14。线上 bundle 与本地构建产物的摘要不同，镜像标签也无法反映复制进运行中容器的改动。第一项交付是可重现的线上基线。[服务启动入口](../server/src/startStandaloneServer.ts) · [数据库版本与升级](../server/src/model/index.ts)

按一名熟悉 Moss 和 Go 的工程师、保留两种数据库和现有发行方式估算，总量 **8–12 人周**。其中第一周含 3–5 个工作日的兼容性验证。第一周结束时根据实测差异、外部集成可用性和历史数据库样本修订排期。

## 阶段与验收

| 顺序 | 预算 | 交付内容 | 进入下一阶段的依据 |
| --- | ---: | --- | --- |
| 1. 冻结基线，验证可行性 | 1 人周 | 收集运行产物与配置结构，建立隔离测试环境，在建议目录 `services/moss-server/` 搭建 Go 入口，验证下表三条跨版本链路 | 能复跑 Node 参考结果，交付 Go 对比结果、差异及调整后的估算 |
| 2. 数据、身份与权限 | 2–3 人周 | 实现两种数据库的事务、初始化和历史升级，移植账号、组织、角色、OAuth/OIDC、令牌和加密凭据。接入 `server.json`、环境变量、数据目录和所有者锁 | 两种数据库均通过新建、重启、历史升级和事务回滚测试。已登录用户能跨版本续期，普通用户和管理员的权限结果与基线一致 |
| 3. 主机与企业管理 | 2–3 人周 | 迁移 Host 注册、心跳、策略、命令、Worker 管理 socket、现行会话与任务接口、用量、追踪、资源、系统设置、Agent Mail 和管理后台静态资源 | 用原版桌面端和管理后台完成主机登记、查询、命令确认及用量上报。检查重复上报、离线和越权场景，并逐项核对阶段 1 的路由清单 |
| 4. 存储、集成与 App 控制接口 | 2–3 人周 | 迁移 S3 分段上传、下载、分享、New API、OpenIM、RAGFlow 和 Server App 的公开及内部接口 | 已有分享可读。中断上传后能恢复或清理。原版 App Host 能获取运行计划，Gateway 能完成会话绑定、MCP 流式调用和审计。集成分别覆盖启用、禁用和上游超时 |
| 5. 发行、演练与上线 | 1–2 人周 | 接入本地启动、CI、镜像打包及运维 CLI，生成生产候选镜像，在隔离部署执行升级与回退，再切换 181 的控制面 | 同一批数据完成 Node → Go → Node 演练。记录回退耗时、用户可见中断和上线核验结果 |

## 第一周任务

| 时间 | 工作 | 可检查的结果 |
| --- | --- | --- |
| 第 1 天 | 记录运行容器的镜像 ID、架构、实际 bundle 摘要及所需静态资源，封存可启动的参考版本。对照生效的 Nginx 路由、源码中的内部路由、CLI 及客户端调用点建清单 | 参考版本可在隔离环境启动。清单按“调用方、方法与路径、状态变更、测试用例”索引，包含 Host/Gateway 直连的内部接口 |
| 第 2 天 | 用测试账号创建旧数据库、主密钥、已加密凭据、已发布 App 和活跃会话样本。为 Node 与 Go 准备独立数据库、数据目录、对象存储及 App Host/Gateway 测试实例 | 能重复运行相同场景。隔离实例使用测试上游和独立 Worker socket，产生的对象、命令及审计都落在测试环境 |
| 第 3 天 | 实现最小 Go 认证链路，验证 Node 签发的 access token、refresh token 和旧密码。用同一测试库依次切换进程，验证 Go 刷新后的会话可由 Node 接管 | 跨版本登录、轮换、撤销与重复使用的结果有记录。另测 WebUI、桌面及 New API 对 OIDC 签名密钥轮换的行为 |
| 第 4 天 | 用 Go 读取旧加密凭据，接通一个预置 App 调用所需的最小接口，以现有 App 镜像和 Go Gateway 完成授权、调用与审计 | 允许调用的账号收到工具结果，缺少权限的账号被拒绝，审计可关联到该次调用；测试输出仅记录凭据匹配结果 |
| 第 5 天 | 回放三条链路，标明通过项、失败项和依赖，计算未覆盖路由与状态格式，更新排期 | 形成可复跑的测试入口和差异清单。若令牌、凭据或 App 任一项不兼容，先核实根因与修复成本，再安排其余接口 |

三条链路分别验证身份状态、落盘格式和服务间协议。测试优先使用 Node 生成的历史样本。生产特有数据需要抽样时，使用受控副本，密钥和用户数据留在受控环境。[认证实现](../server/src/auth/service.ts) · [凭据封装](../shared/security/credential-crypto.mjs) · [App 控制面](../server/src/serverApps/routes.ts)

## 实现时需要保留的行为

- **数据库。** Go 用显式事务传递同一连接，覆盖嵌套保存点、SQLite 的 `BEGIN IMMEDIATE`、MySQL 的写锁行及受影响行数语义。固定相同起始数据，对比成功、冲突、并发和中途失败后的最终记录。首次生产切换沿用现有 schema 和文件格式，以便旧版接回 Go 写过的数据。[事务](../server/src/model/database.ts) · [MySQL 驱动](../server/src/model/drivers/mysql.ts)
- **身份和密钥。** 分别验证旧 scrypt 密码、HS256 access token、refresh token 的一次性轮换、授权码和 PKCE。现有 OIDC 实例启动时生成 RSA 密钥和 `kid`，在客户端验收中单列 JWKS 缓存及重新获取密钥。凭据双向测试覆盖旧版加密后 Go 读取、Go 更新后旧版读取。[令牌](../server/src/auth/token.ts) · [OIDC](../server/src/auth/oidc.ts) · [凭据存储](../server/src/security/credentialStore.ts)
- **HTTP 和内部调用。** 同一套黑盒用例可指定 Node 或 Go 地址。比较状态码、响应字段与类型、关键响应头、重定向、流式首包、取消请求和写入结果。对随机 ID、签名和时间戳校验格式、关联关系和有效期。内部 App 回调覆盖访问控制、版本变化、凭据配置、审计以及调用中断。Worker 用现有 Unix socket 联调。[主 HTTP 路由](../server/src/server.ts) · [Worker 接口](../server/src/cloudWorkers.ts) · [App 路由](../server/src/serverApps/routes.ts)
- **运维和发行。** 保留 `db check`、`cloud-storage init-credentials`、`set-credentials`、`probe`、`verify-target` 的输入输出、错误退出码及锁行为。同步更新构建、启动、镜像入口、云存储初始化脚本与部署测试。共用服务器镜像仍须打包 App Host/Gateway 的 Go 二进制及已有管理后台资源；验证原有发布架构都能启动。[CLI](../server/src/serverCli.ts) · [存储管理命令](../server/src/cloudStorage/adminCli.ts) · [镜像打包](../deploy/server/prepare-image-context.sh)

## 生产切换与回退

1. **预演。** 在与 181 拓扑一致的隔离部署上使用候选镜像，跑完 MySQL、SQLite、HTTP 契约和 Docker 集成测试。回切已封存的线上 Node 版本，让它读取 Go 新增的测试数据，验证登录、权限、App 调用、审计和云盘读写。记录两次启动和锁交接的实际耗时，用于确定维护窗口。[现有 MySQL 测试入口](../server/scripts/test-mysql.mjs) · [部署测试](../server/scripts/test-deployment.mjs)
2. **准备。** 记录 181 上现有 App 容器 ID、运行状态和控制面关键请求的错误率、延迟及心跳情况。准备只影响 `server` 的部署配置、可启动的旧产物和镜像。确认数据库、数据目录、凭据主密钥及相关对象存储有一致的恢复点，核实候选版本识别的实际 schema。
3. **切换。** 在维护窗口暂停新控制面写入，等待在途请求结束或记录需重试的操作。优雅停止 Node，确认它释放 `.database-owner.lock`。仅以候选镜像启动 `server`，复用原地址和挂载。先从容器内检查 `/readyz`，再通过 Nginx 的 HTTPS 入口检查；如果容器 IP 变化，验证 Nginx 已解析到新地址，必要时重新加载 Nginx。[所有者锁](../server/src/model/maintenance.ts) · [Nginx 路由](../deploy/server/nginx.conf)
4. **验收并恢复流量。** 用测试账号走已有会话续期、新登录、Host 心跳、读取既有分享和现有 App 工具调用，检查审计只出现预期记录。核对 App 容器 ID，并验证 `server` 由 Go 二进制承载。恢复流量后按预演确定的观察窗口，对比错误率、数据库锁等待、心跳和流式请求超时。
5. **回退。** 如持续无法就绪、老账号普遍无法续期、权限判断错误、凭据解密失败、已有 App 调用中断或发现数据差异，暂停控制面写入，停止 Go 并确认锁释放。用已演练的旧产物启动 Node，复核上述链路及切换后新增的数据。正常回退使用当前数据库。发现写入损坏时先保留现场，核对受影响记录与切换后的有效写入，再按恢复点修复，避免覆盖期间新增数据。

完成条件是阶段清单中的外部、内部和运维入口均有验收结果，181 的控制面以 Go 运行，原有客户端和 App 通过联调，并有可复现的旧版回退记录。健康检查、数据兼容、App 调用和生产回退分别记录结果。
