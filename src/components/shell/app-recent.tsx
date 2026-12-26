import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { resolveHistoryStatusGroup } from "~/features/scrape/types/history";
import { scrapeModeLabel } from "~/features/scrape/types/modes";

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function fullDate(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusLabel(status: ScrapeHistoryItem["status"]): string {
  const group = resolveHistoryStatusGroup(status);
  if (group === "completed") return copy.history.completed;
  if (group === "failed") return copy.history.failed;
  return copy.history.processing;
}

/** Compact authorized recent records; omitted until real rows exist. */
export function AppRecent({
  items,
  collapsed,
  onNavigate,
}: {
  items: ReadonlyArray<ScrapeHistoryItem>;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  if (collapsed || items.length === 0) return null;
  return (
    <section className="app-recent" aria-labelledby="app-recent-title">
      <h2 id="app-recent-title" className="app-recent__title">
        {copy.shell.recent}
      </h2>
      <ul className="app-recent__list">
        {items.map((item) => {
          const status = statusLabel(item.status);
          const mode = scrapeModeLabel(item.mode);
          const when = fullDate(item.createdAt);
          return (
            <li key={item.id}>
              <Link
                to="/scrape/$id"
                params={{ id: item.id }}
                className="app-recent__item"
                activeOptions={{ exact: true }}
                activeProps={{ "aria-current": "page" }}
                onClick={onNavigate}
                title={`${item.title ?? item.domain}\n${item.sourceUrl}\n${mode} · ${status} · ${when}`}
                aria-label={`${item.domain}, ${mode}, ${status}, ${when}`}
              >
                <span className="app-recent__item-domain">{item.domain}</span>
                <span className="app-recent__item-meta">
                  {mode} · {shortDate(item.createdAt)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
