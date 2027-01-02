import { createHash } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeArtifactRow,
  type ScrapeRow,
  scrapeArtifacts,
  scrapeDocuments,
  scrapes,
} from "~/db/schema";
import { readArtifact } from "~/features/scrape/services/artifacts/service";
import { validateStoredImage } from "~/features/scrape/services/images/validate-image";
import { type DesignLanguage, designLanguageSchema } from "~/features/scrape/types/design-language";
import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";
import { displaySiteName } from "~/features/scrape/utils/design/site-name";
import { TEMPLATE_ARTIFACT_RULES } from "~/features/templates/services/artifact-rules";
import { validateMarkdownInput } from "~/features/templates/services/design-parser/validate-input";
import { TemplateError } from "~/features/templates/services/errors";
import {
  type EligibleExtractionPreview,
  type ExtractionResourceStatus,
  scrapeModeToTemplateType,
} from "~/features/templates/types/creation";
import { safeHttpUrl } from "~/lib/safe-url";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

const utf8Fatal = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const utf8Enc = new TextEncoder();
export const RASTER_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/avif"]);

export function deriveExtractionWebsiteName(scrape: Pick<ScrapeRow, "title" | "domain">): string {
  const cleanTitle = scrape.title?.replace(/\s+/g, " ").trim();
  if (cleanTitle) return cleanTitle.slice(0, 120);
  return displaySiteName(scrape.domain) || scrape.domain;
}

export function deriveExtractionSourceUrl(
  scrape: Pick<ScrapeRow, "sourceUrl" | "metadata">,
): string {
  const finalUrl = scrape.metadata.finalUrl;
  return finalUrl && safeHttpUrl(finalUrl) ? finalUrl : scrape.sourceUrl;
}

export function screenshotUrlFor(
  scrapeId: string,
  artifact: ScrapeArtifactRow | undefined,
): string | null {
  const mime = artifact?.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!artifact || !RASTER_TYPES.has(mime)) return null;
  if (
    artifact.byteLength <= 0 ||
    artifact.byteLength > TEMPLATE_ARTIFACT_RULES.thumbnail.maxBytes
  ) {
    return null;
  }
  return `/api/scrape/${encodeURIComponent(scrapeId)}/artifact/${encodeURIComponent(artifact.id)}`;
}

function validateCompleteHtmlBytes(body: Uint8Array, maxBytes: number): string | null {
  if (body.byteLength === 0) return "HTML artifact is empty.";
  if (body.byteLength > maxBytes) {
    return `HTML artifact exceeds the ${Math.floor(maxBytes / 1_000_000)} MB template limit.`;
  }
  try {
    const text = utf8Fatal.decode(body);
    return /<(?:!doctype\s+html|html\b|body\b)/i.test(text)
      ? null
      : "HTML artifact is not a complete document.";
  } catch {
    return "HTML artifact is not valid UTF-8 text.";
  }
}

async function readCheckedScreenshot(
  db: Database,
  store: ArtifactStore,
  ownerId: string,
  scrapeId: string,
  row: ScrapeArtifactRow | undefined,
): Promise<{ body: Uint8Array; contentType: string; byteLength: number } | null> {
  if (!row) return null;
  const mime = row.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!RASTER_TYPES.has(mime) || row.byteLength > TEMPLATE_ARTIFACT_RULES.thumbnail.maxBytes) {
    return null;
  }
  try {
    const stored = await readArtifact(db, store, { artifactId: row.id, userId: ownerId, scrapeId });
    const verified = validateStoredImage(Buffer.from(stored.body), mime);
    if (!RASTER_TYPES.has(verified.mimeType)) return null;
    return {
      body: stored.body,
      contentType: verified.mimeType,
      byteLength: stored.body.byteLength,
    };
  } catch {
    return null;
  }
}

export interface VerifiedExtractionBundle {
  scrape: ScrapeRow;
  templateType: "design_md" | "html";
  websiteName: string;
  sourceUrl: string;
  sourceBytes: Uint8Array;
  sourceContentType: string;
  previewBytes?: Uint8Array;
  canonicalLanguage?: DesignLanguage;
  screenshot?: { body: Uint8Array; contentType: string; byteLength: number };
  aiEnrichment: "applied" | "unavailable" | null;
  aiEnrichmentDetail: string | null;
}

const sha256Short = (body: Uint8Array) =>
  createHash("sha256").update(body).digest("hex").slice(0, 8);

