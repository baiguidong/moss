# Server App 实施方案与验收记录

本文记录旧版财务演示的验收结果。原部署文件可在 Git 标签 `v0.1.62` 查看。当前回归测试使用 `server/scripts/fixtures/finance/` 中的模拟服务和市场数据。

## 首轮已交付的工程范围

首轮采用一个只读财务应用、一份签名私有市场索引、两个演示员工。普通桌面会话可以同时保留本地 App 和企业 App。报销数据由独立的私有 HTTP 服务生成，企业 Key 由管理员在 Moss 后台设置。Go 网关和财务 MCP 服务分别编译和部署，接入另一个受支持的私有 MCP 服务时，网关通过部署方配置的 adapter 映射选择目标。桌面没有产品名分支。

| 流程 | 实现和数据归属 | 本轮验收 |
|---|---|---|
| 1. 市场同步 | 市场响应携带 Ed25519 签名。Moss Server 使用部署方配置的公钥校验原始响应，再解析产品、版本、运行目标、适配器以及工具、提示模板和 Skill 清单。安装时重新获取并验证指定发行版本。 | 181 的独立市场容器提供索引，控制面读取，后台显示可安装版本。 |
| 2. 安装与管理 | 控制面按组织保存安装实例、发行快照、配置状态、凭据引用。安装同一产品重试返回同一实例。管理员可以写入或轮换 Key、发布、停用和卸载。员工目录按组织查询已发布实例。 | 重复安装不重复建实例；草稿对员工不可见；缺 Key 不能发布；员工访问管理接口返回 403。实际管理页的登录、停用、重新发布和 Key 字段未回显通过。 |
| 3. 员工发现与选择 | Desktop 使用当前账户登录态获取企业目录，在现有 App 选择器里合并本地与企业资源。企业引用由服务端来源、组织、实例 ID 派生，跟随会话保存。 | 本地 Electron 在新会话选择器勾选「财务智能体 Demo」，显示选中标签；企业实例未出现在本地安装列表中。 |
| 4. 选择转为运行时工具 | 普通本地会话按所选实例创建远程 MCP 配置、工具 owner、按需读取 Skill 的摘要和传输回调。传输首次请求申请短期绑定，按固定 URL 发请求，运行配置中仅保存端点。 | 模型请求中出现所选 App 的工具和 Skill URI；模型读到远程正文，发起工具调用，宿主收到业务结果。 |
| 5. 中转、身份与审计 | 181 的对外入口共用 Moss API origin，MCP 经同源路由进入 Go。Go 从私有接口获取本次授权和凭据，转发至预配置的私有 MCP 端点。控制面在派发前持久化审计起始记录，Go 按下游结果回写。财务服务用可信员工及组织身份生成对应的演示单据。 | 标准 SDK 完成 initialize、tools/list、tools/call、prompts/list、prompts/get、resources/list 和 resources/read。两名员工获得不同单号；未发布的工具调用被拒，审计记录可查。 |
| 6. 撤选与停用 | 员工撤选后宿主撤销绑定并释放 MCP 连接。管理员停用或卸载后，服务端撤销现有绑定。重新发布需重新获取绑定。 | 停用后员工目录消失；原 SDK 连接被拒；重新发布后旧连接仍被拒；桌面撤选后会话引用移除。 |
| 7. 提示与 Skill | 财务示例暴露 `expense_status`、`explain_expense` 和一个只读 Markdown 资源。通用客户端可按标准 MCP 枚举或读取；Moss 宿主在会话提示中提供 Skill 的名称、服务和 URI。 | 标准 SDK 展开提示模板；桌面对话依次读取 Skill、查询报销、返回 128 元“已审核，待打款”。 |

## 组件及接口

- `server/src/serverApps/routes.ts` 负责市场、安装及鉴权，使用现有企业身份与凭据库。正式业务数据、模型内容和凭据值不写入审计。
- `services/server-app-gateway/main.go` 是独立通用网关。`MOSS_SERVER_APP_UPSTREAMS` 由部署方指定适配器与 URL，客户端无法通过工具参数改变目标。网关忽略客户端自报员工身份，使用控制面返回的员工和组织，并给下游发送本次审计 ID。
- `services/server-app-gateway/cmd/finance-demo` 使用官方 Go MCP SDK 提供演示能力，私有财务 HTTP 服务位于 `examples/server-app-finance/upstream.mjs`。两个组件均在 181 运行。
- `ui/src/apps/server-app-client.mjs` 管理目录、受限连接和凭据续期。每个实例的凭据只在主进程向固定网关发送请求时注入。会话与工具策略继续走 Moss 核心通用桥。
- `admin/src/pages/server-apps-page.tsx` 向管理员提供市场、安装、配置、发布、停用、卸载和最近的审计记录。

