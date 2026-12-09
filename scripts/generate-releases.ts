import {
  getReleases,
  hasGitHubToken,
  isRecoverableReleaseFetchError,
} from '@/lib/github';
import {
  committedReleaseFallbackPath,
  dataReleasesPath,
  loadFallbackReleases,
} from '@/lib/release-fallback';
import {
  fetchExistingR2Packages,
  resolveVerifiedCdnAssets,
} from '@/lib/r2-packages';
import { projects } from '@/projects.config';
import type { Release } from '@/types';
import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';

const isErrnoException = (error: unknown): error is NodeJS.ErrnoException =>
  typeof error === 'object' && error !== null && 'code' in error;

const RELEASE_CACHE_TTL_MS = 60 * 60 * 1000;

type FetchReleasesOptions = {
  force?: boolean;
  writeFallback?: boolean;
};

function parseCliOptions(args: string[]): FetchReleasesOptions {
  return {
    force: args.includes('--force') || process.env.FORCE_SYNC_RELEASES === 'true',
    writeFallback:
      args.includes('--write-fallback') ||
      process.env.WRITE_RELEASE_FALLBACK === 'true',
  };
}

async function writeJsonFile(filePath: string, data: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

async function writeReleases(repo: string, releases: Release[]) {
  await writeJsonFile(dataReleasesPath(repo), releases);
}

async function writeFallbackSnapshot(repo: string, releases: Release[]) {
  await writeJsonFile(committedReleaseFallbackPath(repo), releases);
}

async function applyFallback(repo: string, error: unknown) {
  const fallback = await loadFallbackReleases(repo);

  if (!fallback) {
    return false;
  }

  const publishedReleases = fallback.releases.filter((release) => !release.draft);
  const rateLimited = isRecoverableReleaseFetchError(error);
  console.warn(
    [
      `⚠️  Using last-known release data for ${repo} from ${fallback.source}`,
      `(${publishedReleases.length} release(s)).`,
      rateLimited
        ? 'GitHub API returned a rate-limit/403 response.'
        : 'GitHub release fetch failed.',
      hasGitHubToken()
        ? 'The configured GH_TOKEN/GITHUB_TOKEN did not prevent this failure.'
        : 'Set GH_TOKEN or GITHUB_TOKEN in the Cloudflare build environment to fetch live releases.',
    ].join(' ')
  );

  if (fallback.source !== path.relative(process.cwd(), dataReleasesPath(repo))) {
    await writeReleases(repo, publishedReleases);
  }

  return true;
}

export async function fetchReleases(options: FetchReleasesOptions = {}) {
  const org = 'rustfs';
  const force = Boolean(options.force || process.env.FORCE_SYNC_RELEASES === 'true');
  const writeFallback = Boolean(
    options.writeFallback || process.env.WRITE_RELEASE_FALLBACK === 'true'
  );
  const failures: { repo: string; error: unknown }[] = [];
  let fallbackCount = 0;

  console.log(`Fetching releases for ${projects.length} projects from ${org}...`);
  if (!hasGitHubToken()) {
    console.warn(
      'GH_TOKEN/GITHUB_TOKEN is unset; unauthenticated GitHub requests often fail on Cloudflare shared build IPs.'
    );
  }

  try {
    await fs.mkdir(path.join(process.cwd(), 'data'), { recursive: true });

    for (const project of projects) {
      console.log(`Fetching ${org}/${project.repo}...`);

      await fs.mkdir(path.join(process.cwd(), 'data', project.repo), { recursive: true });

      const releasesPath = dataReleasesPath(project.repo);

      if (!force) {
        try {
          const stats = await fs.stat(releasesPath);
          if (Date.now() - stats.mtime.getTime() < RELEASE_CACHE_TTL_MS) {
            console.log(`⏭ Skipping ${project.repo} as the data was updated less than an hour ago`);
            continue;
          }
        } catch (error) {
          if (!isErrnoException(error) || error.code !== 'ENOENT') {
            console.error(`file check failed for ${releasesPath}:`, error);
          }
        }
      }

      try {
        if (process.env.RELEASE_FETCH_FORCE_ERROR === 'rate_limit') {
          throw Object.assign(new Error('API rate limit exceeded'), { status: 403 });
        }

        const releases = (await getReleases(project.repo)) as Release[];

        if (project.r2PackagesBase) {
          for (const release of releases) {
            const r2Assets = await fetchExistingR2Packages(release.tag_name);
            const existingNames = new Set(release.assets.map((asset) => asset.name));

            for (const r2Asset of r2Assets) {
              if (!existingNames.has(r2Asset.name)) {
                release.assets.push(r2Asset);
                existingNames.add(r2Asset.name);
                continue;
              }

              // The GitHub release ships the same-named package; attach the
              // verified CDN URL so resolveVerifiedCdnAssets keeps it (it
              // only probes the flat cdnReleasePrefix channel itself, which
              // does not host packages for every release).
              const existing = release.assets.find(
                (asset) => asset.name === r2Asset.name
              );
              if (existing && !existing.cdn_url) {
                existing.cdn_url = r2Asset.cdn_url;
              }
            }
          }
        }

        await resolveVerifiedCdnAssets(project, releases);

        await writeReleases(project.repo, releases);
        if (writeFallback) {
          await writeFallbackSnapshot(project.repo, releases);
        }
        console.log(`✅ Successfully saved releases data for ${project.repo}`);
      } catch (error) {
        const recovered = await applyFallback(project.repo, error);
        if (recovered) {
          fallbackCount += 1;
          continue;
        }

        failures.push({ repo: project.repo, error });
        console.error(`❌ Error fetching releases for ${project.repo}:`, error);
      }
    }

    if (failures.length > 0) {
      throw new Error(`Failed to fetch releases for ${failures.length} project(s)`);
    }

    if (fallbackCount > 0) {
      console.warn(
        `⚠️  Build continued with last-known release JSON for ${fallbackCount} project(s). Live GitHub data was not used.`
      );
      return;
    }

    console.log(`✅ Successfully saved releases data for ${projects.length} projects`);
  } catch (error) {
    console.error('❌ Error fetching releases:', error);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fetchReleases(parseCliOptions(process.argv.slice(2))).catch(() => {
    process.exit(1);
  });
}
