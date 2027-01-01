import { z } from "zod";
import { TemplateError } from "~/features/templates/services/errors";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_TYPES,
  type TemplateCategory,
  type TemplateType,
} from "~/features/templates/types/template";

/**
 * Public catalog contract. Guests receive exactly these fields: no source, no
 * storage key, no draft and no administrative metadata.
 */

export interface CatalogThumbnail {
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
}

export interface CatalogTemplate {
  id: string;
  slug: string;
  type: TemplateType;
  name: string;
  shortDescription: string;
  category: TemplateCategory;
  tags: string[];
  thumbnail: CatalogThumbnail | null;
  favicon: { url: string } | null;
}

export interface CatalogPage {
  items: CatalogTemplate[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

const whole = (maximum: number) => z.coerce.number().int().min(1).max(maximum);

const catalogQuerySchema = z.strictObject({
  type: z.enum(TEMPLATE_TYPES).optional(),
  category: z.enum(TEMPLATE_CATEGORIES).optional(),
  q: z.string().trim().max(80).optional(),
  page: whole(1_000).default(1),
  pageSize: whole(48).default(24),
});

export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

/** Unknown and repeated parameters are refused rather than silently dropped. */
export function searchParamsRecord(params: URLSearchParams): Record<string, string> {
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) {
    throw new TemplateError("INVALID_REQUEST", "Each query parameter may appear only once.");
  }
  return Object.fromEntries(params);
}

/**
 * Validates a plain search record, so a server function accepts exactly what
 * the URL contract accepts. Unknown and malformed values are refused.
 */
export function parseCatalogQueryObject(raw: unknown): CatalogQuery {
  const parsed = catalogQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new TemplateError("INVALID_REQUEST", "The catalog query is not valid.");
  }
  const { q, ...query } = parsed.data;
  return q ? { ...query, q } : query;
}

export function parseCatalogQuery(params: URLSearchParams): CatalogQuery {
  return parseCatalogQueryObject(searchParamsRecord(params));
}
