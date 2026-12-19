import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const webRoot = path.join(repoRoot, 'apps/web');
process.env.OPENDOCK_REPO_DIR = repoRoot;

// Minimal loader so Node's test runner can import the Next.js route handler
// directly without a bundler, database, or Next.js runtime.
const loaderSource = `
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB_ROOT = ${JSON.stringify(webRoot)};

function resolveTs(basePath) {
  for (const candidate of [basePath, basePath + '.ts', basePath + '.tsx', basePath + '.mjs', basePath + '.js', path.join(basePath, 'index.ts')]) {
    if (existsSync(candidate)) return pathToFileURL(candidate).href;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@/lib/api' || specifier === '@/lib/overrides' || specifier === 'next-intl/routing' || specifier === 'next/server') {
    return { url: 'virtual:' + specifier, shortCircuit: true };
  }
  if (specifier.startsWith('@/')) {
    const resolved = resolveTs(path.join(WEB_ROOT, specifier.slice(2)));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file://')) {
    const parentFile = fileURLToPath(context.parentURL);
    if (parentFile.startsWith(WEB_ROOT)) {
      const resolved = resolveTs(path.resolve(path.dirname(parentFile), specifier));
      if (resolved) return { url: resolved, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url === 'virtual:@/lib/api') {
    return { format: 'module', shortCircuit: true, source: 'export const clientKey = () => "127.0.0.1";' };
  }
  if (url === 'virtual:@/lib/overrides') {
    return { format: 'module', shortCircuit: true, source: 'export const syncOverrides = async () => {};' };
  }
  if (url === 'virtual:next/server') {
    return { format: 'module', shortCircuit: true, source: 'export {};' };
  }
  if (url === 'virtual:next-intl/routing') {
    return { format: 'module', shortCircuit: true, source: 'export const defineRouting = (config) => config;' };
  }
  if (url.startsWith('file://') && url.endsWith('.json')) {
    const json = readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: 'export default ' + json + ';' };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript,${encodeURIComponent(loaderSource)}`);

const { POST } = await import('../../apps/web/app/api/mcp/route.ts');
const { SITE } = await import('../../apps/web/lib/seo.ts');

async function callMcpTool(name, args) {
  const req = {
    nextUrl: new URL('https://0.0.0.0:3000/api/mcp'),
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  };
  const res = await POST(req);
  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.equal(payload.error, undefined);
  assert.equal(payload.result.isError, false);
  return payload.result.structuredContent;
}

test('search_plugins uses canonical SITE URL even when req.nextUrl.origin is https://0.0.0.0:3000', async () => {
  const en = await callMcpTool('search_plugins', { limit: 3 });
  assert.ok(en.plugins.length > 0, 'expected at least one plugin');
  for (const plugin of en.plugins) {
    assert.match(plugin.url, new RegExp(`^${SITE.replaceAll('.', '\\.')}/plugins/[^/]+$`));
    assert.ok(!plugin.url.includes('0.0.0.0'));
  }

  const zh = await callMcpTool('search_plugins', { limit: 3, language: 'zh' });
  assert.ok(zh.plugins.length > 0, 'expected at least one plugin for zh');
  for (const plugin of zh.plugins) {
    assert.match(plugin.url, new RegExp(`^${SITE.replaceAll('.', '\\.')}/zh/plugins/[^/]+$`));
    assert.ok(!plugin.url.includes('0.0.0.0'));
  }
});

test('get_plugin uses canonical SITE URL for en and zh when req.nextUrl.origin is https://0.0.0.0:3000', async () => {
  const { plugins } = await callMcpTool('search_plugins', { limit: 1 });
  const sample = plugins[0];
  assert.ok(sample?.name && sample?.url);

  const en = await callMcpTool('get_plugin', { name: sample.name });
  assert.equal(en.url, sample.url);
  assert.match(en.url, new RegExp(`^${SITE.replaceAll('.', '\\.')}/plugins/[^/]+$`));
  assert.ok(!en.url.includes('0.0.0.0'));

  const zh = await callMcpTool('get_plugin', { name: sample.name, language: 'zh' });
  assert.equal(zh.url, sample.url.replace(`${SITE}/plugins/`, `${SITE}/zh/plugins/`));
  assert.ok(!zh.url.includes('0.0.0.0'));
});
