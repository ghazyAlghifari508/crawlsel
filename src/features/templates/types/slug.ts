import { TEMPLATE_LIMITS } from "./template";

/** Derives a safe initial slug from a template name without exceeding schema limits. */
export function slugifyTemplateName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, TEMPLATE_LIMITS.slugChars)
    .replace(/-+$/g, "");
}
