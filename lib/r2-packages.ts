import type { ReleaseAsset } from "@/types";

const R2_PACKAGE_BASES = [
  // Certification-gated flat release channel (scripts/release/publish.py).
  "artifacts/rustfs/release",
  // Release-branch package.yml channel, used through 1.0.6.
  "artifacts/rustfs/packages/release",
];

// Linux targets whose packages ship on the R2 release channels; the stem must
// stay in sync with scripts/release/package_versions.sh in rustfs/rustfs.
const LINUX_TARGETS = [
  { arch: "x86_64", libc: "gnu" },
  { arch: "aarch64", libc: "gnu" },
  { arch: "x86_64", libc: "musl" },
  { arch: "aarch64", libc: "musl" },
];

function modernCandidateR2PackageUrls(tag: string): { name: string; url: string }[] {
  return R2_PACKAGE_BASES.flatMap((base) =>
    LINUX_TARGETS.flatMap(({ arch, libc }) => {
      const stem = `rustfs-linux-${arch}-${libc}-v${tag}`;
      return [
        { name: `${stem}.deb`, url: `https://dl.rustfs.com/${base}/${stem}.deb` },
        { name: `${stem}.rpm`, url: `https://dl.rustfs.com/${base}/${stem}.rpm` },
      ];
    }),
  );
}

// Tags published before the shared zip/package stem (rustfs ≤ 1.0.3) used the
// dpkg/rpm metadata naming below; those objects still live under packages/release.
function debVersionFromTag(tag: string) {
  return tag.replace("-", "~");
}

function rpmVersionFromTag(tag: string) {
  return tag.replace("-", "_");
}

function legacyCandidateR2PackageUrls(tag: string): { name: string; url: string }[] {
  const debVersion = debVersionFromTag(tag);
  const rpmVersion = rpmVersionFromTag(tag);
  const base = R2_PACKAGE_BASES[1];

  return [
    {
      name: `rustfs_${debVersion}_amd64.deb`,
      url: `https://dl.rustfs.com/${base}/rustfs_${debVersion}_amd64.deb`,
    },
    {
      name: `rustfs_${debVersion}_arm64.deb`,
      url: `https://dl.rustfs.com/${base}/rustfs_${debVersion}_arm64.deb`,
    },
    {
      name: `rustfs-${rpmVersion}-1.x86_64.rpm`,
      url: `https://dl.rustfs.com/${base}/rustfs-${rpmVersion}-1.x86_64.rpm`,
    },
    {
      name: `rustfs-${rpmVersion}-1.aarch64.rpm`,
      url: `https://dl.rustfs.com/${base}/rustfs-${rpmVersion}-1.aarch64.rpm`,
    },
  ];
}

export function candidateR2PackageUrls(tag: string): { name: string; url: string }[] {
  return [...legacyCandidateR2PackageUrls(tag), ...modernCandidateR2PackageUrls(tag)];
}

export async function fetchExistingR2Packages(tag: string): Promise<ReleaseAsset[]> {
  // Probe candidates concurrently: three channels per tag keep the hourly
  // refresh workflow comfortably inside its runtime budget.
  const probes = await Promise.all(
    candidateR2PackageUrls(tag).map(async ({ name, url }) => {
      try {
        const response = await fetch(url, { method: "HEAD" });

        if (!response.ok) {
          return null;
        }

        return {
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
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          browser_download_url: url,
          cdn_url: url,
        } satisfies ReleaseAsset;
      } catch {
        // Package may not exist for this tag yet; skip it.
        return null;
      }
    }),
  );

  return probes.filter((asset) => asset !== null);
}
