import type { Database } from "~/db/index.server";
import { readArtifact } from "~/features/scrape/services/artifacts/service";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { AuthenticationError, ExtractionError } from "~/lib/errors";
import { SCRAPE_PREVIEW_HEADER_CSP } from "~/lib/security-headers";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

export interface PreviewHttpDependencies {
  requireUser: () => Promise<{ id: string }>;
  db: Database;
  store: ArtifactStore;
}

function errorResponse(status: number, error: string, code: string): Response {
  return Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Owner-scoped preview document boundary. Only the sanitized `preview_html`
 * artifact of the caller's completed scrape is served, inline, under a
 * sandboxed CSP and an opaque-origin framing policy. Never proxies URLs.
 */
export async function handlePreviewRequest(
  params: { id: string },
  deps: PreviewHttpDependencies,
  signal?: AbortSignal,
): Promise<Response> {
  try {
    const user = await deps.requireUser();
    const detail = await readScrapeDetail(deps.db, { scrapeId: params.id, userId: user.id });
    const preview = detail.artifacts.find((artifact) => artifact.kind === "preview_html");
    if (!preview) {
      return errorResponse(
        404,
        "A safe preview is not available for this extraction.",
        "NOT_FOUND",
      );
    }
    const { row, body } = await readArtifact(deps.db, deps.store, {
      artifactId: preview.id,
      userId: user.id,
      scrapeId: params.id,
      ...(signal ? { signal } : {}),
    });
    const contentType = (row.contentType.split(";")[0] ?? "").trim().toLowerCase();
    if (contentType !== "text/html" || body.byteLength === 0) {
      return errorResponse(415, "Unsupported preview content type.", "ARTIFACT_INVALID");
    }
    const headers = new Headers({
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": String(body.byteLength),
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": `${SCRAPE_PREVIEW_HEADER_CSP}; frame-ancestors 'self'`,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "no-referrer",
    });
    return new Response(new Uint8Array(body), { status: 200, headers });
  } catch (error) {
    if (signal?.aborted && error === signal.reason) throw error;
    if (error instanceof AuthenticationError) {
      return errorResponse(401, "Sign in to continue.", "UNAUTHENTICATED");
    }
    if (error instanceof ExtractionError && error.code === "INVALID_REQUEST") {
      return errorResponse(404, "Extraction not found.", "INVALID_REQUEST");
    }
    if (error instanceof ExtractionError && error.code === "ARTIFACT_INVALID") {
      return errorResponse(415, "Unsupported preview content type.", "ARTIFACT_INVALID");
    }
    return errorResponse(500, "The preview could not be prepared.", "STORAGE_FAILED");
  }
}
