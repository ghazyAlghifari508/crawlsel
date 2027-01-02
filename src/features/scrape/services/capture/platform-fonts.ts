import type { CDPSession, Page } from "playwright";
import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";

type PlatformFonts = NonNullable<NonNullable<VisualElementEvidence["context"]>["platformFonts"]>;

export interface CollectPlatformFontsOptions {
  session?: CDPSession;
  rootNodeId?: number;
  isExpired?: () => boolean;
  maxTargets?: number;
}

const NON_TEXT_CONTAINER_ROLES = new Set([
  "canvas",
  "main",
  "section",
  "article",
  "header",
  "footer",
  "nav",
  "aside",
  "layout",
  "card",
  "dialog",
  "table",
  "list",
  "tab-list",
  "tab-panel",
  "menu",
]);

/**
 * Selects representative elements across distinct font stacks and semantic
 * roles. Prefers direct-text or text-bearing leaf/heading elements over
 * structural containers while still covering wrappers such as
 * `<h1><span>Heading</span></h1>` (RC-05).
 */
export function selectPlatformFontTargets(
  elements: VisualElementEvidence[],
  maxTargets = 12,
): VisualElementEvidence[] {
  const ranked = [...elements].sort((left, right) => {
    const score = (el: VisualElementEvidence) => {
      if (el.directText?.trim()) return 0;
      if (!NON_TEXT_CONTAINER_ROLES.has(el.role) && el.text.trim()) return 1;
      if (el.text.trim()) return 2;
      return 3;
    };
    return score(left) - score(right);
  });
  const targets = new Map<string, VisualElementEvidence>();
  for (const element of ranked) {
    const stack = element.properties["font-family"];
    const hasText = Boolean(element.directText?.trim() || element.text.trim());
    const inShadow = (element.context?.shadowDepth ?? 0) > 0;
    if (
      stack &&
      element.role !== "canvas" &&
      !NON_TEXT_CONTAINER_ROLES.has(element.role) &&
      hasText &&
      !inShadow &&
      element.context &&
      !targets.has(stack)
    ) {
      targets.set(stack, element);
    }
    if (targets.size >= maxTargets) break;
  }
  return [...targets.values()];
}

/** Bounded Chromium-only evidence; unsupported providers retain declared stacks. */
export async function collectPlatformFonts(
  page: Page,
  elements: VisualElementEvidence[],
  options: CollectPlatformFontsOptions = {},
): Promise<Map<number, PlatformFonts>> {
  const targets = selectPlatformFontTargets(elements, options.maxTargets ?? 12);
  const fonts = new Map<number, PlatformFonts>();
  if (!targets.length) return fonts;

  const queryWithSession = async (
    session: CDPSession,
    rootNodeId: number,
    expired: () => boolean,
  ) => {
    for (const element of targets) {
      if (expired() || !element.context) break;
      const { nodeId } = await session
        .send("DOM.querySelector", { nodeId: rootNodeId, selector: element.selector })
        .catch(() => ({ nodeId: 0 }));
      if (!nodeId || expired()) continue;
      const response = await session
        .send("CSS.getPlatformFontsForNode", { nodeId })
        .catch(() => undefined);
      if (!response || expired()) continue;
      fonts.set(
        element.context.nodeId,
        response.fonts.slice(0, 8).map((font) => ({
          family: font.familyName.slice(0, 500),
          postScriptName: (font.postScriptName ?? "").slice(0, 500),
          custom: font.isCustomFont,
          glyphCount: font.glyphCount,
        })),
      );
    }
    return fonts;
  };

  if (options.session && options.rootNodeId !== undefined) {
    try {
      return await queryWithSession(
        options.session,
        options.rootNodeId,
        options.isExpired ?? (() => false),
      );
    } catch {
      return fonts;
    }
  }

  let expired = false;
  const deadline = Promise.withResolvers<Map<number, PlatformFonts>>();
  const timer = setTimeout(() => {
    expired = true;
    deadline.resolve(fonts);
  }, 1500);
  const probe = async () => {
    const session = await page
      .context()
      .newCDPSession(page)
      .catch(() => undefined);
    if (!session) return fonts;
    try {
      if (expired) return fonts;
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      return await queryWithSession(session, root.nodeId, () => expired);
    } catch {
      return fonts;
    } finally {
      await session.detach().catch(() => undefined);
    }
  };
  try {
    return await Promise.race([probe(), deadline.promise]);
  } finally {
    clearTimeout(timer);
  }
}
