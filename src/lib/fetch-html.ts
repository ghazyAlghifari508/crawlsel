import http from "node:http";
import https from "node:https";
import {
  FETCH_BROWSER_UA,
  FETCH_MAX_ASSET_BYTES,
  FETCH_MAX_CONCURRENT_CONNECTIONS,
  FETCH_MAX_HTML_BYTES,
  FETCH_MAX_REDIRECTS,
  FETCH_TIMEOUT_MS,
} from "~/lib/constants";
import { ExtractionError } from "~/lib/errors";
import { validateUrl } from "~/lib/url-validator";

const HTML_CONTENT_TYPE =
  /(?:text\/css|text\/html|application\/xhtml\+xml|application\/xml|text\/xml|text\/plain)/i;

// Bound open sockets for every guarded request. Keep-alive stays off so a
// redirect to a different pinned IP never reuses a stale connection.
const httpAgent = new http.Agent({
  keepAlive: false,
  maxSockets: FETCH_MAX_CONCURRENT_CONNECTIONS,
});
const httpsAgent = new https.Agent({
  keepAlive: false,
  maxSockets: FETCH_MAX_CONCURRENT_CONNECTIONS,
});

function redirectTarget(res: http.IncomingMessage, base: URL): string | null {
  const status = res.statusCode ?? 0;
  const raw = res.headers.location;
  const location = Array.isArray(raw) ? raw[0] : raw;
  if (location && status >= 300 && status < 400) {
    try {
      return new URL(location, base.href).href;
    } catch {
      return null;
    }
  }
  return null;
}

function responseContentType(res: http.IncomingMessage): string {
  const raw = res.headers["content-type"];
  if (Array.isArray(raw)) {
    return raw[0] ?? "application/octet-stream";
  }
  return raw ?? "application/octet-stream";
}

function headerString(headers: http.IncomingHttpHeaders, name: string): string | undefined {
  const raw = headers[name];
  return typeof raw === "string" ? raw : undefined;
}

export interface FetchAssetOptions {
  allowUrl?: (url: string) => boolean | Promise<boolean>;
  signal?: AbortSignal;
  maxBytes?: number;
  reserveBytes?: (bytes: number) => boolean;
  timeoutMs?: number;
  /** Content negotiation header; defaults to `*\/*`. */
  accept?: string;
}

export interface FetchedAsset {
  body: Buffer;
  status: number;
  contentType: string;
  finalUrl: string;
  retryAfter?: string;
}

export async function fetchAsset(
  rawUrl: string,
  redirects = 0,
  options: FetchAssetOptions = {},
): Promise<FetchedAsset> {
  if (options.signal?.aborted) {
    throw new ExtractionError("JOB_TIMEOUT");
  }
  if (options.allowUrl && !(await options.allowUrl(rawUrl))) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED", "URL is outside the allowed scope.");
  }
  if (redirects > FETCH_MAX_REDIRECTS) {
    throw new ExtractionError("WEBSITE_BLOCKED", "Too many redirects.");
  }
  const maxBytes = Math.min(options.maxBytes ?? FETCH_MAX_ASSET_BYTES, FETCH_MAX_ASSET_BYTES);
  const timeoutMs = Math.min(options.timeoutMs ?? FETCH_TIMEOUT_MS, FETCH_TIMEOUT_MS);
  const { url, ip } = await validateUrl(rawUrl);
  if (options.signal?.aborted) {
    throw new ExtractionError("JOB_TIMEOUT");
  }

  const isHttps = url.protocol === "https:";
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const requestOptions: https.RequestOptions = {
    protocol: url.protocol,
    hostname: ip,
    port: url.port || (isHttps ? 443 : 80),
    path: `${url.pathname}${url.search}`,
    method: "GET",
    agent: isHttps ? httpsAgent : httpAgent,
    headers: {
      Host: url.host,
      "User-Agent": FETCH_BROWSER_UA,
      Accept: options.accept ?? "*/*",
      "Accept-Language": "en-US,en;q=0.9",
      "Accept-Encoding": "identity",
    },
    ...(isHttps ? { servername: hostname } : {}),
  };

  const { promise, resolve, reject } = Promise.withResolvers<FetchedAsset>();
  let settled = false;
  let overallTimer: NodeJS.Timeout | undefined;
  const finish = (handler: () => void) => {
    if (settled) return;
    settled = true;
    clearTimeout(overallTimer);
    options.signal?.removeEventListener("abort", abort);
    handler();
  };

  const onResponse = (res: http.IncomingMessage) => {
    res.on("error", (error) => finish(() => reject(error)));
    const next = redirectTarget(res, url);
    if (next) {
      // Redirect targets are re-validated by the recursive call, including DNS pinning.
      res.resume();
      finish(() => {
        fetchAsset(next, redirects + 1, options).then(resolve, reject);
      });
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    res.on("data", (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if ((options.reserveBytes && !options.reserveBytes(chunk.length)) || size > maxBytes) {
        req.destroy();
        finish(() =>
          reject(
            new ExtractionError("NO_ANALYZABLE_CONTENT", "Asset is too large.", {
              failureReason: "asset-too-large",
            }),
          ),
        );
        return;
      }
      chunks.push(chunk);
    });
    res.on("end", () => {
      finish(() =>
        resolve({
          body: Buffer.concat(chunks),
          status: res.statusCode ?? 0,
          contentType: responseContentType(res),
          finalUrl: url.href,
          retryAfter: headerString(res.headers, "retry-after"),
        }),
      );
    });
  };

  const req = isHttps
    ? https.request(requestOptions, onResponse)
    : http.request(requestOptions, onResponse);

  const abort = () => {
    req.destroy();
    finish(() => reject(new ExtractionError("JOB_TIMEOUT")));
  };
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) {
    abort();
    return promise;
  }
  overallTimer = setTimeout(() => {
    req.destroy();
    finish(() => reject(new ExtractionError("FETCH_TIMEOUT")));
  }, timeoutMs);
  overallTimer.unref?.();
  req.on("error", (error) => finish(() => reject(error)));
  req.end();
  return promise;
}

export async function fetchHtml(
  rawUrl: string,
  options: FetchAssetOptions = {},
): Promise<{ html: string; status: number; finalUrl: string }> {
  const result = await fetchAsset(rawUrl, 0, {
    ...options,
    maxBytes: Math.min(options.maxBytes ?? FETCH_MAX_HTML_BYTES, FETCH_MAX_HTML_BYTES),
  });
  if (!HTML_CONTENT_TYPE.test(result.contentType)) {
    throw new ExtractionError("NO_ANALYZABLE_CONTENT", "Content is not HTML.");
  }
  return {
    html: result.body.toString("utf8"),
    status: result.status,
    finalUrl: result.finalUrl,
  };
}
