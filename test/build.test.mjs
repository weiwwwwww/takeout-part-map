import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { assemble } from '../build.mjs';

const page = new URL('../docs/index.html', import.meta.url);

test('the checked-in page is reproducible from source, including line endings', async () => {
  const actual = await readFile(page, 'utf8');
  assert.equal(actual, await assemble());
  assert.doesNotMatch(actual, /\r|\/\* (?:STYLE|PROGRAM) \*\//);
  const scripts = [...actual.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new Script(scripts[0][1]));
});

test('the offline page has no external code, data calls or persistent storage', async () => {
  const html = await assemble();
  assert.match(html, /default-src 'none'/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /form-action 'none'/);
  assert.doesNotMatch(html, /<(?:img|iframe|script|source)\b[^>]*\bsrc\s*=|<form\b|@import|url\(\s*['"]?https?:/i);
  assert.doesNotMatch(html, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|serviceWorker)\b/);
  assert.doesNotMatch(html, /\.(?:innerHTML|outerHTML|insertAdjacentHTML)\b/);
});

test('each static element has a unique ID and accessible references resolve', async () => {
  const html = (await assemble()).split('<script>')[0];
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const found = new Set(ids);
  assert.equal(ids.length, found.size);
  for (const match of html.matchAll(/(?:aria-labelledby="|href="#)([^"]+)"/g)) {
    assert.ok(found.has(match[1]), match[1]);
  }
  for (const control of ['files','find','series','counts','private','reset','cancel']) {
    assert.ok(found.has(control),control);
  }
});
