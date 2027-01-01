import { templatesCopy } from "~/config/copy-templates";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_TYPES,
  type TemplateCategory,
  type TemplateType,
} from "~/features/templates/types/template";

/** One label map for the catalog tabs, the filter and the item metadata. */
const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  saas: templatesCopy.categories.saas,
  portfolio: templatesCopy.categories.portfolio,
  ecommerce: templatesCopy.categories.ecommerce,
  editorial: templatesCopy.categories.editorial,
  agency: templatesCopy.categories.agency,
};

export const TYPE_LABELS: Record<TemplateType, string> = {
  design_md: templatesCopy.types.design_md,
  html: templatesCopy.types.html,
};

export function templateCategoryLabel(category: TemplateCategory): string {
  return CATEGORY_LABELS[category];
}

/** Type tabs in the approved order; the first type is the default view. */
export const TEMPLATE_TYPE_OPTIONS: ReadonlyArray<{ value: TemplateType; label: string }> =
  TEMPLATE_TYPES.map((type) => ({ value: type, label: TYPE_LABELS[type] }));

/** Filter options in the approved browsing order, `All categories` first. */
export const TEMPLATE_CATEGORY_OPTIONS: ReadonlyArray<{
  value: TemplateCategory | "all";
  label: string;
}> = [
  { value: "all", label: templatesCopy.categories.all },
  ...TEMPLATE_CATEGORIES.map((category) => ({
    value: category,
    label: CATEGORY_LABELS[category],
  })),
];
