# opencode-searchall

**Search everything you and your agents said in OpenCode.** Every conversation, every folder, as fast as you type.

![Typing "lock timeout migration" finds a conversation titled "Ship invoices v2 schema"](assets/demo.gif)

OpenCode's built-in session search (`⌘⇧F`) only matches conversation titles. What you remember is almost never in
the title. You remember a phrase, an error message, a number an agent gave you last week in some project you can't
name anymore.

This plugin searches the conversations themselves.

## Install

Add it to `~/.config/opencode/opencode.json`:

```jsonc
{
  "plugins": ["opencode-searchall"]
}
```

That's it. OpenCode installs the package, and the first index builds in the background.

## Use

| | |
|---|---|
| `⌘⇧F` / `Ctrl+Shift+F` | Open search in OpenCode Desktop |
| Command palette | **Search conversations** |
| Composer | `/searchall lock timeout` |
| `↑` `↓` then `↵` | Open the conversation in a tab |

Type a few words you remember:

- **Substring, case-insensitive.** `bench` finds `JevBench`. `migrat` finds `migrations`.
- **All words first.** Conversations where a single message has every word come first. Below them, the ones that
  only match some of the words.
- **Exact phrases.** `"lock timeout"` in double quotes.
- **Newest or best match.** One toggle.
- **Subagents and archived conversations are included**, and marked.

![The search window](assets/search.png)

## What gets indexed

| Indexed | Not indexed |
|---|---|
| Your prompts | Tool calls and tool output |
| Agent replies | Reasoning |

Tool output and reasoning are about 99% of the bytes in an OpenCode database, and almost never what you are trying
to remember. Leaving them out is why the index is small and the results are readable.

## Numbers

Measured on an Apple silicon MacBook Pro, on a real history of **16,000 messages in 675 conversations**, inside a
OpenCode database of over 2 GB:

| | |
|---|---|
| First index | 8 seconds |
| One search | about 20 ms |
| Index on disk | 52 MB |
| Picking up new messages | on the next search |

## Privacy

Everything stays on your machine. The plugin makes no network requests. It reads OpenCode's database read-only and
never writes to it. The index is a local cache file you can delete at any time.

## How it works

The server part keeps a separate SQLite FTS5 index with the trigram tokenizer, which is what makes substring search
fast. The first run walks every conversation in small chunks so the OpenCode server stays responsive. After that,
each search first picks up messages written since the last one, including replies that were still streaming.

The desktop part is a command palette built with OpenCode's GUI plugin API. It talks to the server part over the
plugin RPC, so the same search is available to other clients.

The index lives at `$XDG_CACHE_HOME/opencode-searchall/index.db` (`~/.cache/…` by default). Delete it, or run
**Rebuild conversation search index** from the command palette, and it builds again.

## Options

```jsonc
{
  "plugins": [
    {
      "package": "opencode-searchall",
      "options": {
        "source": "/path/to/opencode.db", // default: $XDG_DATA_HOME/opencode/opencode.db
        "index": "/path/to/index.db"
      }
    }
  ]
}
```

## Without the desktop app

```sh
# Through the OpenCode server
opencode api post /api/rpc/searchall/search --data '{"input":{"query":"lock timeout migration"}}'

# From a terminal, no OpenCode running (needs Bun, in a checkout of this repo)
bun src/cli.ts lock timeout migration
bun src/cli.ts --relevance '"lock timeout"'
```

## Limits

Things you should know before you install it:

- **It replaces the default `⌘⇧F`.** OpenCode binds the same key to its title search, so this plugin takes the key
  while its command is bound to it. Rebind or unbind **Search conversations** in Settings → Shortcuts and the
  built-in search gets its key back.
- **It reads OpenCode's database layout directly**, because the API has no content search yet
  ([#41354](https://github.com/anomalyco/opencode/issues/41354)). It is written against OpenCode 2.4. A release that
  changes the storage layout can break indexing until the plugin is updated. It cannot damage your data: the
  database is opened read-only.
- **It opens the conversation, not the exact message.** The plugin API has no scroll-to-message.
- **Tested on macOS** with OpenCode Desktop 2.4.2. On other systems, set `source` if your database lives somewhere
  else.
- **The GUI plugin API is experimental.** The palette restyles the app's dialog frame; if a future version changes
  that markup, the window falls back to the standard dialog with a title bar.
- It needs the server's built-in SQLite (`bun:sqlite`), which standard OpenCode builds have.

## Development

```sh
bun install
bun test            # indexes a fictional database and searches it
bun run typecheck
bun run dev         # rebuilds the desktop bundle on change; the app reloads it
bun src/cli.ts some words
```

Point OpenCode at your checkout while you work on it:

```jsonc
{ "plugins": ["/absolute/path/to/opencode-searchall"] }
```

| Path | What it is |
|---|---|
| `src/store.ts` | Index, incremental sync, search, previews |
| `src/index.ts` | Server part: registers the RPC |
| `src/rpc.ts` | RPC contract shared by server and desktop |
| `src/gui.tsx` | Desktop part: the palette |
| `src/cli.ts` | Terminal search on the same index |
| `dist/gui-experimental.cjs` | The built desktop bundle. Committed, so a checkout works as a plugin without a build |
| `test/` | Tests, and the fictional database they and the videos run on |
| `promo/` | The recorder behind the demo GIF and the launch videos. See [promo/README.md](promo/README.md) |

## License

MIT
