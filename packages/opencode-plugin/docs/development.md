# How opencode-opendock works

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

What counts as installed (`Market.installed()` in `src/service.ts`): the packages
OpenCode lists, plus those only a config file has: still being downloaded, or
terminal-only plugins, which OpenCode keeps in `cli.json` and the terminal loads
itself. A plugin belongs to the project when a config in the opened folder or
any folder above it lists it, which is where OpenCode looks. A config file that
does not parse is never edited; the error names the file and line.

The Desktop page is a Psychoscript GUI plugin (`./gui-experimental` →
`gui/plugin.toml`, plain JavaScript, no build), which OpenCode
Desktop runs since 2.6 (Psychoscript is still experimental). `gui/init.js` is the
entry; `gui/lib/` holds the rest, loaded with `require("./…")`: `state.js` (host services, what is
known, loading), `actions.js`, `pictures.js`, the pages (`list.js`, `plugin-page.js`, `author-page.js`,
`installed-page.js`, sharing `rows.js`), and the plain helpers (`format.js`, `readme.js`, `strings.js`,
`styles.js`, `resume.js`, `notify.js` for the update toast). OpenCode reloads
plugins around an install, removal or update; `resume.js` keeps the place and the change under way in the
Store's memory, and the next run of the script takes them up. A reload stops the old script for good and
leaves its toasts on screen, so it closes them as it goes. A new module also goes into `files` in `package.json`; a test checks it. It calls the
server part's `opendock` RPC and OpenCode's own plugin check and update, and
draws a plugin's README from the HTML the site already sanitizes, converted to
Markdown (paragraphs of images, such as badges, are drawn as images).
OpenCode Desktop does not fetch a remote image for a package plugin, so
avatars and README images come from the server part's `images` RPC as data
URLs (`src/images.ts`: public https images only, each redirect checked too, at most 4 MB each). Small ones
(up to 256 KB: avatars, badges) are kept in memory and in
`$XDG_CACHE_HOME/opencode-opendock/images` (`~/.cache/…`); after a week one is still
shown and fetched again, after a month it is dropped. Its own
icons are in `gui/icons/`. Type-check it with
`tsc --noEmit -p gui` (part of `pnpm check`).

## Screenshots

The pictures in this folder (`market`, `plugin`, `installed`, `terminal`, each in `.en` and `.zh`) are used by
the two READMEs. They link to them by absolute URL, because npm and OpenCode Desktop show the README too.
Take new ones when a page changes noticeably, from an OpenCode with throwaway XDG directories.
