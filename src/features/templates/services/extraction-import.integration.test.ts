import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { creditOperations, scrapes, templateCreationIntents, templates } from "~/db/schema";
import { ensureUserBillingInitialized } from "~/features/billing/services/periods";
import { writeArtifact } from "~/features/scrape/services/artifacts/service";
import { saveScrapeDocument } from "~/features/scrape/services/documents";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { buildFixtureModel } from "~/features/scrape/tests/design-fixture";
import {
  PUBLIC_DESIGN_DOCUMENT_VERSION,
  renderPublicDesignMd,
} from "~/features/scrape/utils/design/public-document";
import { listCatalog } from "~/features/templates/services/catalog";
import {
  handleGetCreationIntentRequest,
  handleGetTemplateCreationMetaRequest,
  handleImportFromExtractionRequest,
  handleListActiveCreationsRequest,
  handleListEligibleExtractionsRequest,
  handlePreviewEligibleExtractionRequest,
  handleRetryExtractionIntentRequest,
  handleRetryIngestionIntentRequest,
  handleStartTemplateExtractionRequest,
} from "~/features/templates/services/creation-http";
import { getTemplateDetail } from "~/features/templates/services/detail";
import {
  listEligibleExtractions,
  previewEligibleExtraction,
} from "~/features/templates/services/extraction-eligibility";
import { createTemplateFromExtraction } from "~/features/templates/services/extraction-ingestion";
import { handleTemplatePreviewRequest } from "~/features/templates/services/html-preview-http";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import {
  RICH_CANONICAL_LANGUAGE,
  RICH_EXTRACTION_HTML,
  RICH_EXTRACTION_PREVIEW,
  VALID_EXTRACTION_JPEG,
} from "~/features/templates/tests/extraction-fixtures";
import {
  createTemplateHarness,
  type TemplateHarness,
} from "~/features/templates/tests/template-harness";

let harness: TemplateHarness;
const utf8 = (s: string) => new TextEncoder().encode(s);
const idem = (prefix: string) => `${prefix}-${randomUUID()}`;

beforeAll(async () => {
  harness = await createTemplateHarness();
  await ensureUserBillingInitialized(harness.db, harness.adminUser.id);
});

afterAll(async () => {
  await harness.db
    .delete(templateCreationIntents)
    .where(eq(templateCreationIntents.createdBy, harness.adminUser.id));
  await harness.dispose();
});

async function seedScrape(userId: string, overrides: Partial<typeof scrapes.$inferInsert> = {}) {
  const [row] = await harness.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: "https://example.org/demo",
      domain: "example.org",
      title: "Example Fixture",
      mode: "html",
      status: "completed",
      metadata: { finalUrl: "https://example.org/demo" },
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("Failed to seed scrape");
  return row;
}

