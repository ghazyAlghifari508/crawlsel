import { z } from "zod";
import { safeHttpUrl } from "~/lib/safe-url";

/**
 * Storage contract for structured design data (the `design_data` artifact).
 * TPL-03 produces it from DESIGN.md. Every design section is optional: a value
 * that was not authored or parsed stays absent, never invented.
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

export const templateDesignDataSchema = z.strictObject({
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

export type TemplateDesignData = z.infer<typeof templateDesignDataSchema>;
