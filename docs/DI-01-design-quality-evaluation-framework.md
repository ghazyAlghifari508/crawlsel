# DI-01 — Design Quality Evaluation Framework

Date: 2027-01-02. Phase: **DI-01** (framework specification only; no baseline quality scores are fabricated and no implementation improvements are claimed).

## 1. Evaluation dimensions

The DI-01 proposed weights sum to 100% and match Crawlsel's core product goal (an actionable, trustworthy, implementation-ready `DESIGN.md`, not an inventory dump). Weights are retained as proposed, with explicit justification for why **Semantic design intelligence (20%)**, **Capture fidelity (15%)**, **Component intelligence (15%)**, and **Documentation usefulness (15%)** anchor 65% of total quality:

| Dimension | Weight | Rationale |
| --- | ---: | --- |
| Capture fidelity | 15% | Garbage-in guarantees garbage-out; missing shadows, icons, media queries, or blended backdrops break every downstream layer. |
| Structural understanding | 10% | Parent-child anatomy, ARIA `idRef` links, and layout hierarchy turn CSS bags into UI structures. |
| Semantic design intelligence | 20% | Core value gap: distinguishing primitive vs semantic roles, UA defaults vs intentional design, contrast-backed hierarchy, and spacing scales. |
| Visual understanding | 10% | Grounds art direction, composition, whitespace, and color balance beyond CSS numbers — bounded when provider vision is unavailable. |
| Component intelligence | 15% | Developers and coding agents implement *components* (anatomy, variants, states), not isolated CSS property lists. |
| Implementation token consistency | 10% | Every token in prose, components, Design Tokens UI, CSS `:root`, and Tailwind v4 `@theme inline` must agree identically with zero duplication. |
| Documentation usefulness | 15% | Adaptive length, zero diagnostic leakage, zero default bloat, clear adaptation rules, and directly usable code references. |
| Synthesis reliability | 5% | Weighted lower than content quality because deterministic extraction keeps output usable on provider failure, *provided* failure handling is honest, bounded, and preserves valid results. |

**Total:** 100%.

## 2. Scoring methodology

Each dimension is evaluated independently against observable, deterministic or structured-review criteria — **never** by subjective "looks good" ratings or stochastic wording comparisons.

**Per-criterion status (used before assigning any dimension score):**
- `PASS` — criterion fully satisfied with reproducible evidence (automated check, fixture oracle, or structured artifact inspection).
- `PARTIAL` — works on simple cases or subset of evidence, with documented confirmed gap.
- `FAIL` — deterministic violation or confirmed defect on a representative scenario.
- `BLOCKED` — requires unavailable external capability (e.g., remote Browser Run CDP or live vision-capable model budget).
- `N/A` — criterion does not apply to the scenario (e.g., Motion on a static editorial page).

**Dimension scoring scale (0–4 per dimension, normalized to weighted percentage ONLY when all applicable non-blocked criteria are evaluated):**
- **4 (Complete):** 100% of applicable criteria `PASS`; zero confirmed High/Medium regressions.
- **3 (Strong):** ≥80% applicable criteria `PASS`; remaining are minor `PARTIAL` with zero `FAIL`.
- **2 (Functional with gaps):** Core contract holds, but 1–2 material `PARTIAL`/`FAIL` gaps degrade reproduction or adaptation.
- **1 (Weak):** Major architectural loss or frequent fabrication/duplication; requires rework before release.
- **0 (Broken / Absent):** Capability missing, silently discarded, or violates safety/integrity invariants.

**Hard fail gates (override weighted score):** Regardless of weighted average, an artifact/phase **cannot pass** if it exhibits:
1. Fabricated CSS values, colors, fonts, breakpoints, or unmeasured interaction states presented as source facts.
2. Public leakage of internal metadata (capture timestamps, schema version footer, provider diagnostics, validation messages, confidence labels, raw DOM IDs).
3. Broken CSS syntax, unresolved `var(--*)` references, duplicate custom property declarations in the same scope, or Tailwind v4 compilation failure.
4. Security regression (SSRF bypass, prompt-injection execution, unescaped HTML/script in Markdown or previews, cross-tenant leakage).
5. Unhonest job status (presenting a failed/degraded capture as fully enriched, or silently discarding valid artifacts on retry failure).

**Rules against invalid scoring:**
- Do **not** invent baseline numerical scores in DI-01. Where DI-01 has evidence, record exact observable counts/statuses (`PASS` / `PARTIAL` / `FAIL` / `BLOCKED`).
- When a provider-dependent check is `BLOCKED`, mark the dimension `BLOCKED` (partial evidence noted) rather than scoring it `0` or `4`.
- Separate **deterministic engine quality** (AI disabled) from **AI-enriched quality** (AI enabled on identical evidence) so pipeline bugs are never conflated with model bugs.

