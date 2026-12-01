<div align="center">

# OpenDock

**OpenCode 插件目录与排行榜**：自动收录、自动排名、每天更新

[English](README.md) · [简体中文](README.zh-CN.md)

[opendock.net](https://www.opendock.net) · [提交插件](https://www.opendock.net/zh/submit) · [报告问题](https://github.com/qunqin24/opendock/issues/new)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)

</div>

## 它做什么

OpenDock 每天从 npm 和 GitHub 重新抓取数据，给 OpenCode 插件排名、标出健康问题，不靠人工维护列表。

- **自动收录**：npm 上带 `opencode-plugin` 关键词的包都会被收录；没有关键词的，作者可以在 `/submit` 提交。
- **排名和健康度**：按真实使用情况排名（下载量、星数、活跃度、增长），并标出已归档、长期不更新、缺少文档的项目。
- **安装命令**：每个插件页给出适合它所用 OpenCode 版本的命令或配置（V1、V2、OpenCode 桌面版）。
- **Jev 分类**：决策模型 Jev 给插件分类，并判断一个包到底是不是 OpenCode 插件；拿不准的交给人工复审。
- **MCP 服务**：智能体可以通过 `https://www.opendock.net/api/mcp` 直接搜索插件。
- **中英双语**。

## 工作原理

```text
npm 搜索 → GitHub 元数据 → 评分、健康度、Jev → 快照（plugins.json、README）→ Next.js 网站
```

Next.js 服务端每天自己跑一次抓取，整次运行成功后才替换线上快照。人工修正、Jev 的结果、复审决定和作者提交都存在 PostgreSQL 里，在快照之上生效。

## 技术栈

| 方面 | 工具 |
|---|---|
| 网站 | Next.js 16（App Router）、React 19、next-intl |
| 数据库 | PostgreSQL + Drizzle ORM（`packages/db`） |
| 后台 | `/admin`，基于 shadcn-admin 改造 |
| 样式 | Tailwind CSS v4、shadcn/ui 设计变量 |
| 分类 | 通过 OpenCode Go 调用 Jev（`packages/core`） |
| 数据刷新 | 内置在网站服务端，在 `/admin/data` 设置定时 |

## 本地开发

```bash
pnpm install
pnpm dev
```

仓库里带有数据快照，前台不需要任何 token 就能跑起来。后台、复审、作者提交和数据刷新需要 PostgreSQL：把 `DATABASE_URL` 写进 `apps/web/.env.local`。服务启动时会自动执行数据库迁移，第一次启动会创建 `admin` 账号，密码只在服务端日志里打印一次。

```bash
pnpm test     # 数据管线和工具函数的测试
pnpm check    # 类型检查（网站和数据库包）
pnpm build    # 网站的生产构建
```

### 刷新数据

在后台 `/admin/data` 点“立即刷新”，或者在命令行运行：

```bash
pnpm data        # 完整抓取，通常 10 到 20 分钟
pnpm data:dev    # 只抓 120 个包，快速检查管线
```

抓取结果在 `.cache/` 里缓存 20 小时，`pnpm data --fresh` 可以跳过缓存。GitHub GraphQL 需要 token：本地会用 `gh auth token`，也可以设置 `GITHUB_TOKEN`，或者在 `/admin/data` 里保存。

## 目录结构

```text
apps/web/              Next.js 网站、后台和 API（MCP、作者提交、安装统计）
packages/db/           Drizzle 表结构和迁移
packages/core/         数据管线和网站共用的逻辑（Jev、README 读取）
scripts/
  fetch-plugins.mjs    抓取入口
  lib/categories.mjs   分类规则（Jev 未开启或拿不准时使用）
  lib/score.mjs        排名和健康度
data/
  curated.json         精选、屏蔽和单个插件的修正
  history.json         每日星数记录，用于计算增长
src/data/              提交到仓库的快照：plugins.json、README、详情
docs/rewrite/          设计文档
```

## 维护目录

大部分维护工作在后台完成：修改分类、设为精选、屏蔽，以及处理复审队列。仓库层面的规则：

| 要改什么 | 改哪里 |
|---|---|
| 分类规则 | `scripts/lib/categories.mjs` |
| 排名权重 | `scripts/lib/score.mjs` |
| 精选、屏蔽、没有关键词也要收录的包 | `data/curated.json` |

## 部署

### Docker（推荐）

每次推送到 `main` 都会发布镜像 `ghcr.io/qunqin24/opendock`（amd64 和 arm64）。带 PostgreSQL 一起跑：

```bash
cp .env.example .env   # 填上 POSTGRES_PASSWORD 和 GITHUB_TOKEN
docker compose up -d
docker compose logs web   # 首次启动会在日志里打印一次管理员密码
```

站点数据放在数据卷 `opendock-data`（容器里的 `/data`）。数据卷为空时会用镜像里自带的快照填充，之后由每日刷新更新。`/api/health` 在站点和数据库都正常时返回 200。想自己构建镜像：`docker build -t opendock .`。

### 不用 Docker

`pnpm build` 会在 `apps/web/.next/standalone` 生成可以独立运行的服务（静态资源已一并复制进去），`pnpm start` 启动它，端口用 `PORT`（默认 3000）。构建时要从 Google Fonts 下载字体，构建机器需要能访问它。在服务器上需要设置（写进环境变量，或写进 `apps/web/.env.local`，`pnpm start` 会读取它）：

- `DATABASE_URL`：PostgreSQL 连接地址；
- `OPENDOCK_HOME`：一个可写目录（比如数据卷）。快照、抓取状态和缓存都放在它下面，目录为空时首次启动会用仓库里的数据填充。

放在反向代理后面时，要转发 `Host`、`X-Forwarded-Proto` 和 `X-Real-IP`（限流按它识别访客）。

### 版本发布与更新

版本号遵循 [semver](https://semver.org)，由提交信息决定（[Conventional Commits](https://www.conventionalcommits.org)：`feat:` 升次版本号，`fix:` 升修订号，`feat!:` 表示不兼容的改动）。每次推送到 `main` 都会更新一个发布 PR，里面是新版本号和 `CHANGELOG.md`；合并它就会打上 `vX.Y.Z` 标签、创建 GitHub Release 并发布镜像：

| 镜像标签 | 含义 |
|---|---|
| `:latest`、`:X.Y.Z`、`:X.Y` | 正式版本 |
| `:main` | `main` 上每次推送的构建 |

后台的 **设置 → 关于与更新** 显示当前运行的版本，并每隔几个小时向 GitHub 查询有没有新版本；有的话，概览页顶部和侧边栏会出现提示。检查只是对 GitHub API 发一次请求，不带任何部署信息；设置 `OPENDOCK_UPDATE_CHECK=0` 可以关闭。用 compose 部署的升级方法：`docker compose pull web && docker compose up -d`（启动时会自动执行数据库迁移）。

### 访问统计

公开页面可以接入你的 [Umami](https://umami.is)：在后台 **设置 → 统计分析** 粘贴 Umami 的跟踪代码（也可以设置 `UMAMI_SCRIPT_URL`、`UMAMI_WEBSITE_ID` 和 `UMAMI_DOMAINS` 环境变量）。后台页面不会被统计。除了页面访问，还会上报 `install-copy`、`language-switch`、`plugin-submit`、`category-request` 这几个事件。

### 管理 CLI

`packages/cli` 是给脚本和 AI Agent 用的命令行管理工具：后台能做的事都有对应命令，包括插件和覆盖设置、复审队列、插件提交和分类申请、Jev、数据刷新、操作记录和统计设置，输出都是 JSON。在后台 **设置 → API 密钥** 生成一个密钥，然后：

```bash
node packages/cli/bin/opendock.mjs login --url https://www.opendock.net --key odk_…
node packages/cli/bin/opendock.mjs review list plugins --page-size 5
```

详见 **[CLI 使用说明](docs/cli.zh-CN.md)**。

## 已知限制

- **monorepo 的星数**：同一仓库里的多个包共用仓库的总星数。
- **增长榜需要历史数据**：增长按每日快照计算，新部署一开始没有增长数据。
- **只收录 npm 上的包**：没有发布到 npm 的插件无法收录。

详见[关于页](https://www.opendock.net/zh/about)。

## 许可

[MIT](LICENSE)。`src/data/` 里的快照来自公开的 npm 和 GitHub 元数据，各插件的 README 和代码归其作者所有。

OpenDock 是社区项目，与 OpenCode 官方无关。
