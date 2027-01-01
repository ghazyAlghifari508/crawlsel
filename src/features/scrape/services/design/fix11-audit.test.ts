import { describe, expect, it } from "vitest";
import { collectVisualEvidence } from "~/features/scrape/services/capture/evidence";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { DESIGN_EVIDENCE_LIMITS } from "~/features/scrape/types/design-evidence";
import { tokenEntries } from "~/features/scrape/utils/design/md-css";
import { designModelFromEvidence } from "~/features/scrape/utils/design/md-inspector";
import { validateDesignMd } from "~/features/scrape/utils/design/md-render";
import { mergeDesignEvidence } from "./capture-plan";
import { generateDesignMd, prepareDesignModel } from "./generate";
import { buildSynthesisEvidence, parseSynthesisResponse } from "./synthesis";

// Original, offline fixtures. They use no external resources or provider calls.
const editorial = `<style>
body{background:#f4e9d9;color:#24242a;font:17px/26px Georgia,serif}
h1{font: bold 42px/46px Georgia,serif} p{max-width:36rem}
small{font:italic 13px/18px Arial,sans-serif}
</style><main><h1>Field notes</h1><p>Observations from a quiet garden.</p>
<small>Editorial caption</small></main>`;

const dense = `<style>
body{background:#e7edf2;font:14px/20px Arial,sans-serif;color:#24364a}
.panel{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:21px}
.tile{padding:14px;border:1px solid #24364a;border-radius:5px;background:white}
button{display:inline-flex;align-items:center;gap:7px;height:30px;background:#24364a;color:white;border:0}
button[aria-selected=true]{background:#446699} button:hover{background:#aa5500}
button.round{border-radius:999px} button.rounder{border-radius:9999px}
@media(max-width:600px){.panel{grid-template-columns:1fr}}
</style><main><h1>Inventory</h1><div class="panel"><div class="tile"><h2>Stock</h2>
<button class="round"><span>Open</span></button><button class="rounder">Close</button>
<button role="tab" aria-selected="true">Summary</button></div>
<div class="tile"><h2>Orders</h2><input aria-label="Filter"><table><tbody><tr><td>12 units</td></tr></tbody></table></div></div></main>`;

const marketing = `<style>
body{background:#20242b;color:white;font:16px/24px Arial,sans-serif}
section{display:flex;align-items:center;gap:19px;padding:38px}
button{padding:9px 19px;background:rgba(255,255,255,.3);color:white;border:0}
figure{background:linear-gradient(135deg,#cc6633,#224488);width:180px;height:150px}
svg{width:20px;height:20px;fill:none;stroke:white;stroke-width:2}
@media(max-width:600px){section{flex-direction:column}}
</style><main><section><div><h1>Make room</h1><p>Discover a different way to organize ideas.</p>
<button><svg viewBox="0 0 20 20"><path d="M2 10h16"/></svg><span>Explore</span></button></div>
<figure aria-label="Abstract color illustration"></figure></section></main>`;

const unconfigured = {
  configured: false,
  reason: "missing-model",
  baseUrl: null,
  model: "",
} as const;

