This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Cloudflare deployment

The site is built and deployed by Cloudflare from this repository. A push to
`main` triggers the connected Cloudflare project automatically; the generated
static export in `out/` must not be uploaded separately to OSS or R2.

### GitHub token (required for live release data)

`next build` calls the GitHub Releases API for `rustfs/rustfs`, `rustfs/console`,
and `rustfs/cli`. Unauthenticated requests are limited to 60 req/hour per IP.
Cloudflare shared build IPs are usually already over that quota, so builds
without a token typically get `403` rate-limit responses.

Set a secret/environment variable in the **Cloudflare project** (not only in
GitHub Actions):

1. Open Workers Builds / Pages → the `dl.rustfs.com` project → **Settings** →
   **Variables / Secrets**.
2. Add `GH_TOKEN` (preferred) or `GITHUB_TOKEN`.
3. Use a token that can read public repository releases:
   - Classic PAT: `public_repo`
   - Fine-grained PAT: **Contents: Read** on `rustfs/rustfs`, `rustfs/console`,
     and `rustfs/cli`

Repository code cannot inject this Cloudflare dashboard secret. Maintainers
must add it in the Cloudflare UI. The scheduled GitHub Actions workflow already
sets `GH_TOKEN` / `GITHUB_TOKEN`; that path is separate from the Cloudflare
build environment.

If the API is rate-limited or the token is missing, the build falls back to
the last-known JSON under `data/<repo>/releases.json` (when present) or the
committed snapshots in `fallback/releases/`, and continues with a loud
warning instead of failing `next build`. Those snapshots can be stale; set
the Cloudflare secret so production builds fetch live releases.

The daily GitHub Actions workflow compares the latest releases from
`rustfs/rustfs`, `rustfs/cli`, and `rustfs/console` with the deployed
`release-versions.json`. When a version changes, it calls a Cloudflare Deploy
Hook so Cloudflare rebuilds the site from the current `main` branch.

To verify the hook or rebuild immediately, run the `Refresh releases` workflow
manually with `force_deploy` enabled.

Create the Deploy Hook in the Cloudflare project's build settings and save its
URL as the `CLOUDFLARE_DEPLOY_HOOK_URL` GitHub Actions secret. Treat the URL as
a credential; do not commit it to the repository.

## Cloudflare Worker for downloads

The `dl.rustfs.com/artifacts/*` download path is served by a Cloudflare Worker that reads objects from the `dl-rustfs` R2 bucket.

The Worker entrypoint is `worker/index.ts`, and the R2 binding is pinned in `wrangler.toml`:

```toml
[[r2_buckets]]
binding = "R2_DOWNLOAD_BUCKET"
bucket_name = "dl-rustfs"
```

The public download host uses this Worker at `r2-origin.rustfs.com`. Keep
the static catalog and the Worker in the same deployment. To check the
production bundle locally, run

```bash
pnpm build
pnpm dlx wrangler deploy --dry-run --assets ./out
```

The connected build deploys on push to `main`. After deployment, verify
the same versioned object at both the origin and the public CDN.

```bash
curl -I https://r2-origin.rustfs.com/artifacts/rustfs/release/rustfs-linux-x86_64-gnu-v1.1.0.zip
curl -I https://dl.rustfs.com/artifacts/rustfs/release/rustfs-linux-x86_64-gnu-v1.1.0.zip
```

Expect `200 OK` and the same size and ETag. Versioned objects retain
their bucket metadata and byte-range support.

### Legacy links and caching

- Server `*-latest.zip` requests still stream the corresponding R2 object,
  including range requests. A stale immutable cache directive on an object
  cannot override the no-store policy for a moving alias.
- `/artifacts/console/rustfs-console-latest.zip` temporarily redirects to
  the official ZIP for the first stable Console release in the build catalog.
  The build verifies the release asset name, upload status, size and exact
  GitHub URL. Wrangler runs `pnpm run prepare:worker` before bundling and
  can use the committed release snapshot when local data is absent.
- `/artifacts/rustfs-cli/rustfs-cli-latest.zip` was a generic download
  button. It temporarily redirects to the official CLI release selector.
  Linux and macOS use tar archives, while Windows uses a platform-specific
  ZIP. Scripts should pin the exact platform and release asset.
- Keep catalog HTML, `release-versions.json` and moving aliases out of
  shared caches. Existing downstream entries may require a one-time purge
  by exact URL. Confirm ordinary GET and HEAD responses without a query
  string on both hosts. Leave immutable versioned downloads cached.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