describe("TPL-07 authorized extraction import", () => {
  it("enforces admin authorization on every TPL-07 HTTP endpoint", async () => {
    const jsonPost = (body: unknown) =>
      new Request("http://localhost:3000/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    for (const [viewer, expectedStatus] of [
      [harness.guest, 401],
      [harness.member, 403],
    ] as const) {
      const deps = harness.viewAs(viewer);
      const responses = await Promise.all([
        handleListEligibleExtractionsRequest(new Request("http://localhost:3000/test"), deps),
        handlePreviewEligibleExtractionRequest("s1", deps),
        handleGetTemplateCreationMetaRequest(deps),
        handleImportFromExtractionRequest(
          jsonPost({ scrapeId: "s1", rightsConfirmed: true, idempotencyKey: idem("imp") }),
          deps,
        ),
        handleStartTemplateExtractionRequest(
          jsonPost({
            type: "html",
            url: "https://example.org",
            rightsConfirmed: true,
            idempotencyKey: idem("ext"),
          }),
          deps,
        ),
        handleListActiveCreationsRequest(deps),
        handleGetCreationIntentRequest("i1", deps),
        handleRetryIngestionIntentRequest("i1", deps),
        handleRetryExtractionIntentRequest("i1", deps),
      ]);
      expect(responses.map((r) => r.status)).toEqual(Array(9).fill(expectedStatus));
    }
  });

  it("isolates private user extractions and filters ineligible records", async () => {
    const foreign = await seedScrape(harness.memberUser.id, { title: "Private Member Site" });
    await writeArtifact(harness.db, harness.store, {
      userId: harness.memberUser.id,
      scrapeId: foreign.id,
      kind: "html",
      contentType: "text/html",
      body: utf8(RICH_EXTRACTION_HTML),
    });

    await seedScrape(harness.adminUser.id, { mode: "crawl", title: "Crawl Excluded" });
    await seedScrape(harness.adminUser.id, { mode: "images", title: "Images Excluded" });
    await seedScrape(harness.adminUser.id, {
      mode: "html",
      status: "failed",
      title: "Failed Excluded",
    });
    const missingArtifact = await seedScrape(harness.adminUser.id, {
      mode: "html",
      title: "Missing HTML Artifact",
    });

    const listed = await listEligibleExtractions(harness.db, harness.admin, {
      type: "all",
      page: 1,
      pageSize: 25,
    });
    expect(listed.items.some((i) => i.id === foreign.id)).toBe(false);
    expect(listed.items.some((i) => i.websiteName === "Crawl Excluded")).toBe(false);
    expect(listed.items.some((i) => i.websiteName === "Images Excluded")).toBe(false);
    expect(listed.items.some((i) => i.websiteName === "Failed Excluded")).toBe(false);

    const missingEntry = listed.items.find((i) => i.id === missingArtifact.id);
    expect(missingEntry?.eligible).toBe(false);
    expect(missingEntry?.ineligibleReason).toContain("missing");

    await expect(
      previewEligibleExtraction(harness.deps, harness.admin, foreign.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createTemplateFromExtraction(harness.deps, harness.admin, {
        scrapeId: foreign.id,
        rightsConfirmed: true,
        idempotencyKey: idem("foreign"),
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("imports HTML extraction independently, copies bytes, and charges zero credits", async () => {
    const scrape = await seedScrape(harness.adminUser.id, {
      title: "Independent HTML Fixture",
      sourceUrl: "https://example.org/landing",
      metadata: { finalUrl: "https://example.org/landing" },
    });
    await writeArtifact(harness.db, harness.store, {
      userId: harness.adminUser.id,
      scrapeId: scrape.id,
      kind: "html",
      contentType: "text/html",
      body: utf8(RICH_EXTRACTION_HTML),
    });
    await writeArtifact(harness.db, harness.store, {
      userId: harness.adminUser.id,
      scrapeId: scrape.id,
      kind: "preview_html",
      contentType: "text/html",
      body: utf8(RICH_EXTRACTION_PREVIEW),
    });
    await writeArtifact(harness.db, harness.store, {
      userId: harness.adminUser.id,
      scrapeId: scrape.id,
      kind: "screenshot",
      contentType: "image/jpeg",
      body: new Uint8Array(VALID_EXTRACTION_JPEG),
    });

    const opsBefore = await harness.db
      .select()
      .from(creditOperations)
      .where(eq(creditOperations.userId, harness.adminUser.id));

    const key = idem("html-imp");
    const realDeps = { ...harness.deps, validators: PUBLICATION_VALIDATORS };
    const intent = await createTemplateFromExtraction(realDeps, harness.admin, {
      scrapeId: scrape.id,
      rightsConfirmed: true,
      idempotencyKey: key,
    });
    expect(intent.status).toBe("completed");
    harness.track(intent.templateId as string);

    const replay = await createTemplateFromExtraction(realDeps, harness.admin, {
      scrapeId: scrape.id,
      rightsConfirmed: true,
      idempotencyKey: key,
    });
    expect(replay.id).toBe(intent.id);
    expect(replay.templateId).toBe(intent.templateId);

    const opsAfter = await harness.db
      .select()
      .from(creditOperations)
      .where(eq(creditOperations.userId, harness.adminUser.id));
    expect(opsAfter.length).toBe(opsBefore.length);

    const secondIntent = await createTemplateFromExtraction(realDeps, harness.admin, {
      scrapeId: scrape.id,
      rightsConfirmed: true,
      idempotencyKey: idem("html-imp-2"),
    });
    expect(secondIntent.templateId).not.toBe(intent.templateId);
    harness.track(secondIntent.templateId as string);

    const [draft] = await harness.db
      .select()
      .from(templates)
      .where(eq(templates.id, intent.templateId as string));
    expect(draft?.status).toBe("draft");
    expect(draft?.redistribution).toBe("unverified");
    expect(draft?.licenseId).toBeNull();
    expect(draft?.category).toBeNull();
    expect(draft?.originalUrl).toBe("https://example.org/landing");

    const catalog = await listCatalog(harness.db, { page: 1, pageSize: 48 });
    expect(catalog.items.some((i) => i.id === draft?.id)).toBe(false);
    await expect(
      getTemplateDetail(realDeps, harness.member, draft?.slug as string),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await deleteScrapeHistoryEntry(harness.db, harness.store, harness.adminUser.id, scrape.id);
    const detail = await getTemplateDetail(realDeps, harness.admin, draft?.slug as string);
    expect(detail.source?.content).toBe(RICH_EXTRACTION_HTML);
    expect(detail.thumbnail).toBeTruthy();

    const previewRes = await handleTemplatePreviewRequest(
      draft?.slug as string,
      new Request("http://localhost:3000/preview"),
      { ...realDeps, resolveViewer: async () => harness.admin },
    );
    expect(previewRes.status).toBe(200);
    expect(await previewRes.text()).toContain("Hello Preview");
  });

  it("imports DESIGN.md extraction preserving canonical intelligence and hiding diagnostics", async () => {
    const scrape = await seedScrape(harness.adminUser.id, {
      mode: "design",
      title: "Canonical Design Fixture",
      metadata: {
        finalUrl: "https://example.org/design",
        aiEnrichment: "unavailable",
        aiEnrichmentDetail: "Deterministic fallback",
      },
    });
    const model = {
      ...buildFixtureModel(),
      title: "Canonical Design Fixture",
      language: RICH_CANONICAL_LANGUAGE,
    };
    const canonicalMd = renderPublicDesignMd(model);
    await saveScrapeDocument(harness.db, {
      scrapeId: scrape.id,
      userId: harness.adminUser.id,
      designMd: canonicalMd,
      modelVersion: PUBLIC_DESIGN_DOCUMENT_VERSION,
      designLanguage: RICH_CANONICAL_LANGUAGE,
    });

    const realDeps = { ...harness.deps, validators: PUBLICATION_VALIDATORS };
    const intent = await createTemplateFromExtraction(realDeps, harness.admin, {
      scrapeId: scrape.id,
      rightsConfirmed: true,
      idempotencyKey: idem("design-imp"),
    });
    expect(intent.status).toBe("completed");
    harness.track(intent.templateId as string);

    const [draft] = await harness.db
      .select()
      .from(templates)
      .where(eq(templates.id, intent.templateId as string));
    const detail = await getTemplateDetail(realDeps, harness.admin, draft?.slug as string);
    expect(detail.source?.content).toBe(canonicalMd);
    if (detail.type === "design_md" && detail.designData?.schemaVersion === 2) {
      expect(detail.designData.layout?.length).toBeGreaterThan(0);
      expect(detail.designData.motion?.tokens.length).toBeGreaterThan(0);
      expect(detail.designData.responsive?.guidance?.length).toBeGreaterThan(0);
      expect(detail.designData.artDirection?.iconography.length).toBeGreaterThan(0);
      expect(detail.designData.artDirection?.imagery.length).toBeGreaterThan(0);
      expect(detail.designData.components?.[0]?.description).toContain("Primary action button");
      expect("parsing" in detail.designData).toBe(false);
      expect("review" in detail.designData).toBe(false);
    } else {
      throw new Error("Expected schemaVersion 2 design data");
    }
  });
});
