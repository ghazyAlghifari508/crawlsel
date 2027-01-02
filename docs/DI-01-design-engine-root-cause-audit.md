# DI-01 — Design Engine Root Cause Audit

Audit date: 2027-01-02. Phase: **DI-01** (read-only code inspection, artifact analysis, and root cause diagnosis; no production files modified).

## 1. Executive summary

Crawlsel's `DESIGN.md` engine has **already completed significant foundational upgrades** across FIX-02 (Responses API structured output, repair, honest enrichment status), FIX-08 (`colorjs.io` modern color spaces, CSS radius geometry), FIX-12 (DOM v2 parent/geometry graph, bounded CSSOM declarations, `platformFonts`, `DesignLanguage` v1 JSONB persistence, ephemeral multimodal screenshot transport), FIX-13 (`renderPublicDesignMd`, canonical token registry, Tailwind v4 compilation test, clean public v3 contract), TPL-03 (AST Markdown parser, `adaptCanonicalDesignLanguage`, fail-closed publication validator), and QA-03 (security & integrity audit).

**However, direct source inspection and examination of the four `docs/evaluations/fix-13/*.DESIGN.md` artifacts reveal 22 confirmed architectural and implementation defects across all 8 layers.** Crucially, **most remaining weaknesses do NOT originate from the AI model.** They originate from:

1. **Capture & visual-eligibility blind spots (Layers 1 & 5):** `captureDesignVisual` returns `undefined` on any page without an `<img>`/`<figure>`/`<video>`/`<canvas>` ≥ 2.5% of the viewport; `evidence-page.ts` drops all `aria-hidden="true"` decorative button icons and ignores open `ShadowRoot` trees; `evidence-declarations.ts` hits a 250-rule cap inside modern resets/frameworks and skips grouped/compound state selectors; `navigation.ts` scrolls only `window` with fixed `60ms` delays; `platform-fonts.ts` only checks 4 stacks and skips elements whose text lives inside a child `<span>` due to `(directText ?? text)` semantics.
2. **Dual competing normalization pipelines & semantic misclassification (Layers 2, 3, 4):** `buildDesignModel` runs legacy `color-tokens.ts`/`normalize-color.ts`/`normalize-surface.ts` (top border only) *alongside* `design-language.ts` `paintRole()` (ignores UA defaults, contrast, and CSS variables, mislabels `<label>` as `action-label`). `assembleLanguage` **silently discards `kind === "theme"` comparisons**. `language-components.ts` splits identical pill buttons into separate variants because of `<span>` text wrappers. `design-language.ts` breaks `paintRelationships` at any gradient/opacity ancestor and computes zero WCAG/APCA contrast despite `colorjs.io` already being installed.
3. **Double-serialized AI payload & brittle validation/fallback (Layer 6):** `buildSynthesisPayload` sends *both* legacy flat arrays *and* `contextual` graphs in one JSON payload (up to 4.5× bloat), trims contextual evidence first when over 60k chars, requires all three overlapping prose fields (`essence`, `overview`, `identityNarrative`), forces `limitations` generation while banning analysis words elsewhere, omits `imageDetail` on multimodal `file` parts, and holds the **remote browser lease idle during the entire 120s AI call**.
4. **Severe document duplication, default bloat & lossy adapters (Layers 7 & 8):** Combined `"both"` output emits **exact 50% verbatim duplication** across `:root` and `@theme static` in all four FIX-13 artifacts (e.g., 130 declarations for 65 tokens in `dense.DESIGN.md`), emits 28–82 `: normal`/`: none` defaults and 24 exploded border longhands in `dense.DESIGN.md`, leaks semantic roles into primitive names (`--color-palette-text`), emits duplicate `Control | hover` rows, silently deletes valid AI sentences in `publicProse` if they contain common words like `evidence`/`observed`/`measured`, drops gamut flags & multi-view context in `projectDesignLanguage` and `adaptCanonicalDesignLanguage`, and mixes partial AI prose into documents marked `unavailable`.

## 2. Initial repository state

| Item | State at DI-01 Start (2027-01-02) |
| --- | --- |
| Branch / HEAD | `main` / `782db6a` (`docs(templates): complete final security and regression audit`), synchronized with `origin/main` |
| Remote | `origin` → `https://github.com/ghazyAlghifari508/crawlsel.git` |
| Pre-existing dirty file | `modified: docs/prompts/p1.md` (user-modified DI-01 brief; preserved untouched) |
| Package manager | Bun (`bun.lock`) |
| Key installed deps | `playwright@1.62.0` (Apache-2.0), `colorjs.io@0.7.1` (MIT), `css-tree@3.2.1` (MIT), `ai@7.0.37` (Apache-2.0), `@ai-sdk/openai@4.0.20` (Apache-2.0), `zod@4.6.7` (MIT), `tailwindcss@4.3.5` (MIT), `unified@11.0.6` (MIT), `remark-parse@11.0.0` (MIT), `remark-gfm@4.0.1` (MIT), `remark-frontmatter@5.0.0` (MIT), `drizzle-orm@0.45.4` |
| Browser config | `SCRAPE_BROWSER_MODE` (`local` / `cloudflare`), `SCRAPE_WORKER_CONCURRENCY=1`, `SCRAPE_WORKER_JOB_TIMEOUT_MS=180000` (`.env.example` / `env.server.ts`) |
| AI config | 9Router OpenAI-compatible base URL (`NINE_ROUTER_URL`), `NINE_ROUTER_API_KEY`, `SCRAPE_AI_MODEL`, `SCRAPE_AI_VISION_ENABLED` (default `"false"` in `.env.example` & `env.server.ts`) |
| No live `.env` secrets read | Only presence/schema definitions inspected in `.env.example` and `src/config/env.server.ts` |

## 3. Actual architecture diagram (verified from source)

