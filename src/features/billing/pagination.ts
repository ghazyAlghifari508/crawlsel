import { z } from "zod";

export const BILLING_PAGE_SIZE = 10;
export const billingPageRequestSchema = z.object({
  page: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
  pageSize: z.number().int().min(1).max(50).default(BILLING_PAGE_SIZE),
});

export const CREDIT_ACTIVITY_FILTERS = [
  "all",
  "extractions",
  "allocations",
  "adjustments",
] as const;
export const creditActivityFilterSchema = z.enum(CREDIT_ACTIVITY_FILTERS);
export type CreditActivityFilter = z.infer<typeof creditActivityFilterSchema>;

export const creditActivityPageRequestSchema = billingPageRequestSchema.extend({
  filter: creditActivityFilterSchema.default("all"),
});
export type CreditActivityPageRequest = z.infer<typeof creditActivityPageRequestSchema>;

export type BillingPageRequest = z.infer<typeof billingPageRequestSchema>;

export interface BillingPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export function billingPageBounds(total: number, request: BillingPageRequest) {
  const pageCount = Math.ceil(total / request.pageSize);
  const page = Math.min(request.page, Math.max(1, pageCount));
  return {
    total,
    page,
    pageSize: request.pageSize,
    pageCount,
    offset: (page - 1) * request.pageSize,
  };
}

export type BillingPageResult<T> =
  { kind: "ready"; data: BillingPage<T> } | { kind: "error" } | { kind: "unauthenticated" };

export function billingOrderSearch(search: Record<string, unknown>): { order?: string } {
  const order = z.string().trim().min(1).max(128).safeParse(search.order);
  return order.success ? { order: order.data } : {};
}
