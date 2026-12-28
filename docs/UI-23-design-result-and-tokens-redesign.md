# UI-23 — DESIGN.md Result & Design Tokens Redesign

Date: 2026-12-28

## A. Implementation status

**COMPLETE** for the UI-23 implementation scope. The permanent Style Inspector, obsolete anchor navigation, duplicate headers/toolbars, and competing scroll containers have been replaced with a focused two-tab documentation workspace (`DESIGN.md` and `Design tokens`) grounded directly in `DesignTokenModel` and existing FIX-02/FIX-04 contracts. Static checks, targeted unit/component tests, and production build pass. Visual/responsive rendering in a live browser and live interactive retry replay in the running server remain **NOT VERIFIED** (see Sections I and K).

## B. FIX-02 integration

| Contract | Actual implementation consumed |
| --- | --- |
| `DESIGN.md` artifact | `detail.document.designMd` (latest immutable persisted version, `version`, `modelVersion`, `createdAt`). Copy, Download (`DESIGN.md`, `text/markdown;charset=utf-8`), and Use with AI agent always consume the complete stored document. |
| Normalized measurement contract | `DesignTokenModel` (`src/features/scrape/types/design-model.ts`, `MODEL_VERSION = 2`) resolved via `designModelFromEvidence(detail.metadata.visualEvidence, designMd.length > 0 ? designMd : undefined)`. |
| Design token data source | `DesignTokensView` reads `DesignTokenModel` directly (including FIX-02 additions `borders`, `typography.fontStyle`, `typography.textTransform`, `variableNames`, and `observedComponents[].treatments[].properties`). Never calls `parseDesignMd()` or reads AI prose for token values. |
| Enrichment status | `detail.metadata.aiEnrichment` (`"applied"` / `"unavailable"` / absent), `aiEnrichmentAttempts`, `aiEnrichmentState`, and `aiEnrichmentLeaseExpiresAt`. Applied and unrecorded results show no warning. Internal `aiEnrichmentDetail` and `aiEnrichmentCause` values (e.g., `unknown_value`) are never rendered. |
| Retry mechanism | Reuses `retryScrapeEnrichment(detail.id)` (`POST /api/scrape/:id/enrich`), validated via `enrichmentRetryResponseSchema`. Prevents duplicate concurrent retries, refreshes via `onRefresh?.()`, preserves existing document on failure, and hides retry when applied, running under active lease, or at `DESIGN_ENRICHMENT_MAX_ATTEMPTS` (2). |
| Outstanding FIX-02 limitations | Non-top borders, opacity, hover/focus/disabled states, and wide-gamut colors (`oklch`, `lab`, etc.) are not captured/reduced by the upstream pipeline. Chromium reports infinite pill radius as `3.35544e+07px`; UI-23 labels it `Fully rounded` when `token.pill === true` while preserving the raw measured string. |

## C. Source-code research

Open-source repositories were shallow sparse-cloned outside Crawlsel (`%TEMP%\crawlsel-ui23-research`), inspected directly, and deleted afterward. No external code was copied into the project and no new dependencies were installed.

