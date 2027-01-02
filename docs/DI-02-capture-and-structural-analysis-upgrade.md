# DI-02 — Capture & Structural Analysis Upgrade

Date: 2027-01-03. Phase: **DI-02** (Capture & Structural Analysis Upgrade).

**Status:** **COMPLETE** (all DI-02 implementation requirements, 13 post-audit gap hardenings, local Chromium verification, isolated PostgreSQL integration verification, `DI02_KNIP_HITS=0`, apple-to-apple `e22a0e3` benchmark, production build, and live credit-safe **Cloudflare Browser Run CDP parity probe** passed; pre-existing stale assertion in `local-capture.integration.test.ts:168` is documented untouched, and DI-03–DI-05 scope boundaries remain deferred).

---

## 1. Executive summary

DI-02 upgrades Crawlsel's `DESIGN.md` browser capture and structural evidence engine so downstream design intelligence (DI-03+) consumes context-rich, validated, compacted, provider-compatible website evidence rather than disconnected CSS snapshots. All existing infrastructure (TanStack Start SSR, React 19, Bun, PostgreSQL/Drizzle ORM, Better Auth, Playwright `1.62.0`, Cloudflare Browser Run CDP adapter, `guardBrowserContext`, bounded worker loop, credit accounting, FS/R2 storage, and TPL-03 template ingestion) is preserved with **zero new production dependencies**.

All DI-01 findings assigned to DI-02 (`RC-01`, `RC-02`, `RC-03`, `RC-04`, `RC-05`, `RC-21`, and capture-side `RC-09`) are addressed through modular, strictly typed files (all ≤396 lines after Biome formatting).

## 2. Initial repository state

| Item | Baseline State |
| --- | --- |
| Branch / starting HEAD | `main` / `e22a0e3` (`docs(prompts): update DI-01 phase prompt`), synchronized with `origin/main` |
| Remote | `origin` → `https://github.com/ghazyAlghifari508/crawlsel.git` |
| Pre-existing dirty file | `modified: docs/prompts/p2.md` (user-modified DI-02 brief; preserved untouched and unstaged) |
| Installed browser / CSS / color deps | `playwright@1.62.0`, `colorjs.io@0.7.1`, `css-tree@3.2.1`, `zod@4.6.7` (0 added) |
| Baseline verification | `bun run typecheck` exit 0; scoped `biome check` (56 files) exit 0; 5 unit test files / 30 tests exit 0 |
| Env presence check (booleans only) | `DOTENV_DB_TEST=True`, `CF_CONFIGURED=True`, `SCRAPE_BROWSER_MODE="cloudflare"` (no live remote/third-party extraction executed per phase rules) |

## 3. DI-01 findings addressed

| DI-01 ID | Severity | Resolution in DI-02 |
| --- | --- | --- |
| `RC-01` | High | `evidence-page.ts` retains painted `aria-hidden="true"` SVG icons inside visible interactive controls (marked `decorative: true`, `visibility: "decorative"`), while continuing to exclude `<div aria-hidden="true">` text and visually hidden `sr-only` nodes. |
| `RC-02` | High | `evidence-declarations.ts` raises bounded limits (1,200 rules / 750 ms / 100 sheets), parses grouped comma-separated selectors safely, handles compound/attribute state selectors, captures `@media`, `@keyframes`, `prefers-reduced-motion`, custom properties, and `origin`/`atRuleType`. `cdp-snapshot.ts` adds capability-gated `CSS.getMediaQueries` and bounded `CSS.getMatchedStylesForNode` (≤25 nodes). |
| `RC-03` | Med | `navigation.ts` adds bounded inner-scroll container detection (≤4 containers) and `MutationObserver` idle backoff (≤24 steps, ≤2.5 s). `evidence-page.ts` adds open `ShadowRoot` traversal (depth ≤6, `>>>` selectors, shadow-host `parentId` links). |
| `RC-04` | Med | `evidence.ts` expands `keepPaintVariables` to all 4 border sides, SVG `fill`/`stroke`, and `outline-color`. `evidence-css.ts` captures declared → `var()`-referenced → resolved → inherited → unused custom property relationships at view level (including non-color vars like `--space-card` without polluting `element.variables`). |
| `RC-05` | Med | `platform-fonts.ts` selects text-bearing elements including wrapped headings (`<h1><span>...</span></h1>`), prioritizing direct text / leaf roles over structural containers, and increases target cap from 4 to 12 on the shared CDP session. `evidence-page-meta.ts` sorts `document.fonts` prioritizing `loaded` → `loading` → `error` → `unloaded`. |
| `RC-09` (capture side) | High | `capture-plan.ts` fixes `comparableStyles()` to compare a sorted non-positional key map. `capture-comparison.ts` expands `SEMANTIC_PROPERTIES` with `border-{right,bottom,left}-*`, `position`, `opacity`, `overflow`, and `aspect-ratio`. |
| `RC-21` | High | `handler.ts` releases the browser lease in a `finally` block immediately after the capture loop (before `extracting`, AI synthesis, and persistence). `worker-loop.ts` and `cloudflare-provider.ts` guard `release()` idempotently against double release. |

