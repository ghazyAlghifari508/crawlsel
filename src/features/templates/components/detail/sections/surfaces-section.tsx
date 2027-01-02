import { CopyValueButton } from "~/components/ui/copy-value-button";
import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import { elevationShadow, surfacePaint } from "../presentation-utils";

const SURFACE_ROLE_LABELS: Record<string, string> = {
  canvas: "Canvas",
  surface: "Surface",
  nested: "Nested",
  elevated: "Elevated",
  overlay: "Overlay",
  boundary: "Boundary",
};

/**
 * Surface swatches and elevation previews built only from documented values.
 * Elevation is omitted when the document provides none; no shadow is invented.
 */
export function DetailSurfacesSection({
  surfaces,
}: {
  surfaces: NonNullable<TemplateDesignPresentation["surfaces"]>;
}) {
  const labels = templatesCopy.detail;
  const { surfaces: surfaceEntries, elevation } = surfaces;
  if (surfaceEntries.length === 0 && elevation.length === 0) return null;

  return (
    <section className="tpl-doc-section" aria-labelledby="tpl-surfaces-heading">
      <h2 id="tpl-surfaces-heading" className="tpl-doc-section__title">
        {labels.surfaces}
      </h2>
      <div className="tpl-doc-section__body">
        {surfaceEntries.length > 0 ? (
          <ul className="tpl-surfaces">
            {surfaceEntries.map((entry) => {
              const paint = surfacePaint(entry.authoredValue);
              return (
                <li key={entry.id} className="tpl-surface">
                  <span className="tpl-surface__swatch" aria-hidden="true">
                    <span className="tpl-surface__checker">
                      {paint ? <span className="tpl-surface__paint" style={paint} /> : null}
                    </span>
                  </span>
                  <div className="tpl-surface__body">
                    <span className="tpl-surface__name">
                      {entry.name}
                      {entry.role ? (
                        <span className="tpl-surface__role">
                          {SURFACE_ROLE_LABELS[entry.role] ?? entry.role}
                        </span>
                      ) : null}
                    </span>
                    <span className="tpl-surface__value-row">
                      <code className="tpl-surface__value">{entry.authoredValue}</code>
                      <CopyValueButton
                        value={entry.authoredValue}
                        label={labels.copyTokenValue(entry.authoredValue)}
                      />
                    </span>
                    {entry.usage ? <span className="tpl-surface__usage">{entry.usage}</span> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {elevation.length > 0 ? (
          <div className="tpl-doc-subgroup">
            <h3 className="tpl-doc-subgroup__title">Elevation</h3>
            <ul className="tpl-elevations">
              {elevation.map((entry) => {
                const shadow = elevationShadow(entry.resolvedValue ?? entry.authoredValue);
                return (
                  <li key={entry.id} className="tpl-elevation">
                    <div className="tpl-elevation__stage" aria-hidden="true">
                      <span className="tpl-elevation__tile" style={shadow ?? undefined} />
                    </div>
                    <div className="tpl-elevation__body">
                      <span className="tpl-elevation__name">{entry.name}</span>
                      <span className="tpl-elevation__value-row">
                        <code className="tpl-elevation__value">{entry.authoredValue}</code>
                        <CopyValueButton
                          value={entry.authoredValue}
                          label={labels.copyTokenValue(entry.authoredValue)}
                        />
                      </span>
                      {entry.usage ? (
                        <span className="tpl-elevation__usage">{entry.usage}</span>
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