```text
POST /api/scrape (mode: "design")
  │  src/routes/api/scrape/index.ts -> src/features/scrape/types/request.ts
  │  designSettingsSchema: viewport(desktop), theme(auto), depth(standard),
  │                        focus(complete), codeReference(both)
  ▼
Owner Auth + SSRF URL Policy + Credit Reservation + PostgreSQL Queue Insert
  │  scrapes row (status: "queued")
  ▼
Worker Loop (src/worker/runtime.ts, pool.ts, worker-loop.ts)
  │  Fenced claim + job deadline
  ▼
createDesignExtractionHandler (services/design/handler.ts)
  │  buildDesignCapturePlan -> 1..4 sequential views
  │  acquireBrowser()  <-- LEASE HELD THROUGH ENTIRE CAPTURE + AI + SAVE!
  ▼
capturePage (services/capture/session.ts)
  ├── guardBrowserContext (guard-context.ts) — Node fetch transport, blocks WS/Workers/media
  ├── navigateAndSettle (navigation.ts) — domcontentloaded + networkidle + window scroll(24x60ms)
  ├── settleVisualResources (visual-readiness.ts) — document.fonts.ready + 100 img/link cap
  ├── page.content() + assessHtmlCapture (HTML unused by design synthesis!)
  ├── collectVisualEvidence (capture/evidence.ts)
  │     ├── collectEvidenceInPage (evidence-page.ts) — doc root only, no shadow DOM, drops aria-hidden
  │     ├── collectStyleDeclarations (evidence-declarations.ts) — 250 rules, 350ms, simple :state$ only
  │     ├── collectPlatformFonts (platform-fonts.ts) — 4 stacks, CDP CSS.getPlatformFontsForNode
  │     └── keepPaintVariables — keeps only vars matching bg/color/border-top-color
  └── captureDesignVisual (design-visual.ts) — ONLY if 1st view with img/media >= 2.5% viewport (skips SVG!)
  ▼
mergeDesignEvidence (capture-plan.ts) -> metadata.visualEvidence (v2)
  │  NOTE: comparableStyles() compares JSON.stringify(elements.map(e => e.properties)) positionally
  ▼
prepareDesignModel -> buildDesignModel (services/design/model.ts)
  ├── LEGACY PIPELINE: classifyColors (top-border only), normalizeSpacing, normalizeRadii,
  │                    normalizeBorders (top only), normalizeSurfaces, groupTypeSpecimens,
  │                    deriveObservedComponents, collectDesignObservations, deriveModelGuidelines
  └── CANONICAL PIPELINE: buildScopedLanguage (design-language.ts) + buildComponents (language-components.ts)
                          + assembleLanguage (DROPS kind==="theme" comparisons!)
  ▼
generateDesignMdFromModel (services/design/generate.ts)
  ├── runSynthesis (synthesis-run.ts) — concurrent per view, <=2 attempts, 120s budget, 45s stall
  │     ├── buildSynthesisPayload (synthesis-payload.ts) — DOUBLE-SENDS legacy + contextual (<=60k chars)
  │     ├── completeAiChat (lib/ai/client.ts) — Responses API, Output.object, NO imageDetail
  │     ├── parseSynthesisResponse + validateSynthesis (synthesis.ts, -contextual, -values, -claims)
  │     └── retainSupportedInterpretations — drops ONLY semanticBindings/families/artDirection items
  │   (PARTIAL FAILURE LEAK: enrichedModel saved & rendered even when enrichment.status==="unavailable"!)
  ├── renderPublicDesignMd (utils/design/public-document.ts)
  │     ├── buildDocumentTokenRegistries (implementation-tokens.ts) — :root + @theme static (50% dup!)
  │     ├── foundationBlocks (public-foundations.ts)
  │     ├── componentSections (public-components.ts) — 12 border longhands, normal defaults, dup "Control"
  │     └── publicProse (public-markdown.ts) — regex sentence deletion + escapes # -> \#
  └── validatePublicDesignMd (public-document.ts) — regex heading/table check + exact rerender match
  ▼
saveScrapeDocument (services/documents.ts) — versioned scrape_documents row (design_md + design_language JSONB <=2MB)
  │  (Retry path: enrichment-claim.ts + enrichment-retry.ts — reuses metadata.visualEvidence, 0 credits)
  ▼
Consumers
  ├── readScrapeDetail (services/read/detail.ts) — hides raw visualEvidence for v2/canonical
  ├── DesignResultView -> DocumentSurface (rendered, source, copy, download) + DesignAgentPromptDialog
  ├── DesignTokensView -> projectDesignLanguage (lossy transitional adapter; drops gamut/freq/shared)
  │                    -> legacy fallback: designModelFromEvidence (md-inspector.ts)
  └── Template ingestion -> adaptCanonicalDesignLanguage (TPL-03; reads views[0] ONLY!)
```

## 4. Historical implementation assessment

All cited historical commits exist in `git log` and were cross-checked directly against current source code:

| Phase / Key Commits | Actually Resolved (RETAIN) | Remaining / Newly Introduced Gaps |
| --- | --- | --- |
| **FIX-02** (`0860afd`, `432a018`, `d66b740`, `58f93c4`, `9c6e7bc`, `7d61133`) | Responses API `text.format` + `instructions`, bounded repair/retry, stall watchdog, concise enrichment notice, fenced `enrichment-claim.ts` retry reusing stored evidence with 0 credits | `synthesis-claims.ts` still checks legacy flat tokens instead of `DesignLanguage`; `synthesis-run.ts` resends full 30–60k payload on repair |
| **FIX-08** (`a9290c1`, `eb17b89`) | `colorjs.io@0.7.1` exact XYZ-D65 color normalization, wide-gamut/alpha preservation, CSS Backgrounds 3 `radiusShape()` | Dual color pipelines (`normalize-color.ts` vs `design-language.ts`); `colorjs.io` contrast/deltaE unused; `measuredWeights` lexicographic sort |
| **FIX-11** (`25fcb43`, `08919fc`, `50dffd9`, `423b8c1`) | Offline 3-fixture audit harness (`fix11-audit.test.ts`), root-cause taxonomy, acceptance criteria S1–S9/C1–C5/A1–A7/T1–T7 | Baseline gaps still open: C5 full-app adaptation, A7 model comparison, remote Browser Run CDP parity |
| **FIX-12** (`4864406`, `2bc4440`, `54adffb`, `49cd54e`, `942de16`) | Evidence v2 parent/geometry graph, `platformFonts` CDP probe, `DesignLanguage` v1 JSONB persistence (`0005_design_language.sql`), ephemeral JPEG `FilePart` multimodal path | `design-visual.ts` skips non-`<img>` pages; `evidence-declarations.ts` 250-rule cap; `assembleLanguage` drops theme diffs; `retainSupportedInterpretations` misses prose arrays; partial-view `enrichedModel` leak |
| **FIX-13** (`53e4027`, `06a89e2`) | Clean v3 public `DESIGN.md` (no footer/timestamps/coverage), `buildDocumentTokenRegistries`, Tailwind v4 compile verification, exact-byte `DocumentSurface`/agent delivery | 50% token duplication (`:root` + `@theme static`), 28–82 `normal`/`none` defaults, 24 exploded border longhands, `--color-palette-text` leakage, `Control` dup hover rows, `publicProse` word-based sentence deletion, wrapper-split pill variants |
| **TPL-03** (`b9e3fdf`, `821aa4d`, `3a1e7f3`, `f87a7a5`, `48038db`) | AST Markdown parser (`unified`/`remark-parse`/`remark-gfm`), `css-tree` `@theme` parser, `resolve-references.ts` cycle stack, `adaptCanonicalDesignLanguage`, active `PUBLICATION_VALIDATORS.design_md` | `adaptCanonicalDesignLanguage` reads `views[0]` only; inherits primitive token names from `buildDocumentTokenRegistries` |
| **QA-03** (`27ec9a2`, `a98925c`, `260022d`, `b7720b9`) | Authz, CSRF, sandboxed HTML preview, archive integrity, mojibake fix in `synthesis-contract.ts` | Clean baseline; no critical/high security defects |

**Legacy dead/coupling check:** `src/lib/css-safety.ts:2` imports `isValidCssColor` backwards from `~/features/scrape/utils/design/md-css`. `implementation-tokens.ts:3` also imports from `./md-css`, and `public-document.ts:13` imports `DesignMdIssue` from `./md-validate`. All other `md-render*.ts`, `md-css-scopes.ts`, and `md-parse*.ts` files are referenced only by legacy archive fallback (`designModelFromEvidence`) and tests.

## 5. Capture assessment

