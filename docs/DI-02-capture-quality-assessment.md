# DI-02 — Capture Quality Assessment

Date: 2027-01-03. Evaluated against `docs/DI-01-design-quality-evaluation-framework.md` and `docs/DI-01-design-engine-root-cause-audit.md`.

**Important epistemic note:** Only **directly measured** values from apple-to-apple local Chromium runs (`e22a0e3` detached baseline vs upgraded DI-02 after gap hardening) and a single credit-safe live Cloudflare Browser Run inline-HTML CDP parity probe are reported. Final semantic/AI/`DESIGN.md` quality improvements are **not** claimed in DI-02 (owned by DI-03–DI-05).

## 1. Before-and-after capture evidence comparison

| Dimension | Baseline (`e22a0e3` Measured / Audited) | Upgraded (DI-02 w/ Gap Hardening Measured) | Evidence Source |
| --- | --- | --- | --- |
| Structural relationship preservation | `nodeId` + `parentId` only; 0 ARIA `idRef` edges; 0 landmark region records; no open Shadow DOM | `regions`, `parent-child` + `label-for` / `aria-controls` / `aria-labelledby` / `aria-describedby` / `aria-owns` edges (incl. unique `CSS.escape(id)` under scan truncation); open `ShadowRoot` (`depth <= 6`, `>>>` selectors, `adoptedStyleSheets`) | `di02-capture.test.ts`, `di02-gaps.test.ts` (PASS); `di02-metrics.ts`: `editorial` 1/5, `dense` 1/17, `marketing` 1/10 |
| Representative sampling | Role round-robin (250/500 cap); 14-field style dedup key; dropped `aria-hidden` button icons; no `a11y-only` counter; no ancestor promotion | Same 250/500 bounded cap; 27-field style dedup key; retains painted `aria-hidden` SVG icons; excludes `sr-only` with counter; retains `1px` dividers, offscreen footers, and missed structural/host ancestors; `body` ordered before `html` for `canvas` | `di02-capture.test.ts`, `di02-gaps.test.ts`, `design-evidence.integration.test.ts` (5/5 PASS) |
| Relevant element coverage | Missed open Shadow DOM, `adoptedStyleSheets`, `aria-hidden` interactive icons, rules past 250 cap, inner-scroll lazy content | Captures all five within bounded budgets (`<= 1,200` CSSOM rules, `<= 4` inner containers, `<= 6` shadow depth) | `di02-capture.test.ts`, `di02-gaps.test.ts` |
| Typography tuple preservation | Flat element properties; `platformFonts` skipped `<span>`-wrapped headings & shadow nodes & capped at 4 stacks; `document.fonts` truncated unloaded first | View-level deduplicated full tuples (`typographyObservations`) with `renderedFamilies`; `fontResources` loaded-first; `platformFonts` cap 12 preferring text-bearing elements & piercing open Shadow DOM via `DOM.describeNode` | `di02-metrics.ts`: `editorial` `6->4`, `dense` `18->6`, `marketing` `9->4`, `s02` `250->2`; `platformFontNodes: 2` on all 3 fixtures |
| Layout relationship coverage | Flat `display`/`padding`/`gap`; frozen computed `grid-template-columns` only; no observed child gap/alignment | `layoutRelationships` separates declared props + `authoredGridColumns` (`!important` > inline > author, `!important` stripped) vs `computedGridColumns` + `observedGapX/Y` + `scope` | `di02-metrics.ts`: `dense` 5 layouts (1 authored grid); `di02-gaps.test.ts` (`1fr 2fr`) |
| Component candidate coverage | 0 view-level structural fingerprints or candidate families before model build | Deterministic text/class/height-invariant `fp_<sha256-16>` (no `ar:`) + cross-viewport `correspondenceKey` + `componentCandidates` with repeat counts, traits, and `differences` | `di02-metrics.ts`: `dense` 7 candidates, `marketing` 1; `di02-gaps.test.ts` |
| Evidence duplication (compaction) | Per-element repeated properties including browser defaults; no compacted observation tables | View-level tuple deduplication + `compactRedundantStyleLonghands` (strips `boxModel`-covered `padding-*`/`margin-*`, non-top default borders, non-SVG props, default animation/transition/outline/no-op values; `COMPACT_DEFAULT_STYLE_VALUES` fallback in `capture-comparison.ts`) | `di02-metrics.ts`: `dupEliminated`: `editorial` 4 (`7->5`, `6->4`), `dense` 31 (`37->18`, `18->6`), `marketing` 10 (`16->11`, `9->4`), `s02` 497 (`250->1`, `250->2`) |
| Evidence serialization size (apple-to-apple) | `editorial` `13,227 B`, `dense` `39,095 B`, `marketing` `24,100 B`, `s02` (250 elems) `493,022 B` | `editorial` **`12,726 B` (-3.8%)**, `dense` **`40,036 B` (+2.4%)**, `marketing` **`22,538 B` (-6.5%)**, `s02` (250 elems) **`248,330 B` (-49.6%)**; cap lowered to **`800,000 B`/view** with `ARTIFACT_TOO_LARGE` enforcement | `baseline-metrics.ts` (`e22a0e3` detached worktree) vs `di02-metrics.ts`; `measure-dense.ts` (500 elems `1,219,249 B -> 444,739 B`) |
| Resource consumption | Browser lease held idle through AI synthesis (up to `120 s`); fixed `60 ms` window scroll; `captureMs` `62–115 ms` (fixtures), `2,164 ms` (`s02`) | Lease released immediately after capture loop (`RC-21`); 1 shared CDP session (`<= 2.5 s`); `captureMs` local `197–406 ms` (fixtures w/ full CDP), `1,629 ms` (`s02`, `disableCdp: true`) | `handler-ai.integration.test.ts` (`["capture", "lease-release", "ai-chat"]`); `baseline-metrics.ts` vs `di02-metrics.ts` |
| Provider compatibility | `platformFonts` CDP only; no capability matrix; unverified on remote Browser Run | Capability-gated single CDP session; fallback verified (`disableCdp: true` + throwing CDP mock); **live Cloudflare Browser Run CDP parity verified** (inline HTML, `4,418 ms`, `released: true`, all 7 domains `supported`) | `di02-capture.test.ts` (PASS); `cf-cdp-probe.ts` (exit 0) |

