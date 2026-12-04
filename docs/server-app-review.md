# 在 181 验收企业应用

管理后台为 <https://10.0.1.181/admin/server-apps>，员工 WebUI 为 <https://10.0.1.181/>。桌面端在企业连接中登录同一服务器。生产 Compose 项目在 `/data/moss-server`。

1. 管理员打开“应用市场”，选择“世界时钟”。验收跨版本升级时先安装 1.0.0。市场从 [moss-apps 的签名索引](https://baiguidong.github.io/moss-apps/v1/server-apps.json) 获取当前可安装版本。初始已安装列表为空。
2. 安装后，在设置中配置凭据并发布。世界时钟只在容器内计算时间，可用任意随机测试 Key。企业应用的真实 Key 由管理员设置。
3. 员工新建会话，从“添加内容 → App”选择世界时钟，查询上海的当前时间。管理员可在审计中核对员工、工具名和结果。“工具权限”可对单个工具指定员工、直属部门或角色。收紧权限后，同一会话再次调用时应出现申请权限的提示。
4. 在“版本”中选择升级至 1.1.0，原版继续提供服务。发布会短暂停止该应用，备份数据并切换运行版本。员工重新选择应用后可调用新版。需要回退时展开历史版本，选择回滚目标后确认发布。
5. 管理员卸载后，员工目录移除应用，宿主删除应用容器和专网。应用独享的业务目录与备份保存在服务器。再次安装会得到新的安装 ID。程序升级或显式回滚沿用该安装的业务目录，业务格式迁移应由应用作者处理。

在 181 查看容器和本地数据时执行以下命令。发布过的历史财务与知识库测试样例只用于协议回归。

```sh
cd /data/moss-server
docker compose ps server server-app-host server-app-gateway
docker ps -a --filter label=com.moss.server-app.owner=moss-server
ls var/lib/server-apps
```

## 为不同部门配置密钥

应用作者可以在签名发行清单的每个版本中声明 `credentialFields`。管理后台用 `label` 作为输入框名称，发布前检查必填项。新增或修改字段时请发布新的版本号。

```json
"credentialFields": [
  { "key": "EXPENSE_API_KEY", "label": "报销平台 API Key" },
  { "key": "REPORT_TOKEN", "label": "报表服务 Token", "required": false }
]
```

管理员在“已安装”中打开应用，进入“独立配置”，点击“新建独立配置”，选择使用部门，再进入设置填写密钥。每个实例独立加密保存，管理员可以单独替换某一项。网关只向当前实例的 MCP 地址传递已发布版本声明的字段。例如 Node HTTP 服务使用 `req.headers['x-moss-credential-expense-api-key']` 读取上面的必填项。字段名支持大写英文字母、数字和下划线，HTTP 请求头中下划线转换为连字符。未声明字段的既有应用继续沿用原有企业 Key 或免密模式。

## 本机 ZIP 安装

在“已安装”点击“添加应用”并选择 ZIP，上传上限为 10 MiB。自包含安装包的根目录放置打包后的 Node 入口 `server.mjs` 和 `release.json`。清单使用服务端应用的发行字段，包括 `id`、`version`、`executionTarget: "server"`、`displayName` 和 Node MCP 适配器。工具、模板和 Skill 可按需声明。市场发布的单文件 ZIP 使用文件摘要匹配已验签的市场清单。同一应用再次导入不同版本时，默认配置会生成待发布版本。
