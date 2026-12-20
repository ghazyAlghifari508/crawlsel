import type { ScrapeMode } from "./status";

/**
 * Parameter presentation for the workspace advanced panel. Every range, default
 * and option comes from the authoritative Zod request schemas in request.ts, so
 * the UI can never drift from what the server accepts.
 */

export type NumericParameterKey = "maxPages" | "maxDepth" | "waitMs";

export type ToggleParameterKey =
  | "mainContentOnly"
  | "followSubdomains"
  | "includeLinks"
  | "includeImages"
  | "includeIframes"
  | "measureResolution"
  | "classifyType";

type SelectParameterKey = "viewport" | "theme" | "depth" | "focus" | "codeReference";

export interface NumericParameterSpec {
  key: NumericParameterKey;
  label: string;
  unit: string;
  helper: string;
  min: number;
  max: number;
  /** Display→internal multiplier, e.g. seconds shown but milliseconds stored. */
  scale?: number;
}

export interface ToggleParameterSpec {
  key: ToggleParameterKey;
  label: string;
  helper: string;
}

interface SelectOption {
  value: string;
  label: string;
}

interface SelectParameterSpec {
  key: SelectParameterKey;
  label: string;
  helper: string;
  options: ReadonlyArray<SelectOption>;
}

export interface AdvancedParameterGroup {
  key: string;
  title: string;
  description: string;
  numbers: ReadonlyArray<NumericParameterSpec>;
  toggles: ReadonlyArray<ToggleParameterSpec>;
  selects: ReadonlyArray<SelectParameterSpec>;
}

function fieldBounds<T extends { safeParse(value: unknown): { success: boolean } }>(
  schema: T,
  fallback: { min: number; max: number },
): { min: number; max: number } {
  // Probe the schema's accepted integer range instead of restating limits in
  // the UI: a rejected neighbour marks each bound.
  if (!schema.safeParse(fallback.min).success) return { min: 0, max: fallback.max };
  let min = fallback.min;
  let max = fallback.max;
  while (min > 0 && schema.safeParse(min - 1).success) min -= 1;
  while (schema.safeParse(max + 1).success && max < 1_000_000) max += 1;
  return { min, max };
}

export interface ParameterSchemas {
  maxPages: { safeParse(value: unknown): { success: boolean } };
  maxDepth: { safeParse(value: unknown): { success: boolean } };
  waitMs: { safeParse(value: unknown): { success: boolean } };
}

/**
 * Builds the per-mode parameter groups from injected schemas. Keeping the
 * schemas as input (rather than importing them) lets tests pass doubles and
 * keeps components free of schema definitions.
 */