## 2. Apple-to-apple fixture telemetry (`e22a0e3` vs upgraded DI-02)

| Fixture | Baseline `e22a0e3` Bytes / `captureMs` | DI-02 Bytes / `captureMs` | Size Delta | Elements | Regions / Edges | Layouts (Authored Grid) | Candidates | Media Queries | `blendedBgNodes` / `axNodes` | `valid` |
| --- | :---: | :---: | ---: | ---: | :---: | :---: | ---: | ---: | :---: | :---: |
| `editorial` | `13,227 B` / `105 ms` | `12,726 B` / `197 ms` | `-3.8%` | 6 | 1 / 5 | 2 (0) | 0 | 0 | 2 / 6 | `true` |
| `dense` | `39,095 B` / `62 ms` | `40,036 B` / `406 ms` | `+2.4%` | 18 | 1 / 17 | 5 (1) | 7 | 1 | 6 / 18 | `true` |
| `marketing` | `24,100 B` / `115 ms` | `22,538 B` / `272 ms` | `-6.5%` | 11 | 1 / 10 | 2 (0) | 1 | 1 | 3 / 11 | `true` |
| `s02-5200-nodes` | `493,022 B` / `2,164 ms` | `248,330 B` / `1,629 ms` (`disableCdp: true`) | `-49.6%` | 250 / 5,000 scanned | — | — | — | — | 0 / 0 | `true` |

Notes:
- On `editorial`, `dense`, and `marketing`, both runs executed full local Chromium capture with CDP enabled (`+92 ms` to `+344 ms` for snapshot/AX/matched-style inspection).
- On `s02-5200-nodes`, baseline ran default `collectVisualEvidence` (1 `platformFonts` CDP target), whereas DI-02 intentionally ran with `disableCdp: true` to confirm fallback behavior and compaction (`497` duplicates eliminated).
- On synthetic `/dense` 500-element `detailed` mode, `compactRedundantStyleLonghands` lowered raw element JSON from `1,219,249 B` (`2,438 B/el`) to `444,739 B` (`889 B/el`, `-63.5%`).

