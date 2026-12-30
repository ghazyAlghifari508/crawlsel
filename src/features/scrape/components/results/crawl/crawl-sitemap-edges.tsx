import { useId } from "react";
import type { CrawlGraphEdge } from "~/features/scrape/utils/crawl/graph";

/**
 * Draws smooth cubic Bézier relationship curves. Discovery edges are solid
 * neutral gray; observed HTML links are dashed with a lighter open chevron so
 * cross-link direction stays clear without adding visual noise. Selecting a
 * page applies restrained emphasis to its direct edges; hovering a curve
 * emphasizes it through pure CSS without React re-renders.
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
  const activeMarker = `${prefix}-active`;
  const observedMarker = `${prefix}-observed`;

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
          viewBox="0 0 8 8"
          refX="7.5"
          refY="4"
          markerWidth="8"
          markerHeight="8"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M 1.5 1.8 L 7.5 4 L 1.5 6.2 z" fill="var(--color-fg-tertiary)" />
        </marker>
        <marker
          id={activeMarker}
          viewBox="0 0 8 8"
          refX="7.5"
          refY="4"
          markerWidth="8"
          markerHeight="8"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M 1.5 1.8 L 7.5 4 L 1.5 6.2 z" fill="var(--color-fg-secondary)" />
        </marker>
        <marker
          id={observedMarker}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="8"
          markerHeight="8"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path
            d="M 2 1.8 L 7 4 L 2 6.2"
            fill="none"
            stroke="var(--color-fg-tertiary)"
            strokeOpacity="0.65"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>
      </defs>
      {edges.map((edge) => {
        const key = `${edge.kind}:${edge.from}->${edge.to}`;
        const fromSelected = Boolean(selectedUrl && edge.from === selectedUrl);
        const toSelected = Boolean(selectedUrl && edge.to === selectedUrl);
        const observed = edge.kind !== "primary";
        let stroke = "var(--color-fg-tertiary)";
        let strokeWidth = observed ? 1.3 : 1.5;
        let opacity = observed ? 0.55 : 0.75;
        let markerEnd = observed ? `url(#${observedMarker})` : `url(#${defaultMarker})`;

        if (selectedUrl) {
          if (fromSelected) {
            stroke = "var(--color-fg-secondary)";
            strokeWidth = observed ? 1.4 : 1.6;
            opacity = observed ? 0.65 : 0.62;
            markerEnd = observed ? `url(#${observedMarker})` : `url(#${activeMarker})`;
          } else if (toSelected) {
            stroke = "var(--color-fg-secondary)";
            strokeWidth = observed ? 1.35 : 1.55;
            opacity = observed ? 0.58 : 0.56;
            markerEnd = observed ? `url(#${observedMarker})` : `url(#${activeMarker})`;
          } else {
            opacity = observed ? 0.25 : 0.32;
          }
        }

        return (
          <g key={key} className="crawl-sitemap-edge">
            <path
              className="crawl-sitemap-edge__line"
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
            <path className="crawl-sitemap-edge__hit" d={edge.path} />
          </g>
        );
      })}
    </svg>
  );
}
