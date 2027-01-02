import { CopyValueButton } from "~/components/ui/copy-value-button";
import { copy } from "~/config/copy";
import type {
  ModelBorderToken,
  ModelElevationToken,
  ModelSurface,
} from "~/features/scrape/types/design-model";
import { isCssLength, isSafeBoxShadow, isSafeColor, parseBorderStyle } from "~/lib/css-safety";

export function BordersSurfacesSection({
  borders,
  surfaces,
}: {
  borders: readonly ModelBorderToken[];
  surfaces: readonly ModelSurface[];
}) {
  if (borders.length === 0 && surfaces.length === 0) return null;
  const labels = copy.designResult;

  return (
    <section className="token-section" aria-labelledby="tokens-surfaces-heading">
      <header className="token-section__head">
        <h2 id="tokens-surfaces-heading" className="token-section__title">
          {labels.tokensSections.bordersAndSurfaces}
        </h2>
      </header>
      <div className="token-section__body">
        {borders.length > 0 ? (
          <div className="token-subgroup">
            <h3 className="token-subgroup__title">{labels.surfaces.bordersTitle}</h3>
            <p className="token-subgroup__note">{labels.surfaces.bordersNote}</p>
            <div className="token-border-list">
              {borders.map((border) => {
                const declaration = `${border.width} ${border.style} ${border.color}`;
                const borderStyle = parseBorderStyle(border.style);
                const canRender =
                  isCssLength(border.width) &&
                  borderStyle !== undefined &&
                  isSafeColor(border.color);
                const meta = [
                  border.frequency > 0 ? labels.elementsCount(border.frequency) : null,
                  border.roles.length > 0 ? border.roles.join(", ") : null,
                ].filter((part): part is string => Boolean(part));

                return (
                  <div key={declaration} className="token-border-row">
                    <div className="token-border-row__sample" aria-hidden="true">
                      <span
                        className="token-border-row__line"
                        style={
                          canRender
                            ? {
                                borderTopWidth: border.width,
                                borderTopStyle: borderStyle,
                                borderTopColor: border.color,
                              }
                            : undefined
                        }
                      />
                    </div>
                    <div className="token-border-row__body">
                      <code className="token-border-row__value">{declaration}</code>
                      <p className="token-border-row__meta">{meta.join(labels.contextSeparator)}</p>
                    </div>
                    <CopyValueButton value={declaration} />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {surfaces.length > 0 ? (
          <div className="token-subgroup">
            <h3 className="token-subgroup__title">{labels.surfaces.surfacesTitle}</h3>
            <p className="token-subgroup__note">{labels.surfaces.surfacesNote}</p>
            <div className="token-surface-list">
              {surfaces.map((surface) => {
                const meta = [
                  surface.frequency > 0 ? labels.elementsCount(surface.frequency) : null,
                  surface.roles.length > 0 ? surface.roles.join(", ") : null,
                ].filter((part): part is string => Boolean(part));

                return (
                  <div key={surface.value} className="token-surface-row">
                    <span className="token-surface-row__swatch" aria-hidden="true">
                      <span
                        className="token-surface-row__paint"
                        style={
                          isSafeColor(surface.value)
                            ? { backgroundColor: surface.value }
                            : undefined
                        }
                      />
                    </span>
                    <div className="token-surface-row__body">
                      <code className="token-surface-row__value">{surface.value}</code>
                      <p className="token-surface-row__meta">
                        {meta.join(labels.contextSeparator)}
                      </p>
                    </div>
                    <CopyValueButton value={surface.value} />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function ElevationSection({ elevation }: { elevation: readonly ModelElevationToken[] }) {
  if (elevation.length === 0) return null;
  const labels = copy.designResult;

  return (
    <section className="token-section" aria-labelledby="tokens-elevation-heading">
      <header className="token-section__head">
        <h2 id="tokens-elevation-heading" className="token-section__title">
          {labels.tokensSections.elevation}
        </h2>
        <p className="token-section__description">{labels.surfaces.elevationDescription}</p>
      </header>
      <div className="token-section__body">
        <div className="token-elevation-grid">
          {elevation.map((token) => {
            const safeShadow = isSafeBoxShadow(token.value);
            const meta = [
              token.frequency > 0 ? labels.elementsCount(token.frequency) : null,
              token.roles.length > 0 ? token.roles.join(", ") : null,
            ].filter((part): part is string => Boolean(part));

            return (
              <div key={token.value} className="token-elevation-item">
                <div className="token-elevation-item__stage" aria-hidden="true">
                  <div
                    className="token-elevation-item__tile"
                    style={safeShadow ? { boxShadow: token.value } : undefined}
                  />
                </div>
                <div className="token-elevation-item__body">
                  <div className="token-elevation-item__value-row">
                    <code className="token-elevation-item__value">{token.value}</code>
                    <CopyValueButton value={token.value} />
                  </div>
                  <p className="token-elevation-item__meta">
                    {meta.join(labels.contextSeparator)}
                    {token.usageNote ? `${labels.contextSeparator}${token.usageNote}` : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
