import en from '@/messages/en.json';
import zh from '@/messages/zh.json';
import { getCategories, getCategory, getPlugin, getPlugins, getReadme, getVersions, isDesktop, searchPluginsDetailed, type Plugin, type SortKey } from './data';
import { installOptions } from './install';
import { categoryDescription, categoryLabel } from './localize';
import { pluginDescription } from './plugin-description';
import { APP_VERSION } from './version';

/**
 * OpenDock as a remote MCP server (Streamable HTTP, stateless): an agent can
 * search the plugin directory, read one plugin's details and install
 * command, and list the categories. Read-only, no account. Answers come from
 * the same data layer as the site, so curation, Jev categories and accepted
 * submissions show up here too.
 *
 * Only JSON responses are used (no SSE stream): every request is answered in
 * full, which the Streamable HTTP transport allows.
 */

export const SERVER_INFO = { name: 'opendock', title: 'OpenDock', version: APP_VERSION };

/** Public address of this endpoint, shown on the site for people to copy. */
export const MCP_URL = 'https://www.opendock.net/api/mcp';

/** Config snippets for connecting a client, as shown on the home and about pages. */
export const MCP_SNIPPETS = {
  endpoint: MCP_URL,
  // Current OpenCode config nests servers under mcp.servers (opencode.ai/docs/mcp-servers).
  opencode: JSON.stringify({ $schema: 'https://opencode.ai/config.json', mcp: { servers: { opendock: { type: 'remote', url: MCP_URL } } } }, null, 2),
  claude: `claude mcp add --transport http opendock ${MCP_URL}`,
};
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const LATEST = PROTOCOL_VERSIONS[0];

type Lang = 'en' | 'zh';
type JsonRpcId = string | number | null;
export type JsonRpcMessage = { jsonrpc?: string; id?: JsonRpcId; method?: string; params?: Record<string, unknown> };
type JsonRpcResponse = { jsonrpc: '2.0'; id: JsonRpcId; result?: unknown; error?: { code: number; message: string; data?: unknown } };

const MESSAGES = { en, zh } as Record<Lang, Record<string, unknown>>;

/** next-intl style lookup for code that runs outside a page: "install.hint.cli" with {placeholders}. */
function translator(lang: Lang, namespace: string) {
  return (key: string, values?: Record<string, string>) => {
    let node: unknown = MESSAGES[lang][namespace];
    for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
    const text = typeof node === 'string' ? node : key;
    return values ? text.replace(/\{(\w+)\}/g, (m, k) => values[k] ?? m) : text;
  };
}

const SORTS: SortKey[] = ['score', 'downloads', 'stars', 'trending', 'updated'];

