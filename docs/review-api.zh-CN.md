# 复审接口

[English](review-api.md)

OpenDock 用决策模型 Jev 自动判断插件，但它拿不准的包会进入后台的“复审”页，等人来决定。复审接口让脚本或你自己的 Agent 也能处理这些队列，能做的决定和后台完全一样。

- 地址：`https://www.opendock.net`（或你自己部署的站点）
- 机器可读的说明：[`/api/v1/openapi.json`](https://www.opendock.net/api/v1/openapi.json)，不需要密钥，可以直接交给 Agent 读
- 代码：`apps/web/app/api/v1/`，密钥逻辑在 `apps/web/lib/api-keys.ts`

## 密钥

管理员在后台 **设置 → API 密钥**（`/admin/settings/api-keys`）里生成密钥：填一个名字（说明给谁用），点“生成密钥”，然后复制。密钥的格式是 `odk_` 加 40 位字母和数字，**只显示这一次**，OpenDock 只保存它的 SHA-256。

列表里能看到每个密钥的创建时间和最近一次使用时间。点“撤销”会让它立即失效。建议每个 Agent 或脚本各用一个密钥，需要停掉某一个时不影响其他的。

每次请求都带上：

```http
Authorization: Bearer odk_…
```

- 用密钥做的操作，算在生成这个密钥的管理员名下。操作记录（`/admin/audit`）里会记在这位管理员名下，并写明用的是哪个密钥。
- 每个密钥每分钟最多 120 次请求。
- 决定会立即在公开站点上生效。

## 队列

| 队列 | 路径 | 里面是什么 | 怎么决定 |
|---|---|---|---|
| 是否插件 | `/api/v1/review/plugins` | Jev 判断不了是不是 OpenCode 插件的包。决定之前它们仍会在前台显示 | `isPlugin: true / false` |
| 分类 | `/api/v1/review/categories` | Jev 对分类拿不准的插件 | 给出一个分类 id |
| 已隐藏 | `/api/v1/review/excluded` | Jev 判断为不是插件、已经隐藏的包 | `isPlugin: true` 恢复显示，`false` 确认隐藏 |
| 插件提交 | `/api/v1/review/submissions` | 作者在 `/submit` 提交、Jev 定不下来的包 | `accept`（可附带分类）或 `reject` |
| 分类申请 | `/api/v1/review/category-requests` | 作者申请把插件移到别的分类 | `accept` 或 `reject` |

做过决定的条目会从队列里移出。

## 接口

### `GET /api/v1/review`

各队列还有多少条待处理。

```json
{
  "queues": {
    "plugins": { "pending": 94, "path": "/api/v1/review/plugins" },
    "categories": { "pending": 459, "path": "/api/v1/review/categories" },
    "excluded": { "pending": 61, "path": "/api/v1/review/excluded" },
    "submissions": { "pending": 0, "path": "/api/v1/review/submissions" },
    "category-requests": { "pending": 0, "path": "/api/v1/review/category-requests" }
  }
}
```

### `GET /api/v1/categories`

做决定时可用的分类 id。

```json
{ "items": [{ "id": "memory", "label": "Memory & Context", "labelZh": "记忆与上下文", "description": "Cross-session memory, …" }] }
```

### `GET /api/v1/review/{队列}`

取某个队列的一页。查询参数：

| 参数 | 默认值 | 含义 |
|---|---|---|
| `page` | `1` | 页码 |
| `pageSize` | `20` | 1 到 100 |
| `q` | – | 只返回名称或描述里包含这个词的条目 |
| `readme=1` | – | 仅限是否插件、分类、已隐藏三个队列：附带 README（前 6000 个字符） |

三个插件队列（`plugins`、`categories`、`excluded`）按月下载量从高到低排列。每一条的样子：

```json
{
  "name": "@dietrichgebert/ponytail",
  "slug": "dietrichgebert--ponytail",
  "title": "Ponytail",
  "description": "Lazy senior dev mode for AI agents. …",
  "owner": "DietrichGebert",
  "downloadsMonth": 177000,
  "stars": 4476,
  "npmUrl": "https://www.npmjs.com/package/@dietrichgebert/ponytail",
  "repoUrl": "https://github.com/DietrichGebert/ponytail",
  "hasReadme": true,
  "category": { "id": "agents", "label": "Agent Orchestration", "labelZh": "智能体编排", "icon": "workflow" },
  "categorySource": "curated",
  "jevCategory": { "id": "agents", "label": "Agent Orchestration", "labelZh": "智能体编排", "icon": "workflow" },
  "jevCategoryP": 0.47,
  "pluginP": 0.49,
  "readme": "# Ponytail …"
}
```

- `category` 是站点现在显示的分类，`categorySource` 表示它从哪来：`rules`（关键词规则）、`jev`、`curated`（人工）。
- `jevCategory` 和 `jevCategoryP`：Jev 选的分类，以及它有多大把握（0 到 1）。
- `pluginP`：Jev 认为这个包是 OpenCode 插件的概率。
- 公开页面是 `https://www.opendock.net/plugins/{slug}`。

插件提交和分类申请按时间从早到晚排列，每条带一个 `id`，做决定时要用到。插件提交的字段有 `packageName`、`version`、`title`、`description`、`npmUrl`、`repoUrl`、`keywords`、`category`、`jevCategory`、`pluginP`、`manifestSignal`、`error`、`createdAt`。分类申请的字段有 `packageName`、`slug`、`title`、`description`、`category`（现在的分类）、`current`（提交申请时的分类）、`requested`（申请改成的分类）、`reason`（作者写的理由）、`jevCategory`、`requestedP`、`currentP`、`createdAt`。

所有列表接口都返回 `total`、`page`、`pageSize` 和 `items`。

### `POST /api/v1/review/plugins` 和 `POST /api/v1/review/excluded`

```json
{
  "decisions": [
    { "name": "@dietrichgebert/ponytail", "isPlugin": true },
    { "name": "some-cli-tool", "isPlugin": false }
  ]
}
```

`isPlugin: false` 会把这个包从站点上隐藏；`true` 让它继续显示（在 `excluded` 队列里就是恢复显示）。这个决定在以后的数据刷新中也会保留，不管 Jev 届时怎么判断。每次最多 500 条；会先检查全部条目，都没问题才一起生效。返回：`{ "applied": 2 }`。

### `POST /api/v1/review/categories`

```json
{ "decisions": [{ "name": "@cortexkit/magic-context", "category": "memory" }] }
```

为每个插件设定分类。传入它现在的分类也算做了决定，这个插件同样会移出队列。每次最多 500 条。

### `POST /api/v1/review/submissions/{id}`

```json
{ "decision": "accept", "category": "tools" }
```

`accept` 收录这个包：传了 `category` 就放进这个分类，没传就用它原来判定的分类。`reject` 拒绝收录。返回：`{ "id": "…", "decision": "accept" }`。

### `POST /api/v1/review/category-requests/{id}`

```json
{ "decision": "accept" }
```

`accept` 把插件移到申请的分类；`reject` 保持原分类不变。

## 错误

出错时返回 JSON：`{ "error": "…" }`。

| 状态码 | 什么时候 |
|---|---|
| 400 | 请求体格式不对、分类不存在、一次超过 500 条 |
| 401 | 没带密钥、密钥格式不对，或者密钥不存在、已撤销 |
| 403 | 这个密钥没有 `review` 权限 |
| 404 | 队列、插件、提交或申请不存在 |
| 409 | 这条提交或申请已经有人处理过了 |
| 429 | 一分钟内超过 120 次请求，稍等再试 |
| 503 | 服务器没有配置数据库 |

## 示例

```bash
KEY=odk_...
BASE=https://www.opendock.net

# 看看有多少待处理
curl -s -H "Authorization: Bearer $KEY" $BASE/api/v1/review

# 取 5 个待判断的包，附带 README
curl -s -H "Authorization: Bearer $KEY" "$BASE/api/v1/review/plugins?pageSize=5&readme=1"

# 对其中两个做决定
curl -s -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"decisions":[{"name":"@dietrichgebert/ponytail","isPlugin":true},{"name":"some-cli-tool","isPlugin":false}]}' \
  $BASE/api/v1/review/plugins
```

## 给 Agent 的建议

- 先看再决定：描述、README（`readme=1`）、npm 页面和源码仓库。OpenCode 插件是由 OpenCode 自己加载的（写在 `opencode.json` 的 `plugin` 里，或者导出了 OpenCode 的钩子或工具）；只是提到 OpenCode 的命令行工具、MCP 服务器或普通库，不算插件。
- 拿不准就留在队列里，管理员会在后台看到。
- 分页处理，每分钟不要超过 120 次请求。
- 把密钥放在安全的地方保管，不要写进提示词或代码仓库。
