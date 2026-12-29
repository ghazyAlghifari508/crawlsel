import { z } from "zod";
import { copy } from "~/config/copy";

const artifactErrorSchema = z.object({
  error: z.string().optional(),
  code: z.string().optional(),
});

export interface ArtifactRequestFailure {
  code: string;
  message: string;
}

export class ArtifactRequestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ArtifactRequestError";
    this.code = code;
  }
}

export async function readArtifactFailure(response: Response): Promise<ArtifactRequestFailure> {
  const parsed = artifactErrorSchema.safeParse(await response.json().catch(() => null));
  const code = parsed.success && parsed.data.code ? parsed.data.code : `HTTP_${response.status}`;
  const message =
    parsed.success && parsed.data.error
      ? parsed.data.error
      : copy.imagesResult.previewFailedCode(code);
  return { code, message };
}

const DOWNLOAD_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: copy.imagesResult.downloadUnauthenticated,
  INVALID_REQUEST: copy.imagesResult.downloadMissing,
  ARTIFACT_INVALID: copy.imagesResult.downloadInvalid,
  STORAGE_FAILED: copy.imagesResult.downloadStorageFailed,
};

function downloadFailureMessage(code: string): string {
  return Object.hasOwn(DOWNLOAD_MESSAGES, code)
    ? (DOWNLOAD_MESSAGES[code] ?? copy.imagesResult.downloadFailed)
    : copy.imagesResult.downloadFailed;
}

export function previewFailureMessage(code: string): string {
  if (code === "UNAUTHENTICATED" || code === "INVALID_REQUEST") {
    return copy.imagesResult.previewAuthFailed;
  }
  if (code === "DECODE_FAILED") return copy.imagesResult.previewDecodeFailed;
  if (code === "NETWORK") return copy.imagesResult.previewNetwork;
  if (code.startsWith("HTTP_")) return copy.imagesResult.previewFailedCode(code);
  return copy.imagesResult.previewFailed;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kilobytes = bytes / 1024;
  if (kilobytes < 1000) {
    return `${kilobytes >= 100 ? kilobytes.toFixed(0) : kilobytes.toFixed(1)} KB`;
  }
  return `${(kilobytes / 1024).toFixed(2)} MB`;
}

export function shortUrl(value: string, max = 48): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}...`;
}

/**
 * Display filename derived from the original asset URL path. No filename is
 * persisted on the image manifest, so this only reflects the recorded URL.
 */
export function imageFilenameFromUrl(url: string): string | null {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    const last = segments.at(-1);
    if (!last) return parsed.hostname || null;
    let decoded = last;
    try {
      decoded = decodeURIComponent(last);
    } catch {
      decoded = last;
    }
    const trimmed = decoded.trim();
    return trimmed.length > 0 ? trimmed : parsed.hostname || null;
  } catch {
    return null;
  }
}

export function isVectorImageFormat(format: string | null): boolean {
  return format?.toLowerCase() === "svg";
}

export function supportsTransparency(format: string | null): boolean {
  const normalized = format?.toLowerCase();
  return (
    normalized === "png" || normalized === "webp" || normalized === "svg" || normalized === "gif"
  );
}

export interface DownloadStoredImageInput {
  url: string;
  filename: string;
}

/**
 * Downloads stored bytes through the owner-scoped artifact endpoint and
 * triggers a local save. The server response is validated before reading the
 * blob so a JSON error can never be saved as an image file.
 */
export async function downloadStoredImage(input: DownloadStoredImageInput): Promise<void> {
  let response: Response;
  try {
    response = await fetch(input.url, { headers: { Accept: "image/*" } });
  } catch {
    throw new ArtifactRequestError("NETWORK", copy.imagesResult.downloadFailed);
  }
  if (!response.ok) {
    const failure = await readArtifactFailure(response);
    throw new ArtifactRequestError(failure.code, downloadFailureMessage(failure.code));
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = input.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
