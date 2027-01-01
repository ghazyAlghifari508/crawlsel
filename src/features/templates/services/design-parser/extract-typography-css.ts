import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { truncate } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import type { ResolvedTokenResult } from "./resolve-references";

type ScaleEntry = NonNullable<TemplateDesignDataV2["typography"]>["scale"][number];

const CSS_TYPE_ROLE_RE =
  /^--(font|text|leading|tracking|font-weight|font-style|text-transform)-([a-z0-9-]+)$/i;

/**
 * Builds composite typography scale entries from CSS selector rules (e.g.
 * `h1 { font-size: 2rem; line-height: 1.2; }`) and paired custom properties
 * (`--font-display`, `--text-display`, `--leading-display`, etc.).
 */
export function appendCssTypographyScale(input: {
  cssDeclarations: readonly ParsedCssDeclaration[];
  cssResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  registerFont: (
    rawStack: string,
    extra: { usage?: string; weights?: string[]; line?: number; heading?: string },
  ) => string | undefined;
  addScale: (
    entry: Omit<ScaleEntry, "id">,
    assoc: Omit<SourceAssociation, "entityKind" | "entityId">,
  ) => void;
  existingScaleNames: Set<string>;
}): void {
  const bySelector = new Map<
    string,
    { props: Record<string, string>; line: number; heading: string; codeBlockIndex: number }
  >();
  const byTokenRole = new Map<
    string,
    { props: Record<string, string>; line: number; heading: string; codeBlockIndex: number }
  >();

  input.cssDeclarations.forEach((decl, index) => {
    const resolved = input.cssResolutions.get(index)?.resolvedValue ?? decl.authoredValue;
    if (decl.isCustomProperty) {
      const m = decl.name.match(CSS_TYPE_ROLE_RE);
      if (!m?.[1] || !m[2]) return;
      const prefix = m[1].toLowerCase();
      const role = m[2].toLowerCase();
      if (prefix === "text" && /^color|decoration/.test(role)) return;
      const bucket = byTokenRole.get(role) ?? {
        props: {},
        line: decl.line,
        heading: decl.heading,
        codeBlockIndex: decl.codeBlockIndex,
      };
      const propKey =
        prefix === "font"
          ? "font-family"
          : prefix === "text"
            ? "font-size"
            : prefix === "leading"
              ? "line-height"
              : prefix === "tracking"
                ? "letter-spacing"
                : prefix;
      bucket.props[propKey] = resolved;
      byTokenRole.set(role, bucket);
      return;
    }

    if (decl.category !== "typography" || decl.selector === ":root" || decl.selector === "@theme") {
      return;
    }
    const bucket = bySelector.get(decl.selector) ?? {
      props: {},
      line: decl.line,
      heading: decl.heading,
      codeBlockIndex: decl.codeBlockIndex,
    };
    bucket.props[decl.name] = resolved;
    bySelector.set(decl.selector, bucket);
  });

  const emit = (
    rawName: string,
    info: { props: Record<string, string>; line: number; heading: string; codeBlockIndex: number },
  ) => {
    const name = rawName.replace(/^[.#]/, "").trim();
    if (!name || input.existingScaleNames.has(name.toLowerCase())) return;
    const p = info.props;
    if (!p["font-size"] && !p["line-height"] && !p["letter-spacing"]) return;
    const fontFamilyRef = p["font-family"]
      ? input.registerFont(p["font-family"], {
          usage: rawName,
          weights: p["font-weight"] ? [p["font-weight"]] : undefined,
          line: info.line,
          heading: info.heading,
        })
      : undefined;
    input.existingScaleNames.add(name.toLowerCase());
    input.addScale(
      {
        name: truncate(name, 120),
        ...(p["font-family"] ? { fontFamily: truncate(p["font-family"], 120) } : {}),
        ...(fontFamilyRef ? { fontFamilyRef } : {}),
        ...(p["font-size"] ? { fontSize: truncate(p["font-size"], 120) } : {}),
        ...(p["font-weight"] ? { fontWeight: truncate(p["font-weight"], 60) } : {}),
        ...(p["line-height"] ? { lineHeight: truncate(p["line-height"], 120) } : {}),
        ...(p["letter-spacing"] ? { letterSpacing: truncate(p["letter-spacing"], 120) } : {}),
        ...(p["font-style"] ? { fontStyle: truncate(p["font-style"], 60) } : {}),
        ...(p["text-transform"] ? { textTransform: truncate(p["text-transform"], 60) } : {}),
      },
      {
        heading: info.heading || undefined,
        line: info.line,
        codeBlockIndex: info.codeBlockIndex,
        originalName: truncate(rawName, 200),
      },
    );
  };

  for (const [selector, info] of bySelector.entries()) emit(selector, info);
  for (const [role, info] of byTokenRole.entries()) emit(role.replace(/-/g, " "), info);
}
