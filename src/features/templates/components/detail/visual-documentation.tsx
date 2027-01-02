import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { DetailColorsSection } from "./sections/colors-section";
import { DetailComponentsSection } from "./sections/components-section";
import {
  DetailGuidelinesSection,
  DetailLayoutSection,
  DetailMotionResponsiveSection,
} from "./sections/guidance-sections";
import { DetailOverviewSection } from "./sections/overview-section";
import { DetailRelatedSection } from "./sections/related-section";
import { DetailShapesSection, DetailSpacingSection } from "./sections/spacing-shapes-section";
import { DetailSurfacesSection } from "./sections/surfaces-section";
import { DetailTypographySection } from "./sections/typography-section";

/**
 * Continuous visual documentation flow driven entirely by the persisted
 * TPL-03 presentation. Empty categories are omitted; nothing is derived by
 * parsing Markdown or inventing missing values.
 */
export function TemplateVisualDocumentation({
  detail,
  presentation,
}: {
  detail: TemplateDetail;
  presentation: TemplateDesignPresentation | null;
}) {
  const labels = templatesCopy.detail;
  return (
    <div className="tpl-doc">
      <DetailOverviewSection detail={detail} presentation={presentation} />

      {presentation ? (
        <>
          {presentation.colors && presentation.colors.entries.length > 0 ? (
            <DetailColorsSection colors={presentation.colors} />
          ) : null}
          {presentation.typography &&
          (presentation.typography.fonts.length > 0 || presentation.typography.scale.length > 0) ? (
            <DetailTypographySection typography={presentation.typography} />
          ) : null}
          {presentation.spacing &&
          (presentation.spacing.scale.length > 0 ||
            (presentation.spacing.componentProperties?.length ?? 0) > 0) ? (
            <DetailSpacingSection spacing={presentation.spacing} />
          ) : null}
          {presentation.shapes &&
          (presentation.shapes.radii.length > 0 || presentation.shapes.borders.length > 0) ? (
            <DetailShapesSection shapes={presentation.shapes} />
          ) : null}
          {presentation.surfaces &&
          (presentation.surfaces.surfaces.length > 0 ||
            presentation.surfaces.elevation.length > 0) ? (
            <DetailSurfacesSection surfaces={presentation.surfaces} />
          ) : null}
          {presentation.components && presentation.components.length > 0 ? (
            <DetailComponentsSection components={presentation.components} />
          ) : null}
          <DetailLayoutSection
            layout={presentation.layout}
            artDirection={presentation.artDirection}
          />
          <DetailMotionResponsiveSection
            motion={presentation.motion}
            responsive={presentation.responsive}
          />
          <DetailGuidelinesSection
            guidelines={presentation.guidelines}
            implementationGuidance={presentation.implementationGuidance}
          />
        </>
      ) : (
        <p className="tpl-doc__unavailable">{labels.designUnavailable}</p>
      )}

      <DetailRelatedSection related={detail.related} currentId={detail.id} />
    </div>
  );
}
