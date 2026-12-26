import {
  COMPOSER_ACTION_LABELS,
  COMPOSER_MODE_ORDER,
} from "~/features/scrape/components/composer/composer-config";
import type { ScrapeMode } from "~/features/scrape/types/status";

/**
 * The hidden sizers reserve the widest action label, so changing modes swaps
 * the visible label without a width jump. The keyed label handles the
 * restrained opacity/position transition.
 */
export function ComposerAction({ mode, disabled }: { mode: ScrapeMode; disabled: boolean }) {
  return (
    <button type="submit" className="button-primary composer__submit" disabled={disabled}>
      <span className="composer__submit-labels" aria-hidden="true">
        {COMPOSER_MODE_ORDER.map((entry) => (
          <span key={entry} className="composer__submit-sizer">
            {COMPOSER_ACTION_LABELS[entry]}
          </span>
        ))}
      </span>
      <span key={mode} className="composer__submit-label">
        {COMPOSER_ACTION_LABELS[mode]}
      </span>
    </button>
  );
}
