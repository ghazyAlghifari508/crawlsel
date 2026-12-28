import { CircleNotchIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import { DESIGN_ENRICHMENT_MAX_ATTEMPTS } from "~/features/scrape/types/limits";

export interface DesignEnrichmentNoticeProps {
  enrichment?: "applied" | "unavailable";
  enrichmentAttempts: number;
  leaseActive: boolean;
  canRetry: boolean;
  retrying: boolean;
  retryNotice: string | null;
  onRetry: () => void;
}

/**
 * Compact contextual notice for AI enrichment states other than success.
 * Applied results render nothing. Internal validator causes stay in server
 * diagnostics and are never surfaced here.
 */
export function DesignEnrichmentNotice({
  enrichment,
  enrichmentAttempts,
  leaseActive,
  canRetry,
  retrying,
  retryNotice,
  onRetry,
}: DesignEnrichmentNoticeProps) {
  const labels = copy.designResult;
  const retryExhausted =
    enrichment === "unavailable" && enrichmentAttempts >= DESIGN_ENRICHMENT_MAX_ATTEMPTS;

  if (enrichment === "applied") return null;
  if (!leaseActive && enrichment !== "unavailable" && !retryNotice) return null;

  const message = leaseActive
    ? labels.enrichmentInProgress
    : (retryNotice ?? labels.enrichmentUnavailable);

  return (
    <div className="design-enrichment-notice" role="status" aria-live="polite">
      <div className="design-enrichment-notice__text">
        {leaseActive ? (
          <CircleNotchIcon
            size={14}
            weight="bold"
            aria-hidden="true"
            className="spin design-enrichment-notice__spinner"
          />
        ) : null}
        <span>{message}</span>
        {!leaseActive && retryExhausted ? (
          <span className="design-enrichment-notice__detail">{labels.enrichmentRetryLimit}</span>
        ) : null}
      </div>
      {canRetry && !retryExhausted && !leaseActive ? (
        <button
          type="button"
          className="button-secondary button--small design-enrichment-notice__action"
          onClick={onRetry}
          disabled={retrying}
        >
          {retrying ? labels.retryingEnrichment : labels.retryEnrichment}
        </button>
      ) : null}
    </div>
  );
}