## 3. Available baseline evidence (NO invented scores)

No numerical baseline score is assigned in DI-01. The following **measured, verified baseline facts** exist from `docs/evaluations/fix-13/*.DESIGN.md` and direct source inspection (2027-01-02):

| Artifact | Bytes | Lines | H2 Sections | CSS Blocks | Total `--*` Decls | Unique `--*` Decls | Verbatim Dup Decls | `: normal` / `: none` Decls | Exploded Border Longhands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `editorial.DESIGN.md` | 4,660 | 145 | 8 | 2 | 66 | 33 | **33 (50.0%)** | 28 | 0 |
| `dense.DESIGN.md` | 22,272 | 563 | 12 | 5 | 130 | 65 | **65 (50.0%)** | 82 | 24 |
| `marketing.DESIGN.md` | 10,288 | 270 | 14 | 3 | 78 | 39 | **39 (50.0%)** | 40 | 0 |
| `marketing-ai.DESIGN.md` | 12,767 | 282 | 13 | 3 | 78 | 39 | **39 (50.0%)** | 40 | 0 |

Additional verified baseline observations (from `docs/FIX-02`, `FIX-08`, `FIX-11`, `FIX-12`, `FIX-13`, `TPL-03`, and direct source reads):
- `dense.DESIGN.md`: contains `--color-palette-text: #24364a` leaked primitive naming, `--color-text-2` / `--color-text-3` / `--color-surface-2` / `--color-border-2`, UA `<input>` defaults (`#000000`, `#767676`) and UA `<button>` `13.3333px`, duplicate hover rows (`Control | hover` ×3), `999px` vs `9999px` split into `Variant 1` & `Variant 2` solely due to `<span>` wrapper, `gap: 7px; row-gap: 7px; column-gap: 7px;`, and missing `@media (max-width: 600px)` declaration even though `dense` fixture declares it.
- `marketing-ai.DESIGN.md`: 3 redundant paragraphs in `Visual Identity`, 15 bullets in `Design Guidelines` repeating canvas/gap/gradient/row layout rules, no `Responsive Design` section (single-view AI probe), `publicProse` silently strips entire sentences containing words like `observed`/`measured`/`evidence`/`confidence`/`verification`.
- `editorial.DESIGN.md`: omits `Component Specifications`, `Iconography`, `Motion & Interaction`, and `Responsive Design` cleanly (adaptive sectioning works!).
- Remote Browser Run CDP parity, real-world multi-category website generalization (beyond 3 synthetic fixtures + historical FIX-08 local DB rows), and independent full-app adaptation review (FIX-11 C5) remain **unverified / BLOCKED** for live scoring.

## 4. Representative evaluation scenarios

Controlled synthetic fixtures (offline, zero external assets) + legacy/error fixtures to exercise generalized behavior without hardcoding site-specific rules:

