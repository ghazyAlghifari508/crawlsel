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
  points: Array<{ x: number; y: number }>;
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

const CRAWL_GRAPH_NODE_W = 200;
const CRAWL_GRAPH_NODE_H = 64;
const CRAWL_GRAPH_GAP_X = 48;
const CRAWL_GRAPH_GAP_Y = 64;
const CRAWL_GRAPH_PAD = 48;

function buildCubicPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rankdir: "TB" | "LR",
): string {
  if (rankdir === "TB") {
    const midY = (y1 + y2) / 2;
    return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
  }
  const midX = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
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
      url: row.url,
      status: row.status,
      depth: row.depth,
      httpStatus: row.httpStatus,
      title: row.title,
      isRoot: row.depth === 0 || !row.parentUrl,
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

  const primaryEdgePoints = new Map<string, Array<{ x: number; y: number }>>();
  for (const edge of relations.primaryEdges) {
    const dEdge = g.edge(edge.from, edge.to);
    const raw = dEdge?.points ?? [];
    primaryEdgePoints.set(
      `${edge.from} -> ${edge.to}`,
      raw.map((point) => ({ x: Math.round(point.x), y: Math.round(point.y) })),
    );
  }
  const primaryEdges = buildPrimaryEdges(
    relations.primaryEdges,
    nodeMap,
    primaryEdgePoints,
    rankdir,
  );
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

function buildPrimaryEdges(
  edges: ReadonlyArray<{ from: string; to: string }>,
  nodeMap: Map<string, CrawlGraphNode>,
  edgePoints: Map<string, Array<{ x: number; y: number }>>,
  rankdir: "TB" | "LR",
): CrawlGraphEdge[] {
  const result: CrawlGraphEdge[] = [];
  for (const edge of edges) {
    const source = nodeMap.get(edge.from);
    const target = nodeMap.get(edge.to);
    if (!source || !target) continue;
    const routed = edgePoints.get(`${edge.from} -> ${edge.to}`) ?? [];
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let points: Array<{ x: number; y: number }>;
    if (routed.length >= 2) {
      points = routed;
      const first = points[0] ?? { x: 0, y: 0 };
      const last = points[points.length - 1] ?? { x: 0, y: 0 };
      x1 = first.x;
      y1 = first.y;
      x2 = last.x;
      y2 = last.y;
    } else if (rankdir === "TB") {
      x1 = Math.round(source.x + source.w / 2);
      y1 = Math.round(source.y + source.h);
      x2 = Math.round(target.x + target.w / 2);
      y2 = Math.round(target.y);
      points = [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ];
    } else {
      x1 = Math.round(source.x + source.w);
      y1 = Math.round(source.y + source.h / 2);
      x2 = Math.round(target.x);
      y2 = Math.round(target.y + target.h / 2);
      points = [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ];
    }
    result.push({
      from: edge.from,
      to: edge.to,
      kind: "primary",
      x1,
      y1,
      x2,
      y2,
      points,
      path: buildCubicPath(x1, y1, x2, y2, rankdir),
    });
  }
  return result;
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
      points: [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ],
      path: buildCubicPath(x1, y1, x2, y2, rankdir),
    });
  }
  return result;
}
