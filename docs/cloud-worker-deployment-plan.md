# Moss 云电脑、正式 App 与集群部署方案

设计稿 · 2026-12-04。交付目标是同一份发行包覆盖默认单机安装、按节点增加计算容量、测试环境更新和版本回退。首个验收目标是 Linux amd64 上的 181。182、183 是配置示例，跨机验收需要第二台实际可达的 Docker 主机。

## 1. 拓扑与职责

默认安装启用 control、apps、infra 和 worker 四种角色。它们是部署分组，每种角色可以包含多个进程。首期一个集群有一个活动控制面，每个计算节点有一个 Worker。对外使用稳定域名，181 是测试部署的地址。

| 角色 | 默认位置与进程 | 访问边界 |
|---|---|---|
| 控制面 | 181 的 Nginx、moss-server（Node，43127）、Web Gateway（首期 Node，43128）、New API（3000） | Nginx 发布 HTTPS 443。Server 做登录、权限、环境分配和节点管理。Gateway 转发页面、文件、WebSocket、终端和预览。New API 的模型请求走同一入口 |
| 正式 App | 181 的 Go App Gateway（43242）、App Host（现有 Node，43243）、管理员安装的业务容器 | Server 转发 MCP 到 App Gateway，网关向 Server 取授权并提交审计。App Host 安装和管理业务容器，网关按安装实例访问其私网端点。财务和知识库是可选业务实例 |
| 基础设施 | 默认在 181 的 MySQL、Silo、Redis，分别使用内网 3306、9000、6379 | MySQL 管身份、环境归属与业务数据，Silo 提供对象存储，Redis 供 New API 使用。各依赖单独配置为内置或外部地址，Worker 通过控制面 API 取得分配 |
| 计算 | 181 默认运行 Go moss-worker，182、183 按配置加入。每用户一个 Electron 云电脑容器，内含 Go moss-hostd | Gateway 调本机 Worker 走容器网络 9443，远端走内网 mTLS 9443。Worker 通过本机 docker.sock 管理容器，home、操作日志和环境快照落在所属节点 |

单机只发布业务端口 443。远端计算节点仅向 Gateway 的内网来源发布 9443。Worker 向 181:443 发起注册、心跳和容器回调。跨机访问使用节点身份和环境 ID，由 Worker 解析本机容器地址。各主机可独立划分 Docker bridge。

企业 App 和个人云电脑的 Docker 操作分别集中到 App Host 与 Worker。两者按集群、角色、实例标签核验资源所有权。Web Gateway、App Gateway、个人容器均不挂 Docker socket。两种管理服务共享一台宿主机时，各自的资源标签用于防止误操作；Docker socket 本身赋予宿主机级权限。

## 2. 仓库起点与 Go 的开发边界

截至本次核对，181 主 Compose 在线服务包括 Nginx、Server、Web Gateway、MySQL、Silo、Redis、New API 和同步进程。正式 Compose 工作树已定义 App Gateway 与 App Host，构建脚本已把它们加入 Server 镜像。181 还跑着独立的 App 演示项目。新部署使用正式控制面、正式账号和正式 App 实例，全新安装即可，无需导入历史测试数据。[正式 Compose](../deploy/server/compose.yaml) · [镜像构建](../deploy/server/prepare-image-context.sh) · [App Host](../services/server-app-host/main.mjs)

