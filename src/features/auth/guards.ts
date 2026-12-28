import type { SessionIdentity } from "~/features/auth/types";

export const DEFAULT_SIGN_IN_PATH = "/sign-in";
const DEFAULT_POST_AUTH_PATH = "/scrape";

export interface AuthGuardOptions {
  nextPath?: string;
  signInPath: string;
}

export type AuthGuardResult =
  { status: "authorized"; user: SessionIdentity } | { status: "redirect"; to: string };

function hasUnsafeCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x5c) {
      return true;
    }
  }
  return false;
}

function isAuthInternalPath(pathname: string): boolean {
  return (
    pathname === "/sign-in" ||
    pathname.startsWith("/sign-in/") ||
    pathname === "/api/auth" ||
    pathname.startsWith("/api/auth/")
  );
}

function hasEncodedTraversalOrSlash(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  return decoded.includes("\\") || decoded.startsWith("//") || hasUnsafeCharacters(decoded);
}

function isNormalizedAuthInternalPath(pathname: string): boolean {
  if (isAuthInternalPath(pathname)) {
    return true;
  }
  try {
    const decoded = decodeURIComponent(pathname);
    const normalized = new URL(decoded, "https://crawlsel.invalid").pathname;
    return isAuthInternalPath(normalized);
  } catch {
    return true;
  }
}

export function sanitizeNextPath(nextPath: string | undefined): string {
  if (!nextPath?.startsWith("/") || nextPath.startsWith("//")) {
    return "/";
  }
  if (hasUnsafeCharacters(nextPath)) {
    return "/";
  }

  try {
    const parsed = new URL(nextPath, "https://crawlsel.invalid");
    if (parsed.origin !== "https://crawlsel.invalid") {
      return "/";
    }
    if (
      hasEncodedTraversalOrSlash(parsed.pathname) ||
      isNormalizedAuthInternalPath(parsed.pathname)
    ) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

export function resolvePostAuthDestination(
  nextPath: string | undefined,
  fallback = DEFAULT_POST_AUTH_PATH,
): string {
  if (!nextPath) {
    return fallback;
  }
  const sanitized = sanitizeNextPath(nextPath);
  if (sanitized === "/" && nextPath !== "/") {
    return fallback;
  }
  return sanitized;
}

export function buildSignInSearch(nextPath: string | undefined): { next?: string } {
  if (!nextPath) {
    return {};
  }
  const sanitized = sanitizeNextPath(nextPath);
  if (sanitized === "/" && nextPath !== "/") {
    return {};
  }
  return sanitized === "/" ? {} : { next: sanitized };
}

export function resolveAuthGuard(
  session: SessionIdentity | null,
  options: AuthGuardOptions,
): AuthGuardResult {
  if (session) {
    return { status: "authorized", user: session };
  }

  const signInPath = options.signInPath.startsWith("/") ? options.signInPath : "/";
  const { next } = buildSignInSearch(options.nextPath);
  if (!next) {
    return { status: "redirect", to: signInPath };
  }
  const separator = signInPath.includes("?") ? "&" : "?";
  return {
    status: "redirect",
    to: `${signInPath}${separator}next=${encodeURIComponent(next)}`,
  };
}
