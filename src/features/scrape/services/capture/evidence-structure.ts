import type {
  ValidatedVisualEvidence,
  VisualElementEvidence,
} from "~/features/scrape/types/design-evidence";
import { buildComponentCandidates } from "./evidence-candidates";

type DocumentStructure = NonNullable<ValidatedVisualEvidence["documentStructure"]>;
type LayoutRelationship = NonNullable<ValidatedVisualEvidence["layoutRelationships"]>[number];
type ComponentCandidate = NonNullable<ValidatedVisualEvidence["componentCandidates"]>[number];

const REGION_ROLES = new Set(["header", "nav", "main", "section", "article", "aside", "footer"]);

function layoutModeOf(element: VisualElementEvidence): LayoutRelationship["mode"] {
  const display = element.properties.display ?? "";
  const position = element.properties.position ?? "";
  if (display.includes("grid")) return "grid";
  if (display.includes("flex")) {
    return (element.properties["flex-direction"] ?? "row").startsWith("column")
      ? "flex-col"
      : "flex-row";
  }
  if (position === "fixed" || position === "absolute" || position === "sticky") {
    return "positioned";
  }
  return "flow";
}

function buildChildrenMap(elements: VisualElementEvidence[]): Map<number, VisualElementEvidence[]> {
  const map = new Map<number, VisualElementEvidence[]>();
  for (const element of elements) {
    const parentId = element.context?.parentId;
    if (parentId === undefined) continue;
    const list = map.get(parentId) ?? [];
    list.push(element);
    map.set(parentId, list);
  }
  for (const list of map.values()) {
    list.sort(
      (left, right) => (left.context?.documentOrder ?? 0) - (right.context?.documentOrder ?? 0),
    );
  }
  return map;
}

