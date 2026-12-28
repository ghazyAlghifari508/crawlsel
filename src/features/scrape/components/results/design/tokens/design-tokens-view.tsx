import { SwatchesIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import {
  EmptyState,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import {
  type DesignThemeKey,
  designThemeNotice,
  designThemeOptions,
  designViewportOptions,
  selectedViewIds,
} from "~/features/scrape/utils/design/view-contexts";
import { ColorsSection } from "./colors-section";
import { ComponentsSection } from "./components-section";
import { RadiusSection, SpacingSection } from "./spacing-radius-section";
import { BordersSurfacesSection, ElevationSection } from "./surfaces-elevation-section";
import { TokenContextControls } from "./token-context-controls";
import { hasAnyTokens, resolveScopedTokens } from "./token-data";
import { TypographySection } from "./typography-section";

/**
 * Visual design token reference grounded directly in DesignTokenModel.
 * Never parses Markdown or AI prose for measurements.
 */
export function DesignTokensView({ model }: { model: DesignTokenModel | null }) {
  const [viewportKey, setViewportKey] = useState<string | null>(null);
  const [themeKey, setThemeKey] = useState<DesignThemeKey | null>(null);
  const labels = copy.designResult;

  const viewports = useMemo(() => designViewportOptions(model), [model]);
  const activeViewport = viewports.some((option) => option.key === viewportKey)
    ? viewportKey
    : (viewports[0]?.key ?? null);
  const themes = useMemo(() => designThemeOptions(model, activeViewport), [model, activeViewport]);
  const activeTheme = themeKey && themes.includes(themeKey) ? themeKey : (themes[0] ?? null);
  const themeNotice = useMemo(
    () => (model ? designThemeNotice(model, activeViewport) : null),
    [model, activeViewport],
  );
  const viewIds = useMemo(
    () => (model ? selectedViewIds(model, { viewport: activeViewport, theme: activeTheme }) : []),
    [model, activeViewport, activeTheme],
  );
  const scoped = useMemo(
    () => (model ? resolveScopedTokens(model, viewIds) : null),
    [model, viewIds],
  );

  if (!model || !scoped) {
    return (
      <EmptyState variant="compact">
        <EmptyStateMedia>
          <span className="empty-state__icon">
            <SwatchesIcon size={18} aria-hidden="true" />
          </span>
        </EmptyStateMedia>
        <EmptyStateTitle as="h2">{labels.tokensUnavailableTitle}</EmptyStateTitle>
        <EmptyStateDescription>{labels.tokensUnavailableBody}</EmptyStateDescription>
      </EmptyState>
    );
  }

  if (!hasAnyTokens(scoped)) {
    return (
      <EmptyState variant="compact">
        <EmptyStateMedia>
          <span className="empty-state__icon">
            <SwatchesIcon size={18} aria-hidden="true" />
          </span>
        </EmptyStateMedia>
        <EmptyStateTitle as="h2">{labels.tokensEmptyTitle}</EmptyStateTitle>
        <EmptyStateDescription>{labels.tokensEmptyBody}</EmptyStateDescription>
      </EmptyState>
    );
  }

  return (
    <div className="design-tokens" data-testid="design-tokens-view">
      <TokenContextControls
        viewports={viewports}
        viewport={activeViewport}
        onViewportChange={setViewportKey}
        themes={themes}
        theme={activeTheme}
        onThemeChange={setThemeKey}
        themeNotice={themeNotice}
      />

      <ColorsSection colors={scoped.colors} />
      <TypographySection typography={scoped.typography} typefaces={scoped.typefaces} />
      <SpacingSection spacing={scoped.spacing} baseUnitPx={scoped.baseUnitPx} />
      <RadiusSection radii={scoped.radii} />
      <BordersSurfacesSection borders={scoped.borders} surfaces={scoped.surfaces} />
      <ElevationSection elevation={scoped.elevation} />
      <ComponentsSection components={scoped.components} />

      <footer className="token-footer">
        <p className="token-footer__summary">
          {labels.provenanceSummary(
            scoped.provenance.elements,
            scoped.provenance.distinctColorValues,
            scoped.provenance.typeStyles,
          )}
        </p>
        {scoped.limitations.length > 0 ? (
          <details className="token-footer__notes">
            <summary>{labels.limitationsTitle}</summary>
            <ul>
              {scoped.limitations.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </footer>
    </div>
  );
}
