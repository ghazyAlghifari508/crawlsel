import { ArrowClockwiseIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { presentScrapeError } from "~/features/scrape/types/error-presentation";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";

/**
 * Failure presentation from persisted metadata: typed copy, retry eligibility
 * from the shared retry policy, and a countdown only when the server recorded
 * an actual cooldown deadline.
 */
export function ErrorCard({
  detail,
  now,
  retrying,
  onRetry,
}: {
  detail: ScrapeDetail;
  now: number;
  retrying: boolean;
  onRetry: () => void;
}) {
  const presentation = presentScrapeError({
    metadata: detail.metadata,
    status: detail.status,
    maxActiveJobs: SCRAPE_LIMITS.maxActiveJobs,
    now,
  });
  return (
    <section className="error-card" aria-labelledby="error-card-title">
      <h2 id="error-card-title" className="error-card__title">
        {presentation.title}
      </h2>
      <p className="error-card__guidance">{presentation.guidance}</p>
      {presentation.retryHint ? (
        <p className="error-card__hint">{presentation.retryHint}</p>
      ) : presentation.retryAfterRemaining && presentation.retryAfterRemaining > 0 ? (
        <p className="error-card__hint">Retry available in {presentation.retryAfterRemaining}s.</p>
      ) : null}
      <div className="error-card__actions">
        {presentation.retryable ? (
          <button type="button" className="button-primary" onClick={onRetry} disabled={retrying}>
            <ArrowClockwiseIcon
              size={16}
              weight="bold"
              aria-hidden="true"
              className={retrying ? "spin" : undefined}
            />
            {retrying ? copy.detail.retrying : copy.detail.retry}
          </button>
        ) : null}
        <Link to="/scrape" search={{ mode: detail.mode }} className="button-secondary">
          {copy.detail.openWorkspace}
          <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
        </Link>
      </div>
      <details className="error-card__details">
        <summary>Technical detail</summary>
        <p>{presentation.technicalDetail}</p>
      </details>
    </section>
  );
}
