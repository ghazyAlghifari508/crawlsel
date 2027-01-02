# DI-02 — Structured Evidence Contract

Date: 2027-01-03. Schema version: **`VisualEvidence` `version: 2`** (additive optional fields; legacy `version: 1` and pre-DI-02 `version: 2` remain valid).

Source of truth:
- `src/features/scrape/types/design-evidence.ts`
- `src/features/scrape/types/design-evidence-context.ts`
- `src/features/scrape/types/design-evidence-diagnostics.ts`

## 1. Module responsibilities

| Module | Responsibility |
| --- | --- |
| `services/capture/navigation.ts` | Navigation, HTTP/disconnect/abort classification, bounded inner-scroll + `MutationObserver` lazy-load preparation |
| `services/capture/visual-readiness.ts` | Bounded stylesheet/font/image readiness, lazy-img restore, layout stabilization check |
| `services/capture/evidence-constants.ts` | Authoritative shared `RawEvidence` type, `CAPTURE_STYLE_PROPERTIES`, `DECLARATION_PROPERTIES`, `SELECTOR_ROLES`, `STRUCTURAL_ROLES`, and `COMPACT_DEFAULT_STYLE_VALUES` |
| `services/capture/evidence-page.ts` | Self-contained in-page DOM/open-Shadow-DOM traversal, unique `CSS.escape(id)` `elementId` check, visibility/a11y/decorative-icon filter, structural ancestor promotion, `body`-first `canvas` sort, representative sampling, computed styles |
| `services/capture/evidence-page-meta.ts` | Self-contained in-page runtime metadata (prioritized `document.fonts`, `document.getAnimations()`), ARIA `idRefs`, `states`, `variables`, `pseudo`, `svgMeta`, `assetMeta` |
| `services/capture/evidence-derive.ts` | Pure Node derivation of `boxModel`, `inViewport`, `visibility`, `sectionId`, `layoutContainerId`, cross-viewport `correspondenceKey`, and `compactRedundantStyleLonghands` |
| `services/capture/evidence-declarations.ts` | Bounded CSSOM walker (light DOM + open `ShadowRoot` `>>>` targets + `adoptedStyleSheets`, `:host` root scope, grouped/compound state selectors, `@media`, `@keyframes`, `prefers-reduced-motion`, custom property declarations, `origin`, `atRuleType`) |
| `services/capture/cdp-snapshot.ts` + `cdp-snapshot-helpers.ts` + `platform-fonts.ts` | Single capability-gated CDP session with `resolveCdpNodeId` open-Shadow-DOM piercing (`DOMSnapshot.captureSnapshot`, `CSS.getMediaQueries`, bounded `CSS.getMatchedStylesForNode` w/ `!important` > inline > author `authoredGridColumns` stripped of `!important`, `Accessibility.getPartialAXTree`, shared `CSS.getPlatformFontsForNode`) |
| `services/capture/evidence-structure.ts` + `evidence-candidates.ts` | `documentStructure` (`regions`, `edges`), `layoutRelationships` (declared vs observed separation, authored vs computed grid tracks), height-invariant `computeStructuralFingerprint` (no `ar:`), `componentCandidates` |
| `services/capture/evidence-observations.ts` + `evidence-css.ts` | Compact deduplicated `colorObservations` (`colorjs.io`, `css-tree` gradient stops, 32-level `nearestOpaqueParentBg`), full-tuple `typographyObservations`, `cssEvidence` (cycle-safe depth-<=5 `resolveChainedValue` + active `@media` preference + merged media queries), `motionObservations` |
| `services/capture/evidence-validate.ts` | Structural/value/reference/budget validation (`<= 800,000` bytes/view), deterministic compaction fallback (incl. declaration cap 6/node), `classifyCaptureFailureCategory` |
| `services/capture/design-visual.ts` | Screenshot prep (`animations: "disabled"`, `caret: "hide"`, masked sensitive inputs), `attachVisualEvidenceMeta`, `captureDesignSessionEvidence` |
| `services/capture/evidence.ts` | Capture coordinator orchestrating all stages and running `compactEvidenceToBudget` + `parseVisualEvidence` |

## 2. Stable identifiers & structural references