| 调用者 | 操作 |
|---|---|
| 管理后台 | `GET /api/v1/admin/server-apps/market`、`GET /api/v1/admin/server-apps`、`POST /api/v1/admin/server-apps/install`、`POST /api/v1/admin/server-apps/{instance}/{configure,publish,disable,uninstall}`、`GET /api/v1/admin/server-apps/audit` |
| 员工宿主 | `GET /api/v1/server-apps`、`POST /api/v1/server-app-bindings`、`DELETE /api/v1/server-app-bindings` |
| MCP 客户端 | `/api/v1/server-apps/{instance}/mcp` 使用标准 Streamable HTTP 的无状态 JSON 响应模式；绑定寿命 15 分钟，到期时由宿主用当前登录态续签。 |
| Go 网关 | `POST /internal/server-apps/authorize` 与 `POST /internal/server-apps/finish`。使用独立服务身份校验，授权通过后才解析对应实例的下游 Key。 |

## 在本地和 181 复跑

本次部署在 `root@10.0.1.181:/data/moss-server-app-demo`，Compose 项目名为 `moss-server-app-demo`，使用独立 SQLite 测试库和容器网络。服务器仅在回环地址开放 43241，当前本地通过 SSH 转发访问。管理员名为 `demo-admin`，员工为 `demo-member-a`、`demo-member-b`。随机演示凭据保存在测试发起机的私有文件中。凭据文件不列入仓库和交付成果。

1. **已有环境**。在本地打开 `http://127.0.0.1:43241/admin/server-apps`。SSH 隧道若已关闭，可用以下命令恢复。在当前测试机上，凭据文件位于 `/tmp/moss-server-app-demo-bgd/demo-accounts.json`，字段 `admin` 是演示管理员密码。

   ```sh
   ssh -NT -L 127.0.0.1:43241:127.0.0.1:43241 root@10.0.1.181
   ```

2. **重建本地产物**。从仓库根目录运行。Go 模块使用 Go 1.25 工具链，服务端验收使用 Linux amd64。

   ```sh
   bun run build:server
   bun run --cwd ui build:direct
   bun run --cwd ui build:renderer
   ```

3. **新建独立演示环境**。下面以新的本地工作目录为例。准备脚本生成随机演示账号配置、公钥、签名市场索引和仅演示用的配置。将产物部署到新的专用目录。管理前端由 `build:server` 一并构建。

   ```sh
   demo_dir="$(mktemp -d)"
   node examples/server-app-finance/prepare.mjs "$demo_dir"
   mkdir -p "$demo_dir/assets/admin"
   cp -R admin/dist "$demo_dir/assets/admin/"
   cp bin/moss-server.mjs "$demo_dir/"
   (cd services/server-app-gateway && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "$demo_dir/gateway" .)
   (cd services/server-app-gateway && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "$demo_dir/finance-mcp" ./cmd/finance-demo)
   ```

   向目标机传送工作目录内的 `compose.yaml`、两个 Go 二进制、`moss-server.mjs`、`assets/`、`state/server.json`、`.env`、`market.*`、`market-server.mjs` 和 `upstream.mjs`。保存现有实例时沿用它已有的 `state/`、`.env` 和市场信任配置。服务器在该目录执行 `docker compose up -d`，等待 `/readyz` 返回 200。当前 Compose 启动 control、gateway、finance-mcp、finance-mcp-v2、finance 和 market。v1、v2 分别指向自己的 MCP 服务。准备目录里的 publisher-private.pem 只用于本地签名，上传时按上述清单选择文件。

4. **协议与业务验收**。下列测试会在专用 demo 租户中卸载并重装同名财务示例，创建或复用两个演示员工，并在结束时保持 App 已发布。

   ```sh
   node examples/server-app-finance/verify.mjs /tmp/moss-server-app-demo-bgd/demo-accounts.json
   ```

5. **实际客户端验收**。先运行上一步，随后启动隔离 profile 的真实 Electron。它使用真实管理页面登录、点击停用和发布，打开新会话 App 选择器并勾选企业实例，再通过桌面会话入口完成对话与撤选。脚本模型提供固定的工具选择和回复，方便判断工具协议、消息和 UI 的回归。业务服务、企业登录、授权和审计全程连接 181。

   ```sh
   (cd ui && env -u ELECTRON_RUN_AS_NODE \
     MOSS_DEMO_ACCOUNTS=/tmp/moss-server-app-demo-bgd/demo-accounts.json \
     ./node_modules/.bin/electron tests/helpers/server-app-demo-main.mjs)
   ```