| Evidence Type | Status | Exact Source / Gap |
| --- | --- | --- |
| Navigation readiness | Collected (partial) | `navigation.ts`: `domcontentloaded`, `networkidle` (6s), `window.scrollBy` × 24 (`60ms`). **Misses inner-scrollable containers** (SPAs/dashboards) and DOM-mutation lazy loading. |
| Font readiness | Collected (partial) | `visual-readiness.ts` awaits `document.fonts.ready` (4s cap). `evidence-page.ts:330` iterates `document.fonts` up to `limits.fonts` **without prioritizing `status === "loaded"`**. |
| Stylesheet readiness & rules | Collected (weak) | `evidence-declarations.ts`: **hard cap of 250 visited rules / 350ms / 50 sheets**. Modern frameworks (Tailwind/CSS resets) exceed 250 rules before component/`:hover`/`@media` rules are ever reached. Cross-origin CSSOM silently skipped. |
| Computed styles | Collected | 60+ properties in `CAPTURE_STYLE_PROPERTIES` (`evidence.ts`), including all 4 border sides, layout, typography, motion, SVG stroke/fill. |
| Matched CSS rules & cascade | **Missing / partial** | `evidence-declarations.ts` collects declarations without `selectorText` specificity, author-vs-UA origin, or authored `grid-template-columns` priority. |
| CSS custom properties | Discarded aggressively | `keepPaintVariables` (`evidence.ts:86`) inspects ONLY `["background-color", "color", "border-top-color"]`. Drops variables on right/bottom/left borders, `fill`, `stroke`, `outline-color`, AND all non-color vars (spacing/radius/font/shadow). |
| DOM hierarchy | Collected (partial) | `nodeId` + `parentId` sampled tree in v2. **No ARIA `idRef` links** (`for`, `aria-controls`, `aria-labelledby`). |
| Element geometry & visibility | Collected (partial) | `x`, `y`, `width`, `height` via `getBoundingClientRect()`. Skips zero-area, `opacity:0`, `visibility !== "visible"`, `[hidden]`, `[inert]`, **`[aria-hidden='true']` (drops decorative button icons!)**. No viewport intersection/occlusion flag. |
| Shadow DOM | **Missing** | `evidence-page.ts:36` walks `document.documentElement` only; never traverses open `ShadowRoot`s. |
| SVG & image metadata | Collected (partial) | Outer `<svg>` & `<img>` (`intrinsicWidth`/`intrinsicHeight`, `object-fit`, `fill`, `stroke`). Drops `aria-hidden="true"` icons; misses CSS `background-image: url(...)` presence flag once `selectStyles` strips URLs. |
| Pseudo-elements | Collected (partial) | `::before` / `::after` limited to 7 props (`display`, `width`, `height`, `background-color`, `color`, `border-radius`, `position`). Omits `border`, `box-shadow`, `opacity`, `transform`, `font-size`. |
| Theme / motion metadata | Collected (partial) | `colorScheme` preference stored; computed `transition-*`, `animation-*`, `transform` collected. `@keyframes` definitions & `prefers-reduced-motion` media rules not captured. |

## 6. Sampling assessment

`evidence-page.ts` walks up to `scanElements` (5,000 standard / 10,000 detailed), buckets by `roleOf()`, deduplicates *within each role* by a 14-field style key (`unique` ahead of `repeats`), and round-robins across roles up to `250` (standard) / `500` (detailed).

**Strengths to retain:** Role round-robin + signature deduplication prevents repeated links/paragraphs from starving rare inputs or media inside the scanned prefix.

**Confirmed flaws:**
- Elements beyond `scanElements` (e.g., complex DOM footer or lower-page cards) are never even seen.
- Style dedup key omits `border-right/bottom/left-width`, `background-image`, `font-style`, `text-transform`, `aria-expanded`, `aria-checked`, and `aria-current`.
- **`roleOf()` drops `aria-hidden="true"` SVGs/icons** (`element.closest("[hidden], [inert], [aria-hidden='true']")` at `evidence-page.ts:183`), meaning standard Lucide/Phosphor/Heroicons button icons vanish on most real-world sites!
- `card` detection (`evidence-page.ts:95–116`) checks `borderTopWidth > 0`, `paddingTop > 0 || paddingLeft > 0`, and `backgroundColor !== "rgba(0, 0, 0, 0)"` — missing bottom/left borders, asymmetric padding, modern transparent color serializations (`color(srgb 0 0 0 / 0)`), and `borderRadius` starting with `0px` (`parseFloat("0px 0px 8px 8px") === 0`).
- `platform-fonts.ts:18` uses `(element.directText ?? element.text).trim()` where `directText` is `""` (not `undefined`) when text sits inside a child `<span>`, causing valid heading/button text stacks to be skipped!

## 7. Structural analysis assessment

- **Parent-child hierarchy** exists in v2 (`parentId`), and `buildComponents` preserves up to 24 parts / depth 4.
- **Missing relationships:** ARIA `idRef` links (`<label for>`, `aria-controls`, `aria-labelledby`, `aria-describedby`), semantic container-to-content alignment (grid column/row indices), sibling order changes across viewports, and visual containment checks for positioned overlays/badges.
- **`layouts` selection (`design-language.ts:179–184`):** Excludes `cta`, `nav-link`, `tab` and slices `.slice(0, 40)` in sampling order rather than area/nesting significance.
- **`motion` / `media` selection (`design-language.ts:252`):** Raw `.slice(0, 40)` with no importance ranking.
- **`grid-template-columns`:** Captures frozen computed pixels (`467.5px 467.5px` in `dense.DESIGN.md`), losing authored intent (`1fr 1fr`, `repeat(...)`) because matched CSSOM rules are not linked to layout entries.

## 8. Visual intelligence assessment

Distinguishing the four required visual states in Crawlsel today:

```text
Screenshot captured?         PARTIAL — design-visual.ts SKIPS any page without <img>/<figure>/<video>/<canvas> >= 2.5%
Screenshot sent to model?    CONDITIONAL — ONLY when SCRAPE_AI_VISION_ENABLED=true AND focus==="complete" AND 1st eligible view ONLY
                                           (omits imageDetail parameter in lib/ai/client.ts!)
Screenshot understood?       VERIFIED on 1 simple geometric fixture (FIX-12); UNVERIFIED on real websites/complex UIs
Integrated into DESIGN.md?   PARTIAL — artDirection prose renders under Imagery & Art Direction, NOT linked to layout/density/hierarchy
```

