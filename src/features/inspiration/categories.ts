import { inspirationCopy } from "~/config/copy-inspiration";
import { INSPIRATION_CATEGORIES, type InspirationCategory } from "./types";

/** One label map for the gallery metadata, the filter and the detail page. */
const LABELS: Record<InspirationCategory, string> = {
  saas: inspirationCopy.categories.saas,
  portfolio: inspirationCopy.categories.portfolio,
  ecommerce: inspirationCopy.categories.ecommerce,
  editorial: inspirationCopy.categories.editorial,
  agency: inspirationCopy.categories.agency,
};

export function inspirationCategoryLabel(category: InspirationCategory): string {
  return LABELS[category];
}

/** Filter options in the approved browsing order, `All` first. */
export const INSPIRATION_FILTER_OPTIONS: ReadonlyArray<{
  value: InspirationCategory | "all";
  label: string;
}> = [
  { value: "all", label: inspirationCopy.categories.all },
  ...INSPIRATION_CATEGORIES.map((category) => ({
    value: category,
    label: LABELS[category],
  })),
];
