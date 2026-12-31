# OpenDock

Plugin directory and rankings for OpenCode: a Next.js 16 app
(`apps/web`) backed by PostgreSQL, in a pnpm workspace. The public site
renders from a JSON snapshot; admin curation, Jev answers, review
decisions and maintainer submissions live in the database and are applied
on top of it.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Start the Next.js dev server (port 3000) |
| `pnpm build` | Production build of the web app |
| `pnpm check` | Type checking (web app, `packages/db`, `packages/opencode-plugin`) |
| `pnpm test` | Crawler, helper, CLI and OpenCode plugin tests |
| `pnpm db:migrate` | Apply database migrations (they also run on server start) |
| `pnpm data` | Full data pipeline run (npm + GitHub + downloads) |
| `pnpm data:dev` | Data pipeline with a ~120 package subset (fast) |
| `pnpm jev:eval` | Compare Jev's categories and plugin check against the regex rules (needs `OPENCODE_API_KEY`; writes `.cache/jev-report.md`) |

Requires Node `>=22.12.0` and pnpm (see `packageManager` in `package.json`).
The admin and everything database-backed need `DATABASE_URL` in
`apps/web/.env.local`; without it the public site still runs from the
snapshot and admin/API routes return 503.

## Layout

- `apps/web` — the Next.js app. Public pages under `app/[locale]/`
  (English unprefixed; `/zh`, `/zh-tw`, `/ja`, `/ko`, `/es`, `/fr`, `/de`,
  `/pt-br`, `/ru`; next-intl), admin under
  `app/admin/`, API routes under `app/api/` (auth, admin, MCP at
  `/api/mcp`, maintainer submissions and category requests, telemetry).
- `packages/db` — Drizzle schema (`src/schema.ts`) and SQL migrations
  (`drizzle/`). Generate a migration with `pnpm exec drizzle-kit generate`
  in that package after changing the schema.
- `packages/core` — plain JS shared by the crawler and the web app: Jev
  (`src/jev.mjs`) and the npm tarball README reader.
- `packages/opencode-plugin` — the OpenCode plugin `opencode-opendock`
  (`/market` inside OpenCode), TypeScript run as is by OpenCode.
- `scripts/` — the data pipeline (`fetch-plugins.mjs`, `fetch-authors.mjs`,
  `lib/score.mjs`, `lib/categories.mjs`, …) and its tests.
- `data/` — `curated.json` (featured, blocklist, include, overrides) and
  generated history/translations. `src/data/` — the committed snapshot
  (`plugins.json`, `readme/`, `details/`, `authors.json`).

## Architecture

- **Data pipeline** — reads npm, GitHub GraphQL and the npm downloads API;
  merges star history from `data/history.json` and overrides from
  `data/curated.json`; writes the snapshot. With `OPENCODE_API_KEY` (an
  OpenCode Go key) it asks Jev for each package's category and whether it
  is an OpenCode plugin at all.
