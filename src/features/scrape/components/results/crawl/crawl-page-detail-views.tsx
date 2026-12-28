import { copy } from "~/config/copy";
import type { CrawlPageDetail, CrawlPageSummary } from "~/features/scrape/types/crawl";
import { crawlUrlPath } from "~/features/scrape/utils/crawl/url-label";
import { safeHttpUrl } from "~/lib/safe-url";
import { crawlStatusText } from "./crawl-page-status";

type DetailTab = "overview" | "content" | "headings" | "links" | "images";

function OccurrenceKeys() {
  return new Map<string, number>();
}

interface HeadingEntry {
  key: string;
  level: number | null;
  text: string;
}

/** Captured headings with stable keys even when the same text repeats. */
function headingEntries(content: NonNullable<CrawlPageDetail["content"]>): HeadingEntry[] {
  const seen = OccurrenceKeys();
  return content.headings.map((text, position) => {
    const level = content.headingLevels?.[position]?.level ?? null;
    const base = `${level ?? "h"}-${text}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: count === 0 ? base : `${base}#${count}`, level, text };
  });
}

function uniqueKeys(items: ReadonlyArray<string>): string[] {
  const seen = OccurrenceKeys();
  return items.map((item) => {
    const count = seen.get(item) ?? 0;
    seen.set(item, count + 1);
    return count === 0 ? item : `${item}#${count}`;
  });
}

/**
 * The five page detail views. Every value comes from the persisted crawl row or
 * its stored page content; unsupported data renders an explicit empty state
 * instead of a fabricated value.
 */
export function CrawlPageDetailViews({
  page,
  detail,
  tab,
  panelId,
}: {
  page: CrawlPageSummary;
  detail: CrawlPageDetail | null;
  tab: DetailTab;
  panelId: string;
}) {
  const labels = copy.crawlResult.detail;
  const content = detail?.content ?? null;
  const panelProps = (value: DetailTab) => ({
    id: `${panelId}-${value}-panel`,
    role: "tabpanel" as const,
    "aria-labelledby": `${panelId}-${value}-tab`,
    hidden: tab !== value,
    className: "crawl-drawer__panel-body",
  });

  return (
    <>
      <div {...panelProps("overview")}>
        <dl className="crawl-facts">
          <div className="crawl-facts__row">
            <dt>{labels.status}</dt>
            <dd>{crawlStatusText(page.status)}</dd>
          </div>
          <div className="crawl-facts__row">
            <dt>{labels.http}</dt>
            <dd>{page.httpStatus ?? "—"}</dd>
          </div>
          <div className="crawl-facts__row">
            <dt>{labels.depth}</dt>
            <dd>{page.depth}</dd>
          </div>
          <div className="crawl-facts__row">
            <dt>{labels.path}</dt>
            <dd className="crawl-facts__mono">{crawlUrlPath(page.url)}</dd>
          </div>
          <div className="crawl-facts__row">
            <dt>{labels.discoveredFrom}</dt>
            <dd className="crawl-facts__mono">
              {page.parentUrl ? crawlUrlPath(page.parentUrl) : labels.startingPage}
            </dd>
          </div>
          {content ? (
            <>
              <div className="crawl-facts__row">
                <dt>{labels.description}</dt>
                <dd>{content.description ?? labels.descriptionUnavailable}</dd>
              </div>
              <div className="crawl-facts__row">
                <dt>{labels.outgoing}</dt>
                <dd>{labels.outgoingCount(content.outgoingPages?.length ?? 0)}</dd>
              </div>
            </>
          ) : null}
        </dl>
      </div>

      <div {...panelProps("content")}>
        {content && content.text.length > 0 ? (
          <div className="crawl-prose">{content.text}</div>
        ) : (
          <p className="crawl-drawer__muted">{labels.contentEmpty}</p>
        )}
      </div>

      <div {...panelProps("headings")}>
        {content && content.headings.length > 0 ? (
          <ol className="crawl-headings">
            {headingEntries(content).map((entry) => (
              <li
                key={entry.key}
                className="crawl-headings__item"
                data-level={entry.level ?? undefined}
              >
                <span className="crawl-headings__level">
                  {typeof entry.level === "number" ? `H${entry.level}` : "—"}
                </span>
                <span className="crawl-headings__text">{entry.text}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="crawl-drawer__muted">{labels.headingsEmpty}</p>
        )}
      </div>

      <div {...panelProps("links")}>
        <CrawlLinkGroups content={content} />
      </div>

      <div {...panelProps("images")}>
        {content && content.images.length > 0 ? (
          <>
            <p className="crawl-drawer__muted">{labels.imagesNote}</p>
            <ul className="crawl-link-list">
              {uniqueKeys(content.images).map((key, position) => {
                const image = content.images[position] ?? "";
                const href = safeHttpUrl(image);
                return (
                  <li key={key} className="crawl-link-list__item">
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {image}
                      </a>
                    ) : (
                      image
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="crawl-drawer__muted">{labels.imagesEmpty}</p>
        )}
      </div>
    </>
  );
}

function CrawlLinkGroups({ content }: { content: CrawlPageDetail["content"] }) {
  const labels = copy.crawlResult.detail;
  if (!content) return <p className="crawl-drawer__muted">{labels.linksEmpty}</p>;
  const internal = content.internalLinks ?? [];
  const external = content.externalLinks ?? [];
  const all = internal.length === 0 && external.length === 0 ? content.links : [];
  if (internal.length === 0 && external.length === 0 && all.length === 0) {
    return <p className="crawl-drawer__muted">{labels.linksEmpty}</p>;
  }
  return (
    <div className="crawl-link-groups">
      {internal.length > 0 ? (
        <LinkGroup title={labels.internalLinks(internal.length)} links={internal} />
      ) : null}
      {external.length > 0 ? (
        <LinkGroup title={labels.externalLinks(external.length)} links={external} />
      ) : null}
      {all.length > 0 ? <LinkGroup title={labels.linksEmpty} links={all} /> : null}
    </div>
  );
}

function LinkGroup({ title, links }: { title: string; links: ReadonlyArray<string> }) {
  return (
    <section className="crawl-link-group">
      <h3 className="crawl-link-group__title">{title}</h3>
      <ul className="crawl-link-list">
        {uniqueKeys(links).map((key, position) => {
          const link = links[position] ?? "";
          const href = safeHttpUrl(link);
          const label = crawlUrlPath(link);
          return (
            <li key={key} className="crawl-link-list__item">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" title={link}>
                  {label}
                </a>
              ) : (
                label
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