| ID | Scenario | Key Invariant Tested | Current Fixture Status |
| --- | --- | --- | --- |
| S01 | Minimal website (editorial) | Compact adaptive doc, zero empty sections, reading width, italic caption role, serif/sans pairing | Exists (`designIntelligenceFixtures.editorial`) |
| S02 | Content-heavy page (>5k DOM nodes) | Representative sampling keeps lower-page regions, headings, footer, rare controls within scan/element caps | Gap — add 5k+ fixture in DI-02 |
| S03 | Complex component system (dense app) | Cards, tabs (`aria-selected`), inputs, tables, `aria-hidden` icons, nested surfaces, UA-default exclusion | Exists (`dense`), extend with `aria-hidden="true"` icon & `<label for>` |
| S04 | Multiple typography families & variable fonts | Case-insensitive `document.fonts` matching, composite styles, rendered platform fonts, generated-ID handling (`__Inter_xyz` / `interDigits`) | Gap — add multi-stack + hashed-alias fixture in DI-02/03 |
| S05 | Modern CSS colors & translucency | `oklab`, `oklch`, `lab`, `lch`, `display-p3`, alpha compositing over opaque & gradient ancestors, WCAG/APCA contrast, `deltaEOK` near-duplicates | Partial (unit tests in `normalize.test.ts`; add gradient backdrop fixture) |
| S06 | Responsive layouts & declared `@media` | Authored `grid-template-columns` (`1fr 1fr`), `@media` rule capture, moved/hidden elements across desktop & mobile | Partial (`dense`/`marketing` declare `@media (max-width: 600px)`) |
| S07 | Theme variations (light + dark) | `theme: "both"` preserves *both* theme diffs in `DesignLanguage`, separates light/dark tokens cleanly, never claims unverified theme | Gap — add CSS `@media (prefers-color-scheme: dark)` fixture in DI-02/03 |
| S08 | Repeated components & wrapper invariance | Identical `<button><span>Text</span></button>` vs `<button>Text</button>` and `999px` vs `9999px` pills collapse cleanly | Exposed by `dense` fixture (currently fails) |
| S09 | Motion-rich designs | CSS transitions, `@keyframes` / `animation-name`, easing, transform, reduced-motion recommendation, no fake playback claims | Partial (unit tests in `public-document.test.ts`) |
| S10 | Sparse visual evidence (pure CSS / typography-led, no `<img>`) | Viewport screenshot still eligible for AI visual analysis (no 2.5% `<img>` gate) | Gap — currently blocked by `design-visual.ts` |
| S11 | Large evidence payloads | Zero double-serialization (`contextual` + legacy), priority trimming keeps key components/colors/layouts, ≤60k char budget | Gap — add budget-stress test in DI-04 |
| S12 | Invalid / truncated AI output & prompt injection | Bracket-stack truncation vs repairable JSON, single-item rejection without discarding valid sections, hostile page strings neutralized | Exists partially (`synthesis.test.ts`, `fix11-audit.test.ts`) |
| S13 | Provider failure & retry recovery | 429/5xx/auth/timeout/`unsupported-output`/`unsupported-input` distinct causes, browser lease released before AI, previous valid artifact preserved, zero duplicate billing | Exists partially (`handler-ai.integration.test.ts`, `enrichment-retry.integration.test.ts`) |
| S14 | Legacy design artifacts & TPL-03 canonical ingest | v1 evidence + v2 Markdown still readable; v3 canonical paired model intact; multi-view `adaptCanonicalDesignLanguage` handling | Exists (`md-inspector.test.ts`, `design-ingestion.integration.test.ts`) |

## 5. Semantic quality criteria (20%)

- **Observable criteria:** Primitive palette tokens carry role-neutral names (never `--color-palette-text`). Semantic aliases support multiple roles pointing to one primitive (e.g., ink, border, action fill) with defensible context + contrast evidence. UA defaults (`#000000` unstyled text, `#767676` inset `<input>` border, `13.3333px` unstyled `<button>` font) are separated or excluded from intentional design tokens unless explicitly authored. `<label>` for form inputs is never labeled `action-label`. Typography roles preserve complete composites (stack, size, weight, line-height, tracking, style, transform, features) and sort weights numerically (`400` < `700` < `1000`). Case-insensitive font matching works across `document.fonts`. Spacing scale distinguishes global rhythm from component padding/margin/max-width without forcing 4px/8px bases.
- **Required evidence:** Fixture input CSS/DOM, `DesignLanguage` JSON output, contrast calculation results, unit assertions.
- **Failure conditions:** Single color collapsed to one role; UA default emitted as brand/design token; numeric-suffixed semantic aliases (`--color-text-2`, `--color-surface-2`) where distinct roles exist; `<label>` tagged `action-label`; `1px` or negative margin promoted to global spacing scale.
- **Evaluation method:** Automated deterministic assertions on S01, S03, S04, S05, S07, S08.

## 6. Visual quality criteria (10%)

- **Observable criteria:** Clearly distinguishes 4 states: (1) screenshot captured, (2) screenshot sent in provider request (`input_image` + explicit `imageDetail`), (3) screenshot parsed/understood by model (`artDirection` or visual hierarchy observations grounded in pixels), (4) integrated into canonical `DesignLanguage` & `DESIGN.md`. Pages without `<img>`/`<figure>` ≥ 2.5% (typography-led, pure CSS heroes, dashboards) are eligible for bounded viewport visual capture. Visual prose never claims exact hex/px values derived purely from pixels. When vision is disabled/unsupported, visual prose is omitted cleanly without failing structural extraction.
- **Required evidence:** Capture telemetry (`visualBytes`, `eligibleReason`), sanitized request shape check (`image` part + `imageDetail`), validated `artDirection`/visual fields.
- **Failure conditions:** Silent discard of screenshot on CSS-only/dashboard pages; claiming visual art direction when no image was sent; sending full-page multi-MB images unconditionally.
- **Evaluation method:** Automated capture eligibility tests (S10) + mocked transport shape test + **gated live multimodal probe** (marked `BLOCKED` without approved provider run).