- **Plugin API (V1/V2)** — `scripts/lib/compat.mjs` reads it from the
  manifest (SDK dependency, `engines.opencode`, a `./v2` or GUI export,
  keywords). When that says nothing, the pipeline reads the published code
  from the npm tarball it already downloads for READMEs (in memory, as text,
  never run) and checks whether OpenCode 1.x and 2 would each load its
  entries (`detectCompatFromCode`; a spread `...Plugin.define({ id, setup })`
  next to `server()` is OpenCode's documented dual shape); such answers carry
  `opencodeFromCode: true`. A release older than V2 with no answer either
  way is guessed V1 (`opencodeInferred: true`).
- **READMEs** — a package that names its folder (`repository.directory`) gets
  the README from that folder, not the repository's; otherwise the root README,
  or the npm tarball's when that is longer. A file that does not come from the
  root starts with `<!-- opendock:source <path> -->`, which the site strips and
  resolves relative links and images from (`readReadme` in `lib/data.ts`). The
  plugin's own READMEs (`packages/opencode-plugin/README.md` + `.zh-CN.md`) are
  for users; how it works is in its `docs/development.md`.
- **Translated descriptions** — Bing's web translator (unofficial, rate
  limited, never fails the run; `scripts/lib/translate.mjs`) fills
  `descriptionZh` and, for the other site languages
  (`scripts/lib/description-locales.mjs`), `<snapshot>/descriptions/<locale>.json`.
  Short descriptions go several per request, one per line. Every answer is
  cached in `data/translations.json`, so a run only asks for new text.
  Each language file is rewritten every few seconds during a run and on a
  cancel (SIGTERM, exit 143); `<snapshot>/descriptions/translatable.json`
  holds how many descriptions each language can have (skipped and
  unchanged ones left out), which the admin's coverage is measured against.
  `pnpm translate --online [--only ja,de]` backfills without a crawl; the
  admin runs the same script on the server (`lib/translations/runner.ts`,
  never during a refresh), and on start the server merges the release's
  `data/translations.json` into its own cache (`lib/seed-data.ts`). The site
  reads them in `apps/web/lib/plugin-description.ts`; category names for those
  languages are in `apps/web/lib/category-i18n.ts`.
- **Data refresh** — `apps/web/lib/refresh/` runs the pipeline on the
  server (daily at a time set in `/admin/data`, or on demand), writes into
  a staging directory and swaps it in only when the run succeeds. On a
  server, set `OPENDOCK_HOME` to one writable directory (a volume): the
  snapshot goes to `snapshot/`, curated/history/translations to `state/`,
  the crawler cache to `cache/`, and an empty directory is filled from the
  committed data on first start (`apps/web/lib/paths.ts`,
  `scripts/lib/paths.mjs`). Without it the repo layout is used.
- **Pipeline** — `apps/web/lib/pipeline.ts` chains the daily run: refresh
  → Jev on packages without a current answer → after a pause, Jev again on
  what failed (half concurrency) → translate missing descriptions. The
  server's crawl itself runs without Jev (`--no-jev`), so the data layer
  applies Jev answers and reviewers' decisions together. Each
  Jev run records failures in `jev_failures` (cleared on an answer); a
  package that failed two runs in a row shows as "review" (`lib/data.ts`)
  so a person decides. The schedule and "Run now" start the pipeline;
  `pipelineJev` / `pipelineTranslations` in the refresh settings turn the
  later steps off.
- **Data layer** — `apps/web/lib/data.ts` loads the snapshot and applies
  overrides, Jev answers and accepted submissions (`lib/overrides.ts`
  reloads them from the database at most every 15 seconds).
- **Jev** — classification runs, the review queues, category requests and
  submissions are in `apps/web/lib/jev/`, `lib/category-requests.ts` and
  `lib/submissions.ts`; every Jev call is logged to `jev_log`.
