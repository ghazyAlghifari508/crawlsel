# DI-01 — Design Intelligence Architecture Decision

Date: 2027-01-02. Phase: **DI-01** (architecture decision record; no implementation started).

## 1. Architecture alternatives

Four alternatives were evaluated across the existing Crawlsel boundary (authentication, PostgreSQL queue, worker loop, `guardBrowserContext`, Playwright/Cloudflare Browser Run, FS/R2 storage, billing/credits):

- **Alternative A — Incremental engine improvement:** Keep the current dual pipeline (`buildDesignModel` legacy + `buildScopedLanguage` canonical), patch individual bugs (e.g., `design-visual.ts`, `public-components.ts`, `@theme inline`), and leave payload/classifier/CDP architecture unchanged.
- **Alternative B — Modular design intelligence upgrade (evolving existing `DesignLanguage`):** Preserve 100% of Crawlsel's infrastructure (auth, queue, worker, browser provider, storage, accounting, `DesignLanguage` JSONB column, `DocumentSurface`, TPL-03 parser) while upgrading the 5 internal design-intelligence stages cleanly as cohesive modules with zero new production dependencies and targeted upstream technique adaptations (DevTools CDP, `colorjs.io`, `css-tree`, Style Dictionary naming, Tailwind v4 `@theme inline`, `remark-parse` AST validation).
- **Alternative C — Selective upstream engine integration:** Same as B, plus installing heavy external libraries (e.g., `style-dictionary`, `postcss`, `transformers.js` local VLM, or `crawlee`).
- **Alternative D — External engine replacement:** Replace Crawlsel's capture/extraction pipeline with an external engine (e.g., Firecrawl API/self-hosted microservice or SingleFile engine).

## 2. Evaluation criteria

Evaluated on a justified 1–5 scale (5 = best fit for Crawlsel) across all 13 required dimensions: design quality potential, capture fidelity, semantic capabilities, reliability, implementation effort (5 = lowest effort), maintenance complexity (5 = simplest), provider compatibility, infrastructure cost (5 = lowest cost), resource requirements (5 = leanest), security, license compatibility, migration risk (5 = lowest risk), and regression risk (5 = lowest risk).

## 3. Justified comparison scores

| Criterion | Alt A: Incremental | Alt B: Modular Upgrade | Alt C: Upstream Deps | Alt D: External Replace | Justification |
| --- | :---: | :---: | :---: | :---: | --- |
| Design quality potential | 3 | **5** | 4 | 2 | Alt A keeps dual classifiers & flat legacy payload; Alt D (`Firecrawl`/`SingleFile`) does not produce design-system semantics/anatomy/tokens; Alt B solves all 22 confirmed root causes cleanly. |
| Capture fidelity | 3 | **5** | 5 | 4 | Alt B adapts `DOMSnapshot`, `CSS.getMediaQueries`, open `ShadowRoot`, inner-scroll + `MutationObserver` directly inside guarded Playwright. |
| Semantic capabilities | 2 | **5** | 4 | 1 | Alt B unifies color/border/type/contrast/UA-default/wrapper-invariant component reasoning in one canonical graph. Alt D has no semantic design engine. |
| Reliability | 3 | **5** | 4 | 2 | Alt B removes double payload, releases browser lease early, unifies partial-view honesty, and adds AST MD validation. Alt D adds external network hops/outages. |
| Implementation effort | **5** | 4 | 2 | 1 | Alt B edits existing modules incrementally with zero new deps. Alt C/D add dependency/service integration work. |
| Maintenance complexity | 3 | **5** | 2 | 2 | Alt A retains dual legacy/canonical paths (high long-term debt). Alt C/D add heavy external dependency trees & version drift. |
| Provider compatibility | 4 | **5** | 3 | 2 | Alt B keeps capability-gated CDP fallbacks and `9Router` Responses compatibility; Alt C (`transformers.js`) breaks constrained worker; Alt D assumes extra service hosting. |
| Infrastructure cost | 4 | **5** | 2 | 1 | Alt B *reduces* cost (lease release before AI + compact payload + 0 duplicate token bytes). Alt C/D add compute/GPU/microservice bills. |
| Resource requirements | 4 | **5** | 1 | 2 | Alt C (`transformers.js` ONNX weights, `sharp`, `crawlee`) inflates RAM/disk massively. Alt B adds 0 deps. |
| Security | 4 | **5** | 3 | 2 | Alt B retains `guardBrowserContext`, SSRF policy, owner locks, no LLM tools, no external egress. Alt D sends target URLs/data to an external engine boundary. |
| License compatibility | 5 | **5** | 4 | **1** | Firecrawl & SingleFile are **AGPL-3.0** (strong network copyleft conflict for SaaS). Alt B adapts techniques cleanly using already-installed MIT/Apache-2.0 libs. |
| Migration risk | **5** | 4 | 2 | 1 | Alt B evolves `DesignLanguage` additively while keeping v1/v2 archive readers and TPL-03 intact. |
| Regression risk | 4 | **4** | 2 | 1 | Alt B keeps focused phase gates (DI-02→DI-05) and existing Vitest/PG integration suites; legacy `md-*` tests stay intact until safely retired. |
| **Total (max 65)** | **49** | **62** | **39** | **23** | **Clear winner: Alternative B (Modular Design Intelligence Upgrade).** |