function observeSeparation(
  children: VisualElementEvidence[],
  mode: LayoutRelationship["mode"],
): { gapX?: number; gapY?: number; alignment?: string } {
  const rects = children.flatMap((child) =>
    child.context
      ? [
          {
            x: child.context.x,
            y: child.context.y,
            r: child.context.x + child.width,
            b: child.context.y + child.height,
          },
        ]
      : [],
  );
  if (rects.length < 2) return {};
  const gapsX: number[] = [];
  const gapsY: number[] = [];
  for (let i = 0; i < rects.length - 1; i += 1) {
    const current = rects[i];
    const next = rects[i + 1];
    if (!current || !next) continue;
    if (mode !== "flex-col" && next.x >= current.r - 1 && Math.abs(next.y - current.y) < 12) {
      gapsX.push(Math.round((next.x - current.r) * 100) / 100);
    }
    if (mode !== "flex-row" && next.y >= current.b - 1) {
      gapsY.push(Math.round((next.y - current.b) * 100) / 100);
    }
  }
  const median = (values: number[]) => {
    if (!values.length) return undefined;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const sameTop = rects.every((rect) => Math.abs(rect.y - (rects[0]?.y ?? 0)) <= 2);
  const sameLeft = rects.every((rect) => Math.abs(rect.x - (rects[0]?.x ?? 0)) <= 2);
  const alignment = sameTop ? "top-aligned" : sameLeft ? "left-aligned" : undefined;
  const gapX = median(gapsX.filter((v) => v >= 0));
  const gapY = median(gapsY.filter((v) => v >= 0));
  return {
    ...(gapX !== undefined ? { gapX } : {}),
    ...(gapY !== undefined ? { gapY } : {}),
    ...(alignment ? { alignment } : {}),
  };
}

export interface StructuralAnalysisResult {
  documentStructure: DocumentStructure;
  layoutRelationships: LayoutRelationship[];
  componentCandidates: ComponentCandidate[];
}

export function buildStructuralAnalysis(
  elements: VisualElementEvidence[],
  authoredGridByNodeId: Map<number, string>,
): StructuralAnalysisResult {
  const byNodeId = new Map<number, VisualElementEvidence>();
  const byElementId = new Map<string, number>();
  for (const element of elements) {
    if (!element.context) continue;
    byNodeId.set(element.context.nodeId, element);
    if (element.elementId) byElementId.set(element.elementId, element.context.nodeId);
  }
  const childrenMap = buildChildrenMap(elements);

  const edges: DocumentStructure["edges"] = [];
  const edgeKeys = new Set<string>();
  const pushEdge = (
    from: number,
    to: number,
    relation: DocumentStructure["edges"][number]["relation"],
  ) => {
    if (edges.length >= 1200 || from === to || !byNodeId.has(from) || !byNodeId.has(to)) return;
    const key = `${from}|${to}|${relation}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to, relation });
  };
  for (const element of elements) {
    const ctx = element.context;
    if (!ctx) continue;
    if (ctx.parentId !== undefined) pushEdge(ctx.parentId, ctx.nodeId, "parent-child");
    const refs = ctx.idRefs;
    if (!refs) continue;
    if (refs.for) {
      const target = byElementId.get(refs.for);
      if (target !== undefined) pushEdge(ctx.nodeId, target, "label-for");
    }
    const idRefPairs: Array<
      [string[] | undefined, DocumentStructure["edges"][number]["relation"]]
    > = [
      [refs.ariaControls, "aria-controls"],
      [refs.ariaLabelledBy, "aria-labelledby"],
      [refs.ariaDescribedBy, "aria-describedby"],
      [refs.ariaOwns, "aria-owns"],
    ];
    for (const [ids, relation] of idRefPairs) {
      for (const id of ids ?? []) {
        const target = byElementId.get(id);
        if (target !== undefined) pushEdge(ctx.nodeId, target, relation);
      }
    }
  }

  const regions: DocumentStructure["regions"] = [];
  for (const element of elements) {
    const ctx = element.context;
    if (!ctx || !REGION_ROLES.has(element.role) || regions.length >= 60) continue;
    const directChildren = childrenMap.get(ctx.nodeId) ?? [];
    const headingIds = elements
      .filter((entry) => entry.context?.sectionId === ctx.nodeId && /^h[1-6]$/.test(entry.role))
      .flatMap((entry) => (entry.context ? [entry.context.nodeId] : []))
      .slice(0, 40);
    const elementCount = elements.filter((entry) => entry.context?.sectionId === ctx.nodeId).length;
    regions.push({
      id: ctx.nodeId,
      role: element.role,
      tag: ctx.tag,
      childIds: directChildren.flatMap((c) => (c.context ? [c.context.nodeId] : [])).slice(0, 120),
      headingIds,
      elementCount,
    });
  }

  const layoutRelationships: LayoutRelationship[] = [];
  for (const element of elements) {
    const ctx = element.context;
    if (!ctx || layoutRelationships.length >= 120) continue;
    const props = element.properties;
    const mode = layoutModeOf(element);
    const hasMaxWidth = Boolean(props["max-width"] && props["max-width"] !== "none");
    if (mode === "flow" && !hasMaxWidth && !REGION_ROLES.has(element.role)) continue;
    const kids = childrenMap.get(ctx.nodeId) ?? [];
    const observed = observeSeparation(kids, mode);
    const authoredGrid = authoredGridByNodeId.get(ctx.nodeId);
    const computedGrid =
      props["grid-template-columns"] && props["grid-template-columns"] !== "none"
        ? props["grid-template-columns"].slice(0, 500)
        : undefined;
    const scope: LayoutRelationship["scope"] =
      element.role === "canvas" || element.role === "main"
        ? "page"
        : REGION_ROLES.has(element.role)
          ? "section"
          : "component";
    layoutRelationships.push({
      containerId: ctx.nodeId,
      role: element.role,
      mode,
      ...(props["flex-wrap"] && props["flex-wrap"] !== "nowrap"
        ? { wrap: props["flex-wrap"].slice(0, 40) }
        : {}),
      ...(props["justify-content"] && props["justify-content"] !== "normal"
        ? { justifyContent: props["justify-content"].slice(0, 60) }
        : {}),
      ...(props["align-items"] && props["align-items"] !== "normal"
        ? { alignItems: props["align-items"].slice(0, 60) }
        : {}),
      ...(props.gap && props.gap !== "normal" ? { gap: props.gap.slice(0, 80) } : {}),
      ...(props["row-gap"] && props["row-gap"] !== "normal"
        ? { rowGap: props["row-gap"].slice(0, 80) }
        : {}),
      ...(props["column-gap"] && props["column-gap"] !== "normal"
        ? { columnGap: props["column-gap"].slice(0, 80) }
        : {}),
      ...(authoredGrid ? { authoredGridColumns: authoredGrid.slice(0, 500) } : {}),
      ...(computedGrid ? { computedGridColumns: computedGrid } : {}),
      ...(hasMaxWidth ? { maxWidth: props["max-width"]?.slice(0, 80) } : {}),
      childCount: kids.length,
      ...(observed.gapX !== undefined ? { observedGapX: observed.gapX } : {}),
      ...(observed.gapY !== undefined ? { observedGapY: observed.gapY } : {}),
      ...(observed.alignment ? { alignmentObserved: observed.alignment } : {}),
      childIds: kids.flatMap((c) => (c.context ? [c.context.nodeId] : [])).slice(0, 40),
      scope,
    });
  }

  return {
    documentStructure: { regions, edges },
    layoutRelationships,
    componentCandidates: buildComponentCandidates(elements, childrenMap, layoutModeOf),
  };
}
