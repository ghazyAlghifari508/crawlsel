import type { CSSProperties } from "react";
import { copy } from "~/config/copy";
import type {
  ModelComponent,
  ModelComponentCharacteristic,
  ModelComponentTreatment,
} from "~/features/scrape/types/design-model";
import {
  isCssLength,
  isSafeBoxShadow,
  isSafeColor,
  isSafeFontFamily,
  isSafeFontStyle,
  isSafeFontWeight,
  isSafeLineHeight,
  isSafeRadius,
  isSafeSpacingShorthand,
  isSafeTextTransform,
  parseBorderStyle,
} from "~/lib/css-safety";

function buildStaticSpecimenStyle(properties: Record<string, string>): {
  style: CSSProperties;
  hasVisualStyle: boolean;
} {
  const style: CSSProperties = {};
  let applied = 0;

  const bg = properties["background-color"];
  if (bg && isSafeColor(bg)) {
    style.backgroundColor = bg;
    applied += 1;
  }
  const color = properties.color;
  if (color && isSafeColor(color)) {
    style.color = color;
    applied += 1;
  }
  const radius = properties["border-radius"];
  if (radius && isSafeRadius(radius)) {
    style.borderRadius = radius;
    applied += 1;
  }
  const padding = properties.padding;
  if (padding && isSafeSpacingShorthand(padding)) {
    style.padding = padding;
    applied += 1;
  }
  const topWidth = properties["border-top-width"];
  const topStyle = properties["border-top-style"]
    ? parseBorderStyle(properties["border-top-style"])
    : undefined;
  const topColor = properties["border-top-color"];
  if (topWidth && topStyle && topColor && isCssLength(topWidth) && isSafeColor(topColor)) {
    style.borderTopWidth = topWidth;
    style.borderTopStyle = topStyle;
    style.borderTopColor = topColor;
    applied += 1;
  }
  const shadow = properties["box-shadow"];
  if (shadow && isSafeBoxShadow(shadow)) {
    style.boxShadow = shadow;
    applied += 1;
  }
  const family = properties["font-family"];
  if (family && isSafeFontFamily(family)) {
    style.fontFamily = family;
  }
  const fontSize = properties["font-size"];
  if (fontSize && isCssLength(fontSize)) {
    style.fontSize = fontSize;
  }
  const fontWeight = properties["font-weight"];
  if (fontWeight && isSafeFontWeight(fontWeight)) {
    style.fontWeight = fontWeight;
  }
  const lineHeight = properties["line-height"];
  if (lineHeight && isSafeLineHeight(lineHeight)) {
    style.lineHeight = lineHeight;
  }
  const letterSpacing = properties["letter-spacing"];
  if (letterSpacing && letterSpacing !== "normal" && isCssLength(letterSpacing)) {
    style.letterSpacing = letterSpacing;
  }
  const textTransform = properties["text-transform"];
  if (textTransform && isSafeTextTransform(textTransform)) {
    style.textTransform = textTransform;
  }
  const fontStyle = properties["font-style"];
  if (fontStyle && isSafeFontStyle(fontStyle)) {
    style.fontStyle = fontStyle;
  }

  return { style, hasVisualStyle: applied >= 2 };
}

function specimenTextForComponent(componentName: string): string {
  const lower = componentName.toLowerCase();
  if (lower.includes("button") || lower.includes("cta")) return "Action label";
  if (lower.includes("input")) return "Input value";
  if (lower.includes("nav")) return "Navigation item";
  if (lower.includes("heading")) return "Section heading";
  return "Sample text";
}

function CharacteristicList({ entries }: { entries: readonly ModelComponentCharacteristic[] }) {
  if (entries.length === 0) return null;
  return (
    <dl className="token-component__props">
      {entries.map((entry) => (
        <div key={`${entry.label}-${entry.value}`} className="token-component__prop-row">
          <dt>{entry.label}</dt>
          <dd>{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TreatmentBlock({
  componentName,
  treatment,
}: {
  componentName: string;
  treatment: ModelComponentTreatment;
}) {
  const labels = copy.designResult;
  const { style, hasVisualStyle } = buildStaticSpecimenStyle(treatment.properties);

  return (
    <div className="token-component__treatment">
      <p className="token-component__treatment-label">
        {treatment.label}
        {treatment.samples > 0
          ? `${labels.contextSeparator}${labels.samplesCount(treatment.samples)}`
          : null}
      </p>
      {hasVisualStyle ? (
        <div
          className="token-component__stage"
          role="img"
          aria-label={`${labels.components.staticPreviewLabel}: ${componentName} ${treatment.label}`}
        >
          <div className="token-component__sample" style={style} aria-hidden="true">
            {specimenTextForComponent(componentName)}
          </div>
        </div>
      ) : null}
      {treatment.characteristics.length > 0 ? (
        <CharacteristicList entries={treatment.characteristics} />
      ) : (
        <p className="token-component__note">{labels.components.sameAsShared}</p>
      )}
    </div>
  );
}

export function ComponentsSection({
  components,
  canonical = false,
}: {
  components: readonly ModelComponent[];
  canonical?: boolean;
}) {
  if (components.length === 0) return null;
  const labels = copy.designResult;

  return (
    <section className="token-section" aria-labelledby="tokens-components-heading">
      <header className="token-section__head">
        <h2 id="tokens-components-heading" className="token-section__title">
          {labels.tokensSections.components}
        </h2>
        <p className="token-section__description">{labels.components.description}</p>
      </header>
      <div className="token-section__body token-component-list">
        {components.map((component) => {
          const treatments = component.treatments ?? [];
          return (
            <article key={component.name} className="token-component">
              <div className="token-component__head">
                <h3 className="token-component__name">{component.name}</h3>
                {!canonical && (
                  <span className="token-component__meta">
                    {labels.components.roleInferred}
                    {component.frequency > 0
                      ? `${labels.contextSeparator}${labels.elementsCount(component.frequency)}`
                      : null}
                  </span>
                )}
              </div>
              {component.sharedCharacteristics.length > 0 ? (
                <div className="token-component__shared">
                  <p className="token-component__subhead">{labels.components.sharedLabel}</p>
                  <CharacteristicList entries={component.sharedCharacteristics} />
                </div>
              ) : null}
              {treatments.length > 0 ? (
                <div className="token-component__treatments">
                  {treatments.map((treatment) => (
                    <TreatmentBlock
                      key={treatment.label}
                      componentName={component.name}
                      treatment={treatment}
                    />
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
