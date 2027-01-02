import { writeFile } from "node:fs/promises";
import { consoleZipUrl } from "../lib/console-zip";
import { loadFallbackReleases } from "../lib/release-fallback";

async function main() {
  // Reuse the build's release data. Standalone Wrangler can use the committed
  // snapshot without calling GitHub from the download path.
  const catalog = await loadFallbackReleases("console");
  if (!catalog) throw new Error("Missing Console release catalog");
  const url = consoleZipUrl(catalog.releases);
  await writeFile("worker/console-zip.js", `export const consoleZip = ${JSON.stringify(url)};\n`);
  console.log(`Verified legacy Console target from ${catalog.source}: ${url}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
