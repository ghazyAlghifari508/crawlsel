const GOOGLE_AVATAR_ORIGIN = "https://lh3.googleusercontent.com/";

/** Allows only Google-hosted avatar images so untrusted URLs never render. */
export function sanitizeGoogleAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw.startsWith(GOOGLE_AVATAR_ORIGIN) ? raw : null;
}
