/**
 * The OpenDock page in the desktop app's Settings: search, filter, install,
 * update and remove. The work happens in the server part (rpc.ts) and in
 * OpenCode's own plugin API, on the desktop app's server.
 */
import { createMemo, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { createKeyed, usePlugin } from '@opencode/plugin/gui';
import { compact, detectLocale, searchCatalog, type AuthorDetail, type Catalog, type CatalogEntry, type PluginDetail } from '../opendock.ts';
import { Market } from '../rpc.ts';
import type { InstalledPlugin } from '../service.ts';
import { SORTS, type definition, type Layout, type Sort } from './definition.ts';

type Ctx = ReturnType<typeof usePlugin<typeof definition>>;
type Filter = 'all' | 'installed' | 'updates';
/** Which OpenCode a plugin must work with; the same rule as the website's filter (lib/data.ts). */
type Compat = 'all' | 'v2' | 'v1' | 'desktop';
const fitsCompat = (p: CatalogEntry, c: Compat) =>
  c === 'all' ? true : c === 'desktop' ? p.desktop : p.opencode === c || p.opencode === 'both';

const PAGE = 50;

const ORDER: Record<Exclude<Sort, 'score'>, (a: CatalogEntry, b: CatalogEntry) => number> = {
  downloads: (a, b) => (b.downloadsMonth ?? -1) - (a.downloadsMonth ?? -1),
  stars: (a, b) => b.stars - a.stars,
  updated: (a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  name: (a, b) => a.name.replace(/^@/, '').localeCompare(b.name.replace(/^@/, '')),
};

const errorText = (err: unknown) => {
  const e = err as { data?: { message?: string }; message?: string } | null;
  return e?.data?.message ?? e?.message ?? String(err);
};

const tuiOnly = (p: { surfaces?: readonly string[] }) => p.surfaces?.length === 1 && p.surfaces[0] === 'tui';

/** Everything the page and its dialogs share: data, and the actions that change it. */
export function createMarket(ctx: Ctx) {
  const locale = () => detectLocale(ctx.options.locale ?? ctx.locale.locale(), {});
  // The project of the last session on screen (Settings has none of its own), for "only in this
  // project" and for the RPC's location.
  const [last, setLast] = createSignal<NonNullable<ReturnType<typeof ctx.sessions.current>>>();
  createKeyed(
    () => ctx.sessions.current(),
    (s) => setLast(() => s),
  );
  const session = () => ctx.sessions.current() ?? last();
  const location = () => {
    const s = session();
    return s ? { location: { directory: s.directory } } : {};
  };
  const rpc = () => ctx.client.rpc(Market);

  const [catalog, setCatalog] = createSignal<Catalog>();
  const [error, setError] = createSignal<string>();
  const [loading, setLoading] = createSignal(false);
  const [installed, setInstalled] = createSignal(new Map<string, InstalledPlugin>());
  const [busy, setBusy] = createSignal<string>();

  async function load(refresh = false) {
    setLoading(true);
    setError(undefined);
    try {
      setCatalog((await rpc().catalog({ locale: locale(), refresh }, location())) as Catalog);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  async function loadInstalled(check = false) {
    if (check) await ctx.client.plugin.check(location()).catch(() => {});
    try {
      const res = (await rpc().installed({}, location())) as { plugins: InstalledPlugin[] };
      setInstalled(new Map(res.plugins.map((p) => [p.name, p])));
    } catch {
      // the server part is not reachable; the list stays as it was
    }
  }

  async function run(name: string, start: string, done: string, work: () => Promise<unknown>) {
    setBusy(name);
    const toast = ctx.toast.show({ variant: 'loading', title: start, persistent: true });
    try {
      await work();
      toast.dismiss();
      ctx.toast.show({ variant: 'success', title: done });
    } catch (err) {
      toast.dismiss();
      ctx.toast.show({ variant: 'error', title: ctx.t('toast.failed'), description: errorText(err) });
    } finally {
      setBusy(undefined);
      await loadInstalled();
    }
  }

  async function install(p: Pick<CatalogEntry, 'name' | 'installable'>, scope: 'global' | 'project') {
    if (p.installable === 'unknown') {
      const ok = await ctx.dialogs.confirm({
        title: ctx.t('unknown.title', { name: p.name }),
        description: ctx.t('unknown.description'),
        confirm: ctx.t('install'),
      });
      if (!ok) return;
    }
    await run(p.name, ctx.t('toast.installing', { name: p.name }), ctx.t('toast.installed', { name: p.name }), () =>
      rpc().install({ name: p.name, scope }, location()),
    );
  }

  async function remove(p: InstalledPlugin) {
    const ok = await ctx.dialogs.confirm({
      title: ctx.t('remove.title', { name: p.name }),
      description: ctx.t('remove.description'),
      confirm: ctx.t('remove'),
      danger: true,
    });
    if (!ok) return;
    await run(p.name, ctx.t('toast.removing', { name: p.name }), ctx.t('toast.removed', { name: p.name }), () =>
      rpc().remove({ name: p.name, target: p.target, scope: p.project ? 'project' : 'global' }, location()),
    );
  }

  /** OpenCode's own plugin API takes configured targets; none updates every outdated plugin. */
  async function update(targets: string[]) {
    await run(targets.join(' ') || '*', ctx.t('toast.updating'), ctx.t('toast.updated'), () =>
      ctx.client.plugin.update({ ...location(), targets }),
    );
  }

  const projectName = () => {
    const s = session();
    return s ? (s.listedProject?.name ?? s.directory.split(/[\\/]/).filter(Boolean).pop() ?? s.directory) : undefined;
  };

  return { locale, session, projectName, catalog, error, loading, installed, busy, load, loadInstalled, install, remove, update, rpc, location };
}

type MarketState = ReturnType<typeof createMarket>;

/** The action at the end of a row: install (a menu when a project is open), the installed menu, or why not. */
function RowAction(props: { market: MarketState; plugin: CatalogEntry; mine?: InstalledPlugin; onDetails: () => void }) {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const m = props.market;
  const busy = () => m.busy() === props.plugin.name;

  return (
    <Show
      when={props.mine}
      fallback={
        <Show
          when={props.plugin.installable !== 'no'}
          fallback={<span class="opendock-muted">{ctx.t('manual')}</span>}
        >
          <Show
            when={m.session() && !tuiOnly(props.plugin)}
            fallback={
              <ui.Button size="small" busy={busy()} onClick={() => void m.install(props.plugin, 'global')}>
                {ctx.t('install')}
              </ui.Button>
            }
          >
            <ui.Menu
              label={ctx.t('install')}
              trigger="button"
              disabled={busy()}
              items={[
                { label: ctx.t('install.global'), onSelect: () => void m.install(props.plugin, 'global') },
                {
                  label: ctx.t('install.project', { project: m.projectName() ?? '' }),
                  onSelect: () => void m.install(props.plugin, 'project'),
                },
              ]}
            />
          </Show>
        </Show>
      }
    >
      {(mine) => (
        <div class="opendock-actions">
          <Show when={mine().outdated}>
            <ui.Button size="small" variant="contrast" busy={busy()} onClick={() => void m.update([mine().target])}>
              {ctx.t('update')}
            </ui.Button>
          </Show>
          <ui.Menu
            label={ctx.t('installed')}
            trigger="button"
            disabled={busy()}
            items={[
              { label: ctx.t('details'), onSelect: props.onDetails },
              { type: 'separator' },
              { label: ctx.t('remove'), onSelect: () => void m.remove(mine()) },
            ]}
          />
        </div>
      )}
    </Show>
  );
}

/** GitHub avatars take a size; other hosts get the URL as is. */
const sized = (url: string, px: number) =>
  /^https:\/\/avatars\.githubusercontent\.com\//.test(url) ? `${url}${url.includes('?') ? '&' : '?'}s=${px}` : url;

/** The plugin's mark: its owner's avatar, as on the website, or its first letter when there is none or it fails to load. */
function Avatar(props: { src?: string | null; name: string; size: number; class?: string }) {
  const [broken, setBroken] = createSignal(false);
  const letter = () => (props.name.replace(/^@[^/]+\//, '').match(/[a-z0-9]/i)?.[0] ?? '?').toUpperCase();
  return (
    <span class={`opendock-avatar ${props.class ?? ''}`} style={{ width: `${props.size}px`, height: `${props.size}px` }} aria-hidden="true">
      <Show when={props.src && !broken()} fallback={<span class="opendock-avatar-letter">{letter()}</span>}>
        <img src={sized(props.src!, props.size * 2)} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
      </Show>
    </span>
  );
}

function Tags(props: { plugin: CatalogEntry; mine?: InstalledPlugin; listed: boolean }) {
  const ctx = usePlugin<typeof definition>();
  const tags = () =>
    [
      props.plugin.official ? ['subtle', ctx.t('tag.official')] : null,
      props.mine?.outdated ? ['accent', ctx.t('tag.update')] : null,
      props.mine?.status === 'failed' ? ['danger', ctx.t('tag.failed')] : null,
      props.mine?.status === 'configured' ? ['', ctx.t('tag.pending')] : null,
      props.mine?.project ? ['', ctx.t('tag.project')] : null,
      props.listed ? null : ['', ctx.t('tag.notListed')],
    ].filter((t): t is string[] => t !== null);
  return (
    // data-component="tag" picks up the app's own tag style, as in its timeline and settings.
    <For each={tags()}>
      {([tone, label]) => (
        <span data-component="tag" data-variant={tone || undefined}>
          {label}
        </span>
      )}
    </For>
  );
}

/** Owners that have an author page: the website's `authorSlug` rule. CI names such as "GitHub Actions" have none. */
const hasAuthorPage = (owner: string | null | undefined): owner is string => !!owner && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(owner);

/**
 * Plugin and author answers already fetched, by locale and name, so going back to a page shows it at once
 * (and at the scroll position it was left at) instead of loading it again. The refresh button clears them.
 */
const detailCache = new Map<string, PluginDetail>();
const authorCache = new Map<string, AuthorDetail>();
export const clearPageCaches = () => {
  detailCache.clear();
  authorCache.clear();
};

/** An OpenDock site older than this plugin answers new endpoints with its plain 404 page. */
const fromOlderSite = (message: string) => /OpenDock answered 404/.test(message);

/** The nearest ancestor that scrolls: the settings page's content area. */
function scrollParent(el: Element | undefined): HTMLElement | undefined {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if (y === 'auto' || y === 'scroll') return n;
  }
  return undefined;
}

/** The sidebar's facts, in the order the plugin page lists them. */
function facts(ctx: Ctx, p: PluginDetail, installed: string | undefined): [string, string][] {
  return [
    [ctx.t('fact.stars'), compact(p.stars)],
    [ctx.t('fact.downloads'), compact(p.downloadsMonth)],
    [ctx.t('fact.score'), `${p.score} / 100`],
    [ctx.t('fact.category'), p.category.name],
    [ctx.t('fact.license'), p.license],
    [ctx.t('fact.forks'), p.forks ? compact(p.forks) : null],
    [ctx.t('fact.issues'), p.openIssues ? compact(p.openIssues) : null],
    [ctx.t('fact.created'), p.createdAt?.slice(0, 10)],
    [ctx.t('fact.installed'), installed],
  ].filter((f): f is [string, string] => !!f[1]);
}

/** A click on a README link opens it in the browser; the app's own window never navigates. */
function followLink(ctx: Ctx, e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.('a');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href') ?? '';
  if (/^(https?:|mailto:)/i.test(href)) ctx.system.openExternal(href);
}

/**
 * One plugin in full, as a page of its own inside the OpenDock settings page: README on the left, facts on the
 * right, as on the website's plugin page. "Back" returns to the list as it was.
 */
/**
 * Keeps `--opendock-stick` on a page at the height of its sticky top (the back row plus the app's
 * settings header), so a sidebar can stick just below it while the page scrolls.
 */
function stickBelowHeader(page: () => HTMLElement | undefined) {
  onMount(() => {
    const el = page();
    if (!el) return;
    const measure = () => {
      const back = el.querySelector<HTMLElement>('.opendock-back');
      const header = el.querySelector<HTMLElement>('.settings-tab-header');
      el.style.setProperty('--opendock-stick', `${(back?.offsetHeight ?? 0) + (header?.offsetHeight ?? 0)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const n of el.querySelectorAll('.opendock-back, .settings-tab-header')) ro.observe(n);
    onCleanup(() => ro.disconnect());
  });
}

function BackRow(props: { label: string; onBack: () => void }) {
  const ctx = usePlugin<typeof definition>();
  return (
    <div class="opendock-back">
      <ctx.ui.Button size="small" variant="ghost" icon="arrow-left" onClick={props.onBack}>
        {props.label}
      </ctx.ui.Button>
    </div>
  );
}

export function DetailPage(props: {
  market: MarketState;
  name: string;
  backLabel: string;
  onBack: () => void;
  onAuthor: (login: string) => void;
}) {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const market = props.market;
  const name = props.name;
  const key = `${market.locale()}|${name}`;
  const [detail, setDetail] = createSignal<PluginDetail | undefined>(detailCache.get(key));
  const [failed, setFailed] = createSignal<string>();
  if (!detail())
    market
      .rpc()
      .plugin({ name, locale: market.locale(), readme: true }, market.location())
      .then((d) => {
        detailCache.set(key, d as PluginDetail);
        setDetail(d as PluginDetail);
      })
      .catch((err) => setFailed(errorText(err)));

  const mine = () => market.installed().get(name);
  const compat = (p: PluginDetail) =>
    p.installable === 'yes' ? ctx.t('compat.yes') : p.installable === 'unknown' ? ctx.t('compat.unknown') : ctx.t('compat.no');
  const links = (p: PluginDetail) =>
    [
      [ctx.t('link.page'), p.url],
      [ctx.t('link.npm'), p.npm],
      [ctx.t('link.source'), p.repository],
      [ctx.t('link.homepage'), p.homepage !== p.repository ? p.homepage : null],
    ].filter((l): l is [string, string] => !!l[1]);

  let pageEl: HTMLDivElement | undefined;
  stickBelowHeader(() => pageEl);

  return (
    <div class="opendock-page" ref={pageEl}>
      <BackRow label={props.backLabel} onBack={props.onBack} />
      <ui.SettingsLayout
        title={detail()?.title ?? name}
        description={detail() ? `${detail()!.name}${detail()!.version ? ` · ${detail()!.version}` : ''}` : undefined}
        actions={
          <div class="opendock-actions">
            {/* Installed plugins can be removed or updated even when OpenDock does not list them. */}
            <Show
              when={mine()}
              fallback={
                <Show when={detail()?.install && detail()}>
                  {(p) => (
                    <>
                      <Show when={market.session() && !tuiOnly(p())}>
                        <ui.Button variant="neutral" busy={market.busy() === name} onClick={() => void market.install(p(), 'project')}>
                          {ctx.t('install.project', { project: market.projectName() ?? '' })}
                        </ui.Button>
                      </Show>
                      <ui.Button variant="contrast" busy={market.busy() === name} onClick={() => void market.install(p(), 'global')}>
                        {ctx.t('install.global')}
                      </ui.Button>
                    </>
                  )}
                </Show>
              }
            >
              {(m) => (
                <>
                  <ui.Button variant="danger" busy={market.busy() === name} onClick={() => void market.remove(m())}>
                    {ctx.t('remove')}
                  </ui.Button>
                  <Show when={m().outdated}>
                    <ui.Button variant="contrast" busy={market.busy() === name} onClick={() => void market.update([m().target])}>
                      {ctx.t('update')}
                    </ui.Button>
                  </Show>
                </>
              )}
            </Show>
          </div>
        }
      >
        <Show
          when={detail()}
          fallback={
            <Show when={failed()} fallback={<ui.Loader size="large" />}>
              {(f) => <p class="opendock-muted">{mine() && /not listed on OpenDock|answered 404/i.test(f()) ? ctx.t('detail.notListed') : f()}</p>}
            </Show>
          }
        >
          {(p) => (
            <div class="opendock-detail">
              <div class="opendock-detail-main">
                <div class="opendock-detail-head">
                  <Avatar src={p().avatar} name={p().name} size={48} />
                  <Show when={p().description}>{(d) => <p class="opendock-lead">{d()}</p>}</Show>
                </div>
                <Show when={p().installable !== 'yes'}>
                  <p class="opendock-warn">{compat(p())}</p>
                </Show>
                <Show
                  when={p().readme}
                  fallback={<p class="opendock-muted">{p().readme === undefined ? ctx.t('detail.readmeOlderSite') : ctx.t('detail.noReadme')}</p>}
                >
                  {(r) => (
                    <>
                      <Show when={r().language}>
                        {(l) => <p class="opendock-faint">{ctx.t('detail.readmeLanguage', { language: l() })}</p>}
                      </Show>
                      {/* Sanitized on the OpenDock server (lib/readme.ts). Links open in the browser, never in the app. */}
                      <div class="opendock-readme" innerHTML={r().html} onClick={(e) => followLink(ctx, e)} />
                    </>
                  )}
                </Show>
              </div>
              <aside class="opendock-detail-side">
                <Show when={p().owner}>
                  {(owner) => (
                    <section>
                      <h4>{ctx.t('detail.author')}</h4>
                      <Show
                        when={hasAuthorPage(owner())}
                        fallback={
                          <span class="opendock-author-link opendock-author-plain">
                            <Avatar src={p().avatar} name={owner()} size={24} />
                            <span>{owner()}</span>
                          </span>
                        }
                      >
                        <button type="button" class="opendock-author-link" onClick={() => props.onAuthor(owner())}>
                          <Avatar src={p().avatar} name={owner()} size={24} />
                          <span>{owner()}</span>
                        </button>
                      </Show>
                    </section>
                  )}
                </Show>
                <section>
                  <h4>{ctx.t('detail.about')}</h4>
                  <dl class="opendock-facts">
                    <For each={facts(ctx, p(), mine()?.version ?? mine()?.target)}>
                      {([label, value]) => (
                        <>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </>
                      )}
                    </For>
                  </dl>
                </section>
                <section>
                  <h4>{ctx.t('fact.health')}</h4>
                  <p>{p().healthLabel}</p>
                  <For each={p().healthReasons}>{(reason) => <p class="opendock-muted">{reason}</p>}</For>
                  <Show when={p().installable === 'yes'}>
                    <p class="opendock-muted">{compat(p())}</p>
                  </Show>
                </section>
                <Show when={p().recentVersions.length}>
                  <section>
                    <h4>{ctx.t('detail.versions')}</h4>
                    <dl class="opendock-facts">
                      <For each={p().recentVersions.slice(0, 5)}>
                        {(v) => (
                          <>
                            <dt>{v.version}</dt>
                            <dd>{v.published.slice(0, 10)}</dd>
                          </>
                        )}
                      </For>
                    </dl>
                  </section>
                </Show>
                <section>
                  <h4>{ctx.t('detail.links')}</h4>
                  <div class="opendock-links">
                    <For each={links(p())}>
                      {([label, url]) => (
                        <ui.Button size="small" variant="ghost" icon="square-arrow-top-right" onClick={() => ctx.system.openExternal(url)}>
                          {label}
                        </ui.Button>
                      )}
                    </For>
                  </div>
                </section>
              </aside>
            </div>
          )}
        </Show>
      </ui.SettingsLayout>
    </div>
  );
}

/** An author's page: their GitHub profile, totals and every plugin they publish, listed as the market lists them. */
export function AuthorPage(props: {
  market: MarketState;
  login: string;
  backLabel: string;
  onBack: () => void;
  list: (plugins: CatalogEntry[]) => JSX.Element;
}) {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const key = `${props.market.locale()}|${props.login.toLowerCase()}`;
  const [author, setAuthor] = createSignal<AuthorDetail | undefined>(authorCache.get(key));
  const [failed, setFailed] = createSignal<string>();
  if (!author())
    props.market
      .rpc()
      .author({ login: props.login, locale: props.market.locale() }, props.market.location())
      .then((a) => {
        authorCache.set(key, a as AuthorDetail);
        setAuthor(a as AuthorDetail);
      })
      .catch((err) => {
        const text = errorText(err);
        setFailed(fromOlderSite(text) ? ctx.t('author.olderSite') : text);
      });

  const facts = (a: AuthorDetail): [string, string][] =>
    [
      [ctx.t('author.plugins'), String(a.plugins.length)],
      [ctx.t('fact.stars'), compact(a.stars)],
      [ctx.t('fact.downloads'), compact(a.downloadsMonth)],
      [ctx.t('author.company'), a.company],
      [ctx.t('author.location'), a.location],
    ].filter((f): f is [string, string] => !!f[1]);
  const links = (a: AuthorDetail): [string, string][] =>
    [
      [a.github ? ctx.t('author.github') : ctx.t('author.npm'), a.profileUrl],
      [ctx.t('link.page'), a.url],
      [ctx.t('link.homepage'), a.website ? (/^https?:/.test(a.website) ? a.website : `https://${a.website}`) : null],
    ].filter((l): l is [string, string] => !!l[1]);

  return (
    <div class="opendock-page">
      <BackRow label={props.backLabel} onBack={props.onBack} />
      <ui.SettingsLayout
        title={author()?.name ?? props.login}
        description={author()?.name ? props.login : undefined}
        actions={
          <div class="opendock-actions">
            <Show when={author()}>
              {(a) => (
                <For each={links(a())}>
                  {([label, url]) => (
                    <ui.Button size="small" variant="ghost" icon="square-arrow-top-right" onClick={() => ctx.system.openExternal(url)}>
                      {label}
                    </ui.Button>
                  )}
                </For>
              )}
            </Show>
          </div>
        }
      >
        <Show when={author()} fallback={<Show when={failed()} fallback={<ui.Loader size="large" />}>{(f) => <p>{f()}</p>}</Show>}>
          {(a) => (
            <div class="opendock-body">
              <div class="opendock-author-head">
                <Avatar src={a().avatar} name={a().login} size={64} />
                <div class="opendock-author-copy">
                  <Show when={a().bio}>{(b) => <p class="opendock-lead">{b()}</p>}</Show>
                  <div class="opendock-author-stats">
                    <For each={facts(a())}>
                      {([label, value]) => (
                        <span>
                          <span class="opendock-muted">{label}</span> {value}
                        </span>
                      )}
                    </For>
                  </div>
                </div>
              </div>
              <div class="opendock-head">
                <span class="opendock-section-title">{ctx.plural('count', a().plugins.length)}</span>
              </div>
              {props.list(a().plugins)}
            </div>
          )}
        </Show>
      </ui.SettingsLayout>
    </div>
  );
}

export function MarketPage(props: { market: MarketState; filter?: Filter }) {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const m = props.market;
  const [query, setQuery] = createSignal('');
  const [filter, setFilter] = createSignal<Filter>(props.filter ?? 'all');
  const [category, setCategory] = createSignal('all');
  const [compat, setCompat] = createSignal<Compat>('all');
  const [page, setPage] = createSignal(0);
  let top: HTMLDivElement | undefined;
  // Pages opened over the list (a plugin, an author, a plugin of that author…), newest last, each with the
  // scroll position of the page under it. The list keeps its search, filters and page meanwhile.
  type View = { kind: 'plugin'; name: string } | { kind: 'author'; login: string };
  const [stack, setStack] = createSignal<{ view: View; under: number }[]>([]);
  const shown = () => stack().at(-1)?.view;
  let scroller: HTMLElement | undefined;
  const push = (view: View) => {
    scroller = scrollParent(top) ?? scroller;
    setStack((s) => [...s, { view, under: scroller?.scrollTop ?? 0 }]);
    if (scroller) scroller.scrollTop = 0;
  };
  const open = (name: string) => push({ kind: 'plugin', name });
  const openAuthor = (login: string) => push({ kind: 'author', login });
  const back = () => {
    const under = stack().at(-1)?.under ?? 0;
    setStack((s) => s.slice(0, -1));
    requestAnimationFrame(() => {
      if (scroller) scroller.scrollTop = under;
    });
  };
  /** What the back button returns to: the author whose page is underneath, or the list. */
  const backLabel = () => {
    const under = stack().at(-2)?.view;
    return under?.kind === 'author' ? under.login : under?.kind === 'plugin' ? under.name : ctx.t('back');
  };

  onMount(() => {
    void m.load();
    void m.loadInstalled(true);
  });

  const categoryNames = createMemo(() => Object.fromEntries((m.catalog()?.categories ?? []).map((c) => [c.id, c.name])));
  const byName = createMemo(() => new Map((m.catalog()?.plugins ?? []).map((p) => [p.name, p])));

  /** Installed packages OpenDock does not list still show under Installed, with what is known. */
  const stub = (p: InstalledPlugin): CatalogEntry => ({
    name: p.name,
    slug: p.name,
    title: p.name,
    description: p.error,
    keywords: [],
    category: '',
    owner: null,
    version: p.version,
    stars: 0,
    downloadsMonth: null,
    score: 0,
    opencode: null,
    surfaces: [],
    desktop: false,
    health: 'ok',
    featured: false,
    deprecated: false,
    archived: false,
    updatedAt: null,
    installable: 'unknown',
  });

  const prefs = ctx.stores.prefs;
  const sort = () => prefs.value.sort;
  const layout = () => prefs.value.layout;
  const setPrefs = (next: Partial<{ sort: Sort; layout: Layout }>) => {
    prefs.update((draft) => {
      Object.assign(draft, next);
      return undefined;
    });
  };

  const compatCounts = createMemo(() => {
    const all = m.catalog()?.plugins ?? [];
    return { v2: all.filter((p) => fitsCompat(p, 'v2')).length, v1: all.filter((p) => fitsCompat(p, 'v1')).length, desktop: all.filter((p) => p.desktop).length };
  });
  const results = createMemo(() => {
    const all = m.catalog()?.plugins ?? [];
    const mine = m.installed();
    let list: CatalogEntry[] =
      filter() === 'all'
        ? all
        : [...mine.values()].filter((p) => filter() === 'installed' || p.outdated).map((p) => byName().get(p.name) ?? stub(p));
    if (category() !== 'all') list = list.filter((p) => p.category === category());
    if (compat() !== 'all') list = list.filter((p) => fitsCompat(p, compat()));
    if (query().trim()) list = searchCatalog(list, query(), categoryNames());
    // "Ranking" keeps OpenDock's order, or the search's best matches first.
    const by = sort();
    return by === 'score' ? list : [...list].sort(ORDER[by]);
  });

  const empty = () =>
    query().trim() ? ctx.t('none.search', { query: query().trim() }) : filter() === 'updates' ? ctx.t('none.updates') : ctx.t('none.installed');

  const pages = () => Math.max(1, Math.ceil(results().length / PAGE));
  // Stays in range when a filter or a reload shortens the list.
  const current = () => Math.min(page(), pages() - 1);
  const go = (n: number) => {
    setPage(Math.max(0, Math.min(n, pages() - 1)));
    top?.scrollIntoView({ block: 'start' });
  };
  const pager = () => (
    <Show when={pages() > 1}>
      <div class="opendock-pager">
        <ui.Button size="small" variant="ghost" icon="chevron-left" disabled={current() === 0} onClick={() => go(current() - 1)}>
          {ctx.t('page.prev')}
        </ui.Button>
        <span class="opendock-muted">{ctx.t('page.of', { page: current() + 1, pages: pages() })}</span>
        <ui.Button size="small" variant="ghost" disabled={current() >= pages() - 1} onClick={() => go(current() + 1)}>
          {ctx.t('page.next')}
        </ui.Button>
      </div>
    </Show>
  );

  /** " · owner", a link to the author's page; left out on that author's own page. */
  const owner = (p: CatalogEntry) => {
    const here = shown();
    if (!p.owner || (here?.kind === 'author' && here.login.toLowerCase() === p.owner.toLowerCase())) return null;
    const login = p.owner;
    if (!hasAuthorPage(login)) return <>{` · ${login}`}</>;
    return (
      <>
        {' · '}
        <button type="button" class="opendock-owner" onClick={() => openAuthor(login)}>
          {login}
        </button>
      </>
    );
  };
  /** A set of plugins in the chosen layout, for pages other than the main list. */
  const listOf = (plugins: CatalogEntry[]): JSX.Element => (
    <Show
      when={layout() === 'grid'}
      fallback={
        <ui.SettingsSection>
          <For each={plugins}>{row}</For>
        </ui.SettingsSection>
      }
    >
      <div class="opendock-grid">
        <For each={plugins}>{card}</For>
      </div>
    </Show>
  );
  const row = (p: CatalogEntry): JSX.Element => {
    const mine = () => m.installed().get(p.name);
    const details = () => open(p.name);
    return (
      <ui.SettingsRow
        title={
          <span class="opendock-title">
            <Avatar src={p.avatar} name={p.name} size={36} class="opendock-row-avatar" />
            <button type="button" class="opendock-name" onClick={details}>
              {p.name}
            </button>
            <Tags plugin={p} mine={mine()} listed={byName().has(p.name)} />
          </span>
        }
        description={
          <span class="opendock-description">
            <Show when={p.description}>{(d) => <span class="opendock-clamp">{d()}</span>}</Show>
            <Show when={byName().has(p.name)}>
              <span class="opendock-faint">
                ★ {compact(p.stars)} · ↓ {compact(p.downloadsMonth)} · {categoryNames()[p.category] ?? p.category}
                {owner(p)}
              </span>
            </Show>
          </span>
        }
      >
        <RowAction market={m} plugin={p} mine={mine()} onDetails={details} />
      </ui.SettingsRow>
    );
  };

  const card = (p: CatalogEntry): JSX.Element => {
    const mine = () => m.installed().get(p.name);
    const details = () => open(p.name);
    return (
      <div class="opendock-card">
        <div class="opendock-card-head">
          <Avatar src={p.avatar} name={p.name} size={36} />
          <div class="opendock-title">
            <button type="button" class="opendock-name opendock-card-name" onClick={details}>
              {p.name}
            </button>
            <Tags plugin={p} mine={mine()} listed={byName().has(p.name)} />
          </div>
        </div>
        <p class="opendock-card-text">{p.description ?? ''}</p>
        <div class="opendock-card-foot">
          <span class="opendock-faint">
            <Show when={byName().has(p.name)}>
              ★ {compact(p.stars)} · ↓ {compact(p.downloadsMonth)} · {categoryNames()[p.category] ?? p.category}
              {owner(p)}
            </Show>
          </span>
          <RowAction market={m} plugin={p} mine={mine()} onDetails={details} />
        </div>
      </div>
    );
  };

  const visible = () => results().slice(current() * PAGE, (current() + 1) * PAGE);

  // Filters sit on the count line, right-aligned, so the search box has the row to itself.
  const filters = () => (
    <div class="opendock-filters">
      <ui.Select
        label={ctx.t('filter.label')}
        value={filter()}
        onChange={(v) => {
          setFilter(v);
          setPage(0);
          if (v === 'updates') void m.loadInstalled(true);
        }}
        options={[
          { value: 'all', label: ctx.t('filter.all') },
          { value: 'installed', label: ctx.t('filter.installed') },
          { value: 'updates', label: ctx.t('filter.updates') },
        ]}
      />
      <ui.Select
        label={ctx.t('compat.label')}
        value={compat()}
        onChange={(v) => {
          setCompat(v);
          setPage(0);
        }}
        options={(['all', 'v2', 'v1', 'desktop'] as const).map((value) => ({
          value,
          label: value === 'all' ? ctx.t('compat.all') : `${ctx.t(`compat.${value}`)} (${compatCounts()[value]})`,
        }))}
      />
      <ui.Select
        label={ctx.t('category.label')}
        value={category()}
        onChange={(v) => {
          setCategory(v);
          setPage(0);
        }}
        options={[
          { value: 'all', label: ctx.t('category.all') },
          ...(m.catalog()?.categories ?? []).map((c) => ({ value: c.id, label: `${c.name} (${c.count})` })),
        ]}
      />
      <ui.Select
        label={ctx.t('sort.label')}
        value={sort()}
        onChange={(v) => {
          setPrefs({ sort: v });
          setPage(0);
        }}
        options={SORTS.map((value) => ({ value, label: ctx.t(`sort.${value}`) }))}
      />
    </div>
  );

  const footer = () => (
    <div class="opendock-footer">
      <Show when={filter() !== 'all' && [...m.installed().values()].some((p) => p.outdated)}>
        <ui.Button size="small" onClick={() => void m.update([])}>
          {ctx.t('update.all')}
        </ui.Button>
      </Show>
      <span class="opendock-faint">{ctx.t('from.opendock')}</span>
    </div>
  );

  return (
    <Show
      when={shown()}
      keyed
      fallback={
        <ui.SettingsLayout
          title={ctx.t('title')}
          description={ctx.t('description')}
          actions={
            <div class="opendock-actions">
              <ui.Tooltip value={ctx.t('layout.list')}>
                <ui.IconButton icon="bullet-list" label={ctx.t('layout.list')} pressed={layout() === 'list'} onClick={() => setPrefs({ layout: 'list' })} />
              </ui.Tooltip>
              <ui.Tooltip value={ctx.t('layout.grid')}>
                <ui.IconButton icon={ctx.icons.cards} label={ctx.t('layout.grid')} pressed={layout() === 'grid'} onClick={() => setPrefs({ layout: 'grid' })} />
              </ui.Tooltip>
            <ui.Tooltip value={ctx.t('refresh')}>
              <ui.IconButton
                icon="refresh"
                label={ctx.t('refresh')}
                busy={m.loading()}
                onClick={() => {
                  clearPageCaches();
                  void m.load(true);
                  void m.loadInstalled(true);
                }}
              />
            </ui.Tooltip>
            </div>
          }
        >
          <div ref={top} class="opendock-body">
          <div class="opendock-controls">
            <ui.TextInput
              label={ctx.t('search.label')}
              placeholder={ctx.t('search.placeholder')}
              type="search"
              value={query()}
              onInput={(v) => {
                setQuery(v);
                setPage(0);
              }}
              class="opendock-search"
              autofocus
            />
          </div>

          <Show
            when={m.catalog()}
            fallback={
              <Show when={m.error()} fallback={<div class="opendock-center"><ui.Loader size="large" /></div>}>
                {(e) => (
                  <ui.SettingsSection title={ctx.t('unreachable')}>
                    <ui.SettingsRow title={e()}>
                      <ui.Button size="small" onClick={() => void m.load(true)}>
                        {ctx.t('retry')}
                      </ui.Button>
                    </ui.SettingsRow>
                  </ui.SettingsSection>
                )}
              </Show>
            }
          >
            <div class="opendock-head">
              <span class="opendock-section-title">{ctx.plural('count', results().length)}</span>
              {filters()}
            </div>
            <Show
              when={layout() === 'grid' && results().length}
              fallback={
                <ui.SettingsSection footer={footer()}>
                  <Show when={results().length} fallback={<ui.SettingsRow title={empty()} />}>
                    <For each={visible()}>{row}</For>
                  </Show>
                </ui.SettingsSection>
              }
            >
              <div class="opendock-section">
                <div class="opendock-grid">
                  <For each={visible()}>{card}</For>
                </div>
                {footer()}
              </div>
            </Show>
            {pager()}
          </Show>
          </div>
        </ui.SettingsLayout>
      }
    >
      {(view) =>
        view.kind === 'plugin' ? (
          <DetailPage market={m} name={view.name} backLabel={backLabel()} onBack={back} onAuthor={openAuthor} />
        ) : (
          <AuthorPage market={m} login={view.login} backLabel={backLabel()} onBack={back} list={listOf} />
        )
      }
    </Show>
  );
}

/**
 * Styles on the app's own theme tokens (--v2-*), with the values the desktop UI's Settings uses: 13px text,
 * weight 530 titles, muted descriptions, lists on bg-layer-01 with a 0.5px inset border and 8px corners.
 */
export const css = `
.opendock-body { display: flex; flex-direction: column; gap: 12px; }
.opendock-controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.opendock-search { flex: 1 1 auto; min-width: 200px; }
/* The avatar sits left of a row's title and description; the app's row has no leading slot, so the copy makes room. */
.opendock-avatar { display: inline-grid; place-items: center; flex-shrink: 0; overflow: hidden; border-radius: 8px; background: var(--v2-background-bg-layer-02); box-shadow: inset 0 0 0 .5px var(--v2-border-border-muted); }
.opendock-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
.opendock-avatar-letter { font-size: 14px; font-weight: 530; color: var(--v2-text-text-muted); }
[data-slot="settings-row-copy"]:has(.opendock-row-avatar) { position: relative; padding-left: 48px; min-height: 36px; }
.opendock-row-avatar { position: absolute; left: 0; top: 2px; }
.opendock-card-head { display: flex; align-items: center; gap: 10px; min-width: 0; }
.opendock-detail-head { display: flex; align-items: center; gap: 12px; }
.opendock-title { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.opendock-name { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: left; overflow-wrap: anywhere; }
.opendock-name:hover { text-decoration: underline; text-decoration-color: var(--v2-border-border-strong); text-underline-offset: 2px; }
.opendock-description { display: flex; flex-direction: column; gap: 4px; }
.opendock-clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.opendock-muted { color: var(--v2-text-text-muted); }
.opendock-faint { color: var(--v2-text-text-faint); font-size: 12px; line-height: 16px; }
.opendock-warn { color: var(--v2-state-fg-warning); }
.opendock-actions { display: inline-flex; gap: 6px; align-items: center; justify-content: flex-end; }
.opendock-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-top: 4px; }
.opendock-filters { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; }
.opendock-section { display: flex; flex-direction: column; gap: 16px; }
.opendock-section-title { font-size: 13px; font-weight: 530; line-height: 16px; color: var(--v2-text-text-base); }
.opendock-body > .opendock-grid { margin: 0; }
.opendock-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.opendock-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 16px; border-radius: 8px; background-color: var(--v2-background-bg-layer-01); box-shadow: inset 0 0 0 .5px var(--v2-border-border-muted); font-size: 13px; line-height: 20px; color: var(--v2-text-text-base); }
.opendock-card-name { font-weight: 530; line-height: 16px; }
.opendock-card-text { flex: 1; margin: 0; color: var(--v2-text-text-muted); font-weight: 440; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.opendock-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.opendock-pager { display: flex; align-items: center; justify-content: center; gap: 12px; color: var(--v2-text-text-muted); font-size: 13px; }
.opendock-footer { display: flex; gap: 12px; align-items: center; }
.opendock-center { display: flex; justify-content: center; padding: 48px 0; }
.opendock-page { display: flex; flex-direction: column; }
/*
 * The back link takes the top space the app gives a settings page's header (48px, 12px when narrow). The header is
 * sticky, so the link is too, just above it: both stay put while the README scrolls, with the same room above.
 */
.opendock-back { position: sticky; top: 0; z-index: 10; box-sizing: border-box; height: 64px; padding-top: 32px; background: var(--v2-background-bg-base); }
.opendock-back > * { margin-left: -8px; }
.settings-screen .opendock-page .settings-tab-header { top: 64px; padding-top: 8px; }
@container settings-screen (width <= 799px) {
  .opendock-back { height: 40px; padding-top: 8px; }
  .settings-screen .opendock-page .settings-tab-header { top: 40px; }
}
.opendock-detail { display: grid; grid-template-columns: minmax(0, 1fr) 220px; gap: 32px; width: 100%; font-size: 13px; line-height: 20px; color: var(--v2-text-text-base); }
.opendock-detail p { margin: 0; }
.opendock-detail-main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.opendock-lead { font-size: 14px; }
.opendock-detail-side { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
/* The sidebar stays in view below the sticky back row and title while the README scrolls; a tall one scrolls on its own. */
.opendock-detail-side { position: sticky; top: calc(var(--opendock-stick, 0px) + 16px); align-self: start; max-height: calc(100vh - var(--opendock-stick, 0px) - 48px); overflow-y: auto; scrollbar-width: none; }
.opendock-author-link { display: inline-flex; align-items: center; gap: 8px; margin: 0 0 0 -4px; padding: 2px 4px; border: 0; border-radius: 6px; background: none; font: inherit; font-weight: 530; color: var(--v2-text-text-base); cursor: pointer; }
.opendock-author-link:hover { background: var(--v2-background-bg-layer-02); }
.opendock-author-link .opendock-avatar { border-radius: 6px; }
.opendock-owner { border: 0; padding: 0; background: none; font: inherit; color: inherit; cursor: pointer; }
.opendock-owner:hover { color: var(--v2-text-text-base); text-decoration: underline; }
.opendock-author-head { display: flex; align-items: center; gap: 16px; }
.opendock-author-head .opendock-avatar { border-radius: 12px; }
.opendock-author-copy { display: flex; flex-direction: column; gap: 6px; min-width: 0; font-size: 13px; line-height: 20px; }
.opendock-author-stats { display: flex; flex-wrap: wrap; gap: 4px 16px; color: var(--v2-text-text-base); }
.opendock-detail-side section { display: flex; flex-direction: column; gap: 6px; }
.opendock-detail-side h4 { margin: 0; font-size: 12px; font-weight: 530; line-height: 16px; color: var(--v2-text-text-faint); }
.opendock-facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; }
.opendock-facts dt { color: var(--v2-text-text-muted); }
.opendock-facts dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
.opendock-links { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin-left: -8px; }
/* One column when the page itself is narrow (the window minus the settings sidebar), not the window. */
.opendock-page { container: opendock-page / inline-size; }
@container opendock-page (width < 640px) { .opendock-detail { grid-template-columns: minmax(0, 1fr); } .opendock-detail-side { position: static; max-height: none; } }
.opendock-author-plain { cursor: default; }
.opendock-author-plain:hover { background: none; }
.opendock-readme { min-width: 0; overflow-wrap: anywhere; color: var(--v2-text-text-base); }
.opendock-readme > :first-child { margin-top: 0; }
.opendock-readme :is(p, ul, ol, pre, table, blockquote, details) { margin: 0 0 12px; }
.opendock-readme :is(h1, h2, h3, h4, h5, h6) { margin: 20px 0 8px; font-weight: 530; line-height: 1.3; }
.opendock-readme h1 { font-size: 20px; }
.opendock-readme h2 { font-size: 16px; padding-bottom: 6px; border-bottom: .5px solid var(--v2-border-border-base); }
.opendock-readme h3 { font-size: 14px; }
.opendock-readme :is(h4, h5, h6) { font-size: 13px; }
.opendock-readme :is(ul, ol) { padding-left: 20px; }
.opendock-readme li + li { margin-top: 2px; }
.opendock-readme a { color: var(--v2-text-text-accent); text-decoration: none; cursor: pointer; }
.opendock-readme a:hover { color: var(--v2-text-text-accent-hover); text-decoration: underline; }
.opendock-readme img { display: inline; max-width: 100%; height: auto; vertical-align: middle; }
.opendock-readme picture { display: inline; }
.opendock-readme :is(code, pre) { font-family: var(--v2-font-family-code); font-size: 12px; }
.opendock-readme :not(pre) > code { padding: 1px 4px; border-radius: 4px; background: var(--v2-background-bg-layer-02); }
.opendock-readme pre { padding: 12px; border-radius: 8px; background: var(--v2-background-bg-layer-01); box-shadow: inset 0 0 0 .5px var(--v2-border-border-muted); overflow-x: auto; line-height: 18px; }
.opendock-readme blockquote { padding-left: 12px; border-left: 2px solid var(--v2-border-border-strong); color: var(--v2-text-text-muted); }
.opendock-readme table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
.opendock-readme :is(th, td) { padding: 4px 10px; border: .5px solid var(--v2-border-border-base); }
.opendock-readme th { font-weight: 530; background: var(--v2-background-bg-layer-01); }
.opendock-readme hr { border: 0; border-top: .5px solid var(--v2-border-border-base); margin: 16px 0; }
.opendock-readme summary { cursor: pointer; }
`;
