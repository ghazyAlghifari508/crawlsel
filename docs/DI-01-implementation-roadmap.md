# DI-01 — Implementation Roadmap (DI-02 through DI-05)

Date: 2027-01-02. Phase: **DI-01** (planning deliverable only; **do not begin DI-02** in this session).

No additional roadmap phases are introduced. All 22 confirmed root causes (`RC-01`–`RC-22` from `docs/DI-01-design-engine-root-cause-audit.md`) map cleanly onto the four established implementation phases below.

## 1. Confirmed findings mapped to DI-02 through DI-05

| Phase | Root Causes Owned | Primary Objective |
| --- | --- | --- |
| **DI-02** — Capture & Structural Analysis Upgrade | `RC-01`, `RC-02`, `RC-03`, `RC-04`, `RC-05`, `RC-21`, partial `RC-09` (capture side) | Complete, reliable, provider-compatible structural capture & early browser-lease release |
| **DI-03** — Semantic Intelligence & Token Normalization | `RC-06`, `RC-07`, `RC-08`, `RC-09` (model/theme side), `RC-10`, `RC-11`, `RC-12`, partial `RC-22` (`language-tokens.ts`, `design-canonical-adapter.ts`, `lib/css-safety.ts`) | Single authoritative canonical `DesignLanguage` with contrast-backed roles, UA-default separation, clean primitive naming, and wrapper/pill-invariant components |
| **DI-04** — Visual Intelligence & AI Reliability | `RC-13`, `RC-14`, `RC-15`, `RC-16`, `RC-17` | Always-eligible bounded visual capture, `imageDetail`, single compact contextual payload, `DesignLanguage`-backed claim validation, honest partial/retry contract |
| **DI-05** — DESIGN.md Quality & Document Generation | `RC-18`, `RC-19`, `RC-20`, remaining `RC-22` (Tokens UI borders/gamut/confidence, label `"Tailwind v4 + CSS"`) | Unified non-duplicated `:root` + `@theme inline` tokens, collapsed CSS examples, AST validation, clean prose, zero default bloat, byte-identical delivery |

## 2. Required implementation scope & 3. Relevant source locations

### DI-02 — Capture & Structural Analysis Upgrade

- **Scope:**
  1. Release browser lease immediately after the `capturePage` loop in `handler.ts` (before AI synthesis & save), ensuring cancellation/cleanup still runs safely (`RC-21`).
  2. Retain visually painted `aria-hidden="true"` SVGs/icons inside visible interactive controls; fix `card` boundary check (all 4 borders, asymmetric padding, modern transparent color check, asymmetric `borderRadius`); collect ARIA `idRef` attributes (`for`, `aria-controls`, `aria-labelledby`, `aria-describedby`); traverse open `ShadowRoot` trees; prioritize `loaded` entries in `document.fonts`; expand style dedup key in `evidence-page.ts` (`RC-01`, `RC-03`, `RC-05`).
  3. Adapt inner scrollable container detection + bounded `MutationObserver` idle backoff in `navigation.ts` (`RC-03`).
  4. Expand `keepPaintVariables` in `evidence.ts` to all painted properties (`border-*-color`, `fill`, `stroke`, `outline-color`) and evaluate bounded non-color custom-property capture (`RC-04`).
  5. Upgrade `evidence-declarations.ts` with `CssRule`-like entries (`mediaText`, `state`), grouped/compound selector handling (`.btn:hover > span`, `[aria-selected="true"]`, comma-separated rules), expanded property allowlist (`border-*`, `font-*`, `animation`, `margin`, `z-index`), and authored `grid-template-columns` capture (`RC-02`).
  6. Add capability-gated `cdp-snapshot.ts` probing `DOMSnapshot.captureSnapshot` (`includeBlendedBackgroundColors`, `includeTextColorOpacities`, `includeDOMRects`), `CSS.getMediaQueries`, bounded `CSS.getMatchedStylesForNode` (≤25 representative nodes), and optional `Accessibility.getPartialAXTree`, with clean fallback to `page.evaluate` (`RC-02`, `RC-08` prep).
  7. Fix `platform-fonts.ts` `(directText.trim() || text.trim())` bug and review representative stack cap (`RC-05`).
  8. Capture non-positional `comparableStyles` in `capture-plan.ts` and extend `capture-comparison.ts` with all 4 border sides + visibility/position/opacity (`RC-09` capture side).
