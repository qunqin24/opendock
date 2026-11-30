# opencode-goal

[![CI](https://github.com/aron98/opencode-goal/actions/workflows/ci.yml/badge.svg)](https://github.com/aron98/opencode-goal/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@aron98/opencode-goal)](https://www.npmjs.com/package/@aron98/opencode-goal)

Claude Code's `/goal` for OpenCode, for both **1.x** and **2.x**: set a condition, and the agent keeps working, turn
after turn, until an independent evaluator says the condition holds. A live timer shows how long the goal has been
running.

```
/goal all tests in test/ pass and `npm run lint` is clean
```

```
◎ /goal · 12m 05s          while the loop runs
◎ /goal halted · 14m 40s   loop stopped, goal still set (send any message to resume)
◎ /goal met · 21m 13s      condition holds; the timer stops
```

## Why this exists

Claude Code's `/goal` changed how long tasks get done: instead of babysitting an agent that stops every few turns to
report progress, you state what "done" means and let it run until that is demonstrably true. I wanted the same in
OpenCode, with three requirements:

1. **Works on OpenCode 1.x and 2.x.** Both lines are in use, and their plugin APIs are completely different.
2. **A visible timer**, like Claude Code's `◎ /goal active` indicator, so you can see at a glance that a goal is
   running and for how long.
3. **No turn or token limit.** The agent keeps going (including waiting for its background shells) until the goal is
   met.

Nothing that existed met all three (checked November 2026):

- **OpenCode 2.2+'s built-in `/goal`** has the right shape, but stops after a hidden limit of 50 rounds, pauses after
  30 minutes of waiting on background work, shows no timer (only `◎ goal`), and does not exist on 1.x.
- **Third-party goal plugins** (for example `opencode-goal-plugin`, `@bybrawe/opencode-goal`) work on both lines, but
  default to turn, token, time or cost budgets and have no prompt timer (at best a sidebar or the session title).
- **Ralph-loop plugins** (`opencode-ralph-loop`, oh-my-openagent's loop) cap iterations, rely on the agent printing a
  `DONE` marker, and mostly target 1.x only.

### Design decisions

- **An independent evaluator, not self-report.** The agent saying "done" is not evidence. As in Claude Code, a
  separate model call reads the conversation and the condition after every turn and decides. It cannot run tools, so
  it judges only evidence the agent put into the conversation, and the agent is told so.
- **The small model judges.** Checking a condition is a cheap classification task; your `small_model` keeps the
  overhead low. It falls back to the session's model when the history is too large for the small one.
- **No limits, but a no-progress guard.** An unbounded loop needs a brake for the one failure mode that wastes time
  without doing anything: an agent that just talks. Three turns in a row without a tool call halt the loop, exactly as
  in Claude Code. Write a cap into the condition if you want one ("… or stop after 20 turns"); the evaluator sees the
  turn count and elapsed time.
- **Halt, don't discard.** Interrupting (Esc), a failed turn, no progress, or an OpenCode restart halt the loop but
  keep the goal and its timer. Your next message resumes it. A goal you wrote carefully is never thrown away by
  accident; only `/goal clear` or a verdict ends it.
- **Same loop, native hooks.** On 2.x the loop runs in the `experimental.idle` session hook (the equivalent of Claude
  Code's Stop hook: a continuation admitted there runs in the same execution, and the session wakes again when its
  background shells or subagents finish). On 1.x it runs on the `session.idle` event. The decision logic is shared and
  version-independent.
- **One package, one install entry per line.** Each entry module exports both the 1.x and the 2.x entry point, and
  loads only the adapter for the host it runs in.
- **State in plain files.** One JSON file per session is readable by the server half and the TUI half on both lines,
  and survives restarts.

## How it works

After every turn the agent finishes, a small model reads the conversation and answers with one verdict:

| Verdict | What happens |
|---|---|
| `not_met` + reason | The agent is told to continue, with the reason and a suggested next step. A short `◎ Goal not met: …` notice shows in the transcript. |
| `met` + evidence | The goal is recorded as achieved; the timer stops. |
| `impossible` + reason | The goal is recorded as failed (only the user can unblock it); the timer stops. |
| `wait` (2.x) | A background shell the goal depends on is still running; the check runs again when it finishes. |

The evaluator calls no tools, so it judges only what the conversation shows. The agent is told to show evidence.

**There is no turn, token or time limit.** The loop only ends when:

- the evaluator says met or impossible;
- you run `/goal clear`;
- you interrupt the agent (Esc), or a turn fails with an error. The goal **halts**: it stays set and the timer keeps
  running. Your next message resumes it;
- the agent makes **no progress**: 3 turns in a row without using a tool. As in Claude Code, the loop stops with a
  warning and the goal stays set (halted), so you can nudge the agent and it resumes;
- OpenCode restarts while the goal is active (the goal comes back halted).

To put a cap on a goal, write it into the condition, for example `… or stop after 20 turns`.

The evaluator uses your **small model** (`small_model`; in 2.x that is the `title` agent's model). When the
conversation is too large for it, or (2.x) when it belongs to a different provider than the session's model, the
session's own model is used instead.

## Commands

| Command | Effect |
|---|---|
| `/goal <condition>` | Set the goal (up to 4,000 characters) and start working on it. Replaces any current goal. |
| `/goal` | Show the condition, elapsed time, turns evaluated, tokens spent and the last reason. |
| `/goal clear` | Remove the goal. Aliases: `stop`, `off`, `reset`, `none`, `cancel`. |

## Install

The package has no build step and no runtime dependencies. Install it with its installer, which edits your OpenCode
config for both lines:

```sh
npx @aron98/opencode-goal install                    # user scope: ~/.config/opencode
npx @aron98/opencode-goal install --scope project    # this project: ./.opencode
npx @aron98/opencode-goal status
npx @aron98/opencode-goal uninstall
```

`install` copies the package to `~/.local/share/opencode-goal/pkg` (`$XDG_DATA_HOME`) and adds, in `opencode.json` and
`tui.json` of the scope:

| File | Entry | For |
|---|---|---|
| `opencode.json` | `"plugin"`: that folder | the loop and `/goal` (1.x), plus the timer (2.x) |
| `opencode.json` | `"plugins"`: `"-opencode.goal"` | 2.2+: turns off the built-in `/goal` (1.x ignores the key) |
| `tui.json` | `"plugin"`: that folder | the timer (1.x) |

To update, run `npx @aron98/opencode-goal@latest install` again. The installer only adds entries (an existing entry
of this plugin, including an npm-name entry from an earlier version, is replaced in place), writes a timestamped
`<file>.bak.<time>` before changing a file, and refuses files with comments untouched. `uninstall` removes
`"-opencode.goal"` only where `install` added it, and the copy once no scope uses it.

Run `npx` outside a checkout of this repository: inside it, npx runs the checkout instead of the published package
(or use `npx @aron98/opencode-goal@latest …`).

**Why a copy, not the npm name?** OpenCode installs an npm plugin entry into its cache under `node_modules`, and
OpenCode 2.3 (and older) compiles a TUI plugin's TSX only outside `node_modules`. With
`"plugin": ["@aron98/opencode-goal"]` the loop works but the timer fails to load ("Cannot find package
'@opentui/solid'"). A folder outside `node_modules` works on every version, without bundling a second copy of Solid.

### By hand

Put the package in a folder outside any `node_modules` (a checkout, or an unpacked `npm pack @aron98/opencode-goal`)
and register that folder:

- OpenCode 2.x, `opencode.json`: `{ "plugin": ["/path/to/opencode-goal"], "plugins": ["-opencode.goal"] }`. The
  `plugins` entry turns off the built-in `/goal` (2.2+ ships one with a 50-round limit and no timer).
- OpenCode 1.x: `{ "plugin": ["/path/to/opencode-goal"] }` in both `opencode.json` (the loop and `/goal`) and
  `tui.json` (the timer).

Both versions can share one `opencode.json`: 1.x ignores the `plugins` key (it logs a compatibility warning). If the
built-in is still active, the 2.x TUI shows a warning.

## Notes

- Goal state lives in `~/.local/state/opencode-goal/<sessionID>.json` (`$XDG_STATE_HOME`, or
  `OPENCODE_GOAL_STATE_DIR`). The TUI reads these files, so the timer needs the TUI and the server on the same machine.
- In 2.x, `/goal` (status) and validation errors are reported the way every 2.x command reports text: as an error
  toast, with the command left in the prompt.
- `OPENCODE_GOAL_LOG=/path/to/file` writes a debug log (evaluator model, verdicts, errors).
- Slash commands do not run in `opencode run` (2.x), so `/goal` needs the TUI (or a client that runs commands).

## Development

```sh
npm install
npm test          # unit tests of the core and the entry shapes (node --test, Node 24)
npm run typecheck # against @opencode-ai/plugin 1.19 and @opencode/plugin 2.3
```

Layout: `bin/` is the installer (plain Node, no dependencies). `src/core/` holds everything version-independent (state, command grammar, prompts, the after-turn decision,
1.x transcript helpers). `src/server-v1.ts` / `src/server-v2.ts` and `src/tui-v1.tsx` / `src/tui-v2.tsx` are thin
adapters; `src/server.ts` and `src/tui.ts` export both entry points from one module (1.x calls `server`/`tui`, 2.x
calls `setup`).

## Releasing

Bump `version` in `package.json`, merge, then publish a GitHub Release tagged `v<version>`; the `Publish to npm`
workflow publishes with npm trusted publishing (OIDC, with provenance). See the bootstrap notes in
`.github/workflows/publish.yml`.

## License

MIT
