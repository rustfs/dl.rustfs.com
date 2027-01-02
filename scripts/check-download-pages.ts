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

// The CLI has platform-specific packages but no generic latest ZIP.
const cli = read("cli/index.html");
const [latest]: Release[] = JSON.parse(readFileSync(join("data", "cli", "releases.json"), "utf8"));
function latestLink(html: string) {
  const start = html.indexOf("<h1");
  const hero = html.slice(start, html.indexOf("</section>", start));
  const link = [...hero.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .find(([, , content]) => content.endsWith("Latest Version"));
  return link?.[1].match(/href="([^"]+)"/)?.[1];
}
assert.equal(latestLink(cli), latest?.html_url || "https://github.com/rustfs/cli/releases");
assert.ok(!cli.includes("rustfs-cli-latest.zip"), "Broken CLI archive URL in exported HTML");
for (const asset of latest?.assets ?? []) {
  if (asset.cdn_url && /\.(?:tar\.gz|zip)$/.test(asset.name)) {
    assert.ok(cli.includes(`href="${asset.cdn_url}"`), `Missing CLI archive: ${asset.name}`);
  }
}
assert.equal(latestLink(read("console/index.html")), `${downloadOrigin}/artifacts/console/rustfs-console-latest.zip`);

// Only HTML documents and their clean URL aliases should get no-transform.
const routes = new Set(["/404.html"]);
for (const path of [...urls.map((url) => new URL(url).pathname), "/404/", "/_not-found/"]) {
  routes.add(path);
  if (path !== "/") routes.add(path.slice(0, -1));
  routes.add(`${path}index.html`);
}
for (const route of routes) {
  if (route.endsWith(".html")) {
    const html = read(route);
    assert.ok(!/static\.cloudflareinsights\.com\/beacon\.min\.js|data-cf-beacon=/i.test(html), route);
  }
}
const headers = read("_headers").trim().split(/\r?\n\s*\r?\n/);
for (const block of headers) {
  const [path, ...rules] = block.split(/\r?\n/);
  assert.ok(routes.delete(path), `Unexpected or duplicate cache rule: ${path}`);
  assert.deepEqual(rules.map((rule) => rule.trim()), [
    "Cache-Control: public, max-age=0, must-revalidate, no-transform",
  ], path);
}
assert.equal(routes.size, 0, `Missing HTML cache rules: ${[...routes].join(", ")}`);
console.log(`Checked ${urls.length} catalog pages, latest release links and ${headers.length} HTML cache rules.`);
