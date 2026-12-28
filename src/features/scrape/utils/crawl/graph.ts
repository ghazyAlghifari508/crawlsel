import dagre from "dagre";
import type { CrawlGraphInput, CrawlPageStatus } from "~/features/scrape/types/crawl";
import {
  buildCrawlRelations,
  type CrawlRelationKind,
  type CrawlRelations,
  shortCrawlLabel,
} from "./relations";

export interface CrawlGraphNode {
  id: string;
  label: string;
  /** Normalized path (or hostname for the site root) shown under the label. */
  path: string;
  url: string;
  status: CrawlPageStatus;
  depth: number;
  httpStatus: number | null;
  title: string | null;
  isRoot: boolean;
  parentUrl: string | null;
  incomingCount: number;
  outgoingCount: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CrawlGraphEdge {
  from: string;
  to: string;
  kind: CrawlRelationKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  path: string;
}

export interface CrawlGraphLayout {
  nodes: CrawlGraphNode[];
  /** Edges that mirror the crawler's discovery parent relationship. */
  primaryEdges: CrawlGraphEdge[];
  /** Edges for links observed in page HTML outside the discovery tree. */
  secondaryEdges: CrawlGraphEdge[];
  /** Per-page relationship summary derived from the same observed edges. */
  relations: CrawlRelations;
  width: number;
  height: number;
}

export interface CrawlLayoutOptions {
  rankdir?: "TB" | "LR";
  nodeWidth?: number;
  nodeHeight?: number;
}

const CRAWL_GRAPH_NODE_W = 208;
const CRAWL_GRAPH_NODE_H = 58;
/** Horizontal air between siblings and vertical air between ranks. */
const CRAWL_GRAPH_GAP_X = 36;
const CRAWL_GRAPH_GAP_Y = 56;
const CRAWL_GRAPH_PAD = 32;
/** Smooth-step corner radius for discovery edges, matching the node radius. */
const CRAWL_GRAPH_EDGE_RADIUS = 10;

function crawlNodePath(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname;
    return path === "/" || !path ? parsed.hostname : path;
  } catch {
    return url;
  }
}

/**
 * Orthogonal top-down connector: leaves the parent's bottom edge, runs a
 * straight vertical trunk into the child's top edge when both share a column,
 * and otherwise turns at the midpoint between the ranks. The trunk never
 * crosses the source or target body.
 */
function buildSmoothStepPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rankdir: "TB" | "LR",
): string {
  if (rankdir === "LR") {
    if (x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`;
    const midX = (x1 + x2) / 2;
    const direction = y2 >= y1 ? 1 : -1;
    const r = Math.min(CRAWL_GRAPH_EDGE_RADIUS, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2);
    return [
      `M ${x1} ${y1}`,
      `H ${midX - r}`,
      `Q ${midX} ${y1} ${midX} ${y1 + direction * r}`,
      `V ${y2 - direction * r}`,
      `Q ${midX} ${y2} ${midX + r} ${y2}`,
      `H ${x2}`,
    ].join(" ");
  }
  if (x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const midY = (y1 + y2) / 2;
  const direction = x2 >= x1 ? 1 : -1;
  const r = Math.min(CRAWL_GRAPH_EDGE_RADIUS, Math.abs(y2 - y1) / 2, Math.abs(x2 - x1) / 2);
  return [
    `M ${x1} ${y1}`,
    `V ${midY - r}`,
    `Q ${x1} ${midY} ${x1 + direction * r} ${midY}`,
    `H ${x2 - direction * r}`,
    `Q ${x2} ${midY} ${x2} ${midY + r}`,
    `V ${y2}`,
  ].join(" ");
}

/** Places crawled pages using discovery edges only, so observed links never move nodes. */
export function layoutCrawlGraph(
  pages: ReadonlyArray<CrawlGraphInput>,
  options?: CrawlLayoutOptions,
): CrawlGraphLayout {
  if (pages.length === 0) {
    return {
      nodes: [],
      primaryEdges: [],
      secondaryEdges: [],
      relations: { primaryEdges: [], secondaryEdges: [], byUrl: new Map() },
      width: 0,
      height: 0,
    };
  }
  const rankdir = options?.rankdir ?? "TB";
  const nodeW = options?.nodeWidth ?? CRAWL_GRAPH_NODE_W;
  const nodeH = options?.nodeHeight ?? CRAWL_GRAPH_NODE_H;
  const relations = buildCrawlRelations(pages);
  const sortedPages = [...pages].sort((a, b) =>
    a.depth !== b.depth ? a.depth - b.depth : a.url.localeCompare(b.url),
  );

  // The crawl root is the persisted seed row. A depth-0 row without a parent is
  // the seed; a row with no parent found deeper is an orphan, not the root.
  const seed =
    sortedPages.find((page) => page.depth === 0 && !page.parentUrl) ??
    sortedPages.find((page) => !page.parentUrl) ??
    null;

  const g = new dagre.graphlib.Graph({ multigraph: false, compound: false });
  g.setGraph({
    rankdir,
    nodesep: CRAWL_GRAPH_GAP_X,
    ranksep: CRAWL_GRAPH_GAP_Y,
    marginx: CRAWL_GRAPH_PAD,
    marginy: CRAWL_GRAPH_PAD,
  });
  g.setDefaultEdgeLabel(() => ({}));
  for (const page of sortedPages) g.setNode(page.url, { width: nodeW, height: nodeH });
  for (const edge of relations.primaryEdges) {
    g.setEdge(edge.from, edge.to, { weight: 10, minlen: 1 });
  }
  dagre.layout(g);

  const nodes: CrawlGraphNode[] = [];
  const nodeMap = new Map<string, CrawlGraphNode>();
  for (const row of sortedPages) {
    const dNode = g.node(row.url);
    const x = Math.round(dNode ? dNode.x - nodeW / 2 : CRAWL_GRAPH_PAD);
    const y = Math.round(dNode ? dNode.y - nodeH / 2 : CRAWL_GRAPH_PAD);
    const pageRelations = relations.byUrl.get(row.url);
    const node: CrawlGraphNode = {
      id: row.url,
      label: shortCrawlLabel(row.title, row.url),
      path: crawlNodePath(row.url),
      url: row.url,
      status: row.status,
      depth: row.depth,
      httpStatus: row.httpStatus,
      title: row.title,
      isRoot: seed !== null && row.url === seed.url,
      parentUrl: row.parentUrl,
      incomingCount: pageRelations?.incomingCount ?? 0,
      outgoingCount: pageRelations?.outgoingCount ?? 0,
      x,
      y,
      w: nodeW,
      h: nodeH,
    };
    nodes.push(node);
    nodeMap.set(row.url, node);
  }

  const primaryEdges = relations.primaryEdges.flatMap((edge) => {
    const source = nodeMap.get(edge.from);
    const target = nodeMap.get(edge.to);
    if (!source || !target) return [];
    const x1 = Math.round(source.x + source.w / 2);
    const y1 = Math.round(source.y + source.h);
    const x2 = Math.round(target.x + target.w / 2);
    const y2 = Math.round(target.y);
    return [
      {
        from: edge.from,
        to: edge.to,
        kind: "primary" as const,
        x1,
        y1,
        x2,
        y2,
        path: buildSmoothStepPath(x1, y1, x2, y2, rankdir),
      },
    ];
  });
  const secondaryEdges = buildSecondaryEdges(relations.secondaryEdges, nodeMap, rankdir);
  const gInfo = g.graph();
  const maxX = Math.max(...nodes.map((node) => node.x + node.w), 0);
  const maxY = Math.max(...nodes.map((node) => node.y + node.h), 0);
  return {
    nodes,
    primaryEdges,
    secondaryEdges,
    relations,
    width: Math.max(Math.round(gInfo.width ?? 0), maxX + CRAWL_GRAPH_PAD),
    height: Math.max(Math.round(gInfo.height ?? 0), maxY + CRAWL_GRAPH_PAD),
  };
}

function buildSecondaryEdges(
  edges: ReadonlyArray<{ from: string; to: string; kind: CrawlRelationKind }>,
  nodeMap: Map<string, CrawlGraphNode>,
  rankdir: "TB" | "LR",
): CrawlGraphEdge[] {
  const result: CrawlGraphEdge[] = [];
  for (const edge of edges) {
    const source = nodeMap.get(edge.from);
    const target = nodeMap.get(edge.to);
    if (!source || !target) continue;
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    if (rankdir === "TB") {
      if (source.y < target.y) {
        x1 = Math.round(source.x + source.w / 2);
        y1 = Math.round(source.y + source.h);
        x2 = Math.round(target.x + target.w / 2);
        y2 = Math.round(target.y);
      } else if (source.y > target.y) {
        x1 = Math.round(source.x + source.w / 2);
        y1 = Math.round(source.y);
        x2 = Math.round(target.x + target.w / 2);
        y2 = Math.round(target.y + target.h);
      } else {
        const sourceIsLeft = source.x < target.x;
        x1 = Math.round(sourceIsLeft ? source.x + source.w : source.x);
        y1 = Math.round(source.y + source.h / 2);
        x2 = Math.round(sourceIsLeft ? target.x : target.x + target.w);
        y2 = Math.round(target.y + target.h / 2);
      }
    } else {
      x1 = Math.round(source.x + source.w);
      y1 = Math.round(source.y + source.h / 2);
      x2 = Math.round(target.x);
      y2 = Math.round(target.y + target.h / 2);
    }
    result.push({
      from: edge.from,
      to: edge.to,
      kind: edge.kind,
      x1,
      y1,
      x2,
      y2,
      path: buildSmoothStepPath(x1, y1, x2, y2, rankdir),
    });
  }
  return result;
}
