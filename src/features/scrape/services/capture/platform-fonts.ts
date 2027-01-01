import type { Page } from "playwright";
import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";

type PlatformFonts = NonNullable<NonNullable<VisualElementEvidence["context"]>["platformFonts"]>;

/** Bounded Chromium-only evidence; unsupported providers retain declared stacks. */
export async function collectPlatformFonts(
  page: Page,
  elements: VisualElementEvidence[],
): Promise<Map<number, PlatformFonts>> {
  const targets = new Map<string, VisualElementEvidence>();
  for (const element of elements) {
    const stack = element.properties["font-family"];
    if (
      stack &&
      element.role !== "canvas" &&
      (element.directText ?? element.text).trim() &&
      element.context &&
      !targets.has(stack)
    )
      targets.set(stack, element);
    if (targets.size >= 4) break;
  }
  const fonts = new Map<number, PlatformFonts>();
  if (!targets.size) return fonts;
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
      for (const element of targets.values()) {
        if (expired || !element.context) break;
        const { nodeId } = await session.send("DOM.querySelector", {
          nodeId: root.nodeId,
          selector: element.selector,
        });
        if (!nodeId) continue;
        const response = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        if (expired) break;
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
