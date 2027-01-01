import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { scrapeDocuments, scrapes } from "~/db/schema";
import { retryDesignSynthesis } from "~/features/scrape/services/design/enrichment-retry";
import {
  type GeneratedDesignMd,
  generateDesignMd,
  prepareDesignModel,
} from "~/features/scrape/services/design/generate";
import { saveScrapeDocument } from "~/features/scrape/services/documents";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import { createQueueTestFixture } from "~/features/scrape/tests/queue-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import { DESIGN_ENRICHMENT_LEASE_MS } from "~/features/scrape/types/limits";
import { renderDesignMd } from "~/features/scrape/utils/design/md-render";

const { connection, owner } = createQueueTestFixture();
const MODEL = buildFixtureModel();
const BASE_DOCUMENT = renderDesignMd(MODEL, { enrichmentUnavailable: true });

async function createCompletedDesignJob(input: {
  userId: string;
  metadata?: Record<string, unknown>;
  evidence?: ValidatedVisualEvidence | undefined;
  mode?: "design" | "html";
  status?: "completed" | "failed";
}): Promise<{ id: string; userId: string }> {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId: input.userId,
      sourceUrl: "https://acme.example/pricing",
      domain: "acme.example",
      title: "Acme",
      mode: input.mode ?? "design",
      status: input.status ?? "completed",
      jobAttempts: 1,
      request: {
        url: "https://acme.example/pricing",
        mode: "design",
        settings: {
          viewport: "desktop",
          theme: "auto",
          depth: "standard",
          focus: "complete",
          codeReference: "both",
        },
      },
      metadata: {
        mode: input.mode ?? "design",
        stage: input.status ?? "completed",
        progress: input.status === "failed" ? 0 : 100,
        ...(input.evidence === undefined ? {} : { visualEvidence: input.evidence }),
        aiEnrichment: "unavailable",
        aiEnrichmentDetail: "AI enrichment is not configured.",
        ...input.metadata,
      },
    })
    .returning();
  if (!row) throw new Error("Expected scrape row");
  const model = input.evidence?.version === 2 ? prepareDesignModel(input.evidence) : MODEL;
  await saveScrapeDocument(connection.db, {
    scrapeId: row.id,
    userId: input.userId,
    designMd: model.language
      ? renderDesignMd(model, { enrichmentUnavailable: true })
      : BASE_DOCUMENT,
    modelVersion: 2,
    designLanguage: model.language,
  });
  return { id: row.id, userId: input.userId };
}

function generated(
  document: string,
  enrichment: GeneratedDesignMd["enrichment"],
): GeneratedDesignMd {
  return { document, enrichment, model: MODEL };
}

async function readState(scrapeId: string) {
  const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, scrapeId));
  if (!row) throw new Error("Expected scrape");
  const documents = await connection.db
    .select()
    .from(scrapeDocuments)
    .where(eq(scrapeDocuments.scrapeId, scrapeId));
  return { row, documents };
}

