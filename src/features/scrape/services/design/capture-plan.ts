import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import {
  SCRAPE_DESKTOP_HEIGHT,
  SCRAPE_DESKTOP_WIDTH,
  SCRAPE_LIMITS,
  SCRAPE_MOBILE_VIEWPORT,
} from "~/features/scrape/types/limits";
import type { DesignSettings } from "~/features/scrape/types/request";
import { ExtractionError } from "~/lib/errors";

export interface DesignCaptureView {
  viewport: { width: number; height: number };
  colorScheme?: "light" | "dark";
  label: string;
}

const DESKTOP_VIEWPORT = { width: SCRAPE_DESKTOP_WIDTH, height: SCRAPE_DESKTOP_HEIGHT };
const MOBILE_VIEWPORT = { ...SCRAPE_MOBILE_VIEWPORT };

/**
 * Builds the bounded matrix of browser captures for one Generate DESIGN.md
 * request. Each viewport and color-scheme preference is captured independently;
 * the maximum remains the audited four-view contract.
 */
export function buildDesignCapturePlan(settings: DesignSettings): DesignCaptureView[] {
  const viewports =
    settings.viewport === "desktop"
      ? [DESKTOP_VIEWPORT]
      : settings.viewport === "mobile"
        ? [MOBILE_VIEWPORT]
        : [DESKTOP_VIEWPORT, MOBILE_VIEWPORT];
  const schemes: Array<"light" | "dark" | undefined> =
    settings.theme === "auto"
      ? [undefined]
      : settings.theme === "both"
        ? ["light", "dark"]
        : [settings.theme];
  const views = viewports.flatMap((viewport) =>
    schemes.map((colorScheme) => ({
      viewport,
      ...(colorScheme ? { colorScheme } : {}),
      label: `${viewport.width}x${viewport.height}, browser preference ${colorScheme ?? "auto"}`,
    })),
  );
  if (views.length === 0 || views.length > SCRAPE_LIMITS.designViews) {
    throw new ExtractionError(
      "INVALID_REQUEST",
      `At most ${SCRAPE_LIMITS.designViews} viewport/theme combinations are supported.`,
    );
  }
  return views;
}

const THEME_CAPTURE_LIMITATION =
  "Theme capture sets only the browser prefers-color-scheme preference. Site theme controls, cookies and stored preferences are not changed; a requested scheme does not prove site support.";

// Non-positional signature so sampling-order shifts between captures never
// report false style differences between light and dark preferences (RC-09).
function comparableStyles(view: ValidatedVisualEvidence): string {
  const entries = view.elements.map((element) => {
    const identity = `${element.role}|${element.elementId ?? ""}|${element.text.trim()}|${element.selector}`;
    const sortedProps = Object.entries(element.properties)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]) => `${name}:${value}`)
      .join(";");
    return `${identity}=>${sortedProps}`;
  });
  entries.sort();
  return JSON.stringify(entries);
}

/**
 * Combines independently captured views into the validated evidence passed to
 * the model builder. Each view keeps its own viewport, preference and
 * limitations; nothing is averaged across unrelated contexts.
 */
export function mergeDesignEvidence(
  views: ValidatedVisualEvidence[],
  settings: DesignSettings,
): ValidatedVisualEvidence {
  const first = views[0];
  if (!first) {
    throw new ExtractionError("CAPTURE_FAILED", "No viewport capture was produced.");
  }
  const additionalViews = views.slice(1).map((view) => {
    const { settings: _settings, additionalViews: _additional, ...plain } = view;
    return plain;
  });
  const limitations = [...first.limitations, THEME_CAPTURE_LIMITATION];
  const widths = [...new Set(views.map((view) => view.viewport.width))];
  for (const width of widths) {
    const pair = views.filter((view) => view.viewport.width === width);
    const light = pair.find((view) => view.colorScheme === "light");
    const dark = pair.find((view) => view.colorScheme === "dark");
    if (light && dark && comparableStyles(light) === comparableStyles(dark)) {
      limitations.push(
        `Sampled styles were unchanged between light and dark browser preferences at ${width}px; separate site themes could not be verified.`,
      );
    }
  }
  const { settings: _settings, additionalViews: _additional, ...plainFirst } = first;
  return {
    ...plainFirst,
    settings,
    limitations: [...new Set(limitations)],
    ...(additionalViews.length > 0 ? { additionalViews } : {}),
  };
}
