# opencode-idea

把当前项目接入 IntelliJ IDEA 的 MCP Server，让 OpenCode 在项目内优先使用 IDE 工具；同时提供远程执行 / 文件同步 / 远程部署。

> 只支持 **OpenCode V2** + **IntelliJ IDEA 2026.3+**，并需要安装配套插件
> [`idea-mcp-enhance`](https://github.com/syllr/idea-mcp-enhance)（当前 0.1.16 的
> `sinceBuild` 是 263，2026.2 装不上）。

## 它做什么

- **接入 IDE**：把当前项目注册成一个 MCP server（固定名 `ide`），开启 Code Mode —— 模型通过 `execute` 里的 `tools.ide.<tool>` 调用
- **远程能力**：`remote_shell` / `tools.ide.upload_deployment` / `download_deployment` / `remote_list_servers`
- **部署**：通过 IDE 的 `docker-deploy` run configuration 部署 Compose 项目 / 镜像
- **工具治理**：合并工具引导、隐藏不需要的 IDE 工具、接管少数参数和描述

## 安装

```bash
opencode plugin add opencode-idea
```

等价配置（V2 使用 `plugins`）：

```jsonc
{
  "plugins": ["opencode-idea"],
}
```

### 本地开发

V2 解析目录插件时找 `<dir>/index.*`（仓库根的 `index.js` 负责转发到 `src/index.js`）。把全局配置指向仓库目录即可：

```jsonc
{
  "plugins": ["/Users/yutao/IdeaProjects/opencode-idea"],
}
```

本地目录会被**递归监听**：改插件源码会触发 OpenCode 热加载。正常使用请装 npm 包；开发时再临时指向源码目录。

### 前置条件

- IDEA 2026.3+，开启 **MCP Server**（Streamable HTTP `/stream`）和 **Brave Mode**
- 安装 `idea-mcp-enhance`；部署那组能力还要求 Ultimate
- 只实现了 macOS 的 `open -a` 自动拉起；其他平台需手动打开 IDE 和项目

## 命令

| 命令 | 作用 |
| --- | --- |
| `/open-in-ide` | 接入当前项目：探测、必要时打开项目、注册 IDE MCP |
| `/delete-in-ide` | 注销 IDE MCP 并删除本项目的接入标记 |
| `/remote-shell` | 提示词命令：引导用 `remote_shell`，不拼 ssh/scp |
| `/remote-files` | 提示词命令：只做文件上传 / 下载 |
| `/docker-deploy` | 提示词命令：引导用 `tools.ide.run_docker` 部署（需已接入 IDE） |
| `/run-service` | 提示词命令：运行 service（`tools.ide.run_service`） |
| `/run-job` | 提示词命令：运行 job（`tools.ide.run_job`，带 runID 续等） |
| `/run-service-manager` | service 配置的增 / 删 / 改（加载 `run-config-manager`） |
| `/run-job-manager` | job 配置的增 / 删 / 改（加载 `run-config-manager`） |
| `/run-docker-manager` | docker 配置的增 / 删 / 改（加载 `run-config-manager`） |
| `/workflow` | 列出 / 执行 `workflow-*` skill |
| `/workflow-manager` | 增 / 删 / 改 `workflow-*` skill |

### `/open-in-ide` 的判定

- 从 `64342` 起扫描 `64342–64361`（IDE 端口可漂移/自配），用 `get_project_env` 比较项目路径
- **`ok`**：项目已打开 → 直接注册
- **`busy`**：端口在、但索引/忙导致没答完 → **只按 1/2/4 秒退避重试，绝不拉起 IDE**
- **`no-project`**：IDE 在、项目没开 → 显式命令前台 `open -a`；自动自愈用 `open -g`（不置前）
- **`down`**：TCP 连不上 → 允许拉起；自动路径用 `open -g`，实际拉起最多 3 次，之后只探测
- 插件侧按项目复用**一条** MCP session：探测和 env 刷新不再每次 initialize + DELETE（每次新建会话会让 IDEA 重注册全部工具并逐条广播 `ToolListChanged`）；空闲 5 分钟、删配置或插件卸载时关闭

`prompt` 钩子里的探测最多等 6 秒；后台探测 / 显式命令的探测预算 25 秒，拉起 IDE 后再另等最多 60 秒。初始化 5 秒，`get_project_env` 单次 15 秒。

### 结果反馈

- 成功类（`connected` / `deleted` / `synced`）走 `session.synthetic`：只入会话、不调度模型
- 失败或需要用户动手的（`mcp-unavailable` / `env-unready` / `sync-partial`）走 user 消息，立刻上屏

## 远程配置：`hosts.json`

deployment 的**唯一事实源**是项目里的 `.opencode/remote-shell/hosts.json`；IDE 的 Deployment 面板是它的投影。

### 三层来源

| 层 | 位置 | 用途 |
| --- | --- | --- |
| IDE | SSH Configurations | 连接信息与凭据；同名时优先 |
| 项目 | `<项目>/.opencode/remote-shell/hosts.json` | deployment 来源；`localPath` **必须相对项目根** |
| 全局 | `~/.config/remote-shell/hosts.json` | 跨项目服务器；`localPath` **必须绝对** |

- 项目级 `localPath` 用相对项目根的 `/` 路径（`apps/agent-server`）；绝对路径、`~`、`..`、`\` 一律报错
- `deployPath` 是远端绝对路径，必须 `/` 开头：POSIX 写 `/srv/app`，Windows 写 `/C:/app`
  （`C:/app`、`C:\app` 会自动归一成 `/C:/app`）；不能是根目录，不能含 `..`，不支持 UNC
- `exclude` 只支持路径前缀或精确文件；deployment 名全局唯一；`authType` 可省略
- Docker 部署用的是 IDE 里配置的 Docker server，与 `hosts.json` 的 server 名无关（可以同名，但不要互相推断）
- `shell` 选远端命令方言：不写或写 `posix` 就是 POSIX shell；Windows 机器写 `powershell`，
  目录包装改用 `Set-Location -LiteralPath`，输出按 UTF-8 解码（PS 5.1 默认吐系统代码页）
- 三层合并口径、重名冲突、哪些条目推 IDE：见 `remote-file-manager` skill

### hosts.json 与 IDE 的自动同步

接入 IDE 后，插件每 10s 取一次 `get_project_context` 的全量快照并合并；
两边都没变时，`hosts.json` 不落盘、`sync_deployments` 返回 `unchanged`，这一轮没有副作用：

- **server**：IDE SSH 配置 → hosts.json（只写连接字段，保留已有 `alias` / deployments / exclude）
- **deployment**：hosts.json 是唯一事实源 → 推 IDE；IDE 有、hosts.json 没有的**只报告，不自动导入**
- 推 IDE 只增/改，**不删**；项目级 `localPath` 不合规会点名原因，其余合规条目照常推
- hosts.json 损坏时**不覆盖**：备份成 `hosts.json.bad` 并报错；插件写回是原子写
- server 级 `exclude` 会合并到推给 IDE 的 deployment
- **全局 hosts.json 的 deployment 不会推 IDE**，只参与本机 `remote_*`，列表标 `[全局，不推 IDE]`

### 改 hosts.json

直接编辑 `.opencode/remote-shell/hosts.json`，只加 deployment；接入 IDE 后 10 秒内自动同步：

```json
{
  "hosts": {
    "mbp": {
      "deployments": [
        {"name": "my-app", "localPath": "apps/my-app", "deployPath": "/srv/my-app", "exclude": ["node_modules"]}
      ]
    }
  }
}
```

server 的连接信息（host / 端口 / 账号 / 密码 / 私钥）在 IDE 的 SSH Configurations 里配，
不要写进 hosts.json；需要新机器时让用户先去 IDE 加。

`remote_list_servers` 里每条 deployment 会带
`[已同步到 IDE（created/updated/unchanged）]`、`[待对账]`、`[全局，不推 IDE]` 或 `[未推到 IDE：…]`。

## 远程工具

| 工具 | 作用 |
| --- | --- |
| `remote_list_servers` | 服务器 + deployment；带 `[IDE]` / `[项目]` / `[全局]` 来源、`⚠`、推送状态 |
| `remote_shell` | 在远端执行一条命令；15 秒内没结束返回 `runID`，续查按 500ms → 1s → 2s 退避 |
| `tools.ide.upload_deployment` | 本地目录 → 远端目录；同步等到传完，同一 deployment 单飞，`force: true` 取消旧的并替换 |
| `tools.ide.download_deployment` | 远端目录 → 本地目录；同样同步等待、单飞、支持 `force` |

- 同一个 server 复用一条 SSH 连接（空闲 60s 关闭）：`cd` / `export` 仍不跨命令保留，需要目录就传 `workingDirectory`
- **等待不要用裸 `sleep N`**：有返回值就等返回；有状态就在同一条命令里轮询终态（`sleep 0.5` 只在循环内）；有事件就监听事件，超时只作为失败上界
- `tools.ide.upload_deployment` 按 IDE 的 Deployment 缓存决定传哪些文件（speculative 模式下可能重传未变化文件），Excluded Paths 由 IDE 应用，远端多余文件保留；远端根目录必须已存在，其下的子目录会自动补
- `tools.ide.download_deployment` 同样按缓存决定（可能重拉未变化文件），本地多余文件保留；本地目标目录必须已存在
- 上传 / 下载是同步调用：返回时 IDE 任务已结束，看 `state`（`DONE` / `FAILED` / `CANCELLED`）和 `files` / `failed`
- 同一 deployment 已有传输在跑时，默认先等它传完，再传本次的；想立刻用新内容替换就传 `force: true`（先取消旧的、等它停下再起新的）
- `hosts.json` 的 `exclude` 只按**字面路径**匹配、不递归：每个嵌套的 `node_modules` 都要单独一条；
  用 `skills/remote-file-manager/assets/scan-excludes.mjs` 扫出来再写，改 `localPath` 后必须重新扫
- **部署代码不要用上传**：`upload_deployment` 只负责同步文件；镜像从 compose 构建上下文构建时，
  用 `run_docker({ runConfig, services, build: true })`，源码同步与构建由 docker-deploy 完成

## Run Configuration / Docker 部署

run configuration 是项目资产：`.run/<名字>.run.xml`。增删改走 `run-config-manager` skill；
操作知识（跑前跑后、热加载、授权、失败处理）固化到 `workflow-*` skill。

工具按「跑起来是什么」分开：

| 形态 | 工具 |
| --- | --- |
| service（常驻进程） | `tools.ide.run_service` / `restart_service` / `stop_service` / `service_status` |
| job（跑完即退） | `tools.ide.run_job` / `stop_job` / `job_status` |
| docker（`docker-deploy`） | `tools.ide.run_docker` / `docker_status` |

- `tools.ide.run_service` 已在跑 → `ALREADY_RUNNING`（不杀进程）；`force: true` 才停旧起新
- `tools.ide.run_job` / `run_docker` 第一次最多等 15s：没结束就返回 `RUNNING` / `DEPLOYING` + `runID`。
  拿到 `runID` **立刻再调同一个工具**并传回去，插件按 500ms → 1s → 2s → 4s → 8s 退避；不要 sleep、不要重跑
- `tools.ide.run_docker` 在跑 → `ALREADY_DEPLOYING` + 它的 `runID`；**docker-deploy 没有 force，不能取消**
- 代码发布用 `tools.ide.run_docker({ runConfig, services?, build: true })`：docker-deploy 自己同步
  compose 构建上下文（按 `.dockerignore` 裁剪）并构建有 `build:` 段的服务；`build` 默认 false =
  `--no-build`，只重启已有镜像。日志里的 `up --no-build` 不代表不能构建
- 部署会改动目标机器，**必须用户授权才触发**

`docker-deploy` 的粒度是「(Docker server, 源, 可选服务子集)」：

```xml
<configuration default="false" name="mcp-poc@ubuntu" type="docker-deploy" factoryName="docker-compose.yml" server-name="ubuntu">
  <deployment type="docker-compose.yml">
    <settings>
      <option name="sourceFilePath" value="docker/compose.yml" />
    </settings>
  </deployment>
  <method v="2" />
</configuration>
```

- `sourceFilePath` 相对项目根；`server-name` 是 IDE 的 Docker server
- 只部署部分服务：`tools.ide.run_docker({ runConfig, services: ["web","sleeper"], build: true })`
  —— 只作用于本次调用的副本，**不会新建 / 持久化 run configuration**；`[]` = 全部，不传 = 用配置自己的选择
- 命名文法 `base@env` 仍然适用：`env` 写 Docker server 名；本机配置不写 `@env`；
  构建 + 部署两条时构建配置叫 `{应用}-build@{env}`

## 技能边界

| skill | 负责 |
| --- | --- |
| `remote-file-manager` | 只改 `hosts.json` 里的 deployment；10s 自动同步 IDE。server 去 IDE 配 |
| `run-config-manager` | `.run/*.run.xml`、Before launch、service / job / docker 三种配置的增删改 |
| `workflow-manager` | 把可重复的确定性流程固化成 `workflow-*` skill；**先定触发档位**，流程里可以调用三种 run 工具 |

`workflow-*` 的 description 前缀标注触发档位：`[AI 可触发]` / `[需授权]` / `[仅用户]`。
`/workflow` 按档位决定能不能执行：`仅用户` 只说明步骤，`需授权` 先拿授权，`AI 可触发` 直接跑。

发布 / 回滚 / 环境说明书归项目自己的部署 skill（如 `deploy-ops`）。

## 工具引导与接管

- `src/tool-guidance.template.md`：远端工具与跨工具规则（同步 vs 部署、skill 触发、异步轮询），**始终注入**
- `src/ide-guidance.template.md`：IDE 工具，只在 IDE 连接着（`ctx.mcp.list()` 报 connected）时注入
- 两份都是纯 Markdown，无占位符
- 隐藏 60 个 IDE 工具（`HIDDEN_IDE_TOOL_SUFFIXES`，通过 `ctx.tool.transform` 从注册表删除，Code Mode 的 catalog 随之消失），包括 VCS、Router、Debugger、Dev Kit、Inspection、
  解释器环境、IDE 终端、数据库、文件搜索、建文件、`execute_run_configuration`、`get_project_env`、
  `get_ssh_servers` / `sync_deployments`
- 14 条工具描述覆盖；参数接管：`rebuild` / `include_external` 删除，`list_directory_tree.maxDepth` 抬到至少 50
- IDE 工具的结构化输出会追加成文本（`structuredContent`），否则模型看不到 `history[]` / `beforeRunTasks[]`

## 配置

```jsonc
{
  "plugins": [
    {
      "package": "opencode-idea",
      "options": {
        "injectGuidance": true,
        "openInIde": true,
        "launchCooldownsMs": [1000, 2000, 4000],
        "launchMaxAttempts": 3,
        "mcpProbeTimeoutMs": 25000,
        "probeAttemptTimeoutMs": 15000,
        "probeRetryBackoffsMs": [1000, 2000, 4000],
        "mcpStartTimeoutMs": 60000,
        "toolRefreshTimeoutMs": 5000,
        "executionTimeoutMs": 600000,
        "feedback": "message",
      },
    },
  ],
}
```

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `injectGuidance` | `true` | 是否注入「工具使用规则」引导 |
| `openInIde` | `true` | 是否允许自动拉起 IDE；`false` 只连已运行端点 |
| `launchCooldownsMs` | `[1000, 2000, 4000]` | 与探测共用 1/2/4 退避 |
| `launchMaxAttempts` | `3` | 实际拉起 IDE 最多次数；之后只探测 |
| `mcpProbeTimeoutMs` | `25000` | 一次探测总预算 |
| `probeAttemptTimeoutMs` | `15000` | 单次 `get_project_env` 等待上限 |
| `probeRetryBackoffsMs` | `[1000, 2000, 4000]` | 单次探测内遇到 `busy` 的重试间隔 |
| `mcpStartTimeoutMs` | `60000` | 拉起 IDE 后等它就绪的上限（显式 `open -a` / 自动 `open -g`） |
| `toolRefreshTimeoutMs` | `5000` | 注册 MCP server 后等工具目录的上限 |
| `executionTimeoutMs` | `600000` | 单次 IDE 工具调用硬上限 |
| `feedback` | `"message"` | 成功走 synthetic 通知；失败立刻上屏；`false` 静默 |

## 行为与恢复

- 插件启动**不探测、不连接**；接入由 `/open-in-ide` 触发
- 已接入项目在请求驱动下自愈：`context` 路径后台重连，`prompt` 路径最多同步等 6 秒（这样本次请求就能带上工具）
- `busy` 只退避探测，绝不拉起；`down` / `no-project` 才允许拉起，自动路径用 `open -g`
- `OPENCODE_IDEA_LOG=/tmp/opencode-idea.log` 可把 `ide.setup` / `ide.probe` / `ide.launch` 追加到文件

## 限制

- 仅支持 OpenCode V2 插件 API
- IDE 需 2026.3+ 的 Streamable HTTP `/stream`；旧版 `/sse` 不支持
- 自动拉起 IDE 仅 macOS 实现；其他平台手动打开
- 插件热重载会断开 IDE 连接；重新执行 `/open-in-ide` 或等待请求驱动自愈

## License

MIT
