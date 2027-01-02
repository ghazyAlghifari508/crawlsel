# DI-02 — Capture Quality Assessment

Date: 2027-01-03. Evaluated against `docs/DI-01-design-quality-evaluation-framework.md` and `docs/DI-01-design-engine-root-cause-audit.md`.

**Important epistemic note:** Only **directly measured** values from DI-01 artifacts/source audits and DI-02 local Chromium execution are reported. Baseline fields that were absent or never emitted prior to DI-02 are recorded as `0 / absent (source-verified)` — no synthetic baseline numbers are fabricated. Final semantic/AI/`DESIGN.md` quality improvements are **not** claimed in DI-02 (owned by DI-03–DI-05).

## 1. Before-and-after capture evidence comparison

| Dimension | Baseline (DI-01 Source Audit / Pre-DI-02) | Upgraded (DI-02 Local Chromium Measured) | Evidence Source |
| --- | --- | --- | --- |
| Structural relationship preservation | `nodeId` + `parentId` only; 0 ARIA `idRef` edges; 0 landmark region records; no open Shadow DOM | `regions`, `parent-child` + `label-for` / `aria-controls` / `aria-labelledby` / `aria-describedby` / `aria-owns` edges; open `ShadowRoot` (`depth <= 6`, `>>>` selectors) | `di02-capture.test.ts` (PASS); `di02-metrics.ts`: `editorial` 1 region / 5 edges, `dense` 1 / 17, `marketing` 1 / 10 |
| Representative sampling | Role round-robin (250/500 cap); 14-field style dedup key; dropped `aria-hidden` button icons; no `a11y-only` counter | Same 250/500 bounded cap; 27-field style dedup key; retains painted `aria-hidden` SVG icons; excludes `sr-only` with counter; retains `1px` dividers & offscreen footers | `di02-capture.test.ts` S02 (5,200 nodes → 250 sampled, `truncated: true`) & S03 (PASS) |
| Relevant element coverage | Missed open Shadow DOM, `aria-hidden` interactive icons, rules past 250 cap, inner-scroll lazy content | Captures all four within bounded budgets (`<= 1,200` CSSOM rules, `<= 4` inner containers, `<= 6` shadow depth) | `di02-capture.test.ts`: 340+ resets reached grouped `:hover` & `@media`; inner scroll mounted `#lazy-card` |
| Typography tuple preservation | Flat element properties; `platformFonts` skipped `<span>`-wrapped headings & capped at 4 stacks; `document.fonts` truncated unloaded first | View-level deduplicated full tuples (`typographyObservations`) with `renderedFamilies`; `fontResources` loaded-first; `platformFonts` cap 12 preferring text-bearing elements | `di02-metrics.ts`: `editorial` `6->4`, `dense` `18->6`, `marketing` `9->4`, `s02` `250->2`; `platformFontNodes: 2` on all 3 fixtures |
| Layout relationship coverage | Flat `display`/`padding`/`gap`; frozen computed `grid-template-columns` only; no observed child gap/alignment | `layoutRelationships` separates declared props + `authoredGridColumns` (`1fr 1fr`) vs `computedGridColumns` (`464px 464px`) + `observedGapX/Y` + `scope` | `di02-metrics.ts`: `dense` 5 layouts (1 authored grid); `editorial` 2; `marketing` 2 |
| Component candidate coverage | 0 view-level structural fingerprints or candidate families before model build | Deterministic text/class-independent `fp_<sha256-16>` + `componentCandidates` with repeat counts, traits, and `differences` | `di02-metrics.ts`: `dense` 7 candidates, `marketing` 1; `di02-capture.test.ts` grouped repeated cards & separated media card |
| Evidence duplication (compaction) | Per-element repeated properties; no compacted color/typography observation tables | View-level tuple deduplication eliminates repeated color & typography records | `di02-metrics.ts`: `dupEliminated`: `editorial` 4 (`7->5` color, `6->4` type), `dense` 30 (`37->19`, `18->6`), `marketing` 10 (`16->11`, `9->4`), `s02` 497 (`250->1`, `250->2`) |
| Evidence serialization size | Not recorded per-fixture in DI-01 docs (only `DESIGN.md` & `DesignLanguage` bytes measured in DI-01) | Single-view JSON well under `1.5 MB` budget cap (validated + auto-compacted) | `di02-metrics.ts`: `editorial` `21,811 B`, `dense` `66,256 B`, `marketing` `38,967 B`, `s02` (250 elems) `626,088 B` |
| Resource consumption | Browser lease held idle through AI synthesis (up to `120 s`); fixed `60 ms` window scroll; separate CDP session only for `platformFonts` | Lease released immediately after capture loop (`RC-21`); 1 shared CDP session (`<= 2.5 s`); `captureMs` local `208–264 ms` on fixtures, `1,655 ms` on 5,200 nodes (CDP disabled) | `handler-ai.integration.test.ts` (`["capture", "lease-release", "ai-chat"]`); `di02-metrics.ts` |
| Provider compatibility | `platformFonts` CDP only; no capability matrix; unverified on remote Browser Run | Capability-gated single CDP session reporting per-domain status; graceful fallback verified with `disableCdp: true` & throwing CDP mock. Remote Cloudflare Browser Run live check **BLOCKED** | `di02-capture.test.ts` (PASS); live remote probe not authorized |