- **Primary source files:** `services/design/handler.ts`, `services/capture/{navigation,evidence,evidence-page,evidence-declarations,platform-fonts,session}.ts`, new `services/capture/cdp-snapshot.ts`, `types/design-evidence.ts`, `services/design/{capture-plan,capture-comparison}.ts`.
- **Note:** Evaluate `CSS.forcePseudoState` only on controlled local fixtures; keep disabled on external pages unless proven side-effect-free.

### DI-03 — Semantic Intelligence & Token Normalization

- **Scope:**
  1. Unify color/border/surface extraction across all 4 sides and SVG `fill`/`stroke` so legacy `color-tokens.ts`/`normalize-surface.ts` never diverge from `design-language.ts` (`RC-07`). Relocate `isValidCssColor` out of legacy `md-css.ts` into `src/lib/` (`RC-22`).
  2. Integrate `colorjs.io` `contrastWCAG21`, `contrastAPCA`, and `deltaEOK` (no new dependency!) into `paintRelationships` using blended backgrounds from DI-02 (or ancestor fallback that handles gradients/opacity explicitly instead of `break;`) (`RC-08`).
  3. Replace dual semantic color classifiers with one context+contrast classifier; fix `<label>` → form label role (not `action-label`); isolate UA defaults (`#000000` unstyled text, `#767676` inset `<input>` border, `13.3333px` unstyled button font, `body margin: 8px`) (`RC-11`).
  4. Fix `normalize-typography.ts`: remove redundant `Body small` branch, case-insensitive `document.fonts` matching, numeric weight sorting (`400 < 700 < 1000`), size-aware interactive roles, honest generated-font-identifier handling (`RC-06`).
  5. Preserve `theme` diffs (add `themes` array alongside `responsive`), authored `@media` conditions, and authored `grid-template-columns` + sizing intent (`fill`/`fix`/`auto`) inside `DesignLanguage` (`RC-09`).
  6. Normalize component variants in `language-components.ts`: collapse trivial single-text `<span>` wrappers and equivalent `pill`/`circle` shapes (`999px` vs `9999px`) into one variant with explicit shape metadata; extract shared `paints`/`typography`/`shape` (not only `styles`) into `sharedRoot`; fix `(sibling.directText ?? sibling.text)` for nested label icons (`RC-10`).
  7. Expand `css-tree` usage for gradient stop extraction, shorthand collapsing (uniform 4-side borders, `gap`), and `var()` alias verification (`RC-12`, `RC-19` prep).
  8. Adopt role-neutral primitive naming (`--ds-palette-*`), contextual semantic aliases (eliminate `--color-text-2` where role differs), validate spacing tokens properly (not `"margin"` for all), and retain complete motion tokens (`animation-duration`, `animation-timing-function`, multi-easing) (`RC-12`).
  9. Upgrade `language-tokens.ts` (`projectDesignLanguage`) to retain `inSrgbGamut`, `sharedCharacteristics`, remove legacy `"Measured spacing"` labels & confidence noise, and avoid un-deduplicated multi-view concat (`RC-22`). Upgrade `adaptCanonicalDesignLanguage` (`templates/services/`) for multi-view support and separated global vs component spacing (`RC-22`).
- **Primary source files:** `types/design-language.ts`, `services/design/{design-language,language-components,language-styles,model,capture-comparison}.ts`, `utils/design/{color-parse,color-tokens,normalize-color,normalize-typography,normalize-shape,normalize-radius,normalize-surface,implementation-tokens,language-tokens}.ts`, `src/lib/css-safety.ts`, `src/features/templates/services/design-canonical-adapter.ts`.

### DI-04 — Visual Intelligence & AI Reliability

