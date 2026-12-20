import { z } from "zod";

const enrichedDocumentSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  modelVersion: z.number().int().nullable(),
  createdAt: z.string(),
});

/** Wire shape of POST /api/scrape/:id/enrich. */
export const enrichmentRetryResponseSchema = z.object({
  ok: z.literal(true),
  status: z.enum(["applied", "unavailable", "replay", "in-progress"]),
  document: enrichedDocumentSchema.nullable(),
});
