import { TrashIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { Code, FileText, Globe, Images } from "lucide-react";
import type { ReactNode } from "react";
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { type DeleteRequest, resolveHistoryStatusGroup } from "~/features/scrape/types/history";
import { scrapeModeLabel } from "~/features/scrape/types/modes";
import type { ScrapeMode } from "~/features/scrape/types/status";

const RECENT_LIMIT = 5;

function modeIcon(mode: ScrapeMode): ReactNode {
  const shared = { size: 15, strokeWidth: 1.8, "aria-hidden": true } as const;
  if (mode === "crawl") return <Globe {...shared} />;
  if (mode === "design") return <FileText {...shared} />;
  if (mode === "html") return <Code {...shared} />;
  return <Images {...shared} />;
}

function relevantStatus(
  item: ScrapeHistoryItem,
): { label: string; tone: "failed" | "processing" } | null {
  const group = resolveHistoryStatusGroup(item.status);
  if (group === "completed") return null;
  if (group === "failed") return { label: copy.history.failed, tone: "failed" };
  return { label: copy.history.processing, tone: "processing" };
}

/** Compact authorized recent records; omitted when empty or in the icon rail. */
export function AppRecent({
  items,
  hidden,
  onNavigate,
  onDelete,
}: {
  items: ReadonlyArray<ScrapeHistoryItem>;
  hidden: boolean;
  onNavigate: () => void;
  onDelete: (request: DeleteRequest) => void;
}) {
  if (hidden || items.length === 0) return null;
  const visible = items.slice(0, RECENT_LIMIT);

  return (
    <section className="app-recent" aria-labelledby="app-recent-title">
      <h2 id="app-recent-title" className="app-recent__title">
        {copy.shell.recent}
      </h2>
      <ul className="app-recent__list">
        {visible.map((item) => {
          const label = item.title?.trim() || item.domain;
          const mode = scrapeModeLabel(item.mode);
          const status = relevantStatus(item);
          const accessibleStatus = status ? `, ${status.label}` : "";
          return (
            <li key={item.id}>
              <div className="app-recent__row">
                <Link
                  to="/scrape/$id"
                  params={{ id: item.id }}
                  className="app-recent__item"
                  activeOptions={{ exact: true }}
                  activeProps={{ "aria-current": "page" }}
                  onClick={onNavigate}
                  title={`${label}\n${item.sourceUrl}\n${mode}${accessibleStatus}`}
                  aria-label={`${label}, ${mode}${accessibleStatus}`}
                >
                  <span className="app-recent__icon" aria-hidden="true">
                    {modeIcon(item.mode)}
                  </span>
                  <span className="app-recent__body">
                    <span className="app-recent__name">{label}</span>
                    <span className="app-recent__meta">
                      {mode}
                      {status ? (
                        <>
                          {" · "}
                          <span className="app-recent__status" data-tone={status.tone}>
                            {status.label}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  className="app-recent__delete"
                  aria-label={`${copy.history.deleteOne} ${label}`}
                  title={copy.history.deleteOne}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onDelete({ kind: "single", id: item.id, label });
                  }}
                >
                  <TrashIcon size={14} weight="regular" aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