| 交付模块 | 实现决策 |
|---|---|
| 新增节点代理 | 新建 Go module 于 `services/cloud-worker/`，独立产出 `moss-cloud-worker` 镜像。用 Docker Engine 客户端、Go HTTP/TLS 和反向代理实现节点 API、HTTP/WS 流式传输、生命周期与状态恢复 |
| 节点分配和管理 | 首期在现有 Server 的鉴权、模型和管理 API 内增加薄层，MySQL 事务完成分配。管理页显示节点、容量、健康及其环境。认证与分配在同一部署中即可交付 |
| Web Gateway | 先把 `cloud/gateway.mjs` 的 Docker 操作替换为 Worker 客户端，保留 Cookie、OIDC、临时路由和代次校验。待协议稳定后，若继续 Go 化，优先迁移 HTTP/WS 代理，再逐步迁移会话；每步对照相同黑盒用例 |
| 正式 App | 沿用已有 Go App Gateway。App Host 后续用 Go 替换现有 Node 进程，保持安装、回执、升级、网络和磁盘格式兼容。新编写的第一方服务端适配器优先 Go。应用本身继续由其发行包决定运行时 |
| 运维工具 | 用 Go 实现集群配置校验、部署计划、状态和版本检查，可编入一个 Linux 运维二进制。Shell 入口继续负责引导安装 Docker、下载或导入包并调用工具。Compose 负责具体服务的运行 |
| 用户运行时 | 继续发布现有 WebUI/Electron 镜像和 Go moss-hostd。后续新增宿主能力优先复用 hostd，节点级逻辑放 Worker |

已有生命周期代码定义了兼容基线。Go Worker 需要覆盖首次创建、停止和再登录、原位升级、快照、恢复中断以及回滚时的卷归属。按协议用例逐项替换。[环境管理](../cloud/environments.mjs) · [快照实现](../cloud/snapshots.mjs) · [App 网关](../services/server-app-gateway/main.go)

## 3. 环境分配、协议与恢复

**数据的唯一写入方。** Server 在 MySQL 维护节点 ID、受信端点、协议版本、调度开关、容量和最后心跳，环境行保存环境 ID、组织、用户、Worker ID 和分配状态。对组织与用户建立唯一约束。Worker 在本机 SQLite 保存 Docker 资源 ID、home 卷、环境代次、快照清单和操作日志；实际代次由 Worker 在切换事务中提交，随后通知 Server 和 Gateway 失效旧路由。用户登录会话和一次性回调仍由首期单实例 Gateway 管理。

**一次首次登录。** 先校验用户和云电脑访问权限，再查询已有归属。新用户从在线、允许分配、资源充足且协议兼容的节点中选取已预留比例最低者。事务锁定候选容量行，重查名额，插入归属并计入预留。并发重复或锁冲突按唯一归属重读并重试。提交后向该 Worker 发出带 operation ID 的 ensure。Worker 在执行前写操作日志，按环境串行，检查已创建的网络、卷和容器后继续；创建成功但响应丢失时重放可返回原结果。超时显示创建中并对账，只有确认资源未创建或已清理后才释放预留。自动化操作使用相同幂等机制。

**节点维护。** 安装开关决定 Worker 是否启动，调度开关只影响新用户。心跳超时将节点置为离线，保留已有环境归属；恢复后按环境 ID 对账。节点还有环境时可以排空新分配并升级代理，真正下线前需将环境显式迁出或删除。磁盘水位、镜像架构、内存余量和每节点名额共同参与准入；节点停机和环境停止分别显示。

| 拟定协议 | 调用方与操作 |
|---|---|
| 节点登记与心跳 | Worker → Server，经 443。预登记节点 ID、内网端点、证书身份。注册上报能力及版本，心跳上报已用容量、磁盘和最近错误。管理员登记的端点用于回连 |
| 环境查询与分配 | Gateway → Server，携带用户身份。Server 返回环境 ID、归属和连接所需的短期授权。只有管理入口可以更改节点容量、维护状态和撤销身份 |
| Worker 控制 | Gateway 或受权运维入口 → Worker，使用 mTLS 和作用域明确的环境授权。ensure、status、stop、upgrade、snapshot、restore 按 ID 进行。长操作返回操作 ID，支持断线查询 |
| 浏览器数据通道 | Gateway → Worker → 个人容器。HTTP/WS 支持背压、文件流、超时、取消和客户端断开；Worker 分开处理容器内部控制与用户代理路径 |
| 容器向外访问 | Worker 在用户专属网络提供现有认证代理 43128 和模型代理 43129 的兼容别名，向 181:443 转发允许的协议。App 调用沿用用户/会话绑定。预览、资源、OAuth state 由 Gateway 将一次性凭据映射到环境；恢复时按环境代次使旧请求和连接失效 |

