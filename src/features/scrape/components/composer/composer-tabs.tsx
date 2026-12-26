import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { useTabIndicator } from "~/components/ui/use-tab-indicator";
import { copy } from "~/config/copy";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { COMPOSER_FIRST_MODE, COMPOSER_MODE_ORDER, COMPOSER_TAB_LABELS } from "./composer-config";

interface ComposerTabsProps {
  mode: ScrapeMode;
  panelId: string;
  /** Prefixes tab ids so two composers can coexist on one page. */
  idPrefix: string;
  onModeChange: (mode: ScrapeMode) => void;
}

/**
 * One moving active surface behind four content-sized tabs. The measured
 * indicator keeps the convex tab corners and concave body joins attached while
 * it slides and resizes; the tabs themselves stay transparent and only
 * transition their text/icon colors.
 */
export function ComposerTabs({ mode, panelId, idPrefix, onModeChange }: ComposerTabsProps) {
  const { tabsRef, indicator, animated } = useTabIndicator(mode, "data-composer-tab");
  const ready = indicator !== null;

  function onTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, COMPOSER_MODE_ORDER, mode);
    if (!next) return;
    event.preventDefault();
    onModeChange(next);
    window.requestAnimationFrame(() => {
      document.getElementById(`${idPrefix}-${next}-tab`)?.focus();
    });
  }

  return (
    <div
      ref={tabsRef}
      role="tablist"
      aria-label={copy.workspace.form.modeLabel}
      className="composer__tabs"
      data-ready={ready ? "true" : "false"}
    >
      <span
        aria-hidden="true"
        className="composer__indicator"
        data-first={mode === COMPOSER_FIRST_MODE ? "true" : "false"}
        data-ready={ready ? "true" : "false"}
        data-animate={animated ? "true" : "false"}
        style={
          indicator
            ? { transform: `translateX(${indicator.x}px)`, width: `${indicator.width}px` }
            : undefined
        }
      />
      {COMPOSER_MODE_ORDER.map((entry) => (
        <button
          key={entry}
          id={`${idPrefix}-${entry}-tab`}
          type="button"
          role="tab"
          aria-selected={entry === mode}
          aria-controls={panelId}
          tabIndex={entry === mode ? 0 : -1}
          className="composer__tab"
          data-composer-tab={entry}
          onClick={() => onModeChange(entry)}
          onKeyDown={onTabKeyDown}
        >
          <span className="composer__tab-icon">
            <ModeIcon mode={entry} />
          </span>
          <span className="composer__tab-label">{COMPOSER_TAB_LABELS[entry]}</span>
        </button>
      ))}
    </div>
  );
}
