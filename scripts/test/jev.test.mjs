import test from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORIES } from '../lib/categories.mjs';
import {
  JEV_MODEL,
  askJev,
  jevCacheKey,
  jevCategory,
  jevQuestions,
  jevState,
  pluginVerdict,
  readJevAnswers,
  readmeExcerpt,
  runJev,
} from '../lib/jev.mjs';

// Shape from docs.typesafe.ai (Choice and Noul response structure).
const response = (category, probs, noul) => ({
  model: 'jev-1.14.0',
  answers: {
    category: { type: 'choice', choice: category, confidence: 0.5, probabilities: probs },
    is_opencode_plugin: { type: 'noul', noul },
  },
  usage: { input_tokens: 900, output_tokens: 40 },
});

function memoryCache() {
  const data = new Map();
  return { get: (k) => data.get(k), set: (k, v) => data.set(k, v), save: async () => {}, data };
}

test('reads the category choice, its probability and the plugin probability', () => {
  assert.deepEqual(readJevAnswers(response('memory', { memory: 0.8123, tools: 0.1877 }, 0.9644)), {
    category: 'memory',
    categoryP: 0.812,
    pluginP: 0.964,
  });
});

test('treats unknown categories and malformed answers as no answer', () => {
  assert.deepEqual(readJevAnswers(response('cooking', { cooking: 1 }, 1.4)), { category: null, categoryP: null, pluginP: null });
  assert.deepEqual(readJevAnswers({}), { category: null, categoryP: null, pluginP: null });
  assert.deepEqual(readJevAnswers(null), { category: null, categoryP: null, pluginP: null });
});

test('uses the Jev category only above the threshold', () => {
  assert.equal(jevCategory({ category: 'git', categoryP: 0.6 }), 'git');
  assert.equal(jevCategory({ category: 'git', categoryP: 0.59 }), null);
  assert.equal(jevCategory(undefined), null);
});

test('plugin verdict: curated beats manifest beats Jev; thresholds split no / review / yes', () => {
  assert.equal(pluginVerdict({ pluginP: 0.05, curated: true }), 'yes');
  assert.equal(pluginVerdict({ pluginP: 0.99, curated: false }), 'no');
  assert.equal(pluginVerdict({ pluginP: 0.05, manifestSignal: true }), 'yes');
  assert.equal(pluginVerdict({ pluginP: 0.19 }), 'no');
  assert.equal(pluginVerdict({ pluginP: 0.2 }), 'review');
  assert.equal(pluginVerdict({ pluginP: 0.59 }), 'review');
  assert.equal(pluginVerdict({ pluginP: 0.6 }), 'yes');
  assert.equal(pluginVerdict({ pluginP: null }), 'unknown');
});

test('state drops empty fields and README noise; questions cover every category', () => {
  const state = jevState({
    name: 'opencode-foo',
    description: 'Does foo',
    keywords: [],
    topics: ['opencode'],
    repoSlug: 'me/foo',
    readme: '[![npm](https://img.shields.io/npm/v/x.svg)](https://npm.im/x)\n<img src="a.png">\n\n\n\n# Foo\n\nUsage here.',
  });
  assert.deepEqual(state, {
    npm_package: 'opencode-foo',
    description: 'Does foo',
    github_topics: ['opencode'],
    repository: 'github.com/me/foo',
    readme: '# Foo\n\nUsage here.',
  });
  assert.equal(readmeExcerpt('x'.repeat(10), 4), 'xxxx\n…');
  const q = jevQuestions();
  assert.deepEqual(Object.keys(q.category.criteria), CATEGORIES.map((c) => c.id));
  assert.equal(q.is_opencode_plugin.type, 'noul');
});

test('askJev posts to OpenCode Go, retries 5xx and gives up on 4xx', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const calls = [];
  const replies = [new Response('busy', { status: 503 }), Response.json(response('git', { git: 0.9, tools: 0.1 }, 0.8))];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return replies.shift();
  };
  const answer = await askJev({ name: 'opencode-git-thing', description: 'git helper' }, { apiKey: 'k', retries: 1 });
  assert.deepEqual(answer, { category: 'git', categoryP: 0.9, pluginP: 0.8 });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://opencode.ai/inference/go/systemone/v1/systemone');
  assert.equal(calls[0].init.headers.authorization, 'Bearer k');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, JEV_MODEL);
  assert.deepEqual(Object.keys(body.questions), ['category', 'is_opencode_plugin']);

  globalThis.fetch = async () => new Response('bad key', { status: 401, statusText: 'Unauthorized' });
  await assert.rejects(askJev({ name: 'x' }, { apiKey: 'k', retries: 3 }), /401/);
  await assert.rejects(askJev({ name: 'x' }, { apiKey: '' }), /OPENCODE_API_KEY/);
});

test('runJev reuses cached answers, leaves failures uncached and stops on auth errors', async () => {
  const cache = memoryCache();
  cache.set(jevCacheKey('a', '1.0.0'), { category: 'git', categoryP: 1, pluginP: 1 });
  const asked = [];
  const run = await runJev(
    [{ name: 'a', version: '1.0.0' }, { name: 'b', version: '2.0.0' }, { name: 'c', version: '1.0.0' }],
    cache,
    {
      concurrency: 1,
      ask: async (p) => {
        asked.push(p.name);
        if (p.name === 'c') throw new Error('Jev 500 boom');
        return { category: 'ui', categoryP: 0.7, pluginP: 0.9 };
      },
    },
  );
  assert.deepEqual(asked, ['b', 'c']);
  assert.deepEqual([run.asked, run.cached, run.failed], [1, 1, 1]);
  assert.deepEqual([...run.answers.keys()], ['a', 'b']);
  assert.equal(cache.data.has(jevCacheKey('c', '1.0.0')), false);

  const stopped = [];
  const auth = await runJev([{ name: 'x' }, { name: 'y' }, { name: 'z' }], memoryCache(), {
    concurrency: 1,
    ask: async (p) => {
      stopped.push(p.name);
      throw new Error('Jev 401 Unauthorized');
    },
  });
  assert.deepEqual(stopped, ['x']);
  assert.equal(auth.firstError, 'Jev 401 Unauthorized');
});
