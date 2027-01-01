import { describe, expect, it } from "vitest";
import { captureDesignVisual } from "~/features/scrape/services/capture/design-visual";
import { collectVisualEvidence } from "~/features/scrape/services/capture/evidence";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { designIntelligenceFixtures } from "~/features/scrape/tests/design-intelligence-fixtures";
import { evaluatePublicArtifact } from "~/features/scrape/tests/fix13-evaluation";
import { DESIGN_EVIDENCE_LIMITS } from "~/features/scrape/types/design-evidence";
import {
  DESIGN_VISUAL_MAX_BYTES,
  type DesignVisualCapture,
} from "~/features/scrape/types/design-visual";
import { projectDesignLanguage } from "~/features/scrape/utils/design/language-tokens";
import { tokenEntries } from "~/features/scrape/utils/design/md-css";
import { designModelFromEvidence } from "~/features/scrape/utils/design/md-inspector";
import { validatePublicDesignMd as validateDesignMd } from "~/features/scrape/utils/design/public-document";
import { AiClientError } from "~/lib/ai/client";
import { mergeDesignEvidence } from "./capture-plan";
import { generateDesignMd, prepareDesignModel } from "./generate";
import {
  buildSynthesisEvidence,
  parseSynthesisResponse,
  retainSupportedInterpretations,
} from "./synthesis";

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
      for (const [name, source] of Object.entries(designIntelligenceFixtures)) {
        const views = [];
        let visual: DesignVisualCapture | undefined;
        for (const width of name === "editorial" ? [1000] : [1000, 400]) {
          const context = await browser.newContext({ viewport: { width, height: 800 } });
          try {
            const page = await context.newPage();
            await page.setContent(source);
            const captureStarted = performance.now();
            const { visualEvidence } = await collectVisualEvidence(page, DESIGN_EVIDENCE_LIMITS);
            if (name === "marketing" && width === 1000) {
              visual = await captureDesignVisual(page, visualEvidence);
              expect(visual?.image.byteLength).toBeGreaterThan(0);
              expect(visual?.image.byteLength).toBeLessThanOrEqual(DESIGN_VISUAL_MAX_BYTES);
              expect(visual?.regions[0]?.width).toBeGreaterThan(0);
              console.info(
                JSON.stringify({
                  localVisualBytes: visual?.image.byteLength,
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
            if (name === "dense" && width === 1000) {
              const action = page.locator("button").first();
              await action.evaluate((element) =>
                element.addEventListener(
                  "mouseenter",
                  () => element.setAttribute("data-fixture-hovered", "true"),
                  { once: true },
                ),
              );
              await action.hover({ timeout: 3000 });
              expect(await action.getAttribute("data-fixture-hovered")).toBe("true");
              const observed = (await collectVisualEvidence(page, DESIGN_EVIDENCE_LIMITS))
                .visualEvidence;
              expect(
                observed.elements.some(
                  (element) =>
                    element.role === "cta" &&
                    element.properties["background-color"] === "rgb(170, 85, 0)",
                ),
              ).toBe(true);
            }
            if (name === "editorial") {
              expect(
                visualEvidence.elements.some((element) =>
                  element.context?.platformFonts?.some((font) => font.glyphCount > 0),
                ),
              ).toBe(true);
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
          const translucent = language.paints.find(
            (paint) => paint.alpha === 0.3 && paint.roles.includes("action-fill"),
          );
          const darkCanvas = language.paints.find((paint) => paint.value === "#20242b");
          expect(
            language.paintRelationships?.some(
              (relationship) =>
                relationship.backgroundLayers[0] === translucent?.id &&
                relationship.backgroundLayers.at(-1) === darkCanvas?.id,
            ),
          ).toBe(true);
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
        if (model.language) {
          const projection = projectDesignLanguage(model.language, "Fixture");
          if (name === "dense") {
            const card = projection?.observedComponents.find((component) =>
              component.roles.includes("card"),
            );
            expect(
              card?.treatments?.some(
                (variant) =>
                  variant.properties.padding === "14px" &&
                  variant.properties["border-radius"] === "5px" &&
                  variant.properties["border-top-width"] === "1px",
              ),
            ).toBe(true);
          }
          if (name === "marketing") {
            const action = projection?.observedComponents.find((component) =>
              component.roles.includes("cta"),
            );
            expect(action?.treatments?.[0]?.properties).toMatchObject({
              padding: "9px 19px",
              "background-color": "rgba(255, 255, 255, 0.3)",
            });
          }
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
        if (border) {
          const invalidBinding = JSON.stringify({
            ...response,
            semanticBindings: [{ alias: border.id, role: "primary-action" }],
          });
          const strict = parseSynthesisResponse(invalidBinding, evidence);
          expect(strict.cause).toBe("unsupported_claim");
          const retained = retainSupportedInterpretations(invalidBinding, evidence, strict);
          expect(retained.status).toBe("applied");
          expect(retained.synthesis?.semanticBindings).toEqual([]);
          expect(retained.issues).toHaveLength(1);
        }
        const visualRegion = visual?.regions[0];
        const visualResponse = visualRegion
          ? {
              ...response,
              artDirection: [
                {
                  mediaIndex: visualRegion.mediaIndex,
                  description: "Use a framed geometric gradient composition.",
                },
              ],
            }
          : response;
        if (visualRegion)
          expect(parseSynthesisResponse(JSON.stringify(visualResponse), evidence).cause).toBe(
            "unknown_reference",
          );
        const synthesized = await generateDesignMd(first, {
          aiConfig: {
            configured: true,
            baseUrl: "http://localhost/v1",
            apiKey: "fixture",
            model: "fixture",
            ...(visual ? { visionEnabled: true } : {}),
          },
          ...(visual ? { visual: { viewId: 1, capture: visual } } : {}),
          chat: async (_config, request) => {
            expect(request.image).toEqual(visual?.image);
            return { text: JSON.stringify(visualResponse), finishReason: "stop" };
          },
        });
        expect(synthesized.enrichment.status).toBe("applied");
        if (visual) {
          expect(
            synthesized.model.language?.views[0]?.interpretation?.artDirection?.[0]?.mediaIndex,
          ).toBe(visualRegion?.mediaIndex);
          const fallback = await generateDesignMd(first, {
            aiConfig: {
              configured: true,
              baseUrl: "http://localhost/v1",
              apiKey: "fixture",
              model: "fixture",
              visionEnabled: true,
            },
            visual: { viewId: 1, capture: visual },
            chat: async (_config, request) => {
              if (request.image) throw new AiClientError("unsupported-input");
              expect(
                JSON.parse(request.messages[0]?.content ?? "{}").visualEvidence,
              ).toBeUndefined();
              return { text: JSON.stringify(response), finishReason: "stop" };
            },
          });
          expect(fallback.enrichment.status).toBe("applied");
          expect(fallback.model.language?.views[0]?.interpretation?.artDirection).toEqual([]);
        }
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
        const documentStarted = performance.now();
        const finalArtifact = await generateDesignMd(merged, {
          aiConfig: unconfigured,
          title: `Fixture ${name}`,
        });
        await evaluatePublicArtifact(
          name,
          finalArtifact,
          performance.now() - documentStarted,
          browser,
        );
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
