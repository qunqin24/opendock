/**
 * OpenDock market, server part. Runs in the OpenCode server:
 *
 * - the `opendock` RPC (rpc.ts) that the TUI and the Desktop page (gui/) call
 *   to browse and to install and remove plugins on this machine (updates go
 *   through OpenCode's own plugin API, from those clients), and that fetches
 *   the Desktop page's pictures (images.ts);
 * - agent tools `opendock_search`, `opendock_plugin`, `opendock_install` and
 *   `opendock_remove`, so you can ask for "a plugin that commits for me".
 *   Installing and removing ask for permission first.
 *
 * Options (in the plugins entry): `site` (default https://www.opendock.net)
 * and `locale` (default: from LANG).
 */
import { Plugin } from '@opencode/plugin';
import { packageName } from './install.ts';
import { ensureSpec, Market, MarketError, type LoadedPlugin, type Scope } from './service.ts';
import { compact, detectLocale, OpenDock, OpenDockError, type CatalogEntry, type Locale } from './opendock.ts';
import { Market as MarketRpc } from './rpc.ts';
import { ImageFetcher, imageCacheDir } from './images.ts';

/** One for every project: OpenCode sets the plugin up once per project it opens. */
const pictures = new ImageFetcher(globalThis.fetch, imageCacheDir());

const scopeOf = (v: unknown): Scope => (v === 'project' ? 'project' : 'global');
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function line(p: CatalogEntry & { url?: string }) {
  const compat = p.installable === 'yes' ? 'OpenCode 2' : p.installable === 'unknown' ? 'OpenCode 2 support not declared' : 'OpenCode 1 only';
  return [
    `- ${p.name} — ${p.title}${p.version ? ` ${p.version}` : ''}`,
    `  ${p.description ?? '(no description)'}`,
    `  ★ ${compact(p.stars)} · ${compact(p.downloadsMonth)} downloads/month · ${compat} · health: ${p.health}${p.url ? ` · ${p.url}` : ''}`,
  ].join('\n');
}

