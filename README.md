# Moss

Moss 是一个让 AI 在你的工作区里处理任务的桌面应用，也可以部署成团队共用的服务。你可以打开一个项目，让 Agent 阅读文件、修改代码、运行命令，再在同一个窗口里查看结果、预览文档或比较改动。工作区可以在自己的电脑上，也可以在团队提供的个人 Linux 云电脑上。

[下载桌面客户端](https://github.com/baiguidong/moss/releases/latest) · [第一次使用](#第一次使用) · [团队一键部署](#团队一键部署) · [部署架构](#部署架构) · [参与开发](#参与开发)

## 用 Moss 做什么

**处理一个项目里的文件。** 比如把几份会议记录放进同一个工作区，请 Moss 整理待办事项，并把每项待办链接回原始记录。生成的 Markdown 文件直接保存在工作区，可以打开预览、继续修改，或连同原始材料一起交给同事。文件预览支持文本、代码、图片、PDF、Word、Excel 和 PowerPoint。

**在代码旁边使用 Agent。** 打开代码仓库后，可以让 Moss 梳理一个功能的调用关系，或修复问题并运行项目已有的测试。桌面端可以在对话中查看工具执行过程，打开终端复核结果，也可以通过工作区版本历史比较和恢复文件。偏好终端的开发者可以从同一个项目目录启动 Moss CLI。

**让重复任务使用同一套工具和步骤。** Skill 为 Agent 提供可复用的操作说明，App 则可以提供具体的业务工具。你可以按需从应用市场安装 App，再在对话中使用它提供的能力。定时任务适合在指定电脑上重复执行同一项工作，例如定期整理项目进展。企业管理员可以为成员授权使用企业 App。[官方 App 目录](https://github.com/baiguidong/moss-apps)

**从另一台设备继续云端工作。** 团队账号拥有自己的云电脑。用桌面端的「我的云电脑」或浏览器登录同一账号，就能回到这台电脑上的项目、文件和已安装的软件。「此电脑」使用的是当前设备的本地工作区。

## 第一次使用

1. **选择工作电脑。** 在 macOS Apple Silicon 或 Windows x64 上下载 Moss Desktop，选择「此电脑」。如果团队已经部署 Moss，也可以直接在浏览器打开团队的 HTTPS 地址，登录个人云电脑。[桌面安装包](https://github.com/baiguidong/moss/releases/latest)
2. **连接模型。** 个人使用时，在设置中填入模型服务地址、API Key 和模型名称。团队管理员启用企业模型后，成员登录企业账号即可按组织策略使用模型。
3. **从一个小任务开始。** 选择包含几份文档或代码的工作目录，新建会话，试试下面的请求。完成后打开生成的文件，检查其中的路径和内容，再在原会话里提出修改。

> 请阅读这个目录，写一份「项目导读.md」。说明项目解决什么问题、从哪个文件开始读，以及你是根据哪些文件得出这些结论的。

## 团队一键部署

一台 Docker 主机就可以提供登录、管理后台和个人云电脑。在联网的 **Linux x86_64** 服务器上执行：

```bash
curl -fL --retry 3 -o install-moss-server.sh https://github.com/baiguidong/moss/releases/latest/download/install-moss-server.sh && sudo bash install-moss-server.sh
```

全新 Ubuntu Server 可由安装器补齐 Docker 和 Compose。按提示填写成员和计算节点都能访问的 IP 或域名，设置管理员密码。默认目录为 `/data/moss-server`。使用默认自签名证书时，客户端需要信任该目录中的 `tls/server.crt`。

| 安装后打开 | 用途 |
| --- | --- |
| `https://服务器地址/admin/` | 管理员配置成员、模型、企业 App 和工作电脑 |
| `https://服务器地址/` | 成员首次登录时创建云电脑，之后登录复用原环境 |
| `https://服务器地址/readyz` | 检查控制服务是否就绪，正常时返回 `"ready":true` |

安装命令获取最新稳定版。本文的功能与节点接入流程以当前主分支为准，固定版本的操作说明随对应 Release 提供。[发行版本](https://github.com/baiguidong/moss/releases) · [端口、配置与升级手册](deploy/server/README.md)

## 部署架构

桌面端在「此电脑」模式下直接运行本地 Agent。下图展示团队模式，以 `181` 为控制主机、`180` 为可选 Worker。每个主机框中列出容器、主要进程和监听端口。

![Moss 团队部署。181 运行 HTTPS 入口、控制服务、Web Gateway、本机云电脑、企业 App 与基础设施。180 通过内网 9443 提供更多云电脑。](docs/images/deployment.svg)

- **用户请求**经 Nginx 的 HTTPS 入口进入。Moss Server 负责身份、授权和管理 API。Web Gateway 把浏览器会话转到该用户所属的云电脑。模型请求通过 New API 路由。
- **云电脑**按用户分配。控制主机默认自带 Go Worker。Web Gateway 通过双向 TLS 将请求发给所属 Worker，本机与跨机使用同一套协议。每个 Worker 只操作自己主机上的 Docker。网关的 SQLite 卷保存节点和用户归属，个人文件保存在所属节点。新增节点能承接新用户，已有用户继续使用原环境。
- **企业 App** 由 Go App Host 安装和管理，Go App Gateway 校验授权并转发工具调用。默认部署包含 MySQL、Silo 对象存储和 Redis。[企业 App 架构](docs/server-app-platform-architecture.md) · [云存储](docs/cloud-storage.md)

控制端部署时记录 WebUI 镜像 ID。各 Worker 后台检查版本，等用户断开、任务结束并连续空闲后，在原容器中更新程序。管理后台的电脑详情显示升级状态。默认空闲窗口为 10 分钟。[升级方案与配置](docs/cloud-computer-auto-upgrade.md)

### 加入 Worker

在新主机使用与控制端配套的安装脚本。已装好相应版本 Worker 的主机可以直接执行接入步骤。

```bash
sudo bash install-moss-server.sh --role worker
```

在控制端「工作电脑 → 云电脑 Worker 节点」点击「生成加入凭据」，将凭据复制到 Worker 主机执行：

```bash
sudo docker compose -f "${MOSS_WORKER_HOME:-/data/moss-cloud-worker}/compose.yaml" exec worker moss-cloud-worker join --ticket '<控制端生成的一次性凭据>'
```

凭据包含控制端地址和公开证书，有效期 15 分钟，可供一台节点加入。Worker 访问控制端 HTTPS 入口，控制端通过内网 `9443` 回连 Worker。成功后终端显示 `已接入 https://控制端地址`。刷新节点列表即可查看在线状态、调整容量或暂停接收新用户。

### 离线部署

在能访问 GitHub、镜像仓库和 Ubuntu 软件源的准备机上运行 Docker Engine 与 Compose。按目标 Ubuntu 版本准备对应角色的包，例如：

```bash
bash install-moss-server.sh download --ubuntu-version 24.04 --bundle ./moss-offline
bash install-moss-server.sh download --role worker --ubuntu-version 24.04 --bundle ./moss-worker-offline
```

将对应的整个目录复制到目标主机。在控制主机包目录执行 `sudo bash install-moss-server.sh`，在 Worker 包目录执行 `sudo bash install-moss-server.sh --role worker`。装好的 Worker 通过内网使用同一套加入凭据流程。[完整离线安装说明](deploy/server/README.md#完全离线安装)

## 参与开发

仓库包含 Agent 运行时与 CLI（`src/`）、桌面与 WebUI（`ui/`）、管理后台（`admin/`）、控制平面（`server/`）、云电脑调度（`cloud/`）和 Go 服务（`services/`）。远程连接协议位于 `packages/direct-connect-protocol/`。

使用 Node.js 22.22.2、Bun 1.3.10 和 ripgrep，在仓库根目录安装依赖并构建：

```bash
bun install --frozen-lockfile
bun install --frozen-lockfile --cwd admin
bun install --frozen-lockfile --cwd ui
bun run build:node
```

| 操作 | 命令 |
| --- | --- |
| 启动 CLI | `node bin/cli.js` |
| 启动桌面开发环境 | `bun run --cwd ui dev` |
| 核心、控制平面与界面测试 | `bun run test`、`bun run --cwd server test`、`bun run --cwd ui test` |
| Worker 与云电脑网关测试 | `go -C services/cloud-worker test -race ./...`、`node --test cloud/tests/*.test.mjs` |

[开发与贡献约定](AGENTS.md) · [Server API](server/API.md) · [部署目录](deploy/README.md) · [独立单用户 WebUI](deploy/webui/README.md)
