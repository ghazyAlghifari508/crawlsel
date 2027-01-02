import type { CSSProperties } from "react";
import { copy } from "~/config/copy";
import type { DesignTokenModel, ModelTypeEntry } from "~/features/scrape/types/design-model";
import { primaryFontFamily } from "~/features/scrape/utils/design/normalize-typography";
import {
  isCssLength,
  isSafeFontFamily,
  isSafeFontStyle,
  isSafeFontWeight,
  isSafeLineHeight,
  isSafeTextTransform,
} from "~/lib/css-safety";

const SPECIMEN_MAX_PX = 48;

function specimenFontSize(sizePx: number): string | null {
  if (!Number.isFinite(sizePx) || sizePx <= 0) return null;
  const clamped = Math.min(sizePx, SPECIMEN_MAX_PX);
  return `${Number(clamped.toFixed(1))}px`;
}

function buildSpecimenStyle(entry: ModelTypeEntry): CSSProperties {
  const style: CSSProperties = {};
  const size = specimenFontSize(entry.fontSizePx);
  if (size) style.fontSize = size;
  else if (isCssLength(entry.fontSize)) style.fontSize = entry.fontSize;
  if (isSafeFontFamily(entry.fontFamily)) style.fontFamily = entry.fontFamily;
  if (isSafeFontWeight(entry.fontWeight)) style.fontWeight = entry.fontWeight;
  if (entry.lineHeight && isSafeLineHeight(entry.lineHeight)) style.lineHeight = entry.lineHeight;
  if (entry.letterSpacing && entry.letterSpacing !== "normal" && isCssLength(entry.letterSpacing)) {
    style.letterSpacing = entry.letterSpacing;
  }
  if (entry.fontStyle && isSafeFontStyle(entry.fontStyle)) style.fontStyle = entry.fontStyle;
  if (entry.textTransform && isSafeTextTransform(entry.textTransform)) {
    style.textTransform = entry.textTransform;
  }
  return style;
}

export function TypographySection({
  typography,
  typefaces,
  canonical = false,
}: {
  typography: readonly ModelTypeEntry[];
  typefaces: DesignTokenModel["typefaces"];
  canonical?: boolean;
}) {
  if (typography.length === 0 && typefaces.length === 0) return null;
  const labels = copy.designResult;
  const loadedByFamily = new Map(
    typefaces.map((face) => [face.family.toLowerCase(), face.loadedEvidence]),
  );

  return (
    <section className="token-section" aria-labelledby="tokens-typography-heading">
      <header className="token-section__head">
        <h2 id="tokens-typography-heading" className="token-section__title">
          {labels.tokensSections.typography}
        </h2>
        <p className="token-section__description">{labels.typography.description}</p>
      </header>
      <div className="token-section__body">
        {typography.length > 0 ? (
          <div className="token-type-list">
            {typography.map((entry) => {
              const family = primaryFontFamily(entry.fontFamily);
              const loaded = loadedByFamily.get(family.toLowerCase()) === true;
              const clamped =
                Number.isFinite(entry.fontSizePx) && entry.fontSizePx > SPECIMEN_MAX_PX;
              const metrics = [
                entry.fontSize,
                entry.fontWeight ? `weight ${entry.fontWeight}` : null,
                entry.lineHeight ? `lh ${entry.lineHeight}` : null,
                entry.letterSpacing && entry.letterSpacing !== "normal"
                  ? `ls ${entry.letterSpacing}`
                  : null,
                entry.fontStyle && entry.fontStyle !== "normal" ? entry.fontStyle : null,
                entry.textTransform && entry.textTransform !== "none" ? entry.textTransform : null,
              ].filter((part): part is string => Boolean(part));
              const key = [
                entry.role,
                entry.fontFamily,
                entry.fontSize,
                entry.fontWeight,
                entry.lineHeight,
                entry.letterSpacing,
                entry.fontStyle,
                entry.textTransform,
              ].join("|");

              return (
                <article key={key} className="token-type-row">
                  <div className="token-type-row__meta">
                    <div className="token-type-row__role-line">
                      <span className="token-type-row__role">{entry.role}</span>
                      {!canonical && (
                        <span className="token-confidence">
                          {labels.confidenceLabel[entry.confidence]}
                        </span>
                      )}
                    </div>
                    <p className="token-type-row__family">{family || entry.fontFamily}</p>
                    <p className="token-type-row__specs">{metrics.join(labels.contextSeparator)}</p>
                    <p className="token-type-row__status">
                      {canonical ? (
                        entry.elementRoles.join(", ")
                      ) : (
                        <>
                          {loaded
                            ? labels.typography.loadedEvidence
                            : labels.typography.unverifiedFont}
                          {entry.elementRoles.length > 0
                            ? `${labels.contextSeparator}${entry.elementRoles.join(", ")}`
                            : ""}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="token-type-row__sample-wrap">
                    <p className="token-type-row__specimen" style={buildSpecimenStyle(entry)}>
                      {labels.typography.specimenText}
                    </p>
                    {clamped ? (
                      <p className="token-type-row__note">
                        {labels.typography.specimenClampedPrefix}
                        {entry.fontSize}
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {typefaces.length > 0 ? (
          <div className="token-subgroup">
            <h3 className="token-subgroup__title">{labels.typography.typefacesTitle}</h3>
            <div className="token-typeface-list">
              {typefaces.map((face) => (
                <div key={`${face.family}-${face.stack}`} className="token-typeface-row">
                  <div className="token-typeface-row__head">
                    <span className="token-typeface-row__name">{face.family}</span>
                    {!canonical && (
                      <span className="token-typeface-row__status">
                        {face.loadedEvidence
                          ? labels.typography.loadedEvidence
                          : labels.typography.unverifiedFont}
                      </span>
                    )}
                  </div>
                  <code className="token-typeface-row__stack">{face.stack}</code>
                  <dl className="token-typeface-row__details">
                    <div>
                      <dt>{labels.typography.weights}</dt>
                      <dd>{face.measuredWeights.join(", ") || labels.typography.emptyValue}</dd>
                    </div>
                    <div>
                      <dt>{labels.typography.sizes}</dt>
                      <dd>{face.measuredSizes.join(", ") || labels.typography.emptyValue}</dd>
                    </div>
                    {face.roles.length > 0 ? (
                      <div>
                        <dt>{labels.typography.roles}</dt>
                        <dd>{face.roles.join(", ")}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {!canonical && face.uncertainty ? (
                    <p className="token-typeface-row__note">{face.uncertainty}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
