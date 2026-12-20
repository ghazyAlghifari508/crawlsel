import type { SessionIdentity } from "~/features/auth/types";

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
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

export function resolveAuthGuard(
  session: SessionIdentity | null,
  options: AuthGuardOptions,
): AuthGuardResult {
  if (session) {
    return { status: "authorized", user: session };
  }

  const next = sanitizeNextPath(options.nextPath);
  const signInPath = options.signInPath.startsWith("/") ? options.signInPath : "/";
  const separator = signInPath.includes("?") ? "&" : "?";
  return {
    status: "redirect",
    to: `${signInPath}${separator}next=${encodeURIComponent(next)}`,
  };
}
