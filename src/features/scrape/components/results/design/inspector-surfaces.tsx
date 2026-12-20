import { copy } from "~/config/copy";
import { isValidCssColor } from "~/features/scrape/utils/design/md-css";
import type { DesignInspectorModel } from "~/features/scrape/utils/design/md-inspector";

export function SurfaceList({ surfaces }: { surfaces: DesignInspectorModel["surfaces"] }) {
  return (
    <div className="design-surface-list">
      {surfaces.map((surface) => (
        <div key={`${surface.level}-${surface.value}`} className="design-surface-item">
          <div
            role="img"
            aria-label={`${copy.designResult.sections.surfaces} ${copy.designResult.surfaces.levelPrefix}${surface.level} ${surface.value}`}
            className="design-surface-item__swatch"
            style={isValidCssColor(surface.value) ? { backgroundColor: surface.value } : undefined}
          />
          <div className="design-surface-item__meta">
            <p className="design-surface-item__value">{surface.value}</p>
            <p className="design-surface-item__detail">
              {copy.designResult.surfaces.levelPrefix}
              {surface.level}
              {`${copy.designResult.contextSeparator}${surface.frequency}${copy.designResult.palette.elementsSuffix}`}
              {surface.roles.length > 0
                ? `${copy.designResult.contextSeparator}${surface.roles.join(", ")}`
                : ""}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ElevationList({ tokens }: { tokens: DesignInspectorModel["elevation"] }) {
  return (
    <div className="design-elevation-list">
      {tokens.map((token) => (
        <div key={token.value} className="design-elevation-card">
          <div
            role="img"
            aria-label={`${copy.designResult.sections.elevation} ${token.value}`}
            className="design-elevation-card__sample"
            style={{ boxShadow: token.value }}
          />
          <p className="design-elevation-card__value">{token.value}</p>
          <p className="design-elevation-card__meta">
            {token.frequency > 0
              ? `${token.frequency}${copy.designResult.palette.elementsSuffix}`
              : null}
            {token.roles.length > 0
              ? `${token.frequency > 0 ? copy.designResult.contextSeparator : ""}${token.roles.join(", ")}`
              : null}
            {token.usageNote
              ? `${token.frequency > 0 || token.roles.length > 0 ? copy.designResult.contextSeparator : ""}${token.usageNote}`
              : null}
          </p>
        </div>
      ))}
    </div>
  );
}

function CharacteristicRows({
  entries,
}: {
  entries: DesignInspectorModel["components"][number]["sharedCharacteristics"];
}) {
  return (
    <dl className="design-characteristics">
      {entries.map((entry) => (
        <div key={`${entry.label}-${entry.value}`} className="design-characteristics__row">
          <dt>{entry.label}</dt>
          <dd>{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ComponentPatternList({
  components,
}: {
  components: DesignInspectorModel["components"];
}) {
  return (
    <ul className="design-component-list">
      {components.map((component) => (
        <li key={component.name} className="design-component-card">
          <p className="design-component-card__name">{component.name}</p>
          {component.purpose ? (
            <p className="design-component-card__purpose">{component.purpose}</p>
          ) : null}
          {component.sharedCharacteristics.length > 0 ? (
            <CharacteristicRows entries={component.sharedCharacteristics} />
          ) : null}
          {component.variants.length > 1 ? (
            <div className="design-component-card__variants">
              {component.variants.map((variant) => (
                <div key={variant.label}>
                  <p className="design-component-card__variant-label">
                    {variant.label}
                    {`${copy.designResult.contextSeparator}${variant.samples}${copy.designResult.surfaces.variantSamples}`}
                  </p>
                  {variant.characteristics.length > 0 ? (
                    <CharacteristicRows entries={variant.characteristics} />
                  ) : (
                    <p className="design-component-card__note">
                      {copy.designResult.surfaces.sameAsShared}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : null}
          {component.description ? (
            <p className="design-component-card__note">{component.description}</p>
          ) : null}
          {component.evidence ? (
            <p className="design-component-card__note">
              {copy.designResult.surfaces.evidencePrefix}
              {component.evidence}
            </p>
          ) : null}
          {component.guidance.length > 0 ? (
            <ul className="design-component-card__guidance">
              {component.guidance.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