export default Plugin.define({
  id: 'opendock',
  async setup(ctx) {
    const options = ctx.options as Record<string, unknown>;
    const locale: Locale = detectLocale(options.locale);
    const opendock = new OpenDock(str(options.site) || undefined, {
      get: (key) => ctx.storage.get(key),
      set: (key, value) => ctx.storage.set(key, value as never),
    });
    const market = new Market({
      opendock,
      directory: ctx.location.directory,
      locale,
      listLoaded: async () => {
        const res = (await ctx.plugin.list()) as unknown;
        const list = Array.isArray(res) ? res : ((res as { data?: unknown })?.data ?? []);
        return list as LoadedPlugin[];
      },
    });

    const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

    await ctx.rpc.register(MarketRpc, {
      catalog: async (input, call) => {
        const { locale: wanted, refresh } = (input ?? {}) as { locale?: string; refresh?: boolean };
        try {
          return (await opendock.catalog(detectLocale(wanted ?? locale), { signal: call.signal, maxAgeMs: refresh ? 0 : undefined })) as never;
        } catch (err) {
          return call.error('unavailable', message(err), { message: message(err) });
        }
      },
      plugin: async (input, call) => {
        const { name, locale: wanted, readme } = input as { name: string; locale?: string; readme?: boolean };
        try {
          return (await opendock.plugin(name, detectLocale(wanted ?? locale), call.signal, { readme })) as never;
        } catch (err) {
          return call.error('unavailable', message(err), { message: message(err) });
        }
      },
      author: async (input, call) => {
        const { login, locale: wanted } = input as { login: string; locale?: string };
        try {
          return (await opendock.author(login, detectLocale(wanted ?? locale), call.signal)) as never;
        } catch (err) {
          return call.error('unavailable', message(err), { message: message(err) });
        }
      },
      images: async (input, call) => {
        const { urls } = input as { urls: string[] };
        return (await pictures.fetch(Array.isArray(urls) ? urls : [], call.signal)) as never;
      },
      installed: async () => ({ plugins: (await market.installed()) as never[] }),
      install: async (input, call) => {
        const { name, scope } = input as { name: string; scope: string };
        try {
          return (await market.install(name, scopeOf(scope), call.signal)) as never;
        } catch (err) {
          return call.error('failed', message(err), { message: message(err) });
        }
      },
      remove: async (input, call) => {
        const { name, scope, target } = input as { name: string; scope: string; target?: string };
        try {
          return (await market.remove(name, scopeOf(scope), target, call.signal)) as never;
        } catch (err) {
          return call.error('failed', message(err), { message: message(err) });
        }
      },
    });

    // Tool errors go back to the model as text it can act on.
    const fail = (err: unknown) => ({ content: `Error: ${message(err)}` });
    const scopeInput = {
      type: 'string',
      enum: ['global', 'project'],
      description: '"global" installs for every project (default); "project" only for the current one.',
    } as const;

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: 'opendock',
        description:
          'OpenDock (www.opendock.net), the directory of OpenCode plugins: search it, read a plugin, and install or remove plugins in this OpenCode.',
      });
      editor.add({
        name: 'search',
        description:
          'Search OpenDock for OpenCode plugins by what they do. Returns ranked plugins with their npm name, description, stars, monthly downloads, OpenCode 2 support and health. Install one with opendock_install.',
        input: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'A few keywords for what the plugin does, or its name, e.g. "commit message" rather than a whole sentence.',
            },
            category: { type: 'string', description: 'Optional category id, e.g. "git", "memory", "ui".' },
            limit: { type: 'integer', minimum: 1, maximum: 25, description: 'Default 8.' },
          },
          required: ['query'],
          additionalProperties: false,
        },
        options: { namespace: 'opendock' },
        execute: async (input, context) => {
          const { query, category, limit } = input as { query: string; category?: string; limit?: number };
          try {
            const res = await opendock.search({ q: query, category, limit: limit ?? 8 }, locale, context.signal);
            if (!res.plugins.length) return { content: `No OpenDock plugin matches "${query}".` };
            const head = res.exact ? `${res.total} plugins match "${query}"` : `Nothing matches every word of "${query}"; closest plugins`;
            return { content: `${head}:\n${res.plugins.map(line).join('\n')}` };
          } catch (err) {
            return fail(err);
          }
        },
      });
      editor.add({
        name: 'plugin',
        description: 'Read one plugin from OpenDock: description, links, health, recent versions and how to install it.',
        input: {
          type: 'object',
          properties: { name: { type: 'string', description: 'npm package name, e.g. "@scope/opencode-foo".' } },
          required: ['name'],
          additionalProperties: false,
        },
        options: { namespace: 'opendock' },
        execute: async (input, context) => {
          try {
            const p = await opendock.plugin((input as { name: string }).name, locale, context.signal);
            return {
              content: [
                line({ ...p, category: p.category.id }),
                `  category: ${p.category.name} · license: ${p.license ?? 'none'} · ${p.healthLabel}${p.healthReasons.length ? ` (${p.healthReasons.join('; ')})` : ''}`,
                `  npm: ${p.npm}${p.repository ? ` · source: ${p.repository}` : ''}`,
                p.install
                  ? `  install: opendock_install with name "${p.install.spec}"${p.install.compatibility === 'unknown' ? ' (the package does not declare OpenCode 2 support; it may not load)' : ''}`
                  : '  install: not possible here, it is written for OpenCode 1 only',
                p.recentVersions.length ? `  versions: ${p.recentVersions.map((v) => `${v.version} (${v.published.slice(0, 10)})`).join(', ')}` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            };
          } catch (err) {
            return fail(err);
          }
        },
      });
      editor.add({
        name: 'install',
        description:
          'Install a plugin listed on OpenDock into this OpenCode. Asks the user for permission first. OpenCode loads it on the next config reload.',
        input: {
          type: 'object',
          properties: { name: { type: 'string', description: 'Listed npm package name, optionally with a version, e.g. "@scope/pkg@1.2.3".' }, scope: scopeInput },
          required: ['name'],
          additionalProperties: false,
        },
        options: { namespace: 'opendock' },
        execute: async (input, context) => {
          const { name, scope } = input as { name: string; scope?: string };
          try {
            const spec = ensureSpec(name);
            const detail = await market.listing(spec, context.signal);
            if (detail.name !== packageName(spec)) throw new MarketError(`OpenDock returned a different package for "${spec}".`);
            await ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              source: { type: 'tool', messageID: context.messageID, id: context.id },
              action: 'opendock.install',
              resources: [spec],
              save: [spec],
              metadata: { scope: scopeOf(scope), compatibility: detail.install?.compatibility ?? 'no', url: detail.url },
            } as never);
            const done = await market.install(spec, scopeOf(scope), context.signal);
            return { content: done.message };
          } catch (err) {
            if (err instanceof MarketError || err instanceof OpenDockError) return fail(err);
            throw err; // permission rejections propagate, as OpenCode expects
          }
        },
      });
      editor.add({
        name: 'remove',
        description: 'Remove an installed plugin from this OpenCode. Asks the user for permission first.',
        input: {
          type: 'object',
          properties: { name: { type: 'string', description: 'npm package name.' }, scope: scopeInput },
          required: ['name'],
          additionalProperties: false,
        },
        options: { namespace: 'opendock' },
        execute: async (input, context) => {
          const { name, scope } = input as { name: string; scope?: string };
          try {
            await ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              source: { type: 'tool', messageID: context.messageID, id: context.id },
              action: 'opendock.remove',
              resources: [name],
              save: [name],
            } as never);
            return { content: (await market.remove(name, scopeOf(scope), undefined, context.signal)).message };
          } catch (err) {
            if (err instanceof MarketError) return fail(err);
            throw err;
          }
        },
      });
    });
  },
});
