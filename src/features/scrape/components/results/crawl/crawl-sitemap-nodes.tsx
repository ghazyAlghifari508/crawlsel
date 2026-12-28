import { useMemo } from "react";
import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import type { CrawlGraphNode } from "~/features/scrape/utils/crawl/graph";
import { crawlStatusText } from "./crawl-page-status";

/**
 * One readable page per node: the captured title (or path) over its normalized
 * path, with status carried by an accessible label and a restrained semantic
 * edge instead of badges. Selection is a hairline accent, not a focus ring.
 */
export function CrawlSitemapNodes({
  pages,
  nodes,
  selectedId,
  onSelect,
  onOpenDetails,
}: {
  pages: ReadonlyArray<CrawlPageSummary>;
  nodes: ReadonlyArray<CrawlGraphNode>;
  selectedId: string;
  onSelect: (id: string) => void;
  onOpenDetails?: (id: string) => void;
}) {
  const byUrl = useMemo(() => {
    const map = new Map<string, CrawlPageSummary>();
    for (const row of pages) map.set(row.url, row);
    return map;
  }, [pages]);
  const labels = copy.crawlResult.sitemap;

  return (
    <>
      {nodes.map((node) => {
        const row = byUrl.get(node.url);
        if (!row) return null;
        const selected = row.id === selectedId;
        const statusText = crawlStatusText(row.status);
        const classes = [
          "crawl-sitemap-node",
          `crawl-sitemap-node--${row.status}`,
          node.isRoot ? "crawl-sitemap-node--root" : "",
          selected ? "crawl-sitemap-node--selected" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <div
            key={node.url}
            className={classes}
            style={{ left: node.x, top: node.y, width: node.w, height: node.h }}
          >
            <button
              type="button"
              className="crawl-sitemap-node__main"
              onClick={() => {
                onSelect(row.id);
                onOpenDetails?.(row.id);
              }}
              aria-pressed={selected}
              aria-label={labels.nodeLabel(node.label, statusText, node.isRoot)}
              title={labels.nodeTooltip(
                row.title,
                row.url,
                statusText,
                row.depth,
                labels.nodeLinks(node.incomingCount, node.outgoingCount),
              )}
            >
              <span className="crawl-sitemap-node__label">{node.label}</span>
              <span className="crawl-sitemap-node__path">{node.path}</span>
            </button>
          </div>
        );
      })}
    </>
  );
}
