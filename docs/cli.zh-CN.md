# OpenDock CLI

[English](cli.md)

`opendock` 让你在命令行里完成 OpenDock 后台的所有管理工作：插件和覆盖设置、复审队列、插件提交和分类申请、Jev、数据刷新、操作记录和统计设置。它是为脚本和 AI Agent 设计的：输出是 JSON，出错时也是 JSON 加退出码，`opendock commands` 会列出全部命令。

代码在 [`packages/cli`](../packages/cli)。需要 Node 22 或更新版本，没有任何依赖。

## 准备

1. 在后台打开 **设置 → API 密钥**，生成一个密钥。密钥只显示一次，持有它能做管理员能做的所有事，只有密钥、登录会话和密码管理除外。不再需要时在同一页面撤销。
2. 从 npm 安装 CLI（[`opendock-cli`](https://www.npmjs.com/package/opendock-cli)）并登录：

   ```bash
   npm install -g opendock-cli
   opendock login --url https://www.opendock.net --key odk_…
   ```

   不想安装的话可以用 `npx opendock-cli …`；在本仓库目录里也可以运行 `node packages/cli/bin/opendock.mjs …`（或 `pnpm opendock …`）。

`login` 会先验证密钥，再把站点地址和密钥保存到 `~/.config/opendock/config.json`（权限 0600）。也可以设置 `OPENDOCK_URL` 和 `OPENDOCK_API_KEY` 环境变量，或者在每条命令后面加 `--url`、`--key`。优先级：命令行参数 > 环境变量 > 配置文件。保存的密钥只会发给保存时的那个站点；命令指向别的站点时，要用 `--key` 或 `OPENDOCK_API_KEY` 给出那个站点的密钥。

用密钥做的所有操作都会记入操作记录，记在生成这个密钥的管理员名下。

## 输出和退出码

| 退出码 | 含义 | 输出 |
|---|---|---|
| 0 | 成功 | stdout 输出 JSON（加 `--pretty` 会缩进）；接口没有返回内容时输出 `{"ok":true}` |
| 1 | 用法错误（命令或参数不存在、少了参数） | stderr 输出 `{"error": "…"}`，没有发出请求 |
| 2 | 站点拒绝了请求（4xx：插件不存在、已经处理过、密钥无效等） | stderr 输出 `{"error": "…", "status": 404}` |
| 3 | 连不上站点或站点出错（5xx） | stderr 输出 `{"error": "…"}` |

## 命令

`opendock help <命令>` 查看某个命令的参数，`opendock commands` 以 JSON 列出全部命令。参数取值 `<true|false|null>` 中，`null` 表示交还给数据（或交给 Jev）决定；文本参数传 `null` 表示清空。

### 概览

| 命令 | 作用 |
|---|---|
| `whoami` | 这个密钥代表的管理员账号 |
| `overview` | 总数、健康度、分类、热门插件、安装量 |
| `categories` | 分类 id、名称和插件数 |
| `installs [--days 7\|30\|90]` | OpenCode 插件管理器上报的安装量 |
| `updates [--force]` | 当前运行的版本和最新发布的版本 |
| `audit [--action --q --page --page-size]` | 操作记录，最新的在前 |

### 插件

| 命令 | 作用 |
|---|---|
| `plugins list [--q --category --health --compat --source --sort --featured --blocked --overridden --page --page-size]` | 搜索所有包，包括已隐藏的 |
| `plugins set <包名> [--category --featured --blocked --is-plugin --title --description-zh --note]` | 覆盖站点上显示的内容，只改传了的参数 |
| `plugins reset <包名>` | 删除这个包的所有覆盖设置 |
| `plugins bulk <操作> <包名>…` | 一次对最多 500 个包执行：`feature`、`unfeature`、`block`、`unblock`、`category`（配合 `--category`）、`reset`、`confirm-plugin`、`exclude-plugin` |

### 复审

Jev 的三个队列：**plugins**（Jev 判断不了是不是 OpenCode 插件，决定之前仍会显示）、**categories**（Jev 对分类拿不准）、**excluded**（Jev 判断为不是插件、已经隐藏）。

| 命令 | 作用 |
|---|---|
| `review counts` | 各队列待处理的数量 |
| `review list <plugins\|categories\|excluded> [--q --page --page-size]` | 取某个队列的一页，按下载量从高到低，附带 Jev 的概率 |
| `review confirm <包名>…` | 这些是 OpenCode 插件：保持显示（或恢复显示） |
| `review exclude <包名>…` | 这些不是插件：隐藏 |
| `review category <包名> <分类>` | 确定插件的分类（保持原分类也算处理完） |
| `submissions list` / `submissions accept <id> [--category]` / `submissions reject <id>` | 作者提交的插件 |
| `requests list` / `requests accept <id>` / `requests reject <id>` | 作者的分类修改申请 |
| `reports list` / `reports resolve <id> [--note]` / `reports dismiss <id> [--note]` | 站点上提交的数据错误报告；先修正数据（`plugins set`，或等下一次刷新），再标记已处理 |

### Jev

| 命令 | 作用 |
|---|---|
| `jev status` | 设置、覆盖率、队列和当前运行状态 |
| `jev run [--all]` | 给新增和有变化的包分类（`--all`：全部重新分类） |
| `jev cancel` | 停止正在进行的分类 |
| `jev settings show` | 接口地址、模型、并发数、阈值 |
| `jev settings set [--api-key --endpoint --model --concurrency --category-threshold --plugin-no-threshold --plugin-yes-threshold]` | 修改这些设置 |
| `jev log [--kind --outcome --run --q --page --page-size]` / `jev log-entry <id>` | Jev 每次被问了什么、怎么回答的 |

### 数据刷新

| 命令 | 作用 |
|---|---|
| `refresh status` | 最近一次运行、它的日志、历史记录、定时设置和流水线各步骤的状态 |
| `refresh run [--refresh-only]` / `refresh cancel` | 立即运行流水线（先刷新，约 20 分钟，再跑 Jev 并重试失败的一轮，最后补齐翻译）/ 停止正在进行的步骤；刷新成功之前线上数据不变 |
| `refresh run-log <id>` | 某一次运行及其日志 |
| `refresh settings show` | 定时、翻译、GitHub token 状态 |
| `refresh settings set [--enabled --hour --minute --translate --auto-jev --auto-translate --github-token]` | 修改这些设置（时间是 UTC）；`--auto-jev`、`--auto-translate` 控制流水线后面的步骤是否运行 |

### 描述翻译

| 命令 | 作用 |
|---|---|
| `translations status` | 每种语言已有多少条译文，以及当前或上一次运行的情况 |
| `translations run [--only ja,de]` | 立即补齐所有缺少的翻译（每日刷新每种语言最多翻 500 条） |
| `translations cancel` | 停止；已经翻好的会保留 |

### 统计

| 命令 | 作用 |
|---|---|
| `analytics show` | Umami 设置 |
| `analytics set [--snippet \| --script-url --website-id] [--domains]` | 用跟踪代码或字段设置 Umami；传空值表示关闭 |

### CLI 自身

| 命令 | 作用 |
|---|---|
| `version`（或 `--version`） | 当前 CLI 的版本，以及 npm 上的最新版本（`updateAvailable`） |
| `upgrade [--check]` | 用 `npm install -g` 升级到最新版（`--check`：只检查，不升级） |

CLI 的版本号跟着站点走：OpenDock 每发布一个版本，都会以同样的版本号发布 `opendock-cli`。`opendock updates` 查的是站点：比较服务器上运行的版本和 OpenDock 最新发布的版本。

### 其他

`opendock api <方法> <路径> [--data '<json>'] [--query 'a=1&b=2']` 可以向后台接口发送任意请求，例如 `opendock api GET /api/admin/overview`。

## 示例

```bash
# 看看有什么要处理
opendock review counts
opendock refresh status --pretty

# 处理待判断的包
opendock review list plugins --page-size 20
opendock review confirm @scope/real-plugin another-plugin
opendock review exclude some-cli-tool

# 确定分类
opendock review list categories --page-size 20
opendock review category @cortexkit/magic-context memory

# 修改某个插件
opendock plugins set @scope/pkg --category tools --title "Better name"
opendock plugins reset @scope/pkg
```

## 给 Agent 的建议

- 先运行 `opendock commands`，了解所有命令和参数。
- 判断一个包是不是 OpenCode 插件之前，先看它的描述、npm 页面和源码仓库（列表输出里的 `npmUrl`、`repoUrl`）。OpenCode 插件是由 OpenCode 自己加载的（写在 `opencode.json` 的 `plugin` 里，或者导出了 OpenCode 的钩子或工具）；只是提到 OpenCode 的命令行工具、MCP 服务器或普通库，不算插件。
- 拿不准就留在队列里，管理员会在后台看到。
- 决定会立即在公开站点上生效，`plugins reset` 可以撤销覆盖设置。
- `refresh run` 和 `jev run --all` 耗时长，还会调用外部服务，只在被要求时运行，不要循环执行。
- 不要把密钥写进提示词、日志或代码仓库。
