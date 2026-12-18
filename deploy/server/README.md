# Moss Server 团队部署

在自己的 Linux 主机上为团队提供个人云电脑，集中管理成员、模型和企业 App。单台主机可以同时承担管理与计算工作，后续可以按需接入更多 Worker。

[一键安装](#正式版一键安装) · [离线部署](#完全离线安装) · [增加计算节点](#在另一台-docker-主机增加云电脑容量) · [WebUI 与手机端](../webui/README.md)

| 角色 | 安装后从这里开始 |
| --- | --- |
| 管理员 | 打开 `https://服务器地址/admin/`，创建成员，配置模型和应用权限。 |
| 团队成员 | 打开 `https://服务器地址/`，或在桌面端选择「我的云电脑」，用团队账号登录。 |
| 运维人员 | 访问 `https://服务器地址/readyz` 检查控制服务，正常时返回 `"ready":true`。 |

![Moss 团队部署架构，控制主机与可选的云电脑 Worker](../../docs/images/deployment.svg)

Nginx 提供 HTTPS 入口，Web Gateway 保存用户与节点的对应关系，通过双向 TLS 把会话转发给所属 Worker。每个 Worker 只管理本机 Docker。部署时还会创建外部网络 `moss-integrations`，托管服务可以通过稳定的容器 DNS 名称互相访问。

## 统一 OIDC 登录

Moss Server 提供标准 OIDC Provider：`/.well-known/openid-configuration`、
`/oidc/authorize`、`/oidc/token`、`/oidc/userinfo` 和 `/oidc/jwks.json`。
Desktop 使用带 PKCE 的 `moss-desktop` 客户端，云电脑 WebUI 使用
`moss-web` 客户端，New API 使用 `new-api` 客户端。`configure.sh` 会生成客户端
密钥，Compose 中的一次性 `new-api-oidc-init` 服务会初始化 New API 管理员并写入
OIDC 配置；新安装时管理员账号密码来自 `NEW_API_ADMIN_USERNAME` 和
`NEW_API_ADMIN_PASSWORD`。已有安装如果没有设置 New API 管理员密码，会保留已有配置。
New API 的节点名默认是 `moss-router`，可通过 `MOSS_NEW_API_NODE_NAME` 修改；该值会同步到
New API 的系统名称和 Passkey 显示名称；服务器地址、
OIDC Discovery、授权地址以及内部 token/userinfo 回调地址会在部署完成时自动写入。

New API 仍使用开源镜像，Moss 不修改其源码。`QuotaForNewUser`、邀请赠送和 Moss
账号初始化额度默认均为 0，用户余额只能通过 Moss 管理页的充值操作增加。
新建 New API 账号使用 `moss_<Moss用户名>`（如 `moss_admin`、`moss_bgd`），名称过长或重名时追加身份哈希短后缀。
内部凭证索引和 OIDC `sub` 仍为 `org_id:user_id`。持续运行的 `new-api-user-sync` 服务通过管理员备注中的
`moss:org_id:user_id` 对齐两边账号；已有哈希用户名继续有效，不自动改名或迁移。
没有对应 Moss 身份的 `oidc_*` 账号会被禁用并清零，
避免 OIDC 重复注册或赠送额度。模型目录和默认模型由 New API 的渠道配置决定，Moss
通过每个用户 Key 的 `/v1/models` 动态读取，不再在 Moss 环境文件中维护模型名单。
如需在管理页读取 New API 中未受用户 Key 模型限制的完整目录，可配置一个 New API
模型 Key 到 `MOSS_NEW_API_CATALOG_API_KEY`；该 Key 只用于读取 `/v1/models`，用户请求仍使用各自的 Key。

## Requirements

- Linux x86_64 for published releases; source builds also support ARM64 with compatible dependency images
- Docker Engine 28+ and Docker Compose v2; the Release installer installs them on Ubuntu when missing
- `curl`, `jq`, and `openssl`
- Ports 443 and 8444 available (or set `MOSS_HTTPS_PORT` and `MOSS_WEB_HTTPS_PORT`)

## Linux 部署入口

### 正式版一键安装

在 Linux x86_64 服务器下载安装脚本并执行。安装前请确保 HTTPS 端口（默认 443 和 8444）及 New API 的 3000 端口可用。

```bash
curl -fLO https://github.com/baiguidong/moss/releases/latest/download/install-moss-server.sh
sudo bash install-moss-server.sh
```

在终端按回车即可接受检测到的 IP、安装目录 `/data/moss-server`、端口和初始管理员 `admin` / `password`。可输入自己的 IP 或域名、绝对目录（不含空格）、端口和凭据，密码输入隐藏。已有安装沿用其配置，已有管理员可在管理页修改密码。首次登录入口为 `https://服务器IP/`，管理入口为 `/admin/`，自签名证书需要在客户端信任。

```bash
bash install-moss-server.sh --help
sudo env MOSS_PUBLIC_HOST=moss.example.com MOSS_SERVER_HOME=/srv/moss bash install-moss-server.sh --non-interactive
```

### 完全离线安装

在可访问 GitHub、镜像仓库和 Ubuntu 软件源的机器上运行 `download`。准备机需 Bash、curl、tar、sha256sum，以及正在运行的 Docker Engine 28+ 和 Compose。指定目标服务器的 Ubuntu 版本。跨架构准备机需支持运行 linux/amd64 容器。

```bash
bash install-moss-server.sh download --ubuntu-version 24.04 --bundle ./moss-offline
scp -r ./moss-offline root@目标服务器:/opt/
```

离线服务器上执行：

```bash
cd /opt/moss-offline
sudo bash install-moss-server.sh
```

整目录包含同版本安装脚本和部署包、Docker Engine 和 Compose、Ubuntu 工具及其依赖，以及该版 Compose 所有配置下的 linux/amd64 镜像，包括 Server（含 Worker 和两个 Gateway）、WebUI、业务 App 使用的 Node 运行镜像、MySQL、New API、Redis、Nginx 和 Silo。默认生成目录为 `moss-server-offline-<版本>-linux-amd64`。安装器优先检查当前目录和脚本旁的离线包，也可用 `--bundle DIR` 指定路径。校验失败会报错。离线安装从本地软件源补齐缺失工具，导入镜像后禁止 Compose 拉取。离线设置保存在安装目录的 `.env`，之后运行 `start.sh` 仍使用本机镜像。全新主机使用 Ubuntu Server x86_64（systemd、APT、Bash、tar、sha256sum）。

Docker 离线包由所有 Moss 版本共用。[public Release](https://github.com/baiguidong/moss/releases/tag/public)

### 同时启用个人云电脑 WebUI

GitHub CLI 在 GitHub Linux AMD64 上构建镜像及部署包，本机无需 Docker：

```bash
gh workflow run build-release.yml --ref main -f publish=true
gh run list --workflow build-release.yml
# 验收通过后，下载对应 moss-webui-linux-amd64-* artifact，解压 Server 部署包
./install.sh
```

统一入口为 `https://服务器地址/`，管理入口为 `/admin/`。旧端口 `:8444` 会重定向到统一地址。首次登录时创建个人 Linux 容器，之后复用同一容器。一个用户的聊天、项目和终端共享环境，退出浏览器不会停止它。Server 仅提供控制平面，旧 `/api/v1/sessions` 和 `/api/v1/cron` 返回 HTTP 410，历史读取改为 `/api/v1/archives/sessions`。

Server 安装始终启用多用户 cloud WebUI。升级旧版时，脚本会将旧固定用户 `webui` 容器提交为本地 `moss-legacy-webui:<container-id>` 镜像，记录原 HOME 卷名到 `legacy-webui-backups.tsv`，随后移除旧容器及两个旧代理容器。旧 HOME 卷不会删除。新的多用户环境独立创建，旧数据不会自动导入；需要迁移时先保留备份镜像和 HOME 卷。

网关单独保存节点和用户分配。每个 Worker 持有所在主机的 Docker socket，保存环境状态和快照。**个人容器没有 Docker socket**，使用独立 HOME 卷和私有网络。Worker 关闭 IP 转发并移除 Linux capabilities，用户网络之间仅通过经过身份验证的应用代理访问各自 Host。`MOSS_CLOUD_MAX_USERS`、`MOSS_CLOUD_CPUS`、`MOSS_CLOUD_MEMORY_MB`、`MOSS_CLOUD_PIDS` 设置数量和单容器资源上限；磁盘目前没有硬配额，按宿主容量设置用户上限并监控增长。`MOSS_CLOUD_STARTUP_TIMEOUT_SECONDS` 默认 300 秒，适应有磁盘负载的主机冷启动；可在 30–900 秒之间调整。

```bash
./webui.sh list
./webui.sh stop <environment-id>
./webui.sh upgrade <environment-id> ghcr.io/baiguidong/moss-webui:<version>
```

升级会检查空闲和运行时/schema 兼容性，在原容器内切换 Moss 程序并重启，保留 container ID、apt 安装、`/etc` 与 HOME；失败或中断时回退程序。Worker 定期检查控制端的镜像 ID，并在连续空闲后自动升级。跨机器手工升级前，在该电脑所属节点准备目标镜像。私有仓库可在节点上登录并执行 `docker pull`，离线环境执行 `docker load`。[升级条件和状态](../../docs/cloud-computer-auto-upgrade.md)

`stop.sh` 停止 Compose 服务与门户，不删除个人容器；cloud 模式下也不会自动停止全部用户电脑。`webui.sh stop` 只停止指定空闲电脑，再次登录会启动原容器。需要限制账号访问时使用认证中心账号管理。

**删除容器或节点损坏后的完整系统恢复尚未实现**；不要用 `docker rm`、`compose down -v` 或卷清理代替正常停止。HOME 卷无法独立恢复 apt 系统软件。状态卷也必须保留，否则失去归属映射。备份与灾难恢复的后续计划见 [WebUI 计划](../../ui/docs/webui-next-steps.md)。

独立构建只推送固定版本；完整 `release.yml` 复用相同验收并按稳定版本策略更新 latest。[独立单用户部署](../webui/README.md)继续保留。

### 使用已发布镜像

将 `deploy/server` 目录（包括 `.env.example` 等隐藏文件）复制到 Linux，
或按下文步骤上传并解压部署包，然后执行：

```bash
cd /tmp/moss-server
sudo env MOSS_PUBLIC_HOST=10.0.1.181 bash install.sh
```

将示例 IP 替换为服务器实际 IP 或域名，不带 `https://`。
默认安装目录为 `/data/moss-server`，默认访问地址为 `https://服务器IP/admin/`。
安装脚本启动 Server、MySQL、Nginx 和私有 Silo，自动创建 Silo 的 bucket、
受限服务账号并配置 S3 连接。初始账号为 `admin / password`，首次登录后修改密码。
默认生成自签名证书，客户端需信任证书或换成正式证书。

`install.sh` 默认使用 `.env.example` 中的发布镜像；可用 `MOSS_SERVER_IMAGE`
和 `MOSS_WEB_IMAGE` 指定版本。五个 Go 服务共用 `MOSS_SERVER_IMAGE`，各自运行在独立容器中。镜像默认运行 `server`，也支持 `server app-host`、`server app-gateway`、`worker` 和 `web-gateway`。旧版部署升级时需同时更新 Compose 文件和镜像。要部署尚未发布的源码改动，使用下面的源码构建入口。

### 在 Linux 自动编译当前源码

复制完整源码仓库，不携带 Mac 的 `node_modules`；在 Linux 重新安装依赖。
除上述部署依赖外，还需要 Node.js 22、npm、Bun 和 Docker Buildx。
以下命令在已配置这些工具的 root 环境，或具有 Docker、源码及目标目录写权限的用户环境执行：

```bash
cd /path/to/moss
bun install

MOSS_PUBLIC_HOST=10.0.1.181 \
MOSS_HTTPS_PORT=443 \
COMPOSE_PROJECT_NAME=moss-server \
MOSS_INTEGRATION_NETWORK=moss-integrations \
bash deploy/server/local.sh /data/moss-server
```

该入口自动编译 Server；个人云电脑使用 `MOSS_WEB_IMAGE` 配置的镜像，
MySQL、Nginx 和 Silo 使用各自配置的镜像，缺失时自动拉取。
后续更新源码后，在仓库重新执行同一命令即可构建并部署，保留安装目录中的配置、凭证和数据。
需要镜像代理时，设置下文的 `MOSS_SERVER_BASE_IMAGE`，
后续构建继续使用相同设置。

源码构建默认根据 Docker daemon 的架构选择 AMD64 或 ARM64。
Mac 上构建的 ARM64 镜像用于 ARM64 环境；常见的 Linux x86_64 服务器应构建 AMD64 镜像。
全新安装只需复制源码或部署包，无需复制本机测试部署的 `.env`、TLS 证书和数据库；
迁移已有数据请使用一致性备份恢复流程。

## Package and install

For a local source build on macOS Docker Desktop or Linux, run from a checkout:

```bash
bash deploy/server/local.sh "$HOME/moss-server-local"
```

This builds the Server image for the Docker daemon's architecture (ARM64 or AMD64),
extracts the normal deployment package into the separate directory, and starts
MySQL, Server, Nginx, and private Silo. The first run defaults to
`https://127.0.0.1:8443`, Compose project `moss-local`, and its own integration
network. The gateway and worker share the locally built Alpine image. Set `MOSS_WEB_IMAGE` to select the personal-computer image and gateway renderer.
Missing dependency images are pulled; the Server image is always compiled locally.
Rerun the command to rebuild and apply source changes while preserving data and
configuration. `MOSS_LOCAL_ARCH` and `MOSS_LOCAL_SERVER_IMAGE` override the build
architecture and tag. Published release installation below still targets Linux x86_64.

If Docker Hub is unavailable, select reachable base-image mirrors for the build:

```bash
MOSS_SERVER_BASE_IMAGE=docker.m.daocloud.io/library/alpine:3.22 \
bash deploy/server/local.sh "$HOME/moss-server-local"
```

Use the same overrides when rebuilding. The Server image does not include Docker
CLI. The Worker talks to its host Docker daemon to manage persistent personal
computers. Dependency image references are preserved in the installation directory.

To verify a disposable local installation through HTTPS, including a 2 GiB
multipart transfer, user isolation, Host pause/resume and checksum verification:

```bash
node server/scripts/test-deployment.mjs "$HOME/moss-server-local" --restart
```

The optional `--restart` also restarts this installation's MySQL, Silo and Server
to check persistence. This test reads bootstrap login settings from `.env`, deletes
its test files, disables its test user and writes `verification/deployment.json`.
Run it only against a test installation whose bootstrap login is still valid.
`--backup` additionally checks a stopped backup by deleting a test file and then
restoring the installation. `--rebuild` reruns `local.sh` with the current build
environment and checks that data, configuration and credentials survive. Both
options restart services. Set `MOSS_DEPLOY_TEST_MODE=host-only` to skip the repeated
2 GiB transfer when running these additional checks. Reports are saved as
`verification/backup.json` and `verification/rebuild.json`, respectively.

Build a deployment package from the repository:

```bash
cd deploy/server
./package.sh
```

Upload and install it on the target host:

```bash
scp dist/moss-server-compose-*.tar.gz* root@server:/tmp/
ssh root@server
cd /tmp
sha256sum -c moss-server-compose-*.tar.gz.sha256
tar -xzf moss-server-compose-*.tar.gz
cd moss-server
MOSS_PUBLIC_HOST=10.0.1.181 ./install.sh
```

The installer copies the deployment into `/data/moss-server`, preserves an
existing `.env`, configuration, TLS keys, and runtime data, then starts the
stack. Running `install.sh` from a newer package updates the deployment files
without deleting persistent files. When migrating a checkout that already has
`.env` or `tls/`, the installer carries them into the target if no target copy
exists.

From a repository checkout, use the same installer directly:

```bash
cd deploy/server
sudo MOSS_PUBLIC_HOST=10.0.1.181 ./install.sh
```

For images in a private registry, pass a read-only package token on every pull
unless Docker is already logged in on the host. The token is not persisted in
`.env`:

```bash
sudo env \
  MOSS_PUBLIC_HOST=10.0.1.181 \
  MOSS_REGISTRY_USERNAME='<github-user>' \
  MOSS_REGISTRY_TOKEN='<read-packages-token>' \
  ./install.sh
```

After the first login, change the default password immediately. Subsequent
starts pull the configured images and run `docker compose up`; configuration
and data remain under `MOSS_SERVER_HOME`.

If migrating from the legacy host process, stop it before the first Compose
start:

```bash
sudo systemctl disable --now moss-server.service
```

The first run creates `.env`, `/data/moss-server/server.json`, and a self-signed
certificate under `tls/`. The initial login is `admin` / `password`; change it
after signing in.

Existing `/data/moss-server/settings.json` values are preserved. The retired
`serverRuntime.dockerImage` setting is no longer used by the control plane.

## Image versions and upgrades

For an installed Compose deployment, `/data/moss-server/.env` is the only manually maintained
source for Moss image versions:

```text
MOSS_SERVER_IMAGE=ghcr.io/baiguidong/moss-server:latest
MOSS_WEB_IMAGE=ghcr.io/baiguidong/moss-webui:latest
```

The Server and WebUI images use the same release tag. The official
one-click package pins both images to its version. Use one of these commands
to update the image references in `.env`, pull them, and apply the upgrade:

```bash
sudo /data/moss-server/upgrade.sh latest
sudo /data/moss-server/upgrade.sh 1.2.3
```

Running `upgrade.sh` without an argument keeps the configured references and
pulls them again, which is useful when both already use `latest`.

The start script updates the control plane and gateway images. It never creates
a container for an Agent session.
Existing personal WebUI computers keep their installed program until an
administrator upgrades each idle environment with `webui.sh upgrade`.

Clients must trust `/data/moss-server/tls/server.crt` before connecting to the HTTPS
endpoint. To use another port or image, edit `.env` or pass an environment value
to `configure.sh` before starting.

## Storage and Agent runtime

`/data/moss-server` is bind-mounted into the Server container at the same
absolute path. It contains `server.json`, `settings.json`, the MySQL data directory,
logs, legacy archives, user profiles, and the image-owned `container-app` payload.
Server has no Docker socket and does not resume legacy tasks. Cloud computers retain
separate HOME volumes and container IDs across program upgrades. Back up both the
control-plane database and the gateway's environment registry, together with each
personal computer's system/data snapshots.

Desktop selects “此电脑 / 我的云电脑” at the application level. WebUI uses its current
personal computer and hides the mode selector. `/api/v1/hosts` supplies registration,
status and controlled commands; enterprise execution policies and usage are reported
by the Host. Chat contents and workspace files remain on that Host.

Docker image layers and Docker-managed named volumes are stored under the Docker
daemon's data root, not under `/data/moss-server`. The bundled
`deploy/docker/install.sh` uses `/data/docker` by default; Docker installed by
other means commonly uses `/var/lib/docker`. Changing the Moss application
directory alone does not move Docker-managed data.

## Operations

```bash
sudo /data/moss-server/start.sh
sudo /data/moss-server/stop.sh
sudo /data/moss-server/upgrade.sh
cd /data/moss-server && docker compose --env-file .env -f compose.yaml logs -f
```

## Public cloud storage

New Compose installations also start a private Silo service, initialize its bucket
and restricted service account, and verify S3 access. Silo publishes no host ports.
The pinned `MINIO_IMAGE` uses
`docker.1ms.run/pgsty/silo:RELEASE.2026-08-06T00-00-00Z`; its included `mc` runs
inside Silo during initialization. This image version does not track Moss upgrades.

Connection settings live in `server.json.cloudStorage`; service credentials use the
server's encrypted credential store. An existing cloud configuration, including an
explicit `enabled: false` or external S3 endpoint, is preserved. Runtime data lives
under `silo-data/`. Run `scripts/cloud-storage-init.sh` to retry initialization.
Storage initialization failures leave other Moss Server features available.

For a consistent backup, stop server writers/cleanup first, then Silo, and back up
the entire server home including MySQL data, Silo data, configuration and
`credentials/.master.key`. Restore the objects, metadata and credentials together.
For external S3 configuration, API contracts, transfer recovery and detailed backup
instructions, see `docs/cloud-storage.md` in the source repository.

## Database

New Compose installations use the bundled MySQL 8.4 service. `configure.sh`
sets `server.json` to `database.driver=mysql`; `.env` supplies `MYSQL_IMAGE`,
`MOSS_DB_NAME`, `MOSS_DB_USER`, `MOSS_DB_PASSWORD`, and `MOSS_DB_ROOT_PASSWORD`.
MySQL has no published port and joins only the internal `moss-db` network.
Server receives the application credentials; root credentials belong to MySQL.
Its data persists at `${MOSS_SERVER_HOME}/var/lib/mysql`. `stop.sh` preserves it.
Changing initialization passwords in `.env` does not change existing MySQL users;
update the database account before changing its connection environment.
Moss upgrades leave the independently pinned MySQL image version unchanged.

Check the configured connection inside the Server container:

```bash
docker compose exec server /opt/moss/app/bin/moss-server db check
```

Direct program startup defaults to SQLite at `${MOSS_SERVER_HOME}/moss-server.db`
(`~/.moss/server/moss-server.db` when the environment variable is absent).
An explicit SQLite configuration is `{"database":{"driver":"sqlite","filename":"/path/to/moss-server.db"}}`.
Database configuration errors fail startup; MySQL failures never switch to SQLite.
This release initializes fresh databases. Legacy `storage.dbPath` configuration
and legacy database schemas are not migrated.

`cloud-storage verify-target` is an offline maintenance command. Stop Server
before executing it with the same configuration and environment. It shares an
exclusive owner lock with Server, verifies objects outside a database transaction,
and accepts the target in a short transaction after verification.

## 服务端 App

初次启动时业务 App 数量为零。Go 服务 server-app-host 通过 Docker socket 管理应用容器的生命周期，server-app-gateway 核验员工调用权限后转发 MCP。管理员在市场安装应用时，宿主检查正式清单的签名所绑定的 ZIP 摘要，以固定的 Node 22 slim 镜像、非 root 用户启动一个容器。每个安装有独立网络。应用从只读 /app/server.mjs 启动，监听 8080，提供 /healthz 和 /mcp。

业务文件写入 /data，宿主位置为 `$MOSS_SERVER_HOME/var/lib/server-apps/data/<安装 ID>`。Moss Server 管理凭据、授权和审计。准备版本时旧容器继续运行，发布版本时停止旧容器、备份该安装的数据、替换容器并检查健康状况。版本切换有短暂停机。备份在同级 backups 目录。代码回滚继续使用当前数据；如有不兼容的数据迁移，需由管理员恢复切换前的备份或使用业务系统自身的备份。卸载会回收容器和专属网络，保留业务目录；重新安装会获得新的安装 ID。生产备份应包含此目录和数据库。

### 在另一台 Docker 主机增加云电脑容量

用同一版本的 Release 安装器，在控制机执行默认安装即可使用本机云电脑。在新增主机执行：

```bash
sudo bash install-moss-server.sh --role worker
```

安装器默认使用第一个 IPv4 地址。多网卡机器可指定 `MOSS_WORKER_ADDRESS`，节点名可通过 `MOSS_WORKER_ID` 指定。新增主机默认使用 `/data/moss-cloud-worker`，可用 `MOSS_WORKER_HOME` 修改。

在控制机管理后台的「工作电脑 → 云电脑 Worker 节点」点击「生成加入凭据」并复制。在已安装或离线部署好的 Worker 主机执行：

```bash
sudo docker compose -f "${MOSS_WORKER_HOME:-/data/moss-cloud-worker}/compose.yaml" exec worker moss-cloud-worker join --ticket '<一次性加入凭据>'
```

凭据包含控制端 HTTPS 地址和公开证书，15 分钟内可用于一台节点。Worker 使用安装时配置的内网地址，通过控制端的 443 登记，控制端回连 Worker 的 9443 验证身份。初始调度容量为 20，管理员可在节点列表随时调整容量和「接收新用户」。全新部署使用空的节点状态卷和快照卷。Go Worker 将本节点的环境、发行目标和快照操作日志保存到 `/state/worker.sqlite`。

控制主机默认启动独立的 cloud-worker 服务，自动登记为 local。将控制主机 .env 中的 MOSS_LOCAL_WORKER_ENABLED 设为 0 后执行 start.sh，可以只使用远程 Worker。节点归属保存在 Gateway 的持久 SQLite 卷；Gateway 和 Worker 使用 `MOSS_SERVER_IMAGE`，启动参数分别为 `web-gateway` 和 `worker`。启动脚本从 `MOSS_WEB_IMAGE` 提取 renderer 到安装目录的 `gateway-renderer/<镜像哈希>/`，以只读方式挂入 Gateway。Gateway、Worker 的状态目录及证书应与部署一起备份。Worker 离线时，已分配用户保留原归属。控制端主动探活。每个节点的本机资源上限由安装环境变量 `MOSS_CLOUD_MAX_USERS` 配置，默认 20。

离线准备使用 `bash install-moss-server.sh download --role worker --bundle ./moss-worker-offline`。在目标机的离线包目录中执行 `sudo bash install-moss-server.sh --role worker`。离线包包含同版本的两个镜像：共享的 Moss Server Alpine 镜像以 `worker` 参数运行节点服务，WebUI 用于创建个人云电脑。