## 4. Architecture decision followed

Follows **Alternative B — Modular Design Intelligence Upgrade** from `docs/DI-01-design-intelligence-architecture-decision.md` (evolving existing `VisualEvidence` v2 additively inside `src/features/scrape/`, 0 new production dependencies, no duplicate capture pipeline, no engine replacement).

## 5. Actual upgraded architecture

```text
Existing DESIGN.md request -> Existing PG queue -> Existing worker loop (idempotent lease wrapper)
        │
        ▼
createDesignExtractionHandler -> acquireBrowser()
        │
        ▼
capturePage (1..4 sequential views; existing guardBrowserContext)
        ├── navigateAndSettle (navigation.ts: inner scroll + MutationObserver backoff)
        ├── settleVisualResources (visual-readiness.ts: fonts/imgs/sheets + bounded stability)
        └── captureDesignSessionEvidence (design-visual.ts)
                ├── collectVisualEvidence (evidence.ts)
                │     ├── collectEvidenceInPage (evidence-page.ts: Shadow DOM, visibility, sampling)
                │     ├── collectPageRuntimeMeta + collectElementExtrasInPage (evidence-page-meta.ts)
                │     ├── deriveElementContextMetadata (evidence-derive.ts: boxModel, sectionId, visibility)
                │     ├── collectStyleDeclarations (evidence-declarations.ts: CSSOM, @media, @keyframes, vars)
                │     ├── collectCdpEvidence (cdp-snapshot.ts + helpers + platform-fonts.ts; single CDP session)
                │     ├── buildStructuralAnalysis (evidence-structure.ts + evidence-candidates.ts)
                │     ├── buildCompactObservations (evidence-observations.ts + evidence-css.ts)
                │     └── compactEvidenceToBudget + parseVisualEvidence (evidence-validate.ts + types/)
                └── captureDesignVisual (animations: disabled, caret: hide, <=150 KB JPEG) + visualEvidenceMeta
        │
        ▼
lease.release()  <-- Released BEFORE extracting / AI synthesis / saving (RC-21)
        │
        ▼
Existing mergeDesignEvidence -> prepareDesignModel -> generateDesignMdFromModel -> saveScrapeDocument
```

## 6. Browser provider compatibility

- Existing `BrowserProvider` abstraction (`LocalChromiumProvider`, `CloudflareBrowserProvider`) is preserved.
- `cdp-snapshot.ts` runs all optional CDP probes (`DOMSnapshot.captureSnapshot`, `CSS.getMediaQueries`, `CSS.getMatchedStylesForNode`, `Accessibility.getPartialAXTree`, `CSS.getPlatformFontsForNode`) inside a single bounded session (`2,500 ms` total deadline, guaranteed `session.detach()`).
- Each domain is individually guarded with try/catch and reports `"supported" | "unsupported" | "failed" | "deferred"` inside `internalDiagnostics.capabilities`.
- `forcePseudoState` is explicitly set to `"deferred"` (not executed in production per DI-01 `HYP-04`).
- Elements inside open `ShadowRoot` (`shadowDepth > 0`) are probed cleanly via `resolveCdpNodeId()` using `DOM.describeNode` `shadowRoots[0]`.
- Simulated failing CDP session and `disableCdp: true` are both verified to return valid baseline `VisualEvidence` v2 without failing jobs.
- **Cloudflare Browser Run live CDP parity:** **Verified (`supported` across all 7 domains)** via a single credit-safe inline-HTML probe (`4,418 ms` total wall time, `acquireMs: 2,287`, `probeMs: 1,627`, `released: true`, `errorStages: []`, `valid: true`; `forcePseudoState: "deferred"`). No external target fetches were made in order to preserve credits.

## 7. Page readiness improvements

