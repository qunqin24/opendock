# OpenDock for OpenCode

English · [简体中文](https://github.com/qunqin24/opendock/blob/HEAD/packages/opencode-plugin/README.zh-CN.md)

A plugin market inside OpenCode. Browse every plugin listed on
[OpenDock](https://www.opendock.net), install one with a click, and update or
remove it later, without leaving OpenCode or editing a config file. It works in
OpenCode Desktop, in the terminal, and by asking the agent.

![The Plugin Market page in OpenCode Desktop's settings, with search, filters and an Install button on every plugin](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/market.en.png)

## Install

Needs OpenCode 2 (tested with 2.6). Run this in a terminal, not inside OpenCode:

```sh
opencode plugin add opencode-opendock
```

Then restart OpenCode. OpenCode Desktop asks once whether to enable OpenDock:
choose **Enable**. The permission it lists, "Send actions and mutations to
OpenCode servers", is how the page installs, updates and removes plugins.

## In OpenCode Desktop

Open **Settings**. Two new pages are in the sidebar.

### Plugin Market

Find a plugin and install it.

- **Search** by name or by what a plugin does, and filter by category, OpenCode
  version, or what you have installed.
- **Sort** by ranking, downloads, stars, last update or name, as a list or as cards.
- **Open a plugin** to read its README, see its stars, downloads, health and
  recent versions, and go to its author's other plugins.
- **Install** it for all projects, or only for the project you have open.

![A plugin's page: README, facts, recent versions and the install button](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/plugin.en.png)

### Installed plugins

See every npm plugin this OpenCode loads and its version. Check for updates,
update one or all of them, or remove what you no longer use. A plugin that failed
to load shows its error here. When updates are out, a notice says so, at most once a
day.

![The Installed plugins page, with versions, a Check for updates button and a Remove button on each plugin](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/installed.en.png)

You can also type `/market` or `/market-installed` in the composer to open these pages.

## In the terminal

| Type | What you get |
|---|---|
| `/market` | Every plugin, in ranking order |
| `/market git` | Plugins that match your words |
| `/market-installed` | What is installed and what has an update |

Press Enter on a plugin to see what it does and install, update or remove it.

![Searching with /market git in the terminal, then a plugin with its install options](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/terminal.en.png)

In the plugin list, `ctrl+o` switches to installed plugins and `ctrl+r` reloads the
catalog. In the installed list, `ctrl+u` updates everything. Both commands are also in
the command palette (`ctrl+p`), under OpenDock.

## Ask the agent

Say what you need in a normal message:

> Find me a plugin that writes commit messages.

The agent searches OpenDock and tells you what it found. It asks for your
permission before it installs or removes anything.

## Good to know

- **All projects or one project.** "All projects" writes to your global OpenCode
  config. "This project only" adds the plugin to `.opencode/opencode.jsonc` in the
  project and keeps your comments and formatting.
- **OpenCode 1 plugins.** Plugins written only for OpenCode 1 do not load in
  OpenCode 2. The market lists them but does not install them.
- **Remote servers.** Plugins are installed where the OpenCode server runs, so this
  also works when your terminal is attached to a remote one.
- **Languages.** Plugin descriptions come in English, 简体中文, 繁體中文, 日本語,
  한국어, Español, Français, Deutsch, Português and Русский, when OpenDock has a
  translation. The terminal follows your system language.

## Options

Optional. To set them, write the plugin in `~/.config/opencode/opencode.json` like this:

```jsonc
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

## Uninstall

```sh
opencode plugin remove opencode-opendock
```

Plugins you installed with it stay installed.

## More

- [Report a problem](https://github.com/qunqin24/opendock/issues)
- [How it works and how to develop it](https://github.com/qunqin24/opendock/blob/HEAD/packages/opencode-plugin/docs/development.md)
- MIT license
