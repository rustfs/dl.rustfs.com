import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
console.log(`Checked metadata and installation links on ${urls.length} download pages.`);
