import { lexer, parse } from "css-tree";
import type { DesignLanguage, ScopedDesignLanguage } from "~/features/scrape/types/design-language";
import { isValidCssColor } from "./md-css";
import { classifyTypeRole, parsePx } from "./normalize-typography";

export interface ImplementationToken {
  name: string;
  value: string;
  property: string;
  role: string;
  reference?: string;
  theme: boolean;
}

const unsafeCss = /[{};<>]|`|\/\*|\b(?:url|image-set|expression|var|env)\s*\(/i;

export function safeCssValue(property: string, value: string): boolean {
  if (
    !/^[a-z][a-z0-9-]*$/.test(property) ||
    !value.trim() ||
    unsafeCss.test(value) ||
    [...value].some((character) => character.charCodeAt(0) < 32)
  )
    return false;
  if (["color", "background-color", "border-color", "fill", "stroke"].includes(property))
    return isValidCssColor(value) || (["fill", "stroke"].includes(property) && value === "none");
  try {
    const ast = parse(value, { context: "value" });
    return lexer.matchProperty(property, ast).matched !== null;
  } catch {
    return false;
  }
}

export function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "style"
  );
}

export function designContextName(view: ScopedDesignLanguage, index: number): string {
  return `${view.viewport.width}px wide${view.appearance ? ` · ${view.appearance}` : ""} (${index + 1})`;
}

export function semanticColorRole(
  view: ScopedDesignLanguage,
  alias: ScopedDesignLanguage["aliases"][number],
): string {
  const interpreted = view.interpretation?.semanticBindings?.find(
    (binding) => binding.alias === alias.id,
  )?.role;
  if (!interpreted || interpreted === alias.role) return alias.role;
  if (interpreted === "surface" || interpreted === "accent") return `${interpreted}-${alias.role}`;
  return interpreted;
}

export function clampedShapeRadius(value: string, shape?: string): boolean {
  return Boolean(shape && shape !== "exact" && /\d(?:\.\d+)?e\+\d+px/i.test(value));
}

export function typeRole(style: ScopedDesignLanguage["typography"][number]): string {
  const role = classifyTypeRole(
    parsePx(style.properties["font-size"] ?? ""),
    style.roles,
    style.properties["font-family"] ?? "",
  );
  return role === "Unknown" ? `${style.roles[0] ?? "content"} text` : role;
}

export function buildImplementationTokens(view: ScopedDesignLanguage) {
  const tokens: ImplementationToken[] = [];
  const paintNames = new Map<string, string>();
  const colorNames = new Map<string, string>();
  const typeNames = new Map<string, string>();
  const names = new Set<string>();
  const add = (
    prefix: string,
    label: string,
    property: string,
    value: string,
    theme: boolean,
    reference?: string,
  ) => {
    if (!safeCssValue(property, value)) return undefined;
    const base = `--${prefix}-${slug(label)}`;
    const same = tokens.find(
      (token) => token.name === base && token.value === value && token.reference === reference,
    );
    if (same) return same.name;
    let name = base;
    for (let index = 2; names.has(name); index++) name = `${base}-${index}`;
    names.add(name);
    tokens.push({ name, role: label, property, value, theme, ...(reference ? { reference } : {}) });
    return name;
  };

  for (const paint of view.paints) {
    const name = add("color", `palette-${paint.roles[0] ?? "color"}`, "color", paint.value, true);
    if (name) paintNames.set(paint.id, name);
  }
  for (const alias of view.aliases) {
    const paint = view.paints.find((entry) => entry.id === alias.paint);
    const reference = paintNames.get(alias.paint);
    if (!paint || !reference) continue;
    const role = semanticColorRole(view, alias);
    const name = add("color", role, "color", paint.value, true, reference);
    if (name) colorNames.set(alias.id, name);
  }
  for (const style of view.typography) {
    const role = typeRole(style);
    let typeName = slug(role);
    for (let index = 2; [...typeNames.values()].includes(typeName); index++)
      typeName = `${slug(role)}-${index}`;
    typeNames.set(style.id, typeName);
    const prefixes: Record<string, string> = {
      "font-family": "font",
      "font-size": "text",
      "font-weight": "font-weight",
      "line-height": "leading",
      "letter-spacing": "tracking",
    };
    for (const [property, value] of Object.entries(style.properties)) {
      const prefix = prefixes[property];
      add(
        prefix ?? "type",
        prefix ? typeName : `${typeName}-${property}`,
        property,
        value,
        Boolean(prefix),
      );
    }
  }
  for (const token of view.spacing) {
    if (token.property === "max-width" || !/^-?(?:\d*\.)?\d+(?:px|rem|em|%)$/.test(token.value))
      continue;
    add(
      "spacing",
      `${token.roles[0] ?? "space"}-${token.property}`,
      "margin",
      token.value,
      !token.value.startsWith("-"),
    );
  }
  for (const token of view.shapes)
    if (!clampedShapeRadius(token.value, token.shape))
      add(
        "radius",
        `${token.roles[0] ?? "shape"}-${token.shape ?? "corner"}`,
        "border-radius",
        token.value,
        true,
      );
  for (const token of view.borders) {
    const role = token.roles[0] ?? "boundary";
    add("border", `${role}-width`, "border-width", token.width, false);
    add("border", `${role}-style`, "border-style", token.style, false);
    add("border", `${role}-color`, "border-color", token.color, false);
  }
  for (const token of view.shadows)
    add("shadow", token.roles[0] ?? "surface", "box-shadow", token.value, true);
  for (const layout of view.layouts) {
    const value = layout.styles["max-width"];
    if (value && value !== "none") add("container", layout.role, "max-width", value, true);
  }
  for (const motion of view.motion) {
    const easing = motion.declarations["transition-timing-function"];
    if (easing && !easing.includes(","))
      add("ease", motion.role, "transition-timing-function", easing, true);
    const duration = motion.declarations["transition-duration"];
    if (duration) add("motion", `${motion.role}-duration`, "transition-duration", duration, false);
  }
  return { tokens, paintNames, colorNames, typeNames };
}

export type ImplementationTokens = ReturnType<typeof buildImplementationTokens>;

/** Share identical declarations across viewport/appearance groups. Scope only conflicting values. */
export function buildDocumentTokenRegistries(language: DesignLanguage) {
  const tokens = new Map<string, ImplementationToken>();
  const views = language.views.map((view, index) => {
    const registry = buildImplementationTokens(view);
    const renamed = new Map<string, string>();
    const scoped = registry.tokens.map((token) => {
      const reference = token.reference ? renamed.get(token.reference) : undefined;
      const candidate = { ...token, ...(reference ? { reference } : {}) };
      let name = token.name;
      let existing = tokens.get(name);
      if (
        existing &&
        (existing.value !== candidate.value || existing.reference !== candidate.reference)
      ) {
        const base = `${name}-${slug(designContextName(view, index))}`;
        name = base;
        for (let suffix = 2; tokens.has(name); suffix++) name = `${base}-${suffix}`;
        existing = undefined;
      }
      const resolved = existing ?? { ...candidate, name };
      tokens.set(name, resolved);
      renamed.set(token.name, name);
      return resolved;
    });
    const resolve = (map: Map<string, string>) =>
      new Map([...map].map(([id, name]) => [id, renamed.get(name) ?? name]));
    return {
      ...registry,
      tokens: scoped,
      paintNames: resolve(registry.paintNames),
      colorNames: resolve(registry.colorNames),
    };
  });
  return { views, tokens: [...tokens.values()] };
}

export function serializeImplementationTokens(
  tokens: ImplementationToken[],
  format: "css" | "tailwind",
): string {
  const declaration = (token: ImplementationToken) =>
    `  ${token.name}: ${token.reference ? `var(${token.reference})` : token.value};`;
  const block = (selector: string, items: ImplementationToken[]) =>
    items.length ? [`${selector} {`, ...items.map(declaration), "}"].join("\n") : "";
  if (format === "css") return block(":root", tokens);
  return [
    block(
      "@theme static",
      tokens.filter((token) => token.theme),
    ),
    block(
      ":root",
      tokens.filter((token) => !token.theme),
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
}
