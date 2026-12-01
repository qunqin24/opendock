<div align="center">

# OpenDock

**An automatically updated directory and leaderboard for OpenCode plugins**

[English](README.md) · [简体中文](README.zh-CN.md)

[Browse OpenDock](https://www.opendock.net) · [Submit a plugin](https://www.opendock.net/submit) · [Report an issue](https://github.com/qunqin24/opendock/issues/new)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)

</div>

## What OpenDock does

OpenDock helps you find and compare OpenCode plugins without digging through manually maintained lists. It refreshes public data from npm and GitHub daily.

- **Plugin discovery:** Finds npm packages with the `opencode-plugin` keyword. Maintainers can also submit a package on `/submit`.
- **Ranking and health:** Ranks plugins by real use (downloads, stars, activity, momentum) and flags archived, inactive or undocumented projects.
- **Install snippets:** Each plugin page shows the command or config for its OpenCode version (V1, V2, OpenCode Desktop).
- **Categories by Jev:** A decision model sorts plugins into categories and checks that a package really is an OpenCode plugin. Cases it is unsure about go to human review.
- **MCP server:** Agents can search the directory at `https://www.opendock.net/api/mcp`.
- **Bilingual site:** English and Simplified Chinese.

## How it works

```text
npm discovery → GitHub metadata → scoring, health, Jev → snapshot (plugins.json, READMEs) → Next.js site
```

The Next.js server runs the crawl itself every day and swaps in the new snapshot only when a run succeeds. Admin overrides, Jev answers, review decisions and submissions live in PostgreSQL and are applied on top of the snapshot.

## Tech stack

| Area | Tools |
|---|---|
| Web app | Next.js 16 (App Router), React 19, next-intl |
| Database | PostgreSQL with Drizzle ORM (`packages/db`) |
| Admin | `/admin`, adapted from shadcn-admin |
| Styling | Tailwind CSS v4 and shadcn/ui design tokens |
| Classification | Jev via OpenCode Go (`packages/core`) |
| Data refresh | Built into the web app, scheduled from `/admin/data` |

## Local development

```bash
pnpm install
pnpm dev
```

The repository includes a data snapshot, so the public site runs without any token. The admin, review queues, submissions and the data refresh need PostgreSQL: put `DATABASE_URL` in `apps/web/.env.local`. Migrations run when the server starts, and the first start creates an `admin` account whose password is printed once in the server log.

```bash
pnpm test     # Crawler and helper tests
pnpm check    # Type checks (web app and database package)
pnpm build    # Production build of the web app
```

### Refresh the data

From the admin (`/admin/data`, "Refresh now") or from the command line:

```bash
pnpm data        # Full crawl, typically 10–20 minutes
pnpm data:dev    # Crawl 120 packages to check the pipeline quickly
```

The crawler caches responses in `.cache/` for 20 hours. Use `pnpm data --fresh` to bypass the cache. It needs a GitHub token for GraphQL: `gh auth token` locally, `GITHUB_TOKEN`, or the token saved in `/admin/data`.

## Repository layout

```text
apps/web/              Next.js site, admin and API (MCP, submissions, telemetry)
packages/db/           Drizzle schema and migrations
packages/core/         Logic shared by the crawler and the web app (Jev, README reader)
scripts/
  fetch-plugins.mjs    Crawler entry point
  lib/categories.mjs   Category rules (used when Jev is off or unsure)
  lib/score.mjs        Ranking and health checks
data/
  curated.json         Featured plugins, exclusions and overrides
  history.json         Daily star history for growth rankings
src/data/              Committed snapshot: plugins.json, READMEs, details
docs/rewrite/          Design notes
```

## Curate the directory

Most curation happens in the admin: category and feature overrides, blocking, and the review queues. Repository-level rules:

| To change | Edit |
|---|---|
| Category rules | `scripts/lib/categories.mjs` |
| Ranking weights | `scripts/lib/score.mjs` |
| Featured plugins, exclusions, plugins listed without the keyword | `data/curated.json` |

## Deployment

### Docker (recommended)

Every push to `main` publishes `ghcr.io/qunqin24/opendock` (amd64 and arm64). With PostgreSQL:

```bash
cp .env.example .env   # set POSTGRES_PASSWORD and GITHUB_TOKEN
docker compose up -d
docker compose logs web   # the first start prints the admin password once
```

The site's data lives in the `opendock-data` volume (`/data` in the container). An empty volume is filled from the snapshot in the image, and the daily refresh updates it. `/api/health` returns 200 when the site and the database answer. To build the image yourself: `docker build -t opendock .`.

### Without Docker

`pnpm build` produces a self-contained server in `apps/web/.next/standalone` (static assets included); `pnpm start` runs it on `PORT` (default 3000). The build downloads fonts from Google Fonts, so the build machine needs access to it. On the server, set (in the environment or in `apps/web/.env.local`, which `pnpm start` reads):

- `DATABASE_URL` for PostgreSQL;
- `OPENDOCK_HOME` to one writable directory (a volume). The snapshot, the crawl state and its cache go under it, and an empty directory is filled from the committed data on first start.

Behind a reverse proxy, pass `Host`, `X-Forwarded-Proto` and `X-Real-IP` (rate limits use it).

### Releases and updates

Versions follow [semver](https://semver.org) and come from commit messages ([Conventional Commits](https://www.conventionalcommits.org): `feat:` → minor, `fix:` → patch, `feat!:` → breaking). Every push to `main` updates a release PR that bumps the version and `CHANGELOG.md`; merging it tags `vX.Y.Z`, creates the GitHub release and publishes the image:

| Image tag | What it is |
|---|---|
| `:latest`, `:X.Y.Z`, `:X.Y` | Releases |
| `:main` | Every push to `main` (edge) |

The admin shows the running version under **Settings → About & updates** and checks GitHub for a newer release every few hours; a banner on the overview and an entry in the sidebar appear when one is out. The check is one request to the GitHub API with nothing about the install attached; set `OPENDOCK_UPDATE_CHECK=0` to turn it off. To update a compose install: `docker compose pull web && docker compose up -d` (migrations run on start).

### Analytics

The public pages can report to your [Umami](https://umami.is): paste Umami's tracking code under **Settings → Analytics** in the admin (or set `UMAMI_SCRIPT_URL`, `UMAMI_WEBSITE_ID` and `UMAMI_DOMAINS`). The admin is never tracked. Besides page views, Umami receives the events `install-copy`, `language-switch`, `plugin-submit` and `category-request`.

### Admin CLI

`packages/cli` is a command-line admin for scripts and AI agents: every admin task (plugins and overrides, the review queues, submissions and category requests, Jev, data refresh, the audit log, analytics) as a command with JSON output. Create a key under **Settings → API keys** in the admin, then:

```bash
node packages/cli/bin/opendock.mjs login --url https://www.opendock.net --key odk_…
node packages/cli/bin/opendock.mjs review list plugins --page-size 5
```

See the **[CLI guide](docs/cli.md)**.

## Known limitations

- **Monorepo stars:** Packages in a monorepo inherit the repository's total stars.
- **Trending needs history:** Growth is based on daily snapshots, so a fresh installation starts without trending history.
- **npm only:** Plugins that are not published to npm cannot be listed.

See the [About page](https://www.opendock.net/about) for details.

## License

[MIT](LICENSE). The snapshots in `src/data/` use public npm and GitHub metadata. Individual plugin READMEs and code remain the property of their respective authors.

OpenDock is a community project and is not affiliated with OpenCode.
