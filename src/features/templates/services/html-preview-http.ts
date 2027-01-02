import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";
import { TEMPLATE_PREVIEW_HOST_CSP } from "~/lib/security-headers";
import { assertTemplateAccess } from "./access";
import { readTemplateArtifact } from "./artifacts";
import { findBySlug } from "./detail";
import { templateNotFound } from "./errors";
import { type PreviewResource, prepareTemplatePreview } from "./html-preview";
import { type TemplateHttpDeps, templateErrorResponse } from "./http";
import { listActiveArtifacts } from "./records";

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** A trusted, script-free shell; uploaded bytes appear only inside its sandbox. */
export function standalonePreviewDocument(html: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Template preview</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}iframe{display:block;border:0;width:100%;height:100%}</style></head><body><iframe title="Website preview" sandbox="" referrerpolicy="no-referrer" srcdoc="${escapeAttribute(html)}"></iframe></body></html>`;
}

export async function handleTemplatePreviewRequest(
  slug: string,
  request: Request,
  deps: TemplateHttpDeps,
): Promise<Response> {
  try {
    const viewer = await deps.resolveViewer();
    const template = await findBySlug(deps.db, slug);
    assertTemplateAccess(viewer, "open", template);
    if (template.type !== "html") throw templateNotFound();
    const artifacts = await listActiveArtifacts(deps.db, [template.id]);
    const preview = artifacts.find((artifact) => artifact.kind === "html_preview");
    if (!preview) throw templateNotFound();
    const bytes = await readTemplateArtifact(deps.store, preview, request.signal);
    const resources: PreviewResource[] = [];
    let budget = SCRAPE_ARTIFACT_LIMITS.preview_html - bytes.byteLength;
    for (const asset of artifacts) {
      if (asset.kind !== "asset" || asset.byteLength > budget) continue;
      try {
        const body = await readTemplateArtifact(deps.store, asset, request.signal);
        resources.push({ path: asset.path, contentType: asset.contentType, body });
        budget -= body.byteLength;
      } catch (error) {
        if (request.signal.aborted) throw error;
        // A missing optional asset must not prevent the remaining preview.
      }
    }
    const html = prepareTemplatePreview(bytes, resources);
    const standalone = new URL(request.url).searchParams.get("standalone") === "1";
    return new Response(standalone ? standalonePreviewDocument(html) : html, {
      headers: {
        "Content-Type": standalone ? "text/html; charset=utf-8" : "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": `${TEMPLATE_PREVIEW_HOST_CSP}; frame-ancestors 'none'`,
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return templateErrorResponse(error);
  }
}
