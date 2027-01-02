import { consoleZip } from './console-zip.js';

// The old CLI link never identified a platform. Only the Windows package
// is a ZIP, so let visitors choose from the release instead of guessing.
const cliLatest = 'https://github.com/rustfs/cli/releases/latest';
const mutableCache = 'no-store, no-transform';
const mutableHeaders = {
  'cache-control': mutableCache,
  'cdn-cache-control': mutableCache,
};

function isMutable(key: string) {
  return /(^|[/-])latest(\.|$)/i.test(key);
}

function temporaryDownload(location: string) {
  return new Response(null, {
    status: 302,
    headers: { location, ...mutableHeaders },
  });
}

type R2HttpMetadata = {
  contentType?: string;
  contentLanguage?: string;
  contentDisposition?: string;
  contentEncoding?: string;
  cacheControl?: string;
  cacheExpiry?: Date;
};

type R2Range =
  | { offset: number; length?: number }
  | { offset?: number; length: number }
  | { suffix: number };

type R2Object = {
  size: number;
  etag: string;
  uploaded: Date;
  httpEtag?: string;
  httpMetadata?: R2HttpMetadata;
  range?: R2Range;
  writeHttpMetadata?: (headers: Headers) => void;
};

type R2ObjectBody = R2Object & {
  body: ReadableStream;
};

type R2GetOptions = {
  range?: R2Range | Headers;
};

type R2BucketBinding = {
  head: (key: string) => Promise<R2Object | null>;
  get: (key: string, options?: R2GetOptions) => Promise<R2ObjectBody | null>;
};

type Env = {
  R2_DOWNLOAD_BUCKET?: R2BucketBinding;
};

function objectKeyFromRequest(url: URL) {
  const path = url.pathname.replace(/^\/+/, '');

  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function resolveByteRange(
  range: R2Range | undefined,
  totalSize: number
): { start: number; end: number; length: number } | null {
  if (!range || totalSize <= 0) {
    return null;
  }

  if ('suffix' in range && typeof range.suffix === 'number') {
    const length = Math.min(range.suffix, totalSize);
    if (length <= 0) {
      return null;
    }
    const start = totalSize - length;
    return { start, end: totalSize - 1, length };
  }

  const start = 'offset' in range && typeof range.offset === 'number' ? range.offset : 0;
  if (start < 0 || start >= totalSize) {
    return null;
  }

  const maxLength = totalSize - start;
  const length =
    'length' in range && typeof range.length === 'number'
      ? Math.min(range.length, maxLength)
      : maxLength;

  if (length <= 0) {
    return null;
  }

  return { start, end: start + length - 1, length };
}

function metadataHeaders(object: R2Object, key: string, partialRange?: { start: number; end: number; length: number } | null) {
  const headers = new Headers();

  if (object.writeHttpMetadata) {
    object.writeHttpMetadata(headers);
  } else {
    const metadata = object.httpMetadata;

    if (metadata?.contentType) headers.set('content-type', metadata.contentType);
    if (metadata?.contentLanguage) headers.set('content-language', metadata.contentLanguage);
    if (metadata?.contentDisposition) headers.set('content-disposition', metadata.contentDisposition);
    if (metadata?.contentEncoding) headers.set('content-encoding', metadata.contentEncoding);
    if (metadata?.cacheControl) headers.set('cache-control', metadata.cacheControl);
    if (metadata?.cacheExpiry) headers.set('expires', metadata.cacheExpiry.toUTCString());
  }

  headers.set('etag', object.httpEtag ?? object.etag);
  headers.set('accept-ranges', 'bytes');

  if (partialRange) {
    headers.set('content-range', `bytes ${partialRange.start}-${partialRange.end}/${object.size}`);
    headers.set('content-length', partialRange.length.toString());
  } else {
    headers.set('content-length', object.size.toString());
  }

  // Mutable objects may carry old immutable R2 metadata. Versioned objects
  // keep their existing cache behavior, including explicit bucket metadata.
  if (isMutable(key)) {
    headers.delete('expires');
    for (const [name, value] of Object.entries(mutableHeaders)) {
      headers.set(name, value);
    }
  } else if (!headers.has('cache-control')) {
    headers.set('cache-control', 'public, max-age=31536000, immutable');
  }

  return headers;
}

function notFound(key = '') {
  // A moving alias can be briefly absent while a release is published.
  return new Response('Not found', {
    status: 404,
    headers: isMutable(key) ? mutableHeaders : undefined,
  });
}

const worker = {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', {
        status: 405,
        headers: {
          allow: 'GET, HEAD',
        },
      });
    }

    if (!url.pathname.startsWith('/artifacts/')) {
      return notFound();
    }

    const key = objectKeyFromRequest(url);
    if (key === 'artifacts/rustfs-cli/rustfs-cli-latest.zip') {
      return temporaryDownload(cliLatest);
    }
    if (key === 'artifacts/console/rustfs-console-latest.zip') {
      return temporaryDownload(consoleZip);
    }

    const bucket = env.R2_DOWNLOAD_BUCKET;

    if (!bucket) {
      return new Response('R2_DOWNLOAD_BUCKET binding is missing', { status: 500 });
    }

    if (request.method === 'HEAD') {
      const object = await bucket.head(key);

      if (!object) {
        return notFound(key);
      }

      return new Response(null, {
        headers: metadataHeaders(object, key),
      });
    }

    const hasRangeHeader = request.headers.has('range');
    const object = await bucket.get(
      key,
      hasRangeHeader ? { range: request.headers } : undefined
    );

    if (!object) {
      return notFound(key);
    }

    const partialRange = hasRangeHeader
      ? resolveByteRange(object.range, object.size)
      : null;

    return new Response(object.body, {
      status: partialRange ? 206 : 200,
      headers: metadataHeaders(object, key, partialRange),
    });
  },
};

export default worker;
