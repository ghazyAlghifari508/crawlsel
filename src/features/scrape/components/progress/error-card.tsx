import { ArrowClockwiseIcon, ArrowRightIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { presentScrapeError } from "~/features/scrape/types/error-presentation";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { buildProgressView } from "~/features/scrape/types/progress";

/**
 * Failure presentation from persisted metadata: typed copy, retry eligibility
 * from the shared retry policy, and a countdown only when the server recorded
 * an actual cooldown. The error code and the stage that failed stay visible;
 * no raw exception is ever rendered.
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
  // The label comes from the mode's own lifecycle stage that actually failed;
  // a stage the mode never runs (or a queued start) is never named.
  const failedAt = detail.metadata.failedAtStage;
  const failedStage =
    detail.status === "failed" && failedAt !== undefined && failedAt !== "queued"
      ? (buildProgressView(detail).stages.find(
          (stage) => stage.state === "failed" && stage.status === failedAt,
        )?.label ?? null)
      : null;
  const countdown =
    presentation.retryAfterRemaining && presentation.retryAfterRemaining > 0
      ? copy.detail.retryAvailableIn(presentation.retryAfterRemaining)
      : null;
  const hint = presentation.retryHint
    ? countdown
      ? `${presentation.retryHint} ${countdown}`
      : presentation.retryHint
    : countdown;

  return (
    <section className="error-card" aria-labelledby="error-card-title">
      <div className="error-card__head">
        <span className="error-card__icon" aria-hidden="true">
          <WarningCircleIcon size={16} weight="regular" />
        </span>
        <div className="error-card__heading">
          <h2 id="error-card-title" className="error-card__title">
            {presentation.title}
          </h2>
          <p className="error-card__guidance">{presentation.guidance}</p>
        </div>
      </div>
      {hint ? <p className="error-card__hint">{hint}</p> : null}
      <dl className="error-card__meta">
        <div>
          <dt>{copy.detail.errorCode}</dt>
          <dd>{presentation.errorCode}</dd>
        </div>
        {failedStage ? (
          <div>
            <dt>{copy.detail.failedAt}</dt>
            <dd className="error-card__stage">{failedStage}</dd>
          </div>
        ) : null}
      </dl>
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
    </section>
  );
}
