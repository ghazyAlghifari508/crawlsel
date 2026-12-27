import {
  CaretDownIcon,
  CheckCircleIcon,
  CircleNotchIcon,
  ClockIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useId, useState } from "react";
import { copy } from "~/config/copy";
import type { ScrapeStatusSnapshot } from "~/features/scrape/types/detail";
import { buildProgressView, type ProgressSummaryTone } from "~/features/scrape/types/progress";
import { StageList } from "./stage-list";

function SummaryIcon({ tone }: { tone: ProgressSummaryTone }) {
  if (tone === "queued") return <ClockIcon size={17} weight="regular" aria-hidden="true" />;
  if (tone === "running") return <CircleNotchIcon size={17} weight="bold" aria-hidden="true" />;
  if (tone === "done") return <CheckCircleIcon size={17} weight="regular" aria-hidden="true" />;
  return <WarningCircleIcon size={17} weight="regular" aria-hidden="true" />;
}

/**
 * Compact progress presentation for one extraction. Polling is owned by the
 * detail view; expansion state stays local so it survives polling updates.
 */
export function ProgressView({ current }: { current: ScrapeStatusSnapshot }) {
  const [expanded, setExpanded] = useState(true);
  const headingId = useId();
  const panelId = useId();
  const progress = buildProgressView(current);

  return (
    <section className="progress" aria-labelledby={headingId}>
      <h2 id={headingId} className="progress__heading">
        {copy.progress.heading}
      </h2>
      <button
        type="button"
        className="progress__summary"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((value) => !value)}
      >
        <span
          className="progress__summary-icon"
          data-tone={progress.summaryTone}
          aria-hidden="true"
        >
          <SummaryIcon tone={progress.summaryTone} />
        </span>
        <span className="progress__summary-label">{progress.summaryLabel}</span>
        <span className="progress__summary-tail">
          <span className="progress__segments" aria-hidden="true">
            {progress.stages.map((stage) => (
              <span key={stage.key} className="progress__segment" data-state={stage.state} />
            ))}
          </span>
          <CaretDownIcon
            size={14}
            weight="bold"
            aria-hidden="true"
            className={expanded ? "progress__chevron progress__chevron--open" : "progress__chevron"}
          />
        </span>
        <span className="visually-hidden">
          {expanded ? copy.progress.hideDetails : copy.progress.showDetails}
        </span>
      </button>
      <div
        id={panelId}
        className="progress__details"
        data-expanded={expanded ? "true" : "false"}
        aria-hidden={expanded ? undefined : true}
        inert={!expanded}
      >
        <div className="progress__details-inner">
          <StageList stages={progress.stages} />
        </div>
      </div>
      <span className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {progress.announcement}
      </span>
    </section>
  );
}
