// Run with node scripts/test/pagination-http.mjs after an isolated standalone build.
// No real database, credentials, user .env files or fixed listening ports.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = JSON.parse(await readFile(new URL('../../src/data/plugins.json', import.meta.url)));
const records = Array.from({ length: 31 }, (_, i) => ({
  ...base.plugins[0], slug: 'fixture-' + i, name: 'fixture-' + i, category: 'ui',
  owner: i < 20 || i === 30 ? 'example' : 'other', blocked: false, excluded: false,
  repoSlug: null, republishOf: null,
}));
const snapshot = (n, count = n) => JSON.stringify({
  ...base, total: n, plugins: records.slice(0, n),
  categories: base.categories.map((c) => ({ ...c, count: c.id === 'ui' ? count : 0 })),
});

async function server() {
  // Keep Next's rewrite hostname, bind only to an ephemeral loopback port.
  const listen = net.Server.prototype.listen;
  let bound;
  net.Server.prototype.listen = function (...args) {
    assert.equal(args[1], '0.0.0.0');
    args[0] = 0;
    args[1] = '127.0.0.1';
    bound = this;
    return listen.apply(this, args);
  };
  await import('../../apps/web/.next/standalone/apps/web/server.js');
  if (!bound.listening) await once(bound, 'listening');
  const url = 'http://127.0.0.1:' + bound.address().port;
  await fetch(url + '/robots.txt'); // complete instrumentation without a database
  let offline = true;
  globalThis.__opendockDb = {
    select(fields) {
      if (offline) throw new Error('simulated database outage');
      const rows = fields?.record ? [{ record: records[30] }] : [];
      return { from: () => Object.assign(rows, { where: () => rows }) };
    },
  };
  process.on('message', (action) => {
    if (action === 'publish') globalThis.__opendockSnapshotGen = (globalThis.__opendockSnapshotGen ?? 0) + 1;
    else {
      process.env.DATABASE_URL = 'mock-only';
      offline = action === 'down';
    }
    process.send('ok');
  });
  process.send(url);
}

async function run() {
  const dir = await mkdtemp(join(tmpdir(), 'pagination-http-'));
  const file = join(dir, 'plugins.json');
  const child = fork(fileURLToPath(import.meta.url), ['serve'], {
    env: { HOME: dir, TMPDIR: dir, HOSTNAME: '0.0.0.0', NEXT_TELEMETRY_DISABLED: '1', OPENDOCK_REPO_DIR: dir, OPENDOCK_DATA_DIR: dir },
    execArgv: [],
  });
  const message = async (action) => {
    if (action) child.send(action);
    const [value] = await once(child, 'message', { signal: AbortSignal.timeout(15000) });
    return value;
  };
  try {
    const origin = await message();
    let checks = 0;
    async function check(path, status, canonical = path, noindex = status === 404) {
      const res = await fetch(origin + path, { redirect: 'manual' });
      const html = (await res.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replaceAll('&amp;', '&');
      const cache = res.headers.get('cache-control') ?? '';
      const robots = res.headers.get('x-robots-tag') ?? '';
      const meta = html.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? '';
      console.log(path, res.status, cache, 'robots:', robots || '-', meta || '-');
      assert.equal(res.status, status, path);
      assert.match(cache, /no-store/);
      assert.equal(/noindex|none/i.test(meta + robots), noindex);
      assert.doesNotMatch(res.headers.get('link') ?? '', /hreflang/i);
      if (status === 503) {
        assert.equal(res.headers.get('retry-after'), '15');
        assert.equal(meta + robots, '');
        assert.doesNotMatch(html, /canonical/);
      }
      if (status === 200) {
        const suffix = canonical.replace(/^\/(zh|pt-br|ja)(?=\/)/, '');
        assert.ok(html.includes('rel="canonical" href="https://www.opendock.net' + canonical + '"'));
        const links = [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"/gi)];
        assert.equal(links.length, 11);
        for (const [, lang, href] of links) {
          const prefix = ['en', 'x-default'].includes(lang) ? '' : lang === 'zh-CN' ? '/zh' : '/' + lang.toLowerCase();
          assert.equal(href, 'https://www.opendock.net' + prefix + suffix);
        }
      }
      checks++;
    }
    async function pages(status, page = '2') {
      for (const path of ['/plugins?page=', '/zh/plugins?category=ui&page=', '/pt-br/authors/example?page=']) {
        await check(path + page, status);
      }
    }
    // No seed on this isolated server. Retry without a generation change.
    await pages(503);
    for (const bytes of ['{', snapshot(0), snapshot(30, 31)]) {
      await writeFile(file, bytes);
      await pages(503);
    }
    await writeFile(file, snapshot(30));
    await pages(404);
    await pages(404, '0');
    await check('/zh/plugins?category=ui&page=1', 200, '/zh/plugins?category=ui');
    await check('/ja/plugins?q=fixture', 200, '/ja/plugins', true);
    await check('/plugins?sort=updated', 200, '/plugins', true);
    // Author first after publication. A failed swap must not poison the
    // generation or turn a previously valid last page into a negative answer.
    await writeFile(file, snapshot(31));
    await message('publish');
    await check('/pt-br/authors/example?page=2', 200);
    await pages(200);
    await writeFile(file, snapshot(30, 31));
    await message('publish');
    await pages(200);
    await pages(503, '3');
    await rm(file);
    await message('publish');
    await pages(200);
    await pages(503, '3');
    await writeFile(file, snapshot(30));
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await pages(404); // genuine shrink, same generation retried successfully
    await writeFile(file, '{');
    await message('publish');
    await pages(503);
    await check('/zh/plugins?category=ui', 200);
    await writeFile(file, snapshot(30));
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await pages(404);
    await message('down');
    await pages(503);
    await check('/plugins', 200);
    await check('/zh/plugins?category=ui', 200);
    await check('/pt-br/authors/example', 200);
    await check('/authors/absent', 503);
    await check('/plugins?category=ui&maintained=1&page=2', 503);
    await check('/zh/plugins?page=2&page=2', 404);
    await check('/plugins?sort=updated', 200, '/plugins', true);
    await pages(404, '1.5');
    await message('up');
    await pages(503); // cached failure
    await new Promise((resolve) => setTimeout(resolve, 15100));
    await pages(200);
    await pages(404, '3');
    await message('down');
    await new Promise((resolve) => setTimeout(resolve, 15100));
    await pages(200); // previously accepted plugin remains visible
    await pages(503, '3');
    await writeFile(file, '{');
    await message('publish');
    await pages(200);
    await pages(503, '3');
    console.log(checks, 'HTTP checks passed');
  } finally {
    child.kill();
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.send && process.argv[2] === 'serve') await server();
else await run();
