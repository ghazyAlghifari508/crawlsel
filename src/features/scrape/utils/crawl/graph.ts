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

const CRAWL_GRAPH_NODE_W = 220;
const CRAWL_GRAPH_NODE_H = 62;
/** Horizontal air between siblings and vertical air between ranks for smooth curves. */
const CRAWL_GRAPH_GAP_X = 36;
const CRAWL_GRAPH_GAP_Y = 80;
const CRAWL_GRAPH_PAD = 32;
/** Curvature constant matching XYFlow's cubic Bézier offset scaling for reverse spans. */
const CRAWL_BEZIER_CURVATURE = 0.25;
const CRAWL_SAME_RANK_ARC_MIN = 44;
const CRAWL_SAME_RANK_ARC_MAX = 110;
const CRAWL_SAME_RANK_ARC_RATIO = 0.08;

type CrawlEdgeSide = "top" | "right" | "bottom" | "left";

interface EdgeAnchor {
  x: number;
  y: number;
  side: CrawlEdgeSide;
}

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
 * Control-point offset modeled after XYFlow's MIT cubic Bézier formulation:
 * positive forward separation uses half the distance (keeping curves strictly
 * monotonic with zero overshoot); negative spans scale gently with sqrt.
 */
function calculateControlOffset(distance: number, curvature = CRAWL_BEZIER_CURVATURE): number {
  if (distance >= 0) return 0.5 * distance;
  return curvature * 25 * Math.sqrt(-distance);
}

function controlPointForSide(
  side: CrawlEdgeSide,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): [number, number] {
  switch (side) {
    case "left":
      return [x1 - calculateControlOffset(x1 - x2), y1];
    case "right":
      return [x1 + calculateControlOffset(x2 - x1), y1];
    case "top":
      return [x1, y1 - calculateControlOffset(y1 - y2)];
    case "bottom":
      return [x1, y1 + calculateControlOffset(y2 - y1)];
  }
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Smooth cubic Bézier connector between two anchors. For same-rank bottom-to-
 * bottom observed links spanning across intermediate siblings, curves gently
 * downward beneath the row instead of slicing through node labels.
 */
function buildBezierEdgePath(source: EdgeAnchor, target: EdgeAnchor): string {
  if (source.side === "bottom" && target.side === "bottom" && source.y === target.y) {
    const dx = Math.abs(target.x - source.x);
    const sag = Math.min(
      CRAWL_SAME_RANK_ARC_MAX,
      Math.max(CRAWL_SAME_RANK_ARC_MIN, dx * CRAWL_SAME_RANK_ARC_RATIO),
    );
    const ctrlY = roundCoord(source.y + sag);
    const inset = roundCoord(dx * 0.25);
    const ctrlX1 = roundCoord(source.x + (target.x >= source.x ? inset : -inset));
    const ctrlX2 = roundCoord(target.x + (target.x >= source.x ? -inset : inset));
    return `M ${source.x},${source.y} C ${ctrlX1},${ctrlY} ${ctrlX2},${ctrlY} ${target.x},${target.y}`;
  }
  const [c1x, c1y] = controlPointForSide(source.side, source.x, source.y, target.x, target.y);
  const [c2x, c2y] = controlPointForSide(target.side, target.x, target.y, source.x, source.y);
  return `M ${source.x},${source.y} C ${roundCoord(c1x)},${roundCoord(c1y)} ${roundCoord(c2x)},${roundCoord(c2y)} ${target.x},${target.y}`;
}

function anchorPoint(node: CrawlGraphNode, side: CrawlEdgeSide): EdgeAnchor {
  switch (side) {
    case "top":
      return { x: Math.round(node.x + node.w / 2), y: Math.round(node.y), side };
    case "bottom":
      return { x: Math.round(node.x + node.w / 2), y: Math.round(node.y + node.h), side };
    case "left":
      return { x: Math.round(node.x), y: Math.round(node.y + node.h / 2), side };
    case "right":
      return { x: Math.round(node.x + node.w), y: Math.round(node.y + node.h / 2), side };
  }
}

function resolveEdgeAnchors(
  source: CrawlGraphNode,
  target: CrawlGraphNode,
  rankdir: "TB" | "LR",
  allowRowArc: boolean,
): { source: EdgeAnchor; target: EdgeAnchor } {
  if (rankdir === "LR") {
    if (source.x < target.x) {
      return { source: anchorPoint(source, "right"), target: anchorPoint(target, "left") };
    }
    if (source.x > target.x) {
      return { source: anchorPoint(source, "left"), target: anchorPoint(target, "right") };
    }
    const sourceAbove = source.y < target.y;
    return {
      source: anchorPoint(source, sourceAbove ? "bottom" : "top"),
      target: anchorPoint(target, sourceAbove ? "top" : "bottom"),
    };
  }
  if (source.y < target.y) {
    return { source: anchorPoint(source, "bottom"), target: anchorPoint(target, "top") };
  }
  if (source.y > target.y) {
    return { source: anchorPoint(source, "top"), target: anchorPoint(target, "bottom") };
  }
  const sourceCenterX = source.x + source.w / 2;
  const targetCenterX = target.x + target.w / 2;
  if (allowRowArc && Math.abs(targetCenterX - sourceCenterX) > source.w + CRAWL_GRAPH_GAP_X + 24) {
    return { source: anchorPoint(source, "bottom"), target: anchorPoint(target, "bottom") };
  }
  const sourceIsLeft = source.x < target.x;
  return {
    source: anchorPoint(source, sourceIsLeft ? "right" : "left"),
    target: anchorPoint(target, sourceIsLeft ? "left" : "right"),
  };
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
    const { source: start, target: end } = resolveEdgeAnchors(source, target, rankdir, false);
    return [
      {
        from: edge.from,
        to: edge.to,
        kind: "primary" as const,
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        path: buildBezierEdgePath(start, end),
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
    const { source: start, target: end } = resolveEdgeAnchors(source, target, rankdir, true);
    result.push({
      from: edge.from,
      to: edge.to,
      kind: edge.kind,
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      path: buildBezierEdgePath(start, end),
    });
  }
  return result;
}