## 7. Component quality criteria (15%)

- **Observable criteria:** Recognizes semantic families independent of framework class names (button/link action, card, tab/tab-list, input/select/label, dialog, menu, table, nav, media, list). Preserves `aria-hidden="true"` decorative icons inside interactive controls. Links `<label for>` ↔ `<input>` and `aria-controls` tab ↔ panel. Preserves parent-child part anatomy with sizing intent (`fill`/`fix`/`auto` where determinable) and aligned dimensions. Groups equivalent rounded shapes (`999px` vs `9999px` pills) and trivial inline text wrappers (`<span>Open</span>` vs `Close`) into one variant unless styling truly differs. State tables map exact part identifiers (never duplicate `Control` rows) and distinguish `aria-*` attributes, CSS `:hover`/`:focus`/`:active`/`:disabled` declarations, and target recommendations.
- **Required evidence:** `DesignLanguage.components` tree + rendered `Component Specifications` section + independent target-markup CSS check (`fix13-evaluation.ts`).
- **Failure conditions:** Duplicate variants from wrapper `<span>` or `999px`/`9999px`; dropped `aria-hidden` button icons; duplicate unlabeled state rows; `<button role="tab">` misclassified as CTA.
- **Evaluation method:** Automated assertions on S03, S06, S08, S09 + independent component markup application test.

## 8. Document quality criteria (15%)

- **Observable criteria:** Adaptive sectioning emits only sections supported by canonical data (no empty headings or placeholder tokens). `Visual Identity` uses concise, non-redundant prose (no 3-paragraph self-repetition). `Design Guidelines` deduplicates overlapping deterministic/AI/component-pattern rules. `publicProse` never silently truncates valid design sentences containing common English words (`observed`, `measured`, `confidence`, `evidence`, `verification`) — instead, operational metadata is structurally excluded at the schema/prompt boundary and verified cleanly. Zero leakage of capture timestamps, schema versions, provider diagnostics, confidence badges, raw DOM node IDs, or limitation dumps in public output. CSS examples collapse uniform 4-side borders into `border:` shorthand, drop redundant `row-gap`/`column-gap` when equal to `gap`, drop browser-default `normal`/`none` lines, and reference `--ds-*`/semantic typography tokens.
- **Required evidence:** `unified` + `remark-parse` + `remark-gfm` AST validation + duplication/default-declaration counters + operational-leak regex/AST audit + exact-byte equality across `DocumentSurface` rendered, source, copy, download, and `buildDesignAgentPrompt`.
- **Failure conditions:** Duplicated token blocks; >10% redundant `: normal`/`: none` defaults in CSS examples; exploded 12-line uniform borders; truncated/broken sentences; operational leakage; contradictory prose vs token values.
- **Evaluation method:** Automated checks on S01, S03, S06, S09, S14 + structured rubric review of generated Markdown samples.

## 9. Token consistency criteria (10%)

- **Observable criteria:** Single canonical `DesignLanguage` drives `DESIGN.md`, CSS `:root`, Tailwind v4 `@theme inline`, Design Tokens UI, and `adaptCanonicalDesignLanguage` (TPL-03). Combined `"both"` (**Tailwind v4 + CSS**) format defines resolved values once in `:root { --ds-*: ...; }` and references them via `@theme inline { --*: var(--ds-*); }` — **0 duplicate raw values**. Standalone `"css"` and `"tailwind-v4"` options stay self-contained and valid without changing underlying design analysis or re-calling AI. Tailwind v4 `compile()` succeeds cleanly with zero unresolved `var()` references and zero duplicate declarations. Default `codeReference` label/value agrees consistently across composer UI, `parameter-spec.ts`, `request.ts`, `worker`, `public-document.ts`, and reset-to-defaults.
- **Required evidence:** `css-tree` parse check + `tailwindcss@4.3.5` `compile()` + token-equality comparison across canonical model, `DESIGN.md` CSS blocks, `projectDesignLanguage`, and `TemplateDesignDataV2` (including multi-view preservation!).
- **Failure conditions:** Verbatim value duplication in combined output; Tailwind compile error; Design Tokens UI dropping gamut badges (`inSrgbGamut`) or border sides (right/bottom/left) present in `DesignLanguage`; `adaptCanonicalDesignLanguage` silently dropping views 2–4.
- **Evaluation method:** Automated deterministic assertions across S01, S03, S05, S06, S07, S14.

## 10. Reliability criteria (5%)

