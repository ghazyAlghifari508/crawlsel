import type { CDPSession, Page } from "playwright";
import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import type { CdpCapabilities } from "~/features/scrape/types/design-evidence-diagnostics";
import {
  defaultCdpCapabilities,
  extractAxMeta,
  indexDomSnapshot,
  resolveCdpNodeId,
  type SnapshotLookupEntry,
  sanitizeCdpError,
  selectRepresentativeElements,
} from "./cdp-snapshot-helpers";
import { collectPlatformFonts } from "./platform-fonts";

type PlatformFonts = NonNullable<NonNullable<VisualElementEvidence["context"]>["platformFonts"]>;

interface CdpElementEnrichment {
  blendedBackground?: string;
  textColorOpacity?: number;
  paintOrder?: number;
  accessibility?: NonNullable<NonNullable<VisualElementEvidence["context"]>["accessibility"]>;
  authoredGridColumns?: string;
  matchedAuthorRuleCount?: number;
  hasUaRuleOnly?: boolean;
  platformFonts?: PlatformFonts;
}

export interface CdpEvidenceResult {
  capabilities: CdpCapabilities;
  elementsByNodeId: Map<number, CdpElementEnrichment>;
  mediaQueries: { condition: string; active: boolean; source: "cdp" }[];
  errors: { stage: string; message: string }[];
}

const MAX_MEDIA_QUERIES = 80;
const CDP_DEADLINE_MS = 2_500;

function getOrCreate(map: Map<number, CdpElementEnrichment>, nodeId: number): CdpElementEnrichment {
  let entry = map.get(nodeId);
  if (!entry) {
    entry = {};
    map.set(nodeId, entry);
  }
  return entry;
}

/**
 * Capability-gated single-session CDP inspection adapted from Chrome DevTools
 * `CSSOverviewModel` / `CSSModel` (BSD-3-Clause protocol v1.3). Every domain
 * probe is bounded and falls back gracefully so unsupported remote providers
 * never fail valid baseline extractions.
 */