/**
 * Full server-side eligibility verification reading actual stored bytes and
 * validating hashes, sizes, and formats. Used both for import confirmation
 * preview and immediately before draft ingestion.
 */
export async function inspectOwnedExtractionBundle(
  db: Database,
  store: ArtifactStore,
  ownerId: string,
  scrapeId: string,
): Promise<{ preview: EligibleExtractionPreview; bundle: VerifiedExtractionBundle | null }> {
  const [scrape] = await db
    .select()
    .from(scrapes)
    .where(and(eq(scrapes.id, scrapeId), eq(scrapes.userId, ownerId), isNull(scrapes.deletedAt)))
    .limit(1);
  if (!scrape) throw new TemplateError("NOT_FOUND", "Extraction not found.");

  const templateType = scrapeModeToTemplateType(scrape.mode);
  if (!templateType) {
    throw new TemplateError(
      "INVALID_REQUEST",
      "Only HTML and DESIGN.md extractions can be imported.",
    );
  }
  const websiteName = deriveExtractionWebsiteName(scrape);
  const sourceUrl = deriveExtractionSourceUrl(scrape);
  const completedAt = scrape.updatedAt.toISOString();

  if (scrape.status !== "completed") {
    return {
      preview: {
        id: scrape.id,
        type: templateType,
        websiteName,
        sourceUrl,
        domain: scrape.domain,
        completedAt,
        eligible: false,
        ineligibleReason: "Only completed extractions can be imported.",
        screenshotUrl: null,
        resources: [],
        aiEnrichment: scrape.metadata.aiEnrichment ?? null,
        aiEnrichmentDetail: scrape.metadata.aiEnrichmentDetail ?? null,
      },
      bundle: null,
    };
  }

  const artifacts = await db
    .select()
    .from(scrapeArtifacts)
    .where(
      and(
        eq(scrapeArtifacts.userId, ownerId),
        eq(scrapeArtifacts.scrapeId, scrape.id),
        eq(scrapeArtifacts.status, "active"),
      ),
    );
  const screenshotRow = artifacts.find((a) => a.kind === "screenshot");
  const screenshot = await readCheckedScreenshot(db, store, ownerId, scrape.id, screenshotRow);
  const screenshotUrl = screenshot ? screenshotUrlFor(scrape.id, screenshotRow) : null;

  if (templateType === "html") {
    const htmlRow = artifacts.find((a) => a.kind === "html");
    const previewRow = artifacts.find((a) => a.kind === "preview_html");
    let sourceBytes: Uint8Array | null = null;
    let sourceIssue: string | null = null;
    if (!htmlRow) {
      sourceIssue = "Source HTML artifact is missing or expired.";
    } else if (htmlRow.byteLength > TEMPLATE_ARTIFACT_RULES.html_source.maxBytes) {
      sourceIssue = "Source HTML exceeds the 5 MB template limit.";
    } else {
      try {
        const stored = await readArtifact(db, store, {
          artifactId: htmlRow.id,
          userId: ownerId,
          scrapeId: scrape.id,
        });
        sourceIssue = validateCompleteHtmlBytes(
          stored.body,
          TEMPLATE_ARTIFACT_RULES.html_source.maxBytes,
        );
        if (!sourceIssue) sourceBytes = stored.body;
      } catch {
        sourceIssue = "Source HTML artifact failed integrity verification.";
      }
    }

    let previewBytes: Uint8Array | undefined;
    if (previewRow && previewRow.byteLength <= SCRAPE_ARTIFACT_LIMITS.preview_html) {
      try {
        const storedPreview = await readArtifact(db, store, {
          artifactId: previewRow.id,
          userId: ownerId,
          scrapeId: scrape.id,
        });
        if (!validateCompleteHtmlBytes(storedPreview.body, SCRAPE_ARTIFACT_LIMITS.preview_html)) {
          previewBytes = storedPreview.body;
        }
      } catch {
        previewBytes = undefined;
      }
    }

    const resources: ExtractionResourceStatus[] = [
      {
        kind: "source",
        label: "Original HTML document",
        available: sourceBytes !== null,
        required: true,
        byteLength: sourceBytes?.byteLength ?? htmlRow?.byteLength ?? null,
        ...(sourceIssue ? { detail: sourceIssue } : {}),
      },
      {
        kind: "screenshot",
        label: "Website screenshot",
        available: screenshot !== null,
        required: false,
        byteLength: screenshot?.byteLength ?? null,
        ...(!screenshot
          ? { detail: "Optional for draft; upload in the editor before publishing." }
          : {}),
      },
      {
        kind: "derived",
        label: "Self-contained HTML preview",
        available: previewBytes !== undefined,
        required: false,
        byteLength: previewBytes?.byteLength ?? null,
        ...(!previewBytes
          ? { detail: "Preview will be prepared from the original HTML document." }
          : {}),
      },
    ];

    return {
      preview: {
        id: scrape.id,
        type: templateType,
        websiteName,
        sourceUrl,
        domain: scrape.domain,
        completedAt,
        eligible: sourceBytes !== null,
        ineligibleReason: sourceIssue,
        screenshotUrl,
        resources,
        aiEnrichment: null,
        aiEnrichmentDetail: null,
      },
      bundle: sourceBytes
        ? {
            scrape,
            templateType,
            websiteName,
            sourceUrl,
            sourceBytes,
            sourceContentType: "text/html",
            ...(previewBytes ? { previewBytes } : {}),
            ...(screenshot ? { screenshot } : {}),
            aiEnrichment: null,
            aiEnrichmentDetail: null,
          }
        : null,
    };
  }

  const [doc] = await db
    .select()
    .from(scrapeDocuments)
    .where(and(eq(scrapeDocuments.userId, ownerId), eq(scrapeDocuments.scrapeId, scrape.id)))
    .orderBy(desc(scrapeDocuments.version))
    .limit(1);

  let sourceBytes: Uint8Array | null = null;
  let sourceIssue: string | null = null;
  let canonicalLanguage: DesignLanguage | undefined;
  if (!doc) {
    sourceIssue = "DESIGN.md document is missing or expired.";
  } else {
    const candidateBytes = utf8Enc.encode(doc.designMd);
    try {
      validateMarkdownInput({ body: candidateBytes, contentType: "text/markdown" });
      sourceBytes = candidateBytes;
      if (doc.designLanguage) {
        const parsed = designLanguageSchema.safeParse(doc.designLanguage);
        if (parsed.success) canonicalLanguage = parsed.data;
      }
    } catch (error) {
      sourceIssue =
        error instanceof Error ? error.message.slice(0, 200) : "DESIGN.md failed validation.";
    }
  }

  const resources: ExtractionResourceStatus[] = [
    {
      kind: "source",
      label: "Original DESIGN.md document",
      available: sourceBytes !== null,
      required: true,
      byteLength: sourceBytes?.byteLength ?? null,
      ...(sourceIssue
        ? { detail: sourceIssue }
        : sourceBytes
          ? { detail: `SHA-256 verified (${sha256Short(sourceBytes)})` }
          : {}),
    },
    {
      kind: "screenshot",
      label: "Website screenshot",
      available: screenshot !== null,
      required: false,
      byteLength: screenshot?.byteLength ?? null,
      ...(!screenshot
        ? { detail: "Not stored by this extraction; upload one in the editor before publishing." }
        : {}),
    },
    {
      kind: "derived",
      label: "Canonical structured design data",
      available: canonicalLanguage !== undefined,
      required: false,
      byteLength: canonicalLanguage
        ? utf8Enc.encode(JSON.stringify(canonicalLanguage)).byteLength
        : null,
      ...(!canonicalLanguage
        ? { detail: "Structured data will be parsed deterministically from DESIGN.md." }
        : {}),
    },
  ];

  return {
    preview: {
      id: scrape.id,
      type: templateType,
      websiteName,
      sourceUrl,
      domain: scrape.domain,
      completedAt,
      eligible: sourceBytes !== null,
      ineligibleReason: sourceIssue,
      screenshotUrl,
      resources,
      aiEnrichment: scrape.metadata.aiEnrichment ?? null,
      aiEnrichmentDetail: scrape.metadata.aiEnrichmentDetail ?? null,
    },
    bundle: sourceBytes
      ? {
          scrape,
          templateType,
          websiteName,
          sourceUrl,
          sourceBytes,
          sourceContentType: "text/markdown",
          ...(canonicalLanguage ? { canonicalLanguage } : {}),
          ...(screenshot ? { screenshot } : {}),
          aiEnrichment: scrape.metadata.aiEnrichment ?? null,
          aiEnrichmentDetail: scrape.metadata.aiEnrichmentDetail ?? null,
        }
      : null,
  };
}
