import type { Database } from "~/db/index.server";
import { apiErrorResponse, apiJsonResponse } from "~/features/scrape/services/http/errors";
import type { TemplateViewer } from "~/features/templates/services/access";
import {
  readTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import { listCatalog } from "~/features/templates/services/catalog";
import {
  getTemplateDetail,
  getTemplateDownload,
  getTemplateMedia,
} from "~/features/templates/services/detail";
import { TemplateError } from "~/features/templates/services/errors";
import { parseCatalogQuery } from "~/features/templates/types/catalog";
import { createLogger } from "~/lib/logger";
import { SCRAPE_ARTIFACT_HEADER_CSP } from "~/lib/security-headers";

const logger = createLogger({ bindings: { area: "templates" } });

export interface TemplateHttpDeps extends TemplateStorageDeps {
  /** Built from the verified session; nothing in the request can choose it. */
  resolveViewer: () => Promise<TemplateViewer>;
}

/** The shared API error envelope, extended with template codes. */
export function templateErrorResponse(error: unknown): Response {
  if (!(error instanceof TemplateError)) return apiErrorResponse(error);
  if (error.status >= 500) logger.warn("templates.request_failed", { code: error.code });
  return Response.json(
    {
      error: error.message,
      code: error.code,
      ...(error.issues.length > 0 ? { issues: error.issues } : {}),
    },
    { status: error.status, headers: { "Cache-Control": "no-store" } },
  );
}

async function respond(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    return templateErrorResponse(error);
  }
}

export function handleCatalogRequest(request: Request, db: Database): Promise<Response> {
  return respond(async () => {
    const query = parseCatalogQuery(new URL(request.url).searchParams);
    return apiJsonResponse(await listCatalog(db, query));
  });
}

export function handleDetailRequest(slug: string, deps: TemplateHttpDeps): Promise<Response> {
  return respond(async () =>
    apiJsonResponse(await getTemplateDetail(deps, await deps.resolveViewer(), slug)),
  );
}

const TEXT_TYPES = ["text/html", "text/markdown", "text/css"];

/** Every download is an attachment under a sandboxed, non-executable policy. */
export function handleDownloadRequest(
  slug: string,
  artifactId: string,
  request: Request,
  deps: TemplateHttpDeps,
): Promise<Response> {
  return respond(async () => {
    const viewer = await deps.resolveViewer();
    const file = await getTemplateDownload(deps, viewer, slug, artifactId, request.signal);
    const charset = TEXT_TYPES.includes(file.contentType) ? "; charset=utf-8" : "";
    return new Response(new Uint8Array(file.body), {
      headers: {
        "Content-Type": `${file.contentType}${charset}`,
        "Content-Length": String(file.body.byteLength),
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": SCRAPE_ARTIFACT_HEADER_CSP,
        "Referrer-Policy": "no-referrer",
      },
    });
  });
}

/**
 * Thumbnail or favicon. Caches must revalidate every time, so unpublishing
 * takes effect immediately.
 */
export function handleMediaRequest(
  slug: string,
  kind: "thumbnail" | "favicon",
  request: Request,
  deps: TemplateHttpDeps,
): Promise<Response> {
  return respond(async () => {
    const viewer = await deps.resolveViewer();
    const { artifact, isPublic } = await getTemplateMedia(deps.db, viewer, slug, kind);
    const etag = `"${artifact.sha256}"`;
    const headers = new Headers({
      ETag: etag,
      "Cache-Control": isPublic ? "public, max-age=0, must-revalidate" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (isPublic && request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    const body = await readTemplateArtifact(deps.store, artifact, request.signal);
    headers.set("Content-Type", artifact.contentType);
    headers.set("Content-Length", String(body.byteLength));
    headers.set("Content-Disposition", "inline");
    return new Response(new Uint8Array(body), { headers });
  });
}