describe("FIX-11 offline pipeline evaluation", () => {
  it("records stage boundaries across original editorial, dense and media fixtures", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const { browser } = await provider.acquire();
      for (const [name, source] of Object.entries({ editorial, dense, marketing })) {
        const views = [];
        for (const width of name === "editorial" ? [1000] : [1000, 400]) {
          const context = await browser.newContext({ viewport: { width, height: 800 } });
          try {
            const page = await context.newPage();
            await page.setContent(source);
            const captureStarted = performance.now();
            const { visualEvidence } = await collectVisualEvidence(page, DESIGN_EVIDENCE_LIMITS);
            if (name === "marketing" && width === 1000) {
              const screenshot = await page.screenshot({
                type: "jpeg",
                quality: 70,
                timeout: 5000,
              });
              expect(screenshot.byteLength).toBeGreaterThan(0);
              expect(screenshot.byteLength).toBeLessThan(500_000);
              expect(
                visualEvidence.elements.some(
                  (element) =>
                    element.role === "media" && element.context && element.context.x >= 0,
                ),
              ).toBe(true);
              console.info(
                JSON.stringify({
                  localVisualBytes: screenshot.byteLength,
                  viewport: visualEvidence.viewport,
                }),
              );
            }
            console.info(
              JSON.stringify({
                fixture: name,
                width,
                captureMs: Math.round(performance.now() - captureStarted),
                elements: visualEvidence.elements.length,
                evidenceBytes: Buffer.byteLength(JSON.stringify(visualEvidence)),
              }),
            );
            expect(visualEvidence.elements.some((element) => element.role === "h1")).toBe(true);
            views.push(visualEvidence);
            if (name === "editorial") {
              const cdp = await context.newCDPSession(page);
              try {
                await cdp.send("DOM.enable");
                await cdp.send("CSS.enable");
                const { root } = await cdp.send("DOM.getDocument");
                const { nodeId } = await cdp.send("DOM.querySelector", {
                  nodeId: root.nodeId,
                  selector: "h1",
                });
                const fonts = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
                const snapshot = await cdp.send("DOMSnapshot.captureSnapshot", {
                  computedStyles: ["color", "font-family"],
                  includeDOMRects: true,
                });
                const accessibility = await cdp.send("Accessibility.getPartialAXTree", { nodeId });
                console.info(
                  JSON.stringify({
                    localCdp: {
                      platformFontCount: fonts.fonts.length,
                      snapshotDocuments: snapshot.documents.length,
                      axNodes: accessibility.nodes.length,
                    },
                  }),
                );
              } finally {
                await cdp.detach();
              }
            }
          } finally {
            await context.close();
          }
        }
        const first = views[0];
        if (!first) throw new Error("No capture");
        const model = prepareDesignModel(first);
        const language = model.language?.views[0];
        expect(language).toBeDefined();
        if (!language) throw new Error("Canonical view missing");
        if (name === "editorial")
          expect(
            model.typography.some(
              (entry) =>
                entry.role === "Caption" &&
                entry.fontSize === "13px" &&
                entry.fontStyle === "italic",
            ),
          ).toBe(true);
        if (name === "dense") {
          expect(
            language.components.some(
              (family) =>
                family.role === "tab" &&
                family.variants.some((variant) =>
                  variant.states.some((state) => state["aria-selected"] === "true"),
                ),
            ),
          ).toBe(true);
          expect(language.components.some((family) => family.role === "card")).toBe(true);
          expect(
            language.components
              .find((family) => family.role === "cta")
              ?.variants.some((variant) =>
                variant.parts.some((part) =>
                  part.declarations?.some(
                    (declaration) =>
                      (declaration.state === "hover" &&
                        declaration.properties["background-color"] === "rgb(170, 85, 0)") ||
                      (declaration.state === "hover" &&
                        declaration.properties["background-color"] === "#aa5500"),
                  ),
                ),
              ),
          ).toBe(true);
          const ink = language.paints.find((paint) => paint.value === "#24364a");
          expect(ink?.roles).toEqual(expect.arrayContaining(["text", "action-fill", "border"]));
          expect(
            language.aliases.filter((alias) => alias.paint === ink?.id).map((alias) => alias.role),
          ).toEqual(expect.arrayContaining(["text", "action-fill", "border"]));
        }
        if (name === "marketing") {
          const action = language.components.find((family) => family.role === "cta")?.variants[0];
          expect(
            action?.parts.some(
              (part) => part.role === "leading-icon" && part.dimensions.width === 20,
            ),
          ).toBe(true);
          expect(action?.parts.some((part) => part.role === "label" && part.typography)).toBe(true);
          expect(
            language.paints.some(
              (paint) => paint.alpha > 0 && paint.alpha < 1 && paint.roles.includes("action-fill"),
            ),
          ).toBe(true);
        }
        const evidence = buildSynthesisEvidence(model);
        const response = {
          essence: "A coherent visual system.",
          overview: "Use a clear hierarchy.",
          identityNarrative: "Pair the text styles with deliberate spacing.",
          componentPatterns: [],
          layoutPrinciples: [],
          implementationGuidance: [],
          limitations: [],
        };
        const accepted = parseSynthesisResponse(JSON.stringify(response), evidence);
        const rejected = parseSynthesisResponse(
          JSON.stringify({ ...response, overview: "Use 9876px spacing." }),
          evidence,
        );
        expect(accepted.status).toBe("applied");
        expect(rejected.cause).toBe("unknown_value");
        const border = language.aliases.find((alias) => alias.role === "border");
        if (border)
          expect(
            parseSynthesisResponse(
              JSON.stringify({
                ...response,
                semanticBindings: [{ alias: border.id, role: "primary-action" }],
              }),
              evidence,
            ).cause,
          ).toBe("unsupported_claim");
        const generated = await generateDesignMd(first, { aiConfig: unconfigured });
        expect(generated.enrichment.cause).toBe("unconfigured");
        expect(validateDesignMd(generated.document)).toEqual([]);
        const synthesized = await generateDesignMd(first, {
          aiConfig: {
            configured: true,
            baseUrl: "http://localhost/v1",
            apiKey: "fixture",
            model: "fixture",
          },
          chat: async () => ({ text: JSON.stringify(response), finishReason: "stop" }),
        });
        expect(synthesized.enrichment.status).toBe("applied");
        expect(synthesized.model.language?.views[0]?.interpretation?.identity).toBe(
          response.identityNarrative,
        );
        expect(validateDesignMd(synthesized.document)).toEqual([]);
        const merged = mergeDesignEvidence(views, {
          viewport: views.length > 1 ? "both" : "desktop",
          theme: "auto",
          focus: "complete",
          depth: "standard",
          codeReference: "both",
        });
        const combined = prepareDesignModel(merged);
        if (name === "dense")
          expect(
            combined.language?.responsive.some(
              (change) => change.property === "grid-template-columns",
            ),
          ).toBe(true);
        const tokens = tokenEntries(model);
        console.info(
          JSON.stringify({
            fixture: name,
            browserRoles: first.elements.map(({ role }) => role),
            colors: model.colors.map(({ value, role, contexts }) => ({ value, role, contexts })),
            typeRoles: model.typography.map(({ role, fontFamily, fontSize, lineHeight }) => ({
              role,
              fontFamily,
              fontSize,
              lineHeight,
            })),
            components: model.observedComponents.map(({ name, treatmentCount }) => ({
              name,
              treatmentCount,
            })),
            radii: model.radii.map(({ value, shape }) => ({ value, shape })),
            observations: model.observations?.map(({ category, property, value }) => ({
              category,
              property,
              value,
            })),
            responsiveProperties: combined.comparisons?.map(({ role, property }) => ({
              role,
              property,
            })),
            payloadChars: evidence.payload.length,
            evidenceChars: JSON.stringify(first).length,
            canonicalChars: JSON.stringify(model.language).length,
            validation: { accepted: accepted.status, rejected: rejected.cause },
            mockEnrichment: synthesized.enrichment.status,
            mockModelUnchanged:
              JSON.stringify(synthesized.model) === JSON.stringify(generated.model),
            mockDocChars: synthesized.document.length,
            exportAliases: tokens.map(({ name, value }) => ({ name, value })),
            docChars: generated.document.length,
            publicDiagnostics: /Coverage & Important Limitations/.test(generated.document),
            inspectorAvailable: designModelFromEvidence(first, generated.document) !== null,
          }),
        );
      }
    } finally {
      await provider.close();
    }
  }, 60_000);
});