export const TOOLS = [
  {
    name: 'search_plugins',
    title: 'Search OpenCode plugins',
    description:
      'Search the OpenDock directory of OpenCode plugins (community plugins published on npm), ranked by real use. ' +
      'Filter by category and OpenCode major version. Returns name, description, category, monthly downloads, stars, ' +
      'compatibility, health and the OpenDock page for each match.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to search for, e.g. "memory", "git worktree", "anthropic auth". Leave out to browse.' },
        category: { type: 'string', description: 'Category id from list_categories, e.g. "memory", "auth", "mcp".' },
        opencode: {
          type: 'string',
          enum: ['v1', 'v2', 'desktop'],
          description: 'Only plugins for this OpenCode major version, or "desktop" for plugins that add their own UI to OpenCode Desktop.',
        },
        sort: { type: 'string', enum: SORTS, description: 'score (default), downloads, stars, trending (stars gained this week) or updated.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many results, 1 to 50. Default 10.' },
        language: { type: 'string', enum: ['en', 'zh'], description: 'Language for descriptions and category names. Default en.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_plugin',
    title: 'Get an OpenCode plugin',
    description:
      'Details for one OpenCode plugin: description, how to install it (command and config snippets for its OpenCode ' +
      'version), compatibility, health and score, links, recent versions and the start of its README.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'npm package name (e.g. "@scope/opencode-foo") or its OpenDock slug.' },
        language: { type: 'string', enum: ['en', 'zh'], description: 'Language for texts. Default en.' },
        readme: { type: 'boolean', description: 'Include the first part of the README. Default true.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_categories',
    title: 'List plugin categories',
    description: 'The categories OpenDock sorts OpenCode plugins into, with a description and the number of plugins in each.',
    inputSchema: {
      type: 'object',
      properties: { language: { type: 'string', enum: ['en', 'zh'], description: 'Default en.' } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
] as const;

class ToolInputError extends Error {}

const lang = (v: unknown): Lang => (v === 'zh' ? 'zh' : 'en');
const pageUrl = (origin: string, l: Lang, path: string) => `${origin}${l === 'zh' ? '/zh' : ''}${path}`;

function healthOf(p: Plugin, l: Lang) {
  const th = translator(l, 'health');
  return {
    level: p.healthLevel,
    label: th(p.healthLevel),
    reasons: p.health
      .filter((h) => h.level !== 'ok')
      .map((h) => {
        const text = th(`reason.${h.id}`);
        return text === `reason.${h.id}` ? h.label : text;
      }),
  };
}

function summary(p: Plugin, l: Lang, origin: string) {
  const c = getCategory(p.category);
  return {
    name: p.name,
    title: p.title || p.name,
    description: pluginDescription(p, l),
    category: c ? { id: c.id, name: categoryLabel(c, l) } : { id: p.category, name: p.category },
    // null when npm's count could not be fetched, rather than a misleading 0.
    downloadsMonth: p.downloadsMonthUnknown ? null : p.downloadsMonth,
    stars: p.starsCredited,
    opencode: p.opencode ?? 'unknown',
    // Adds its own UI to OpenCode Desktop (exports ./gui-experimental).
    desktop: isDesktop(p),
    health: p.healthLevel,
    score: Math.round(p.score),
    url: pageUrl(origin, l, `/plugins/${p.slug}`),
  };
}

function searchPlugins(args: Record<string, unknown>, origin: string) {
  const l = lang(args.language);
  const query = typeof args.query === 'string' ? args.query.trim().slice(0, 200) : '';
  const category = typeof args.category === 'string' ? args.category : undefined;
  if (category && !getCategory(category)) throw new ToolInputError(`Unknown category "${category}". Call list_categories for the ids.`);
  const compat = args.opencode === 'v1' || args.opencode === 'v2' || args.opencode === 'desktop' ? args.opencode : undefined;
  const sort = SORTS.includes(args.sort as SortKey) ? (args.sort as SortKey) : undefined;
  const limit = Math.min(50, Math.max(1, Number.isInteger(args.limit) ? (args.limit as number) : 10));
  const { items, exact } = searchPluginsDetailed({ q: query || undefined, category, compat, sort });
  return {
    total: items.length,
    // False when nothing matched every word and these are the closest matches.
    exactMatch: exact,
    plugins: items.slice(0, limit).map((p) => summary(p, l, origin)),
  };
}

function findPlugin(name: string): Plugin | undefined {
  const n = name.trim().toLowerCase();
  const slug = n.replace(/^@/, '').replace(/\//g, '--');
  return getPlugin(slug) ?? getPlugins().find((p) => p.name === n);
}

function getPluginDetails(args: Record<string, unknown>, origin: string) {
  if (typeof args.name !== 'string' || !args.name.trim()) throw new ToolInputError('Give the npm package name in "name".');
  const p = findPlugin(args.name);
  if (!p) throw new ToolInputError(`"${args.name}" is not listed on OpenDock. Try search_plugins to find similar plugins.`);
  const l = lang(args.language);
  const install = installOptions(p, translator(l, 'install'));
  const readme = args.readme === false ? null : getReadme(p.slug);
  return {
    ...summary(p, l, origin),
    version: p.version,
    license: p.license,
    deprecated: p.deprecated,
    archived: p.archived,
    owner: p.owner,
    npm: p.npmUrl,
    repository: p.repoUrl,
    homepage: p.homepage,
    healthDetails: healthOf(p, l),
    surfaces: p.surfaces ?? [],
    install: {
      note: install.note,
      options: install.options.map((o) => ({ where: o.where, hint: o.hint, code: o.code })),
    },
    recentVersions: getVersions(p.slug).slice(0, 5).map((v) => ({ version: v.v, published: v.t })),
    readme: readme ? (readme.length > 4000 ? `${readme.slice(0, 4000)}\n…` : readme) : null,
  };
}

function listCategories(args: Record<string, unknown>) {
  const l = lang(args.language);
  return {
    categories: getCategories().map((c) => ({ id: c.id, name: categoryLabel(c, l), description: categoryDescription(c, l), plugins: c.count })),
  };
}

function callTool(name: unknown, args: Record<string, unknown>, origin: string) {
  switch (name) {
    case 'search_plugins':
      return searchPlugins(args, origin);
    case 'get_plugin':
      return getPluginDetails(args, origin);
    case 'list_categories':
      return listCategories(args);
    default:
      return undefined;
  }
}

const ok = (id: JsonRpcId, result: unknown): JsonRpcResponse => ({ jsonrpc: '2.0', id, result });
const fail = (id: JsonRpcId, code: number, message: string): JsonRpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });

/** Handles one JSON-RPC message. Notifications (no id) get no response. */
export function handleMcpMessage(msg: JsonRpcMessage, origin: string): JsonRpcResponse | null {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return fail(msg && 'id' in msg ? (msg.id ?? null) : null, -32600, 'Invalid request');
  }
  const isNotification = !('id' in msg) || msg.id === undefined;
  if (isNotification) return null;
  const id = msg.id ?? null;
  const params = (msg.params ?? {}) as Record<string, unknown>;

  switch (msg.method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : LATEST;
      return ok(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : LATEST,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          'OpenDock is an independent directory of OpenCode plugins. Use search_plugins to find plugins for a task, ' +
          'get_plugin for install instructions, and list_categories to browse. Data is refreshed daily.',
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS });
    case 'tools/call': {
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      try {
        const result = callTool(params.name, args, origin);
        if (result === undefined) return fail(id, -32602, `Unknown tool: ${String(params.name)}`);
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false });
      } catch (err) {
        // Bad arguments are reported to the model as a tool error it can recover from.
        if (err instanceof ToolInputError) return ok(id, { content: [{ type: 'text', text: err.message }], isError: true });
        console.error('[opendock] MCP tool failed:', err);
        return fail(id, -32603, 'Internal error');
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${msg.method}`);
  }
}
