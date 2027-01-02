import type { CDPSession } from "playwright";
import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import type { CdpCapabilities } from "~/features/scrape/types/design-evidence-diagnostics";

export interface SnapshotLookupEntry {
  blendedBackground?: string;
  textColorOpacity?: number;
  paintOrder?: number;
}

const MAX_REPRESENTATIVE_NODES = 25;
const MAX_SNAPSHOT_STRINGS = 40_000;
const MAX_SNAPSHOT_LAYOUT_NODES = 15_000;

const REPRESENTATIVE_ROLES = new Set([
  "canvas",
  "h1",
  "h2",
  "h3",
  "body",
  "cta",
  "tab",
  "card",
  "input",
  "select",
  "nav",
  "dialog",
  "table",
  "layout",
  "section",
]);

export function defaultCdpCapabilities(): CdpCapabilities {
  return {
    cdpSession: "unsupported",
    domSnapshot: "unsupported",
    mediaQueries: "unsupported",
    matchedStyles: "unsupported",
    platformFonts: "unsupported",
    accessibility: "unsupported",
    animations: "supported",
    forcePseudoState: "deferred",
  };
}

export function sanitizeCdpError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, " ").trim().slice(0, 200);
}

/**
 * Resolves standard CSS selectors and open Shadow DOM `>>>` paths inside CDP
 * using `DOM.describeNode` `shadowRoots` when supported by the browser provider.
 */
export async function resolveCdpNodeId(
  session: CDPSession,
  rootNodeId: number,
  selector: string,
): Promise<number> {
  const parts = selector.split(" >>> ");
  let scopeNodeId = rootNodeId;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) return 0;
    const { nodeId } = await session
      .send("DOM.querySelector", { nodeId: scopeNodeId, selector: part })
      .catch(() => ({ nodeId: 0 }));
    if (!nodeId) return 0;
    if (i === parts.length - 1) return nodeId;
    const described = await session.send("DOM.describeNode", { nodeId }).catch(() => undefined);
    const shadowRoot = described?.node.shadowRoots?.[0];
    if (!shadowRoot?.nodeId) return 0;
    scopeNodeId = shadowRoot.nodeId;
  }
  return 0;
}

export function selectRepresentativeElements(
  elements: VisualElementEvidence[],
): VisualElementEvidence[] {
  const picked = new Map<number, VisualElementEvidence>();
  const seenRoles = new Set<string>();
  for (const element of elements) {
    if (!element.context) continue;
    if (REPRESENTATIVE_ROLES.has(element.role) && !seenRoles.has(element.role)) {
      seenRoles.add(element.role);
      picked.set(element.context.nodeId, element);
    }
    if (picked.size >= MAX_REPRESENTATIVE_NODES) return [...picked.values()];
  }
  for (const element of elements) {
    if (!element.context) continue;
    if (!picked.has(element.context.nodeId)) picked.set(element.context.nodeId, element);
    if (picked.size >= MAX_REPRESENTATIVE_NODES) break;
  }
  return [...picked.values()];
}

export function indexDomSnapshot(snapshot: {
  strings: string[];
  documents: Array<{
    nodes: { backendNodeId?: number[] };
    layout: {
      nodeIndex: number[];
      paintOrders?: number[];
      blendedBackgroundColors?: number[];
      textColorOpacities?: number[];
    };
  }>;
}): Map<number, SnapshotLookupEntry> {
  const result = new Map<number, SnapshotLookupEntry>();
  if (snapshot.strings.length > MAX_SNAPSHOT_STRINGS) return result;
  const doc = snapshot.documents[0];
  if (!doc || doc.layout.nodeIndex.length > MAX_SNAPSHOT_LAYOUT_NODES) return result;
  const backendIds = doc.nodes.backendNodeId;
  if (!backendIds) return result;
  for (let i = 0; i < doc.layout.nodeIndex.length; i += 1) {
    const nodeIndex = doc.layout.nodeIndex[i];
    if (nodeIndex === undefined) continue;
    const backendNodeId = backendIds[nodeIndex];
    if (backendNodeId === undefined || backendNodeId <= 0) continue;
    const blendedIndex = doc.layout.blendedBackgroundColors?.[i];
    const blendedRaw =
      blendedIndex !== undefined && blendedIndex >= 0 ? snapshot.strings[blendedIndex] : undefined;
    const opacityRaw = doc.layout.textColorOpacities?.[i];
    const paintOrderRaw = doc.layout.paintOrders?.[i];
    const entry: SnapshotLookupEntry = {};
    if (blendedRaw && blendedRaw.length <= 300) entry.blendedBackground = blendedRaw;
    if (typeof opacityRaw === "number" && Number.isFinite(opacityRaw)) {
      entry.textColorOpacity = Math.max(0, Math.min(1, opacityRaw));
    }
    if (typeof paintOrderRaw === "number" && Number.isInteger(paintOrderRaw)) {
      entry.paintOrder = paintOrderRaw;
    }
    if (
      entry.blendedBackground !== undefined ||
      entry.textColorOpacity !== undefined ||
      entry.paintOrder !== undefined
    ) {
      result.set(backendNodeId, entry);
    }
  }
  return result;
}

export function extractAxMeta(axNode: {
  role?: { value?: unknown };
  ignored?: boolean;
  properties?: Array<{ name: string; value?: { value?: unknown } }>;
}): NonNullable<NonNullable<VisualElementEvidence["context"]>["accessibility"]> {
  const states: Record<string, string> = {};
  for (const prop of axNode.properties ?? []) {
    if (
      /^(expanded|selected|checked|disabled|pressed|focused|busy|invalid|level|haspopup|modal|required)$/.test(
        prop.name,
      ) &&
      prop.value?.value !== undefined
    ) {
      states[prop.name.slice(0, 40)] = String(prop.value.value).slice(0, 40);
    }
  }
  return {
    ...(typeof axNode.role?.value === "string" ? { role: axNode.role.value.slice(0, 80) } : {}),
    ...(typeof axNode.ignored === "boolean" ? { ignored: axNode.ignored } : {}),
    ...(Object.keys(states).length ? { states } : {}),
  };
}
