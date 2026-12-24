import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { hosting } = JSON.parse(readFileSync('firebase.json', 'utf8'));
const [{ regex, headers }, fresh] = hosting.headers;

test('the page headers allow the theme script of index.html, and no other inline one', () => {
  const scripts = [...readFileSync('index.html', 'utf8').matchAll(/<script>(.*?)<\/script>/gs)];
  const csp = headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value;
  const scriptSrc = csp.split('; ').find((d: string) => d.startsWith('script-src'));
  for (const [, code] of scripts) {
    // If the script changes, its hash in firebase.json has to change too
    assert.ok(scriptSrc.includes(createHash('sha256').update(code).digest('base64')));
  }
  assert.doesNotMatch(scriptSrc, /unsafe-inline/);
});

test('the headers reach every page except the ones Google sign-in opens in a frame', () => {
  const applies = (path: string) => new RegExp(regex).test(path);
  for (const path of ['/', '/index.html', '/sw.js', '/assets/a.js', '/_x']) assert.ok(applies(path));
  assert.ok(!applies('/__/auth/iframe'));
  assert.ok(!applies('/__/auth/handler'));
});

test('the page is always asked for again, so a new version shows at once; its files are not', () => {
  assert.deepEqual(fresh.headers, [{ key: 'Cache-Control', value: 'no-cache' }]);
  const applies = (path: string) => new RegExp(fresh.regex).test(path);
  for (const path of ['/', '/index.html', '/canciones']) assert.ok(applies(path));
  for (const path of ['/assets/a.js', '/logo.webp', '/__/auth/iframe']) assert.ok(!applies(path));
});