## 从 demo 走向正式平台的实施顺序

| 阶段 | 具体改动 | 交付前验证 |
|---|---|---|
| 发行与升级 | 把 demo 的单工具、单模板、单 Skill 声明扩展为带契约摘要的能力列表。市场增加分页、离线快照、新版本差异、撤回与密钥轮换。企业安装可固定版本、创建多实例，发布修订采用并发版本校验。 | 签名错误阻止安装；市场断网可查看最后验证快照；升级新增工具需重新发布，旧绑定不会获得新增能力；可回滚到旧工具版本。 |
| 企业授权与持久化 | 为安装管理、配置、发布、使用和审计定义独立 scope。加入部门/角色/人群、员工下游身份映射，按绑定主体和服务受众收窄权限。多实例服务端持久化绑定哈希、过期与撤销；补充 MySQL 迁移与多进程演练。 | 两个租户、调岗、禁用账号、同时编辑、服务重启、两副本交叉请求均验证；同一人的两个会话不共享业务上下文。 |
| 网关与可运维性 | 增加流式 SSE、取消和断线恢复；限制组织和员工并发；审计追加独立开始/结束事件、失败回放、保留规则；内部服务使用细分服务身份与 TLS。 | 断线和超时不重复提交写入；模拟审计库中断，明确呈现状态；验证限流和敏感字段剔除；用真实模型在正式客户端验证工具发现质量。 |
| 客户端一致性 | 补 WebUI 的员工身份、项目默认资源、账号切换、已撤销标识、离线状态及会话恢复。为提示模板补用户可见的入口，验证分页和多个 Skill 的按需读取。 | Desktop/WebUI 同一员工看到相同目录；登出不会继续访问；资源撤选后不再向后续轮次自动注入正文。 |
| RAG MCP 重新设计 | 定义只读检索与引用读取；用员工委托或服务端授权映射在查询前限定知识范围；引用再次鉴权。对历史 demo 的已有数据建立归属映射和切换计划。 | 两人、两知识库，覆盖已知文档 ID、撤权、缓存引用、跨库片段；对照旧库验证迁移；业务审计中能定位实际读取范围。 |
| 财务真实业务与写操作 | 首先接“我的报销”下游 API，验证企业 Key 和员工授权的组合；单独定义审批、付款的确认与幂等契约。 | 财务系统返回真实员工限定结果；跨部门单据拒绝；重复请求不重复支付；上游提交成功、响应丢失时可按流水号对账。 |

首轮使用本地 Electron、标准 TypeScript MCP 客户端、Go 网关、181 上的独立 Moss Server、SQLite 和模拟财务服务。后续实测见下。

## 发行、授权与持久绑定验收（2026-12-03）

| 操作 | 已实现的行为 | 在 181 观察到的结果 |
|---|---|---|
| 准备、发布和回滚 | 一份实例保留已激活、待发布和上一次激活的发行快照。管理员可先看工具、模板及 Skill 名单差异，再提交发布。准备版本、准备回滚及发布待定版本要求带 expectedRevision。 | 两个请求用同一修订号准备升级，一个成功，一个返回 409。准备期间 v1 会话继续使用。发布后 SDK 的服务版本从 1.0.0 变成 2.0.0，回滚后回到 1.0.0，员工单号相同且无需重配企业 Key。 |
| 桌面选择与协议 | 发布另一份发行后递增 generation。绑定和新版桌面保存的选择均固定这一代。回滚也产生新一代，员工需要在旧会话重新选择。 | v2 增加 expense_policy 和第二份 Skill。管理页实际操作了准备、发布、回滚。Electron 模型请求包含两个 Skill 的 URI 和新增工具，SDK 读取第二份正文并调用制度工具。回滚后用 v1 和 v2 的旧绑定都被拒。 |
| 签名市场与断网 | 后台展示最后一次成功验签的索引，并标注离线。重读缓存使用当前公钥重新验签。新安装、从市场准备版本需要在线验签。准备回滚直接使用本企业保存的上一发行。 | 停止市场后目录返回 offline，安装返回 503。将专用市场签名临时换成无效值后，目录和安装均返回 502。恢复市场后重新验签通过。旧 demo 首次新增发行时在部署端保留旧公钥，并信任新的演示发布公钥。 |
| 员工授权 | 应用可选全员，或指定员工、直属部门和角色，三者取并集。控制面在目录、绑定签发和每次 MCP 操作上检查归属。改范围会撤销该实例现存绑定。 | 两位演示员工看到不同目录。无授权员工不能创建绑定。调离获准部门的员工持原令牌立即被拒。禁用员工账号后调用返回 401。 |
| 管理分工 | 安装及版本准备、配置、发布及授权范围、审计分别对应 server-apps:install、configure、publish、audit（均使用 server-apps 前缀）。既有 admin:settings 可管理全部操作。员工使用要求当前 sessions:create 以及符合实例授权。 | 临时纯审计角色可查看审计。读取安装目录、发布、读市场和员工接入均返回 403。移除审计角色后原登录令牌读审计也返回 403。 |
| 持久会话与多副本 | 库内保存绑定令牌的 HMAC、主体、实例、会话、代次和到期时间。期限取父登录剩余时间与 15 分钟的较小值。操作授权与审计起始写入同一数据库事务，业务派发在提交后进行。 | SQLite 控制面重启后，凭原绑定成功查询。在独立 MySQL 8.4.8 库和两个控制面进程上，从副本 B 创建绑定，经连接副本 A 的 Go 网关实际调用，从 B 撤销后 A 拒绝请求。同一个人的另一个会话继续成功。 |

