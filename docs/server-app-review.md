# 企业 Server App 验收

从本机运行下列命令检查三个入口并恢复缺失的 SSH 转发。服务部署在 181 的独立 Compose 项目 moss-server-app-demo，重启策略为 unless-stopped。

```sh
./examples/server-app-finance/open-review.sh
```

| 入口 | 账号 | 验收操作 |
|---|---|---|
| [管理后台](http://127.0.0.1:43241/admin/server-apps) | demo-admin | 查看财务智能体、企业知识库的发行版本、实例、授权范围和最近审计。 |
| [员工甲](http://127.0.0.1:43248) | demo-member-a | 新会话选择“企业知识库”，输入“检索知识库制度”。结果包含“五个工作日”和 dataset-a 的引用。 |
| [员工乙](http://127.0.0.1:43249) | demo-member-b | 同样的问题返回“采购申请需要填写项目编号”和 dataset-b 的引用。 |

两个本机回环端口共享同名浏览器 Cookie。**甲用普通窗口，乙用无痕窗口或另一个浏览器配置文件**，即可同时对照两个账号。仅有一个账号时可以退出后再切换。当前测试机的登录密码保存在用户目录 `~/.local/state/moss-server-app-review/logins.json`。在 macOS 终端执行下列命令可复制对应密码。

```sh
jq -rj '."demo-member-a"' ~/.local/state/moss-server-app-review/logins.json | pbcopy
```

1. **员工对话**。在新会话的“添加内容 → App”中选择“财务智能体 Demo”并确定。输入“查询我的报销”。甲、乙各得到自己的 DEMO 单号，金额为 128 CNY，状态为“已审核，待打款”。页面如请求工具确认，按页面提示允许本次读取。员工无需安装业务 App。
2. **管理与发布**。进入“已安装 → 财务智能体 Demo → 版本”，选择 2.0.0 并点击“准备版本”，此时员工目录仍为 v1。核对新增的 expense_policy 与报销制度 Skill，再点击“发布此版本”。从员工会话移除旧选择并重新勾选，输入“查询报销制度”。需要恢复时点击“准备回滚至 1.0.0”，再发布。原企业 Key 和授权范围随实例保留。
3. **模板和 Skill**。在已经选择财务 App 的会话中输入斜杠，选择描述含 explain_expense 的模板。宿主通过 prompts/get 取回模板。脚本模型的手工验收页展示工具结果；桌面与网页自动化用例另覆盖按需读取远端 Skill 正文。
4. **撤权与审计**。在实例详情的“设置”中调整“使用范围”，仅选员工甲并保存。乙的下一次调用应失败。刷新目录后乙看不到该实例。恢复为全员，再查看最近审计中的员工 ID、操作和结果。知识库内部数据集权限还会在读取每个引用时复核。

5. **工具权限**。进入已安装应用的“工具权限”，为每个 MCP 工具选择“继承应用使用范围”或指定员工、直属部门、角色。选中任一授权对象即可匹配，应用自身的范围同时有效。可在发布升级前设置新工具的权限。已有会话下次调用就会使用最新授权。被拒绝的员工会收到向企业管理员申请该工具的提示，管理员可在审计记录按工具和员工查询最近的拒绝。

## 安装与卸载应用

首次使用时，在“应用市场”打开应用，点击“安装应用”。名称沿用市场里的应用名，运行位置为 Moss Server。在“设置”保存企业 Key，确认使用范围后发布。已安装的应用会显示当前版本，可直接管理或查看更新。

若不同部门需要分别配置 Key 或访问范围，可展开“添加独立配置”，填写部门等业务名称。页面会预览员工看到的完整应用名。

从“已安装”打开已发布的实例，可在“应用信息”测试 MCP 连接，点击 Skill 或提示模板读取正文。预览使用当前管理员自己的员工身份和使用范围。可在“版本”核对能力差异、发布或取消变更、查看最近 100 次安装及版本切换。验收完成后停用实例，在“管理 → 卸载应用”核对名称并确认。卸载会清除该实例的凭据及授权，审计页保留其操作记录。

## 验收时的数据与服务

181 的 Moss Server 从 [moss-apps 的正式索引](https://baiguidong.github.io/moss-apps/v1/server-apps.json) 读取服务端应用，并使用内置的 Moss 发布公钥验签。

登录、数据库、Go 网关、MCP、财务 HTTP 服务、知识检索和审计均在 181 运行。两个网页的模型是验收用脚本，根据实际工具响应生成回复。报销记录与两份制度为测试数据。第三方 MCP 客户端可通过标准协议使用工具、模板和资源，目前先经 Moss 员工登录接口取得会话绑定。外部 RAGFlow、真实财务接口、付款及真实模型质量属于独立业务联调。

```sh
node examples/server-app-finance/verify-review.mjs /tmp/moss-server-app-demo-bgd/demo-accounts.json
node examples/server-app-knowledge/verify.mjs /tmp/moss-server-app-demo-bgd/demo-accounts.json
```

第一条验证 181 上两个员工 Web Host 的四次真实会话。第二条验证已取到的引用在撤权后立即失效，并恢复演示数据集授权。市场故障、旧版本兼容、权限收窄、控制面重启、MySQL 和本机 Electron 的复跑步骤见[实施和测试记录](server-app-demo-implementation.md)。

## 维护专用验收环境

181 上目录为 `/data/moss-server-app-demo`。在该目录查看或重新启动全部服务：

```sh
docker compose --env-file .env --env-file review.env -f compose.yaml -f compose.review.yaml ps
docker compose --env-file .env --env-file review.env -f compose.yaml -f compose.review.yaml up -d
```

员工容器使用本地标签 moss-server-app-review-web:local，镜像基于 181 上已有的 moss-webui:0.1.51，包含本轮客户端源码、运行时和渲染产物。每位员工有独立的宿主目录和浏览器登录态。review-model 只在专用 Compose 网络监听。部署账号和企业凭据保存在各自测试环境的私有文件中。
