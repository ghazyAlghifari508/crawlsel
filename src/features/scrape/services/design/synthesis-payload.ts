import type { DesignTokenModel, ModelComponent } from "~/features/scrape/types/design-model";
import {
  DESIGN_SYNTHESIS_MAX_BORDERS,
  DESIGN_SYNTHESIS_MAX_COLORS,
  DESIGN_SYNTHESIS_MAX_OBSERVED_COMPONENTS,
  DESIGN_SYNTHESIS_MAX_RADII,
  DESIGN_SYNTHESIS_MAX_SPACING,
  DESIGN_SYNTHESIS_MAX_TYPOGRAPHY,
  DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS,
} from "~/features/scrape/types/limits";

// A compact, deterministic view of one capture's model. It carries values the
// synthesis may cite and nothing else: no selectors, page text or custom
// property names. Lengths are strings with units so the validator can use this
// exact payload as the measured vocabulary.

const px = (value: number): string => `${Math.round(value * 100) / 100}px`;

function componentEntry(component: ModelComponent) {
  const values = (entries: { label: string; value: string }[]) =>
    entries.map((entry) => `${entry.label}: ${entry.value}`);
  return {
    name: component.name,
    roles: component.roles,
    frequency: component.frequency,
    treatmentCount: component.treatmentCount,
    shared: values(component.sharedCharacteristics),
    treatments: (component.treatments ?? []).map((treatment) => ({
      samples: treatment.samples,
      width: px(treatment.width),
      height: px(treatment.height),
      family: treatment.properties["font-family"],
      values: values(treatment.characteristics),
    })),
  };
}

export function buildSynthesisPayload(model: DesignTokenModel): string {
  let truncated = false;
  const bounded = <T>(values: T[], max: number): T[] => {
    if (values.length <= max) return values.slice();
    truncated = true;
    return values.slice(0, max);
  };
  const colors = bounded(model.colors, DESIGN_SYNTHESIS_MAX_COLORS).map((color, index) => ({
    index,
    value: color.value,
    role: color.role,
    roleClass: color.roleClass,
    frequency: color.frequency,
    confidence: color.confidence,
    rationale: color.rationale,
    contexts: color.contexts,
    inSrgbGamut: color.representations?.[0]?.inSrgbGamut,
  }));
  const typography = bounded(model.typography, DESIGN_SYNTHESIS_MAX_TYPOGRAPHY).map(
    (entry, index) => ({
      index,
      role: entry.role,
      family: entry.fontFamily,
      size: entry.fontSize,
      weight: entry.fontWeight,
      lineHeight: entry.lineHeight,
      letterSpacing: entry.letterSpacing,
      fontStyle: entry.fontStyle,
      textTransform: entry.textTransform,
      frequency: entry.frequency,
      elementRoles: entry.elementRoles,
    }),
  );
  const typefaces = bounded(model.typefaces, DESIGN_SYNTHESIS_MAX_TYPOGRAPHY).map(
    (typeface, index) => ({
      index,
      family: typeface.family,
      stack: typeface.stack,
      roles: typeface.roles,
      weights: typeface.measuredWeights,
      sizes: typeface.measuredSizes,
      declaredFontLoaded: typeface.loadedEvidence,
      declaredFaces: typeface.declaredFaces,
    }),
  );
  const spacing = bounded(model.spacing, DESIGN_SYNTHESIS_MAX_SPACING).map((token, index) => ({
    index,
    purpose: token.purpose,
    property: token.property,
    value: token.value,
    frequency: token.frequency,
    roles: token.roles,
  }));
  const radii = bounded(model.radii, DESIGN_SYNTHESIS_MAX_RADII).map((token, index) => ({
    index,
    purpose: token.purpose,
    value: token.value,
    shape: token.shape,
    frequency: token.frequency,
    roles: token.roles,
  }));
  const borders = bounded(model.borders, DESIGN_SYNTHESIS_MAX_BORDERS).map(
    ({ width, style, color, frequency, roles }) => ({ width, style, color, frequency, roles }),
  );
  const components = bounded(
    model.observedComponents,
    DESIGN_SYNTHESIS_MAX_OBSERVED_COMPONENTS,
  ).map(componentEntry);
  const viewport = { width: px(model.viewport.width), height: px(model.viewport.height) };
  const payload = {
    analysisScope: [
      model.settings?.focus === "visual-tokens"
        ? "Analyze visual tokens only; return no componentPatterns."
        : model.settings?.focus === "components"
          ? "Analyze observed component treatments and their measured tokens only."
          : "Analyze visual tokens and observed components.",
      model.settings?.depth === "detailed" ? "Depth detailed." : "Depth standard.",
    ].join(" "),
    sourceUrl: model.sourceUrl,
    viewport,
    theme: model.theme,
    baseUnit: Number.isFinite(model.baseUnitPx) ? px(model.baseUnitPx) : null,
    payloadTruncated: truncated,
    colors,
    typography,
    typefaces,
    fontResources: bounded(model.fontResources ?? [], DESIGN_SYNTHESIS_MAX_TYPOGRAPHY),
    spacing,
    radii,
    borders,
    elevation: model.elevation.map(({ value, frequency, roles }) => ({ value, frequency, roles })),
    surfaces: model.surfaces.map(({ value, frequency, roles }) => ({ value, frequency, roles })),
    components,
    observations: model.observations ?? [],
    limitations: model.limitations.slice(),
  };
  let serialized = JSON.stringify(payload);
  // Entries are popped from the end, so the remaining indices stay valid.
  const trimmable = [
    payload.observations,
    payload.components,
    payload.elevation,
    payload.surfaces,
    payload.borders,
    payload.limitations,
    payload.spacing,
    payload.radii,
    payload.fontResources,
    payload.typefaces,
    payload.typography,
    payload.colors,
  ];
  for (const entries of trimmable) {
    while (serialized.length > DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS && entries.length) {
      entries.pop();
      payload.payloadTruncated = true;
      serialized = JSON.stringify(payload);
    }
  }
  if (serialized.length > DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS)
    throw new Error("Synthesis payload metadata exceeds the provider budget");
  return serialized;
}
