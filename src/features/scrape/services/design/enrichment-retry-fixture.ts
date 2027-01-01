import { eq } from "drizzle-orm";
import { scrapeDocuments, scrapes } from "~/db/schema";
import {
  type GeneratedDesignMd,
  prepareDesignModel,
} from "~/features/scrape/services/design/generate";
import { saveScrapeDocument } from "~/features/scrape/services/documents";
import { buildFixtureModel } from "~/features/scrape/tests/design-fixture";
import { createQueueTestFixture } from "~/features/scrape/tests/queue-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import { renderDesignMd } from "~/features/scrape/utils/design/md-render";

export const { connection, owner } = createQueueTestFixture();
const MODEL = buildFixtureModel();
export const BASE_DOCUMENT = renderDesignMd(MODEL, { enrichmentUnavailable: true });

export async function createCompletedDesignJob(input: {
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

export function generated(
  document: string,
  enrichment: GeneratedDesignMd["enrichment"],
): GeneratedDesignMd {
  return { document, documentModelVersion: 2, enrichment, model: MODEL };
}

export async function readState(scrapeId: string) {
  const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, scrapeId));
  if (!row) throw new Error("Expected scrape");
  const documents = await connection.db
    .select()
    .from(scrapeDocuments)
    .where(eq(scrapeDocuments.scrapeId, scrapeId));
  return { row, documents };
}
