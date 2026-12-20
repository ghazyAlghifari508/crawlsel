import { WarningCircleIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { DesignInspectorModel } from "~/features/scrape/utils/design/md-inspector";
import { GuidelineList, LimitationList } from "./inspector-guidelines";
import { groupPaletteColors, PaletteGroupSection } from "./inspector-palette";
import { InspectorSection, themeLabel } from "./inspector-sections";
import { RadiusRow, SpacingRow } from "./inspector-spacing";
import { ComponentPatternList, ElevationList, SurfaceList } from "./inspector-surfaces";
import { TypefaceCard, TypeSpecimenRow } from "./inspector-typography";

export interface DesignSystemInspectorProps {
  siteName: string;
  sourceUrl: string;
  model: DesignInspectorModel;
  /** The measured context shown right now, resolved once by the parent. */
  contextLabel?: string;
}

function canonicalSourceUrl(sourceUrl: string): string | null {
  try {
    const parsed = new URL(sourceUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? sourceUrl : null;
  } catch {
    return null;
  }
}

export function DesignSystemInspector({
  siteName,
  sourceUrl,
  model,
  contextLabel,
}: DesignSystemInspectorProps) {
  const theme = themeLabel(model.theme);
  const href = canonicalSourceUrl(sourceUrl);
  const hasShapes = model.spacing.length > 0 || model.radii.length > 0;
  const hasGuidance = model.dos.length > 0 || model.donts.length > 0;
  const labels = copy.designResult;

  return (
    <div className="design-inspector">
      <div id="overview" className="design-inspector__overview">
        <p className="eyebrow">{labels.inspectorEyebrow}</p>
        <h2 className="design-inspector__title">{siteName}</h2>
        {href ? (
          <p className="design-inspector__source">
            <a href={href} target="_blank" rel="noreferrer noopener">
              {sourceUrl}
            </a>
          </p>
        ) : sourceUrl ? (
          <p className="design-inspector__source">{sourceUrl}</p>
        ) : null}
        {model.essence ? <p className="design-inspector__essence">{model.essence}</p> : null}
        {model.overview ? (
          <p className="design-inspector__overview-text">{model.overview}</p>
        ) : null}
        {contextLabel ? (
          <p className="design-inspector__context">
            {labels.measuredContext}: {contextLabel}
          </p>
        ) : theme ? (
          <p className="design-inspector__context">
            {labels.themePrefix}: {theme}
          </p>
        ) : null}
        {model.verification === "unverified" ? (
          <p className="design-inspector__archived" role="note">
            <WarningCircleIcon size={14} weight="bold" aria-hidden="true" />
            <span>{labels.archivedNotice}</span>
          </p>
        ) : null}
      </div>

      <div className="design-inspector__sections">
        {model.colors.length > 0 ? (
          <InspectorSection
            id="colors"
            label={labels.sections.colors}
            description={labels.palette.description}
          >
            <div className="design-palette">
              {groupPaletteColors(model.colors).map((group) => (
                <PaletteGroupSection key={group.key} group={group} />
              ))}
            </div>
          </InspectorSection>
        ) : null}

        {model.typography.length > 0 ? (
          <InspectorSection
            id="typography"
            label={labels.typography.typeScaleTitle}
            description={labels.typography.typeScaleDescription}
          >
            <div className="design-type-list">
              {model.typography.map((entry) => (
                <TypeSpecimenRow key={`${entry.role}-${entry.size}`} entry={entry} />
              ))}
            </div>
          </InspectorSection>
        ) : null}

        {model.typefaces.length > 0 ? (
          <InspectorSection
            id="typeface"
            label={labels.typography.typefaceTitle}
            description={labels.typography.typefaceDescription}
          >
            <div className="design-typeface-list">
              {model.typefaces.map((typeface) => (
                <TypefaceCard key={typeface.family} typeface={typeface} />
              ))}
            </div>
          </InspectorSection>
        ) : null}

        {hasShapes ? (
          <InspectorSection
            id="spacing"
            label={labels.spacing.title}
            description={labels.spacing.description}
          >
            <div className="design-shapes">
              {Number.isFinite(model.baseUnitPx) ? (
                <p className="design-shapes__base">
                  {labels.spacing.baseUnitPrefix}
                  {model.baseUnitPx}px
                </p>
              ) : null}
              {model.spacing.length > 0 ? (
                <div className="design-shapes__group">
                  <h4 className="design-shapes__subtitle">{labels.spacing.spacing}</h4>
                  <div className="design-shapes__header" aria-hidden="true">
                    <span>{labels.spacing.purpose}</span>
                    <span>{labels.spacing.visual}</span>
                  </div>
                  {model.spacing.map((token) => (
                    <SpacingRow key={`${token.label}-${token.value}`} token={token} />
                  ))}
                </div>
              ) : null}
              {model.radii.length > 0 ? (
                <div className="design-shapes__group">
                  <h4 className="design-shapes__subtitle">{labels.spacing.radius}</h4>
                  {model.radii.map((token) => (
                    <RadiusRow key={`${token.label}-${token.value}`} token={token} />
                  ))}
                </div>
              ) : null}
            </div>
          </InspectorSection>
        ) : null}

        {model.components.length > 0 ? (
          <InspectorSection
            id="components"
            label={labels.components.title}
            description={labels.components.description}
          >
            <ComponentPatternList components={model.components} />
          </InspectorSection>
        ) : null}

        {model.surfaces.length > 0 ? (
          <InspectorSection
            id="surfaces"
            label={labels.surfaces.title}
            description={labels.surfaces.description}
          >
            <SurfaceList surfaces={model.surfaces} />
          </InspectorSection>
        ) : null}

        {model.elevation.length > 0 ? (
          <InspectorSection
            id="elevation"
            label={labels.surfaces.elevationTitle}
            description={labels.surfaces.elevationDescription}
          >
            <ElevationList tokens={model.elevation} />
          </InspectorSection>
        ) : null}

        {hasGuidance ? (
          <InspectorSection
            id="guidelines"
            label={labels.guidelines.title}
            description={labels.guidelines.description}
          >
            <div className="design-guidelines-grid">
              {model.dos.length > 0 ? (
                <div>
                  <p className="design-guidelines-grid__title">{labels.guidelines.do}</p>
                  <GuidelineList rules={model.dos} tone="do" />
                </div>
              ) : null}
              {model.donts.length > 0 ? (
                <div>
                  <p className="design-guidelines-grid__title">{labels.guidelines.dont}</p>
                  <GuidelineList rules={model.donts} tone="dont" />
                </div>
              ) : null}
            </div>
          </InspectorSection>
        ) : null}

        {model.limitations.length > 0 ? (
          <InspectorSection id="limitations" label={labels.limitations.title}>
            <LimitationList limitations={model.limitations} />
          </InspectorSection>
        ) : null}
      </div>
    </div>
  );
}
