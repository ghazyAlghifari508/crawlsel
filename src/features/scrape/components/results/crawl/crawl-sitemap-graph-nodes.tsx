import { useMemo } from "react";
import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import type { CrawlGraphNode } from "~/features/scrape/utils/crawl/graph";
import { crawlStatusMark, crawlStatusText } from "./crawl-page-status";

export function CrawlSitemapNodes({
  pages,
  nodes,
  selectedId,
  onSelect,
}: {
  pages: ReadonlyArray<CrawlPageSummary>;
  nodes: ReadonlyArray<CrawlGraphNode>;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const byUrl = useMemo(() => {
    const map = new Map<string, CrawlPageSummary>();
    for (const row of pages) map.set(row.url, row);
    return map;
  }, [pages]);

  return (
    <>
      {nodes.map((node) => {
        const row = byUrl.get(node.url);
        if (!row) return null;
        const selected = row.id === selectedId;
        const statusText = crawlStatusText(row.status);
        return (
          <button
            key={node.url}
            type="button"
            onClick={() => onSelect(row.id)}
            aria-pressed={selected}
            aria-label={`${node.label}, ${statusText}`}
            title={`${copy.crawlResult.sitemap.nodeTooltip(row.title, row.url, statusText, row.depth)} · ${copy.crawlResult.sitemap.nodeLinks(node.incomingCount, node.outgoingCount)}`}
            className={
              selected ? "crawl-sitemap-node crawl-sitemap-node--selected" : "crawl-sitemap-node"
            }
            style={{
              left: node.x,
              top: node.y,
              width: node.w,
              height: node.h,
            }}
          >
            <span className="crawl-sitemap-node__top">
              <span className={`crawl-status crawl-status--${row.status}`}>
                <span aria-hidden="true">{crawlStatusMark(row.status)}</span>
                <span className="crawl-sitemap-node__label">{node.label}</span>
              </span>
              {node.isRoot ? (
                <span className="crawl-sitemap-node__badge">
                  {copy.crawlResult.sitemap.startBadge}
                </span>
              ) : null}
            </span>
            <span className="crawl-sitemap-node__bottom">
              <span>{copy.crawlResult.sitemap.depth(row.depth)}</span>
              <span>
                {copy.crawlResult.sitemap.nodeLinks(node.incomingCount, node.outgoingCount)}
              </span>
            </span>
          </button>
        );
      })}
    </>
  );
}