| Repository | Commit / version | License | Source file | Component / function | Pattern studied | Adaptation into Crawlsel |
| --- | --- | --- | --- | --- | --- | --- |
| [wonder.design](https://wonder.design/) (local reference) | Local `DESIGN.md` / `src/styles/tokens.css` | Reference only | `src/styles/tokens.css` | Design tokens | Dark neutral hierarchy (`#0d0d0d`, `#141414`, `#202020`), subtle hairlines (`rgba(255,255,255,0.07)`), typography scale (`Inter Variable`, `Uncut Sans`, `JetBrains Mono Variable`) | Preserved established Wonder-inspired design system without gradients, glows, or decorative cards |
| [style-dictionary/style-dictionary](https://github.com/style-dictionary/style-dictionary) | `539ed7f8` (`v5.8.1`) | Apache-2.0 | `types/DesignToken.ts`, `types/TokenTypes.ts`, `lib/common/transforms.js` | `DesignToken`, `TransformedToken`, `DTCGColorSpace`, `TokenTypeDimension` | Preserving pristine `original` values alongside normalized tokens, explicit color space/alpha modeling, typed dimension structs | Consumed `DesignTokenModel` directly with no second pipeline; preserved raw `rgba(...)` alpha and `3.35544e+07px` strings |
| [storybookjs/storybook](https://github.com/storybookjs/storybook) | `77a97255` (`@storybook/root`) | MIT | `code/addons/docs/src/blocks/components/ColorPalette.tsx`, `Typeset.tsx` | `ColorPalette`, `ColorItem`, `SwatchColors`, `Typeset` | Checkerboard alpha backdrop behind color swatches; horizontal baseline-aligned editorial typography specimen rows | Added checkerboard backdrop in `ColorsSection` and `Surfaces` swatches; editorial divider rows in `TypographySection` |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | `42c55c5e` (`v4 registry`) | MIT | `apps/v4/registry/new-york-v4/ui/tabs.tsx`, `toggle-group.tsx`, `tooltip.tsx`, `scroll-area.tsx` | `TabsList` (`variant="line"`), `ToggleGroup`, `Tooltip`, `ScrollArea` | Minimal underline tab bar, compact segmented toggle group, accessible tooltips, clean overflow | Implemented primary line tabs using existing `useTabIndicator` + `nextTabTarget`; segmented toggle using existing Knowns `TooltipGroup` + `Tooltip`; avoided adding Radix ScrollArea |
| [remarkjs/react-markdown](https://github.com/remarkjs/react-markdown) | `f9ca66ec` (`v10.1.0`) | MIT | `lib/index.js` | `transform`, `defaultUrlTransform` | Treating raw HTML nodes as plain text and allowlisting safe link protocols | Confirmed Crawlsel's existing zero-dependency `DesignMarkdownView` already renders raw HTML as text and is stricter (`http:`/`https:` only); retained and refined it |
| [shikijs/shiki](https://github.com/shikijs/shiki) | `bdacb218` (`v4.8.2`) | MIT | `packages/shiki/src/bundle-web.ts`, `engine-javascript.ts` | `createHighlighter`, `createOnigurumaEngine` | Weight of Oniguruma WASM / grammar bundles for read-only display | Avoided installing Shiki; built compact line-numbered `design-markdown-highlight.ts` mirroring `html-source.ts` |
| Knowns UI (local vendored primitives) | Installed in `src/components/ui/knowns/` | Local repo | `src/components/ui/knowns/tooltip.tsx`, `src/components/ui/empty-state.tsx` | `Tooltip`, `TooltipGroup`, `EmptyState` | Shared floating tooltips for icon-only toolbar actions and consistent empty states | Reused existing primitives directly; no duplicate UI shell or framework added |

## D. Result page redesign

- **Website identity header:** Reused existing UI-21 `ResultHeader` (`src/features/scrape/components/detail/result-header.tsx`) unchanged — displays globe icon (no persisted favicon artifact exists; CSP restricts images to same-origin), captured page title or normalized hostname, and one clickable source URL with `ArrowSquareOutIcon`. No duplicate domain/URL, Completed badge, timestamps, New extraction, or Back to history buttons.
- **Primary result tabs:** Exactly two horizontal line tabs (`DESIGN.md` default, `Design tokens`) inside `role="tablist"` with a single `useTabIndicator` active underline and `nextTabTarget` keyboard navigation (`ArrowLeft`, `ArrowRight`, `Home`, `End`). Active tab persists across prop refreshes.
- **Layout & scroll ownership:** Added scoped `.detail--design .detail__top { max-width: 100%; }` in `detail-view.tsx` / `result-shell.css` so header, tabs, outer surface, and token grids share the workspace width (`--page-max-width: 1280px`) and adapt when the sidebar collapses. Removed `max-height` vertical scroll traps on the document/source panels so the page keeps one primary vertical scroll owner.
- **Unified document toolbar (`48px` min-height):** Single row inside `DesignMdPanel`. Left: icon-only segmented control (`EyeIcon` / `CodeIcon`) with accessible names and Knowns tooltips (`"Rendered document"`, `"Markdown source"`), keyboard roving tabindex. Right: icon-only Copy and Download buttons plus `Use with AI agent` text action (`TerminalWindowIcon`, no sparkle icon). No second row below the toolbar.
- **Rendered document view:** Centered `920px` reading column inside the full-width surface, `72ch` paragraph/list measure, refined heading scale (`24px` / `18px` / `15px`), clean borderless Markdown tables with subtle horizontal dividers (`overflow-x: auto` only when needed), safe zero-raw-HTML renderer with `http(s)`-only links, support for `h2`–`h6`, and an icon-only copy button on fenced code blocks.
- **Markdown source view:** Read-only line-numbered syntax-highlighted viewer (`design-markdown-highlight.ts` + `design-markdown-source.tsx`), zero editor chrome, horizontal scroll for long lines, bounded line/character preview notice for unusually large documents while Copy and Download remain complete.
- **Copy, Download & Use with AI agent:** Copy updates the icon to `CheckIcon` only after `copyText()` resolves `true`, announces status via a visually-hidden `<output>`, and renders inline `role="alert"` on failure. Download saves the complete stored document as `DESIGN.md` (`text/markdown;charset=utf-8`). `DesignAgentPromptDialog` preserves its existing prompt builder and workflow intact.
- **Responsive behavior:** CSS breakpoints at `<600px`, `<640px`, `>=640px`, and `>=1024px` adapt toolbar padding/wrapping, reading column padding, color grids, editorial typography rows, spacing rulers, and border/surface rows without horizontal workspace overflow.

## E. Design tokens implementation

| Token category | Actual data source | Presentation | Limitations |
| --- | --- | --- | --- |
| Colors | `model.colors` (`ModelColorToken[]`, grouped by `group`) | Responsive swatch grid (`80px` swatches with checkerboard alpha backing), click-swatch or icon copy of exact CSS value, CSS variable name when captured, role + confidence label (`Inferred`/`Unproven`), element/capture count, `Show X more` past 12 items | Non-sRGB colors (`oklch`, `lab`, etc.) are omitted by `color-parse.ts` and surfaced in measurement notes |
| Typography | `model.typography` + `model.typefaces` | Horizontal editorial rows with dividers, consistent specimen `"Design with intention."`, measured family/stack, size, weight, line-height, tracking, `fontStyle`, `textTransform`, roles, load-status indicator, visual clamp at `48px` with measured-size note, plus observed font family list | Specimens render with locally available fallback fonts; no external site fonts are fetched; rendered glyph font is not proven |
| Spacing | `model.spacing` (`padding`, `gap`, `margin`, `max-width`) | Grouped by property, sorted numerically ascending, proportional horizontal ruler bars, exact numeric labels, `0` marker for zero values, `Multi-value shorthand` note without fabricated bar, optional inferred base step only when `Number.isFinite(baseUnitPx)`, `Show X more` past 12 items | Never invents a 4px/8px grid when `baseUnitPx` is `NaN` |
| Border radius | `model.radii` (deduplicated keeping `pill` vs exact distinct) | Neutral shape specimens rendered with validated CSS radius (preserving asymmetric values verbatim and `9999px` for `pill === true`), raw value displayed alongside `Fully rounded`, copy action, element count, roles, `Show X more` past 12 items | Chromium reports infinite pill radius as `3.35544e+07px`; displayed raw alongside `Fully rounded` |
| Borders and surfaces | `model.borders` (FIX-02) + `model.surfaces` | Border rows render `borderTop` using exact width/style/color with copy action; surface rows render checkerboard-backed swatches with exact CSS value and element/role counts | Only top borders (`border-top-*`) are sampled; other sides and opacity are not captured; no fabricated `Elevated`/`Overlay`/`Modal` role labels |
| Shadows and elevation | `model.elevation` | Neutral specimen tiles inside dark stages demonstrating exact multi-layer `box-shadow` declarations with copy action and usage note | Omitted completely when no shadows were measured |
| Observed components | `model.observedComponents` (`treatments[].properties`) | Editorial component sections noting `Role inferred from DOM`, shared characteristics, and static non-interactive sample previews (`<div>`, no `<button>`/`<input>`/`<form>`) when at least 2 visual properties are available; top-border-only preview fidelity | Hover, focus, disabled, active, and interaction states are not captured |

Multi-capture viewport/theme controls (`TokenContextControls`) render **only** inside `Design tokens` when multiple verified capture contexts exist (or when an explicitly requested theme could not be verified), preserving single-capture simplicity and keeping `DESIGN.md` document toolbar single-row.

## F. Measurement integrity

- All token values originate exclusively from `DesignTokenModel` via `designModelFromEvidence()`.
- AI-generated prose and Markdown tables are **never** parsed to derive numeric tokens (`resolveDesignModel` returns `null` when evidence is absent or mismatched against an existing document).
- Inferred semantic classifications (`brand`, `semantic`, `Typography` scale roles, `Observed components` DOM roles) remain explicitly distinguished from directly measured values (`Measured` / `Inferred` / `Unproven` labels).
- Font loading claims separate declared `@font-face` load evidence from specimen rendering and state concisely that local fallback fonts are used.
- Missing token categories are omitted; unavailable or empty evidence renders honest `EmptyState` views without fabricating values.
- Missing `DESIGN.md` document with valid `visualEvidence` still keeps `Design tokens` usable via `designModelFromEvidence(visualEvidence, undefined)`.

## G. Removed legacy features

| Removed feature | Deleted components / state / CSS | Retained shared infrastructure |
| --- | --- | --- |
| Permanent Style Inspector | `design-inspector.tsx`, `inspector-guidelines.tsx`, `inspector-palette.tsx`, `inspector-palette.test.ts`, `inspector-sections.tsx`, `inspector-spacing.tsx`, `inspector-surfaces.tsx`, `inspector-typography.tsx`, `css-values.ts`, `design-inspector.css`, `design-inspector-details.css`, `inspectorEyebrow` copy, `specimenTextForRole` unused helper | `src/features/scrape/types/design-model.ts`, `design-evidence.ts`, `src/features/scrape/services/design/*`, `src/features/scrape/utils/design/md-inspector.ts` (still exports `designModelFromEvidence` and `inspectorFromEvidence` used by integration tests and `md-render.test.ts`) |
| Permanent anchor navigation | `SECTION_ORDER`, `sectionVisible`, `.design-result__nav`, `.design-result__nav-link`, `sectionNavLabel` copy | Native Markdown headings preserved inside `DESIGN.md` |
| Superseded split/mobile layout | `.design-result__grid`, `.design-result__mobile-tabs`, `.design-result__pane--document` sticky container, `mobileTab` state, `mobileTabListLabel` / `inspectorTab` copy | Shared `DetailView`, `ResultHeader`, `EmptyState`, `useTabIndicator`, `nextTabTarget` |
| Redundant header, status, and filter rows inside document panel | `design-md-panel__header`, `design-md-panel__filtered`, `design-md-panel__status`, `design-md-view-controls.tsx`, `archivedLabel` / `enrichmentNotRecorded` copy | `DesignAgentPromptDialog`, `copyText`, `downloadTextFile`, `view-contexts.ts` (reused in `TokenContextControls`) |

Repository-wide search across `src/` confirms zero remaining Style Inspector presentation components or CSS rules (only 4 historical code comments in retained utility/type files and the negative assertion in `design-result-view.test.tsx`).

## H. Enrichment integration

- **Successful enrichment (`aiEnrichment === "applied"`):** Renders no warning, banner, or badge. Any prior retry notice clears when status updates to `"applied"`.
- **Measurement-only / failed enrichment (`aiEnrichment === "unavailable"`):** Compact neutral `DesignEnrichmentNotice` above the active panel displaying `"Design measurements are available. AI analysis couldn't be completed."` and `"Retry AI analysis"` when retries remain and no lease is active. Internal validator errors (`unknown_value`, schema errors, raw provider exceptions) are never shown.
- **Currently running (`aiEnrichmentState === "running"` with future lease):** Compact spinner + `"AI analysis is currently running for this extraction."` without retry trigger.
- **Retry exhausted (`aiEnrichmentAttempts >= 2`):** Displays `"The AI analysis retry limit has been reached."` without retry trigger.
- **Retry refresh & failure preservation:** Calls `POST /api/scrape/:id/enrich`, validates response via `enrichmentRetryResponseSchema`, triggers `onRefresh?.()` to fetch the newly persisted document, and preserves the existing usable document with concise feedback when retry returns `"unavailable"` or fails.

## I. Verification results

| Check | Command / scope | Result | Evidence |
| --- | --- | --- | --- |
| Type checking | `bunx --no-install tsc --noEmit` | PASS | Exit 0 (`TYPECHECK_EXIT=0`) |
| Linting & formatting | `bunx --no-install biome check` on 33 touched files | PASS | Exit 0, 0 errors, 0 warnings (`BIOME_EXIT=0`) |
| Targeted unit & component tests | `vitest run` across `results/design`, `detail`, `utils/design`, `design-tokens.test.ts` | PASS | 13 test files, 73 tests passed (53 passed in initial run + 20/20 passed after test query scoping fixes) |
| Production build | `bun run build` | PASS | `vite build` succeeded in 5.37s (`BUILD_EXIT=0`) |
| Unused exports audit | `bun run knip` | PASS (for UI-23 files) | Cleaned 4 unused exports (`COLOR_GROUP_ORDER`, `dedupeTypography`, `MarkdownSourceRow`, `specimenTextForRole`); remaining findings are pre-existing vendored `knowns` / baseline helpers |
| File size check | Line count audit on all created/modified files | PASS | All TS/TSX files 51–380 lines; CSS files split cleanly (`design-tokens-layout.css` 232, `design-tokens-foundation.css` 302, `design-tokens-shapes.css` 337, `design-result.css` 348, `design-markdown.css` 248) |
| Browser visual / responsive / interactive QA | Live browser rendering, sidebar collapse, mobile viewport visual check | NOT VERIFIED | Not performed per UI-23 Section 39 (no automated screenshot Browser QA) and `AGENTS.md` |
| Live server retry replay & DB integration tests | Running app + real AI endpoint / PostgreSQL | NOT VERIFIED | Not re-run in UI-23 (no server/DB/AI extraction pipeline changes; FIX-02 verified end-to-end retry previously) |

Note on `dist/client` scan: matched only Better Auth's own runtime env-getter stub string (`{}[e]??t` for `BETTER_AUTH_SECRET`), with zero secret values or UI-23 server references.

## J. Repository changes

- **Created:**
  - `src/features/scrape/components/results/design/design-enrichment-notice.tsx`
  - `src/features/scrape/components/results/design/design-markdown-highlight.ts`
  - `src/features/scrape/components/results/design/design-markdown-highlight.test.ts`
  - `src/features/scrape/components/results/design/design-markdown-source.tsx`
  - `src/features/scrape/components/results/design/tokens/colors-section.tsx`
  - `src/features/scrape/components/results/design/tokens/components-section.tsx`
  - `src/features/scrape/components/results/design/tokens/copy-value-button.tsx`
  - `src/features/scrape/components/results/design/tokens/design-tokens-view.tsx`
  - `src/features/scrape/components/results/design/tokens/design-tokens-view.test.tsx`
  - `src/features/scrape/components/results/design/tokens/spacing-radius-section.tsx`
  - `src/features/scrape/components/results/design/tokens/surfaces-elevation-section.tsx`
  - `src/features/scrape/components/results/design/tokens/token-context-controls.tsx`
  - `src/features/scrape/components/results/design/tokens/token-css.ts`
  - `src/features/scrape/components/results/design/tokens/token-data.ts`
  - `src/features/scrape/components/results/design/tokens/token-data.test.ts`
  - `src/features/scrape/components/results/design/tokens/typography-section.tsx`
  - `src/styles/design-tokens-layout.css`
  - `src/styles/design-tokens-foundation.css`
  - `src/styles/design-tokens-shapes.css`
  - `docs/UI-23-design-result-and-tokens-redesign.md`
- **Modified:**
  - `src/config/copy.ts`
  - `src/features/scrape/components/detail/detail-view.tsx`
  - `src/features/scrape/components/results/design/design-markdown-view.tsx`
  - `src/features/scrape/components/results/design/design-markdown-view.test.tsx`
  - `src/features/scrape/components/results/design/design-md-panel.tsx`
  - `src/features/scrape/components/results/design/design-result-view.tsx`
  - `src/features/scrape/components/results/design/design-result-view.test.tsx`
  - `src/features/scrape/utils/design/normalize-typography.ts`
  - `src/styles/design-markdown.css`
  - `src/styles/design-result.css`
  - `src/styles/globals.css`
  - `src/styles/result-shell.css`
- **Deleted:**
  - `src/features/scrape/components/results/design/css-values.ts`
  - `src/features/scrape/components/results/design/design-inspector.tsx`
  - `src/features/scrape/components/results/design/design-md-view-controls.tsx`
  - `src/features/scrape/components/results/design/inspector-guidelines.tsx`
  - `src/features/scrape/components/results/design/inspector-palette.tsx`
  - `src/features/scrape/components/results/design/inspector-palette.test.ts`
  - `src/features/scrape/components/results/design/inspector-sections.tsx`
  - `src/features/scrape/components/results/design/inspector-spacing.tsx`
  - `src/features/scrape/components/results/design/inspector-surfaces.tsx`
  - `src/features/scrape/components/results/design/inspector-typography.tsx`
  - `src/styles/design-inspector.css`
  - `src/styles/design-inspector-details.css`
- **Dependencies added / removed:** None.
- **Database migrations:** None.
- **Atomic commits on `main` (not pushed per Section 42):**
  - `02378be` — `refactor(design-result): simplify result layout and remove legacy style inspector`
  - `aaaf948` — `feat(design-result): consolidate markdown toolbar, renderer, and source view`
  - `206cb29` — `feat(design-tokens): visualize measured tokens and observed components`
  - `17fcd3f` — `feat(design-result): add primary tabs and enrichment status integration`
  - Final commit: `docs(ui): report design result and tokens redesign`
- Pre-existing unstaged user modifications in `docs/prompts/p1.md`–`p5.md` were preserved untouched.

## K. Remaining limitations

1. **Visual & responsive browser verification not run:** Static checks, jsdom tests, and production build passed, but actual rendered spacing, checkerboard contrast, tooltip positioning, sidebar collapse resizing, and mobile layout at 390px require manual visual inspection in a running browser.
2. **Legacy records without verified evidence:** Extractions lacking valid `visualEvidence` (or whose `visualEvidence` does not match `designMd`) intentionally show `"Structured design tokens are unavailable"` on the `Design tokens` tab while keeping `DESIGN.md`, Copy, Download, and Use with AI agent working.
3. **Favicon & font fidelity limits:** No favicon artifact is persisted and app CSP restricts images to same-origin, so `ResultHeader` displays a globe icon. Typography specimens cannot fetch external website fonts and may fall back to locally available fonts.
4. **Upstream measurement gaps (FIX-02 scope):** Only top borders (`border-top-*`) are captured; non-top borders, opacity, hover/focus/disabled/active states, and wide-gamut colors (`oklch`, `lab`, etc.) are not represented in `DesignTokenModel`.
5. **Line-based Markdown highlighter:** `design-markdown-highlight.ts` provides lightweight read-only syntax highlighting (headings, markers, fences, inline code, bold, links, blockquotes, rules, table pipes) rather than full nested grammar highlighting inside fenced code blocks.
6. **Push deferred:** Changes are committed locally on `main` and were not pushed automatically per UI-23 Section 42.