- `navigation.ts` retains HTTP/disconnect/abort classification while upgrading lazy-load scrolling with inner scrollable container detection and `MutationObserver` idle backoff (`deadline = 2,500 ms`, `maxSteps = 24`, restores original scroll positions in `finally`, disconnects observer in `finally`).
- `visual-readiness.ts` wraps lazy-image `loading="lazy"` toggling in `try ... finally`, clears timeout handles explicitly, runs bounded layout stabilization (up to 4 `requestAnimationFrame` checks / `<= 250 ms` comparing `scrollHeight` and main landmark rect), and returns `VisualReadinessSummary`.
- Readiness telemetry is recorded in `internalDiagnostics.readiness`.

## 8. Dynamic content preparation

- Detects up to 4 inner scrollable containers (`overflowY` in `auto`/`scroll`/`overlay`, `>= 1/3` viewport size, `scrollHeight > clientHeight + 2`).
- Observes `childList`, `subtree`, and `["src", "srcset", "data-src", "loading", "style", "class"]` mutations during bounded scrolling.
- Does not submit forms, click arbitrary controls, authenticate, bypass access controls, or run anti-bot evasion.

## 9. Structural evidence improvements

- Preserves `nodeId`, `parentId` (including Shadow DOM host jumps), `documentOrder`, `sectionId`, `layoutContainerId`, `shadowDepth`, `tag`, `semanticRole`, `boxModel`, `idRefs`, and `fingerprint`.
- `evidence-structure.ts` builds `documentStructure.regions` (landmarks, child IDs, heading IDs, element counts) and `documentStructure.edges` (`parent-child`, `label-for`, `aria-controls`, `aria-labelledby`, `aria-describedby`, `aria-owns`).

## 10. Visibility and relevance classification

- Seven-state `visibility` schema: `meaningful-visual`, `structural-container`, `interactive`, `decorative`, `a11y-only`, `hidden-implementation`, `insufficient-evidence`.
- Painted `aria-hidden="true"` SVGs inside visible interactive controls are retained as `decorative` (verified). Controls themselves enclosed in `aria-hidden="true"` remain excluded.
- Visually hidden `sr-only` nodes (`clip: rect(0,0,0,0)`, `clip-path: inset(50%)`, `<= 1.5px` clipped absolute/fixed text) are counted in `sampling.a11yOnlyCount` and excluded from visible design components.
- Small visible elements (e.g., `1px` `<hr>` dividers) and offscreen elements (e.g., below-fold `<footer>`) are retained (`inViewport: false`, counted in `sampling.offscreenRetained`).

## 11. Representative sampling

- Keeps existing semantic role round-robin and `limits.elements` (`250` standard / `500` detailed) within `limits.scanElements` (`5,000` / `10,000`).
- Expands style deduplication key to include all 4 border widths, border style, `background-image` presence, `font-style`, `text-transform`, `flex-direction`, `grid-template-columns`, `aria-selected`, `aria-expanded`, `aria-checked`, `aria-current`, `disabled`, and `aria-hidden`.
- Deterministic ordering; records `scannedElements`, `candidateElements`, `sampledElements`, `totalRoleGroups`, `representedRoles`, `uniqueTreatmentCount`, `repeatedSkipped`, `hiddenSkipped`, `a11yOnlyCount`, `offscreenRetained`, `decorativeIconsRetained`, `shadowElementsSampled`, and `truncated` inside `internalDiagnostics.sampling`.

## 12. Structural fingerprinting

- `computeStructuralFingerprint()` (`evidence-candidates.ts`) computes `fp_<sha256-16>` from: `role`, `tag`, `semanticRole`, `layoutMode`, interactive flag, background/border/radius/shadow presence booleans, width/height buckets, rounded aspect ratio bucket, and sorted child role multiset.
- Excludes exact text, generated class names, DOM position, and raw HTML equality.

## 13. Geometry and layout evidence

- `evidence-derive.ts` calculates `boxModel` (`content.width/height`, `padding[4]`, `border[4]`, `margin[4]`) from computed properties and outer `getBoundingClientRect()`.
- `evidence-structure.ts` captures `layoutRelationships` separating declared properties (`mode`, `wrap`, `justifyContent`, `alignItems`, `gap`, `rowGap`, `columnGap`, `authoredGridColumns`, `computedGridColumns`, `maxWidth`) from observed child geometry (`observedGapX`, `observedGapY`, `alignmentObserved`) and `scope` (`page` | `section` | `component`).
- No observed geometric distance is promoted to a global spacing token (deferred to DI-03).

## 14. CSS evidence improvements

