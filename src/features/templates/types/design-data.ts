import { z } from "zod";
import { safeHttpUrl } from "~/lib/safe-url";
import { type PublicTemplateDesignDataV2, templateDesignDataV2Schema } from "./design-data-v2";

/**
 * Storage contract for structured design data (the `design_data` artifact).
 * Preserves v1 compatibility while TPL-03 produces rich v2 documents.
 * Every design section is optional: unauthored values stay absent.
 */

const label = z.string().trim().min(1).max(80);
const value = z.string().trim().min(1).max(200);
const note = z.string().trim().min(1).max(2_000);
const webUrl = z
  .string()
  .max(2_000)
  .refine((raw) => safeHttpUrl(raw) !== null, "Only http(s) URLs are allowed.");

const token = z.strictObject({ name: label, value, role: label.optional() });

const font = z.strictObject({
  family: label,
  role: label.optional(),
  fallback: value.optional(),
  weights: z.array(label).max(20).optional(),
  source: value.optional(),
  license: value.optional(),
});

const typeStep = z.strictObject({
  name: label,
  fontSize: value,
  fontFamily: label.optional(),
  fontWeight: label.optional(),
  lineHeight: value.optional(),
  letterSpacing: value.optional(),
});

export const templateDesignDataV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  visualDirection: z
    .strictObject({ summary: note, keywords: z.array(label).max(20).optional() })
    .optional(),
  colors: z.array(token).max(200).optional(),
  typography: z
    .strictObject({ fonts: z.array(font).max(20), scale: z.array(typeStep).max(40) })
    .optional(),
  spacing: z.array(token).max(100).optional(),
  radius: z.array(token).max(50).optional(),
  components: z
    .array(
      z.strictObject({
        name: label,
        description: note.optional(),
        styles: z.record(label, value).optional(),
      }),
    )
    .max(100)
    .optional(),
  guidelines: z
    .array(z.strictObject({ kind: z.enum(["do", "dont", "note"]), text: note }))
    .max(100)
    .optional(),
  provenance: z.strictObject({
    origin: z.enum(["authored", "parsed", "extraction"]),
    sourceUrl: webUrl.optional(),
    capturedAt: z.iso.datetime().optional(),
    notes: note.optional(),
  }),
  parsing: z.strictObject({
    parserVersion: label.nullable(),
    validatedAt: z.iso.datetime().nullable(),
    warnings: z.array(note).max(100),
  }),
});

export const templateDesignDataSchema = z.discriminatedUnion("schemaVersion", [
  templateDesignDataV1Schema,
  templateDesignDataV2Schema,
]);

export type TemplateDesignDataV1 = z.infer<typeof templateDesignDataV1Schema>;
export type TemplateDesignData = z.infer<typeof templateDesignDataSchema>;
export type PublicTemplateDesignData = TemplateDesignDataV1 | PublicTemplateDesignDataV2;
export type { PublicTemplateDesignDataV2, TemplateDesignDataV2 } from "./design-data-v2";