节点证书的 SAN 绑定节点 ID 和内网地址。远端注册首次使用主控签发的一次性短期加入凭据和本机生成的 CSR，固定集群 CA 指纹；续签使用已有身份。证书过期、撤销、节点冒名、已消费凭据均覆盖测试。可用相同 443 的独立控制域名做客户端证书验证，单机默认由安装器配置内部名称和 CA。本机访问使用相同协议，避免只有多机才会走到的新路径。

## 4. 配置与一键部署

**拟定操作入口。** 延续 Release 中的 `install-moss-server.sh` 和离线 `download` 模式。下列 `--config`、`--role`、集群运维子命令均为待开发接口。安装配置存于控制节点 `/data/moss-server/cluster.yaml`，每台 Worker 在 `/data/moss-worker` 保存本机身份、日志和版本。本机 Worker 的数据目录也独立。数据库密码、CA 私钥、SSH 凭据和入群令牌使用单独的受限文件或凭据存储。

```yaml
apiVersion: moss/v1
publicOrigin: https://moss.example.com
controlNode: moss-181
infrastructure:
  mysql: {mode: bundled}
  objectStorage: {mode: bundled}
  redis: {mode: bundled}
nodes:
  - id: moss-181
    roles: [control, apps, infra, worker]
    worker: {endpoint: "https://worker-local:9443", acceptingNew: true, maxEnvironments: 2}
  - id: moss-182
    roles: [worker]
    worker: {endpoint: "https://worker-182.internal:9443", acceptingNew: true, maxEnvironments: 8}
```

无配置安装只生成第一台。表中的容量是示例，181 的实际值在负载测试后设定。外置依赖逐项设置 `mode: external`、地址及凭据文件；安装器跳过对应内置容器并校验连通性、权限和版本。持久化配置与本次生效的发布清单分别记录，支持比对预期和实际状态。

| 操作 | 操作体验与实现要求 |
|---|---|
| 一台新机 | 在目标主机运行 `sudo bash install-moss-server.sh`。探测 Docker/Compose、端口、磁盘和架构，创建身份与目录，准备镜像和基础设施，执行迁移，启动正式 App 平台、本机 Worker 和入口，最后通过 443 做验收。非交互安装从配置和秘密文件取得参数 |
| 从控制机一次部署多台 | 运行拟定的 `mossctl cluster apply --config cluster.yaml`。主机清单另提供 SSH 主机别名，通过运维机已有 SSH 身份逐台下发同一发行包和对应角色，持久化每节点完成阶段。先启动控制面，再注册 Worker，探活后开启接收。SSH 仅用于安装编排，业务运行依赖 443/9443 |
| 在远端自助加入 | 不能由控制机 SSH 发起时，管理员生成绑定节点 ID 的短期 join 文件，在目标机执行 `sudo bash install-moss-server.sh --role worker --join-file /root/moss.join`。复用同一个节点安装流程 |
| 重复执行与离线 | 同一版本重跑保留证书、账号、卷和运行环境，恢复未完成阶段。离线包覆盖角色所需镜像、安装器、宿主依赖，以及由 Worker/App Host 动态创建容器时使用的 WebUI 和受管运行时镜像。已选择的离线业务 App 另带签名包、依赖与摘要。测试时阻断外网并实际创建云电脑及安装 App |
| 版本运维 | `mossctl cluster status` 列出版本、节点、可用容量及失败阶段。`upgrade --release VERSION` 和 `rollback --to VERSION` 按清单执行；原有 webui.sh 按环境 ID 路由 stop/upgrade，并在环境所属节点准备镜像 |