### Live Cloudflare Browser Run CDP parity probe (inline HTML, credit-safe)

| Metric | Measured Value |
| --- | --- |
| `status` / `valid` / `errorStages` | `"ok"` / `true` / `[]` |
| `acquireMs` / `probeMs` / `totalBeforeReleaseMs` / `totalWallMs` | `2,287 ms` / `1,627 ms` / `4,201 ms` / `4,418 ms` |
| `released` (`DELETE` session in `finally`) | `true` |
| `capabilities` | `cdpSession`, `domSnapshot`, `mediaQueries`, `matchedStyles`, `platformFonts`, `accessibility`, `animations`: all **`"supported"`**; `forcePseudoState`: **`"deferred"`** |
| Enrichment counts | `elements: 6`, `blendedBgNodes: 2`, `platformFontNodes: 2`, `axNodes: 6`, `authoredGridLayouts: 1`, `mediaQueries: 1` |

## 3. DI-01 exit gate checklist for DI-02

| DI-02 Gate (`docs/DI-01-design-quality-evaluation-framework.md` §12) | Status | Evidence |
| --- | :---: | --- |
| S02 (5k+ DOM nodes representative sampling within cap) | `PASS` | `di02-capture.test.ts`, `di02-gaps.test.ts`, `di02-metrics.ts` |
| S03 (`aria-hidden` decorative icons retained, unique `idRef` edges, `sr-only` excluded) | `PASS` | `di02-capture.test.ts`, `di02-gaps.test.ts` |
| S06 (`@media` + authored `grid-template-columns` w/ `!important` priority stripped) | `PASS` | `di02-capture.test.ts`, `di02-gaps.test.ts` (`"1fr 2fr"`) |
| S07 (light + dark capture contexts retained + non-positional `comparableStyles` + `correspondenceKey`) | `PASS` | `capture-plan.test.ts`, `di02-gaps.test.ts`, `extraction.integration.test.ts` |
| Open `ShadowRoot` traversal + `adoptedStyleSheets` + CDP piercing | `PASS` | `di02-capture.test.ts`, `di02-gaps.test.ts` |
| Inner-scroll lazy loading + `MutationObserver` | `PASS` | `di02-capture.test.ts` |
| Browser lease released before AI synthesis (`RC-21`) | `PASS` | `handler-ai.integration.test.ts` |
| Capability-gated CDP fallback (local pass + simulated failure) | `PASS` | `di02-capture.test.ts` |
| Remote Cloudflare Browser Run CDP parity (`HYP-01`) | `PASS` | Inline-HTML live probe (`4.4 s`, `released: true`, all 7 CDP domains `supported`, `errorStages: []`) |
| `tsc --noEmit`, scoped Biome, `DI02_KNIP_HITS=0`, production build | `PASS` | Exit 0 across all; 0 server/Playwright/CDP runtime code in `dist/client` (only pure Zod schema keys `internalDiagnostics`/`domSnapshot` transitively reachable via `md-render-guide.ts`) |
| `local-capture.integration.test.ts` full pass | `PARTIAL` | 4/5 pass; pre-existing stale line-168 wording expectation mismatches `HEAD:evidence-page.ts` |

## 4. Documented scope separation

The following quality dimensions remain intentionally unchanged at DI-02 exit and must be evaluated only in their assigned phases:
- **DI-03:** Semantic token naming (`--color-palette-text`), UA-default isolation, `colorjs.io` WCAG/APCA contrast classification, `<label>` role fix, wrapper/pill-invariant variant grouping, `themes` diffs in `DesignLanguage`, `projectDesignLanguage` / `adaptCanonicalDesignLanguage` multi-view parity.
- **DI-04:** Visual capture eligibility (`<img>` gate removal), `imageDetail`, single compact AI synthesis payload, claim validation against `DesignLanguage`, partial-view status honesty.
- **DI-05:** Combined `:root` + `@theme inline` deduplication (`50%` token-line reduction), collapsed CSS examples, `remark-parse`/`remark-gfm` AST validation, `publicProse` fix, `"Tailwind v4 + CSS"` label.
