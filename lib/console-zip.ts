import type { Release } from "../types";

type Candidate = Pick<Release, "draft" | "prerelease" | "tag_name"> & {
  assets: Pick<Release["assets"][number], "browser_download_url" | "name" | "size" | "state">[];
};

// The Console publishes one versioned web archive. Use the first stable
// release in the catalog, never a preview or an unverified legacy R2 copy.
export function consoleZipUrl(releases: Candidate[]) {
  const stable = releases.find((item) => !item.draft && !item.prerelease);
  const tag = stable?.tag_name;
  if (!stable || !tag || !/^v?\d+\.\d+\.\d+$/.test(tag)) {
    throw new Error("No stable Console version in the release catalog");
  }
  const name = `rustfs-console-${tag}.zip`;
  const url = `https://github.com/rustfs/console/releases/download/${tag}/${name}`;
  const valid = stable.assets.some((asset) =>
    asset.name === name && asset.browser_download_url === url &&
    asset.state === "uploaded" && asset.size > 0
  );
  if (!valid) throw new Error(`Missing verified Console archive for ${tag}`);
  return url;
}
