import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import type { CrawlPageRelations, CrawlRelatedPage } from "~/features/scrape/utils/crawl/relations";

/** Summary of the page selected in the sitemap, listing observed relationships. */
export function CrawlSitemapSelection({
  page,
  relations,
  pageIdByUrl,
  showAdditional,
  onToggleAdditional,
  onSelect,
  onViewDetails,
}: {
  page: CrawlPageSummary | null;
  relations: CrawlPageRelations | null;
  pageIdByUrl: ReadonlyMap<string, string>;
  showAdditional: boolean;
  onToggleAdditional: () => void;
  onSelect: (id: string) => void;
  onViewDetails?: () => void;
}) {
  if (!page || !relations) {
    return (
      <div className="crawl-sitemap__selection crawl-sitemap__selection--empty">
        <p className="crawl-detail__muted">{copy.crawlResult.sitemap.selectPrompt}</p>
      </div>
    );
  }
  const title = page.title?.trim() ? page.title.trim() : relations.label;
  return (
    <div className="crawl-sitemap__selection">
      <div className="crawl-sitemap__selection-head">
        <div className="crawl-sitemap__selection-copy">
          <p className="crawl-sitemap__selected">
            <strong>{copy.crawlResult.sitemap.selected}:</strong> {title}
          </p>
          <p className="crawl-sitemap__selection-meta">
            {relations.foundFrom
              ? copy.crawlResult.sitemap.foundFrom(relations.foundFrom.label)
              : copy.crawlResult.sitemap.startingPage}
            {", "}
            <span>{copy.crawlResult.sitemap.outgoing(relations.outgoingCount)}</span>
            {", "}
            <span>{copy.crawlResult.sitemap.incoming(relations.incomingCount)}</span>
          </p>
          <p className="crawl-sitemap__selection-url" title={page.url}>
            {page.url}
          </p>
        </div>
        <div className="crawl-sitemap__selection-actions">
          {relations.additionalCount > 0 ? (
            <button
              type="button"
              className="button-secondary crawl-sitemap__action"
              onClick={onToggleAdditional}
              aria-expanded={showAdditional}
            >
              {showAdditional
                ? copy.crawlResult.sitemap.hideAdditional
                : copy.crawlResult.sitemap.showAdditional(relations.additionalCount)}
            </button>
          ) : null}
          {onViewDetails ? (
            <button
              type="button"
              className="button-secondary crawl-sitemap__action"
              onClick={onViewDetails}
            >
              {copy.crawlResult.sitemap.viewDetails}
            </button>
          ) : null}
        </div>
      </div>
      {showAdditional && relations.additionalCount > 0 ? (
        <div className="crawl-sitemap__additional">
          <RelationList
            title={copy.crawlResult.sitemap.additionalOutgoing(relations.additionalOutgoing.length)}
            items={relations.additionalOutgoing}
            pageIdByUrl={pageIdByUrl}
            onSelect={onSelect}
          />
          <RelationList
            title={copy.crawlResult.sitemap.additionalIncoming(relations.additionalIncoming.length)}
            items={relations.additionalIncoming}
            pageIdByUrl={pageIdByUrl}
            onSelect={onSelect}
          />
        </div>
      ) : null}
    </div>
  );
}

function RelationList({
  title,
  items,
  pageIdByUrl,
  onSelect,
}: {
  title: string;
  items: ReadonlyArray<CrawlRelatedPage>;
  pageIdByUrl: ReadonlyMap<string, string>;
  onSelect: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="crawl-sitemap__relations">
      <p className="crawl-sitemap__relations-title">{title}</p>
      <ul className="crawl-sitemap__relations-list">
        {items.map((item) => {
          const id = pageIdByUrl.get(item.url);
          if (!id) return null;
          return (
            <li key={item.url}>
              <button
                type="button"
                className="crawl-sitemap__relation-button"
                onClick={() => onSelect(id)}
                title={item.title ?? item.url}
              >
                {item.label}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
