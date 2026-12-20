import { CodeIcon, FileTextIcon, ImageSquareIcon, TreeStructureIcon } from "@phosphor-icons/react";
import type { KeyboardEvent } from "react";
import { copy } from "~/config/copy";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { SCRAPE_MODE_ORDER } from "~/features/scrape/types/modes";
import type { ScrapeMode } from "~/features/scrape/types/status";

const MODE_ICONS = {
  crawl: TreeStructureIcon,
  design: FileTextIcon,
  html: CodeIcon,
  images: ImageSquareIcon,
} as const;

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
    const count = order.length;
    if (count === 0) return;
    const current = Math.max(order.indexOf(activeMode), 0);
    const next =
      event.key === "ArrowRight"
        ? order[(current + 1) % count]
        : event.key === "ArrowLeft"
          ? order[(current - 1 + count) % count]
          : event.key === "Home"
            ? order[0]
            : event.key === "End"
              ? order[count - 1]
              : undefined;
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
          const Icon = MODE_ICONS[entry.mode];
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
              <Icon size={16} weight="bold" aria-hidden="true" />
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
