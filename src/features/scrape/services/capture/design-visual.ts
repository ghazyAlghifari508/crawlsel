import type { Page } from "playwright";
import {
  DESIGN_DETAILED_EVIDENCE_LIMITS,
  DESIGN_EVIDENCE_LIMITS,
  type ValidatedVisualEvidence,
  type VisualEvidence,
} from "~/features/scrape/types/design-evidence";
import {
  type ReadinessReport,
  visualEvidenceMetaSchema,
} from "~/features/scrape/types/design-evidence-context";
import {
  DESIGN_VISUAL_MAX_BYTES,
  type DesignVisualCapture,
} from "~/features/scrape/types/design-visual";
import { collectVisualEvidence } from "./evidence";

export function attachVisualEvidenceMeta(
  evidence: VisualEvidence,
  colorScheme: "auto" | "light" | "dark",
  capture?: DesignVisualCapture,
): VisualEvidence {
  const meta = visualEvidenceMetaSchema.safeParse(
    capture
      ? {
          captured: true,
          reason: "eligible-media-regions",
          viewport: capture.viewport,
          colorScheme,
          regions: capture.regions.map((region) => ({
            x: region.x,
            y: region.y,
            width: region.width,
            height: region.height,
            role: "media",
          })),
          byteLength: capture.image.byteLength,
        }
      : {
          captured: false,
          reason: "no-eligible-region-or-size-cap",
          viewport: evidence.viewport,
          colorScheme,
          regions: [],
        },
  );
  return meta.success ? { ...evidence, visualEvidenceMeta: meta.data } : evidence;
}

/** Capture one viewport only when a substantial media region is visible. */
export async function captureDesignVisual(
  page: Page,
  evidence: VisualEvidence,
): Promise<DesignVisualCapture | undefined> {
  const origin = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
  const viewport = evidence.viewport;
  const media = evidence.elements
    .filter((element) => ["svg", "img", "media"].includes(element.role))
    .slice(0, 40);
  const regions = media
    .flatMap((element, mediaIndex) => {
      if (!element.context || element.role === "svg") return [];
      const x = Math.max(0, element.context.x - origin.x);
      const y = Math.max(0, element.context.y - origin.y);
      const width = Math.min(viewport.width, element.context.x - origin.x + element.width) - x;
      const height = Math.min(viewport.height, element.context.y - origin.y + element.height) - y;
      if (width <= 0 || height <= 0 || width * height < viewport.width * viewport.height * 0.025)
        return [];
      return [{ mediaIndex, x, y, width, height }];
    })
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .slice(0, 8);
  if (!regions.length) return undefined;
  const image = await page.screenshot({
    type: "jpeg",
    quality: 60,
    scale: "css",
    fullPage: false,
    animations: "disabled",
    caret: "hide",
    timeout: 5000,
    mask: [page.locator('input[type="password"], input[autocomplete^="cc-"]')],
  });
  if (!image.byteLength || image.byteLength > DESIGN_VISUAL_MAX_BYTES) return undefined;
  return { image, viewport, regions };
}

export async function captureDesignSessionEvidence(
  page: Page,
  options: {
    depth: "standard" | "detailed";
    colorScheme: "auto" | "light" | "dark";
    provider?: "local" | "cloudflare" | "unknown";
    designVisual?: boolean;
    readiness: Partial<ReadinessReport>;
  },
): Promise<{ evidence: ValidatedVisualEvidence; designVisual?: DesignVisualCapture }> {
  const limits =
    options.depth === "detailed" ? DESIGN_DETAILED_EVIDENCE_LIMITS : DESIGN_EVIDENCE_LIMITS;
  const { visualEvidence } = await collectVisualEvidence(page, limits, options.colorScheme, {
    ...(options.provider ? { provider: options.provider } : {}),
    readiness: options.readiness,
  });
  const designVisual = options.designVisual
    ? await captureDesignVisual(page, visualEvidence).catch(() => undefined)
    : undefined;
  const evidence = options.designVisual
    ? attachVisualEvidenceMeta(visualEvidence, options.colorScheme, designVisual)
    : visualEvidence;
  return { evidence, ...(designVisual ? { designVisual } : {}) };
}