从 repo 的 `deploy/server/` 演进这套入口。同步更新配置生成器、白名单复制/打包、启动顺序、校验、离线镜像枚举、升级脚本及 Nginx 配置；移除全新部署对 8444 和宿主机 3000 的要求，将 New API 的 OIDC 回调及对外 URL 统一到 443。提供 `deploy/worker/` 角色模板。业务 App 由正式市场/包安装，并挂载审计回执与 App Host 状态目录。[当前安装器](../deploy/server/install-from-release.sh) · [安装文件清单](../deploy/server/install.sh) · [现有升级脚本](../deploy/server/upgrade.sh)

## 5. CI、发版与 181 部署

**用同一份镜像完成验收和发布。** 为每次候选构建产出 release manifest，记录提交 SHA、平台、Server/WebUI/Worker 镜像 digest、App Gateway/Host 所在镜像、部署包及运维工具校验和、覆盖的动态运行时、协议兼容范围和数据库 schema 版本。版本固定到 digest，离线导入另核验本地镜像与已签清单的对应关系。财务、知识库等业务 App 保留独立版本，验收记录固定到包摘要。

| 阶段 | 对已有流程的改动 | 产出与门槛 |
|---|---|---|
| PR CI | 扩展 ci.yml 的质量和 Linux 镜像任务。对有改动的 Go module 跑 go test、race 与 vet；跑 Node/Bun 现有检查、协议契约、Compose 的单机/Worker/外部依赖配置矩阵 | Linux 隔离 Docker 环境执行真实容器生命周期、并发分配、WS/回调、App 授权与回执。PR 任务使用临时资源 |
| 候选构建 | 抽出 build-release.yml 与 release.yml 共用的后端构建任务，build 一次，按提交和候选版本推 GHCR，同时生成安装器、Compose 包、固定清单、校验和与离线包索引 | 验证镜像可启动、角色文件齐全，动态镜像可取得。Go App 网关已随 Server 产物发布，Worker 增加独立镜像 |
| 181 测试部署 | 新增 deploy-181 工作流，由有内网路径的受控部署 runner 拉取候选产物，通过现有 SSH 部署通道运行正式安装器。按 181 串行，限制到受信分支/候选版本；PR 构建无 181 部署凭据 | 保留版本清单、节点状态、浏览器/API 冒烟结果、日志摘要和上一次通过的版本。部署连接能力是实施前置，当前只验证了本次会话到 181 的 SSH |
| 发布 | 在 release.yml 的最终发布任务校验候选 digest 对应的验收记录和完整资产集，沿用 GitHub Release 与稳定版规则。将现有较早更新 latest 的步骤移到验收后，按已验收 digest 提升标签 | 同一份产物成为正式版；安装器、在线镜像和离线包使用同一清单。桌面、Android 等已有发布任务继续按各自门槛完成 |

首次按现有已发布平台 Linux amd64 落地，其他架构按构建、镜像依赖及真机验收分别加入。Go 工具链按各模块 go.mod 固定，保留现有 Bun、Node 质量矩阵。参考现有入口。[PR CI](../.github/workflows/ci.yml) · [候选构建](../.github/workflows/build-release.yml) · [正式 Release](../.github/workflows/release.yml)

### 181 的验收顺序

