import type { KeyboardEvent } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { copy } from "~/config/copy";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { SCRAPE_MODE_ORDER } from "~/features/scrape/types/modes";
import type { ScrapeMode } from "~/features/scrape/types/status";

/**
 * Accessible tab list in the verified reference order. Selection is controlled
 * by the route search parameter; arrow/Home/End keys move both focus and
 * selection, and they follow the same order the tabs are rendered in.
 */
export function ModeSwitcher({
  modes,
  activeMode,
  onModeChange,
}: {
  modes: readonly ScrapeModeInfo[];
  activeMode: ScrapeMode;
  onModeChange: (mode: ScrapeMode) => void;
}) {
  const ordered = [...modes].sort(
    (a, b) => SCRAPE_MODE_ORDER.indexOf(a.mode) - SCRAPE_MODE_ORDER.indexOf(b.mode),
  );
  const order = ordered.map((entry) => entry.mode);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, order, activeMode);
    if (!next) return;
    event.preventDefault();
    onModeChange(next);
    requestAnimationFrame(() => document.getElementById(`${next}-tab`)?.focus());
  }

  const active =
    ordered.find((entry) => entry.mode === activeMode) ??
    ordered.find((entry) => entry.mode === "design") ??
    ordered[0];

  return (
    <div className="mode-switcher">
      <div
        role="tablist"
        aria-label={copy.workspace.form.modeLabel}
        className="mode-switcher__list"
      >
        {ordered.map((entry) => {
          const selected = entry.mode === activeMode;
          return (
            <button
              key={entry.mode}
              id={`${entry.mode}-tab`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="extraction-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onModeChange(entry.mode)}
              onKeyDown={onKeyDown}
              className="mode-switcher__tab"
            >
              <ModeIcon mode={entry.mode} />
              {entry.label}
              {entry.available ? null : (
                <span className="mode-switcher__pending">{copy.workspace.form.unavailable}</span>
              )}
            </button>
          );
        })}
      </div>
      {active ? <p className="mode-switcher__description">{active.description}</p> : null}
    </div>
  );
}