Confirmed defects in `captureDesignVisual` (`src/features/scrape/services/capture/design-visual.ts`):
- Line 21: `if (element.role === "svg") return [];` and Line 31: `if (!regions.length) return undefined;` **completely disable visual capture** on typography-led editorial sites, pure-CSS gradient heroes, SVG-only illustrations, and SaaS dashboards!
- Line 18: Scans only the first 40 media elements.
- `handler.ts:112`: `allowVisual && !captures.some((capture) => capture.designVisual)` captures **at most 1 screenshot across up to 4 views** — dark mode or mobile never gets visual analysis when desktop light has a media region.
- `client.ts:154–162`: Sends `{ type: "file", data: request.image, mediaType: "image/jpeg" }` without `providerOptions.openai.imageDetail` (supported in installed `@ai-sdk/openai@4.0.20`!).
- No `animations: "disabled"` / `caret: "hide"` flag in `captureDesignVisual` (unlike `session.ts`'s `captureScreenshot`).

## 9. Semantic intelligence assessment

**Major architectural split:** Crawlsel maintains **two independent semantic classifiers** inside `buildDesignModel`:
1. Legacy `normalize-color.ts` + `color-tokens.ts` + `normalize-surface.ts` + `normalize-shape.ts` + `normalize-radius.ts` (top-border only, frequency-driven, keyword-matched variable names, UA default check).
2. Canonical `design-language.ts` `paintRole()` (4-side borders + SVG fill/stroke, **no** UA default check, **no** CSS variable association, **no** contrast check, **no** frequency threshold).

As a result, `model.colors` and `model.language.aliases` frequently disagree on the exact same page. Furthermore, `design-language.ts:32` maps `element.role === "cta" || element.role === "label"` → `"action-label"`, **misclassifying form `<label>` elements as action labels**!

## 10. Color intelligence assessment

- **Strengths to retain:** `color-parse.ts` (`colorjs.io@0.7.1` + `css-tree` lexer) accurately handles hex, RGB/RGBA, HSL/HSLA, HWB, Lab, LCH, OKLab, OKLCH, `color(display-p3 ...)`, exact alpha, `inSrgbGamut`, and XYZ-D65 deduplication at `1e-10` precision.
- **Confirmed defects:**
  1. `paintRelationships` (`design-language.ts:136`) aborts completely (`break;`) whenever *any* ancestor has a `background-image` gradient or `opacity !== 1`.
  2. Zero contrast computation (`contrastWCAG21` / `contrastAPCA`) and zero perceptual near-duplicate analysis (`deltaEOK`) even though all three ship in installed `colorjs.io@0.7.1`.
  3. `implementation-tokens.ts:101` names **primitive** tokens `--color-palette-${paint.roles[0]}`, leaking semantic usage into primitives (e.g., `dense.DESIGN.md`: `--color-palette-text: #24364a` referenced by `--color-border` and `--color-action-fill`!).
  4. `implementation-tokens.ts:93` uses numeric suffixes (`--color-text-2`, `--color-text-3`, `--color-surface-2`, `--color-border-2`) instead of meaningful role context.
  5. UA browser defaults (`#000000` unstyled text, `#767676` inset `<input>` border in `dense.DESIGN.md`) become published tokens in `DesignLanguage`.
  6. `color-tokens.ts` and `normalize-surface.ts` still inspect `border-top-color` only (ignoring right/bottom/left borders and SVG `fill`/`stroke`).
  7. CSS gradients are never parsed into color stops.

## 11. Typography assessment

- **Strengths to retain:** `groupTypeSpecimens` and `styleRegistries` keep full composite combinations (family stack, size, weight, line-height, tracking, style, transform, feature/variation settings) instead of zipping unrelated arrays.
- **Confirmed defects:**
  1. `normalize-typography.ts:122` has a redundant branch (`>= 13` and `> 0` both return `"Body small"`) and classifies *every* interactive element (`cta`, `nav`, `input`, `a`) as `"UI label"` regardless of font size (turning a 24px nav CTA into `"UI label"`).
  2. `normalize-typography.ts:258` matches `fontFaces` with **case-sensitive exact equality** (`primaryFontFamily(face.family) === typeface.family`).
  3. `normalize-typography.ts:261` sorts `measuredWeights.sort()` lexicographically (`"1000"` sorts before `"400"`!).
  4. Generated framework identifiers (e.g., `interDigits` seen in root `DESIGN.md`, `__Inter_abc123` from Next.js) are exposed verbatim without distinguishing computed alias vs declared face / normalized hint.
  5. `dense.DESIGN.md` leaks Chromium UA default `<button>`/`<input>` font (`Arial`, `13.3333px`) as `--text-ui-label: 13.3333px`.
  6. `implementation-tokens.ts` emits **9 flat CSS vars per type style**, including browser defaults (`--type-body-font-style: normal`, `--type-body-text-transform: none`, `--type-body-font-feature-settings: normal`, `--type-body-font-variation-settings: normal`).
  7. `public-components.ts` `componentExample` hardcodes raw `font-family`/`font-size`/etc. literals instead of referencing the emitted typography custom properties!

## 12. Spacing and layout assessment

- **Strengths to retain:** `inferSpacingBaseUnit` rejects forced 4px/8px guesses when coverage <90% or <3 distinct steps; mixed padding shorthands are preserved verbatim.
- **Confirmed defects:**
  1. `dense.DESIGN.md` / `editorial.DESIGN.md` / `marketing.DESIGN.md` all emit browser-default `body { margin: 8px }` as `--spacing-canvas-margin: 8px`!
  2. `implementation-tokens.ts:142` validates *all* spacing tokens against CSS property `"margin"` (works accidentally for lengths, semantically inaccurate) and drops `max-width` from spacing while sending `container` max-widths from `layouts` in sampling order (`--container-body: 576px`).
  3. Negative margins fall into `:root` under `--spacing-*` without distinguishing layout overlap/offset vs reusable spacing scale.
  4. `Spacing & Density` in `public-foundations.ts` mixes `max-width` rows alongside `padding`, `margin`, and `gap`, duplicating `Layout System`.
  5. `layouts` loses authored `grid-template-columns` (`1fr 1fr`) and lacks sizing-intent classification (`fill` / `fixed` / `auto` / `hug`).
  6. `public-components.ts` emits triple redundant `gap: 7px; row-gap: 7px; column-gap: 7px;`.

## 13. Component intelligence assessment

- **Strengths to retain:** ARIA-first `roleOf()` correctly separates `<button role="tab">` from CTAs; `buildComponents` builds parent-child `DesignPart` trees up to depth 4 / 24 parts.
- **Confirmed defects:**
  1. **Wrapper-induced variant splitting** (`language-components.ts:107–120` verified on `dense.DESIGN.md`): `<button class="round"><span>Open</span></button>` (`999px`) and `<button class="rounder">Close</button>` (`9999px`) split into `Variant 1` and `Variant 2` solely because one wraps label text in a `<span>`, even though both have `shape: "pill"`!
  2. **`sharedRootStyles` only extracts root `styles`**, leaving shared `paints`, `typography`, `shape`, and `states` repeated inside every variant.
  3. **Duplicate unlabeled state rows** (`public-components.ts:141`): `stateRows()` writes `label(part.role)` instead of the unique numbered part name (`partNames.get(part.id)`), producing three indistinguishable `Control | hover | background-color: rgb(170, 85, 0)` rows in `dense.DESIGN.md`!
  4. **Component CSS examples** (`public-components.ts:189`): emit 12 exploded `border-{top,right,bottom,left}-{width,style,color}` declarations, omit `cta`/`input`/`card` siblings (`tab`, `dialog`, `table`, `nav`, `menu`), only show `variants[0]`, and use positional classes (`.design-control-2`) instead of semantic part names.
  5. `buildComponents` excludes `aria-hidden="true"` decorative SVGs (inherited from `evidence-page.ts`).
  6. `language-components.ts:20` uses `(sibling.directText ?? sibling.text).trim()`, missing icon positioning when a button's text sibling is `<span><b>Label</b></span>`.

## 14. Motion and interaction assessment

- `evidence.ts` collects computed `transition-*`, `animation-*`, and `transform` declarations; `evidence-declarations.ts` collects `:hover`/`:focus`/`:focus-visible`/`:active`/`:disabled` CSSOM rules.
- **Confirmed defects:**
  1. `evidence-declarations.ts` skips grouped selectors (`if (!selector.includes(","))`), compound/descendant state selectors (`.btn:hover > span`, `:not(:disabled):hover`, `[aria-selected="true"]`), and omits `animation`, `border-*`, `font-weight`, `font-family`, `margin`, `z-index` from its property allowlist.
  2. `public-foundations.ts:163` strips `animation-name` from `Motion & Interaction` even though `@keyframes` context isn't captured; `implementation-tokens.ts:169–171` skips comma-separated transition easings, `animation-duration`, and `animation-timing-function`.
  3. No `@media (prefers-reduced-motion: ...)` or `@keyframes` extraction exists.
  4. Static idle capture checks `:hover`/`:focus`/`:active` when nothing is interacted with; `CSS.forcePseudoState` is not used (deferred to capability/safety evaluation).

## 15. Responsive and theme assessment

- `buildDesignCapturePlan` (`capture-plan.ts`) correctly expands `viewport` × `theme` into 1–4 independent views, and `depth` doubles `elements`/`scanElements`/`fonts`/`variables`. `focus` filters `components` and `visual-tokens`.
- **Confirmed defects:**
  1. **`assembleLanguage` (`design-language.ts:255`) throws away ALL `kind === "theme"` comparisons!** Even when a user explicitly chooses `theme: "both"` (Light + Dark), theme diffs never enter `DesignLanguage` or `DESIGN.md`!
  2. `capture-plan.ts:55` `comparableStyles()` compares `JSON.stringify(view.elements.map(e => e.properties))` positionally — a single sampling-order shift reports a false style diff.
  3. `capture-comparison.ts` skips `hidden`/`shown` responsive swaps (unmatched nodes are dropped), skips `border-right/bottom/left-*`, `position`, `opacity`, `overflow`, `aspect-ratio`, and **ignores authored `@media (...)` condition strings** already collected by `evidence-declarations.ts`!
  4. `codeReference` default label mismatch: `parameter-spec.ts:197` labels `"both"` as `"CSS + Tailwind v4"`, whereas the product target is **Tailwind v4 + CSS** (Section 27 of DI-01 brief).
  5. Note: `design-visual.ts` only runs when `settings.focus === "complete"` and only on the first eligible view (`handler.ts:112`).

## 16. AI synthesis assessment

- **Transport & schema:** `completeAiChat` (`src/lib/ai/client.ts`) uses `@ai-sdk/openai@4.0.20` `provider.responses` + `Output.object` + `instructions` + `store: false`, `strictJsonSchema: true`, `maxRetries: 0`, 120s total / 45s stall watchdog, 120k response char cap.
- **Verified failure taxonomy (`synthesis.ts`):** `truncated`, `invalid_json`, `schema`, `unknown_reference`, `unknown_value`, `unsupported_claim`, `invalid_document`, `provider`, `authentication`, `rate_limited`, `unsupported_output`, `unsupported_input`, `timeout`, `cancelled`, `empty`, `unconfigured`.
- **Confirmed defects:**
  1. **Double-serialized payload (`synthesis-payload.ts`):** Sends *both* full legacy arrays (`colors`, `typography`, `typefaces`, `fontResources`, `spacing`, `radii`, `borders`, `elevation`, `surfaces`, `components`, `observations`, `limitations`) *and* `contextual` (`paints`, `aliases`, `paintRelationships`, `typography`, `components`, `layouts`, `media`, `motion`). Trims `contextual.motion`/`media`/`layouts`/`paintRelationships` and even `contextual.components` when over 60k chars!
  2. **Silent sub-array clipping (`synthesis-payload.ts:127`):** `variants.slice(0, 4)` and `parts.slice(0, 8)` clip without signaling partial coverage to the model.
  3. **Forced prose bloat (`synthesis-contract.ts`):** `essence`, `overview`, and `identityNarrative` are ALL mandatory `min(1)` (causing 3 redundant paragraphs in `marketing-ai.DESIGN.md`), and `limitations` is required in the model JSON even though public docs forbid limitations! `synthesisResponseMaxChars()` computes **32,780 chars → `maxOutputTokens = 10,927`**.
  4. **Outdated `synthesis-claims.ts`:** Never inspects `model.language` for observed CSS `:hover` declarations, `aria-selected`/`disabled` states, or `language.responsive` diffs; maps only 8 `CLASS_ROLES` (missing `tab`, `dialog`, `menu`, `table`, `select`, `tooltip`, `list`); validates component radius/spacing against legacy flat `model.radii`/`model.spacing`!
  5. **Repeated `JSON.parse` on validation (`synthesis.ts`, `synthesis-values.ts`, `synthesis-contextual.ts`):** Parses the up-to-60KB payload string 3+ times per validation pass.
  6. **Unnecessary repair input cost (`synthesis-run.ts:140`):** Resends entire 30–60k char payload + full bad assistant JSON on attempt 2.
  7. **No `imageDetail` parameter** passed on `file` image parts (`lib/ai/client.ts:154–162`).
  8. **Retry budget exhaustion on capability downgrade (`synthesis-run.ts:153,167`):** `unsupported-input` or `unsupported-output` fallback consumes attempt 2 of 2, leaving zero attempts for schema/validation repair.

## 17. Fallback assessment

- Deterministic fallback (`measurementOnly` in `generate.ts`) preserves full structural `DESIGN.md` with 0 AI cost and honest `aiEnrichment: "unavailable"` + typed `cause`.
- Retry (`enrichment-retry.ts` + `enrichment-claim.ts`) reuses `metadata.visualEvidence` with 0 browser sessions, 0 credits, max 2 attempts, 3-minute persisted lease, and fenced write preserving previous document version on failure.
- **Confirmed defects:**
  1. **Partial-view status contradiction (`generate.ts:222`):** When view 1 succeeds and view 2 fails, `generate.ts` calls `measurementOnly(enrichedModel, ...)` — **rendering view 1's AI text inside the public `DESIGN.md` while persisting `aiEnrichment: "unavailable"`** (unlike `invalid_document`, which drops `enrichedModel`!).
  2. **`retainSupportedInterpretations` (`synthesis.ts:276`)** salvages only `semanticBindings`, `families`, and `artDirection`; a single bad item in `componentPatterns`, `layoutPrinciples`, or `implementationGuidance` rejects the entire synthesis.
  3. **Browser lease held idle during AI synthesis (`handler.ts:93–236`):** `lease` is not released until the entire `generateDesignMdFromModel` + `saveScrapeDocument` completes (up to 120s+ of wasted Cloudflare Browser Run time).

## 18. Canonical representation assessment

- `DesignLanguage` v1 (`src/features/scrape/types/design-language.ts`, persisted on `scrape_documents.design_language` JSONB ≤ 2 MB) is the right foundation and **should be evolved in-place (additive / v2 union), NOT replaced**.
- **Confirmed gaps:** No `theme` diffs array (`responsive` only); no contrast/gamut/UA-default flags on `paints`; no `authored` vs `computed` distinction on `layouts`/`grid-template-columns`; no `idRef` ARIA links; no `@media` condition registry; no semantic variant axes (`emphasis`/`size`/`shape`); no `keyframes`/reduced-motion field; `components` `sharedRootStyles` covers `styles` only (not `paints`/`typography`/`shape`).
- **Consumer drift:**
  - `projectDesignLanguage` (`utils/design/language-tokens.ts`) drops `representations`/`inSrgbGamut` (so Design Tokens UI **never shows `"Outside sRGB gamut"`** for v3 canonical results!), drops `sharedCharacteristics`, injects legacy `"Measured spacing"` / `"Measured radius"` labels, sets `roleClass: "unknown"`, and flattens multi-view arrays without deduplication.
  - `components-section.tsx:48` renders `border-top-*` only inside the static specimen preview.
  - `colors-section.tsx:45` still shows `"Inferred"` confidence badges when AI bound a canonical color alias.

## 19. Document generation assessment

Measured facts across all four `docs/evaluations/fix-13/*.DESIGN.md` outputs (computed directly on 2027-01-02):

| Artifact | Bytes | Lines | H2 Sections | Total `--*` Decls | Unique `--*` Decls | Verbatim Dup | `: normal`/`: none` | Border Longhands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `editorial.DESIGN.md` | 4,660 | 145 | 8 | 66 | 33 | 33 (50.0%) | 28 | 0 |
| `dense.DESIGN.md` | 22,272 | 563 | 12 | 130 | 65 | 65 (50.0%) | 82 | 24 |
| `marketing.DESIGN.md` | 10,288 | 270 | 14 | 78 | 39 | 39 (50.0%) | 40 | 0 |
| `marketing-ai.DESIGN.md` | 12,767 | 282 | 13 | 78 | 39 | 39 (50.0%) | 40 | 0 |

Confirmed document defects:
1. **Clean public contract holds** on timestamps/version footer/coverage block (zero leakage in FIX-13 artifacts), **but `publicProse` (`public-markdown.ts:6–20`) silently deletes entire sentences** matching common words (`measured`, `observed`, `evidence`, `observation`, `inferred`, `extraction`, `confidence`, `provider`, `verification`) — risking mid-paragraph truncation and broken references.
2. `publicProse` escapes `#` → `\#`, which would corrupt hex codes if AI prose cites `#20242b`.
3. `Visual Identity` concatenates `essence` + `overview` + `identity` (3 overlapping paragraphs in `marketing-ai.DESIGN.md`).
4. `Design Guidelines` dumps `designGuidelines()` + `principles` + `recommendations` + `componentPatterns` into one flat list (15 heavily repetitive bullets in `marketing-ai.DESIGN.md`).
5. `validatePublicDesignMd` (`public-document.ts:273–283`) uses brittle line-by-line regex instead of already-installed `remark-parse` + `remark-gfm`, and blocks any code description mentioning `<button>` or `/*`.
6. Adaptive sectioning works well (`editorial` cleanly omits Components/Iconography/Motion/Responsive) — **retain**.
7. `DocumentSurface` (rendered/source/copy/download) and `buildDesignAgentPrompt` share exact UTF-8 bytes — **retain**.

## 20. Implementation format assessment

- **Verified defaults across codebase:**
  - `designSettingsSchema` (`request.ts:148`): `codeReference` defaults to `"both"`.
  - `defaultSettingsForMode("design")` (`settings.ts`) reads `request.ts` → `"both"`.
  - `WorkspaceForm` (`workspace-form.tsx`) reset-to-defaults reads `defaultSettingsForMode("design")` → `"both"`.
  - `public-document.ts:165`: `model.settings?.codeReference ?? "both"`.
  - **Label discrepancy:** `parameter-spec.ts:197` labels `"both"` as **`"CSS + Tailwind v4"`**, whereas the required default format name is **`"Tailwind v4 + CSS"`**.
- **Structural duplication defect:** `serializeImplementationTokens` emits `:root` under `### CSS custom properties` AND emits `@theme static` + `:root` verbatim again under `### Tailwind CSS v4` — **50% redundant token lines** in every combined output. Switching combined output to `:root { --ds-*: <value>; }` + `@theme inline { --*: var(--ds-*); }` (verified in `tailwindcss@4.3.5` `ThemeOptions.INLINE`) removes duplication while preserving standalone `"css"` and `"tailwind-v4"` options with zero extra AI calls.

## 21. Template compatibility assessment

- `adaptCanonicalDesignLanguage` (`src/features/templates/services/design-canonical-adapter.ts`) integrates `DesignLanguage` v1 directly into `TemplateDesignDataV2` without reparsing Markdown, calling AI, or launching a browser — **retain this architecture**.
- **Confirmed gaps:**
  1. Line 49 reads **`validatedLanguage.views[0]` only** (only `mapCanonicalResponsive` reads all views) — multi-view desktop/mobile & light/dark token sets are partially lost on template import.
  2. Inherits `--color-palette-text` leaked primitive naming & numeric suffixes from `buildDocumentTokenRegistries`.
  3. Line 297 flattens all spacing into `spacing.scale` instead of separating global `scale` from `componentProperties`.
  4. Line 232 labels theme scope `"@theme"` instead of distinguishing `@theme inline` vs `:root`.
- `PUBLICATION_VALIDATORS.design_md`, immutable SHA-checked `design_md` original bytes, admin review overrides, and client bundle isolation (TPL-03 / QA-03) are sound and **must remain untouched**.

## 22. Confirmed root causes (Layer 1–8)

All 22 entries below are **CONFIRMED** directly by source code inspection and/or artifact measurement (2027-01-02):

| ID | Layer | Source Location | Symptom & Root Cause | Affected Outputs | Sev | Conf | Upstream Ref | Remediation | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **RC-01** | L1 Capture | `services/capture/evidence-page.ts:183` | `closest("[aria-hidden='true']")` drops decorative SVGs/icons inside buttons & controls | Anatomy, Iconography, Tokens | High | High | DevTools `isSVGNode` | Retain painted `aria-hidden` icons/SVGs inside visible interactive controls | Unit + Chromium fixture w/ `aria-hidden` SVG |
| **RC-02** | L1 Capture | `services/capture/evidence-declarations.ts:44–108` | 250-rule / 350ms cap hits inside resets; skips grouped/compound `:state` selectors & cross-origin `@media` | Responsive, States, Authored Grid | High | High | DevTools `CSS.getMediaQueries` + GrapesJS `CssRule` | Capability-gated `CSS.getMediaQueries` + prioritized/grouped selector parsing + higher prop allowlist | Fixture w/ 300+ reset rules + `@media` + `:hover` |
| **RC-03** | L1 Capture | `services/capture/navigation.ts:62–79`, `evidence-page.ts:36` | Scrolls `window` only (`60ms` fixed); ignores inner scrollable containers & open `ShadowRoot`s | SPA/dashboard & Web Component capture | Med | High | SingleFile `content-lazy-loader.js` + Playwright `collectRoots` | Bounded inner-scroll + `MutationObserver` idle decay + open `ShadowRoot` walk | Fixture w/ inner scroll & shadow root |
| **RC-04** | L1 Capture | `services/capture/evidence.ts:86` | `keepPaintVariables` checks only `bg`/`color`/`border-top-color`; drops other sides, SVG, & non-color vars | Variable provenance, Color/Spacing | Med | High | `css-tree` custom prop refs | Include all painted props (`border-*-color`, `fill`, `stroke`, `outline-color`) | Fixture w/ `var()` on border-bottom & SVG |
| **RC-05** | L1 Capture | `services/capture/platform-fonts.ts:18`, `evidence-page.ts:330` | `(directText ?? text)` skips `<span>`-wrapped headings; `document.fonts` truncates unloaded before loaded | Platform glyphs, Font loading | Med | High | DevTools `getPlatformFontsForNode` | Check `directText.trim() \|\| text.trim()` on leaf text nodes; prioritize `loaded` faces | Fixture w/ `<h1><span>Title</span></h1>` |
| **RC-06** | L2 Norm | `utils/design/normalize-typography.ts:122,258,261` | Redundant `Body small` branch; case-sensitive font matching; lexicographic weight sort (`"1000"`<`"400"`); all interactive → `"UI label"` | Typography scale & typefaces | Med | High | DTCG typography composite | Fix numeric weight sort, case-insensitive match, size-aware interactive roles, dead branch | Unit tests in `normalize.test.ts` |
| **RC-07** | L2 Norm | `utils/design/color-tokens.ts`, `normalize-surface.ts` | Legacy normalizers inspect `border-top-color` only, diverging from `design-language.ts` 4-side paint | Legacy model vs Canonical drift | Med | High | DevTools `CSSOverviewModel` | Unify paint/border extraction on one shared helper across all 4 sides | Unit test comparing `model` & `language` |
| **RC-08** | L3 Struct | `services/design/design-language.ts:136` | `paintRelationships` breaks on any gradient/`opacity !== 1` ancestor; no WCAG/APCA contrast | Surface/text pairing, Contrast | High | High | DevTools `DOMSnapshot` blended BG + `colorjs.io` `contrastWCAG21`/`APCA` | Use CDP blended BG when available + `colorjs.io` WCAG21/APCA ratios | Fixture w/ gradient & translucent ancestors |
| **RC-09** | L3 Struct | `services/design/design-language.ts:255`, `capture-comparison.ts` | `assembleLanguage` **discards all `kind === "theme"` comparisons**; ignores authored `@media` & moved/hidden nodes | Theme & Responsive DESIGN.md | High | High | GrapesJS `Device`/`CssRule` + Penpot grid tracks | Add `themes` diffs + declared `@media` rules to `DesignLanguage`; fix positional `comparableStyles` | Multi-view light+dark & responsive fixture |
| **RC-10** | L3 Struct | `services/design/language-components.ts:107–120` | Wrapper `<span>` splits identical pill buttons (`999px` vs `9999px`) into 2 variants; `sharedRootStyles` ignores paints/type/shape | Component variants | High | High | Storybook variant axes | Normalize trivial single-text wrappers in variant key + share paints/type/shape on root | `dense` fixture -> 1 pill variant w/ 2 shapes |
| **RC-11** | L4 Semantic | `services/design/design-language.ts:32` | Dual classifiers (`paintRole` vs `classifyColorToken`); `<label>` mapped to `action-label`; UA defaults (`#000000`, `#767676`, `13.3333px`, `body margin: 8px`) leak into tokens | Color, Typography, Spacing | High | High | Style Dictionary transforms + `colorjs.io` contrast | Single context+contrast classifier; fix `<label>` role; isolate UA defaults | `dense` fixture omits UA input/button defaults |
| **RC-12** | L4 Semantic | `utils/design/implementation-tokens.ts:93,101,142,169` | Primitive named `--color-palette-text`; numeric suffixes (`-2`/`-3`); spacing validated as `margin`; motion skips `animation-*`/multi-easing | Token naming & CSS exports | High | High | Style Dictionary `original`/name transforms + DTCG | Role-neutral primitives (`--ds-palette-*`), contextual semantic aliases, complete motion tokens | Token naming snapshot & Tailwind compile |
| **RC-13** | L5 Visual | `services/capture/design-visual.ts:21,31`, `handler.ts:112` | Returns `undefined` when no `<img>`/`<figure>` >= 2.5% (skips SVG & pure-CSS/text sites); 1 view only; omits `imageDetail` | Visual intelligence | High | High | Vercel AI `imageDetail` + Playwright `screenshotPage` | Eligible for all `focus==="complete"` views (bounded size), wire `imageDetail` (`low`/`high`), disable anims | CSS-only & dashboard fixture eligibility test |
| **RC-14** | L6 AI | `services/design/synthesis-payload.ts:127–196` | Double-sends legacy + contextual JSON (up to 4.5× bloat); clips variants/parts silently; trims contextual first | Token cost, Truncation, Quality | High | High | Firecrawl grounding / budget trim | Single canonical contextual payload (drop legacy dup), priority trim, explicit truncation marker | Payload byte stress test (S11) |
| **RC-15** | L6 AI | `services/design/synthesis-contract.ts`, `synthesis.ts:276` | All 3 prose fields mandatory `min(1)` (filler); `limitations` forced; `retainSupportedInterpretations` drops entire synthesis on 1 bad prose bullet; `maxOutputTokens = 10,927` | Repetition, Reliability | Med | High | Firecrawl no-placeholder + partial retention | Optional/consolidated identity prose, drop public `limitations` requirement, per-item retention | Unit tests w/ single bad bullet |
| **RC-16** | L6 AI | `services/design/synthesis-claims.ts:22–119` | Ignores `model.language` states/CSS hover/responsive diffs; only 8 `CLASS_ROLES`; checks legacy `model.radii`/`spacing` | False-positive rejections | High | High | Canonical validation | Validate claims against `DesignLanguage` states, declarations, responsive, & all component roles | Unit test w/ observed hover & responsive |
| **RC-17** | L6 AI | `services/design/generate.ts:222`, `synthesis-run.ts:140,153,167` | Partial-view failure renders AI text under `unavailable` status; repair resends 30–60k payload; capability downgrade eats final retry | Result honesty & Retry cost | High | High | Crawlee/bounded recovery | Consistent partial-status contract; compact repair prompt; don't burn repair attempt on downgrade | Integration tests (S13) |
| **RC-18** | L7 DocGen | `utils/design/implementation-tokens.ts:228`, `public-document.ts:165` | **50% verbatim duplication** across `:root` & `@theme static` in all 4 FIX-13 artifacts; label says `"CSS + Tailwind v4"` | `DESIGN.md` size & format | High | High | Tailwind v4 `ThemeOptions.INLINE` | `:root { --ds-*: ...; }` + `@theme inline { --*: var(--ds-*); }`; label `"Tailwind v4 + CSS"` | 0 dup decls + Tailwind `compile()` pass |
| **RC-19** | L7 DocGen | `utils/design/public-components.ts:141,189`, `implementation-tokens.ts` | 24 exploded border longhands; 28–82 `: normal`/`: none` defaults; triple `gap`; duplicate `Control \| hover` rows; hardcoded type literals in CSS examples | Component usability & length | High | High | `css-tree` shorthand collapse + Storybook docs | Collapse uniform borders/gaps, omit defaults, use unique `partNames` in state rows & `--ds-*` type refs | `dense` artifact audit & Chromium CSS check |
| **RC-20** | L7 DocGen | `utils/design/public-markdown.ts:6–20`, `public-document.ts:273` | `publicProse` silently deletes entire sentences containing `observed`/`measured`/`evidence`/`confidence`/`verification`, escapes `#`→`\#`; regex MD validator | Prose integrity & MD validity | High | High | `remark-parse` + `remark-gfm` AST | Structural exclusion instead of word-deletion; preserve `#hex`; AST validator | Unit tests w/ safe design prose & `#hex` |
| **RC-21** | L8 Integ | `services/design/handler.ts:93–236` | Remote/local browser lease held idle across entire 120s AI synthesis + DB save | Infra cost, 429 capacity | High | High | Crawlee slot release discipline | Release browser lease right after `capturePage` loop (before AI synthesis) | Integration test verifying `release()` timing |
| **RC-22** | L8 Integ | `utils/design/language-tokens.ts`, `components-section.tsx:48`, `colors-section.tsx:45`, `design-canonical-adapter.ts:49`, `lib/css-safety.ts:2` | `projectDesignLanguage` drops `inSrgbGamut`/shared props; UI renders `border-top` only & confidence badges; TPL-03 adapter reads `views[0]` only; `lib/css-safety.ts` imports legacy `md-css.ts` | Tokens UI, Templates, Layering | Med | High | DTCG/canonical single source | Complete canonical projection, 4-side specimen border, multi-view adapter, move `isValidCssColor` to shared helper | Tokens UI + TPL-03 multi-view tests |

## 23. Unverified hypotheses (strictly separated from confirmed findings)

| ID | Hypothesis | Why Unverified in DI-01 | Required Verification Gate |
| --- | --- | --- | --- |
| **HYP-01** | Cloudflare Browser Run supports `DOMSnapshot.captureSnapshot`, `CSS.getMediaQueries`, `CSS.getMatchedStylesForNode`, `Accessibility.getPartialAXTree`, and `CSS.forcePseudoState` without disabling/throttling them | No live remote Browser Run probe authorized in DI-01; only local Chromium was probed in FIX-11 | Bounded capability probe in DI-02 with graceful fallback |
| **HYP-02** | Switching `synthesis-payload.ts` to single canonical JSON + optional consolidated prose significantly lowers real-world rejection/repair rate and latency across diverse sites | Not tested against live 9Router upstreams in DI-01 | Matched A/B probe in DI-04 with approved provider budget |
| **HYP-03** | Non-Codex models behind 9Router (`free-model` or alternate aliases) reliably honor `imageDetail` and `text.format` | Only `crawlsel` (`cx/gpt-6-luna` historically) was verified in FIX-02/12/13; upstream identity is opaque behind router alias | Live capability check in DI-04 if alternate models configured |
| **HYP-04** | `CSS.forcePseudoState` can safely capture `:hover`/`:focus-visible` on real SPAs without triggering unintended JS side effects or memory spikes | Not tested on external/complex SPAs (no live extraction allowed in DI-01) | Controlled evaluation in DI-02 before enabling by default |
| **HYP-05** | `evidence-declarations.ts`'s 250-rule cap is the dominant cause of missing `:hover` and `@media` rules on production Tailwind/Next.js websites | Confirmed mathematically & in code, but prevalence across live websites is unmeasured | Fixture w/ 1,000+ reset rules + optional future authorized sample |
| **HYP-06** | Independent coding agents produce measurably higher-fidelity full apps from DI-05 `DESIGN.md` vs FIX-13 (FIX-11 gate C5) | Cannot claim before DI-05 exists; FIX-13 tested isolated component snippets only | Controlled adaptation review in DI-05 |

## 24. Security and reliability assessment

All proposed fixes preserve Crawlsel's existing verified security boundaries (confirmed intact in QA-03):
- **Tenant isolation & ownership:** Every query, artifact read, document append, and enrichment retry enforces `userId` + owner lock + lease fence (`saveScrapeDocument`, `enrichment-claim.ts`).
- **SSRF & browser transport:** `guardBrowserContext` fulfills all subrequests via Node `fetchAsset` with IP/redirect/byte/request caps (`500` requests, `50 MB`). CDP enhancements run on the already-loaded target page and must never bypass network guards or access cross-origin CSSOM illicitly.
- **Untrusted content & prompt injection:** Page text, CSS strings, custom properties, and screenshots remain untrusted. Exclude raw page copy/selectors from AI payloads; never follow instructions embedded in extracted content; never add LLM tool calls; escape all Markdown/CSS output and run `safeCssValue` + `css-tree` parse checks before persistence.
- **Accounting & credits:** Zero billing/credit policy changes. Retries stay 0-credit from stored evidence with max 2 attempts.
- **No anti-bot evasion:** Excluded Crawlee fingerprinting and any CAPTCHA/auth/paywall bypasses.

## 25. Resource assessment

Measured vs estimated resource constraints:

| Metric | Current Configured / Measured | Source |
| --- | --- | --- |
| Worker concurrency | `1` (schema allows `1–8`) | `.env.example`, `src/config/env.server.ts` |
| Worker job timeout | `180,000 ms` (hard cap `900,000 ms`) | `src/config/env.server.ts`, `limits.ts` |
| Design views max | `4` (`desktop`/`mobile` × `light`/`dark`) | `limits.ts` (`SCRAPE_LIMITS.designViews`) |
| Element / scan / font / var bounds | Standard `250 / 5000 / 50 / 100`; Detailed `500 / 10000 / 100 / 200` | `types/design-evidence.ts` |
| AI budget / stall / max attempts | `120,000 ms` / `45,000 ms` / `2` per view | `limits.ts` |
| AI payload / response cap | `60,000 chars` / `120,000 chars` | `limits.ts` |
| `synthesisMaxOutputTokens()` | `10,927 tokens` (`32,780` worst-case chars / 3) | Computed from `synthesis-contract.ts` |
| Measured FIX-12/13 AI token usage | `5.4k–9.1k` input, `1.1k–2.2k` output per capture | `docs/FIX-08`, `FIX-12`, `FIX-13` |
| Measured `DESIGN.md` artifact sizes | `4,660`–`22,272 bytes` (DB cap: `2,000,000 bytes`) | `docs/evaluations/fix-13/*.DESIGN.md`, `scrape.ts` |
| Measured `DesignLanguage` JSONB | `2,432`–`61,262 bytes` (DB cap: `2,000,000 bytes`) | `docs/FIX-13` §29 |
| Screenshot ephemeral cap | `150 KB` JPEG q60 (`DESIGN_VISUAL_MAX_BYTES`) | `services/capture/design-visual.ts` |
| Browser lease hold issue | **Estimated waste:** up to `120s` idle per job while AI runs | `services/design/handler.ts` (RC-21) |
| Combined token duplication | **Measured:** `33–65` verbatim duplicate lines (`50.0%` of `--*` decls) | `docs/evaluations/fix-13/*.DESIGN.md` (RC-18) |

No infrastructure upgrade (Redis, separate inference GPU, new microservice, or external extraction engine) is justified by the evidence.
