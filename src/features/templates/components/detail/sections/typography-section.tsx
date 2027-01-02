import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import { isCssLength } from "~/lib/css-safety";
import {
  buildTypeSpecimenStyle,
  fontPreviewInfo,
  resolveFontStack,
  typographyMetrics,
} from "../presentation-utils";

const SAMPLE_SENTENCE = "The quick brown fox jumps over the lazy dog.";
const SHORT_SAMPLE = "The quick brown fox";
const MAX_SPECIMEN_FONT_PX = 96;

/** Keeps a documented size readable without letting a huge value break the panel. */
function specimenFontSize(value: string | undefined): string | undefined {
  if (!value || !isCssLength(value)) return undefined;
  const px = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  if (!px?.[1]) return value.trim();
  const numeric = Number.parseFloat(px[1]);
  if (!Number.isFinite(numeric) || numeric <= MAX_SPECIMEN_FONT_PX) return value.trim();
  return `${MAX_SPECIMEN_FONT_PX}px`;
}

/**
 * Readable typography specimens using documented styles. Local bundled fonts
 * are used when matched; other documented families stay in the stack and the
 * browser falls back naturally, with a concise fallback note.
 */
export function DetailTypographySection({
  typography,
}: {
  typography: NonNullable<TemplateDesignPresentation["typography"]>;
}) {
  const labels = templatesCopy.detail;
  const { fonts, scale } = typography;
  if (fonts.length === 0 && scale.length === 0) return null;

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-typography-heading">
      <h2 id="tpl-typography-heading" className="tpl-doc-section__title">
        {labels.typography}
      </h2>
      <div className="tpl-doc-section__body">
        {scale.length > 0 ? (
          <div className="tpl-type-list">
            {scale.map((entry) => {
              const specimen = buildTypeSpecimenStyle(entry, fonts);
              const clampedSize = specimenFontSize(entry.fontSize);
              const style =
                clampedSize && clampedSize !== entry.fontSize
                  ? { ...specimen.style, fontSize: clampedSize }
                  : specimen.style;
              const metrics = typographyMetrics(entry, " · ");
              return (
                <article key={entry.id} className="tpl-type">
                  <div className="tpl-type__head">
                    <h3 className="tpl-type__name">{entry.name}</h3>
                    {entry.role && entry.role !== entry.name ? (
                      <span className="tpl-type__role">{entry.role}</span>
                    ) : null}
                  </div>
                  <p
                    className={
                      specimen.hasAnyStyle
                        ? "tpl-type__specimen"
                        : "tpl-type__specimen tpl-type__specimen--plain"
                    }
                    style={specimen.hasAnyStyle ? style : undefined}
                  >
                    {entry.fontSize && /^\d*\.?\d+(?:rem|em)$/.test(entry.fontSize)
                      ? SAMPLE_SENTENCE
                      : SHORT_SAMPLE}
                  </p>
                  {metrics ? <p className="tpl-type__metrics">{metrics}</p> : null}
                  {entry.usage && entry.usage !== entry.role ? (
                    <p className="tpl-type__usage">{entry.usage}</p>
                  ) : null}
                  {specimen.fallback ? (
                    <p className="tpl-type__note">
                      Preview uses a locally available fallback font.
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : null}

        {fonts.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">{labels.fontFamilies}</h3>
            <ul className="tpl-fonts">
              {fonts.map((font) => {
                const preview = fontPreviewInfo(font, font.family);
                const stack = resolveFontStack(font);
                return (
                  <li key={font.id} className="tpl-font">
                    <span
                      className="tpl-font__sample"
                      style={preview.cssFamily ? { fontFamily: preview.cssFamily } : undefined}
                      aria-hidden="true"
                    >
                      Aa
                    </span>
                    <div className="tpl-font__body">
                      <p className="tpl-font__name">{font.family}</p>
                      {font.category ? <p className="tpl-font__meta">{font.category}</p> : null}
                      {font.usage ? <p className="tpl-font__usage">{font.usage}</p> : null}
                      {font.weights && font.weights.length > 0 ? (
                        <p className="tpl-font__meta">Weights: {font.weights.join(", ")}</p>
                      ) : null}
                      {stack && stack !== font.family ? (
                        <code className="tpl-font__stack">{stack}</code>
                      ) : null}
                      {preview.fallback ? (
                        <p className="tpl-type__note">
                          Preview uses a locally available fallback font.
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