- **Data reports** — "this plugin's data is wrong" from `/submit?type=report`
  (the plugin page's menu and the footer link there) land in `data_reports`
  (`lib/data-reports.ts`) and wait under Review → Data reports until a
  reviewer resolves or dismisses them.
- **Admin CLI** — `packages/cli` (no dependencies, `bin/opendock.mjs`)
  wraps the admin API for scripts and agents; `src/commands.mjs` maps each
  command to a `/api/admin/*` request. It authenticates with an API key
  (`Authorization: Bearer odk_…`): `requireAdmin()` in `lib/api.ts` accepts
  a session or an admin-scope key, which acts as the admin who created it.
  Key, session and password routes call `requireAdmin({ allowKey: false })`.
  Keys are created in `/admin/settings/api-keys` (`lib/api-keys.ts`, table
  `api_keys`, only the SHA-256 stored). It is published to npm as
  `opendock-cli` with its own version, separately from the site (see
  Releases). Its tests and guide live in the package
  (`packages/cli/test/`, `packages/cli/docs/cli.md` + `.zh-CN.md`), so a
  change to the CLI alone does not release the site. When you add or change
  an admin route, add or update its command, test and guide.
- **Public API and the OpenCode plugin** — `/api/v1/{catalog,plugin,search,categories}`
  (`lib/public-api.ts`): read-only, no key, CORS open, weak ETags from the
  snapshot and overrides. Treat its JSON as a contract (`api: 1`); add
  fields, do not rename or drop them. `packages/opencode-plugin` reads it:
  the server part (`src/index.ts`) registers the `opendock` RPC
  (`src/rpc.ts`) and the agent tools, installs global plugins with
  `opencode plugin add|remove` and project ones by editing
  `.opencode/opencode.jsonc`; the TUI part (`src/tui.ts`) adds `/market` and
  `/market-installed` and updates through OpenCode's own plugin API; the
  Desktop part (`gui/`, Psychoscript: `plugin.toml` + plain `init.js`, OpenCode
  2.6+) adds Settings › Plugin Market and Settings › Installed plugins over the same RPC (avatars and README
  images come through its `images` method: Desktop does not fetch them). Test it
  against a real OpenCode only with throwaway `XDG_CONFIG_HOME`,
  `XDG_DATA_HOME`, `XDG_CACHE_HOME` and `XDG_STATE_HOME` directories and
  `opencode serve --port <free port>` or `opencode --standalone`: the
  maintainer's OpenCode Desktop runs the managed service on port 49374 and
  their real config must stay untouched.
- **Styling** — Tailwind CSS v4; the admin has its own entry (shadcn/ui
  tokens). The public site: theme variables, README body and scrollbars in
  `app/[locale]/site.css`, components (`.card`, `.btn`, `.amb`, …) in
  `app/[locale]/design.css`. Black, white and grey only, no accent colour:
  colour comes from the plugins' own icons (`Glow` in
  `components/plugin-avatar.tsx`). Use `light-dark()` variables, not
  Tailwind's `dark:`: the reader can pick a theme (`components/theme.tsx`,
  `data-theme` on `<html>`), which the media query does not see. Product
  screenshots are in `public/shots/`.
- **Production** — `pnpm build` runs `next build` and then
  `apps/web/scripts/prepare-standalone.mjs`, which copies `.next/static`
  and `public/` into `.next/standalone/apps/web`; `pnpm start` runs that
  server through `apps/web/scripts/start.mjs`, which pins
  `HOSTNAME=0.0.0.0`, loads `apps/web/.env.local` and sets
  `OPENDOCK_REPO_DIR` to the checkout (the server chdirs into the
  standalone folder, so relative paths would miss the snapshot, crawler
  and migrations). Keep it that way: any other HOSTNAME
  (Docker sets the container id) makes next-intl's rewrites external and
  every English page redirects to itself. Do not run `next build` while
  `next dev` is running; it breaks the dev server's `.next` (reload loop).
- **Docker** — the `Dockerfile` copies the standalone server to `/app` and
  lays the crawler (`scripts/`), `packages/core`, the migrations and the
  seed data out beside it as in the repo, because `lib/paths.ts` looks for
  them two levels above `apps/web`. Add new runtime files there too.
  `OPENDOCK_HOME=/data` is the volume. `docker-compose.yml` adds PostgreSQL.
- **CI** (`.github/workflows/`) — `ci.yml`: tests, typecheck, build and a
  start-up check on every PR and push to `main`. `docker.yml`: builds and
  runs the image on PRs, publishes `:main` from `main`, and is called by
  `release.yml` to publish release images. `deploy.yml`: `docker compose
  pull && up -d` over SSH, called after a release or run by hand; inactive
  until the `DEPLOY_HOST` variable is set. `main` requires the CI and both
  Docker builds to pass.