## 2. Detailed measured fixture telemetry (DI-02 local Chromium)

| Fixture | `captureMs` | Elements | `totalBytes` | Regions / Edges | Layouts (Authored Grid) | Candidates | Media Queries | `blendedBgNodes` | `axNodes` | `valid` |
| --- | ---: | ---: | ---: | :---: | :---: | ---: | ---: | ---: | ---: | :---: |
| `editorial` | 222 ms | 6 | 21,811 B | 1 / 5 | 2 (0) | 0 | 0 | 2 | 6 | `true` |
| `dense` | 208 ms | 18 | 66,256 B | 1 / 17 | 5 (1) | 7 | 1 | 6 | 18 | `true` |
| `marketing` | 264 ms | 11 | 38,967 B | 1 / 10 | 2 (0) | 1 | 1 | 3 | 11 | `true` |
| `s02-5200-nodes` (`disableCdp: true`) | 1,655 ms | 250 / 5,000 scanned | 626,088 B | — | — | — | — | 0 | 0 | `true` |

Note: `s02-5200-nodes` intentionally ran with `disableCdp: true` to confirm bounded fallback behavior and compaction (`497` duplicates eliminated).

## 3. DI-01 exit gate checklist for DI-02

| DI-02 Gate (`docs/DI-01-design-quality-evaluation-framework.md` §12) | Status | Evidence |
| --- | :---: | --- |
| S02 (5k+ DOM nodes representative sampling within cap) | `PASS` | `di02-capture.test.ts`, `di02-metrics.ts` |
| S03 (`aria-hidden` decorative icons retained, `idRef` edges, `sr-only` excluded) | `PASS` | `di02-capture.test.ts` |
| S06 (`@media` + authored `grid-template-columns: 1fr 1fr`) | `PASS` | `di02-capture.test.ts` (340+ resets + `@media` + CDP matched rules) |
| S07 (light + dark capture contexts retained + non-positional `comparableStyles`) | `PASS` | `capture-plan.test.ts`, `extraction.integration.test.ts` |
| Open `ShadowRoot` traversal | `PASS` | `di02-capture.test.ts` (`shadowDepth > 0`, `>>>`, `parentId`) |
| Inner-scroll lazy loading + `MutationObserver` | `PASS` | `di02-capture.test.ts` (local HTTP server, `#lazy-card` mounted) |
| Browser lease released before AI synthesis (`RC-21`) | `PASS` | `handler-ai.integration.test.ts` (isolated PG worker loop) |
| Capability-gated CDP fallback (local pass + simulated failure) | `PASS` | `di02-capture.test.ts` (`disableCdp: true` + failing CDP mock) |
| Remote Cloudflare Browser Run CDP parity (`HYP-01`) | `BLOCKED` | No live remote probe authorized in DI-02 |
| `tsc --noEmit`, scoped Biome, production build, client bundle isolation | `PASS` | Exit 0 across all; `CLIENT_ISOLATION_HITS=0` |
| `local-capture.integration.test.ts` full pass | `PARTIAL` | 4/5 pass; pre-existing stale line-168 wording expectation mismatches `HEAD:evidence-page.ts` |

## 4. Documented scope separation

The following quality dimensions remain intentionally unchanged at DI-02 exit and must be evaluated only in their assigned phases:
- **DI-03:** Semantic token naming (`--color-palette-text`), UA-default isolation, `colorjs.io` WCAG/APCA contrast classification, `<label>` role fix, wrapper/pill-invariant variant grouping, `themes` diffs in `DesignLanguage`, `projectDesignLanguage` / `adaptCanonicalDesignLanguage` multi-view parity.
- **DI-04:** Visual capture eligibility (`<img>` gate removal), `imageDetail`, single compact AI synthesis payload, claim validation against `DesignLanguage`, partial-view status honesty.
- **DI-05:** Combined `:root` + `@theme inline` deduplication (`50%` token-line reduction), collapsed CSS examples, `remark-parse`/`remark-gfm` AST validation, `publicProse` fix, `"Tailwind v4 + CSS"` label.
