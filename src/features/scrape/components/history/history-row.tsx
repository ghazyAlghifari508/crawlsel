import { ArrowRightIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { resolveHistoryStatusGroup } from "~/features/scrape/types/history";

/** One real history row: checkbox, status, mode, source and a detail link. */
export function HistoryRow({
  item,
  checked,
  onToggle,
  onDelete,
  detailHref,
}: {
  item: ScrapeHistoryItem;
  checked: boolean;
  onToggle: () => void;
  onDelete: () => void;
  detailHref: string;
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
        <p className="history-row__url">{item.sourceUrl}</p>
        <p className="history-row__meta">
          <span className={`status-tag status-tag--${group}`}>{item.status}</span>
          <span>{item.mode}</span>
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
        </p>
      </div>
      <div className="history-row__actions">
        <a className="button-ghost" href={detailHref}>
          {copy.history.open}
          <ArrowRightIcon size={14} weight="bold" aria-hidden="true" />
        </a>
        <button type="button" className="button-ghost" onClick={onDelete}>
          {copy.history.deleteOne}
        </button>
      </div>
    </li>
  );
}
