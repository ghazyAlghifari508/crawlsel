import { ArrowRightIcon, GlobeSimpleIcon } from "@phosphor-icons/react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { scrapeModeCompactLabel } from "~/features/scrape/types/modes";
import { formatTimestamp } from "~/features/scrape/utils/format-timestamp";
import { ModeIcon } from "../shared/mode-icon";
import { HistoryStatus } from "./history-status";

/** One extraction row aligned to the shared History table columns. */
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
    <tr className="history-table__row" onClick={handleRowClick}>
      <td className="history-table__check-cell">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-label={`Select ${item.domain}`}
          className="history-table__check"
        />
      </td>
      <td className="history-table__website">
        <div className="history-table__website-main">
          <span className="history-table__site-icon" aria-hidden="true">
            <GlobeSimpleIcon size={17} weight="regular" />
          </span>
          <span className="history-table__website-copy">
            <span
              className="history-table__website-title"
              title={trimmedTitle ? primary : item.sourceUrl}
            >
              {primary}
            </span>
            {secondary ? (
              <span className="history-table__website-domain" title={item.sourceUrl}>
                {secondary}
              </span>
            ) : null}
          </span>
        </div>
      </td>
      <td className="history-table__mode">
        <span className="history-table__mode-label">
          <ModeIcon mode={item.mode} size={15} />
          <span>{scrapeModeCompactLabel(item.mode)}</span>
        </span>
      </td>
      <td className="history-table__status">
        <HistoryStatus status={item.status} />
      </td>
      <td className="history-table__date">
        <time dateTime={item.createdAt}>{formatTimestamp(item.createdAt)}</time>
      </td>
      <td className="history-table__actions">
        <div className="history-table__actions-wrap">
          <Link
            to="/scrape/$id"
            params={{ id: item.id }}
            className="button-ghost button--small history-table__open"
          >
            {copy.history.open}
            <ArrowRightIcon size={14} weight="bold" aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="button-ghost button--small history-table__delete"
            onClick={onDelete}
          >
            {copy.history.deleteOne}
          </button>
        </div>
      </td>
    </tr>
  );
}