- **Scope:**
  1. Remove the 2.5% `<img>`/`<figure>` gate in `design-visual.ts` so typography-led, SVG-only, pure-CSS, and dashboard pages are eligible for bounded viewport JPEG capture (≤150 KB, `animations: "disabled"`, `caret: "hide"`, masked passwords/cc). Evaluate per-view capture policy carefully under token budget (`RC-13`).
  2. Add optional `imageDetail?: "low" | "high" | "auto"` in `src/lib/ai/client.ts` via `providerOptions.openai.imageDetail` on `file` image parts (`RC-13`).
  3. Eliminate double-serialization in `synthesis-payload.ts` — send **one compact canonical contextual payload** (remove duplicated legacy flat arrays), signal clipped variants/parts explicitly, and prioritize core components/colors/layouts during budget trimming (`RC-14`).
  4. Consolidate `synthesis-contract.ts` prose schema (`essence`/`overview`/`identityNarrative` optional or unified; drop mandatory public `limitations` generation; tighten `synthesisMaxOutputTokens()` accordingly) (`RC-15`).
  5. Upgrade `synthesis-claims.ts` to validate against `model.language` (observed states, CSS `:hover` declarations, `responsive`/`themes` diffs, all component roles) and parse payload JSON once per validation pass (`RC-16`).
  6. Extend `retainSupportedInterpretations` (`synthesis.ts`) to isolate independent invalid items in `componentPatterns`, `layoutPrinciples`, and `implementationGuidance` safely where consistent (`RC-15`).
  7. Fix partial-view status inconsistency in `generate.ts`: decide & enforce one explicit contract (either all-or-nothing clean `unavailable` document, OR explicit partial-enrichment metadata state — never mix AI prose under a misleading `"unavailable"` label) (`RC-17`).
  8. Optimize `synthesis-run.ts` repair messages (don't blindly resend full 30–60k payload + bad draft when concise diff/repair suffices) and separate capability downgrade (`unsupported-input`/`unsupported-output`) from the single validation-repair budget (`RC-17`).
- **Primary source files:** `services/capture/design-visual.ts`, `src/lib/ai/client.ts`, `services/design/{synthesis-payload,synthesis-contract,synthesis-claims,synthesis-values,synthesis-contextual,synthesis,synthesis-run,generate}.ts`, `types/limits.ts`.

### DI-05 — DESIGN.md Quality & Document Generation

- **Scope:**
  1. Refactor combined `"both"` (**Tailwind v4 + CSS**) export in `implementation-tokens.ts` & `public-document.ts` to emit **one unified block** with `:root { --ds-*: <value>; }` + `@theme inline { --*: var(--ds-*); }` — **0 duplicate raw values**. Keep standalone `"css"` and `"tailwind-v4"` options self-contained. Update label in `src/features/scrape/types/parameter-spec.ts` to **`"Tailwind v4 + CSS"`** and verify across composer, schema, worker, and reset-to-defaults (`RC-18`).
  2. Fix `public-components.ts`: use unique `partNames.get(part.id)` in `stateRows` (fix dup `Control | hover` rows), collapse uniform 4-side borders into `border:` shorthand & redundant `row-gap`/`column-gap`, omit browser defaults (`normal`/`none`), emit typography `var(--ds-*)` references instead of raw literals, use semantic part class names, and extend examples to `tab`/`dialog`/`table`/`nav` when present (`RC-19`).
  3. Deduplicate `Visual Identity` and `Design Guidelines` (prevent 15 repetitive bullets & 3 redundant paragraphs); stop `publicProse` from deleting whole sentences containing common words (`observed`, `measured`, `evidence`, `confidence`, `verification`) and stop escaping `#` inside hex colors (`RC-20`).
  4. Replace regex heading/table checks in `validatePublicDesignMd` with already-installed `unified` + `remark-parse` + `remark-gfm` AST validation (server-side only; verify client bundle isolation!) (`RC-20`).
  5. Update Tokens UI (`colors-section.tsx`, `components-section.tsx`) to render all 4 border sides in static specimens, restore `"Outside sRGB gamut"` badges on canonical results, and remove unnecessary `"Inferred"` noise on canonical color tokens (`RC-22`).
  6. Keep `DocumentSurface`, Copy, Download, and `buildDesignAgentPrompt` byte-identical; preserve legacy v2 archive reader (`md-inspector.ts`) without breaking historical records. Run independent full-app adaptation check (FIX-11 gate C5).
- **Primary source files:** `utils/design/{implementation-tokens,public-document,public-foundations,public-components,public-markdown}.ts`, `types/parameter-spec.ts`, `components/results/design/tokens/{colors-section,components-section}.tsx`, `services/documents.ts`, `tests/fix13-evaluation.ts`.

## 4. Recommended upstream implementation references

- **DI-02:** `single-file-core` (`processors/lazy/content/content-lazy-loader.js`), `microsoft/playwright` (`screenshotter.ts` `collectRoots`), `ChromeDevTools/devtools-frontend` (`CSSOverviewModel.ts`, `CSSModel.ts`), `ChromeDevTools/devtools-protocol` (`browser_protocol.json` v1.3), `GrapesJS/grapesjs` (`CssRule.ts`, `Component.ts`), `apify/crawlee` (`browser-pool.ts` lease discipline).
- **DI-03:** `color-js/color.js` (`contrast/WCAG21.js`, `contrast/APCA.js`, `deltaE/deltaEOK.js`), `csstree/csstree` (`lib/parser/create.js`), `style-dictionary` (`DesignToken.ts`, `resolveReferences.js`), `design-tokens/community-group` (`composite-types.md`, `aliases.md`), `penpot/penpot` (`shape/layout.cljc`), `storybookjs/storybook` (`csf.ts`, `autodocs.mdx`).
- **DI-04:** `vercel/ai` (`convert-to-openai-responses-input.ts` `imageDetail`, `output.ts`), `firecrawl/firecrawl` (`llmExtract.ts` `isTruncatedJson`, `jsonGroundingPrompt.ts`).
- **DI-05:** `tailwindlabs/tailwindcss` (`src/theme.ts` `ThemeOptions.INLINE`), `remarkjs/remark` (`remark-parse`) + `syntax-tree/mdast`.

Exact inspected SHAs & licenses are recorded in `docs/DI-01-open-source-engine-research.md` §3–§4.

## 5. Dependencies & execution order

```text
DI-01 (Complete — Research & Root Cause Audit)
  │
  ▼
DI-02 (Capture & Structural Analysis + Early Lease Release)
  │   Provides: aria-hidden icons, Shadow DOM, idRefs, @media rules,
  │             blended BG / AX (CDP-gated), fixed platformFonts, inner-scroll
  │
  ▼
DI-03 (Semantic Intelligence & Token Normalization)
  │   Requires DI-02 evidence fields (4-side vars, blended BG, @media, idRefs)
  │   Provides: Unified DesignLanguage (themes, contrast, UA-default flags,
  │             neutral primitives, wrapper/pill-invariant components, shared root)
  │
  ▼
DI-04 (Visual Intelligence & AI Reliability)
  │   Requires DI-03 canonical DesignLanguage as the single synthesis payload
  │   Provides: Eligible visual capture + imageDetail, compact payload,
  │             accurate claim checks, consistent partial/retry contract
  │
  ▼
DI-05 (DESIGN.md Quality & Document Generation)
      Requires DI-03 token/component model + DI-04 clean prose/partial contract
      Provides: :root + @theme inline tokens, collapsed CSS, AST validation,
                clean non-redundant DESIGN.md & aligned Tokens UI
```

**Independent work safe to execute early inside each phase:**
- Moving `isValidCssColor` out of legacy `md-css.ts` into `src/lib/` can happen at the start of DI-03 (or late DI-02).
- `parameter-spec.ts` label `"Tailwind v4 + CSS"` belongs cleanly to DI-05.
- `handler.ts` early browser-lease release (`RC-21`) is independent of CDP work inside DI-02.

## 6. Acceptance criteria

Full phase-by-phase exit gates are defined in `docs/DI-01-design-quality-evaluation-framework.md` §12. Every phase requires:
- `bun run typecheck` PASS
- Focused `biome check` on touched files PASS (note: repo-wide baseline has pre-existing errors outside scope)
- Focused Vitest + isolated PostgreSQL integration tests PASS (`DATABASE_URL_TEST`)
- `bun run build` PASS + clean client bundle isolation (`dist/client` free of `playwright`, `remark-*`, `ai`, server secrets)
- Zero weakened assertions, zero new unapproved production dependencies, zero Browser QA without explicit authorization.

## 7. Compatibility requirements

- Historical `VisualEvidence` v1, legacy `DESIGN.md` v2, and FIX-12/13 `DesignLanguage` v1 rows remain readable forever without rewriting immutable database rows.
- `TPL-03` original-byte Markdown preservation, `PUBLICATION_VALIDATORS.design_md`, and owner/admin auth boundaries remain untouched.
- `DesignSettings` request keys (`viewport`, `theme`, `depth`, `focus`, `codeReference`) remain backward-compatible (`"both"` enum value unchanged; display label updated to `"Tailwind v4 + CSS"`).
- No database schema migration unless an additive column becomes strictly necessary (target: stay inside existing `scrape_documents.design_language` JSONB ≤ 2 MB).

## 8. Resource budgets

| Boundary | Hard Ceiling (Retain) | DI-02–DI-05 Target |
| --- | --- | --- |
| Worker concurrency | `1` default (`1–8` env) | Unchanged |
| Design views per job | `4` | Unchanged |
| Standard / detailed DOM sample | `250 / 500` elements (`5k / 10k` scan) | Unchanged (improve diversity, not raw caps) |
| CSSOM / CDP probe time | Bounded (`<= 750 ms` CSSOM, `<= 3 s` CDP) | Fallback on timeout; never block capture |
| Ephemeral screenshot | `150 KB` JPEG q60 | In-memory only; 0 persistent storage |
| AI budget / stall / attempts | `120 s` / `45 s` / `2` per view | Unchanged (lower input tokens via RC-14!) |
| AI payload max | `60,000 chars` | Single canonical payload (well below cap) |
| `DESIGN.md` / `design_language` | `2 MB` each | Combined token block shrinks ~35–48% |
| New production deps | `0` | `0` |

## 9. Regression-sensitive boundaries

- `services/capture/guard-context.ts` — keep `KEEP_NAMES_HELPER` (required for `tsx` `keepNames`!) and Node-transport SSRF routing intact.
- `services/documents.ts` + `enrichment-claim.ts` + `enrichment-retry.ts` — keep owner locks, `claim` fencing, 0-credit retry policy, and version rollback safety intact.
- `services/read/detail.ts` — never expose raw `VisualEvidence` v2 to the client for canonical results.
- `components/shared/document-surface.tsx` & `design-agent-prompt-dialog.tsx` — keep exact UTF-8 byte equality across rendered, source, copy, download, and agent prompt.
- `src/lib/css-safety.ts` — client inline styles must remain strictly sanitized against XSS/CSS injection.
- `src/features/templates/` — `adaptCanonicalDesignLanguage` updates must pass all TPL-03 ingestion, rollback, and publication tests.

## 10. Deferred decisions

1. Whether `CSS.forcePseudoState` should run in production on external websites (pending DI-02 safety/side-effect check on SPA fixtures).
2. Whether clipped element region crops (Playwright `screenshotElement`) are worth extra JPEG/token cost beyond a single viewport screenshot (deferred until DI-04 measures viewport-only visual quality).
3. Whether multi-view `theme: "both"` captures should send 1 screenshot per theme (max 2) when `SCRAPE_AI_VISION_ENABLED=true` (decide in DI-04 based on token cost budget).
4. Whether to install `remark-stringify` (defer unless DI-05 encounters escaping cases that block helpers cannot cleanly handle).
5. Full retirement/deletion of legacy `md-render*.ts` (keep while archive compatibility requires `designModelFromEvidence`; revisit only if archival migration policy changes).

## 11. Remaining blockers (for live verification gates, NOT DI-01 completion)

- **Cloudflare Browser Run CDP parity** (`HYP-01`) — requires authorized remote probe in DI-02.
- **9Router upstream identity & alternate-model capability** (`HYP-03`) — requires authorized provider test in DI-04.
- **Pre-existing repo-wide Biome lint debt** (122 errors in `.agents/**` and legacy files outside design pipeline scope, per QA-03 baseline).
- **Independent full-app coding-agent adaptation review (FIX-11 C5)** (`HYP-06`) — pending DI-05 completion.
