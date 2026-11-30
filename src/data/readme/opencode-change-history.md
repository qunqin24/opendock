# OpenCode Change History

English · [简体中文](./README.zh-CN.md)

View the file changes recorded for the current [OpenCode](https://opencode.ai/) terminal session, with per-file totals, edit history, and diffs.

**No Git. No Snapshots. No Extra Storage.** Change history is derived in memory from OpenCode's existing session records, even in projects without Git.

## Features

- A **Changes** sidebar with cumulative line counts, an additions/deletions bar, a collapsible file tree, rolling count updates and a brief highlight on files that just changed.
- A **Change history** dialog with a per-file timeline, native unified diffs, exact full-write volume, reconstructed edit/patch diffs, subagent task changes, and clearly labeled partial previews.
- Updates as OpenCode records tool results, with manual refresh and support for staged undo, redo, and committed undo.
- Support for native OpenCode V2 tool results and recognized V1 tool records migrated into V2.

## UI overview

| Where | What you see |
| --- | --- |
| Session sidebar → **Changes** | Session totals and the files with recorded changes. Files outside the session directory are grouped under **Other files**. |
| **Change history** in a wide terminal | Files on the left; the selected file's numbered edit history and diff on the right. Drag the divider to resize the file list. |
| **Change history** in a narrow terminal | One pane at a time. Open a file to see its history and diff, then use **‹ Files** to return. |

## Install from npm

Use **OpenCode CLI v2.4.2**, the compatibility target for this release. Install the plugin with:

```sh
opencode plugin add opencode-change-history@latest
```

Or add the same entry to `~/.config/opencode/cli.json` (or `$XDG_CONFIG_HOME/opencode/cli.json`), preserving your other settings:

```json
{
  "plugins": ["opencode-change-history@latest"]
}
```

OpenCode installs the package and loads its `./tui` TSX entry. This is a TUI-only plugin, so configure it in `cli.json`. A global npm installation, separate service, and build step are unnecessary. OpenCode watches `cli.json`; use `/reload` if you need to force a reload.

## Usage

1. Open or create a session and show the session sidebar to see **Changes**.
2. Select **View details ›**, enter `/changes`, or choose **Session change history** in the command palette. The shortcut is `<leader>` then `h` (`Ctrl+X` then `h` with the default Leader). Clicking a file in the sidebar opens its latest recorded edit directly.
3. Use `Tab` / `Shift+Tab` to change focus. In the file list, use the arrow keys to navigate, `Enter` to open a file, `v` to toggle the tree/list view, and `s` to change sorting. In the timeline, click a numbered edit or use `←` / `→` and `Home` / `End`. In the diff, use the arrow keys to pan. `Page Up` / `Page Down` scroll the file list when it has focus, and the diff otherwise. Press `r` to refresh or `Esc` to close the dialog.

## Update

The installation example uses `@latest` so OpenCode can manage updates. If you pin a version in `cli.json`, update it by replacing it with a newer compatible version. See [OpenCode's plugin documentation](https://opencode.ai/docs/plugins#manage).

## Disable or uninstall

- **Disable temporarily:** add `"-opencode-change-history"` after the installation entry in `cli.json`. Remove the disable entry to enable it again.
- **Uninstall:** remove the installation and any disable entries from `cli.json`, or run `opencode plugin remove opencode-change-history@latest` (substitute the exact specifier you installed if different) and remove any disable entry. OpenCode may retain its own package cache and UI preferences. Your session history stays in OpenCode.

## How it works

The plugin pages through the current session's messages using the public OpenCode V2 client. It extracts file operations and verified file reads from successful tool results and aggregates them in memory. Tool-completion events trigger incremental updates. Switching sessions drops the previous session's in-memory history; reconnecting or refreshing reloads it from OpenCode.

The project measures **operation volume**, not the net difference between the first and last version of a file:

- A successful `write` counts the complete submitted content as written lines. A creation and an overwrite both contribute their full content, because that is what the operation wrote.
- An `edit` contributes the lines added or removed by its replacement.
- A `patch` / `apply_patch` contributes its `+` and `-` lines, including repeated updates to one path, moves, and empty-file creation.
- A deletion contributes the lines removed when a native Diff or a verified earlier state provides them.

Complete `write` input is the primary evidence for write volume. Complete `Read` results still supply baselines for `edit` and `patch` replay, and for an optional comparison with the old file when one is available. Both OpenCode Read formats are recognized: migrated `display` metadata with `lineStart`/`lineEnd`/`totalLines`, and the V2 numbered format verified against the requested `offset`/`limit`. Reads that end exactly at the limit are treated as partial, never as a complete file.

When a later complete `Read` verifies a file, the engine can reverse earlier invertible edits and patches to verify the state they produced. A `Read` that contradicts an otherwise unverifiable chain is reported as `baseline_conflict`; write volume is not rewritten by that comparison.

Diffs are produced by a linear-space Myers implementation with a work budget. Disjoint whole-file rewrites take an exact fast path. If the budget is exhausted, the result is a valid coarse Diff and its counts are marked approximate (`~`) with reason `diff_budget_exceeded`; degraded results are never presented as exact. CRLF, empty files, missing final newlines, repeated lines, and large files are handled explicitly.

A `write` is displayed as **Full write** (or **New file** for a creation): the complete submitted content as an all-add block. It is not a comparison with the previous file. When a verified earlier state exists, the old-file comparison remains available in the reconstruction engine but does not change the operation-volume counts.

See [`docs/reconstruction-audit.md`](./docs/reconstruction-audit.md) for the source audit, state model, reason codes and the remaining upstream limitations.

The plugin doesn't use Git, snapshots, the working tree, or the OpenCode database to reconstruct changes. OpenCode manages the installation cache and saves the dialog's splitter width when you resize it. The plugin stores no separate change history.

### Development diagnostics

Set `OPENCODE_CHANGE_HISTORY_DEBUG=1` to log a content-free reconstruction summary and one line per incomplete or partial record. Each record includes a stable reason code such as `truncated_input`, `truncated_read`, `baseline_conflict`, `ambiguous_replace`, `partial_diff`, or `diff_budget_exceeded`, plus its baseline kind, count quality, and Diff quality. File contents are never logged.

## Counting rules

- **`+` is written lines**, not the net addition from the first version to the last. A `write` counts its complete submitted content; an `edit` or `patch` counts its added lines. Repeating the same full write counts its content again, because it is another write operation.
- **`-` is removed lines**, contributed by `edit`, `patch`, and deletion operations. A full `write` contributes `-0` because this view does not claim to know the old file's delta.
- Totals measure work recorded over time. Adding 10 lines and later removing those same lines counts as **+10 / −10**.
- Successful `edit`, `patch`, `write`, migrated `apply_patch`, and tools such as Code Mode `execute` with explicit file-change metadata can contribute. Failed or unfinished calls and shell commands without structured file-change results do not count.
- Exact counts come from complete structured tool input, recorded native data, or a verified before/after state where that state is the metric. **Reconstructed** counts for edits/patches are exact and are not shown with `~`.
- `~` marks a genuinely approximate value, such as truncated write content or a coarse Diff produced after the resource budget was exhausted. An approximate value never hides an unknown record: a total can show `+~12?`.
- `?` means at least one record's counts are unknown, for example missing write content or a deletion whose old line count is unavailable. Unknown counts are shown even when other records have exact or estimated values.
- **No Changes** means an operation was confirmed to write no text; an empty `write` is shown as **Empty file write**. A same-content overwrite is still a full write under operation-volume semantics.
- **Partial** marks records lacking a complete Diff; those records can still have exact line counts. Previews synthesized from tool input are labeled and cannot confirm changes.
- Staged undo hides the affected history until redo. Committed undo removes the history whose messages OpenCode deleted. Forks show the history OpenCode copied. Subagent file changes are included under the parent task message when the task result exposes the child session ID; the child session directory, revert boundary and file operations are respected.

## Known limitations

- OpenCode does not record a native Diff for `write`. The operation volume is still exact for complete submitted content, but a comparison with the old file is unavailable unless an earlier complete `Read` or `write` established the old state.
- Truncated or missing write content cannot provide an exact full volume. It is shown with `~` (estimated from the recorded fragment) or `?` when no content exists.
- Formatting is not recorded as a separate tool result. Write volume reflects the submitted content, not necessarily the formatted file on disk. A later complete `Read` can prove the formatted result, but it does not rewrite the operation volume.
- Edits made outside the session's recorded tools are invisible. Shell changes without metadata, and file changes a tool made before failing, cannot be reconstructed. A later `Read` that contradicts the replayed chain is reported as `baseline_conflict`.
- Very large rewrites are usually exact through the disjoint fast path. If the Diff work budget is exhausted for a partially overlapping rewrite, counts are marked `~` with reason `diff_budget_exceeded`; they are never presented as exact.
- Reads with a requested limit that is fully consumed are treated as partial because the file may continue. They are not used as complete baselines.
- Code Mode limits how many changes it records and how large patches can be. Subagent sessions deeper than four nested task levels are not followed, and deleted or inaccessible child sessions are skipped.
- Paths are normalized lexically. Unrecorded working directories, symlinks, and aliases across environments cannot be resolved retroactively. Moves with both paths recorded appear under the destination.

## Compatibility

This release targets **OpenCode CLI v2.4.2** (OpenCode V2, OpenTUI 0.9.9, Solid 1.9.17). Other OpenCode versions and platforms are not covered by the release verification. OpenCode V1 is not supported as a host. This package has no Desktop or web UI.

## Local development and testing

From the repository root, use Bun 1.4.2, Node.js/npm, and `tar`:

```sh
bun install --frozen-lockfile
bun test
bun run check
npm pack --dry-run
archive=$(npm pack)
node scripts/check-package.mjs "$archive"
```

To load the source for one launch, run this from the project you want to open. Substitute the absolute path to the plugin repository:

```sh
OPENCODE_CLI_CONFIG_CONTENT='{"plugins":["/absolute/path/to/opencode-change-history"]}' opencode
```

The parser in `src/core/` processes session messages and tool results without importing the SDK or the TUI runtime. `src/session-history.ts` connects it to the SDK, and `src/tui.tsx` registers the sidebar and dialog command. See the [OpenCode TUI plugin guide](https://opencode.ai/docs/build/plugins/cli) and the [changelog](./CHANGELOG.md).

## License

[MIT](./LICENSE)