export async function collectCdpEvidence(
  page: Page,
  elements: VisualElementEvidence[],
  options: { disabled?: boolean } = {},
): Promise<CdpEvidenceResult> {
  const capabilities = defaultCdpCapabilities();
  const elementsByNodeId = new Map<number, CdpElementEnrichment>();
  const mediaQueries: { condition: string; active: boolean; source: "cdp" }[] = [];
  const errors: { stage: string; message: string }[] = [];

  if (options.disabled || !elements.length) {
    return { capabilities, elementsByNodeId, mediaQueries, errors };
  }

  let expired = false;
  const deadline = Promise.withResolvers<CdpEvidenceResult>();
  const timer = setTimeout(() => {
    expired = true;
    deadline.resolve({ capabilities, elementsByNodeId, mediaQueries, errors });
  }, CDP_DEADLINE_MS);
  timer.unref?.();

  const run = async (): Promise<CdpEvidenceResult> => {
    let session: CDPSession | undefined;
    try {
      session = await page
        .context()
        .newCDPSession(page)
        .catch(() => undefined);
      if (!session || expired) return { capabilities, elementsByNodeId, mediaQueries, errors };
      capabilities.cdpSession = "supported";
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      if (expired) return { capabilities, elementsByNodeId, mediaQueries, errors };

      let snapshotByBackendId = new Map<number, SnapshotLookupEntry>();
      try {
        const snapshot = await session.send("DOMSnapshot.captureSnapshot", {
          computedStyles: ["color", "background-color", "opacity"],
          includePaintOrder: true,
          includeDOMRects: true,
          includeBlendedBackgroundColors: true,
          includeTextColorOpacities: true,
        });
        snapshotByBackendId = indexDomSnapshot(snapshot);
        capabilities.domSnapshot = "supported";
      } catch (error) {
        capabilities.domSnapshot = "failed";
        errors.push({ stage: "domSnapshot", message: sanitizeCdpError(error) });
      }
      if (expired) return { capabilities, elementsByNodeId, mediaQueries, errors };

      try {
        const mq = await session.send("CSS.getMediaQueries");
        const seen = new Set<string>();
        for (const entry of mq.medias) {
          if (mediaQueries.length >= MAX_MEDIA_QUERIES) break;
          const condition = entry.text.trim().slice(0, 500);
          if (!condition || seen.has(condition)) continue;
          seen.add(condition);
          const active = await page
            .evaluate((query) => matchMedia(query).matches, condition)
            .catch(() => false);
          mediaQueries.push({ condition, active, source: "cdp" });
        }
        capabilities.mediaQueries = "supported";
      } catch (error) {
        capabilities.mediaQueries = "failed";
        errors.push({ stage: "mediaQueries", message: sanitizeCdpError(error) });
      }
      if (expired) return { capabilities, elementsByNodeId, mediaQueries, errors };

      const { root } = await session.send("DOM.getDocument");
      const representatives = selectRepresentativeElements(elements);
      let matchedAnyOk = false;
      let axAnyOk = false;

      for (const element of representatives) {
        if (expired || !element.context) break;
        const cdpNodeId = await resolveCdpNodeId(session, root.nodeId, element.selector);
        if (!cdpNodeId || expired) continue;
        const target = getOrCreate(elementsByNodeId, element.context.nodeId);

        if (snapshotByBackendId.size > 0) {
          const described = await session
            .send("DOM.describeNode", { nodeId: cdpNodeId })
            .catch(() => undefined);
          const snapEntry = described
            ? snapshotByBackendId.get(described.node.backendNodeId)
            : undefined;
          if (snapEntry) {
            if (snapEntry.blendedBackground !== undefined) {
              target.blendedBackground = snapEntry.blendedBackground;
            }
            if (snapEntry.textColorOpacity !== undefined) {
              target.textColorOpacity = snapEntry.textColorOpacity;
            }
            if (snapEntry.paintOrder !== undefined) target.paintOrder = snapEntry.paintOrder;
          }
        }

        if (!expired) {
          try {
            const matched = await session.send("CSS.getMatchedStylesForNode", {
              nodeId: cdpNodeId,
            });
            matchedAnyOk = true;
            let authorCount = 0;
            let uaCount = 0;
            let authoredGridColumns: string | undefined;
            let gridPriority = -1;
            const considerGrid = (
              props: Array<{
                name: string;
                value: string;
                disabled?: boolean;
                important?: boolean;
              }>,
              basePriority: number,
            ) => {
              for (const prop of props) {
                if (
                  prop.name !== "grid-template-columns" ||
                  !prop.value ||
                  prop.disabled ||
                  prop.value.length > 500
                ) {
                  continue;
                }
                const isImportant = Boolean(prop.important) || /!important\s*$/i.test(prop.value);
                const priority = basePriority + (isImportant ? 10 : 0);
                const cleaned = prop.value.replace(/\s*!important\s*$/i, "").trim();
                if (cleaned && priority >= gridPriority) {
                  gridPriority = priority;
                  authoredGridColumns = cleaned;
                }
              }
            };
            for (const ruleMatch of matched.matchedCSSRules ?? []) {
              if (ruleMatch.rule.origin === "regular") {
                authorCount += 1;
                considerGrid(ruleMatch.rule.style.cssProperties, 1);
              } else if (ruleMatch.rule.origin === "user-agent") {
                uaCount += 1;
              }
            }
            if (matched.inlineStyle) {
              considerGrid(matched.inlineStyle.cssProperties, 2);
            }
            target.matchedAuthorRuleCount = authorCount;
            if (authorCount === 0 && uaCount > 0 && !element.context.originHints?.hasInlineStyle) {
              target.hasUaRuleOnly = true;
            }
            if (authoredGridColumns) target.authoredGridColumns = authoredGridColumns;
          } catch (error) {
            if (!matchedAnyOk && errors.length < 10) {
              errors.push({ stage: "matchedStyles", message: sanitizeCdpError(error) });
            }
          }
        }

        if (!expired) {
          try {
            const ax = await session.send("Accessibility.getPartialAXTree", { nodeId: cdpNodeId });
            axAnyOk = true;
            const firstAx = ax.nodes[0];
            if (firstAx) target.accessibility = extractAxMeta(firstAx);
          } catch (error) {
            if (!axAnyOk && errors.length < 10) {
              errors.push({ stage: "accessibility", message: sanitizeCdpError(error) });
            }
          }
        }
      }
      capabilities.matchedStyles = matchedAnyOk ? "supported" : "failed";
      capabilities.accessibility = axAnyOk ? "supported" : "failed";

      if (!expired) {
        try {
          const platformFonts = await collectPlatformFonts(page, elements, {
            session,
            rootNodeId: root.nodeId,
            isExpired: () => expired,
            maxTargets: 12,
          });
          for (const [nodeId, fonts] of platformFonts) {
            getOrCreate(elementsByNodeId, nodeId).platformFonts = fonts;
          }
          capabilities.platformFonts = "supported";
        } catch (error) {
          capabilities.platformFonts = "failed";
          errors.push({ stage: "platformFonts", message: sanitizeCdpError(error) });
        }
      }

      return { capabilities, elementsByNodeId, mediaQueries, errors };
    } catch (error) {
      errors.push({ stage: "cdpSession", message: sanitizeCdpError(error) });
      return { capabilities, elementsByNodeId, mediaQueries, errors };
    } finally {
      await session?.detach().catch(() => undefined);
    }
  };

  try {
    return await Promise.race([run(), deadline.promise]);
  } finally {
    clearTimeout(timer);
  }
}