- **`context.nodeId`:** Positive integer unique within a single captured view, assigned in traversal order (`documentElement` → open ShadowRoots depth-first). Guarantees `parentId < nodeId` (acyclic tree even across Shadow DOM host boundaries).
- **`context.documentOrder`:** 0-based DOM traversal index.
- **`context.sectionId`:** Nearest enclosing semantic landmark `nodeId` (`header`, `nav`, `main`, `section`, `article`, `aside`, `footer`).
- **`context.layoutContainerId`:** Nearest enclosing `flex`/`grid` ancestor `nodeId`.
- **`context.fingerprint`:** `fp_<sha256-16>` derived from structural/visual buckets with height-invariant `bucketHeight` (`<=4` xs-line, `<=24` icon, else `block`) and without `ar:` (never text, generated class names, DOM index, or raw HTML).
- **`context.correspondenceKey`:** `ck_<sha256-12>` computed from unique `elementId` or `role|tag|semanticRole|stableText` (independent of viewport coordinates/size) used by `compareCaptures` after unique `stableId` and before selector fallback.
- **`context.componentCandidateId`:** Links sampled element to `view.componentCandidates[].id` (`cand-1`, `cand-2`, ...).
- **`documentStructure.edges`:** Typed edges (`parent-child`, `label-for`, `aria-controls`, `aria-labelledby`, `aria-describedby`, `aria-owns`) verified against `nodeId` set.
- **Shadow DOM selector:** Light DOM uses standard CSS `:nth-child()` paths; Shadow DOM elements separate shadow boundaries with ` >>> `.

## 3. Capture contexts

Each view in `[evidence, ...(evidence.additionalViews ?? [])]` retains independent context:
- `sourceUrl`, `capturedAt`, `viewport`, `colorScheme` (`"auto" | "light" | "dark"`).
- `captureContext`: `requestedViewport`, `requestedColorScheme`, `devicePixelRatio`, `documentScrollWidth`, `documentScrollHeight`, `provider` (`"local" | "cloudflare" | "unknown"`), `captureDurationMs`.
- Conflicting viewport/theme observations are never merged into one flattened view.

## 4. Top-level additive view fields (all `.optional()`)

| Field | Guarantee | Purpose |
| --- | --- | --- |
| `captureContext` | Present on DI-02 captures | Per-view request/device/provider metadata |
| `documentStructure` | Present on DI-02 captures | Landmark `regions` + `parent-child` and ARIA `idRef` `edges` |
| `layoutRelationships` | Present on DI-02 captures (≤120) | Declared flex/grid/flow/positioned props + `authoredGridColumns` vs `computedGridColumns` + observed child gaps/alignment + `scope` |
| `typographyObservations` | Present on DI-02 captures (≤120) | Complete deduplicated typography tuples with `renderedFamilies` and `elementNodeIds[]` |
| `fontResources` | Present on DI-02 captures (≤limits.fonts) | Loaded-first `document.fonts` metadata (`style`, `stretch`, `unicodeRange`, `display`) |
| `colorObservations` | Present on DI-02 captures (≤240) | Original + normalized (`colorjs.io`), `space`, `alpha`, `inSrgbGamut`, `propertyCategory` (incl. `gradient-stop`, `svg-fill`, `svg-stroke`, `outline`), `parentBg`, `blendedBg`, `viewportKey`, `themeContext` |
| `motionObservations` | Present on DI-02 captures | Explicitly separates `declared`, `keyframes`, `activeAnimations`, `reducedMotionQueries`, and `stateSelectors` |
| `cssEvidence` | Present on DI-02 captures | Merged CSSOM+CDP `mediaQueries` (≤80), `customProperties` (≤200 declared/referenced/resolved/inherited), rule/sheet counters, `truncated` |
| `componentCandidates` | Present on DI-02 captures (≤80) | Structural candidate families + rare distinct interactive/semantic candidates + `variationNotes`/`differences` |
| `visualEvidenceMeta` | Present when `options.designVisual` ran | Screenshot capture status, reason, viewport, colorScheme, regions, `byteLength` (0 raw bytes) |
| `internalDiagnostics` | Present on DI-02 captures (internal only) | `sampling`, `compaction`, `capabilities`, `readiness`, `validation`, sanitized `errors` |

## 5. Normalization rules (DI-02 boundary)