- **Observable criteria:** Zero double-serialization in AI payload (single compact contextual payload under 60k chars). Distinct failure classifications (`truncated`, `invalid_json`, `schema`, `unknown_reference`, `unknown_value`, `unsupported_claim`, `invalid_document`, `provider`, `authentication`, `rate_limited`, `unsupported_output`, `unsupported_input`, `timeout`, `cancelled`, `empty`, `unconfigured`). Bracket-stack truncation never triggers pointless repair. Single invalid optional item/bullet does not discard an otherwise valid synthesis (`retainSupportedInterpretations` covers `componentPatterns`/`layoutPrinciples`/`implementationGuidance` safely where independent). Partial-view failure never mixes AI prose into a document labeled `unavailable` without honest consistent state. Browser lease is released before running AI synthesis. Fenced retries preserve previous valid documents and never duplicate credit accounting.
- **Required evidence:** Deterministic unit + isolated PostgreSQL integration tests (S11, S12, S13) + `ai` client mock tests.
- **Failure conditions:** Misclassified failure cause; retry overwriting a valid artifact on failure; partial AI prose silently leaking under `unavailable` status; browser lease held idle during LLM wait; unbounded retry or payload overflow.
- **Evaluation method:** Automated tests in `services/design/*.test.ts` + `handler-ai.integration.test.ts` + `enrichment-retry.integration.test.ts`.

## 11. Resource efficiency criteria

Measure and compare (before vs after, never guess production p95 from local runs):
- Capture wall time per view (local Chromium fixture; remote Browser Run tracked separately when verified).
- Browser lease duration (target: exclude AI synthesis wait time!).
- Raw evidence JSON bytes, canonical `DesignLanguage` JSON bytes (≤2 MB hard DB limit), AI payload chars (≤60,000 hard cap), and `DESIGN.md` bytes (≤2 MB hard limit).
- AI input/output/reasoning token counts & request count (≤2 attempts/view; explicit `imageDetail` recorded).
- Screenshot buffer bytes (≤150 KB, ephemeral, zero persistent storage growth).
- Worker concurrency (`SCRAPE_WORKER_CONCURRENCY=1` default preserved), peak heap/RSS snapshot, zero new production dependencies.

## 12. Acceptance requirements for subsequent implementation phases

| Phase | Mandatory Exit Gates (must be `PASS`, zero hard-fail violations) |
| --- | --- |
| **DI-02** (Capture & Structural) | S02 (5k+ nodes), S03 (`aria-hidden` icons + `idRef`), S06 (`@media` + authored `grid-template-columns`), S07 (light+dark retained), open `ShadowRoot` test, inner-scroll lazy test, browser lease released before AI, capability-gated CDP fallback test (local pass + graceful CDP-failure fallback; remote Browser Run marked `BLOCKED` if unprobed). `tsc`, scoped Biome, build, relevant integration tests PASS. |
| **DI-03** (Semantic & Token Normalization) | S01, S03, S04, S05, S07, S08 PASS. Role-neutral primitive names, contrast-backed semantic roles (`contrastWCAG21`/`contrastAPCA`), UA-default separation, `<label>` != `action-label`, wrapper/pill-invariant variant grouping, single shared color/border/radius pipeline (no `color-tokens.ts` vs `design-language.ts` drift), `css-tree` shorthand/gradient/custom-prop support, multi-view `projectDesignLanguage` + `adaptCanonicalDesignLanguage` alignment. |
| **DI-04** (Visual & AI Reliability) | S10 (non-`<img>` viewport screenshot eligibility), S11 (single compact contextual payload, zero legacy duplication), S12 (optional-item/prose retention + bracket-stack truncation + prompt-injection test), S13 (distinct failure causes + consistent partial-view contract + retry/fencing tests). Explicit `imageDetail` wired in `client.ts`. Live provider probe executed if credentials/budget approved; otherwise explicitly marked `BLOCKED`. |
| **DI-05** (Document Generation) | S01, S03, S06, S09, S14 PASS. Combined `"both"` (**Tailwind v4 + CSS**) uses `:root { --ds-*: ...; }` + `@theme inline { --*: var(--ds-*); }` with **0 duplicate raw values**; standalone `"css"` and `"tailwind-v4"` valid; `tailwindcss@4.3.5` `compile()` passes; `remark-parse`/`remark-gfm` AST validation passes; zero default bloat / exploded border longhands / `Control` dup state rows / `publicProse` mid-paragraph word deletion; default label `"Tailwind v4 + CSS"` consistent across UI/schema/worker/docs; byte-identical delivery across `DocumentSurface`, copy, download, and agent prompt. |
