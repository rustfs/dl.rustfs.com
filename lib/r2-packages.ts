import type { Project } from "@/projects.config";
import type { Release, ReleaseAsset } from "@/types";

const PUBLIC_CDN_ORIGIN = "https://dl.rustfs.com";
const R2_PROBE_ORIGIN = (
  process.env.R2_ORIGIN_BASE?.trim() || "https://r2-origin.rustfs.com"
).replace(/\/+$/, "");

const HEAD_TIMEOUT_MS = 8000;
const VERIFY_CONCURRENCY = 16;

function debVersionFromTag(tag: string) {
  return tag.replace("-", "~");
}

function rpmVersionFromTag(tag: string) {
  return tag.replace("-", "_");
}

function normalizePathSegments(parts: (string | undefined)[]): string[] {
  return parts
    .filter((part): part is string => Boolean(part && part.trim().length > 0))
    .map((part) => part.replace(/^\/+|\/+$/g, ""))
    .filter((part) => part.length > 0);
}

export function buildCandidateCdnRelativePath(
  project: Pick<Project, "cdnReleasePrefix" | "cdnReleaseIncludeTag">,
  tagName: string,
  assetName: string
): string | null {
  if (!project.cdnReleasePrefix) {
    return null;
  }

  const segments =
    project.cdnReleaseIncludeTag === false
      ? normalizePathSegments([project.cdnReleasePrefix, assetName])
      : normalizePathSegments([project.cdnReleasePrefix, tagName, assetName]);

  return segments.length > 0 ? segments.join("/") : null;
}

export function publicCdnUrl(relativeArtifactPath: string) {
  return `${PUBLIC_CDN_ORIGIN}/artifacts/${relativeArtifactPath}`;
}

export function probeR2Url(relativeArtifactPath: string) {
  return `${R2_PROBE_ORIGIN}/artifacts/${relativeArtifactPath}`;
}

async function headR2Artifact(relativeArtifactPath: string): Promise<Response | null> {
  const url = probeR2Url(relativeArtifactPath);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "HEAD",
        signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
      });

      if (response.ok) {
        return response;
      }

      if (response.status === 404 || response.status === 403) {
        return null;
      }
    } catch {
      // Retry once on transient network errors or timeouts.
    }
  }

  return null;
}

async function mapWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
) {
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= items.length) {
          return;
        }
        await worker(items[index]);
      }
    })
  );
}

export function candidateR2PackagePaths(tag: string): {
  name: string;
  relativePath: string;
  url: string;
}[] {
  const debVersion = debVersionFromTag(tag);
  const rpmVersion = rpmVersionFromTag(tag);
  const names = [
    `rustfs_${debVersion}_amd64.deb`,
    `rustfs_${debVersion}_arm64.deb`,
    `rustfs-${rpmVersion}-1.x86_64.rpm`,
    `rustfs-${rpmVersion}-1.aarch64.rpm`,
  ];

  return names.map((name) => {
    const relativePath = `rustfs/packages/release/${name}`;
    return {
      name,
      relativePath,
      url: publicCdnUrl(relativePath),
    };
  });
}

export function candidateR2PackageUrls(tag: string): { name: string; url: string }[] {
  return candidateR2PackagePaths(tag).map(({ name, url }) => ({ name, url }));
}

export async function fetchExistingR2Packages(tag: string): Promise<ReleaseAsset[]> {
  const candidates = candidateR2PackagePaths(tag);
  const results = await Promise.all(
    candidates.map(async ({ name, relativePath, url }) => {
      const response = await headR2Artifact(relativePath);
      if (!response) {
        return null;
      }

      const lastModified = response.headers.get("last-modified");
      const timestamp = lastModified
        ? new Date(lastModified).toISOString()
        : "";

      const asset: ReleaseAsset = {
        url,
        id: 0,
        node_id: "",
        name,
        label: null,
        uploader: null,
        content_type: response.headers.get("content-type") ?? "application/octet-stream",
        state: "uploaded",
        size: Number(response.headers.get("content-length") ?? 0),
        download_count: 0,
        created_at: timestamp,
        updated_at: timestamp,
        browser_download_url: url,
        cdn_url: url,
      };
      return asset;
    })
  );

  return results.filter((asset): asset is ReleaseAsset => asset !== null);
}

export async function resolveVerifiedCdnAssets(
  project: Pick<Project, "repo" | "cdnReleasePrefix" | "cdnReleaseIncludeTag">,
  releases: Release[]
) {
  const pathToAssets = new Map<string, ReleaseAsset[]>();

  for (const release of releases) {
    for (const asset of release.assets) {
      if (asset.cdn_url) {
        continue;
      }

      const relativePath = buildCandidateCdnRelativePath(
        project,
        release.tag_name,
        asset.name
      );

      if (!relativePath) {
        asset.cdn_url = null;
        continue;
      }

      const bucket = pathToAssets.get(relativePath);
      if (bucket) {
        bucket.push(asset);
      } else {
        pathToAssets.set(relativePath, [asset]);
      }
    }
  }

  const uniquePaths = Array.from(pathToAssets.keys());
  let verifiedCount = 0;
  let missingCount = 0;

  await mapWithConcurrency(uniquePaths, VERIFY_CONCURRENCY, async (relativePath) => {
    const response = await headR2Artifact(relativePath);
    const resolvedUrl = response ? publicCdnUrl(relativePath) : null;
    const assets = pathToAssets.get(relativePath) ?? [];

    for (const asset of assets) {
      asset.cdn_url = resolvedUrl;
    }

    if (resolvedUrl) {
      verifiedCount += assets.length;
    } else {
      missingCount += assets.length;
    }
  });

  console.log(
    `🔎 Verified R2 CDN assets for ${project.repo}: ${verifiedCount} available on CDN, ${missingCount} GitHub-only`
  );
}