- **Performed in DI-02:** CSS color parsing (`colorjs.io` XYZ-D65 identity key, wide-gamut flag, exact alpha, original spelling preserved); gradient color stop extraction (`css-tree` `generate`); `var(--*)` reference parsing (`css-tree` `walk`); box-model numeric decomposition; whitespace collapsing; invalid/empty value filtering; deduplication of equivalent color/typography/motion tuples.
- **Explicitly NOT performed in DI-02 (reserved for DI-03):** semantic role naming (`brand`/`accent`/`canvas`/`primary-action`), UA-default exclusion from public tokens, WCAG/APCA contrast-based role classification, wrapper/pill variant collapsing, public CSS custom property naming, final `DESIGN.md` synthesis.

## 6. Internal diagnostics & public isolation

- `internalDiagnostics` captures `schemaVersion: 2`, `sampling` counters, `compaction` counters, `capabilities` statuses, `readiness` summary, `validation` issues, and sanitized `errors` mapped to `CaptureFailureCategory`.
- `readScrapeDetail` (`src/features/scrape/services/read/detail.ts`) strips `metadata.visualEvidence` (including `internalDiagnostics`) whenever `version === 2` or canonical `DesignLanguage` is present. Nothing in `internalDiagnostics` may ever enter public `DESIGN.md` or client token views.

## 7. Provider capability matrix

| Capability Key | Local Chromium | Remote (Cloudflare Browser Run) | Fallback When Unavailable |
| --- | :---: | :---: | --- |
| `cdpSession` | `supported` (verified) | `supported` (verified, inline HTML probe `4.4 s`) | Baseline `page.evaluate` + CSSOM only |
| `domSnapshot` | `supported` (verified) | `supported` (verified, `blendedBgNodes: 2`) | `blendedBackground`/`textColorOpacity`/`paintOrder` omitted |
| `mediaQueries` | `supported` (verified) | `supported` (verified, `mediaQueries: 1`) | Same-origin CSSOM `@media` rules retained |
| `matchedStyles` | `supported` (verified) | `supported` (verified, `authoredGridLayouts: 1`) | CSSOM author/inline `declarations` retained; `originHints` partial |
| `platformFonts` | `supported` (verified) | `supported` (verified, `platformFontNodes: 2`) | Declared `font-family` stack + `fontResources` retained |
| `accessibility` | `supported` (verified) | `supported` (verified, `axNodes: 6`) | DOM `role` + `aria-*` attributes retained |
| `animations` | `supported` (verified) | `supported` (verified) | Empty `activeAnimations` if API absent |
| `forcePseudoState` | `deferred` | `deferred` | Not executed (per DI-01 `HYP-04`) |

## 8. Compatibility requirements

- `visualEvidenceSchema` uses `z.strictObject(...)` with every DI-02 field `.optional()`. Legacy `version: 1` and pre-DI-02 `version: 2` records parse cleanly with no migration.
- `element.variables` preserves its legacy contract (painted color custom properties only, expanded across all 4 border sides + SVG `fill`/`stroke` + `outline-color`). Non-color and unused CSS variables live exclusively in `cssEvidence.customProperties`.
- `parseVisualEvidence` enforces graph integrity (`nodeId` uniqueness, acyclic `parentId`, valid `edges`, `layoutRelationships`, `componentCandidates`, `sectionId`, `layoutContainerId`, `componentCandidateId`, `colorObservations[].elementNodeIds`, `typographyObservations[].elementNodeIds`, and `motionObservations.declared[].elementNodeIds`).

## 9. Downstream consumer expectations (DI-03+)

- **Required baseline (always present on v2 captures):** `elements`, `fonts`, `viewport`, `colorScheme`, `limitations`, `sourceUrl`, `capturedAt`.
- **Expected DI-02 enrichment (optional on legacy records, present on new captures):** `documentStructure`, `layoutRelationships`, `typographyObservations`, `fontResources`, `colorObservations`, `motionObservations`, `cssEvidence`, `componentCandidates`, `captureContext`.
- **Optional provider-dependent fields (always null-safe):** `context.blendedBackground`, `context.textColorOpacity`, `context.paintOrder`, `context.accessibility`, `context.platformFonts`, `context.originHints.matchedAuthorRuleCount`/`hasUaRuleOnly`, `layoutRelationships[].authoredGridColumns`.
- **DI-03 must NEVER assume** CDP-only fields exist, must NEVER surface `internalDiagnostics` publicly, and must keep legacy `version: 1` / pre-DI-02 `version: 2` artifacts readable via safe optional access.