## 4. Recommended architecture

**Select Alternative B — Modular Design Intelligence Upgrade** (evolving Crawlsel's existing `DesignLanguage` canonical contract in-place, adapting verified upstream techniques, **0 new production dependencies**).

Why NOT Alternative A? Patching isolated symptoms leaves dual classifiers (`normalize-color.ts` vs `design-language.ts`), double AI payloads, theme-diff erasure, and `handler.ts` browser lease holding intact — guaranteeing repeated regressions.
Why NOT Alternative C or D? None of the investigated external tools solve *design-system intelligence* (semantic color roles, UA-default filtering, component anatomy/variants, Tailwind v4 `@theme inline` synthesis), while introducing AGPL-3.0 licensing conflicts (`Firecrawl`, `SingleFile`), redundant parsers (`postcss`), unnecessary runtime frameworks (`style-dictionary`, `storybook`, `crawlee`), or prohibitive worker RAM/CPU (`transformers.js`).

## 5. Selected upstream techniques

From `docs/DI-01-open-source-engine-research.md` §10:

- **Reused/expanded existing dependencies (0 installs):**
  - `playwright@1.62.0` — open `ShadowRoot` walk pattern (`collectRoots`), screenshot animation/caret stabilization.
  - `colorjs.io@0.7.1` — `contrastWCAG21`, `contrastAPCA`, `deltaEOK` alongside existing XYZ-D65 identity & `inGamut`.
  - `css-tree@3.2.1` — gradient stop parsing, uniform border/gap shorthand collapsing, `var()` reference-graph parsing.
  - `ai@7.0.37` + `@ai-sdk/openai@4.0.20` — explicit `imageDetail` (`low`/`high`), Responses `text.format`, `rawFinishReason`.
  - `tailwindcss@4.3.5` — `ThemeOptions.INLINE` (`@theme inline` referencing `:root` `--ds-*`) + compiler verification.
  - `unified@11.0.6` + `remark-parse@11.0.0` + `remark-gfm@4.0.1` — AST validation of generated `DESIGN.md`.
- **Adapted techniques (clean-room TS, license-safe):**
  - SingleFile inner-scroll + `MutationObserver` lazy-load backoff (AGPL-3.0 technique only).
  - DevTools `DOMSnapshot.captureSnapshot` (`includeBlendedBackgroundColors`, `includeTextColorOpacities`), `CSS.getMediaQueries`, bounded `CSS.getMatchedStylesForNode`, `Accessibility.getPartialAXTree` (BSD-3-Clause protocol, capability-gated).
  - GrapesJS `CssRule` (`mediaText`/`state`/`selectors`) + ARIA `idRefAttributes` (BSD-3-Clause concept).
  - Penpot sizing intent (`fill`/`fix`/`auto`) & typed grid tracks (MPL-2.0 concept).
  - Crawlee browser-slot release discipline (Apache-2.0 concept).
  - Style Dictionary `original`/transform separation for neutral primitive naming (Apache-2.0 concept).
  - DTCG 2025.10 composite token modeling (W3C spec reference).
  - Storybook variant-axis component documentation structure (MIT concept).
  - Firecrawl bracket-stack truncation & no-placeholder grounding rule (AGPL-3.0 technique only).

## 6. Rejected alternatives

- **Firecrawl / SingleFile engine replacement:** AGPL-3.0 network copyleft; wrong abstraction (HTML/markdown scraping vs design intelligence).
- **`transformers.js` local VLM / captioner:** High RAM/disk/CPU cost; weak UI design-system reasoning.
- **Crawlee / browser fingerprinting:** Duplicates PG queue + `BoundedPool`; fingerprinting prohibited by policy.
- **`postcss`, `style-dictionary`, `storybook` dependencies:** Redundant with installed `css-tree@3.2.1` or authored-input build/docs tools.
- **Separate LLM prompt-injection guard call:** Doubles AI latency/cost; structural exclusion + strict local validation is stronger and cheaper.
- **`remark-stringify` preemptive install:** Unnecessary until deterministic block builder proves insufficient.

## 7. Proposed module boundaries

Preserve `src/features/scrape/` colocation and the 400-line ceiling per file:

- `src/lib/css-safety.ts` — relocate `isValidCssColor` (or a tiny `src/lib/css-color-check.ts`) so `src/lib/` never imports backwards from legacy `utils/design/md-css.ts` (RC-22).
- `src/features/scrape/services/capture/` (DI-02):
  - `navigation.ts` — inner-scroll detection + bounded `MutationObserver` idle backoff.
  - `evidence-page.ts` — open `ShadowRoot` traversal, retain `aria-hidden` icons inside visible controls, collect ARIA `idRef` links, fix `card` detection & `document.fonts` load prioritization.
  - `evidence-declarations.ts` — `CssRule`-style grouping (`mediaText`/`state`), grouped/compound state selectors, expanded prop allowlist, authored `grid-template-columns`, raised bounded rule budget.
  - `cdp-snapshot.ts` (new, focused, ≤200 lines) — capability-gated CDP probe for `DOMSnapshot.captureSnapshot` (blended BG/opacity), `CSS.getMediaQueries`, bounded `CSS.getMatchedStylesForNode` (≤25 nodes), optional `Accessibility.getPartialAXTree`. Zero hard failure when CDP unavailable.
  - `platform-fonts.ts` — fix `(directText.trim() || text.trim())` & expand representative stack coverage.
  - `evidence.ts` — keep `var()` references across all painted properties + non-color token vars (spacing/radius/font).
  - `design-visual.ts` — eligible for all `focus === "complete"` captures (remove 2.5% `<img>` gate), `animations: "disabled"`, `caret: "hide"`.
- `src/features/scrape/services/design/` (DI-02, DI-03, DI-04):
  - `handler.ts` — **release browser lease immediately after capture loop**, before AI synthesis & save!
  - `capture-plan.ts` & `capture-comparison.ts` — non-positional theme diff check, `themes` diffs + `@media` declarations + visibility swaps.
  - `design-language.ts`, `language-styles.ts`, `language-components.ts` — single authoritative semantic classifier (with `colorjs.io` contrast + UA-default isolation), fix `<label>` role, wrapper/pill-invariant variant grouping, `sharedRoot` paints/type/shape, `css-tree` shorthand & gradient stop helpers.
  - `synthesis-payload.ts`, `synthesis-contract.ts`, `synthesis-claims.ts`, `synthesis-values.ts`, `synthesis.ts`, `synthesis-run.ts`, `generate.ts` — **single compact contextual payload**, optional/consolidated prose, `DesignLanguage`-backed claim checks, per-item retention across prose lists, consistent partial-view policy, compact repair prompt, capability downgrade separate from repair attempts.
- `src/features/scrape/utils/design/` (DI-03, DI-05):
  - `implementation-tokens.ts` — neutral primitive names (`--ds-palette-*`), contextual semantic aliases, `:root` + `@theme inline` combined serializer, complete motion & collapsed border shorthands.
  - `public-document.ts`, `public-foundations.ts`, `public-components.ts`, `public-markdown.ts` — AST validator (`remark-parse` + `remark-gfm`), unique part names in state rows, collapsed CSS examples referencing typography tokens, eliminate word-based sentence deletion & `#` escaping bugs, non-redundant `Visual Identity` & `Design Guidelines`.
  - `language-tokens.ts` — faithful canonical projection (preserve `inSrgbGamut`, `sharedCharacteristics`, 4-side borders, remove legacy `"Measured spacing"` / confidence badges).
  - `md-*` legacy modules — retain read-only archive compat (`designModelFromEvidence`) without adding new dependencies on them.
- `src/features/templates/services/design-canonical-adapter.ts` (DI-03/05) — multi-view awareness + neutral primitive names + separated global vs component spacing.
- `src/lib/ai/client.ts` (DI-04) — add optional `imageDetail?: "low" | "high" | "auto"` on `file` image parts.

## 8. Proposed data flow

```text
Request (validated designSettings; default codeReference: "both" = "Tailwind v4 + CSS")
  │
  ▼
Queue -> Worker -> acquireBrowser()
  │
  ▼
Bounded Multi-View Capture (1..4 views; inner-scroll + Shadow DOM + aria-hidden icons + idRefs)
  ├── Standard Playwright DOM/CSSOM/fonts + eligible viewport JPEG (<=150 KB, ephemeral)
  └── Optional capability-gated CDP (DOMSnapshot blended BG, CSS.getMediaQueries, platformFonts, AX)
  │
  ▼
releaseBrowser()  <── Lease freed BEFORE AI synthesis!
  │
  ▼
Unified Deterministic Analysis -> Canonical DesignLanguage (additive v1 -> v2 schema)
  ├── Neutral primitives + contrast-backed semantic aliases + UA-default separation
  ├── Composite typography + case-insensitive font match + numeric weight sort
  ├── Spacing (scale vs component) + css-tree collapsed borders/gaps/gradients + radius geometry
  ├── Wrapper/pill-invariant Component Families (anatomy, shared root, variant axes, states)
  ├── Layouts (authored tracks, sizing intent) + Motion + Media + Responsive + Theme diffs
  │
  ▼
Optional Focused Multimodal AI Synthesis (single contextual payload <=60k chars, imageDetail: "low"/"high")
  ├── Zod + DesignLanguage-grounded semantic validation + per-item safe retention
  ├── Bounded repair (compact feedback) + honest consistent partial/unavailable contract
  │
  ▼
Deterministic Public Composer & AST Validator (remark-parse + remark-gfm + css-tree + Tailwind v4 rules)
  ├── Single canonical token registry -> :root (--ds-*) + @theme inline (--*: var(--ds-*))
  ├── Adaptive non-redundant DESIGN.md (zero operational leakage, zero default bloat)
  │
  ▼
Atomic Versioned Persistence (scrape_documents: design_md + design_language JSONB <=2 MB)
  ├── DocumentSurface (rendered, source, copy, download, agent prompt — identical bytes)
  ├── DesignTokensView (faithful canonical projection, 4-side borders, gamut flags)
  └── TPL-03 adaptCanonicalDesignLanguage (multi-view safe, zero reparse/AI)
```

## 9. Existing infrastructure preservation

100% preserved without replacement or migration away:
- Better Auth & `ADMIN_EMAILS` authorization
- TanStack Start SSR, React 19, `DocumentSurface`, Result Tabs, `DesignEnrichmentNotice`
- PostgreSQL / Drizzle ORM schema (`scrapes`, `scrape_documents`, `template_artifacts`, credit ledger)
- PostgreSQL durable queue, fenced leases, `BoundedPool` worker loop, `enrichment-claim.ts`
- `guardBrowserContext` Node-transport SSRF & byte/request enforcement
- `LocalChromiumProvider` & `CloudflareBrowserProvider`
- Private FS / R2 artifact storage & `TPL-03` original-byte Markdown ingestion / publication gates

## 10. Canonical representation strategy

Evolve `DesignLanguage` (`src/features/scrape/types/design-language.ts`) via a **backward-compatible additive upgrade (schema union `version: 1 | 2` or strictly optional additive fields in `v1` first — final version bump chosen in DI-02/03)**:
- **Keep v1 JSONB records readable forever** (zero destructive backfill or regeneration).
- Add: `themes` diff array (alongside `responsive`), `mediaQueries` (declared `@media` conditions), `paintRelationships` contrast ratio (`wcag`, `apca`, `blendedBackground`), `paints` `origin` (`"authored" | "ua-default" | "unknown"`), `layouts` `authoredGridColumns` / `sizing`, `components` `sharedRoot` (covering `styles` + `paints` + `typography` + `shape`) and `variantAxes` / semantic wrapper normalization, `motion` `keyframes` / `reducedMotion` flags, and `visual` summary notes.
- Internal provenance (`VisualEvidence` v2, sample counts, CDP capability flags, AI failure causes) stays **strictly outside** `DesignLanguage` and public `DESIGN.md`.

## 11. Provider compatibility

- **Browser providers:** All core capture improvements run via standard Playwright (`local` and `cloudflare`). CDP features sit inside `cdp-snapshot.ts` with a per-command try/catch + short timeout (e.g., 1.5–3s total) and emit internal capability flags without failing the capture.
- **AI provider (9Router):** Single Responses API path retained; local Zod + `DesignLanguage`-grounded semantic checks remain mandatory because upstream identity behind `SCRAPE_AI_MODEL` can vary. `imageDetail` travels via standard AI SDK `providerOptions.openai.imageDetail` and degrades gracefully if ignored or rejected (`unsupported-input` retries text-only).

## 12. Resource implications

| Change | Expected Resource Effect vs Current Baseline |
| --- | --- |
| Release browser lease before AI synthesis (RC-21) | **Substantial savings** in remote Browser Run session duration (removes up to 120s idle hold per job) |
| Remove double legacy+contextual AI payload (RC-14) | **Reduces input tokens** significantly on dense pages (FIX-12 saw 8.8k → 39.4k chars when both were sent!) |
| `:root` + `@theme inline` combined tokens (RC-18) | **Reduces `DESIGN.md` token-block declarations by 50%** (measured on all 4 FIX-13 artifacts) |
| Eligible viewport JPEG w/ `imageDetail: "low"` (RC-13) | +1 ephemeral ≤150 KB image per eligible AI call when vision enabled (0 persistent disk/R2 growth) |
| `DOMSnapshot.captureSnapshot` + `CSS.getMediaQueries` | Neutral-to-lower capture time locally (1 bulk RPC); transient memory discarded after normalization; verify on remote Browser Run |
| 0 new production dependencies | Zero install/bundle/security-surface expansion |

## 13. Migration considerations

- **No database migration required** if additive fields fit inside existing `scrape_documents.design_language` JSONB column (2 MB cap already enforced).
- Legacy v1 `VisualEvidence` and v2 `DESIGN.md` archives stay readable via `designModelFromEvidence` (`md-inspector.ts`).
- `DesignLanguage` v1 rows persisted by FIX-12/13 remain valid under the union reader (`designLanguageSchema`) without rewriting immutable document rows.
- `PUBLIC_DESIGN_DOCUMENT_VERSION` increments (e.g., `3 → 4`) only if validation rules in `saveScrapeDocument` change strictly enough to reject historical v3 documents on re-check; existing persisted v3 rows remain immutable and untouched.

## 14. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
| --- | :---: | :---: | --- |
| Cloudflare Browser Run lacks experimental CDP (`DOMSnapshot` blended BG / `AXTree`) | Medium | Medium | Capability-gated `cdp-snapshot.ts` with short timeout & clean `page.evaluate` fallback; never fail capture |
| Raising `evidence-declarations.ts` rule cap slows down huge stylesheets | Medium | Low | Hard time budget (e.g., 500–750ms) + skip irrelevant rules + prefer `CSS.getMediaQueries` |
| Removing `<img>` gate sends screenshots on long text pages unnecessarily | Low | Low | Gate on `SCRAPE_AI_VISION_ENABLED` + `focus === "complete"` + `imageDetail: "low"` + ≤150 KB JPEG cap |
| Switching combined output to `@theme inline` surprises users copying only 2nd snippet | Low | Low | Emit **one** unified fenced CSS block (`:root` followed immediately by `@theme inline`) under `### Tailwind v4 + CSS` so users copy both together! |
| Removing word-based `publicProse` filter lets subtle operational phrase slip through | Medium | Medium | Rely on explicit narrow operational-metadata regex + structural schema separation + prompt contract + AST validator + targeted regression tests |
| Legacy `md-*` tests break while unifying normalizers | Low | Low | Keep `md-inspector.ts` / `md-render*.ts` isolated for archive compatibility during DI-02–DI-05; delete dead paths only after migration verification |

## 15. Final architecture decision

**Adopt Alternative B — Modular Design Intelligence Upgrade** evolving Crawlsel's existing `DesignLanguage` canonical contract in-place across **DI-02 → DI-03 → DI-04 → DI-05**, with **zero new production dependencies**, preserving all existing Crawlsel infrastructure and security boundaries, and releasing browser leases before AI synthesis.

Engine replacement is **not** necessary and is **rejected** on technical, security, cost, and AGPL-3.0 licensing grounds.
