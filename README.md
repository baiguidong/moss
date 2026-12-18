<p align="center"><img src="ui/build/icon.svg" width="84" alt=""></p>
<h1 align="center">Moss AI 工作台</h1>
<p align="center">在自己的电脑或团队云电脑上，让 AI 处理文件、操作网页、编写代码。</p>
<p align="center">
  <a href="https://github.com/baiguidong/moss/releases/latest">下载桌面端</a> ·
  <a href="#第一次使用">快速入门</a> ·
  <a href="#应用市场">应用市场</a> ·
  <a href="deploy/webui/README.md">WebUI 与手机端</a> ·
  <a href="#团队一键部署">企业部署</a> ·
  <a href="#参与开发">参与开发</a>
</p>

![Moss 读取咖啡店流水，在会话中对比品类增长，在右侧展示经营看板](docs/images/moss-weekly.webp)

## 用 Moss 做什么

**从门店流水到备货建议。** 把两周的流水放进项目，问 Moss 哪类产品带动了增长。上图使用模拟数据，左边是品类对比表和备货建议，右边可以直接预览经营看板。

**从上新想法到活动页。** 在同一个项目里继续交代下一步。Moss 可以写出独立网页，预览后还能继续调整文案和交互。

> 帮春山咖啡做一张橙香拿铁的周末上新活动页。用复古海报风格，顾客可以点选冰饮或热饮。再写两版适合发朋友圈的短文案。

![Moss 在对话中生成两版文案，并在右侧预览橙香拿铁活动页](docs/images/moss-campaign.webp)

## 第一次使用

1. **选一台工作电脑。** 在 [Releases](https://github.com/baiguidong/moss/releases/latest) 下载桌面端，打开后选择「此电脑」。团队成员也可以使用管理员提供的 WebUI 地址登录云电脑。
2. **连接模型。** 个人使用时，在设置中填写模型服务地址、API Key 和模型名称。企业账号可使用管理员已授权的模型。
3. **打开工作目录，发出第一条指令。** 选择一个包含文档或代码的目录，新建会话。你可以从下面的任务开始，完成后在右侧预览文件或比较改动。

| 使用环境 | 选择哪个安装包 |
| --- | --- |
| macOS，Apple 芯片 | 文件名以 `arm64.dmg` 结尾 |
| Windows x64 | `Moss-Setup` 为安装版，`Moss-Portable` 为便携版 |
| 手机或电脑浏览器 | 用团队地址登录 [WebUI](deploy/webui/README.md)，无需桌面安装包 |

| 想做的事 | 试着这样吩咐 Moss |
| --- | --- |
| 整理会议记录 | 把本周会议记录整理成 Word 周报，列出负责人、截止日期和待确认事项，附上每项的来源。 |
| 了解代码仓库 | 写一份「项目导读.md」，说明项目的用途、入口文件和主要调用关系。 |
| 修复问题 | 找出刷新页面后登录状态丢失的原因。修复后运行相关测试，列出改动过的文件。 |

## 应用市场

打开桌面端的「插件 → 应用 → 应用市场」，搜索并安装需要的应用。需要授权的工具会提示你完成相应配置。

![Moss 应用市场，可按沟通协作、文档与知识、开发工具等分类查找应用](docs/images/moss-market.webp)

| 场景 | 应用与用法 |
| --- | --- |
| 文档与数据 | 用表格、演示文稿、文档创作或 PDF 创作处理工作区资料，在会话内预览结果。 |
| 消息渠道 | 连接微信、QQ、飞书、钉钉或企业微信，在聊天中交代任务。 |
| 编程 | 在当前项目里使用 Claude Code、Codex 或 OpenCode。 |
| 电脑与网页 | 授权电脑操控或网页操控，完成点击、输入和资料整理。 |
| 重复任务 | 把操作说明保存为技能，用工作流组织步骤，设置定时任务。 |

企业管理员可以统一安装和授权企业应用。开发者可以查阅 [官方 App 源码](https://github.com/baiguidong/moss-apps) 和 [企业 App 架构](docs/server-app-platform-architecture.md)。

## WebUI 与手机端

<p align="center">
  <img src="docs/images/moss-webui.webp" width="77%" alt="浏览器中的销售汇报任务与演示文稿">
  <img src="docs/images/moss-mobile.webp" width="20%" alt="手机端会话列表">
</p>

- **访问云电脑**　用桌面端的「我的云电脑」或手机浏览器登录同一团队账号，继续使用个人 Linux 云电脑上的项目、会话和软件。
- **访问本机**　通过 FRP 应用配置内网穿透，保持电脑在线并运行 Moss，即可从浏览器访问本机工作区。本地文件与云电脑文件分别保存。

[WebUI 使用与部署](deploy/webui/README.md) · [服务端部署手册](deploy/server/README.md) · [部署架构](#部署架构)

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
