import type { DesignTokenModel } from "~/features/scrape/types/design-model";

// Claim validation for the AI synthesis step.
//
// A citation only proves that a model entry exists. It does not prove that the
// claim made next to it is what the measurement supports. The checks here
// refuse claim shapes that cause fidelity failures:
//
//   1. A rule that names a value the measurement contradicts, for example
//      "all buttons use 12px radius" while the buttons were measured at 8px.
//   2. A rule that generalises a scoped measurement into a universal one, for
//      example "at every viewport, including hover".
//   3. A light or dark appearance the canvas was not measured to have.
//
// A sentence that denies or qualifies a claim ("hover states were not
// measured") is a correct limitation, not an unsupported claim.

// A measurement that was never taken. Any rule that names one of these is
// claiming a state or a scope the capture cannot support.
const UNMEASURED_SCOPE =
  /\b(?:every|all|each|any)\s+(?:viewport|viewports|breakpoint|breakpoints|screen|screens|device|devices|state|states)\b|\bat\s+every\s+(?:viewport|breakpoint|screen|size)\b|\bincluding\s+hover\b|\b(?:hover|focus|active|disabled|loading|pressed)\s+(?:state|states|style|styles)\b|\bresponsive\s+(?:behaviou?r|layout|rule|rules)\b/gi;

const COMPONENT_CLAIM =
  /\b(?:(all|every|each)\s+)?(buttons?|ctas?|inputs?|cards?|nav(?:igation)?|links?|badges?|chips?)\b[^.\n]{0,40}?(?:(\d+(?:\.\d+)?(?:px|rem|em|%))\s+(radius|padding|margin|gap)\b|(radius|padding|margin|gap)\s*(?:of|:|is|uses?)?\s*(\d+(?:\.\d+)?(?:px|rem|em|%)))/gi;

const APPEARANCE_CLAIM = /\b(light|dark)[\s-]+(?:theme|mode|appearance|colou?r scheme)\b/gi;

const NEGATION_BEFORE =
  /\b(?:not|no|never|without|avoid|cannot|neither|nor|don[’']?t|do not|can[’']?t|unverified|unmeasured|unknown)\b/i;
const NEGATION_AFTER =
  /\b(?:unverified|unmeasured|unknown|(?:not|never)\s+(?:been\s+)?(?:measured|captured|verified|established|observed|recorded|tested))\b/i;

// The measured values of one component class.
function classValues(model: DesignTokenModel, className: string, property: string): Set<string> {
  const role = CLASS_ROLES[className];
  if (!role) return new Set();
  const values = new Set<string>();
  const tokens =
    property === "radius"
      ? model.radii
      : model.spacing.filter((token) => token.property === property);
  for (const token of tokens) if (token.roles.includes(role)) values.add(token.value.toLowerCase());
  return values;
}

// The component classes a rule can name, mapped to the measured role.
const CLASS_ROLES: Record<string, string> = {
  button: "cta",
  buttons: "cta",
  cta: "cta",
  ctas: "cta",
  input: "input",
  inputs: "input",
  card: "card",
  cards: "card",
  navigation: "nav",
  nav: "nav",
  link: "a",
  links: "a",
  badge: "badge",
  badges: "badge",
  chip: "badge",
  chips: "badge",
};

function denied(sentence: string, index: number): boolean {
  return (
    NEGATION_BEFORE.test(sentence.slice(0, index)) || NEGATION_AFTER.test(sentence.slice(index))
  );
}

/** Returns one message per claim the measured model does not support. */
export function findUnsupportedClaims(
  text: string,
  model: DesignTokenModel,
  recommendation = false,
): string[] {
  const issues: string[] = [];
  for (const sentence of text.split(/(?<=[.!?;])\s+/)) {
    // implementationGuidance is explicitly a recommendations field. An
    // imperative can reuse observed evidence while recommending new states.
    // A factual clause asserting what the source does still needs proof.
    const targetAdaptation =
      recommendation &&
      /^(?:For (?:the|a|your) (?:target|new) (?:application|project|product),?\s+)?(?:add|adapt|build|choose|consider|create|define|design|ensure|give|implement|include|introduce|keep|maintain|make|offer|plan|provide|reserve|respect|specify|support|treat|use|allow)\b/i.test(
        sentence,
      );
    const assertsSourceState =
      /\b(?:source|reference|captured page|observed site|website)\b[^.;]{0,60}\b(?:has|have|uses|shows|exhibits|includes|contains|supports|provides|implements|features|demonstrates)\b/i.test(
        sentence,
      ) ||
      /\b(?:states?|behaviou?r|styles?)\s+(?:is|are|was|were)\s+(?:measured|captured|observed|verified|recorded)\b/i.test(
        sentence,
      );

    for (const match of sentence.matchAll(UNMEASURED_SCOPE))
      if ((!targetAdaptation || assertsSourceState) && !denied(sentence, match.index))
        issues.push(`Claim "${match[0]}" generalises beyond the measured states and viewports.`);
    for (const match of sentence.matchAll(APPEARANCE_CLAIM))
      if (
        (!targetAdaptation || assertsSourceState) &&
        (match[1] ?? "").toLowerCase() !== model.theme &&
        !denied(sentence, match.index)
      )
        issues.push(
          `Claim "${match[0]}" contradicts the measured appearance, which is ${model.theme}.`,
        );
    for (const match of sentence.matchAll(COMPONENT_CLAIM)) {
      if (denied(sentence, match.index)) continue;
      if (
        targetAdaptation &&
        /^For (?:the|a|your) (?:target|new) (?:application|project|product),/i.test(sentence)
      )
        continue;
      const className = (match[2] ?? "").toLowerCase();
      const value = (match[3] ?? match[6] ?? "").toLowerCase();
      const property = (match[4] ?? match[5] ?? "").toLowerCase();
      const values = classValues(model, className, property);
      if (!values.size) {
        issues.push(
          `Claim binds ${className} ${property} to ${value} without a measured component value.`,
        );
        continue;
      }
      // A scoped claim may name one side of a measured shorthand ("12px" of
      // "0px 12px"); a universal claim needs the single measured value.
      const supported = match[1]
        ? values.size === 1 && values.has(value)
        : [...values].some((measured) => measured.split(/\s+/).includes(value));
      if (supported) continue;
      issues.push(
        `Claim binds ${className} ${property} to ${value}, contrary to the measured component values.`,
      );
    }
  }
  return issues;
}
