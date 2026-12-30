import type { Database } from "~/db/index.server";
import { validateStoredImage } from "~/features/scrape/services/images/validate-image";
import type { ArtifactDownload } from "~/features/scrape/services/read/artifact";
import { readOwnedArtifact } from "~/features/scrape/services/read/artifact";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { AuthenticationError, ExtractionError } from "~/lib/errors";
import { SCRAPE_ARTIFACT_HEADER_CSP } from "~/lib/security-headers";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

const INLINE_IMAGE_TYPES: Record<string, true> = {
  "image/png": true,
  "image/jpeg": true,
  "image/gif": true,
  "image/webp": true,
  "image/avif": true,
  "image/svg+xml": true,
  "image/x-icon": true,
};

function normalized(contentType: string): string {
  return (contentType.split(";")[0] ?? "").trim().toLowerCase();
}

export interface ArtifactHttpDependencies {
  requireUser: () => Promise<{ id: string }>;
  db: Database;
  store: ArtifactStore;
  readOwned?: (
    db: Database,
    store: ArtifactStore,
    input: { artifactId: string; scrapeId: string; userId: string; signal?: AbortSignal },
  ) => Promise<ArtifactDownload>;
}

/**
 * Builds the response for a stored artifact. Source HTML is always served as a
 * download with a sandboxed, non-executable policy; screenshots and validated
 * stored images may be displayed inline, and only when an explicit download was
 * not asked for. Every access runs through the owner-scoped artifact service.
 */
export function buildArtifactResponse(
  download: ArtifactDownload,
  options: { download: boolean },
): Response {
  const contentType = normalized(download.contentType);
  if (download.kind === "html" || download.kind === "preview_html") {
    if (contentType !== "text/html") {
      return Response.json(
        { error: "Unsupported artifact content type.", code: "ARTIFACT_INVALID" },
        { status: 415, headers: { "Cache-Control": "no-store" } },
      );
    }
  } else if (!INLINE_IMAGE_TYPES[contentType]) {
    return Response.json(
      { error: "Unsupported artifact content type.", code: "ARTIFACT_INVALID" },
      { status: 415, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (download.kind === "image") {
    try {
      const body = Buffer.from(
        download.body.buffer,
        download.body.byteOffset,
        download.body.byteLength,
      );
      if (validateStoredImage(body, contentType).mimeType !== contentType) {
        throw new ExtractionError(
          "ARTIFACT_INVALID",
          "Stored image type does not match its bytes.",
        );
      }
    } catch {
      return Response.json(
        { error: "Stored image content is not valid.", code: "ARTIFACT_INVALID" },
        { status: 415, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  const isImage = INLINE_IMAGE_TYPES[contentType] === true;
  const inline =
    isImage && !options.download && (download.kind === "screenshot" || download.kind === "image");
  const disposition = inline ? "inline" : "attachment";
  const headers = new Headers({
    "Content-Type": contentType === "text/html" ? "text/html; charset=utf-8" : contentType,
    "Content-Length": String(download.body.byteLength),
    "Content-Disposition": `${disposition}; filename="${download.filename}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": SCRAPE_ARTIFACT_HEADER_CSP,
    "Referrer-Policy": "no-referrer",
  });
  return new Response(new Uint8Array(download.body), { status: 200, headers });
}

export async function handleArtifactRequest(
  params: { id: string; artifactId: string },
  request: Request,
  deps: ArtifactHttpDependencies,
): Promise<Response> {
  try {
    const user = await deps.requireUser();
    // Ownership is proven before any byte leaves the artifact store; missing,
    // foreign and deleted scrapes are indistinguishable.
    const detail = await readScrapeDetail(deps.db, {
      scrapeId: params.id,
      userId: user.id,
    });
    const listed = detail.artifacts.find((artifact) => artifact.id === params.artifactId);
    if (!listed) {
      return Response.json(
        { error: "Extraction not found.", code: "INVALID_REQUEST" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    const reader = deps.readOwned ?? readOwnedArtifact;
    const download = await reader(deps.db, deps.store, {
      artifactId: params.artifactId,
      scrapeId: params.id,
      userId: user.id,
      signal: request.signal,
    });
    const url = new URL(request.url);
    const downloadRequested = url.searchParams.get("download") === "1";
    return buildArtifactResponse(download, { download: downloadRequested });
  } catch (error) {
    if (request.signal.aborted && error === request.signal.reason) throw error;
    if (error instanceof AuthenticationError) {
      return Response.json(
        { error: "Sign in to continue.", code: "UNAUTHENTICATED" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof ExtractionError && error.code === "INVALID_REQUEST") {
      return Response.json(
        { error: "Extraction not found.", code: "INVALID_REQUEST" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof ExtractionError && error.code === "ARTIFACT_INVALID") {
      return Response.json(
        { error: "Unsupported artifact content type.", code: "ARTIFACT_INVALID" },
        { status: 415, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      { error: "The artifact could not be served.", code: "STORAGE_FAILED" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