SQLite 从旧 schema 10 迁移后，在重新安装验收样例前，先用已有员工对原实例调用了一次 expense_status，返回了有效的个人演示单据。当前 schema 为 12。MySQL 测试使用新建的库，两个进程有独立的运行根目录和共享的凭据目录。第一次复用整个根目录时，第二个进程被数据库维护锁阻止启动。独立根目录验证了绑定一致性。其他 Moss 子系统的多副本写入与整站维护仍需独立演练。

### 复跑

先运行前面的标准 SDK 验收，保留 demo v1 已发布，再运行以下命令。访问控制脚本会短暂调整两个演示员工的权限并恢复。附加参数只会重启 181 专用 demo 控制面。

```sh
demo_creds=/tmp/moss-server-app-demo-bgd/demo-accounts.json
node examples/server-app-finance/verify.mjs "$demo_creds"
node examples/server-app-finance/verify-access.mjs "$demo_creds" --restart-demo
node examples/server-app-finance/verify-market.mjs "$demo_creds" live
(cd ui && env -u ELECTRON_RUN_AS_NODE MOSS_DEMO_ACCOUNTS="$demo_creds" ./node_modules/.bin/electron tests/helpers/server-app-demo-main.mjs)
```

第二个控制面使用相同数据库、企业凭据目录和网关配置，对 verify-access.mjs 设置 MOSS_DEMO_URL 和 MOSS_DEMO_REPLICA_URL 即可重跑交叉签发与撤销。故障演练时在专用测试市场停止或返回错误签名期间，将 verify-market.mjs 的最后一个参数分别设为 offline 或 invalid，恢复市场后再次运行 live。

### 设计取舍与剩余验收

- **已经发给下游的请求能否被撤回？** 本次保证撤销提交后的新授权会失败。授权提交后已经派发的请求可能继续执行。正式写操作仍需业务幂等与对账，中途断线的结果需要独立状态。
- **两种数据库测试通过就能部署高可用吗？** MySQL 测试覆盖绑定签发、查询、撤销和关键权限检查。当前每次授权都会取得现有数据库写锁以记录审计。高并发容量、网关完成回执丢失后的恢复，以及分布式凭据存储仍待压测和故障演练。
- **列出相同工具名能保证契约相同吗？** 版本化 adapter 将 demo 路由到对应服务。当前能力差异按工具名、模板名和 Skill URI 展示。市场独立分页、契约内容摘要与不可变发行历史、撤回规则、单企业同产品多实例仍待实现。一键回滚保留上一次激活版本。
- **应用授权能代替知识库授权吗？** 新 RAG 应先给员工和实例解析可读库，再调用 RAGFlow 检索。旧服务允许调用者给出 dataset_ids，缺省时枚举 API Key 可见库。共享企业 Key 下须由服务端解析范围，对空范围直接返回空结果。引用指向的库、文档和片段在读取时再次鉴权，验收需准备两人、两库、撤权前取得的引用和另一租户的已知 ID。[现有检索入口](../deploy/rag/mcp-extended/server.py) · [现有员工身份解析](../server/src/ragflow/service.ts)
- **员工渠道与正式业务。** 本次对话使用真实 Electron 和脚本模型，财务数据为模拟记录。员工 WebUI、RAGFlow 真库及历史库迁移、真实财务员工委托、第三方 MCP OAuth 和真实模型自主选工具仍待联调。

## 企业知识库阶段