export function createAdvancedParameterGroups(
  schemas: ParameterSchemas,
  options: {
    maxDesignViews: number;
    crawlDefaults: {
      maxPages: number;
      maxDepth: number;
    };
  },
): Record<ScrapeMode, AdvancedParameterGroup[]> {
  const pages = fieldBounds(schemas.maxPages, { min: 1, max: 50 });
  const depth = fieldBounds(schemas.maxDepth, { min: 0, max: 5 });
  const wait = fieldBounds(schemas.waitMs, { min: 0, max: 10_000 });

  const crawl: AdvancedParameterGroup = {
    key: "scope",
    title: "Crawl scope",
    description: "Bound how far the crawl explores before it stops.",
    numbers: [
      {
        key: "maxPages",
        label: "Maximum pages",
        unit: "pages",
        helper: `Includes the starting page. Default ${options.crawlDefaults.maxPages}.`,
        ...pages,
      },
      {
        key: "maxDepth",
        label: "Link depth",
        unit: "levels",
        helper: `How many links away from the start page the crawl follows. Default ${options.crawlDefaults.maxDepth}.`,
        ...depth,
      },
    ],
    toggles: [
      {
        key: "mainContentOnly",
        label: "Main content only",
        helper: "Skip navigation, sidebars and footers when extracting page text.",
      },
      {
        key: "followSubdomains",
        label: "Follow subdomains",
        helper: "Allow the crawl to visit subdomains of the same site.",
      },
      {
        key: "includeLinks",
        label: "Record links",
        helper: "Store the links discovered on each page.",
      },
      {
        key: "includeImages",
        label: "Record images",
        helper: "Store the images discovered on each page.",
      },
    ],
    selects: [],
  };

  const design: AdvancedParameterGroup = {
    key: "design",
    title: "Design analysis scope",
    description: `Each requested view is captured in turn, up to ${options.maxDesignViews} viewport/theme combinations. More views and detailed depth take longer.`,
    numbers: [],
    toggles: [],
    selects: [
      {
        key: "viewport",
        label: "Viewports",
        helper: "Desktop, mobile, or both for the same URL.",
        options: [
          { value: "desktop", label: "Desktop" },
          { value: "mobile", label: "Mobile" },
          { value: "both", label: "Desktop + Mobile" },
        ],
      },
      {
        key: "theme",
        label: "Theme",
        helper:
          "Sets the browser color preference, not the site's own theme switch. Site theme support may vary.",
        options: [
          { value: "auto", label: "Automatic" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
          { value: "both", label: "Light + Dark" },
        ],
      },
      {
        key: "depth",
        label: "Analysis depth",
        helper: "Detailed doubles the element, DOM scan, font and CSS variable sample limits.",
        options: [
          { value: "standard", label: "Standard" },
          { value: "detailed", label: "Detailed" },
        ],
      },
      {
        key: "focus",
        label: "Analysis focus",
        helper: "Full guidance, visual tokens without component analysis, or observed components.",
        options: [
          { value: "complete", label: "Complete" },
          { value: "visual-tokens", label: "Visual tokens" },
          { value: "components", label: "Components" },
        ],
      },
      {
        key: "codeReference",
        label: "Code reference format",
        helper: "Format of the code examples in the downloaded DESIGN.md.",
        options: [
          { value: "css", label: "CSS" },
          { value: "tailwind-v4", label: "Tailwind v4" },
          { value: "both", label: "CSS + Tailwind v4" },
        ],
      },
    ],
  };

  const html: AdvancedParameterGroup = {
    key: "capture",
    title: "Page capture",
    description: "Control how the page is captured before it is saved.",
    numbers: [
      {
        key: "waitMs",
        label: "Extra wait",
        unit: "seconds",
        helper: `Use when content appears shortly after load. Maximum ${wait.max / 1000} seconds.`,
        min: wait.min / 1000,
        max: wait.max / 1000,
        scale: 1000,
      },
    ],
    toggles: [
      {
        key: "includeIframes",
        label: "Include embedded content",
        helper: "Inline same-site iframe content such as forms or embedded sections.",
      },
    ],
    selects: [],
  };

  const images: AdvancedParameterGroup = {
    key: "images",
    title: "Image analysis",
    description: "Choose how thoroughly each image is inspected.",
    numbers: [
      {
        key: "waitMs",
        label: "Extra wait",
        unit: "seconds",
        helper: `Use when content appears shortly after load. Maximum ${wait.max / 1000} seconds.`,
        min: wait.min / 1000,
        max: wait.max / 1000,
        scale: 1000,
      },
    ],
    toggles: [
      {
        key: "measureResolution",
        label: "Measure original size",
        helper: "Record image width and height so matching assets are easier to pick.",
      },
      {
        key: "classifyType",
        label: "Classify icons and logos",
        helper: "Separate icons and logos using the information available on the page.",
      },
    ],
    selects: [],
  };

  return { design: [design], crawl: [crawl], html: [html], images: [images] };
}

export const URL_FILTER_SPEC = {
  key: "urlRegex",
  label: "URL filter (optional)",
  helper: "Regex pattern limiting which URLs are processed. The starting page is always processed.",
} as const;

export interface ParameterIssue {
  key: string;
  message: string;
}

/** Empty or NaN is a mid-edit state: report it instead of coercing it to a value. */
function validateNumericParameter(spec: NumericParameterSpec, raw: number): ParameterIssue | null {
  if (!Number.isFinite(raw)) {
    return { key: spec.key, message: `${spec.label} must be a number.` };
  }
  if (!Number.isInteger(raw)) {
    return { key: spec.key, message: `${spec.label} must be a whole number.` };
  }
  if (raw < spec.min || raw > spec.max) {
    return {
      key: spec.key,
      message: `${spec.label} must be between ${spec.min} and ${spec.max} ${spec.unit}.`,
    };
  }
  return null;
}

export function toDisplayValue(spec: NumericParameterSpec, internalValue: number): number {
  if (!Number.isFinite(internalValue)) return internalValue;
  return spec.scale ? Math.round(internalValue / spec.scale) : internalValue;
}

export function fromDisplayValue(spec: NumericParameterSpec, displayValue: number): number {
  if (!Number.isFinite(displayValue)) return displayValue;
  return spec.scale ? Math.round(displayValue * spec.scale) : displayValue;
}

export interface AnySettings {
  [key: string]: unknown;
}

export function readNumericSetting(settings: AnySettings, key: NumericParameterKey): number {
  const value = settings[key];
  return typeof value === "number" ? value : Number.NaN;
}

export function readToggleSetting(settings: AnySettings, key: ToggleParameterKey): boolean {
  return settings[key] === true;
}

export function validateParameterGroup(
  group: AdvancedParameterGroup,
  settings: AnySettings,
): ParameterIssue[] {
  return group.numbers.flatMap((spec) => {
    const display = toDisplayValue(spec, readNumericSetting(settings, spec.key));
    const issue = validateNumericParameter(spec, display);
    return issue ? [issue] : [];
  });
}

/**
 * The design view matrix is capped by the capture engine: two viewports times
 * two theme schemes is the maximum. The UI mirrors that and the server rejects
 * anything larger.
 */
function designViewCount(viewport: string, theme: string): number {
  const viewports = viewport === "both" ? 2 : 1;
  const themes = theme === "both" ? 2 : 1;
  return viewports * themes;
}

export function designViewIssue(
  viewport: string,
  theme: string,
  maxViews: number,
): ParameterIssue | null {
  const count = designViewCount(viewport, theme);
  if (count <= maxViews) return null;
  return {
    key: "viewport",
    message: `This combination needs ${count} views; at most ${maxViews} are allowed.`,
  };
}
