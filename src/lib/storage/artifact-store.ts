/**
 * Artifact storage contract. One interface serves every backend so extraction
 * code never branches on provider. Keys are always relative and owner-scoped;
 * no adapter may accept an absolute path, a URL, or a traversal segment.
 */
export interface ArtifactPutInput {
  key: string;
  body: Uint8Array;
  contentType: string;
}

export interface ArtifactGetResult {
  body: Uint8Array;
  contentType: string;
}

export interface ArtifactStore {
  readonly name: "fs" | "r2";
  put(input: ArtifactPutInput): Promise<void>;
  get(key: string, signal?: AbortSignal): Promise<ArtifactGetResult | null>;
  delete(key: string): Promise<void>;
  /** Lists stored keys under a prefix, used by the bounded orphan sweeper. */
  list(prefix: string, limit: number): Promise<string[]>;
}

const MAX_KEY_LENGTH = 512;
const SAFE_KEY_SEGMENT = /^[A-Za-z0-9._-]+$/;
function hasControlCharacters(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function assertSafeArtifactKey(key: string): void {
  if (
    key.length === 0 ||
    key.length > MAX_KEY_LENGTH ||
    hasControlCharacters(key) ||
    key.includes("\\") ||
    key.startsWith("/") ||
    key.includes("//") ||
    key
      .split("/")
      .some(
        (segment) =>
          segment === "" || segment === "." || segment === ".." || !SAFE_KEY_SEGMENT.test(segment),
      )
  ) {
    throw new Error("Invalid artifact storage key.");
  }
}

export function artifactKey(
  userId: string,
  scrapeId: string,
  kind: string,
  id: string,
  extension: string,
): string {
  const key = `${ownerSegment(userId)}/${ownerSegment(scrapeId)}/${kind}/${ownerSegment(id)}.${extension}`;
  assertSafeArtifactKey(key);
  return key;
}

function ownerSegment(value: string): string {
  const segment = value.replace(/[^A-Za-z0-9._-]/g, "");
  if (segment.length === 0 || segment === "." || segment === "..") {
    throw new Error("Invalid artifact owner identifier.");
  }
  return segment;
}

export const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  "text/html": "html",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
};
