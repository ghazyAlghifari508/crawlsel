/**
 * Page numbers for a compact pager: first and last page, a window around the
 * current page, and an ellipsis for each gap. Shared by the catalog, billing
 * and admin pagers so every pager on the product numbers pages the same way.
 */
export type PaginationItem = number | "ellipsis-start" | "ellipsis-end";

export function buildPaginationItems(current: number, pageCount: number): PaginationItem[] {
  if (pageCount <= 5) {
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }
  const items: PaginationItem[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(pageCount - 1, current + 1);
  if (start > 2) items.push("ellipsis-start");
  for (let i = start; i <= end; i++) items.push(i);
  if (end < pageCount - 1) items.push("ellipsis-end");
  items.push(pageCount);
  return items;
}
