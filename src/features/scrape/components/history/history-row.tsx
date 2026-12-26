import { ArrowRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { resolveHistoryStatusGroup } from "~/features/scrape/types/history";
import { scrapeModeLabel } from "~/features/scrape/types/modes";
import { formatTimestamp } from "~/features/scrape/utils/format-timestamp";

/** One real history row aligned to the shared activity table columns. */
export function HistoryRow({
  item,
  checked,
  onToggle,
  onDelete,
}: {
  item: ScrapeHistoryItem;
  checked: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const group = resolveHistoryStatusGroup(item.status);
  return (
    <li className="history-row">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        aria-label={`Select ${item.domain}`}
        className="history-row__check"
      />
      <div className="history-row__main">
        <p className="history-row__title">{item.title ?? item.domain}</p>
        <p className="history-row__url" title={item.sourceUrl}>
          {item.sourceUrl}
        </p>
      </div>
      <div className="history-row__meta">
        <span className="history-row__mode">{scrapeModeLabel(item.mode)}</span>
        <span className={`history-row__status status-tag status-tag--${group}`}>{item.status}</span>
        <time className="history-row__created" dateTime={item.createdAt}>
          {formatTimestamp(item.createdAt)}
        </time>
      </div>
      <div className="history-row__actions">
        <Link to="/scrape/$id" params={{ id: item.id }} className="button-ghost button--small">
          {copy.history.open}
          <ArrowRightIcon size={14} weight="bold" aria-hidden="true" />
        </Link>
        <button type="button" className="button-ghost button--small" onClick={onDelete}>
          {copy.history.deleteOne}
        </button>
      </div>
    </li>
  );
}
