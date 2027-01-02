import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consoleZipUrl } from '../lib/console-zip';
import { loadFallbackReleases } from '../lib/release-fallback';
import worker from './index';

const cli = 'artifacts/rustfs-cli/rustfs-cli-latest.zip';
const ui = 'artifacts/console/rustfs-console-latest.zip';
const server = 'artifacts/rustfs/release/rustfs-';
const immutable = 'public, max-age=31536000, immutable';
const request = (key: string, method = 'GET', range?: string) =>
  new Request(`https://dl.rustfs.com/${key}?q=not-for-github`, {
    method, headers: range ? { Range: range } : {},
  });

function assertMutable(response: Response) {
  assert.equal(response.headers.get('cache-control'), 'no-store, no-transform');
  assert.equal(response.headers.get('cdn-cache-control'), 'no-store, no-transform');
  assert.equal(response.headers.get('expires'), null);
}

for (const method of ['HEAD', 'GET']) {
  test(`${method} legacy CLI and Console only redirect to their official targets`, async () => {
    const catalog = await loadFallbackReleases('console');
    assert.ok(catalog);
    for (const [key, target] of [
      [cli, 'https://github.com/rustfs/cli/releases/latest'],
      [ui, consoleZipUrl(catalog.releases)],
    ]) {
      const response = await worker.fetch(request(key, method), {});
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('location'), target);
      assert.equal(response.body, null);
      assertMutable(response);
    }
  });
}

test('reject drafts, previews, wrong hosts, missing and empty Console archives', () => {
  const tag = 'v1.2.3';
  const name = `rustfs-console-${tag}.zip`;
  const url = `https://github.com/rustfs/console/releases/download/${tag}/${name}`;
  const file = { state: 'uploaded' as const, name, browser_download_url: url, size: 123 };
  const valid = { tag_name: tag, assets: [file], draft: false, prerelease: false };
  const draft = { ...valid, draft: true };
  const preview = { ...valid, prerelease: true };
  assert.equal(consoleZipUrl([draft, preview, valid]), url);
  assert.throws(() => consoleZipUrl([draft, preview]));
  for (const assets of [[], [{ ...file, size: 0 }], [{ ...file, browser_download_url: 'https://other.example/' }]]) {
    assert.throws(() => consoleZipUrl([{ ...valid, assets }, valid]));
  }
});

const base = { etag: 'test', size: 8, uploaded: new Date(0) };

for (const platform of [
  'linux-aarch64-gnu', 'linux-aarch64-musl', 'linux-x86_64-gnu', 'linux-x86_64-musl',
  'macos-aarch64', 'windows-x86_64',
]) {
  test(`stream the ${platform} Server alias without old R2 cache metadata`, async () => {
    const key = `${server}${platform}-latest.zip`;
    const env = { R2_DOWNLOAD_BUCKET: {
      head: async (name: string) => {
        assert.equal(name, key);
        return { ...base, httpMetadata: { cacheControl: immutable, cacheExpiry: new Date() } };
      },
      get: async (name: string, options?: { range?: unknown }) => {
        assert.equal(name, key);
        const headers = options?.range;
        const partial = headers instanceof Headers;
        if (partial) assert.equal(headers.get('range'), 'bytes=2-4');
        return {
          ...base,
          range: partial ? { offset: 2, length: 3 } : undefined,
          body: new Response(partial ? '234' : '01234567').body!,
          writeHttpMetadata(headers: Headers) {
            headers.set('cache-control', immutable);
            headers.set('expires', new Date().toUTCString());
            headers.set('content-type', 'application/zip');
          },
        };
      },
    } };
    const head = await worker.fetch(request(key, 'HEAD'), env);
    const whole = await worker.fetch(request(key), env);
    const part = await worker.fetch(request(key, 'GET', 'bytes=2-4'), env);
    for (const response of [head, whole, part]) {
      assertMutable(response);
      assert.equal(response.headers.get('accept-ranges'), 'bytes');
      assert.equal(response.headers.get('etag'), 'test');
    }
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
    assert.equal(head.headers.get('content-length'), '8');
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('content-type'), 'application/zip');
    assert.equal(await whole.text(), '01234567');
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 2-4/8');
    assert.equal(part.headers.get('content-length'), '3');
    assert.equal(await part.text(), '234');
  });
}

test('keep release caching, 404s and method restrictions intact', async () => {
  const env = { R2_DOWNLOAD_BUCKET: {
    head: async () => base,
    get: async () => null,
  } };
  const release = await worker.fetch(request(server + 'linux-x86_64-gnu-v1.1.0.zip', 'HEAD'), env);
  assert.equal(release.headers.get('cache-control'), immutable);
  assert.equal(release.headers.get('cdn-cache-control'), null);
  for (const key of [ui, cli]) {
    assert.equal((await worker.fetch(request(key, 'POST'), env)).status, 405);
    assert.equal((await worker.fetch(request(key + '.missing'), env)).status, 404);
  }
});

test('do not cache a temporary gap in a moving alias during publication', async () => {
  const env = { R2_DOWNLOAD_BUCKET: {
    head: async () => null,
    get: async () => null,
  } };
  for (const method of ['GET', 'HEAD']) {
    const missing = await worker.fetch(request(server + 'linux-x86_64-gnu-latest.zip', method), env);
    assert.equal(missing.status, 404);
    assertMutable(missing);
    const versioned = await worker.fetch(request(server + 'linux-x86_64-gnu-v1.1.0.zip', method), env);
    assert.equal(versioned.status, 404);
    assert.equal(versioned.headers.get('cache-control'), null);
  }
});
