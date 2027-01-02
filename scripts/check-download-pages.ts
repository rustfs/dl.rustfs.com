import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Release } from "../types";
import { projects } from "../projects.config";
import { downloadOrigin, downloadUrl } from "../lib/download-metadata";

// Inspect the exported pages, without a browser or a second request for release data.
const read = (file: string) => readFileSync(join("out", file), "utf8");
const titleSet = new Set<string>();
const descriptionSet = new Set<string>();
const urls = [downloadUrl(), ...projects.map(downloadUrl)];
const locations = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
assert.deepEqual(locations.sort(), urls.sort(), "Sitemap must list each catalog page once");
assert.ok(read("robots.txt").includes(`Sitemap: ${downloadOrigin}/sitemap.xml`));

for (const project of [undefined, ...projects]) {
  const url = downloadUrl(project);
  const html = read(join(project?.repo ?? "", "index.html"));
  const head = html.split("</head>")[0];
  const links = head.match(/<link\b[^>]*rel="canonical"[^>]*>/gi) ?? [];
  assert.equal(links.length, 1, `Expected one canonical URL for ${url}`);
  assert.ok(links[0].includes(`href="${url}"`), url);
  assert.doesNotMatch(head, /hreflang=|content="noindex/i, url);
  const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
  const description = head.match(/<meta name="description" content="([^"]+)"/)?.[1];
  assert.ok(title && !titleSet.has(title), `Missing or duplicate title for ${url}`);
  assert.ok(description && !descriptionSet.has(description), `Missing or duplicate description for ${url}`);
  titleSet.add(title);
  descriptionSet.add(description);
  if (project) {
    assert.ok(html.includes(`href="${project.guide.url}"`), `Missing guide for ${url}`);
  }
}

// Resolve at click time so a stale release snapshot cannot pin the latest link.
for (const repo of ["console", "cli"]) {
  const html = read(`${repo}/index.html`);
  const start = html.indexOf("<h1");
  const hero = html.slice(start, html.indexOf("</section>", start));
  const latestLinks = [...hero.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, , content]) => content.endsWith("Latest Version"))
    .map(([, attributes]) => attributes.match(/href="([^"]+)"/)?.[1]);
  assert.deepEqual(latestLinks, [`https://github.com/rustfs/${repo}/releases/latest`]);
}

// Check the links for every published archive, including older releases that
// reused the same unversioned filename on the CDN.
for (const { repo } of projects) {
  const html = read(`${repo}/index.html`);
  const hrefs = new Set([...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1]));
  assert.ok(!/https:\/\/dl\.rustfs\.com\/artifacts\/[^"\s]+-latest\.zip/i.test(html), `Mutable CDN URL on ${repo}`);
  const releases: Release[] = JSON.parse(readFileSync(join("data", repo, "releases.json"), "utf8"));
  for (const { tag_name, assets } of releases) {
    for (const asset of assets) {
      if (!/\.(?:tar\.gz|zip)$/i.test(asset.name)) continue;
      if (/-latest\.zip$/i.test(asset.name)) {
        const prefix = `https://github.com/rustfs/${repo}/releases/download/${tag_name}/`;
        assert.ok(asset.browser_download_url.startsWith(prefix), `Unversioned release: ${asset.name}`);
        assert.ok(hrefs.has(asset.browser_download_url), `Missing ${tag_name} release: ${asset.name}`);
      } else {
        const href = asset.cdn_url ?? asset.browser_download_url;
        assert.ok(hrefs.has(href), `Missing ${tag_name} archive: ${asset.name}`);
      }
    }
  }
  if (releases.length) assert.ok(html.includes(">Latest in catalog<"), `Missing catalog badge on ${repo}`);
}

// Keep changing catalog documents and the build manifest out of shared caches.
const routes = new Set(["/404.html", "/release-versions.json"]);
for (const path of [...urls.map((url) => new URL(url).pathname), "/404/", "/_not-found/"]) {
  routes.add(path);
  if (path !== "/") routes.add(path.slice(0, -1));
  routes.add(`${path}index.html`);
}
for (const route of routes) {
  if (route.endsWith(".html")) {
    const html = read(route);
    assert.ok(!/static\.cloudflareinsights\.com\/beacon\.min\.js|data-cf-beacon=/i.test(html), route);
    const scripts = [...html.matchAll(/<script\b[^>]*src="\/(posthog(?:-consent)?\.js)"[^>]*>/g)];
    assert.deepEqual(scripts.map((match) => match[1]), ["posthog.js", "posthog-consent.js"], route);
    assert.ok(scripts.every(([tag]) => /\bdefer\b/.test(tag) && !/\basync\b/.test(tag)), route);
    assert.match(html, /<link\b[^>]*href="\/posthog-consent\.css"/, route);
  }
}
for (const asset of ["posthog.js", "posthog-consent.js", "posthog-consent.css"]) {
  assert.equal(read(asset), readFileSync(join("public", asset), "utf8"), asset);
}
const headers = read("_headers").trim().split(/\r?\n\s*\r?\n/);
for (const block of headers) {
  const [path, ...rules] = block.split(/\r?\n/);
  assert.ok(routes.delete(path), `Unexpected or duplicate cache rule: ${path}`);
  assert.deepEqual(rules.map((rule) => rule.trim()), [
    "Cache-Control: no-store, no-transform",
    "CDN-Cache-Control: no-store, no-transform",
  ], path);
}
assert.equal(routes.size, 0, `Missing catalog cache rules: ${[...routes].join(", ")}`);
console.log(`Checked ${urls.length} catalog pages, latest release links and ${headers.length} catalog cache rules.`);
