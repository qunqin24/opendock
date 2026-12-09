# opencode-opendock

The [OpenDock](https://www.opendock.net) plugin market inside OpenCode: browse
every OpenCode plugin on OpenDock, install it, update it and remove it without
leaving OpenCode or editing a config file. Or ask the agent to find one.

Needs OpenCode 2.

## Install

```sh
opencode plugin add opencode-opendock
```

Then restart OpenCode.

## Use

| In OpenCode | What it does |
|---|---|
| `/market` | Browse and search every plugin. Words after the command start a search (`/market git commit`). Enter opens a plugin: install it for all projects or only this one, update it, remove it. `ctrl+o` shows what is installed, `ctrl+r` reloads the catalog. |
| `/market-installed` | What is installed, which plugins have an update (`ctrl+u` updates all), and removing the ones you no longer use. |
| OpenCode Desktop | **Settings › OpenDock**: search, categories, sorting, a list or card view, details, and install / update / remove buttons. The command palette entry "Browse OpenDock plugins" and `/market` in the composer open it. |
| Ask the agent | "Find me a plugin that writes commit messages." The agent has `opendock_search`, `opendock_plugin`, `opendock_install` and `opendock_remove`; installing and removing ask for your permission first. |

Both commands are also in the command palette (`ctrl+p`), under OpenDock.

- **All projects** runs `opencode plugin add`, which writes the global
  `opencode.json` (or `cli.json` for a plugin that only has a TUI part).
- **Only this project** adds the package to `.opencode/opencode.jsonc` in the
  project, keeping its comments and formatting.
- Plugins written only for OpenCode 1 do not load in OpenCode 2. The market
  lists them but does not install them.
- Installs run where the OpenCode server runs (the server part does the work),
  so they also work when the terminal is attached to a remote server.
- The descriptions are in your language when OpenDock has them (English,
  简体中文, 繁體中文, 日本語, 한국어, Español, Français, Deutsch, Português,
  Русский), taken from `LANG`. The plugin's own words are English or Chinese.

## Options

```jsonc
// ~/.config/opencode/opencode.json
{
  "plugins": [
    { "package": "opencode-opendock", "options": { "locale": "ja" } }
  ]
}
```

| Option | Default | |
|---|---|---|
| `locale` | from `OPENDOCK_LOCALE`, `LC_ALL`, `LANG` | Language of descriptions and category names |
| `site` | `https://www.opendock.net` | Another OpenDock instance |

## How it works

The catalog comes from OpenDock's public, read-only API (no key):

| Endpoint | |
|---|---|
| `GET /api/v1/catalog?locale=` | Every plugin, compact, in ranking order. The plugin keeps it with its ETag and revalidates it every ten minutes. |
| `GET /api/v1/plugin?name=&locale=&readme=` | One plugin in full, with how to install it; `readme=1` adds the README rendered as HTML |
| `GET /api/v1/search?q=&category=&compat=&sort=&limit=&locale=` | Ranked search, as on the site |
| `GET /api/v1/author?login=&locale=` | One author: GitHub profile, totals and every plugin they publish |
| `GET /api/v1/categories?locale=` | Categories and how many plugins each has |

The package has four parts: `src/index.ts` (server: RPC and agent tools),
`src/tui.ts` (the `/market` dialogs), `src/gui.tsx` with `src/gui/` (the
desktop Settings page, built into `dist/gui-experimental.cjs` by
`pnpm --filter opencode-opendock build`; run `vite build --watch` in the
package while working on it) and `src/rpc.ts` (the contract between them).
The desktop page uses the app's own components and `--v2-*` theme tokens.
Tests: `node --test packages/opencode-plugin/test/*.test.ts` from the
repository root.

## License

MIT
