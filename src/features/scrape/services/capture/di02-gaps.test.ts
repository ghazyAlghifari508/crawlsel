import { describe, expect, it } from "vitest";
import { collectVisualEvidence } from "~/features/scrape/services/capture/evidence";
import { computeStructuralFingerprint } from "~/features/scrape/services/capture/evidence-candidates";
import {
  CAPTURE_VIEW_MAX_BYTES,
  compactEvidenceToBudget,
} from "~/features/scrape/services/capture/evidence-validate";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { compareCaptures } from "~/features/scrape/services/design/capture-comparison";
import {
  DESIGN_EVIDENCE_LIMITS,
  parseVisualEvidence,
  type VisualElementEvidence,
} from "~/features/scrape/types/design-evidence";

describe("DI-02 hardened capture gaps", () => {
  it("retains unique elementId and ARIA edges even when scanned >= 5000, and promotes missed structural ancestors", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const { browser } = await provider.acquire();
      const context = await browser.newContext({ viewport: { width: 1000, height: 600 } });
      try {
        const page = await context.newPage();
        // Place rare interactive + ARIA-linked elements inside the scan cap, surrounded by 5100 repeated spans.
        const headSpans = Array.from({ length: 400 }, (_, i) => `<span>S${i}</span>`).join("");
        const tailSpans = Array.from({ length: 4700 }, (_, i) => `<span>T${i}</span>`).join("");
        await page.setContent(`<!doctype html><html><head><style>
          body { margin: 0; font-family: Arial, sans-serif; }
          .wrap { display: flex; flex-direction: column; gap: 8px; }
        </style></head><body>
          <main>
            <section class="wrap">
              <label for="rare-input">Rare Input</label>
              <input id="rare-input" type="text" />
              <div role="tablist"><button role="tab" aria-controls="rare-panel">Tab</button></div>
              <div role="tabpanel" id="rare-panel"><p>Panel</p></div>
            </section>
            ${headSpans}
            ${tailSpans}
          </main>
        </body></html>`);
        const { visualEvidence } = await collectVisualEvidence(
          page,
          DESIGN_EVIDENCE_LIMITS,
          "light",
        );
        expect(visualEvidence.internalDiagnostics?.sampling.scannedElements).toBeGreaterThanOrEqual(
          5000,
        );
        expect(visualEvidence.internalDiagnostics?.sampling.truncated).toBe(true);
        // Gap #1: elementId & ARIA edges MUST survive scan truncation when unique in root
        const input = visualEvidence.elements.find((el) => el.role === "input");
        expect(input?.elementId).toBe("rare-input");
        const edges = visualEvidence.documentStructure?.edges ?? [];
        expect(edges.some((e) => e.relation === "label-for")).toBe(true);
        expect(edges.some((e) => e.relation === "aria-controls")).toBe(true);
        // Gap #2: structural ancestor (`main`, `<section>`) retained (may classify as `layout`).
        expect(visualEvidence.elements.some((el) => el.role === "main")).toBe(true);
        expect(visualEvidence.elements.some((el) => el.context?.tag === "section")).toBe(true);
        // Gap #4: redundant box longhands compacted after boxModel derivation
        expect(input?.context?.boxModel).toBeDefined();
        expect(input?.properties["padding-top"]).toBeUndefined();
        expect(input?.properties["margin-top"]).toBeUndefined();
        expect(input?.properties["outline-style"]).toBeUndefined();
        expect(input?.properties["z-index"]).toBeUndefined();
        expect(visualEvidence.internalDiagnostics?.validation.valid).toBe(true);
      } finally {
        await context.close();
      }
    } finally {
      await provider.close();
    }
  }, 60_000);

  it("collects Shadow DOM stylesheets, adoptedStyleSheets, CDP shadow enrichment, chained/media custom properties, and opaque ancestor parentBg", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const { browser } = await provider.acquire();
      const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
      try {
        const page = await context.newPage();
        await page.setContent(`<!doctype html><html><head><style>
          :root { --base-hue: #155eef; --alias-accent: var(--base-hue); }
          @media (prefers-color-scheme: dark) { :root { --base-hue: #99bbff; } }
          .surface { background: #102030; padding: 16px; }
          .transparent-wrap { background: transparent; padding: 8px; }
          .fg { color: #ffffff; }
          .g { display: grid; grid-template-columns: 1fr 2fr !important; }
          .g-override { grid-template-columns: 1fr 1fr; }
        </style></head><body>
          <main class="g g-override" style="grid-template-columns: 3fr 1fr">
            <div class="surface">
              <div class="transparent-wrap"><p class="fg">Nested over opaque</p></div>
            </div>
            <div id="host"></div>
          </main>
          <script>
            const adoptedDoc = new CSSStyleSheet();
            adoptedDoc.replaceSync('.fg { letter-spacing: 0.04em; }');
            document.adoptedStyleSheets = [adoptedDoc];

            const host = document.getElementById('host');
            const root = host.attachShadow({ mode: 'open' });
            const sheet = new CSSStyleSheet();
            sheet.replaceSync('.shadow-btn { background: #224488; color: #fff; padding: 10px 14px; }');
            root.adoptedStyleSheets = [sheet];
            root.innerHTML = '<button class="shadow-btn" type="button"><span>Shadow CTA</span></button>';
          </script>
        </body></html>`);
        const { visualEvidence } = await collectVisualEvidence(
          page,
          DESIGN_EVIDENCE_LIMITS,
          "light",
        );

        // Gap #3: shadow element receives adoptedStyleSheets declarations + CDP data
        const shadowBtn = visualEvidence.elements.find(
          (el) => (el.context?.shadowDepth ?? 0) > 0 && el.role === "cta",
        );
        expect(shadowBtn).toBeDefined();
        expect(
          shadowBtn?.context?.declarations?.some(
            (d) => d.properties["background-color"] === "rgb(34, 68, 136)",
          ),
        ).toBe(true);
        // document.adoptedStyleSheets captured on light DOM node (match direct text, not ancestors)
        const fg = visualEvidence.elements.find((el) =>
          el.directText?.includes("Nested over opaque"),
        );
        expect(
          fg?.context?.declarations?.some((d) => d.properties["letter-spacing"] === "0.04em"),
        ).toBe(true);

        // Gap #6: !important grid rule beats inline style & later non-important rule
        const grid = visualEvidence.layoutRelationships?.find((l) => l.mode === "grid");
        expect(grid?.authoredGridColumns).toBe("1fr 2fr");

        // Gap #7: parentBg walks past transparent wrapper to #102030 opaque ancestor
        const fgColor = visualEvidence.colorObservations?.find(
          (c) => c.propertyCategory === "foreground" && c.normalized === "#ffffff",
        );
        expect(fgColor?.parentBg).toBe("rgb(16, 32, 48)");

        // Gap #9: chained --alias-accent resolves to active light #155eef (not dark #99bbff)
        const aliasVar = visualEvidence.cssEvidence?.customProperties.find(
          (v) => v.name === "--alias-accent",
        );
        expect(aliasVar?.resolvedValue).toBe("#155eef");
      } finally {
        await context.close();
      }
    } finally {
      await provider.close();
    }
  }, 60_000);

  it("keeps fingerprints height-invariant, matches cross-viewport correspondenceKey, and validates extra superRefine refs", () => {
    const shortCard: VisualElementEvidence = {
      selector: "div:nth-child(1)",
      role: "card",
      text: "Short",
      width: 300,
      height: 180,
      properties: { display: "flex", "flex-direction": "column", "background-color": "#fff" },
      context: { nodeId: 1, tag: "article", x: 0, y: 0, states: {}, correspondenceKey: "ck_hero" },
    };
    const tallCard: VisualElementEvidence = { ...shortCard, height: 280, text: "Much longer text" };
    // Gap #8: text wrapping height change does NOT split structurally identical cards
    expect(computeStructuralFingerprint(shortCard, [], "flex-col")).toBe(
      computeStructuralFingerprint(tallCard, [], "flex-col"),
    );

    // Gap #10: correspondenceKey matches across desktop/mobile even when DOM selector shifts
    const desktop = {
      version: 2 as const,
      sourceUrl: "https://example.com/",
      capturedAt: "2027-01-03T00:00:00.000Z",
      viewport: { width: 1440, height: 900 },
      colorScheme: "light" as const,
      elements: [
        {
          ...shortCard,
          selector: "main > div:nth-child(1) > article:nth-child(1)",
          properties: { "background-color": "#fff", padding: "24px" },
        },
      ],
      fonts: [],
      limitations: [],
    };
    const mobile = {
      ...desktop,
      viewport: { width: 390, height: 844 },
      elements: [
        {
          ...shortCard,
          selector: "main > section:nth-child(2) > article:nth-child(3)",
          properties: { "background-color": "#fff", padding: "12px" },
        },
      ],
    };
    const diffs = compareCaptures([desktop, mobile]);
    expect(diffs.some((d) => d.kind === "responsive" && d.property === "padding")).toBe(true);

    // Gap #11: superRefine rejects dangling sectionId & colorObservation node refs
    expect(
      parseVisualEvidence({
        ...desktop,
        elements: [
          {
            ...shortCard,
            context: {
              ...shortCard.context,
              nodeId: 1,
              tag: "article",
              x: 0,
              y: 0,
              states: {},
              sectionId: 999,
            },
          },
        ],
      }),
    ).toBeNull();
    expect(
      parseVisualEvidence({
        ...desktop,
        colorObservations: [
          {
            original: "#fff",
            normalized: "#ffffff",
            space: "srgb",
            alpha: 1,
            inSrgbGamut: true,
            propertyCategory: "background",
            viewportKey: "desktop",
            themeContext: "light",
            elementNodeIds: [999],
            count: 1,
          },
        ],
      }),
    ).toBeNull();

    // Gap #4: compacted default values still produce responsive diffs across DI-02 v2 captures
    const captureContext = {
      requestedViewport: { width: 1440, height: 900 },
      requestedColorScheme: "light" as const,
    };
    const compactedDiffs = compareCaptures([
      {
        ...desktop,
        captureContext,
        elements: [{ ...shortCard, properties: { "background-color": "#fff" } }],
      },
      {
        ...mobile,
        captureContext: {
          ...captureContext,
          requestedViewport: { width: 390, height: 844 },
        },
        elements: [
          {
            ...shortCard,
            properties: {
              "background-color": "#fff",
              position: "sticky",
              "border-right-width": "1px",
            },
          },
        ],
      },
    ]);
    expect(compactedDiffs.some((d) => d.property === "position")).toBe(true);
    expect(compactedDiffs.some((d) => d.property === "border-right-width")).toBe(true);

    // Gap #4: genuine post-compaction overflow remains above CAPTURE_VIEW_MAX_BYTES
    const oversized = compactEvidenceToBudget(
      {
        viewport: { width: 1000, height: 800 },
        elements: [
          {
            ...shortCard,
            properties: { "background-color": "x".repeat(CAPTURE_VIEW_MAX_BYTES + 1000) },
          },
        ],
      },
      DESIGN_EVIDENCE_LIMITS,
    );
    expect(oversized.serializedBytes).toBeGreaterThan(CAPTURE_VIEW_MAX_BYTES);
    expect(oversized.valid).toBe(false);
  });
});
