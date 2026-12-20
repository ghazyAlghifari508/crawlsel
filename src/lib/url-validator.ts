import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ExtractionError } from "~/lib/errors";
import { isBlockedHostname, isPrivateIp } from "~/lib/private-ip";

export interface ValidatedTarget {
  url: URL;
  normalized: string;
  ip: string;
}

export function parseAndValidateFormat(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ExtractionError("INVALID_URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  if (url.username || url.password) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || isBlockedHostname(host)) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  if (isIP(host) !== 0 && isPrivateIp(host)) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  return url;
}

export function normalizeUrl(url: URL): string {
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.protocol}//${url.hostname.toLowerCase()}${url.port ? `:${url.port}` : ""}${path}${url.search}`;
}

export async function validateUrl(raw: string): Promise<ValidatedTarget> {
  const url = parseAndValidateFormat(raw);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  let ip = host;
  if (isIP(host) === 0) {
    let addresses: Array<{ address: string; family: number }>;
    try {
      addresses = await lookup(host, { all: true });
    } catch (error) {
      // DNS failure is a reachability failure, not proof that the host is private.
      throw new ExtractionError("WEBSITE_BLOCKED", undefined, { cause: error });
    }
    if (addresses.length === 0 || addresses.some(({ address }) => isPrivateIp(address))) {
      throw new ExtractionError("PRIVATE_URL_BLOCKED");
    }
    ip = addresses[0]?.address ?? "";
  }
  if (isPrivateIp(ip)) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  return { url, normalized: normalizeUrl(url), ip };
}

const hostBlockCache = new Map<string, { blocked: boolean; at: number }>();
const HOST_CACHE_TTL_MS = 60_000;
const HOST_CACHE_MAX_ENTRIES = 500;

/**
 * Whether a subresource URL points outside the public internet. Unresolvable
 * hosts are treated as blocked so a DNS failure can never widen the surface.
 */
export async function isBlockedRequestUrl(raw: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return true;
  }
  if (parsed.protocol === "data:" || parsed.protocol === "blob:") {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return true;
  }
  if (parsed.username || parsed.password) {
    return true;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || isBlockedHostname(host)) {
    return true;
  }
  if (isIP(host) !== 0) {
    return isPrivateIp(host);
  }

  const now = Date.now();
  const cached = hostBlockCache.get(host);
  if (cached && now - cached.at < HOST_CACHE_TTL_MS) {
    return cached.blocked;
  }
  let blocked: boolean;
  try {
    const addresses = await lookup(host, { all: true });
    blocked = addresses.length === 0 || addresses.some(({ address }) => isPrivateIp(address));
  } catch {
    blocked = true;
  }
  if (hostBlockCache.size >= HOST_CACHE_MAX_ENTRIES) {
    const oldest = hostBlockCache.keys().next().value;
    if (oldest !== undefined) {
      hostBlockCache.delete(oldest);
    }
  }
  hostBlockCache.set(host, { blocked, at: now });
  return blocked;
}
