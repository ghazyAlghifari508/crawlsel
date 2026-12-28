import { useId } from "react";
import type { CrawlGraphEdge } from "~/features/scrape/utils/crawl/graph";

/**
 * Draws relationship lines. Discovery edges are solid; observed HTML links are
 * dashed. Selecting a page emphasizes only its own incoming and outgoing lines
 * and dims the rest, without hiding any relationship.
 */
export function CrawlSitemapEdges({
  width,
  height,
  edges,
  selectedUrl,
}: {
  width: number;
  height: number;
  edges: ReadonlyArray<CrawlGraphEdge>;
  selectedUrl: string;
}) {
  const rawId = useId();
  const prefix = `crawl-arrow-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const defaultMarker = `${prefix}-default`;
  const outMarker = `${prefix}-out`;
  const inMarker = `${prefix}-in`;
  return (
    <svg
      className="crawl-sitemap__edges"
      width={width}
      height={height}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <marker
          id={defaultMarker}
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--color-fg-tertiary)" />
        </marker>
        <marker
          id={outMarker}
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--color-fg)" />
        </marker>
        <marker
          id={inMarker}
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--color-fg-secondary)" />
        </marker>
      </defs>
      {edges.map((edge) => {
        const fromSelected = Boolean(selectedUrl && edge.from === selectedUrl);
        const toSelected = Boolean(selectedUrl && edge.to === selectedUrl);
        const observed = edge.kind !== "primary";
        let stroke = "var(--color-fg-tertiary)";
        let strokeWidth = observed ? 1.1 : 1.4;
        let opacity = observed ? 0.5 : 0.6;
        let markerEnd = `url(#${defaultMarker})`;
        if (selectedUrl) {
          if (fromSelected) {
            stroke = "var(--color-fg)";
            strokeWidth = 2;
            opacity = 1;
            markerEnd = `url(#${outMarker})`;
          } else if (toSelected) {
            stroke = "var(--color-fg-secondary)";
            strokeWidth = 2;
            opacity = 1;
            markerEnd = `url(#${inMarker})`;
          } else {
            opacity = 0.14;
          }
        }
        return (
          <path
            key={`${edge.kind}:${edge.from}->${edge.to}`}
            d={edge.path}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeOpacity={opacity}
            strokeLinecap="round"
            strokeDasharray={observed ? "5 4" : undefined}
            markerEnd={markerEnd}
            data-edge-kind={edge.kind}
            data-edge-from={edge.from}
            data-edge-to={edge.to}
          />
        );
      })}
    </svg>
  );
}
