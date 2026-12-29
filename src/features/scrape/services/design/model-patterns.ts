import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";

export type ObservationCategory =
  "Layout and composition" | "Surfaces and effects" | "Iconography and imagery" | "Declared motion";

export interface DesignObservation {
  category: ObservationCategory;
  role: string;
  property: string;
  value: string;
  samples: number;
}

const LAYOUT_ROLES = new Set([
  "canvas",
  "header",
  "nav",
  "main",
  "section",
  "article",
  "aside",
  "footer",
]);
const ASSET_ROLES = new Set(["img", "svg"]);
const OBSERVATION_LIMIT = 24;

// Keep repeated property/context combinations and meaningful semantic samples.
// Raw measurements remain in capture evidence, including incidental dimensions.
export function collectDesignObservations(elements: VisualElementEvidence[]): DesignObservation[] {
  const observations = new Map<string, DesignObservation>();
  function add(category: ObservationCategory, role: string, property: string, value: string) {
    if (!value || /url\s*\(|[<>{};]/i.test(value)) return;
    const key = JSON.stringify([category, role, property, value]);
    const existing = observations.get(key);
    if (existing) existing.samples += 1;
    else observations.set(key, { category, role, property, value, samples: 1 });
  }
  for (const element of elements) {
    const { role, properties, width, height } = element;
    const measured = (category: ObservationCategory, keys: string[], ignored: string[]) => {
      for (const key of keys) {
        const value = properties[key];
        if (value && !ignored.includes(value)) add(category, role, key, value);
      }
    };
    if (LAYOUT_ROLES.has(role)) {
      add("Layout and composition", role, "sample width", `${width}px`);
      measured(
        "Layout and composition",
        ["display", "max-width", "grid-template-columns", "padding", "margin", "gap", "text-align"],
        ["none", "normal", "auto", "0px"],
      );
      if (properties.display?.includes("flex"))
        measured("Layout and composition", ["flex-direction"], []);
      if (/(flex|grid)/.test(properties.display ?? ""))
        measured("Layout and composition", ["justify-content", "align-items"], ["normal"]);
    }
    if (ASSET_ROLES.has(role)) {
      add("Iconography and imagery", role, "sample dimensions", `${width}px × ${height}px`);
      measured(
        "Iconography and imagery",
        ["object-fit", "aspect-ratio", "border-radius", "fill", "stroke", "stroke-width"],
        ["none", "normal", "auto"],
      );
    }
    measured("Surfaces and effects", ["opacity", "backdrop-filter", "text-shadow"], ["none", "1"]);
    const hasTransition = properties["transition-duration"]
      ?.split(",")
      .some((value) => Number.parseFloat(value) > 0);
    if (hasTransition)
      measured(
        "Declared motion",
        ["transition-property", "transition-duration", "transition-timing-function"],
        ["none"],
      );
    if (properties["animation-name"] && properties["animation-name"] !== "none")
      measured("Declared motion", ["animation-duration", "animation-timing-function"], ["none"]);
    measured("Declared motion", ["transform"], ["none"]);
  }
  const categories: ObservationCategory[] = [
    "Layout and composition",
    "Surfaces and effects",
    "Iconography and imagery",
    "Declared motion",
  ];
  return categories.flatMap((category) =>
    [...observations.values()]
      .filter(
        (entry) => entry.category === category && (entry.role !== "element" || entry.samples > 1),
      )
      .sort((a, b) => b.samples - a.samples)
      .slice(0, OBSERVATION_LIMIT),
  );
}
