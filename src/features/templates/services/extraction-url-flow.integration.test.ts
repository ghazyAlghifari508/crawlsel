import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  creditOperations,
  scrapeArtifacts,
  scrapes,
  templateCreationIntents,
  templates,
} from "~/db/schema";
import { ensureUserBillingInitialized } from "~/features/billing/services/periods";
import { writeArtifact } from "~/features/scrape/services/artifacts/service";
import { handleStartTemplateExtractionRequest } from "~/features/templates/services/creation-http";
import { getTemplateCreationIntentDetail } from "~/features/templates/services/creation-queries";
import {
  processTemplateCreationForScrape,
  reconcileTemplateCreationIntents,
} from "~/features/templates/services/creation-worker";
import {
  ingestTemplateCreationIntent,
  retryTemplateIngestionIntent,
  startTemplateExtraction,
} from "~/features/templates/services/extraction-ingestion";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import { RICH_EXTRACTION_HTML } from "~/features/templates/tests/extraction-fixtures";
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

describe("TPL-07 extract from URL, worker completion, and recovery", () => {
  it("blocks SSRF URLs, reserves credits, and completes durably without duplicate drafts", async () => {
    const adminEnv = { ADMIN_EMAILS: harness.admin.email };
    const realDeps = { ...harness.deps, validators: PUBLICATION_VALIDATORS };

    await expect(
      handleStartTemplateExtractionRequest(
        new Request("http://localhost:3000/extract", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            type: "html",
            url: "http://127.0.0.1/admin",
            rightsConfirmed: true,
            idempotencyKey: idem("ssrf"),
          }),
        }),
        harness.viewAs(harness.admin),
      ),
    ).resolves.toMatchObject({ status: 400 });

    const key = idem("url-ext");
    const started = await startTemplateExtraction(harness.db, harness.admin, {
      type: "html",
      url: "https://example.org/from-url",
      settings: { waitMs: 0, includeIframes: false },
      rightsConfirmed: true,
      idempotencyKey: key,
    });
    expect(started.status).toBe("awaiting_extraction");
    expect(started.scrapeId).toBeTruthy();

    const replay = await startTemplateExtraction(harness.db, harness.admin, {
      type: "html",
      url: "https://example.org/from-url",
      settings: { waitMs: 0, includeIframes: false },
      rightsConfirmed: true,
      idempotencyKey: key,
    });
    expect(replay.id).toBe(started.id);
    expect(replay.scrapeId).toBe(started.scrapeId);

    const [op] = await harness.db
      .select()
      .from(creditOperations)
      .where(
        and(
          eq(creditOperations.scrapeId, started.scrapeId as string),
          eq(creditOperations.userId, harness.adminUser.id),
        ),
      );
    expect(op?.reservedCredits).toBe(2);

    await writeArtifact(harness.db, harness.store, {
      userId: harness.adminUser.id,
      scrapeId: started.scrapeId as string,
      kind: "html",
      contentType: "text/html",
      body: utf8(RICH_EXTRACTION_HTML),
    });
    await harness.db
      .update(scrapes)
      .set({ status: "completed", title: "Extracted Site" })
      .where(eq(scrapes.id, started.scrapeId as string));

    await Promise.all([
      processTemplateCreationForScrape(realDeps, started.scrapeId as string, adminEnv),
      reconcileTemplateCreationIntents(realDeps, adminEnv),
    ]);

    const finished = await getTemplateCreationIntentDetail(harness.db, harness.admin, started.id);
    expect(finished.status).toBe("completed");
    expect(finished.templateId).toBeTruthy();
    harness.track(finished.templateId as string);

    const linkedDrafts = await harness.db
      .select({ id: templates.id })
      .from(templates)
      .where(eq(templates.sourceScrapeId, started.scrapeId as string));
    expect(linkedDrafts).toHaveLength(1);

    const again = await ingestTemplateCreationIntent(realDeps, started.id, harness.admin);
    expect(again.templateId).toBe(finished.templateId);
  });

  it("recovers from ingestion failure without rerunning extraction or charging credits", async () => {
    const [scrape] = await harness.db
      .insert(scrapes)
      .values({
        userId: harness.adminUser.id,
        sourceUrl: "https://example.org/recover",
        domain: "example.org",
        title: "Recoverable Ingestion",
        mode: "html",
        status: "completed",
        metadata: { finalUrl: "https://example.org/recover" },
      })
      .returning();
    if (!scrape) throw new Error("Failed to seed scrape");

    const artifact = await writeArtifact(harness.db, harness.store, {
      userId: harness.adminUser.id,
      scrapeId: scrape.id,
      kind: "html",
      contentType: "text/html",
      body: utf8(RICH_EXTRACTION_HTML),
    });

    const [artRow] = await harness.db
      .select({ storageKey: scrapeArtifacts.storageKey })
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.id, artifact.id));
    await harness.store.delete(artRow?.storageKey as string);

    const [intent] = await harness.db
      .insert(templateCreationIntents)
      .values({
        createdBy: harness.adminUser.id,
        source: "extract",
        templateType: "html",
        sourceUrl: scrape.sourceUrl,
        sourceHostname: scrape.domain,
        scrapeId: scrape.id,
        status: "ready_to_ingest",
        rightsConfirmed: true,
        rightsConfirmedAt: new Date(),
        idempotencyKey: idem("recover"),
      })
      .returning();

    const realDeps = { ...harness.deps, validators: PUBLICATION_VALIDATORS };
    const failed = await ingestTemplateCreationIntent(
      realDeps,
      intent?.id as string,
      harness.admin,
    );
    expect(failed.status).toBe("ingestion_failed");
    expect(failed.templateId).toBeNull();

    await harness.store.put({
      key: artRow?.storageKey as string,
      body: utf8(RICH_EXTRACTION_HTML),
      contentType: "text/html",
    });
    const opsBefore = await harness.db
      .select()
      .from(creditOperations)
      .where(eq(creditOperations.userId, harness.adminUser.id));

    const retried = await retryTemplateIngestionIntent(
      realDeps,
      harness.admin,
      intent?.id as string,
    );
    expect(retried.status).toBe("completed");
    expect(retried.templateId).toBeTruthy();
    harness.track(retried.templateId as string);

    const opsAfter = await harness.db
      .select()
      .from(creditOperations)
      .where(eq(creditOperations.userId, harness.adminUser.id));
    expect(opsAfter.length).toBe(opsBefore.length);
  });
});
