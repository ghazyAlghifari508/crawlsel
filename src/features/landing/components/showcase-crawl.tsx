import { GlobeIcon } from "@phosphor-icons/react";
import { CRAWL_SITE, type CrawlPageAsset } from "./showcase-data";
import { type ShowcaseStyle, timingStyle } from "./showcase-style";

const STAGE = { width: 1000, height: 640 };

interface LayoutNode extends CrawlPageAsset {
  x: number;
  y: number;
  w: number;
  h: number;
  delay: number;
}

interface LayoutEdge {
  key: string;
  d: string;
  delay: number;
}

interface CrawlLayout {
  root: LayoutNode;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  childrenByParent: ReadonlyMap<string, readonly CrawlPageAsset[]>;
}

function edgePath(fromX: number, fromY: number, toX: number, toY: number): string {
  const bend = (toX - fromX) * 0.52;
  return `M ${fromX} ${fromY} C ${fromX + bend} ${fromY}, ${toX - bend} ${toY}, ${toX} ${toY}`;
}

function buildLayout(pages: readonly CrawlPageAsset[]): CrawlLayout {
  const rootPage = pages.find((page) => page.depth === 0);
  const levelOne = pages.filter((page) => page.depth === 1);
  const levelTwo = pages.filter((page) => page.depth === 2);
  const fallbackRoot: CrawlPageAsset = {
    path: "/",
    title: "Website",
    documentTitle: "Website",
    depth: 0,
    parentPath: null,
  };
  const rootCenterY = STAGE.height / 2;
  const root: LayoutNode = {
    ...(rootPage ?? fallbackRoot),
    x: 20,
    y: rootCenterY - 50,
    w: 230,
    h: 100,
    delay: 0.6,
  };

  const top = 30;
  const bottom = 30;
  const oneHeight = 76;
  const oneWidth = 240;
  const oneX = 380;
  const gap =
    levelOne.length > 1
      ? (STAGE.height - top - bottom - levelOne.length * oneHeight) / (levelOne.length - 1)
      : 0;

  const centers = new Map<string, number>();
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];

  levelOne.forEach((page, index) => {
    const y = top + index * (oneHeight + gap);
    const centerY = y + oneHeight / 2;
    centers.set(page.path, centerY);
    nodes.push({
      ...page,
      x: oneX,
      y,
      w: oneWidth,
      h: oneHeight,
      delay: 1.7 + index * 0.18,
    });
    edges.push({
      key: `root:${page.path}`,
      d: edgePath(root.x + root.w, rootCenterY, oneX, centerY),
      delay: 1.1 + index * 0.18,
    });
  });

  const childrenByParent = new Map<string, CrawlPageAsset[]>();
  for (const page of levelTwo) {
    if (!page.parentPath) continue;
    const siblings = childrenByParent.get(page.parentPath) ?? [];
    siblings.push(page);
    childrenByParent.set(page.parentPath, siblings);
  }

  const twoHeight = 76;
  const twoWidth = 240;
  const twoX = 740;
  const step = 82;
  let leafIndex = 0;

  for (const [parentPath, siblings] of childrenByParent) {
    const parentCenter = centers.get(parentPath) ?? rootCenterY;
    siblings.forEach((page, index) => {
      const offset = (index - (siblings.length - 1) / 2) * step;
      const centerY = Math.min(STAGE.height - 30, Math.max(30, parentCenter + offset));
      nodes.push({
        ...page,
        x: twoX,
        y: centerY - twoHeight / 2,
        w: twoWidth,
        h: twoHeight,
        delay: 3.6 + leafIndex * 0.2,
      });
      edges.push({
        key: `${parentPath}:${page.path}`,
        d: edgePath(oneX + oneWidth, parentCenter, twoX, centerY),
        delay: 3.0 + leafIndex * 0.2,
      });
      leafIndex += 1;
    });
  }

  return { root, nodes, edges, childrenByParent };
}

const LAYOUT = buildLayout(CRAWL_SITE.pages);
const ROOT_CHILDREN = LAYOUT.nodes.filter((node) => node.depth === 1);
const PAGE_COUNT = CRAWL_SITE.pages.length;

function nodeStyle(node: LayoutNode): ShowcaseStyle {
  return {
    ...timingStyle(node.delay),
    left: `${(node.x / STAGE.width) * 100}%`,
    top: `${(node.y / STAGE.height) * 100}%`,
    width: `${(node.w / STAGE.width) * 100}%`,
    height: `${(node.h / STAGE.height) * 100}%`,
  };
}

function MobileNode({ page, delay }: { page: CrawlPageAsset; delay: number }) {
  return (
    <div className="showcase-crawl__mobile-node" style={timingStyle(delay)}>
      <span className="showcase-crawl__node-title">{page.title}</span>
      <span className="showcase-crawl__node-path">
        {page.depth === 0 ? CRAWL_SITE.domain : page.path}
      </span>
    </div>
  );
}

/** Progressive sitemap discovery rendered from the real crawl result. */
export function ShowcaseCrawl() {
  return (
    <div className="showcase-crawl">
      <div className="showcase-crawl__meta">
        <span className="showcase-crawl__source">
          <GlobeIcon size={14} weight="regular" aria-hidden="true" />
          {CRAWL_SITE.domain}
        </span>
        <span className="showcase-crawl__count">{PAGE_COUNT} pages · depth 2</span>
      </div>

      <div className="showcase-crawl__stage">
        <svg
          className="showcase-crawl__edges"
          viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {LAYOUT.edges.map((edge) => (
            <path
              key={edge.key}
              className="showcase-crawl__edge"
              d={edge.d}
              pathLength={1}
              style={timingStyle(edge.delay)}
            />
          ))}
        </svg>

        <div
          className="showcase-crawl__node showcase-crawl__node--root"
          style={{
            ...timingStyle(LAYOUT.root.delay),
            left: `${(LAYOUT.root.x / STAGE.width) * 100}%`,
            top: `${(LAYOUT.root.y / STAGE.height) * 100}%`,
            width: `${(LAYOUT.root.w / STAGE.width) * 100}%`,
            height: `${(LAYOUT.root.h / STAGE.height) * 100}%`,
          }}
        >
          <span className="showcase-crawl__node-title">{LAYOUT.root.title}</span>
          <span className="showcase-crawl__node-path">{CRAWL_SITE.domain}</span>
        </div>

        {LAYOUT.nodes.map((node) => (
          <div key={node.path} className="showcase-crawl__node" style={nodeStyle(node)}>
            <span className="showcase-crawl__node-title">{node.title}</span>
            <span className="showcase-crawl__node-path">{node.path}</span>
          </div>
        ))}
      </div>

      <div className="showcase-crawl__mobile">
        <div className="showcase-crawl__mobile-root">
          <MobileNode page={LAYOUT.root} delay={LAYOUT.root.delay} />
        </div>
        {ROOT_CHILDREN.map((parent) => {
          const children = LAYOUT.childrenByParent.get(parent.path) ?? [];
          return (
            <div key={parent.path} className="showcase-crawl__branch">
              <span
                className="showcase-crawl__rail"
                style={timingStyle(parent.delay - 0.3)}
                aria-hidden="true"
              />
              <MobileNode page={parent} delay={parent.delay} />
              {children.map((child) => {
                const node = LAYOUT.nodes.find((entry) => entry.path === child.path);
                return (
                  <div key={child.path} className="showcase-crawl__child">
                    <MobileNode page={child} delay={node?.delay ?? parent.delay + 0.4} />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