- **Releases** — release-please (`release.yml`, `release-please-config.json`,
  `.release-please-manifest.json`) keeps a release PR open per component
  from Conventional Commit messages. The site (root, `packages/cli` and
  `packages/opencode-plugin` excluded): "chore: release x.y.z" bumps the root `package.json`, writes
  `CHANGELOG.md`, tags `vX.Y.Z` and publishes `:X.Y.Z`, `:X.Y` and `:latest`.
  The CLI (`packages/cli`): "chore(cli): release x.y.z" bumps its
  `package.json` and `CHANGELOG.md`, tags `cli-vX.Y.Z` and publishes
  `opendock-cli` to npm (`cli-publish.yml`, needs the `NPM_TOKEN` secret);
  the OpenCode plugin (`packages/opencode-plugin`): "chore(opencode-plugin):
  release x.y.z", tag `opencode-plugin-vX.Y.Z`, published as
  `opencode-opendock` (`plugin-publish.yml`, same secret). The release job
  keeps the newest `v*` release marked Latest. A commit touching several
  lands in each.
  So commit messages must follow `feat:` / `fix:` / `chore:` …; `feat!:` or a
  `BREAKING CHANGE:` footer marks a breaking change. Do not edit the version
  by hand. The version and commit are baked in at build time
  (`next.config.ts` → `lib/version.ts`); `lib/updates.ts` compares them with
  the latest GitHub release for `/admin/settings/about`
  (`OPENDOCK_UPDATE_CHECK=0` turns that off).

## Conventions

- The snapshot (`src/data/`) and `data/` are committed; cloning the repo
  works without any tokens.
- Do not edit `src/data/plugins.json` by hand — fix the pipeline or
  `data/curated.json`, or use an override in the admin.
- Admin message files (`apps/web/messages/admin/{en,zh}.json`) must have
  the same keys; `pnpm test` checks it.
- Public message files (`apps/web/messages/<locale>.json`, one per locale in
  `i18n/routing.ts`) must match `en.json` key for key, with the same ICU
  arguments and rich-text tags; `pnpm test` checks it. Adding a language means
  a new locale in `routing.ts` (`LANG_TAG`, `LOCALE_LABEL`, URL prefix) and a
  message file. The admin stays English and Chinese (`ADMIN_LOCALES`).
- After changes, run `pnpm check` and `pnpm test`.

## Landing changes

The maintainer wants finished work on `main` right away, visible in the dev
server they keep running from the main checkout. Do not leave it waiting in
an open PR.

1. Work on a branch (in a worktree if the main checkout is busy), commit
   with a Conventional Commit message (release-please reads them).
2. Run `pnpm check`, `pnpm test` and `pnpm build` (the build catches
   server/client component mistakes the type check misses; build in a
   worktree, not next to the running `pnpm dev`); check the change in the
   browser.
3. Push, open the PR with a Conventional Commit title (`feat(web): …`), and
   merge it at once: `gh pr merge <n> --squash --admin`. Squash, so each PR
   lands as one commit titled like the PR and the changelog lists it once
   (a merge commit plus the branch commits listed every change twice). `--admin` skips the required checks
   that are still running (the full refresh smoke test takes ~25 minutes);
   do not wait for them. Without `--delete-branch` (it would switch the
   local checkout); delete the remote branch with
   `gh api -X DELETE repos/qunqin24/opendock/git/refs/heads/<branch>`.
4. In the main checkout: `git pull --ff-only` on `main`, so the running
   `pnpm dev` picks the change up. Tell the maintainer it is live there.

Not this way: the release-please PRs (`chore: release x.y.z`,
`chore(cli): release x.y.z`, `chore(opencode-plugin): release x.y.z`) are merged only when the maintainer asks, and nothing here skips `pnpm check` / `pnpm test`.

## Documentation

- Next.js: https://nextjs.org/docs
- next-intl: https://next-intl.dev/docs
- Drizzle ORM: https://orm.drizzle.team/docs/overview
- Design notes for the rewrite: `docs/rewrite/DESIGN.md`
