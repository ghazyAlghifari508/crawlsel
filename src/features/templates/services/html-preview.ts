import { createHash } from "node:crypto";
import { sanitizePreviewHtml } from "~/features/scrape/services/html/preview";
import { wrapCssImport } from "~/features/scrape/services/html/preview-document";
import { sanitizeCss } from "~/features/scrape/services/html/preview-policy";
import { SCRAPE_ARTIFACT_LIMITS, SCRAPE_CSS_LIMITS } from "~/features/scrape/types/limits";
import { SCRAPE_PREVIEW_META_CSP } from "~/lib/security-headers";
import { type PublicationIssue, TemplateError } from "./errors";
import { inspectHtmlArchive } from "./html-archive";

export interface PreviewResource {
  path: string;
  contentType: string;
  body: Uint8Array;
}

const LIMIT = SCRAPE_ARTIFACT_LIMITS.preview_html;
const RESOURCE_ORIGIN = "https://template.invalid";
const decode = (bytes: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);

function resourcePath(value: string, base = ""): string | null {
  // Only manifest-relative paths; never interpret an external URL as an asset.
  if (!value.trim() || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value.trim())) return null;
  try {
    const url = new URL(value, new URL(base, RESOURCE_ORIGIN));
    if (url.origin !== RESOURCE_ORIGIN) return null;
    return decodeURIComponent(url.pathname.slice(1));
  } catch {
    return null;
  }
}

/** The stored preview stays immutable. Only registered local assets may be embedded. */
export function prepareTemplatePreview(
  bytes: Uint8Array,
  resources: PreviewResource[] = [],
): string {
  const html = decode(bytes);
  if (!html.trim() || bytes.byteLength > LIMIT) {
    throw new TemplateError("ARTIFACT_INVALID", "The preview document is invalid.");
  }
  const assets = new Map(resources.map((asset) => [asset.path, asset]));
  let remaining = Math.max(0, LIMIT - bytes.byteLength - 4096);
  function reserve(size: number): boolean {
    if (size > remaining) return false;
    remaining -= size;
    return true;
  }
  function resolve(value: string, base = ""): string | null {
    const path = resourcePath(value, base);
    const asset = path ? assets.get(path) : undefined;
    if (!asset || !/^(image|font)\//.test(asset.contentType)) return null;
    const size = Math.ceil(asset.body.byteLength / 3) * 4 + 64;
    if (!reserve(size)) return null;
    return `data:${asset.contentType};base64,${Buffer.from(asset.body).toString("base64")}`;
  }
  function stylesheet(
    value: string,
    condition = "",
    base = "",
    ancestors: string[] = [],
  ): string | null {
    const path = resourcePath(value, base);
    const asset = path ? assets.get(path) : undefined;
    if (
      asset?.contentType !== "text/css" ||
      ancestors.includes(asset.path) ||
      ancestors.length >= SCRAPE_CSS_LIMITS.importDepth ||
      !reserve(asset.body.byteLength)
    )
      return null;
    const css = sanitizeCss(
      decode(asset.body),
      (reference) => resolve(reference, asset.path),
      (reference, nestedCondition) =>
        stylesheet(reference, nestedCondition, asset.path, [...ancestors, asset.path]) ?? "",
    );
    return condition ? wrapCssImport(css, sanitizeCss(condition)) : css;
  }
  const sanitized = sanitizePreviewHtml(html, { resolve, stylesheet });
  // Put the policy before all untrusted markup, including malformed documents.
  const policy = `<meta http-equiv="Content-Security-Policy" content="${SCRAPE_PREVIEW_META_CSP}">`;
  const result = sanitized.replace(
    /^\s*(<!doctype html>)?/i,
    (_match, doctype: string | undefined) => `${doctype ?? ""}${policy}`,
  );
  if (Buffer.byteLength(result) > LIMIT) {
    throw new TemplateError("ARTIFACT_TOO_LARGE", "The preview exceeds its size limit.");
  }
  return result;
}

/**
 * A downloadable archive must contain the document that is actually served, so
 * a replaced source can never publish next to an unrelated ZIP.
 */
function archiveContainsSource(archive: Uint8Array, source: Uint8Array): boolean {
  try {
    const sourceSha = createHash("sha256").update(source).digest("hex");
    return inspectHtmlArchive(archive).entries.some(
      (entry) => entry.kind === "html" && entry.sha256 === sourceSha,
    );
  } catch {
    return false;
  }
}

/** Publication checks the same bounded preview preparation used for delivery. */
export async function validateHtmlTemplate({
  artifacts,
}: {
  artifacts: ReadonlyMap<string, Uint8Array>;
}): Promise<PublicationIssue[]> {
  const source = artifacts.get("html_source");
  const preview = artifacts.get("html_preview");
  const archive = artifacts.get("html_package");
  try {
    if (!source || !preview || !/<(?:!doctype\s+html|html\b|body\b)/i.test(decode(source))) {
      return [{ code: "HTML_SOURCE_INVALID", message: "Upload a complete HTML document." }];
    }
    if (!/<(?:!doctype\s+html|html\b|body\b)/i.test(decode(preview))) {
      return [{ code: "HTML_PREVIEW_INVALID", message: "Upload a complete HTML preview." }];
    }
    prepareTemplatePreview(preview);
  } catch {
    return [{ code: "HTML_PREVIEW_INVALID", message: "The HTML preview could not be prepared." }];
  }
  if (archive && !archiveContainsSource(archive, source)) {
    return [
      {
        code: "HTML_PACKAGE_MISMATCH",
        message: "The ZIP archive does not contain the document this template serves.",
      },
    ];
  }
  return [];
}
