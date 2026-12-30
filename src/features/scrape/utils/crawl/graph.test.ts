import { describe, expect, it } from "vitest";
import type { CrawlPageContent } from "~/db/schema";
import type { CrawlGraphInput, CrawlPageStatus } from "~/features/scrape/types/crawl";
import { layoutCrawlGraph } from "./graph";

function page(
  url: string,
  parentUrl: string | null,
  depth: number,
  options?: {
    title?: string | null;
    status?: CrawlPageStatus;
    httpStatus?: number | null;
    outgoing?: string[];
  },
): CrawlGraphInput {
  const outgoing = options?.outgoing ?? [];
  const content: CrawlPageContent = {
    description: null,
    headings: [],
    text: "",
    links: outgoing,
    images: [],
    patterns: [],
    outgoingPages: outgoing,
  };
  return {
    id: `id-${url}`,
    url,
    parentUrl,
    depth,
    status: options?.status ?? "completed",
    title: options?.title ?? null,
    httpStatus: options?.httpStatus ?? 200,
    outgoingPages: outgoing,
    content,
  };
}

describe("layoutCrawlGraph", () => {
  it("creates nodes and primary edges with a top-down hierarchy", () => {
    const graph = layoutCrawlGraph([
      page("https://example.test/", null, 0, { title: "Home" }),
      page("https://example.test/pricing", "https://example.test/", 1, { title: "Pricing" }),
      page("https://example.test/docs", "https://example.test/", 1, { title: "Docs" }),
    ]);
    expect(graph.nodes).toHaveLength(3);
    const root = graph.nodes.find((node) => node.id === "https://example.test/");
    const pricing = graph.nodes.find((node) => node.id === "https://example.test/pricing");
    const docs = graph.nodes.find((node) => node.id === "https://example.test/docs");
    expect(root?.isRoot).toBe(true);
    expect(pricing?.isRoot).toBe(false);
    expect(root?.y).toBeLessThan(pricing?.y ?? 0);
    expect(root?.y).toBeLessThan(docs?.y ?? 0);
    expect(graph.primaryEdges).toHaveLength(2);
    expect(graph.secondaryEdges).toHaveLength(0);
    for (const edge of graph.primaryEdges) {
      expect(edge.kind).toBe("primary");
      const source = graph.nodes.find((node) => node.url === edge.from);
      const target = graph.nodes.find((node) => node.url === edge.to);
      // Cubic Bézier curve from parent bottom-center to child top-center with no orthogonal bus.
      expect(edge.path).toMatch(/^M -?\d+(?:\.\d+)?,-?\d+(?:\.\d+)? C /);
      expect(edge.path).not.toMatch(/[HVQ]/);
      expect(edge.x1).toBe(Math.round((source?.x ?? 0) + (source?.w ?? 0) / 2));
      expect(edge.y1).toBe(Math.round((source?.y ?? 0) + (source?.h ?? 0)));
      expect(edge.x2).toBe(Math.round((target?.x ?? 0) + (target?.w ?? 0) / 2));
      expect(edge.y2).toBe(Math.round(target?.y ?? 0));
    }
  });

  it("keeps observed links separate from the discovery hierarchy", () => {
    const graph = layoutCrawlGraph([
      page("https://example.test/", null, 0, {
        title: "Home",
        outgoing: ["https://example.test/pricing", "https://example.test/docs"],
      }),
      page("https://example.test/pricing", "https://example.test/", 1, {
        title: "Pricing",
        outgoing: ["https://example.test/docs"],
      }),
      page("https://example.test/docs", "https://example.test/", 1, { title: "Docs" }),
    ]);
    expect(graph.primaryEdges).toHaveLength(2);
    expect(graph.secondaryEdges).toHaveLength(1);
    expect(graph.secondaryEdges[0]).toMatchObject({
      from: "https://example.test/pricing",
      to: "https://example.test/docs",
      kind: "cross",
    });
  });

  it("does not let observed links move the pages around", () => {
    const tree = [
      page("https://example.test/", null, 0, { title: "Home" }),
      page("https://example.test/a", "https://example.test/", 1),
      page("https://example.test/b", "https://example.test/", 1),
    ];
    const withObserved = [
      page("https://example.test/", null, 0, { title: "Home" }),
      page("https://example.test/a", "https://example.test/", 1, {
        outgoing: ["https://example.test/b"],
      }),
      page("https://example.test/b", "https://example.test/", 1),
    ];
    const plain = layoutCrawlGraph(tree);
    const observed = layoutCrawlGraph(withObserved);
    expect(observed.secondaryEdges.length).toBeGreaterThan(0);
    expect(observed.nodes.map((node) => [node.x, node.y])).toEqual(
      plain.nodes.map((node) => [node.x, node.y]),
    );
  });

  it("handles cycles and duplicate edges without infinite loops", () => {
    const graph = layoutCrawlGraph([
      page("https://example.test/a", "https://example.test/b", 1, {
        outgoing: ["https://example.test/b", "https://example.test/b", "https://example.test/a"],
      }),
      page("https://example.test/b", "https://example.test/a", 1, {
        outgoing: ["https://example.test/a"],
      }),
    ]);
    expect(graph.nodes).toHaveLength(2);
    const edgeKeys = [...graph.primaryEdges, ...graph.secondaryEdges].map(
      (edge) => `${edge.from}->${edge.to}`,
    );
    expect(new Set(edgeKeys).size).toBe(edgeKeys.length);
    expect(edgeKeys).not.toContain("https://example.test/a->https://example.test/a");
  });

  it("prevents node collisions in dense sibling groups", () => {
    const children = Array.from({ length: 8 }, (_, index) =>
      page(`https://example.test/page-${index}`, "https://example.test/", 1),
    );
    const graph = layoutCrawlGraph([page("https://example.test/", null, 0), ...children]);
    expect(graph.nodes).toHaveLength(9);
    for (let first = 0; first < graph.nodes.length; first += 1) {
      for (let second = first + 1; second < graph.nodes.length; second += 1) {
        const a = graph.nodes[first];
        const b = graph.nodes[second];
        if (!a || !b) continue;
        const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
        const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it("handles empty and root-only graphs", () => {
    expect(layoutCrawlGraph([])).toMatchObject({
      nodes: [],
      primaryEdges: [],
      secondaryEdges: [],
      width: 0,
      height: 0,
    });
    const rootOnly = layoutCrawlGraph([page("https://example.test/", null, 0)]);
    expect(rootOnly.nodes).toHaveLength(1);
    expect(rootOnly.nodes[0]?.isRoot).toBe(true);
    expect(rootOnly.width).toBeGreaterThan(0);
    expect(rootOnly.height).toBeGreaterThan(0);
  });

  it("preserves deterministic layout and node stability as new pages arrive", () => {
    const base = [
      page("https://example.test/", null, 0),
      page("https://example.test/a", "https://example.test/", 1),
    ];
    const first = layoutCrawlGraph(base);
    const second = layoutCrawlGraph(base);
    expect(first.nodes.map((node) => [node.x, node.y])).toEqual(
      second.nodes.map((node) => [node.x, node.y]),
    );
    const expanded = layoutCrawlGraph([
      ...base,
      page("https://example.test/b", "https://example.test/", 1),
    ]);
    const root = expanded.nodes.find((node) => node.id === "https://example.test/");
    const nodeA = expanded.nodes.find((node) => node.id === "https://example.test/a");
    const nodeB = expanded.nodes.find((node) => node.id === "https://example.test/b");
    expect(root?.y).toBeLessThan(nodeA?.y ?? 0);
    expect(root?.y).toBeLessThan(nodeB?.y ?? 0);
  });

  it("models failed, skipped and queued pages and reports observed link counts", () => {
    const graph = layoutCrawlGraph([
      page("https://example.test/", null, 0, {
        outgoing: ["https://example.test/pricing", "https://example.test/failed"],
      }),
      page("https://example.test/pricing", "https://example.test/", 1, {
        outgoing: ["https://example.test/docs"],
      }),
      page("https://example.test/docs", "https://example.test/", 1),
      page("https://example.test/failed", "https://example.test/", 1, {
        status: "failed",
        httpStatus: 500,
      }),
      page("https://example.test/skipped", "https://example.test/", 1, {
        status: "skipped",
        httpStatus: null,
      }),
      page("https://example.test/queued", "https://example.test/", 1, {
        status: "queued",
        httpStatus: null,
      }),
    ]);
    expect(graph.nodes.map((node) => node.status)).toContain("failed");
    expect(graph.nodes.map((node) => node.status)).toContain("skipped");
    expect(graph.nodes.map((node) => node.status)).toContain("queued");
    const home = graph.nodes.find((node) => node.id === "https://example.test/");
    const pricing = graph.nodes.find((node) => node.id === "https://example.test/pricing");
    expect(home?.outgoingCount).toBe(5);
    expect(home?.incomingCount).toBe(0);
    expect(pricing?.outgoingCount).toBe(1);
    expect(pricing?.incomingCount).toBe(1);
  });

  it("truncates long labels for viewport readability", () => {
    const graph = layoutCrawlGraph([page(`https://example.test/${"a".repeat(200)}`, null, 0)]);
    expect(graph.nodes[0]?.label.length).toBeLessThanOrEqual(29);
  });

  it("fans wide sibling discovery edges with bounded cubic bezier curves and arcs cross-row links", () => {
    const children = Array.from({ length: 5 }, (_, index) =>
      page(`https://example.test/c-${index}`, "https://example.test/", 1, {
        outgoing: index === 0 ? ["https://example.test/c-4"] : [],
      }),
    );
    const graph = layoutCrawlGraph([page("https://example.test/", null, 0), ...children]);
    expect(graph.primaryEdges).toHaveLength(5);
    const bezierValues = graph.primaryEdges.map((edge) => {
      const match = edge.path.match(
        /^M (-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?) C (-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/,
      );
      expect(match).not.toBeNull();
      return (match ?? []).slice(1).map(Number);
    });
    for (const [
      x1 = 0,
      y1 = 0,
      cx1 = 0,
      cy1 = 0,
      cx2 = 0,
      cy2 = 0,
      x2 = 0,
      y2 = 0,
    ] of bezierValues) {
      expect(cy1).toBeGreaterThanOrEqual(y1);
      expect(cy1).toBeLessThanOrEqual(y2);
      expect(cy2).toBeGreaterThanOrEqual(y1);
      expect(cy2).toBeLessThanOrEqual(y2);
      expect(cx1).toBeGreaterThanOrEqual(Math.min(x1, x2));
      expect(cx1).toBeLessThanOrEqual(Math.max(x1, x2));
      expect(cx2).toBeGreaterThanOrEqual(Math.min(x1, x2));
      expect(cx2).toBeLessThanOrEqual(Math.max(x1, x2));
    }
    const crossEdge = graph.secondaryEdges.find(
      (edge) => edge.from === "https://example.test/c-0" && edge.to === "https://example.test/c-4",
    );
    expect(crossEdge).toBeDefined();
    expect(crossEdge?.path).toMatch(/^M -?\d+(?:\.\d+)?,-?\d+(?:\.\d+)? C /);
    const crossNums = (crossEdge?.path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const [, startY = 0, , ctrlY1 = 0, , ctrlY2 = 0, , endY = 0] = crossNums;
    expect(startY).toBe(endY);
    expect(ctrlY1).toBeGreaterThan(startY);
    expect(ctrlY2).toBeGreaterThan(endY);
    expect(ctrlY1 - startY).toBeLessThanOrEqual(110);
  });
});
