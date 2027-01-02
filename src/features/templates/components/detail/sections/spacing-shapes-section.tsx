import { CopyValueButton } from "~/components/ui/copy-value-button";
import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import {
  borderDisplayValue,
  borderPreviewStyle,
  radiusSpecimen,
  spacingBar,
  spacingScaleInfo,
} from "../presentation-utils";

type SpacingEntry = NonNullable<TemplateDesignPresentation["spacing"]>["scale"][number];

function SpacingRows({
  entries,
  scale,
  showMeta,
}: {
  entries: readonly SpacingEntry[];
  scale: ReturnType<typeof spacingScaleInfo>;
  showMeta: boolean;
}) {
  const labels = templatesCopy.detail;
  return (
    <ul className="tpl-spacing">
      {entries.map((entry) => {
        const bar = spacingBar(entry.authoredValue, scale);
        const meta = [entry.role, entry.usage].filter(
          (part): part is string => Boolean(part) && part !== entry.name,
        );
        return (
          <li key={entry.id} className="tpl-spacing__row">
            <div className="tpl-spacing__label">
              <span className="tpl-spacing__name">{entry.name}</span>
              {showMeta && meta.length > 0 ? (
                <span className="tpl-spacing__meta">{meta.join(" · ")}</span>
              ) : null}
            </div>
            <div className="tpl-spacing__ruler" aria-hidden="true">
              {bar.zero ? (
                <span className="tpl-spacing__zero">0</span>
              ) : bar.widthPct !== null ? (
                <span className="tpl-spacing__bar" style={{ width: `${bar.widthPct}%` }} />
              ) : bar.firstToken ? (
                <span
                  className="tpl-spacing__bar tpl-spacing__bar--token"
                  style={{ width: `min(${bar.firstToken}, 100%)` }}
                />
              ) : null}
            </div>
            <div className="tpl-spacing__value-col">
              <code className="tpl-spacing__value">{entry.authoredValue}</code>
              <CopyValueButton
                value={entry.authoredValue}
                label={labels.copyTokenValue(entry.authoredValue)}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Reusable spacing scale and incidental component dimensions stay distinct. */
export function DetailSpacingSection({
  spacing,
}: {
  spacing: NonNullable<TemplateDesignPresentation["spacing"]>;
}) {
  const labels = templatesCopy.detail;
  const scaleEntries = spacing.scale;
  const componentEntries = spacing.componentProperties ?? [];
  if (scaleEntries.length === 0 && componentEntries.length === 0) return null;

  const scale = spacingScaleInfo([
    ...scaleEntries.map((entry) => entry.authoredValue),
    ...componentEntries.map((entry) => entry.authoredValue),
  ]);

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-spacing-heading">
      <div className="tpl-doc-section__head">
        <h2 id="tpl-spacing-heading" className="tpl-doc-section__title">
          {labels.spacing}
        </h2>
        {spacing.baseUnit ? (
          <p className="tpl-doc-section__note">Base unit: {spacing.baseUnit}</p>
        ) : null}
      </div>
      <div className="tpl-doc-section__body">
        {scaleEntries.length > 0 ? (
          <SpacingRows entries={scaleEntries} scale={scale} showMeta />
        ) : null}
        {componentEntries.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">Component spacing</h3>
            <SpacingRows entries={componentEntries} scale={scale} showMeta={false} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Radius shape specimens and authored border tokens. */
export function DetailShapesSection({
  shapes,
}: {
  shapes: NonNullable<TemplateDesignPresentation["shapes"]>;
}) {
  const labels = templatesCopy.detail;
  const { radii, borders } = shapes;
  if (radii.length === 0 && borders.length === 0) return null;

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-radius-heading">
      <h2 id="tpl-radius-heading" className="tpl-doc-section__title">
        {labels.radius}
      </h2>
      <div className="tpl-doc-section__body">
        {radii.length > 0 ? (
          <ul className="tpl-radii">
            {radii.map((entry) => {
              const specimen = radiusSpecimen(entry);
              const usage = entry.usage ?? entry.role;
              return (
                <li key={entry.id} className="tpl-radius">
                  <div className="tpl-radius__stage" aria-hidden="true">
                    <span
                      className={`tpl-radius__shape tpl-radius__shape--${specimen.shape}`}
                      style={specimen.cssRadius ? { borderRadius: specimen.cssRadius } : undefined}
                    />
                  </div>
                  <span className="tpl-radius__name">{entry.name}</span>
                  <span className="tpl-radius__value-row">
                    <code className="tpl-radius__value">{entry.authoredValue}</code>
                    <CopyValueButton
                      value={entry.authoredValue}
                      label={labels.copyTokenValue(entry.authoredValue)}
                    />
                  </span>
                  {usage ? <span className="tpl-radius__usage">{usage}</span> : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {borders.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">Borders</h3>
            <ul className="tpl-borders">
              {borders.map((entry) => {
                const preview = borderPreviewStyle(entry);
                const display = borderDisplayValue(entry);
                const usage = entry.usage ?? entry.role;
                return (
                  <li key={entry.id} className="tpl-border">
                    <span className="tpl-border__stage" aria-hidden="true">
                      <span className="tpl-border__sample" style={preview ?? undefined} />
                    </span>
                    <div className="tpl-border__body">
                      <span className="tpl-border__name">{entry.name}</span>
                      {display ? (
                        <span className="tpl-border__value-row">
                          <code className="tpl-border__value">{display}</code>
                          {entry.authoredValue ? (
                            <CopyValueButton
                              value={entry.authoredValue}
                              label={labels.copyTokenValue(entry.authoredValue)}
                            />
                          ) : null}
                        </span>
                      ) : null}
                      {usage ? <span className="tpl-border__usage">{usage}</span> : null}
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