describe("AI-only enrichment retry", () => {
  it("replays stored evidence, appends a new document version and enforces ownership", async () => {
    const userId = await owner();
    const stranger = await owner();
    const job = await createCompletedDesignJob({ userId, evidence: FIXTURE });
    const enriched = `${BASE_DOCUMENT}\n\n## Visual Identity\n\nAI narrative.\n`;
    const calls: Array<{ evidence: unknown; scrapeId: string }> = [];
    const result = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate: async (input) => {
        calls.push({ evidence: input.evidence, scrapeId: input.scrape.id });
        return generated(enriched, { status: "applied" });
      },
    });
    expect(result.status).toBe("applied");
    expect(result.document?.version).toBe(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.scrapeId).toBe(job.id);
    expect(calls[0]?.evidence).toMatchObject({ sourceUrl: FIXTURE.sourceUrl });

    const { row, documents } = await readState(job.id);
    expect(row.metadata).toMatchObject({
      aiEnrichment: "applied",
      aiEnrichmentAttempts: 1,
      aiEnrichmentState: "idle",
      designDocumentVersion: 2,
      designModelVersion: 2,
    });
    expect(row.metadata.aiEnrichmentDetail).toBeUndefined();
    expect(row.metadata.aiEnrichmentCause).toBeUndefined();
    expect(row.metadata.aiEnrichmentToken).toBeUndefined();
    expect(row.metadata.aiEnrichmentLeaseExpiresAt).toBeUndefined();
    expect(documents).toHaveLength(2);
    const latest = documents.find((document) => document.version === 2);
    expect(latest?.designMd).toBe(enriched);
    expect(latest?.modelVersion).toBe(2);

    const strangerGenerate = vi.fn(async () => generated(enriched, { status: "applied" }));
    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: job.id,
        userId: stranger,
        generate: strangerGenerate,
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    expect(strangerGenerate).not.toHaveBeenCalled();

    const replay = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate: strangerGenerate,
    });
    expect(replay.status).toBe("replay");
    expect(replay.document?.version).toBe(2);
    expect(strangerGenerate).not.toHaveBeenCalled();
  });

  it("preserves and publishes canonical models with their respective document revisions", async () => {
    const userId = await owner();
    const evidence: ValidatedVisualEvidence = {
      ...FIXTURE,
      version: 2,
      elements: FIXTURE.elements.map((element, index) => ({
        ...element,
        context: { nodeId: index + 1, tag: "div", x: 0, y: 0, states: {} },
      })),
    };
    const job = await createCompletedDesignJob({ userId, evidence });
    const before = (await readState(job.id)).documents[0];
    expect(before?.designLanguage?.views).toHaveLength(1);
    const failed = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate: async ({ evidence }) =>
        generateDesignMd(evidence, {
          aiConfig: { configured: false, reason: "missing-model", baseUrl: null, model: "" },
        }),
    });
    expect(failed.status).toBe("unavailable");
    expect((await readState(job.id)).documents).toEqual([before]);
    const applied = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate: async ({ evidence }) =>
        generateDesignMd(evidence, {
          aiConfig: {
            configured: true,
            baseUrl: "http://localhost/v1",
            apiKey: "fixture",
            model: "fixture",
          },
          chat: async () => ({
            finishReason: "stop",
            text: JSON.stringify({
              essence: "A coherent visual system.",
              overview: "Use a clear hierarchy.",
              identityNarrative: "Pair text styles with deliberate spacing.",
              componentPatterns: [],
              layoutPrinciples: [],
              implementationGuidance: [],
              limitations: [],
            }),
          }),
        }),
    });
    expect(applied.status).toBe("applied");
    const state = await readState(job.id);
    expect(state.documents).toHaveLength(2);
    expect(state.documents.find((document) => document.version === 1)).toEqual(before);
    expect(
      state.documents.find((document) => document.version === 2)?.designLanguage?.views[0]
        ?.interpretation?.identity,
    ).toBe("Pair text styles with deliberate spacing.");
    expect(state.row.metadata.designDocumentVersion).toBe(2);
  });

  it("preserves the last valid document on unavailable output and persists failure details", async () => {
    const userId = await owner();
    const job = await createCompletedDesignJob({ userId, evidence: FIXTURE });
    const unavailable = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate: async () =>
        generated(BASE_DOCUMENT, {
          status: "unavailable",
          cause: "timeout",
          detail: "AI synthesis exceeded the time limit.",
        }),
    });
    expect(unavailable.status).toBe("unavailable");
    expect(unavailable.document?.version).toBe(1);
    let state = await readState(job.id);
    expect(state.documents).toHaveLength(1);
    expect(state.documents[0]?.designMd).toBe(BASE_DOCUMENT);
    expect(state.row.metadata).toMatchObject({
      aiEnrichment: "unavailable",
      aiEnrichmentDetail: "AI synthesis exceeded the time limit.",
      aiEnrichmentCause: "timeout",
      aiEnrichmentAttempts: 1,
      aiEnrichmentState: "idle",
    });

    const thrown = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate: async () => {
        throw new Error("unexpected provider explosion secret");
      },
    });
    expect(thrown.status).toBe("unavailable");
    state = await readState(job.id);
    expect(state.documents).toHaveLength(1);
    expect(state.row.metadata.aiEnrichmentAttempts).toBe(2);
    expect(state.row.metadata.aiEnrichmentCause).toBe("provider");
    expect(JSON.stringify(state.row.metadata)).not.toContain("secret");

    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: job.id,
        userId,
        generate: async () => generated(BASE_DOCUMENT, { status: "applied" }),
      }),
    ).rejects.toMatchObject({ code: "RETRY_EXHAUSTED" });
  });

  it("refuses missing evidence, invalid evidence and non-completed jobs without leaving a claim", async () => {
    const userId = await owner();
    const missing = await createCompletedDesignJob({
      userId,
      evidence: undefined,
      metadata: { visualEvidence: undefined },
    });
    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: missing.id,
        userId,
        generate: async () => generated(BASE_DOCUMENT, { status: "applied" }),
      }),
    ).rejects.toMatchObject({ code: "NO_ANALYZABLE_CONTENT" });
    expect((await readState(missing.id)).row.metadata.aiEnrichmentState).toBeUndefined();

    const invalidEvidence = { ...structuredClone(FIXTURE), elements: [] };
    const invalid = await createCompletedDesignJob({
      userId,
      evidence: invalidEvidence,
    });
    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: invalid.id,
        userId,
        generate: async () => generated(BASE_DOCUMENT, { status: "applied" }),
      }),
    ).rejects.toMatchObject({ code: "CAPTURE_FAILED" });
    const invalidState = await readState(invalid.id);
    expect(invalidState.row.metadata.aiEnrichmentState).not.toBe("running");
    expect(invalidState.row.metadata.aiEnrichmentToken).toBeUndefined();

    const failedJob = await createCompletedDesignJob({
      userId,
      evidence: FIXTURE,
      status: "failed",
    });
    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: failedJob.id,
        userId,
        generate: async () => generated(BASE_DOCUMENT, { status: "applied" }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    const htmlJob = await createCompletedDesignJob({
      userId,
      evidence: FIXTURE,
      mode: "html",
    });
    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: htmlJob.id,
        userId,
        generate: async () => generated(BASE_DOCUMENT, { status: "applied" }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("keeps the previous document and frees the claim when persistence fails", async () => {
    const userId = await owner();
    const job = await createCompletedDesignJob({ userId, evidence: FIXTURE });
    await expect(
      retryDesignSynthesis(connection.db, {
        scrapeId: job.id,
        userId,
        generate: async () => generated("x".repeat(2_000_001), { status: "applied" }),
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
    const state = await readState(job.id);
    expect(state.documents).toHaveLength(1);
    expect(state.documents[0]?.designMd).toBe(BASE_DOCUMENT);
    expect(state.row.metadata.aiEnrichment).toBe("unavailable");
    expect(state.row.metadata.aiEnrichmentState).toBe("idle");
    expect(state.row.metadata.aiEnrichmentToken).toBeUndefined();
  });

  it("prevents concurrent duplicate attempts across calls", async () => {
    const userId = await owner();
    const job = await createCompletedDesignJob({ userId, evidence: FIXTURE });
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let calls = 0;
    const generate = async () => {
      calls += 1;
      started.resolve();
      await release.promise;
      return generated(`${BASE_DOCUMENT}\n\nAI applied.`, { status: "applied" });
    };
    const first = retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate,
    });
    await started.promise;
    const duplicate = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      generate,
    });
    expect(duplicate.status).toBe("in-progress");
    expect(calls).toBe(1);
    release.resolve();
    const finished = await first;
    expect(finished.status).toBe("applied");
    expect(calls).toBe(1);
    const state = await readState(job.id);
    expect(state.documents).toHaveLength(2);
    expect(state.row.metadata.aiEnrichment).toBe("applied");
    expect(state.row.metadata.aiEnrichmentAttempts).toBe(1);
  });

  it("fences a stale attempt so it cannot overwrite a newer enrichment result", async () => {
    const userId = await owner();
    const job = await createCompletedDesignJob({ userId, evidence: FIXTURE });
    const t0 = new Date("2026-12-20T00:00:00.000Z");
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const stale = retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      now: t0,
      generate: async () => {
        started.resolve();
        await release.promise;
        return generated(`${BASE_DOCUMENT}\n\nSTALE DOCUMENT`, { status: "applied" });
      },
    });
    await started.promise;

    const newer = await retryDesignSynthesis(connection.db, {
      scrapeId: job.id,
      userId,
      now: new Date(t0.getTime() + DESIGN_ENRICHMENT_LEASE_MS + 1_000),
      generate: async () => generated(`${BASE_DOCUMENT}\n\nFRESH DOCUMENT`, { status: "applied" }),
    });
    expect(newer.status).toBe("applied");
    expect(newer.document?.version).toBe(2);

    release.resolve();
    const staleResult = await stale;
    expect(staleResult.status).toBe("in-progress");
    const state = await readState(job.id);
    expect(state.documents).toHaveLength(2);
    expect(state.documents.find((document) => document.version === 2)?.designMd).toContain(
      "FRESH DOCUMENT",
    );
    expect(state.documents.some((document) => document.designMd.includes("STALE"))).toBe(false);
    expect(state.row.metadata.aiEnrichment).toBe("applied");
    expect(state.row.metadata.aiEnrichmentAttempts).toBe(2);
    expect(state.row.metadata.aiEnrichmentState).toBe("idle");
  });
});