1. 现场基线为 Docker 29.8.1、Compose 5.5.1。记录正在运行的项目、端口、卷和镜像摘要。首轮在 181 使用独立项目名、数据目录、网段、容器名和临时测试入口验包；当前固定名称如 redis/new-api 需先改为项目作用域。验包通过后切换 443，清理范围限定到已识别的测试项目，确保全新默认安装能在 181 独立完成。隔离项目不可用的额外硬件容量直接在切换窗口测试。
2. 用新测试账号登录并创建云电脑，写入随机文件，重新登录核对文件和环境 ID。走通终端 WS、流式模型、上传下载、预览域名、OAuth 回调及快照恢复。安装一份正式 App，允许的用户能调用并生成审计，撤销授权后再次调用被拒绝。
3. 重跑安装、重启 Gateway、在 Worker 创建或恢复中途重启 Worker。验收同用户只建一台、卷可重用、断开浏览器后可重新登录、旧代次请求不可写。
4. 接入第二台物理机或独立 VM 的 Docker Engine，定向测试远端，再开放调度。验证两台使用重叠容器私网仍可正常代理；远端离线后本机用户可用、远端用户得到节点离线提示；远端恢复后找回原文件。181 上在同一个 Docker Engine 启两个 Worker 的结果仅作为组件联调记录。
5. 通过同一安装入口演练上一版到候选版、失败回退及断网离线安装。记录创建耗时、WS 重连时间、恢复耗时、CPU/内存和预留磁盘。容量用并发聊天、终端和快照测得，登记实测值后再设置每节点名额。

### 升级、回退与值守

先检查磁盘、数据库备份、Worker 操作和新旧协议兼容范围。以扩展式 schema 迁移开场，使新控制面能服务上一版 Worker；逐节点暂停新分配、等待正在进行的生命周期操作完成，升级代理并恢复接收。个人运行镜像按环境另行升级，遇到活跃任务沿用现有排空和保护快照语义。记录目标/当前版本及最后完成步骤，断电重跑从实际健康状态继续。

部署失败时停止推进其余节点，恢复上次清单、Compose 和兼容镜像，并执行登录、旧文件和 App 调用探针。回退跨越不兼容数据格式时进入维护窗口，使用演练过的数据库及节点备份恢复，记录恢复点后的写入影响。完整环境备份应包含可写镜像、home、元数据与 manifest；本机盘损坏的恢复能力取决于异机备份及实测恢复结果。

管理员按节点查看心跳年龄、分配/剩余名额、预留与实际磁盘、创建失败、卡住的操作、代理 5xx、WS 断连、App 回执积压与部署版本。日志按 requestId、operationId、environmentId、workerId 关联，健康探针区分进程存活和可接收新用户。关键告警是无可分配节点、失联节点仍有用户，以及磁盘无法完成保护快照。

## 6. 交付里程碑与高可用演进

| 顺序 | 可交付的结果 | 通过条件 |
|---|---|---|
| M1 正式单机基线 | 固化正式 App 平台、角色配置和统一 443；候选构建、部署清单、181 测试发布链先跑通 | 新装、重复安装、App 安装调用、同版本产物可追溯 |
| M2 Go Worker | 实现本机 Worker，抽离 Gateway 的 Docker 权限，完成全局归属和节点级日志；补齐升级、快照和回调 | 181 默认配置下，从登录至快照恢复通过；操作中断和并发重试通过 |
| M3 真正跨机 | 交付远端入群、调度、运维路由、多机一键 apply | 181 与另一台独立 Engine 间完成浏览器端到端、排空与断线恢复 |
| M4 正式发行 | 在线/离线、版本提升、混合版本升级与回滚，集成正式 release 流程 | 同一 digest 通过 181、跨机及回滚测试，可从干净 Linux amd64 主机按发行说明复现 |
| 后续 HA | 控制面双副本、稳定 OIDC 签名密钥、共享会话/一次性路由，解除 rootDir 独占对多副本的限制；MySQL、对象存储及入口跨故障域部署 | 杀掉一个 Gateway 或 Server，认证和路由可继续；跨主机数据恢复有明确且实测的 RPO/RTO |

首期解决计算容量和节点隔离。Worker 或其数据盘故障时该节点用户的环境可能暂时不可用。待完整异机备份/复制、旧节点写入隔离、恢复与代次切换均通过演练，再启用跨机接管。181 作为唯一控制节点时仍是登录和入口的单点。
