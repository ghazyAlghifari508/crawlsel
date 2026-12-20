import type {
  DesignTokenModel,
  ModelComponentCharacteristic,
  ModelComponentTreatment,
} from "~/features/scrape/types/design-model";
import { escapeCell, heading } from "./md-markdown";
import type { RenderDesignMdOptions } from "./md-render";

// Components are rendered from the normalized component specification, never
// from raw computed CSS. Measured values carry a semantic label, identical
// measurements are stated once, and nothing the capture did not measure is
// asserted.
interface ComponentBlock {
  name: string;
  purpose?: string;
  shared: ModelComponentCharacteristic[];
  treatments: ModelComponentTreatment[];
  description: string;
  evidence: string;
  guidance: string[];
}

function characteristicLines(characteristics: ModelComponentCharacteristic[]): string[] {
  return characteristics.map((entry) => `- ${escapeCell(`${entry.label}: ${entry.value}`)}`);
}

// Components, rules, surfaces, elevation, imagery and layout (sections 7-12).

// In a combined document the same component is measured in every capture. It is
// summarized once as a base style plus the values that actually change, instead
export function renderComponentSections(
  lines: string[],
  model: DesignTokenModel,
  options: RenderDesignMdOptions,
): void {
  const focus = model.settings?.focus ?? "complete";

  // --- 7. Components -------------------------------------------------------
  // Observed patterns are always rendered when justified by evidence; AI
  // patterns enrich them when synthesis succeeded.
  const observedComponents: ComponentBlock[] = (model.observedComponents ?? []).map(
    (component) => ({
      name: component.name,
      purpose: component.purpose,
      shared: component.sharedCharacteristics,
      treatments: component.treatments ?? [],
      description: component.description,
      evidence: `Measured on ${component.frequency} ${component.roles.join(", ")} element${component.frequency === 1 ? "" : "s"}; ${component.treatmentCount} distinct measured treatment${component.treatmentCount === 1 ? "" : "s"}. Role inferred from DOM.`,
      guidance: component.guidance,
    }),
  );
  const aiComponents: ComponentBlock[] = (options.componentPatterns ?? []).map((component) => ({
    name: `${component.name} (AI inference)`,
    shared: [],
    treatments: [],
    description: component.description,
    evidence: component.evidence,
    guidance: [],
  }));
  const mergedComponents = [...observedComponents, ...aiComponents];
  // The same measured caveat and the same handoff rule apply to every measured
  // component, so they are stated once for the section instead of repeated
  // under each one.
  const observedGuidance = observedComponents.map((component) => component.guidance);
  const commonGuidance = (observedGuidance[0] ?? []).filter((line) =>
    observedGuidance.every((list) => list.includes(line)),
  );
  const observedDescriptions = observedComponents.map((component) => component.description);
  const commonDescription =
    observedDescriptions.length > 1 &&
    observedDescriptions.every((description) => description === observedDescriptions[0])
      ? observedDescriptions[0]
      : undefined;
  if (focus !== "visual-tokens" && mergedComponents.length) {
    lines.push("", heading(2, "Component Specifications"), "");
    if (commonDescription)
      for (const line of commonDescription.split("\n").filter(Boolean))
        lines.push(escapeCell(line), "");
    if (commonGuidance.length && observedComponents.length > 1) {
      lines.push("**Applies to every measured component:**");
      for (const rule of commonGuidance) lines.push(`- ${escapeCell(rule)}`);
      lines.push("");
    }
    for (const component of mergedComponents) {
      lines.push(heading(3, escapeCell(component.name)), "");
      if (component.purpose) lines.push(`**Purpose:** ${escapeCell(component.purpose)}`, "");

      // Base style (shared characteristics)
      if (component.shared.length) {
        lines.push("**Base style**");
        lines.push(...characteristicLines(component.shared), "");
      }

      // Variants / Treatments as differences
      if (component.treatments.length > 1) {
        for (const treatment of component.treatments) {
          lines.push(
            `**${escapeCell(treatment.label)}** (${treatment.samples} measured sample${treatment.samples === 1 ? "" : "s"}):`,
          );
          if (treatment.characteristics.length) {
            lines.push(...characteristicLines(treatment.characteristics));
          } else {
            lines.push("- Matches base style");
          }
          lines.push("");
        }
      }

      if (component.description !== commonDescription)
        for (const line of component.description.split("\n").filter(Boolean))
          lines.push(escapeCell(line), "");

      lines.push(`**Evidence:** ${escapeCell(component.evidence)}`);
      const ownGuidance = component.guidance.filter((line) => !commonGuidance.includes(line));
      if (ownGuidance.length) {
        lines.push("", "**Notes**");
        for (const rule of ownGuidance) lines.push(`- ${escapeCell(rule)}`);
      } else if (!commonGuidance.length) {
        lines.push(
          "",
          "**Notes**",
          "- Map this treatment only to matching components and the cited capture scope.",
        );
      }
      lines.push("");
    }
  }

  // --- Do's & Don'ts -------------------------------------------------------
  const { dos, donts } = model.guidelines;
  if (dos.length || donts.length) {
    lines.push("", heading(2, "Do's & Don'ts"));
    // Evidence stays attached to its rule but inline: the rule and its
    // measured basis read as one instruction instead of two blocks.
    const ruleLine = (rule: { rule: string; evidence: string }) =>
      `- ${escapeCell(rule.rule)} _(evidence: ${escapeCell(rule.evidence)})_`;
    if (dos.length) {
      lines.push("", heading(3, "DO"));
      for (const rule of dos) lines.push(ruleLine(rule));
    }
    if (donts.length) {
      lines.push("", heading(3, "DON'T"));
      for (const rule of donts) lines.push(ruleLine(rule));
    }
  }

  // --- Imagery, iconography and layout share the component section ---------
  // They are only rendered when the component family is in scope, and the
  // parent heading is emitted once when the components themselves were absent.
  const imagery = focus === "visual-tokens" ? [] : (options.imageryNotes ?? []);
  const layout = focus === "visual-tokens" ? [] : (options.layoutPrinciples ?? []);
  if (imagery.length || layout.length) {
    if (!mergedComponents.length) lines.push("", heading(2, "Component Specifications"));
    if (imagery.length) {
      lines.push("", heading(3, "Imagery & Iconography"));
      for (const note of imagery) lines.push("", escapeCell(note));
    }
    if (layout.length) {
      lines.push("", heading(3, "Layout"));
      for (const principle of layout) lines.push(`- ${escapeCell(principle)}`);
    }
  }
}
