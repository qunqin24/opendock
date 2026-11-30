# Mem0 integrations with remote OSS servers

This is the integration-only [eumorphon/mem0](https://github.com/eumorphon/mem0) fork of [Mem0](https://github.com/mem0ai/mem0). It retains coding-agent plugins, their shared runtime, marketplace manifests, and documentation. The SDKs, CLI, server sources, Hermes, and unrelated integrations are excluded. Use an existing compatible Mem0 OSS REST server; this repository does not deploy one.

## Install

| Host | Package or directory |
| --- | --- |
| OpenCode | `@eumorphon/opencode-plugin` |
| OpenClaw | `@eumorphon/openclaw-mem0` |
| Pi Agent | `@eumorphon/pi-agent-plugin` |
| DeepSeek Harness | `@eumorphon/deepseek-plugin` |
| Claude Code, Cursor, Codex, Kimi, Antigravity | Native plugin directories under `integrations/` and root marketplace manifests |
| Agent Plugins v1 hosts | `integrations/mem0-agent-plugin` |

For example, install OpenClaw with `openclaw plugins install @eumorphon/openclaw-mem0`. Native plugins can be installed from this fork's marketplace or a local clone using their host's normal plugin installation flow. Configure the host process before starting it:

```sh
export MEM0_BASE_URL=https://memory.example.com
export MEM0_API_KEY=your-server-api-key
export MEM0_BACKEND=self-hosted
```

A new `MEM0_BASE_URL` selects remote OSS automatically; explicit backend and URL settings take precedence over their environment defaults. Existing settings retain each integration's upstream precedence. Existing platform and OpenClaw embedded `open-source` mode remain available. OpenClaw's older `baseUrl` setting remains a platform URL override: select `mode: "self-hosted"` (or `backend: "self-hosted"`) alongside it for remote OSS. DeepSeek's older `host` also remains platform-only.

Remote requests use `X-API-Key` and `/memories`, `/search`, and `/memories/{id}`. They never fall back to SaaS and never resolve telemetry identities or send telemetry. Repository, user, directory, and session scopes remain enforced by each host's existing scope model. Hosted categories, entities, and extraction events are unavailable remotely. Python extraction confirms project and personal writes separately; an unacknowledged request can repeat after a connection failure because the OSS server has no idempotency API. Listing is capped at 1,000 per entity; scoped bulk deletion refuses incomplete enumeration.

See [configuration, host examples, limitations, and automation setup](docs/integrations/self-hosted-fork.mdx).

## Development

```sh
python -m pip install -r integrations/agent-plugin-core/requirements-dev.txt ruff isort pre-commit
pre-commit install
python integrations/agent-plugin-core/conformance/run.py --install --report .fork-artifacts/conformance.json
python -m pytest scripts/test_fork.py -q
python scripts/fork.py prune --check
```

Use pnpm 10+ for TypeScript packages and Bun for OpenCode. Python runtime supports 3.10+; Python 3.11+ is needed for bundle build tooling. Shared native `core/` and `skills/` trees are generated; change their source in `integrations/agent-plugin-core/`, then regenerate with `build/build.py --sync`.

## Upstream synchronization and releases

The fork is one commit above an exact upstream commit. `scripts/fork.py sync` prepares and validates isolated replays; `--push` permits an atomic, force-with-lease update of main and new immutable release tags. Upstream tags are fetched into `refs/remotes/upstream-tags/`, separate from fork tags. Conflicts open a GitHub pull request on temporary review branches. Resolve and merge that PR into its temporary base; the next sync validates the reviewed tree and produces one fork commit above the exact upstream revision. Pending reviews pause main advancement and affected releases. Changed upstream tags, version mismatches, failed checks, and concurrent ref changes stop promotion and produce `.fork-artifacts/` recovery diagnostics.

The six-hour poll follows upstream main and integration release tags, beginning at OpenCode 0.4.1, OpenClaw 1.2.1, Pi 0.3.2, and DeepSeek 0.3.2. Stable versions use `latest`, prereleases use their preid, and manual `<upstream-tag>-selfhosted.N` fixes use `selfhosted`. Publishers resume matching immutable archives, reject different bytes, and publish older unfinished versions under an internal `historical` channel without moving a newer dist-tag backwards. Existing tags remain immutable. Configure repository permissions and the four npm trusted publishers before enabling synchronization; no publication or remote push is required for local development.

Apache-2.0. Original upstream notices and licenses are retained.
