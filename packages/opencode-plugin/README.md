# opencode-opendock

The [OpenDock](https://www.opendock.net) plugin market inside OpenCode: browse
every OpenCode plugin on OpenDock, install it, update it and remove it without
leaving OpenCode or editing a config file, in the terminal or in OpenCode
Desktop's Settings. Or ask the agent to find one.

Needs OpenCode 2 (tested with 2.6).

## Install

```sh
opencode plugin add opencode-opendock
```

Then restart OpenCode. OpenCode Desktop asks once whether to enable the
OpenDock page and lets it "send actions and mutations to OpenCode servers"
(`server-write`): that is how the page installs, updates and removes plugins.

## Use

| In OpenCode | What it does |
|---|---|
| `/market` | Browse and search every plugin. Words after the command start a search (`/market git commit`). Enter opens a plugin: install it for all projects or only this one, update it, remove it. `ctrl+o` shows what is installed, `ctrl+r` reloads the catalog. |
| `/market-installed` | What is installed, which plugins have an update (`ctrl+u` updates all), and removing the ones you no longer use. |
| OpenCode Desktop: Settings › Plugin Market (插件市场) | Search; filter by installed or outdated plugins, category and OpenCode version; sort by rank, downloads, stars, last update or name; a list or cards (both remembered). Open a plugin for its README, facts, recent versions and links, or its author's page. Install it for all projects or only the project of the last session or draft you had open, update one or all, remove it. "Browse OpenDock plugins" in the command palette and `/market [words]` in the composer open it. |
| OpenCode Desktop: Settings › Installed plugins (已安装插件) | Every npm plugin this OpenCode loads, for all projects and for the open project: its version and the newer one, failed plugins with their error. Check for updates, update one or all, remove. `/market-installed` opens it. |
| Ask the agent | "Find me a plugin that writes commit messages." The agent has `opendock_search`, `opendock_plugin`, `opendock_install` and `opendock_remove`; installing and removing ask for your permission first. |

Both terminal commands are also in the command palette (`ctrl+p`), under OpenDock.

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
`src/tui.ts` (the `/market` dialogs), `gui/` (the Desktop Settings page) and
`src/rpc.ts` (the contract between the server part and the other two).
OpenCode provides `@opencode/plugin` at run time; the dependency is there for
its types.
Tests: `node --test packages/opencode-plugin/test/*.test.ts` from the
repository root.

The Desktop page is a Psychoscript GUI plugin (`./gui-experimental` →
`gui/plugin.toml`, plain JavaScript in `gui/init.js`, no build), which OpenCode
Desktop runs since 2.6 (Psychoscript is still experimental). It calls the
server part's `opendock` RPC and OpenCode's own plugin check and update, and
draws a plugin's README from the HTML the site already sanitizes, converted to
Markdown (paragraphs of images, such as badges, are drawn as images).
OpenCode Desktop does not fetch a remote image for a package plugin, so
avatars and README images come from the server part's `images` RPC as data
URLs (`src/images.ts`: public https images only, at most 4 MB each). Its own
icons are in `gui/icons/`. Type-check it with
`tsc --noEmit -p gui` (part of `pnpm check`).

## License

MIT
