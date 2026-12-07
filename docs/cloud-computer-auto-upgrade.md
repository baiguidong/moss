# 统一 Worker 与云电脑空闲升级

正式 Compose 在控制主机默认启动 Web Gateway 和 Go Worker。网关保存用户到节点的分配，使用 mTLS 向本机和远程 Worker 转发登录、任务管理和预览。每个 Worker 在自己的 Docker Engine 上运行个人云电脑，拥有独立的环境状态和快照卷。控制主机的 Worker 只监听 Compose 网络，远程节点沿用内网 9443 和一次性加入凭据。

控制面入口为 `moss-web-gateway`，负责账号登录、用户归属、HTTP 和 WebSocket 转发以及向节点下发升级目标。Go Worker 和 Gateway 共用 服务端 Alpine 镜像 `MOSS_SERVER_IMAGE`。Worker 直接调用 Docker 并处理快照和原位升级。新节点使用空的状态卷和快照卷。个人云电脑使用 `MOSS_WEB_IMAGE`，独立单机 WebUI 继续使用 JavaScript 运行时。

## 部署和身份

安装器为本机 Worker 生成 DNS 名为 cloud-worker 的证书。网关登记该固定端点，将自己的公开客户端证书投递到本地共享卷。Worker 校验客户端证书后启动节点运行时。私钥各自保存在所属容器的身份目录。后台节点列表可以调整本机的调度容量和接收开关，与远程节点相同。

## 版本与维护

部署的 WebUI 镜像是目标来源。控制端定期向节点同步目标，节点在本机解析已导入的镜像并读取发行版本和镜像 ID。离线节点可以先导入同版镜像；缺少镜像时等待并重查。Go Worker 独立于安装脚本定时检查环境，每轮串行处理环境。新电脑使用本机校验过的目标镜像。

已停机的环境保持停机。运行中的环境等待连续空闲，打开的工作页面、终端、运行中的任务、待确认请求及快照维护都会延后升级。空闲计时在进程启动、探测失败及重新出现活动时重置。升级前在环境锁内再次检查并进入维护。长时间忙碌没有强制重启期限。

节点复用现有原位升级日志，检查架构、runtime 和数据格式，将程序复制到原容器并切换目录。只有新程序报告目标版本才算成功。容器、HOME、用户安装的软件及系统配置继续使用。回退后暂停同一目标的自动重试；不兼容的基础系统升级需单独迁移。

## 测试环境切换

新部署的本机 Worker 使用独立状态卷。本次测试环境允许重建旧本机云电脑。先核对所属安装及环境 ID，停止旧网关对这些环境的管理，再按需回收所列个人容器、网络和卷。禁止以全机 prune 或整个控制项目 down -v 代替清理。已有远程节点的配对和分配继续使用控制端状态卷。

在旧控制主机的部署目录执行以下只读命令，核对属于旧网关的个人容器。切换前用旧版 `./webui.sh stop <环境 ID>` 逐台停止这些测试电脑。切换后首次登录会在 Worker 上创建新的本机环境，旧本机快照和数据卷留在原处。

```sh
installation="$(docker compose exec -T web-gateway cat /state/installation-id)"
docker ps -a --filter "label=io.moss.installation=$installation" \
  --filter label=io.moss.role=personal-computer \
  --format '{{.ID}} {{.Names}} {{.Label "io.moss.environment"}}'
```

## 配置与操作

| 位置 | 配置或操作 | 生效方式 |
| --- | --- | --- |
| 181 的 `.env` | `MOSS_LOCAL_WORKER_ENABLED=1` | 默认自动登记本机。设为 0 后重新运行 `start.sh`，已有用户仍保留节点归属。 |
| 各 Worker 的 `.env` | `MOSS_CLOUD_UPGRADE_IDLE_SECONDS=600` | 重建 Worker 后生效，单位为秒。 |
| 控制端 | `./upgrade.sh <版本>` | 原安装流程将实际加载的 WebUI 镜像 ID 保存为 `MOSS_WEB_IMAGE_ID`。网关启动、定时同步和用户登录都会下发该 ID。 |
| 独立 Worker | `sudo bash install-moss-server.sh --role worker` | 首次切换架构时先将各 Worker 管理程序升级到支持版本同步的发行版，已配对节点沿用原身份。以后云电脑程序跟随控制端后台升级。 |
| 查看结果 | 管理后台 → 工作电脑 → 云电脑 → 查看，或在控制端运行 `./webui.sh list` | 查看当前版本、等待原因或回退后的暂停状态。 |

Go Worker 在每轮检查结束后等待一分钟再检查。节点优先使用与控制端完全相同的 Docker 镜像 ID。联网节点缺镜像时尝试从安装时配置的同一仓库拉取，失败后间隔五分钟重试。需要登录仓库时，在所属节点执行已认证的 `docker pull`。离线部署使用配套发行包或在每台节点执行 `docker load`。正式安装包使用 linux/amd64。自动更新只处理更高的三段式正式版本；相同版本、降级及基础系统不兼容时保留原程序。基础系统迁移需要另行安排。

本机 Worker 的 9443 只在 Compose 网络内监听。独立 Worker 的 9443 绑定在安装时指定的内网 IP。控制端的单机状态卷和各节点的本地数据卷分别备份，Worker 离线时其已分配用户等待原节点恢复。