- `evidence-declarations.ts` collects author & inline declarations with `origin`, `atRuleType` (`media` | `supports` | `container` | `layer`), `condition`, `active`, and `state`.
- Splits grouped selector lists outside `()` and `[]` and handles compound/attribute state selectors (`:hover`, `:focus-visible`, `:focus-within`, `:focus`, `:active`, `:disabled`, `:checked`, `[aria-*]`).
- Merges CSSOM and CDP `CSS.getMediaQueries` into `cssEvidence.mediaQueries`, recording `visitedRules`, `visitedSheets`, `crossOriginSheetsSkipped`, and `truncated`.
- `evidence-css.ts` uses `css-tree` AST parsing (`parse` + `walk` + `generate`) for `var()` references and gradient color stops.
- `keepPaintVariables` covers all 4 border sides, SVG `fill`/`stroke`, and `outline-color`.
- `cssEvidence.customProperties` links declared CSS variables to `var()` references, resolved values, scope (`root` | `element` | `media`), element usage count, and inheritance without duplicating across elements or assigning public token status.

## 15. Typography and font evidence

- `typographyObservations` compacts complete tuples (`familyStack`, `declaredFamily`, `renderedFamilies`, `fontSize`, `fontWeight`, `fontStyle`, `lineHeight`, `letterSpacing`, `textTransform`, `roles`, `elementNodeIds`, `count`) without fragmenting size from weight/line-height.
- `fontResources` prioritizes `loaded` faces first and records `style`, `stretch`, `unicodeRange`, and `display` metadata (keeping legacy `fonts` array intact).
- `platformFonts` uses the shared CDP session with `selectPlatformFontTargets` (prefers `directText` / text-bearing elements over structural containers, cap 12 stacks, skips shadow elements).

## 16. Color evidence

- `colorObservations` parses colors with existing `colorjs.io@0.7.1` (`normalizeColor`) and `css-tree@3.2.1` gradient stop extraction (`generate()`), capturing `original`, `normalized`, `space`, `alpha`, `inSrgbGamut`, `propertyCategory` (`foreground` | `background` | `border` | `svg-fill` | `svg-stroke` | `gradient-stop` | `outline`), `parentBg`, `blendedBg` (from CDP `DOMSnapshot`), `viewportKey`, `themeContext`, `elementNodeIds`, and `count`.
- No semantic roles (brand, accent, canvas) are assigned in DI-02.

## 17. Shape and surface evidence

- Captures all 4 border side widths/styles/colors, `border-radius`, `box-shadow`, `background-image`, `opacity`, `backdrop-filter`, and `outline-*` in element properties alongside `boxModel` geometry.
- Card boundary detection in `evidence-page.ts` fixes the `borderTopWidth`-only, `parseFloat`-only radius, `top/left`-only padding, and `rgba(0,0,0,0)`-only checks.

## 18. Pseudo-element evidence

- `evidence-page-meta.ts` expands `::before`/`::after` capture from 7 to 14 design-relevant properties (adding `border-top-width/style/color`, `box-shadow`, `opacity`, `transform`, `font-size`) when `content` is neither `none` nor `normal`.

## 19. SVG and icon evidence

- Captures `svgMeta` (`viewBox`, `hasFill`, `hasStroke`, `strokeWidth`, `category`: `icon` | `illustration` | `decorative-bg` | `definition`, `pathCount`, `repeatedKey`) without serializing raw SVG markup or guessing icon libraries.

## 20. Visual asset evidence

- Captures `assetMeta` (`kind`: `img` | `picture` | `video` | `canvas` | `bg-image`, `aspectRatio`, `hasSrcset`, `sizes`, `responsiveSelected`, `loaded`, `repeated`) without duplicating/downloading asset bytes or performing semantic image interpretation.

## 21. Screenshot preparation

