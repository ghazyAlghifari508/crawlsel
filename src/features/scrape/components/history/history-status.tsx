import {
  CheckCircleIcon,
  CircleNotchIcon,
  ClockIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { ScrapeStatus } from "~/features/scrape/types/status";

type HistoryStatusTone = "completed" | "failed" | "active" | "queued";

const STATUS_LABELS: Record<ScrapeStatus, string> = {
  queued: copy.history.queued,
  capturing: copy.history.capturing,
  extracting: copy.history.extracting,
  generating: copy.history.generating,
  saving: copy.history.saving,
  completed: copy.history.completed,
  failed: copy.history.failed,
};

const STATUS_TONES: Record<ScrapeStatus, HistoryStatusTone> = {
  queued: "queued",
  capturing: "active",
  extracting: "active",
  generating: "active",
  saving: "active",
  completed: "completed",
  failed: "failed",
};

function StatusIcon({ status }: { status: ScrapeStatus }) {
  if (status === "completed") {
    return <CheckCircleIcon size={15} weight="regular" aria-hidden="true" />;
  }
  if (status === "failed") {
    return <WarningCircleIcon size={15} weight="regular" aria-hidden="true" />;
  }
  if (status === "queued") {
    return <ClockIcon size={15} weight="regular" aria-hidden="true" />;
  }
  return <CircleNotchIcon size={15} weight="bold" aria-hidden="true" className="spin" />;
}

/** Actual persisted extraction state with a small icon and readable text. */
export function HistoryStatus({ status }: { status: ScrapeStatus }) {
  return (
    <span className={`history-status history-status--${STATUS_TONES[status]}`}>
      <StatusIcon status={status} />
      <span>{STATUS_LABELS[status]}</span>
    </span>
  );
}
