import http from "node:http";
import { describe, expect, it } from "vitest";
import { collectCdpEvidence } from "~/features/scrape/services/capture/cdp-snapshot";
import { collectVisualEvidence } from "~/features/scrape/services/capture/evidence";
import { computeStructuralFingerprint } from "~/features/scrape/services/capture/evidence-candidates";
import {
  CAPTURE_VIEW_MAX_BYTES,
  classifyCaptureFailureCategory,
  compactEvidenceToBudget,
  validateCaptureEvidence,
} from "~/features/scrape/services/capture/evidence-validate";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { navigateAndSettle } from "~/features/scrape/services/capture/navigation";
import { selectPlatformFontTargets } from "~/features/scrape/services/capture/platform-fonts";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import {
  DESIGN_EVIDENCE_LIMITS,
  parseVisualEvidence,
  type VisualElementEvidence,
} from "~/features/scrape/types/design-evidence";
import { ExtractionError } from "~/lib/errors";

describe("DI-02 capture & structural analysis", () => {
  it("preserves painted aria-hidden icons, skips aria-hidden text and sr-only, keeps 1px divider, offscreen footer, idRefs, and shadow DOM", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const { browser } = await provider.acquire();
      const context = await browser.newContext({ viewport: { width: 1000, height: 600 } });
      try {
        const page = await context.newPage();
        await page.setContent(`<!doctype html><html><head><style>
          body { margin: 0; font-family: Arial, sans-serif; color: #111; background: #fff; }
          h1 { font-family: Georgia, serif; }
          .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
          .divider { border: 0; height: 1px; background: #ddd; width: 100%; }
          .spacer { height: 900px; }
          button { display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; }
          svg { width: 16px; height: 16px; stroke: #222; fill: none; }
        </style></head><body>
          <main>
            <h1><span>Wrapped Heading</span></h1>
            <button type="button"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 8h12"/></svg><span>Save</span></button>
            <div aria-hidden="true">Hidden-Aria-Text</div>
            <span class="sr-only">Screen reader only label</span>
            <label for="email-input">Email</label>
            <input id="email-input" type="email" />
            <div role="tablist"><button role="tab" aria-controls="panel-1" aria-selected="true">Tab 1</button></div>
            <div role="tabpanel" id="panel-1"><p>Panel content</p></div>
            <hr class="divider" />
            <div id="shadow-host"></div>
            <div class="spacer"></div>
            <footer><p>Offscreen footer content</p></footer>
          </main>
          <script>
            const host = document.getElementById('shadow-host');
            const root = host.attachShadow({ mode: 'open' });
            root.innerHTML = '<div style="padding:12px;background:#eef"><span>Shadow Content</span></div>';
          </script>
        </body></html>`);

        const { visualEvidence } = await collectVisualEvidence(
          page,
          DESIGN_EVIDENCE_LIMITS,
          "light",
        );
        expect(visualEvidence.version).toBe(2);
        const elements = visualEvidence.elements;

        // RC-01: painted aria-hidden icon retained as decorative, text div skipped as its own node
        const decorativeIcon = elements.find((el) => el.role === "svg" && el.context?.decorative);
        expect(decorativeIcon?.context?.visibility).toBe("decorative");
        expect(elements.some((el) => el.directText?.includes("Hidden-Aria-Text"))).toBe(false);

        // Visually hidden a11y-only element excluded and counted in diagnostics
        expect(elements.some((el) => el.directText?.includes("Screen reader only label"))).toBe(
          false,
        );
        expect(visualEvidence.internalDiagnostics?.sampling.a11yOnlyCount).toBeGreaterThanOrEqual(
          1,
        );
        expect(
          visualEvidence.internalDiagnostics?.sampling.decorativeIconsRetained,
        ).toBeGreaterThanOrEqual(1);

        // Small 1px divider and offscreen footer retained
        expect(elements.some((el) => el.context?.tag === "hr" && el.height <= 2)).toBe(true);
        const footer = elements.find((el) => el.role === "footer");
        expect(footer?.context?.inViewport).toBe(false);
        expect(
          visualEvidence.internalDiagnostics?.sampling.offscreenRetained,
        ).toBeGreaterThanOrEqual(1);

        // Open Shadow DOM captured with shadowDepth and parentId referencing host
        const shadowEl = elements.find((el) => (el.context?.shadowDepth ?? 0) > 0);
        expect(shadowEl).toBeDefined();
        expect(shadowEl?.selector).toContain(">>>");
        expect(shadowEl?.context?.parentId).toBeDefined();

        // ARIA idRef edges (label-for and aria-controls)
        const edges = visualEvidence.documentStructure?.edges ?? [];
        expect(edges.some((e) => e.relation === "label-for")).toBe(true);
        expect(edges.some((e) => e.relation === "aria-controls")).toBe(true);

        // RC-05: wrapped <h1><span>Wrapped Heading</span></h1> stack is selected for platform fonts
        const heading = elements.find((el) => el.role === "h1");
        const georgiaTarget = selectPlatformFontTargets(elements).find((el) =>
          el.properties["font-family"]?.includes("Georgia"),
        );
        expect(georgiaTarget?.text).toContain("Wrapped Heading");
        expect(heading?.context?.boxModel).toBeDefined();
        expect(visualEvidence.typographyObservations?.some((t) => t.roles.includes("h1"))).toBe(
          true,
        );

        // CDP capability diagnostics populated cleanly
        expect(visualEvidence.internalDiagnostics?.capabilities.cdpSession).toBe("supported");
        expect(visualEvidence.internalDiagnostics?.capabilities.forcePseudoState).toBe("deferred");
        expect(visualEvidence.internalDiagnostics?.validation.valid).toBe(true);
      } finally {
        await context.close();
      }
    } finally {
      await provider.close();
    }
  }, 60_000);

  it("handles 350+ reset rules, grouped hover selectors, @media, @keyframes, reduced motion, custom props, modern colors, and authored grid tracks", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const { browser } = await provider.acquire();
      const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
      try {
        const page = await context.newPage();
        const resetRules = Array.from({ length: 340 }, (_, i) => `.reset-${i} { margin: 0; }`).join(
          "\n",
        );
        await page.setContent(`<!doctype html><html><head><style>
          ${resetRules}
          :root { --accent: oklch(0.65 0.2 250); --space-card: 20px; --unused-var: #abcdef; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: var(--space-card); }
          .hero { background: linear-gradient(135deg, #112233, color(display-p3 0.2 0.4 0.8)); color: #fff; padding: 24px; }
          .btn { background: var(--accent); color: #fff; padding: 10px 14px; border: 1px solid var(--accent); transition: background 150ms ease; }
          .btn:hover, .alt-btn:hover { background: #aa5500; }
          .card { padding: 16px; border: 1px solid #d0d7de; border-radius: 8px; background: #fff; }
          .card-a { display: flex; flex-direction: column; gap: 8px; }
          @keyframes pulse { 0% { opacity: 1; } 50% { opacity: 0.6; } 100% { opacity: 1; } }
          .badge { animation: pulse 2s linear infinite; }
          @media (max-width: 640px) { .grid { grid-template-columns: 1fr; } }
          @media (prefers-reduced-motion: reduce) { .badge { animation: none; } }
        </style></head><body>
          <main class="grid">
            <section class="hero"><h1>Modern</h1><span class="badge">Live</span></section>
            <article class="card card-a"><h2>Card One</h2><p>Alpha description</p><button class="btn">Go</button></article>
            <article class="card card-a"><h2>Card Two</h2><p>Beta description</p><button class="alt-btn">Run</button></article>
            <article class="card"><img width="120" height="80" alt="" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='80'/>"/><h3>Distinct</h3><a href="/more">More</a></article>
          </main>
        </body></html>`);

        const { visualEvidence } = await collectVisualEvidence(
          page,
          DESIGN_EVIDENCE_LIMITS,
          "light",
        );

        // RC-02: reaches grouped :hover rules and @media beyond old 250-rule cap
        const btn = visualEvidence.elements.find((el) => el.role === "cta");
        expect(btn?.context?.declarations?.some((d) => d.state === "hover")).toBe(true);
        expect(
          visualEvidence.cssEvidence?.mediaQueries.some((m) =>
            m.condition.includes("max-width: 640px"),
          ),
        ).toBe(true);
        expect(visualEvidence.cssEvidence?.visitedRules).toBeGreaterThan(340);

        // RC-04: custom properties tracked at view level (non-color stays out of element.variables)
        const cp = visualEvidence.cssEvidence?.customProperties ?? [];
        expect(cp.some((v) => v.name === "--accent" && v.referenced)).toBe(true);
        expect(cp.some((v) => v.name === "--space-card" && v.referenced)).toBe(true);
        expect(cp.some((v) => v.name === "--unused-var" && !v.referenced)).toBe(true);
        expect(
          visualEvidence.elements.every((el) => !el.variables || !("--space-card" in el.variables)),
        ).toBe(true);
        const main = visualEvidence.elements.find((el) => el.role === "main");
        expect(main?.context?.declarations?.[0]?.properties.padding).toBe("var(--space-card)");

        // Authored grid tracks vs computed pixels preserved
        const gridLayout = visualEvidence.layoutRelationships?.find((l) => l.mode === "grid");
        expect(gridLayout?.authoredGridColumns).toBe("1fr 1fr");
        expect(gridLayout?.computedGridColumns).toContain("px");

        // Modern color observations including gradient stops
        const colors = visualEvidence.colorObservations ?? [];
        expect(colors.some((c) => c.propertyCategory === "gradient-stop")).toBe(true);
        expect(colors.some((c) => c.space === "p3" || c.original.includes("display-p3"))).toBe(
          true,
        );

        // Motion: declared, keyframes, reduced-motion, state selectors distinguished
        expect(visualEvidence.motionObservations?.keyframes.some((k) => k.name === "pulse")).toBe(
          true,
        );
        expect(visualEvidence.motionObservations?.reducedMotionQueries.length).toBeGreaterThan(0);
        expect(visualEvidence.motionObservations?.stateSelectors.length).toBeGreaterThan(0);

        // Component candidates group repeated cards independently of text/class
        const cards = (visualEvidence.componentCandidates ?? []).filter((c) => c.role === "card");
        expect(cards.some((c) => c.repeatCount >= 2)).toBe(true);
        expect(cards.some((c) => c.hasMedia)).toBe(true);
      } finally {
        await context.close();
      }
    } finally {
      await provider.close();
    }
  }, 60_000);

  it("handles S02 5200+ DOM nodes, inner scroll lazy loading, and graceful CDP fallback", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const { browser } = await provider.acquire();
      const context = await browser.newContext({ viewport: { width: 1000, height: 600 } });
      try {
        const page = await context.newPage();
        const lazyHtml = `<!doctype html><html><body style="margin:0"><div id="scroller" style="height:400px;width:800px;overflow-y:auto"><div style="height:1200px">Scrollable</div></div><script>document.getElementById('scroller').addEventListener('scroll',()=>{if(!document.getElementById('lazy-card')){const d=document.createElement('div');d.id='lazy-card';d.textContent='Lazy Mounted';document.getElementById('scroller').appendChild(d);}});</script></body></html>`;
        const server = http.createServer((_req, res) => {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(lazyHtml);
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        try {
          const address = server.address();
          if (!address || typeof address === "string") throw new Error("No fixture server address");
          const nav = await navigateAndSettle(page, {
            url: `http://127.0.0.1:${address.port}/lazy`,
            scrollForLazyContent: true,
            networkIdleTimeoutMs: 500,
          });
          expect(nav.scrollSummary?.innerScrollContainersScrolled).toBeGreaterThanOrEqual(1);
          expect(nav.scrollSummary?.lazyScrollSteps).toBeGreaterThanOrEqual(1);
          expect(await page.locator("#lazy-card").count()).toBe(1);
        } finally {
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }

        // S02: 5200+ DOM nodes with CDP explicitly disabled (baseline fallback)
        const nodes = Array.from({ length: 5200 }, (_, i) => `<span>${i}</span>`).join("");
        await page.setContent(
          `<!doctype html><html><body><h1>Big</h1>${nodes}<input aria-label="Rare" /><button>CTA</button><footer>Footer</footer></body></html>`,
        );
        const fallback = await collectVisualEvidence(page, DESIGN_EVIDENCE_LIMITS, "auto", {
          disableCdp: true,
        });
        expect(fallback.visualEvidence.elements.length).toBeLessThanOrEqual(250);
        expect(fallback.visualEvidence.internalDiagnostics?.sampling.truncated).toBe(true);
        expect(fallback.visualEvidence.internalDiagnostics?.capabilities.cdpSession).toBe(
          "unsupported",
        );
        expect(fallback.visualEvidence.internalDiagnostics?.validation.valid).toBe(true);

        // Simulated CDP command failures degrade gracefully without throwing
        // cast boundary: minimal Page double covering context().newCDPSession() only.
        const failingPage = {
          context: () => ({
            newCDPSession: async () => ({
              send: async (method: string) => {
                if (method === "DOM.enable" || method === "CSS.enable") return {};
                if (method === "DOM.getDocument") return { root: { nodeId: 1 } };
                throw new Error(`Unsupported CDP method: ${method}`);
              },
              detach: async () => undefined,
            }),
          }),
        } as unknown as Parameters<typeof collectCdpEvidence>[0];
        const failingCdp = await collectCdpEvidence(failingPage, fallback.visualEvidence.elements);
        expect(failingCdp.capabilities.cdpSession).toBe("supported");
        expect(failingCdp.capabilities.domSnapshot).toBe("failed");
        expect(failingCdp.capabilities.mediaQueries).toBe("failed");
        expect(failingCdp.errors.length).toBeGreaterThanOrEqual(2);
      } finally {
        await context.close();
      }
    } finally {
      await provider.close();
    }
  }, 60_000);

  it("fingerprints structurally independent of text/class, validates/compacts budgets, preserves legacy v1, and classifies failures", () => {
    const base: VisualElementEvidence = {
      selector: "div:nth-child(1)",
      role: "card",
      text: "Alpha Card",
      width: 300,
      height: 180,
      properties: {
        display: "flex",
        "flex-direction": "column",
        "background-color": "rgb(255, 255, 255)",
        "border-radius": "8px",
      },
      context: { nodeId: 1, tag: "article", x: 0, y: 0, states: {} },
    };
    const renamed: VisualElementEvidence = {
      ...base,
      selector: "div:nth-child(9)",
      text: "Completely Different Copy",
      context: { nodeId: 2, tag: "article", x: 400, y: 0, states: {} },
    };
    const childH: VisualElementEvidence = {
      selector: "h2:nth-child(1)",
      role: "h2",
      text: "Title",
      width: 260,
      height: 24,
      properties: {},
      context: { nodeId: 3, parentId: 1, tag: "h2", x: 0, y: 0, states: {} },
    };
    const childImg: VisualElementEvidence = {
      ...childH,
      role: "img",
      context: { nodeId: 4, tag: "img", x: 0, y: 0, states: {} },
    };
    expect(computeStructuralFingerprint(base, [childH], "flex-col")).toBe(
      computeStructuralFingerprint(renamed, [childH], "flex-col"),
    );
    expect(computeStructuralFingerprint(base, [childH], "flex-col")).not.toBe(
      computeStructuralFingerprint(base, [childImg], "flex-col"),
    );

    // Legacy v1 compatibility
    expect(parseVisualEvidence(FIXTURE)).not.toBeNull();

    // Validation catches broken edge/geometry
    const invalid = validateCaptureEvidence(
      {
        viewport: { width: 1000, height: 800 },
        elements: [{ ...base, width: 0 }],
        documentStructure: {
          regions: [],
          edges: [{ from: 1, to: 999, relation: "parent-child" }],
        },
      },
      DESIGN_EVIDENCE_LIMITS,
    );
    expect(invalid.valid).toBe(false);
    expect(invalid.issues).toContain("invalid-element-geometry");
    expect(invalid.issues).toContain("invalid-structure-edge-ref");

    // Budget compaction shrinks oversized optional colorObservations without dropping elements
    const oversized = {
      viewport: { width: 1000, height: 800 },
      elements: [base],
      colorObservations: Array.from({ length: 240 }, (_, i) => ({
        original: `rgb(${i}, 1, 2)`.padEnd(8000, " "),
        normalized: `rgb(${i}, 1, 2)`,
        space: "srgb",
        alpha: 1,
        inSrgbGamut: true,
        propertyCategory: "background" as const,
        viewportKey: "desktop",
        themeContext: "light" as const,
        elementNodeIds: [1],
        count: 1,
      })),
    };
    const compacted = compactEvidenceToBudget(oversized, DESIGN_EVIDENCE_LIMITS);
    expect(compacted.serializedBytes).toBeLessThanOrEqual(CAPTURE_VIEW_MAX_BYTES);
    expect(oversized.elements).toHaveLength(1);

    // Failure classification distinguishes categories cleanly
    expect(classifyCaptureFailureCategory(new ExtractionError("BROWSER_CAPACITY"))).toBe(
      "provider-capacity-failure",
    );
    expect(classifyCaptureFailureCategory(new ExtractionError("WEBSITE_ACCESS_DENIED"))).toBe(
      "website-access-restricted",
    );
    expect(classifyCaptureFailureCategory(new ExtractionError("WEBSITE_NAVIGATION_TIMEOUT"))).toBe(
      "page-readiness-timeout",
    );
    expect(classifyCaptureFailureCategory(new ExtractionError("JOB_TIMEOUT"))).toBe("cancellation");
    expect(
      classifyCaptureFailureCategory(
        new ExtractionError("CAPTURE_FAILED", "disconnect", {
          failureReason: "browser-disconnect",
        }),
      ),
    ).toBe("browser-connection-failure");
  });
});