签名市场包含 moss.knowledge。Go MCP 提供 search_knowledge 和 read_citation，分别在检索前和读取引用前按组织、员工和安装实例重新读取数据集授权。知识服务接收独立的网关服务身份，企业 Key 仅传给部署方指定的检索端点。知识库所有者通过受控目录中的 grants.json 管理数据集映射，原子替换文件即可撤权。

本轮在 181 使用独立测试语料服务，两份制度分别属于 dataset-a 和 dataset-b。标准 MCP 客户端以两名员工身份分别检索到一份文档，读取自己的引用成功。另一员工拿到相同引用时读取被拒。保留原有连接、撤销甲的数据集授权后，检索为空且原引用失效。只有组织或实例不同的授权记录也无法授予访问。审计能关联实例、员工、工具及失败结果。本轮覆盖引用和数据隔离，向量检索质量与外部 RAGFlow 兼容性需要实际后端验证。

构建演示时增加下面的 Go 产物，随 compose.yaml 一并上传 knowledge、corpus.mjs 和初始 knowledge-policy 目录。运行 prepare.mjs 后还需同步新增的 KNOWLEDGE_GATEWAY_TOKEN 与 KNOWLEDGE_API_KEY 到专用环境。现有部署保留原有数据库、凭据与授权文件。

```sh
(cd services/server-app-gateway && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "$demo_dir/knowledge" ./cmd/knowledge)
node examples/server-app-knowledge/verify.mjs /tmp/moss-server-app-demo-bgd/demo-accounts.json
```

验收脚本只针对 181 的专用环境，创建或复用知识库实例，测试期间替换演示授权文件，结束时恢复两名演示员工各自的单库授权。

## 员工 WebUI 阶段

Web Host 使用发起操作的浏览器登录会话取得员工令牌。每次发送 MCP 请求重新检查该登录的有效期和归属。云端路由保留工作环境的认证路径，并对目录和绑定请求校验员工属于当前环境。控制面管理接口只有管理后台可以访问。测试在本机启动真实 Web Host，以员工身份登录网页，经标准浏览器传输完成资源勾选、读取 Skill、调用工具、查看回复和登出，后台服务连接 181。云端代理的路由和归属另经 gateway 测试验证。

```sh
(cd ui && env -u ELECTRON_RUN_AS_NODE MOSS_DEMO_WEB=1 MOSS_DEMO_ACCOUNTS=/tmp/moss-server-app-demo-bgd/demo-accounts.json ./node_modules/.bin/electron tests/helpers/server-app-demo-main.mjs)
node --test cloud/tests/gateway.test.mjs ui/tests/web-host.test.mjs
```

## 流式调用与审计恢复

财务 v2 的私有 MCP 启用 SSE，v1 使用 JSON。网关从上游流中按当前请求 ID 选取结果，按已发布能力过滤枚举内容，只转发本请求的进度通知。控制面与云路由逐块转发。员工取消调用时，仅中止同一绑定下的对应请求。单网关对每员工和每企业分别限制 8 和 64 个并发调用。

演示部署启用持久回执目录。发往业务服务之前持久化 unknown 回执，得到业务结果后原子替换，再提交给控制面。未确认回执满两分钟后由恢复任务重新提交，任务只重发审计结果。超时未收到结果的起始记录在后台显示 unknown。Go 竞态测试覆盖进度隔离、枚举过滤、截断响应、取消、配额回收和回执重试；181 上以标准 SDK 完成 v1、流式 v2 和回滚。恢复中断的长任务及正式财务写操作仍取决于下游任务 ID 和幂等协议。

## 市场与多实例阶段

同一产品可以安装多个具名实例。同一组织、产品和实例名的安装重试返回原实例。每个实例单独设置企业 Key、使用范围和发布版本。现有实例迁移为默认实例。管理员在市场选择已有目标或“新建实例”。市场 API 支持 limit 和 offset，在线索引验签后记录发行声明摘要，拒绝同一来源、产品和版本替换声明。发布刚准备的版本会再次检查在线索引，市场撤回的待定版本无法激活；本企业已经激活过的上一发行可离线回滚。声明摘要覆盖市场清单，部署方负责把 adapter 固定到匹配的后端版本。

```sh
node examples/server-app-finance/verify-instances.mjs /tmp/moss-server-app-demo-bgd/demo-accounts.json
```

会话选定财务实例后，输入框的斜杠菜单会列出该实例的 explain_expense。选择后由宿主用当前会话绑定执行标准 prompts/get，返回的文本作为本次用户请求交给模型。模板参数支持字符串值的 JSON 对象。WebUI 实测模型收到展开后的模板，再读取远程 Skill、查询财务工具并返回单据。
