import test from 'node:test';
import assert from 'node:assert/strict';

import { renderReadme, repoRelative } from '../../apps/web/lib/readme.ts';

test('resolves paths from the README folder, never above the root', () => {
  assert.equal(repoRelative('../assets/logo.png', 'docs'), 'assets/logo.png');
  assert.equal(repoRelative('img/a.png', 'docs/i18n'), 'docs/i18n/img/a.png');
  assert.equal(repoRelative('/assets/a.png', 'docs'), 'assets/a.png');
  assert.equal(repoRelative('./README.md#usage', ''), 'README.md#usage');
  // Unknown folder (older snapshots): a ../ that would leave the repo stays at the root.
  assert.equal(repoRelative('../assets/logo.png'), 'assets/logo.png');
});

test('translated README images point at the right raw URL', () => {
  const html = renderReadme('<img src="../assets/logo.png" alt="logo">\n\n[English](../README.md)', 'owner/repo', 'docs');
  assert.match(html, /src="https:\/\/raw\.githubusercontent\.com\/owner\/repo\/HEAD\/assets\/logo\.png"/);
  assert.match(html, /href="https:\/\/github\.com\/owner\/repo\/blob\/HEAD\/README\.md"/);
});

test('absolute URLs and anchors are left alone', () => {
  const html = renderReadme('![b](https://img.shields.io/x.svg) [top](#top)', 'owner/repo');
  assert.match(html, /src="https:\/\/img\.shields\.io\/x\.svg"/);
  assert.match(html, /href="#top"/);
});

test('<picture> sources resolve like images', () => {
  const html = renderReadme(
    '<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/dark.png 2x, https://x.io/a.png"><img src="../assets/light.png"></picture>',
    'owner/repo',
    'docs',
  );
  assert.match(html, /srcset="https:\/\/raw\.githubusercontent\.com\/owner\/repo\/HEAD\/assets\/dark\.png 2x, https:\/\/x\.io\/a\.png"/);
});

test('a srcset URL may contain commas', () => {
  const html = renderReadme(
    '<picture><source srcset="https://img.shields.io/badge/x-a,b-blue 1x,https://img.shields.io/badge/y-c,d-red 2x"><img src="a.png"></picture>',
    'owner/repo',
  );
  assert.match(html, /srcset="https:\/\/img\.shields\.io\/badge\/x-a,b-blue 1x, https:\/\/img\.shields\.io\/badge\/y-c,d-red 2x"/);
});