- `captureDesignVisual` (`design-visual.ts`) now sets `animations: "disabled"` and `caret: "hide"` (matching `session.ts`'s screenshot stability contract) and runs after `collectVisualEvidence` so motion declarations and active animations are captured first.
- `attachVisualEvidenceMeta` records `visualEvidenceMeta` (`captured`, `reason`, `viewport`, `colorScheme`, `regions`, `byteLength`) without storing raw screenshot bytes in JSONB.
- Removing the 2.5% `<img>`/`<figure>` gate and wiring `imageDetail` remain scoped to **DI-04** per DI-01 roadmap (`RC-13`).

## 22. Motion evidence

- `motionObservations` explicitly separates `declared` (transitions, animations, transforms), `keyframes` (`@keyframes` name/steps/properties), `activeAnimations` (`document.getAnimations()` playState/type/durationMs), `reducedMotionQueries`, and `stateSelectors`.

## 23. Component candidate discovery

- `evidence-candidates.ts` groups structurally repeated elements and retains rare distinct interactive/semantic candidates under `componentCandidates` (`id`, `rootNodeId`, `structuralFingerprint`, `role`, `tag`, `childNodeIds`, `childRoles`, `repeatCount`, `representativeNodeIds`, `interactive`, `hasIcon`, `hasMedia`, `hasHeading`, `hasAction`, `layoutMode`, `variationNotes`, `differences`).
- Assigns no final semantic component names (reserved for DI-03).

## 24. Responsive and theme evidence

- Preserves the 1–4 view capture matrix (`viewport` × `colorScheme`).
- `captureContext` keeps `requestedViewport`, `requestedColorScheme`, `devicePixelRatio`, scroll dimensions, `provider`, and `captureDurationMs` per view.
- `comparableStyles()` in `capture-plan.ts` is now non-positional (sorted key map).
- `capture-comparison.ts` includes all 4 border sides plus `position`, `opacity`, `overflow`, and `aspect-ratio`.
- Theme comparison consumption inside `DesignLanguage` (`assembleLanguage`) remains in **DI-03** (`RC-09` model side).

## 25. Evidence schema changes

- Split into `design-evidence.ts` (236 lines), `design-evidence-context.ts` (318 lines), and `design-evidence-diagnostics.ts` (90 lines).
- Keeps `version: 2` (and accepts legacy `version: 1`). Every new field is `.optional()` so existing persisted JSONB rows validate without migration or rewrite.
- `superRefine` validates `nodeId` uniqueness, acyclic `parentId`, `documentStructure.edges`, `componentCandidates`, and `layoutRelationships` references.

## 26. Normalization and compaction

- `colorObservations` and `typographyObservations` deduplicate equivalent normalized tuples while tracking `elementNodeIds[]` and `count`.
- `compactEvidenceToBudget` deterministically trims low-priority verbose arrays (`colorObservations`, `customProperties`, `layoutRelationships`, `motionObservations.declared`, `mediaQueries`) and caps `element.context.declarations` at 6/node only when `serializedBytes > 800,000`, keeping core `elements`, `documentStructure`, `typographyObservations`, `componentCandidates`, and `limitations` intact. `evidence.ts` throws `ExtractionError("ARTIFACT_TOO_LARGE")` if a view still exceeds `800,000` bytes.
- Prior to budget trimming, `compactRedundantStyleLonghands` strips `boxModel`-covered `padding-*`/`margin-*`, default `outline-*`, non-top default borders, non-SVG props, default animation/transition props, and exact browser defaults from `COMPACT_DEFAULT_STYLE_VALUES` (with lossless fallback in `capture-comparison.ts` for compacted DI-02 v2 pairs carrying `captureContext`).

## 27. Evidence validation

- `validateCaptureEvidence` (`evidence-validate.ts`) checks viewport, element count budget, geometry (`width > 0 && height > 0`), unique `nodeId`, acyclic `parentId`, edge/layout/candidate references, typography tuples, color alpha `[0, 1]`, and serialized bytes (`<= 800,000`).
- Validation outcomes are stored in `internalDiagnostics.validation`.

## 28. Resource budgets

- Worker concurrency (`1` default), view matrix (`<= 4`), `scanElements` (`5k` / `10k`), `elements` (`250` / `500`), `fonts` (`50` / `100`), `variables` (`100` / `200`), and `DESIGN_VISUAL_MAX_BYTES` (`150 KB`) are unchanged.
- Added/tightened bounded ceilings: lazy scroll (`<= 24` steps, `<= 4` inner containers, `<= 2.5 s`), layout stability (`<= 4` rAF ticks, `<= 250 ms`), CSSOM (`<= 1,200` rules, `<= 100` sheets, `<= 750 ms`), CDP (`1` session, `<= 2.5 s`, `<= 25` matched/AX probes, `<= 12` platform font targets, snapshot `<= 40k` strings / `<= 15k` layout nodes), single-view JSON (`<= 800,000` bytes).
- Zero extra browser sessions and zero extra AI requests introduced.

## 29. Lifecycle and cleanup

- `handler.ts` releases `BrowserLease` immediately after the capture loop inside `try ... finally`.
- `worker-loop.ts` wraps `acquireBrowser()` with a single-flight `released` guard clearing `browserLease` on early release.
- `cloudflare-provider.ts` guards `release()` idempotently so remote `DELETE` is called at most once.
- `navigation.ts` disconnects `MutationObserver` and restores scroll positions in `finally`.
- `visual-readiness.ts` restores `loading="lazy"` and clears timeout handles in `finally`.
- `cdp-snapshot.ts` clears deadline timer and calls `session.detach()` in `finally`.

## 30. Security preservation

- `guardBrowserContext` (`KEEP_NAMES_HELPER`, Node-transport SSRF, redirect/byte/request caps, WebSocket/Worker blocks) is untouched.
- Server/Playwright/CDP runtime isolation verified: 0 Playwright, `cdp-snapshot`, `getMatchedStylesForNode`, `getPlatformFontsForNode`, `getPartialAXTree`, or `DOMSnapshot.captureSnapshot` code appears in `dist/client/**/*.js`. Only pure Zod schema field names (`internalDiagnostics`, `domSnapshot`) appear transitively from `design-evidence.ts` via `md-render-guide.ts` -> `capture-comparison.ts`; runtime `internalDiagnostics` references were removed from `capture-comparison.ts`.
- `readScrapeDetail` continues stripping `metadata.visualEvidence` (including `internalDiagnostics`) on `version === 2` / canonical results.
- Raw SVG markup, image bytes, cookies, auth headers, and raw AX text strings are never persisted in evidence records.

## 31. Legacy compatibility

- Legacy `version: 1` `FIXTURE` passes `parseVisualEvidence` and `md-inspector.test.ts` (8/8).
- Existing `design-ingestion.integration.test.ts` (6/6) passes without DB migration or artifact rewrite.
- `element.variables` preserves exact backward-compatible painted-color-only contract (`design-evidence.integration.test.ts` 5/5).

## 32. Upstream implementation adaptations

All techniques were re-implemented cleanly in TypeScript using already-installed dependencies (no AGPL code copied, no new packages added):

| Upstream Project | Inspected Revision | License | Technique Adapted | Crawlsel Location |
| --- | --- | --- | --- | --- |
| `gildas-lormeau/single-file-core` | `1a63887117a429e4e5efc5fe04e95bd5d6608054` | AGPL-3.0 (technique only) | Inner scrollable container detection + `MutationObserver` halving idle backoff | `services/capture/navigation.ts` |
| `microsoft/playwright` | `45a1dad04fd14094479fab6cf88dafcdd3f9eecf` | Apache-2.0 (installed `1.62.0`) | Open `ShadowRoot` `collectRoots` walk; `animations: "disabled"` + `caret: "hide"` screenshot prep | `services/capture/evidence-page.ts`, `services/capture/design-visual.ts` |
| `ChromeDevTools/devtools-frontend` + `devtools-protocol` | `e3d2a19c2ab463767ec1ca93367514f4c37b3e1b` / `e954eeb1e944c59798cf938314da20802a2b3b5e` | BSD-3-Clause | `DOMSnapshot.captureSnapshot` (`blendedBackgroundColors`, `textColorOpacities`, `paintOrders`), `CSS.getMediaQueries`, bounded `CSS.getMatchedStylesForNode` (origin + authored grid tracks), `Accessibility.getPartialAXTree`, shared `CSS.getPlatformFontsForNode` | `services/capture/cdp-snapshot.ts`, `cdp-snapshot-helpers.ts`, `platform-fonts.ts` |
| `GrapesJS/grapesjs` | `01b5e5495cd5f68fbe861343f1340b79a6a8617c` | BSD-3-Clause | `CssRule` metadata (`condition`/`active`/`state`/`origin`/`atRuleType`) + ARIA `idRefAttributes` graph edges | `services/capture/evidence-declarations.ts`, `evidence-page-meta.ts`, `evidence-structure.ts` |
| `apify/crawlee` | `214173a453f915f2aca7ccc722f13c3f5256ae91` | Apache-2.0 | Browser lease slot-release discipline (release before AI synthesis) | `services/design/handler.ts`, `worker/worker-loop.ts`, `cloudflare-provider.ts` |
| `csstree/csstree` | `f8980154f79110833bf56c391cd45fe5f9205752` | MIT (installed `3.2.1`) | `parse` + `walk` + `generate` for `var()` references and gradient color stops | `services/capture/evidence-css.ts` |
| `color-js/color.js` | `f70892151238c0c3f34113b363ed088711ee6900` | MIT (installed `0.7.1`) | `normalizeColor` (exact XYZ-D65 identity, wide-gamut flag, alpha) | `services/capture/evidence-observations.ts`, `evidence.ts` |

## 33. Changed files

Modified (16): `src/worker/worker-loop.ts`, `src/features/scrape/types/design-evidence.ts`, `src/features/scrape/services/capture/{cloudflare-provider,design-visual,evidence,evidence-declarations,evidence-page,navigation,platform-fonts,session,visual-readiness}.ts`, `src/features/scrape/services/design/{capture-comparison,capture-plan,capture-plan.test,handler,handler-ai.integration.test}.ts`.

Added (12): `src/features/scrape/types/{design-evidence-context,design-evidence-diagnostics}.ts`, `src/features/scrape/services/capture/{cdp-snapshot,cdp-snapshot-helpers,di02-capture.test,evidence-candidates,evidence-css,evidence-derive,evidence-observations,evidence-page-meta,evidence-structure,evidence-validate}.ts`.

All 28 files are ≤396 lines after Biome formatting. Pre-existing dirty file `docs/prompts/p2.md` left untouched.

## 34. Verification commands and results

| Command | Exit | Result |
| --- | :---: | --- |
| `bun run typecheck` | 0 | Clean pass (`tsc --noEmit`) |
| `bunx --no-install biome check` (all DI-02 & gap-fix files) | 0 | 0 errors, 0 warnings; all files strictly `<= 389` lines |
| `bun run knip` (filtered to DI-02 modules) | 0 | `DI02_KNIP_HITS=0` (10 DI-02 unused exports/re-exports cleaned up) |
| `bunx --no-install vitest run` (15 core suites incl. `di02-gaps`, `di02-capture`, `design-evidence.integration`) | 0 (after `!important` strip fix) | `design-evidence.integration` 5/5 (incl. real `tsx` worker & 500-elem `/dense`), `di02-capture` 4/4, `di02-gaps` 3/3, `capture-plan` 4/4, `model` 10/10, `generate` 14/14, `synthesis` 18/18, `navigation` 2/2, `guard-context` 5/5, `browser-providers` 10/10, `md-inspector` 8/8, `public-document` 4/4, `view-contexts` 6/6, `md-render` 10/10, `normalize` 8/8 |
| `bunx --no-install vitest run` (`fix11-audit` + 3 design UI tests) | 0 | `fix11-audit` 1/1, `design-result-view` 9/9, `design-tokens-view` 4/4, `token-data` 4/4 |
| Isolated PG integration (`DATABASE_URL_TEST` separate from `DATABASE_URL`): `extraction`, `handler-ai` (+ RC-21), `handler`, `enrichment-retry`, `design-ingestion` | 0 | **22/22 passed** (`extraction` 1/1, `handler-ai` 4/4, `handler` 4/4, `enrichment-retry` 7/7, `design-ingestion` 6/6) |
| `bunx --no-install vitest run src/features/scrape/services/capture/local-capture.integration.test.ts` | 1 | **4/5 passed**; 1 **pre-existing** stale assertion at line 168 expecting pre-FIX-12 wording (`"Computed font-family is a stack; selected glyph font is not verified."`). Verified via `git show HEAD:src/features/scrape/services/capture/evidence-page.ts`. Left untouched outside DI-02 scope. |
| `bun run build` | 0 | Production client + server build succeeded (`12.01 s`) |
| Client bundle scan (`dist/client/**/*.js`) | 0 | 0 server/Playwright/CDP runtime modules; only Zod schema keys `internalDiagnostics`/`domSnapshot` reachable transitively via `design-evidence.ts` |
| Live Cloudflare Browser Run CDP parity (`cf-cdp-probe.ts`, inline HTML) | 0 | `status: "ok"`, `acquireMs: 2287`, `probeMs: 1627`, `totalWallMs: 4418`, `released: true`, `errorStages: []`, `valid: true`, all 7 CDP domains `supported`, `forcePseudoState: "deferred"` |
| Apple-to-apple `e22a0e3` vs DI-02 benchmark (`baseline-metrics.ts` vs `di02-metrics.ts`) | 0 | `editorial` `-3.8%`, `dense` `+2.4%`, `marketing` `-6.5%`, `s02-5200-nodes` `-49.6%` (`493,022 B -> 248,330 B`); worktree removed cleanly |
| Browser UI QA | — | Skipped per policy (`AGENTS.md`, `p2.md` §47/§51) |

## 35. Remaining limitations

- **External-site Cloudflare Browser Run soak test** was not run in order to preserve credits; inline-HTML CDP parity across all 7 domains is verified live.
- **`CSS.forcePseudoState` (`HYP-04`)** remains deferred (`capabilities.forcePseudoState: "deferred"`).
- **Pre-existing stale assertion** in `local-capture.integration.test.ts:168` mismatches `HEAD:evidence-page.ts` font limitation wording.
- **Closed Shadow DOM** is inaccessible via standard DOM APIs.
- **Semantic token roles, UA-default exclusion, wrapper-invariant component collapsing, theme diffs in `DesignLanguage`, AI payload/vision redesign, and `@theme inline` document generation** remain intentionally out of scope for DI-02 (owned by DI-03–DI-05).

## 36. DI-03 handoff requirements

See `docs/DI-02-structured-evidence-contract.md` for full contract details. Key DI-03 inputs now guaranteed on new captures:
- `element.context.blendedBackground`, `textColorOpacity`, `paintOrder`, `originHints` (`matchedAuthorRuleCount`, `hasUaRuleOnly`, `hasInlineStyle`), `boxModel`, `idRefs`, `svgMeta`, `assetMeta`, `decorative`, `visibility`, `inViewport`, `fingerprint`, `correspondenceKey`, `componentCandidateId`.
- View-level `documentStructure` (`regions`, `edges`), `layoutRelationships` (with `authoredGridColumns` vs `computedGridColumns` and observed child separation), `typographyObservations` (full tuples + `renderedFamilies`), `fontResources` (loaded first), `colorObservations` (incl. `gradient-stop`, `parentBg` up to 32 ancestors, `blendedBg`), `cssEvidence` (`mediaQueries`, `customProperties` w/ cycle-safe chained resolution & active media preference), `motionObservations`, and `componentCandidates`.
- All optional CDP fields may be absent when a remote session degrades or times out; DI-03 must degrade cleanly using baseline `properties`/`declarations`/`colorObservations` and resolve omitted defaults from `COMPACT_DEFAULT_STYLE_VALUES` when comparing compacted v2 captures.

## 37. Atomic commit hashes

Commits on local branch `main` (**NOT pushed** per `p2.md` §51–52):

- `c728283` — `feat(design): improve provider-compatible capture preparation`
- `453a984` — `feat(design): preserve structural, layout, and component candidate evidence`
- `4384c89` — `fix(design): release browser lease before AI synthesis and guard double release`
- `0a40184` — `test(design): verify DI-02 capture scenarios, CDP fallback, and lease release`
- `5f47f36` — `docs(design): document DI-02 implementation, contract, and capture assessment`
- Gap-fix hardening commits (`fix(design)`, `test(design)`, `docs(design)`) committed directly on top of `5f47f36`.

## 38. Post-audit gap hardening (Gaps #1–#13)

| # | Gap | Fix |
| --- | --- | --- |
| 1 | `elementId` uniqueness under scan truncation | Verified via `CSS.escape(id)` `querySelectorAll` inside root (`evidence-page.ts`) |
| 2 | Missed structural/host ancestors | Structural ancestor promotion via free budget or duplicate leaf swap (`evidence-page.ts`) |
| 3 | Shadow DOM styles, `adoptedStyleSheets`, CDP piercing | `>>>` Shadow DOM + `shadowRoot.styleSheets`/`adoptedStyleSheets` (`evidence-declarations.ts`), `resolveCdpNodeId` (`cdp-snapshot-helpers.ts`), shadow `platformFonts` enabled |
| 4 | Serialization budget & compaction | `CAPTURE_VIEW_MAX_BYTES = 800_000`, `compactRedundantStyleLonghands` + `COMPACT_DEFAULT_STYLE_VALUES` fallback in `capture-comparison.ts`, decl cap 6/node, `ARTIFACT_TOO_LARGE` throw |
| 5 | Remote Cloudflare Browser Run CDP parity | Single credit-safe inline-HTML probe (`4,418 ms`, `released: true`, all 7 domains `supported`) |
| 6 | `authoredGridColumns` cascade priority | `!important` > `inlineStyle` > author rule; trailing `!important` stripped (`cdp-snapshot.ts`) |
| 7 | `parentBg` past transparent wrappers | Ancestor walk up to 32 levels (`evidence-observations.ts`) |
| 8 | Height-sensitive card fingerprints | Height-invariant `bucketHeight` & dropped `ar:` (`evidence-candidates.ts`) |
| 9 | Chained `var()` & inactive `@media` vars | Cycle-safe recursive `resolveChainedValue` (depth <=5) + active `@media` preference (`evidence-css.ts`) |
| 10 | Cross-viewport matching shift | `correspondenceKey` (`ck_<sha256-12>`) added and matched in `capture-comparison.ts` |
| 11 | Partial `superRefine` graph checks | Expanded to `sectionId`, `layoutContainerId`, `componentCandidateId`, and observation `elementNodeIds` (`design-evidence.ts`) |
| 12 | Unused DI-02 exports & constants duplication | Extracted `evidence-constants.ts`; removed 10 unused DI-02 exports/re-exports (`DI02_KNIP_HITS=0`) |
| 13 | Apple-to-apple baseline benchmark | Detached `e22a0e3` worktree benchmark vs DI-02 (worktree deleted cleanly after run) |
