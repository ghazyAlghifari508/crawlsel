import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import type { ScrapeMode } from "~/features/scrape/types/status";
import {
  isScrapeWorkspaceTheme,
  isScrapeWorkspaceViewport,
  type ScrapeWorkspaceTheme,
  type ScrapeWorkspaceViewport,
} from "~/features/scrape/types/workspace";

const designSelects = ADVANCED_PARAMETER_GROUPS.design.flatMap((group) => group.selects);
const viewportSpec = designSelects.find((spec) => spec.key === "viewport");
const themeSpec = designSelects.find((spec) => spec.key === "theme");

interface ComposerModeOptionsProps {
  mode: ScrapeMode;
  viewport: ScrapeWorkspaceViewport;
  theme: ScrapeWorkspaceTheme;
  maxPages: number;
  maxPagesMin: number;
  maxPagesCap: number;
  onViewportChange: (viewport: ScrapeWorkspaceViewport) => void;
  onThemeChange: (theme: ScrapeWorkspaceTheme) => void;
  onMaxPagesChange: (maxPages: number) => void;
}

/** Only the controls that differ by mode live here; the URL input stays untouched. */
export function ComposerModeOptions({
  mode,
  viewport,
  theme,
  maxPages,
  maxPagesMin,
  maxPagesCap,
  onViewportChange,
  onThemeChange,
  onMaxPagesChange,
}: ComposerModeOptionsProps) {
  return (
    <>
      {mode === "design" && viewportSpec && themeSpec ? (
        <div className="composer__options" key="design">
          <label className="composer__control">
            <span>Viewport</span>
            <select
              value={viewport}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (isScrapeWorkspaceViewport(value)) onViewportChange(value);
              }}
            >
              {viewportSpec.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="composer__control">
            <span>Theme</span>
            <select
              value={theme}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (isScrapeWorkspaceTheme(value)) onThemeChange(value);
              }}
            >
              {themeSpec.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      {mode === "crawl" ? (
        <div className="composer__options" key="crawl">
          <label className="composer__control">
            <span>Max pages</span>
            <input
              type="number"
              inputMode="numeric"
              min={maxPagesMin}
              max={maxPagesCap}
              value={maxPages}
              onChange={(event) => {
                const next = event.currentTarget.valueAsNumber;
                if (!Number.isFinite(next)) return;
                onMaxPagesChange(Math.min(maxPagesCap, Math.max(maxPagesMin, Math.round(next))));
              }}
            />
          </label>
        </div>
      ) : null}
    </>
  );
}
