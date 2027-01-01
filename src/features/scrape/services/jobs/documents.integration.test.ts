import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeDocuments, scrapes } from "~/db/schema";
import { saveScrapeDocument } from "~/features/scrape/services/documents";
import { claimScrapeJob } from "~/features/scrape/services/jobs/claim";
import { createScrapeJob } from "~/features/scrape/services/jobs/create";
import type { ScrapeJobClaim } from "~/features/scrape/services/jobs/lease";
import { buildFixtureModel } from "~/features/scrape/tests/design-fixture";
import { createQueueTestFixture, htmlRequest } from "~/features/scrape/tests/queue-fixture";
import {
  PUBLIC_DESIGN_DOCUMENT_VERSION,
  renderPublicDesignMd,
} from "~/features/scrape/utils/design/public-document";

const { connection, owner } = createQueueTestFixture();

describe("versioned design documents", () => {
  it("appends versioned design documents under ownership and claim fences", async () => {
    const userId = await owner();
    const other = await owner();
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const first = await saveScrapeDocument(connection.db, {
      scrapeId: job.id,
      userId,
      designMd: "# First",
      modelVersion: 1,
    });
    const second = await saveScrapeDocument(connection.db, {
      scrapeId: job.id,
      userId,
      designMd: "# Second",
      modelVersion: 1,
    });
    expect([first.version, second.version]).toEqual([1, 2]);
    const rows = await connection.db
      .select()
      .from(scrapeDocuments)
      .where(eq(scrapeDocuments.scrapeId, job.id));
    expect(rows).toHaveLength(2);
    await expect(
      saveScrapeDocument(connection.db, {
        scrapeId: job.id,
        userId: other,
        designMd: "# Hijack",
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
    await expect(
      saveScrapeDocument(connection.db, { scrapeId: job.id, userId, designMd: "   " }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const claim = await claimScrapeJob(connection.db);
    if (!claim) throw new Error("Expected claim");
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!row) throw new Error("Expected row");
    const staleClaim: ScrapeJobClaim = { ...claim, token: "stale-token" };
    await expect(
      saveScrapeDocument(connection.db, {
        scrapeId: job.id,
        userId,
        designMd: "# Stale",
        claim: staleClaim,
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED", failureReason: "lease-lost" });
  });
  it("rejects a mismatched public document and keeps the prior revision intact", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const model = buildFixtureModel();
    const language = model.language;
    if (!language) throw new Error("Missing canonical language");
    const designMd = renderPublicDesignMd(model);
    const input = {
      scrapeId: job.id,
      userId,
      modelVersion: PUBLIC_DESIGN_DOCUMENT_VERSION,
      designLanguage: language,
    };
    const original = await saveScrapeDocument(connection.db, { ...input, designMd });
    await expect(
      saveScrapeDocument(connection.db, {
        ...input,
        designMd: designMd.replace(/(--color-[\w-]+): [^;]+;/, "$1: #123456;"),
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
    const rows = await connection.db
      .select()
      .from(scrapeDocuments)
      .where(eq(scrapeDocuments.scrapeId, job.id));
    expect(rows).toEqual([original]);
    expect(rows[0]?.designMd).toBe(designMd);
    expect(rows[0]?.designLanguage).toEqual(language);
  });
});
