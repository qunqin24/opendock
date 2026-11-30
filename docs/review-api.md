# Review API

[简体中文](review-api.zh-CN.md)

Jev, the classifier behind OpenDock, cannot settle every package. What it is
unsure about waits in the admin's **Review** page. The review API lets a
script or your own agent work through those queues with the same decisions
the admin offers.

- Base URL: `https://www.opendock.net` (or your own deployment)
- Machine-readable description: [`/api/v1/openapi.json`](https://www.opendock.net/api/v1/openapi.json) (no key needed; give it to your agent)
- Code: `apps/web/app/api/v1/`, keys in `apps/web/lib/api-keys.ts`

## Keys

An admin creates keys under **Settings → API keys** (`/admin/settings/api-keys`):
give the key a name (what will use it), click **Create key** and copy it. It
looks like `odk_` followed by 40 letters and digits and is shown **only
once**; OpenDock stores only its SHA-256.

The list shows when each key was created and last used. **Revoke** stops a
key at once. Create one key per agent or script, so you can revoke one
without touching the others.

Send the key on every request:

```http
Authorization: Bearer odk_…
```

- Actions taken with a key run as the admin who created it. The audit log
  (`/admin/audit`) records them under that admin, with the key's name.
- Each key may make 120 requests a minute.
- Decisions take effect on the public site right away (the site reloads
  overrides within 15 seconds).

## Queues

| Queue | Path | What it holds | How it is decided |
|---|---|---|---|
| Plugins | `/api/v1/review/plugins` | Packages Jev could not classify as an OpenCode plugin or not. They stay listed until decided. | `isPlugin: true / false` |
| Categories | `/api/v1/review/categories` | Plugins whose category Jev was unsure about | A category id |
| Excluded | `/api/v1/review/excluded` | Packages Jev hid as not being plugins | `isPlugin: true` restores, `false` keeps hidden |
| Submissions | `/api/v1/review/submissions` | Packages maintainers submitted at `/submit` that Jev could not settle | `accept` (optionally with a category) or `reject` |
| Category requests | `/api/v1/review/category-requests` | Maintainers asking to move their plugin to another category | `accept` or `reject` |

A decided item leaves its queue.

## Endpoints

### `GET /api/v1/review`

How many items wait in each queue.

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

The category ids to use in decisions.

```json
{ "items": [{ "id": "memory", "label": "Memory & Context", "labelZh": "记忆与上下文", "description": "Cross-session memory, …" }] }
```

### `GET /api/v1/review/{queue}`

One page of a queue. Query parameters:

| Parameter | Default | Meaning |
|---|---|---|
| `page` | `1` | Page number |
| `pageSize` | `20` | 1 to 100 |
| `q` | – | Only items whose name or description contains this |
| `readme=1` | – | Plugins, categories, excluded only: include the README (first 6000 characters) |

The plugin queues (`plugins`, `categories`, `excluded`) are sorted by monthly
downloads, highest first. An item:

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

- `category` is what the site shows now; `categorySource` says where it came
  from (`rules`, `jev`, `curated`).
- `jevCategory` / `jevCategoryP`: Jev's pick and how sure it was (0 to 1).
- `pluginP`: how likely Jev thinks the package is an OpenCode plugin.
- The public page is `https://www.opendock.net/plugins/{slug}`.

Submissions and category requests come oldest first and carry an `id` used to
decide them. A submission has `packageName`, `version`, `title`,
`description`, `npmUrl`, `repoUrl`, `keywords`, `category`, `jevCategory`,
`pluginP`, `manifestSignal`, `error` and `createdAt`. A category request has
`packageName`, `slug`, `title`, `description`, `category` (now), `current` (when
asked), `requested`, `reason` (the maintainer's words), `jevCategory`,
`requestedP`, `currentP` and `createdAt`.

Every list response has `total`, `page`, `pageSize` and `items`.

### `POST /api/v1/review/plugins` and `POST /api/v1/review/excluded`

```json
{
  "decisions": [
    { "name": "@dietrichgebert/ponytail", "isPlugin": true },
    { "name": "some-cli-tool", "isPlugin": false }
  ]
}
```

`isPlugin: false` hides the package from the site; `true` keeps it listed (or
restores it, in `excluded`). The decision survives future crawls, whatever
Jev says then. Up to 500 decisions per request; all are checked before any is
applied. Response: `{ "applied": 2 }`.

### `POST /api/v1/review/categories`

```json
{ "decisions": [{ "name": "@cortexkit/magic-context", "category": "memory" }] }
```

Sets each plugin's category. Sending the category it already has also counts
as a decision: the plugin leaves the queue. Up to 500 per request.

### `POST /api/v1/review/submissions/{id}`

```json
{ "decision": "accept", "category": "tools" }
```

`accept` lists the package (in `category` if given, else the category it was classified in);
`reject` turns it down. Response: `{ "id": "…", "decision": "accept" }`.

### `POST /api/v1/review/category-requests/{id}`

```json
{ "decision": "accept" }
```

`accept` moves the plugin to the requested category; `reject` keeps it where
it is.

## Errors

Errors are JSON: `{ "error": "…" }`.

| Status | When |
|---|---|
| 400 | Malformed body, unknown category, more than 500 decisions |
| 401 | No key, a malformed key, or an unknown or revoked key |
| 403 | The key does not have the `review` scope |
| 404 | Unknown queue, plugin, submission or request |
| 409 | The submission or request was already decided |
| 429 | More than 120 requests in a minute; wait and retry |
| 503 | The server has no database configured |

## Example

```bash
KEY=odk_...
BASE=https://www.opendock.net

# What is waiting
curl -s -H "Authorization: Bearer $KEY" $BASE/api/v1/review

# Five undecided packages, with their READMEs
curl -s -H "Authorization: Bearer $KEY" "$BASE/api/v1/review/plugins?pageSize=5&readme=1"

# Decide two of them
curl -s -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"decisions":[{"name":"@dietrichgebert/ponytail","isPlugin":true},{"name":"some-cli-tool","isPlugin":false}]}' \
  $BASE/api/v1/review/plugins
```

## Notes for an agent

- Read before deciding: the description, the README (`readme=1`), the npm
  page and the repository. An OpenCode plugin is loaded by OpenCode itself
  (listed under `plugin` in `opencode.json`, or a package that exports
  OpenCode hooks or tools); a CLI, MCP server or library that only mentions
  OpenCode is not one.
- When unsure, leave the item in the queue. A person will see it in the admin.
- Work in pages and stay under 120 requests a minute.
- Keep the key in a secret store, not in a prompt or a repository.
