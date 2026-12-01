# OpenDock CLI

[简体中文](cli.zh-CN.md)

`opendock` runs every admin task of an OpenDock site from the command line:
plugins and overrides, the review queues, submissions and category
requests, Jev, the data refresh, the audit log and analytics. It is made for
scripts and AI agents: output is JSON, errors are JSON with an exit code,
and `opendock commands` describes every command.

Code: [`packages/cli`](../packages/cli). Node 22 or newer, no dependencies.

## Setup

1. In the admin, open **Settings → API keys** and create a key. It is shown
   once; it can do everything an admin can, except manage keys, sessions and
   the password. Revoke it there when it is no longer needed.
2. Install the CLI from npm ([`opendock-cli`](https://www.npmjs.com/package/opendock-cli)) and log in:

   ```bash
   npm install -g opendock-cli
   opendock login --url https://www.opendock.net --key odk_…
   ```

   Without installing: `npx opendock-cli …`. From a checkout of this
   repository: `node packages/cli/bin/opendock.mjs …` (or `pnpm opendock …`).

`login` checks the key and saves the site and key in
`~/.config/opendock/config.json` (mode 0600). Alternatively set
`OPENDOCK_URL` and `OPENDOCK_API_KEY`, or pass `--url` and `--key` on any
command. Flags win over environment variables, which win over the file.
The saved key is only sent to the site it was saved with: pointing a command
at another site needs that site's key (`--key` or `OPENDOCK_API_KEY`).

Everything a key does is recorded in the audit log under the admin who
created it.

## Output and exit codes

| Exit | Meaning | Output |
|---|---|---|
| 0 | Done | JSON on stdout (`--pretty` indents it); `{"ok":true}` when the API returns nothing |
| 1 | Bad usage (unknown command or option, missing argument) | `{"error": "…"}` on stderr, nothing was sent |
| 2 | The site refused (4xx: unknown plugin, already decided, bad key …) | `{"error": "…", "status": 404}` on stderr |
| 3 | The site could not be reached or failed (5xx) | `{"error": "…"}` on stderr |

## Commands

Run `opendock help <command>` for options, or `opendock commands` for all of
them as JSON. Option values: `<true|false|null>` where `null` hands the value
back to the data (or to Jev); text options take `null` to clear them.

### Overview

| Command | What it does |
|---|---|
| `whoami` | The admin account the key acts as |
| `overview` | Totals, health, categories, top plugins, installs |
| `categories` | Category ids, names and plugin counts |
| `installs [--days 7\|30\|90]` | Installs reported by the OpenCode plugin manager |
| `updates [--force]` | Running version and the latest release |
| `audit [--action --q --page --page-size]` | The audit log, newest first |

### Plugins

| Command | What it does |
|---|---|
| `plugins list [--q --category --health --compat --source --sort --featured --blocked --overridden --page --page-size]` | Search every package, including hidden ones |
| `plugins set <name> [--category --featured --blocked --is-plugin --title --description-zh --note]` | Override what the site shows; only the options given change |
| `plugins reset <name>` | Remove every override of a package |
| `plugins bulk <action> <name>…` | `feature`, `unfeature`, `block`, `unblock`, `category` (with `--category`), `reset`, `confirm-plugin`, `exclude-plugin` on up to 500 packages |

### Review

Jev's three queues: **plugins** (Jev could not tell whether the package is
an OpenCode plugin; it stays listed until decided), **categories** (Jev was
unsure of the category), **excluded** (Jev hid it as not a plugin).

| Command | What it does |
|---|---|
| `review counts` | How many items wait in each queue |
| `review list <plugins\|categories\|excluded> [--q --page --page-size]` | One page of a queue, most downloaded first, with Jev's probabilities |
| `review confirm <name>…` | These are OpenCode plugins: keep them listed (or restore them) |
| `review exclude <name>…` | These are not plugins: hide them |
| `review category <name> <category>` | Settle a plugin's category (keeping the current one also settles it) |
| `submissions list` / `submissions accept <id> [--category]` / `submissions reject <id>` | Packages maintainers submitted |
| `requests list` / `requests accept <id>` / `requests reject <id>` | Maintainers' category change requests |
| `reports list` / `reports resolve <id> [--note]` / `reports dismiss <id> [--note]` | Data error reports from the site; fix the data (`plugins set`, or the next refresh), then resolve |

### Jev

| Command | What it does |
|---|---|
| `jev status` | Settings, coverage, queues and the current run |
| `jev run [--all]` | Classify new and changed packages (`--all`: every package) |
| `jev cancel` | Stop the running run |
| `jev settings show` | Endpoint, model, concurrency, thresholds |
| `jev settings set [--api-key --endpoint --model --concurrency --category-threshold --plugin-no-threshold --plugin-yes-threshold]` | Change them |
| `jev log [--kind --outcome --run --q --page --page-size]` / `jev log-entry <id>` | What Jev was asked and answered |

### Data refresh

| Command | What it does |
|---|---|
| `refresh status` | The latest run, its log, history, the schedule and the pipeline steps |
| `refresh run [--refresh-only]` / `refresh cancel` | Run the pipeline now (refresh, about 20 minutes, then Jev with a retry round and the missing translations) / stop the step running; the published data stays until a refresh succeeds |
| `refresh run-log <id>` | One past run with its log |
| `refresh settings show` | Schedule, translation, GitHub token status |
| `refresh settings set [--enabled --hour --minute --translate --auto-jev --auto-translate --github-token]` | Change them (times in UTC); `--auto-jev` / `--auto-translate` turn the pipeline's later steps on or off |

### Translated descriptions

| Command | What it does |
|---|---|
| `translations status` | How many descriptions each language has, and the current or last run |
| `translations run [--only ja,de]` | Translate every missing description now (the daily refresh does up to 500 per language) |
| `translations cancel` | Stop; what was translated so far stays |

### Analytics

| Command | What it does |
|---|---|
| `analytics show` | Umami settings |
| `analytics set [--snippet \| --script-url --website-id] [--domains]` | Set Umami from its tracking code or the fields; empty values turn it off |

### The CLI itself

| Command | What it does |
|---|---|
| `version` (or `--version`) | This CLI's version and the latest on npm (`updateAvailable`) |
| `upgrade [--check]` | Install the latest version with `npm install -g` (`--check`: only report) |

The CLI's version follows the site's: each OpenDock release publishes
`opendock-cli` with the same number. `opendock updates` is about the site:
it compares the server's version with the latest OpenDock release.

### Anything else

`opendock api <METHOD> <path> [--data '<json>'] [--query 'a=1&b=2']` sends
any request to the admin API, for example
`opendock api GET /api/admin/overview`.

## Examples

```bash
# What needs attention
opendock review counts
opendock refresh status --pretty

# Work through undecided packages
opendock review list plugins --page-size 20
opendock review confirm @scope/real-plugin another-plugin
opendock review exclude some-cli-tool

# Settle categories
opendock review list categories --page-size 20
opendock review category @cortexkit/magic-context memory

# Correct one plugin
opendock plugins set @scope/pkg --category tools --title "Better name"
opendock plugins reset @scope/pkg
```

## Notes for an agent

- Start with `opendock commands` to see every command and option.
- Before deciding whether a package is an OpenCode plugin, read its
  description, npm page and repository (`npmUrl`, `repoUrl` in the list
  output). A plugin is loaded by OpenCode itself (listed under `plugin` in
  `opencode.json`, or a package exporting OpenCode hooks or tools); a CLI,
  MCP server or library that only mentions OpenCode is not one.
- Leave items you are unsure about in the queue; a person sees them in the admin.
- Decisions take effect on the public site right away. `plugins reset` undoes
  an override.
- `refresh run` and `jev run --all` are long and use outside services; run
  them when asked, not on a loop.
- Keep the key out of prompts, logs and repositories.
