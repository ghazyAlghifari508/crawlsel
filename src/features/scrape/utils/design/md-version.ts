// Document version helpers shared by the renderer, validator, inspector and
// archived-document fallback parser.

export const LEGACY_DESIGN_MD_VERSION = 1;

export function designMdVersionOf(document: string): number {
  const match = document.match(/^Document model version (\d+)\./m);
  return match?.[1] ? Number(match[1]) : LEGACY_DESIGN_MD_VERSION;
}

export function isCurrentModelDocument(document: string, modelVersion: number): boolean {
  return designMdVersionOf(document) >= modelVersion;
}

/**
 * Normalizes typographic punctuation and legacy heading variants before an
 * archived document is parsed. It never changes measured values.
 */
export function normalizeDesign(text: string): string {
  return text
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/^## Tokens\s*-\s*Colors$/gim, "## Tokens - Colors")
    .replace(/^## Tokens\s*-\s*Typography$/gim, "## Tokens - Typography")
    .replace(/^## Tokens\s*-\s*Spacing & Shapes$/gim, "## Tokens - Spacing & Shapes")
    .replace(/^## Limitations & Confidence(?: Notes)?$/gim, "## Limitations & Confidence Notes")
    .replace(/^### .*Component Prompts?.*$/gim, "### Example Component Prompts");
}
