# UI-29 — Interface Polish & Information Hierarchy

## 1. Initial repository baseline

- Branch: `main`, initial HEAD `782e21a` (`docs(ui-28): record images gallery and progress refinement`), ahead of `origin/main` (`https://github.com/ghazyAlghifari508/crawlsel.git`) by 3 commits.
- Working tree at baseline contained pre-existing user-owned modifications on `docs/prompts/p1.md` and `docs/prompts/p2.md`. Both were preserved untouched and excluded from all commits.
- Installed toolchain verified from `package.json`: React `19.3.1`, `@tanstack/react-router` `1.171.0`, `@tanstack/react-start` `1.170.1`, Vite `8.4.4`, TypeScript `7.1.2`, Vitest `5.1.2`, Biome `2.6.11`, `@phosphor-icons/react` `2.1.10`.
- Baseline lint caveat from UI-28 remains unchanged: `biome check src` fails only on pre-existing CRLF formatting in untouched `src/features/landing/hooks/use-typewriter.ts`; `knip` reports pre-existing unused exports in untouched Knowns/landing/design files.

## 2. Previous implementation context

- **UI-23 (`docs/UI-23-design-result-and-tokens-redesign.md`)**: Redesigned the DESIGN.md result and Design Tokens view; left a residual `.token-footer` summary (`Measured across N visible elements...`) at the bottom of `DesignTokensView`.
- **UI-25 (`docs/UI-25-crawl-result-and-sitemap-redesign.md`)**: Redesigned Crawl Website results into `Sitemap`, `Pages`, and `Blueprint` tabs with `CrawlSummary` and `CrawlSitemapGraph`, placing the connection explanation and `Observed links (N)` toggle in `.crawl-sitemap__footer` outside the canvas and showing `Crawl limited to N pages.` permanently in `CrawlSummary`.
- **UI-26 (`docs/UI-26-workspace-layout-foundation.md`)**: Unified authenticated workspace shell, shared `ResultHeader`, and History/Recent sidebar delete flow sharing `DeleteDialog`.
- **UI-27 (`docs/UI-27-extraction-composer-simplification.md`)**: Simplified `WorkspaceForm` to a two-row composer with `WorkspaceCostEstimateLine` beside the submit button, while keeping the verbose Crawl reservation text (`Reserves N credits for up to M pages...`).
- **UI-28 (`docs/UI-28-images-gallery-and-progress-refinement.md`)**: Removed `SummaryIcon` from `ProgressView` and introduced `ProgressStageState` icons in `StageList`, while retaining `18px × 18px` slots, `line-height: 18px`, negative inline margins on active stages, and unpadded active rows.
- **FIX-06 (`docs/FIX-06-html-result-regression-and-preview.md`)**: Restored `Preview`/`HTML` tabs and toolbar actions (`Refresh preview`, `Download screenshot`, `Copy HTML`, `Download HTML`) in `HtmlResultView`, while leaving `.html-preview__notes` permanently visible below the preview iframe.
- **FIX-08 (`docs/FIX-08-design-intelligence-upgrade.md`)**: Established design evidence/enrichment contracts preserved without modification.
- **UI-21 and QA-01**: Standalone reports are not present in `docs/`; active behavior was inspected directly in source files (`src/features/scrape/`, `src/features/billing/`, `src/components/shell/`, `src/styles/`).

## 3. Actual root cause of progress indicator misalignment

Inspection of `src/features/scrape/components/progress/stage-list.tsx`, `src/styles/progress.css`, and `@phosphor-icons/react` SVG definitions (`Circle.es.js`, `CircleNotch.es.js`, `CircleHalf.es.js`) confirmed the following causes:

1. **Asymmetric active-row box geometry and negative margins**: `.progress-step[data-state="active"]` applied `margin-inline: calc(var(--spacing-8) * -1); padding-inline: var(--spacing-8);` with zero top padding, while `.progress-step__body` applied `padding-bottom: 12px` (`4px` on `:last-child`). Because the active highlight background started flush at `y = 0` above the `18px × 18px` icon and extended `12px` below the body, the active indicator sat flush against the top edge of the active box and shifted visually relative to pending/completed stages.
2. **Inconsistent SVG weight and direct SVG rotation**: `StageIcon` rendered `CircleIcon` (`weight="regular"`, stroke path radius 104/256) for `pending`, whereas `active` rendered `CircleNotchIcon` directly with `weight="bold"` (stroke path radius 108/256, open top arc) and animated the `<svg>` element itself rather than rotating a symmetric inner wrapper inside a fixed outer slot.
3. **18px slot vs 20px summary scale**: `.progress-step__icon` (`18px × 18px`) and `.progress-step__label` (`line-height: 18px`) were misaligned with the `20px` line-height of `.progress__summary-label` and left tighter clearance around `16px` icons.

## 4. Existing copy and presentation issues

- **Crawl composer (`workspace-credit-bar.tsx`)**: Displayed `"Reserves 10 credits for up to 10 pages (1 credit per completed page; unused credits returned)"` permanently inside the compact action row.
- **Crawl result summary (`crawl-summary.tsx`, `copy-crawl.ts`)**: Permanently rendered `"Crawl limited to 10 pages."` via `scopeLimit(maxPages)` whenever `crawlScope` was present, even when all site pages were crawled and no limit was hit.
- **Design Tokens (`design-tokens-view.tsx`, `copy.ts`)**: Rendered a trailing `.token-footer` (`"Measured across 250 visible elements (17 distinct colors, 14 type styles)."`) below all token sections.
- **Delete confirmations (`delete-dialog.tsx`, `history-list.tsx`, `buttons.css`)**: `DeleteDialog` and the History bulk `"Delete selected"` action used `.button-primary` (purple brand button) because `.button-destructive` did not exist in `src/styles/buttons.css`.
- **Sitemap legend (`crawl-sitemap-graph.tsx`, `crawl-sitemap.css`, `copy-crawl.ts`)**: Placed a verbose sentence (`"Solid lines are discovery parents. Dashed lines are links observed in page HTML."`) and `"Observed links (N)"` in `.crawl-sitemap__footer` below the viewport (which also disappeared behind the expanded fullscreen viewport).
- **HTML Preview (`html-preview-panel.tsx`, `html-result-view.tsx`, `copy.ts`)**: Permanently displayed `"Scripts, forms, and network requests are disabled in preview."` and inline `"3 assets exceeded the preview limits and were left out."` below the iframe.

## 5. Implemented changes

1. **Crawl composer credit estimate (`src/features/billing/components/workspace-credit-bar.tsx`)**:
   - Replaced verbose Crawl reservation copy with concise dynamic `Up to ${estimate.reservedCredits} credit(s)` derived from `estimateExtractionCredits`.
   - Kept per-page credit details as a concise `title` tooltip (`"1 credit per completed page; unused credits returned."`) while preserving full policy copy in `src/features/billing/faq-content.ts`.
2. **Crawl result summary (`src/features/scrape/components/results/crawl/crawl-summary.tsx`, `crawl-result-view.tsx`, `src/config/copy-crawl.ts`)**:
   - Removed permanent `Crawl limited to N pages.` sentence.
   - Added `hasRemainingKnownCrawlPages` in `crawl-result-view.tsx` (reusing `isCrawlScope`) to detect whether completed pages within `maxDepth` have unvisited in-scope `outgoingPages` (when no `urlRegex` is active) alongside `counts.queued > 0`.
   - Distinguishes normal crawls (`10 discovered · 10 crawled` with no note) from crawls that genuinely stopped at `maxPages` with remaining pages (`Stopped at ${maxPages}-page limit; additional pages remain.`) or left queued pages unvisited (`Additional discovered pages were not crawled.`).
3. **Design Tokens (`src/features/scrape/components/results/design/tokens/design-tokens-view.tsx`, `src/styles/design-tokens-layout.css`, `src/config/copy.ts`)**:
   - Removed the `.token-footer` residual summary block and its CSS/copy helper.
   - Kept all measurement evidence intact in `DesignTokenModel`, `ScopedDesignTokens.provenance`, `DESIGN.md` rendering, and stored artifacts.
4. **Shared extraction progress (`src/features/scrape/components/progress/stage-list.tsx`, `src/styles/progress.css`)**:
   - Standardized all `.progress-step` rows on uniform `padding-inline: var(--spacing-8)`, `grid-template-columns: 20px minmax(0, 1fr)`, `padding-top: 6px` on both `.progress-step__rail` and `.progress-step__body`, and `line-height: 20px` on `.progress-step__label` (removing negative margins on `[data-state="active"]`).
   - Standardized `.progress-step__icon` to a fixed `20px × 20px` outer slot (`display: inline-flex; align-items: center; justify-content: center`) aligned with the first line of the stage title.
   - Wrapped the active spinner (`CircleNotchIcon`, `weight="regular"`) and reduced-motion static indicator (`CircleHalfIcon`, `weight="regular"`) in inner `16px × 16px` `<span className="progress-step__spinner">` / `<span className="progress-step__static-active">` elements so only the inner spinner rotates around its exact center.
5. **Semantic destructive actions (`src/styles/buttons.css`, `src/features/scrape/components/history/delete-dialog.tsx`, `src/features/scrape/components/history/history-list.tsx`)**:
   - Added `.button-destructive` to `src/styles/buttons.css` (`--button-destructive: #c82832` with white text, top highlight, hover/active/disabled/focus-visible parity with `.button-primary`).
   - Updated `DeleteDialog` (shared by History and Recent sidebar) and the bulk `"Delete selected"` action in `HistoryList` to use `button-destructive` while keeping `Cancel` as `button-secondary`.
   - Audited all other `button-primary` usages across auth, billing, admin, workspace, and results; non-destructive actions (including Sign out) were left unchanged.
6. **Sitemap connection legend (`src/features/scrape/components/results/crawl/crawl-sitemap-graph.tsx`, `src/styles/crawl-sitemap.css`, `src/config/copy-crawl.ts`)**:
   - Replaced `.crawl-sitemap__footer` with a compact bottom-left `.crawl-sitemap__legend` overlay inside `.crawl-sitemap__viewport` (independent of `.crawl-sitemap__world` pan/zoom and visible in expanded mode too).
   - Displays visual line samples: solid line + `Discovery` and dashed line + `Page links` (or interactive toggle button `Page links (N)` with `aria-expanded` and active styling when the selected page has observed links).
7. **HTML Preview information (`src/features/scrape/components/results/html/html-result-view.tsx`, `html-preview-panel.tsx`, `src/styles/html-result.css`, `src/config/copy.ts`)**:
   - Removed `.html-preview__notes` and inline technical/omitted-asset sentences below the preview iframe.
   - Added a toolbar `InfoIcon` trigger (`.result-icon-button` normally, or `.result-info-button` displaying `${count} asset(s) omitted` when `omittedResources > 0`) paired with existing `Tooltip` and `Popover` (`Preview information`, security isolation copy, dynamic `N asset(s) were omitted from this preview.`, and fallback/missing-stylesheet notes when present).
   - Preserved the exact four ordered actions (`Refresh preview`, `Download screenshot`, `Copy HTML`, `Download HTML`) inside `.html-result__actions`.

## 6. Shared component changes

- `src/styles/buttons.css`: Added shared `.button-destructive` variant consumed by `DeleteDialog` (History + Recent sidebar) and `HistoryList` bulk delete bar.
- `src/features/scrape/components/history/delete-dialog.tsx`: Shared dialog now renders `.button-destructive` for confirmation.
- `src/features/scrape/components/progress/stage-list.tsx` + `src/styles/progress.css`: Shared across all four extraction modes via `DetailView` → `ProgressView` → `StageList`.
- `src/components/ui/knowns/popover.tsx` and `src/components/ui/knowns/tooltip.tsx`: Reused directly without modification in `HtmlResultView`.

## 7. Removed presentation code

- `copy.crawlResult.scopeLimit`, `copy.crawlResult.sitemap.legend`, `copy.crawlResult.sitemap.hideOtherLinks` (`src/config/copy-crawl.ts`).
- `copy.htmlResult.previewNote`, `copy.designResult.provenanceSummary` (`src/config/copy.ts`).
- `fidelityNote` helper and `report` prop in `src/features/scrape/components/results/html/html-preview-panel.tsx`.
- `.html-preview__notes` and `.html-preview__note` (`src/styles/html-result.css`).
- `.token-footer` and `.token-footer__summary` (`src/styles/design-tokens-layout.css`, `design-tokens-view.tsx`).
- `.crawl-sitemap__footer`, `.crawl-sitemap__footer-text`, `.crawl-sitemap__footer-action` (`src/styles/crawl-sitemap.css`, `crawl-sitemap-graph.tsx`).
- Negative-margin active-row hacks in `src/styles/progress.css`.

## 8. Information hierarchy decisions

- **Primary workspace & result surfaces**: Keep only actionable controls, real counts, credit ceiling (`Up to N credits`), primary actions, stage status, and material limitations (incomplete crawl notice, omitted preview assets indicator).
- **Contextual disclosures**: Moved HTML preview security/isolation details and omitted-asset explanation into an accessible toolbar `Popover`; replaced verbose Sitemap prose with visual line samples and an integrated `Page links (N)` toggle inside the canvas overlay.
- **Preserved documentation & metadata**: Detailed credit settlement remains in `faq-content.ts`; detailed design measurement coverage remains in `DesignTokenModel` and generated `DESIGN.md` prose.

## 9. Upstream references inspected

Repositories were shallow-cloned (`--depth 1 --filter=blob:none --sparse`) into `%TEMP%\crawlsel-ui29-research` during implementation, inspected directly, and deleted afterward. No upstream code was copied verbatim and no new dependencies were added.

| Source | Inspected Commit / Version | License | Compatibility & Decision |
| --- | --- | --- | --- |
| `shadcn-ui/ui` | `00d00f6a6c64c5854dcfa5be1351d9f00c57383c` | MIT | Inspected button variants, `AlertDialog` composition, and `Popover` structure. Crawlsel already uses `.button-*` CSS in `buttons.css`, a custom focus-restoring `DeleteDialog`, and Knowns `Popover`; adapted the semantic `destructive` + `secondary` confirmation pattern and popover layout without installing Radix dependencies. |
| `xyflow/xyflow` | `762270c4788104322c3f77c6ef6e0203f9cc8eb6` | MIT | Inspected `<Panel position="bottom-left" />` overlay pattern for viewport-independent canvas UI. Adapted the absolute viewport-anchored overlay pattern inside `.crawl-sitemap__viewport` outside `.crawl-sitemap__world` without installing React Flow. |

## 10. Relevant upstream source files and implementation patterns

- `shadcn-ui/ui` `apps/v4/registry/new-york-v4/ui/button.tsx` (`buttonVariants` `destructive` variant): Confirmed separating `destructive` from `default` primary styling.
- `shadcn-ui/ui` `apps/v4/registry/new-york-v4/ui/alert-dialog.tsx` (`AlertDialogAction`, `AlertDialogCancel`): Confirmed neutral/outline cancel paired with semantic action styling.
- `shadcn-ui/ui` `apps/v4/registry/new-york-v4/ui/popover.tsx` (`PopoverHeader`, `PopoverTitle`, `PopoverDescription`): Confirmed compact title + concise description hierarchy inside a floating dialog panel.
- `xyflow/xyflow` `packages/react/src/components/Panel/index.tsx` (`Panel`): Confirmed placing viewport-independent overlays as siblings of the transformed graph world inside the bounded viewport container.

## 11. Preserved extraction and billing behavior

- `estimateExtractionCredits`, `PRICING_CATALOG`, reservation/settlement/refund ledger functions, and `SCRAPE_LIMITS` were not modified.
- Crawl engine (`engine.ts`), crawl handler (`handler.ts`), and `maxPages` enforcement were not modified.
- Design measurement (`capture/evidence.ts`, `design/model.ts`) and AI enrichment/synthesis (`design/generate.ts`, `md-render.ts`) were not modified.
- Deletion authorization, artifact outbox cleanup, and `useDeleteFlow` mutation logic were not modified.
- HTML preview refresh (`useHtmlPreview`) continues issuing read-only `GET /api/scrape/:id/preview` requests with no job/credit side effects.

## 12. Preserved security boundaries

- `HtmlPreviewFrame` retains `sandbox=""` and `referrerPolicy="no-referrer"`; `preview_html` CSP/sanitization and `GET /api/scrape/$id/preview` ownership checks remain untouched.
- Omitted assets are never auto-fetched or embedded; only persisted `detail.metadata.preview.omittedResources` counts are displayed.
- Client-side `hasRemainingKnownCrawlPages` never executes user-supplied `urlRegex` (skips link-remaining inference when `urlRegex` is non-empty) and validates links strictly via `isCrawlScope`.
- No private storage URLs or credentials are exposed in UI copy or popovers.

## 13. Modified and removed files

**Modified source files (17)**:
- `src/config/copy.ts`
- `src/config/copy-crawl.ts`
- `src/features/billing/components/workspace-credit-bar.tsx`
- `src/features/scrape/components/history/delete-dialog.tsx`
- `src/features/scrape/components/history/history-list.tsx`
- `src/features/scrape/components/progress/stage-list.tsx`
- `src/features/scrape/components/results/crawl/crawl-result-view.tsx`
- `src/features/scrape/components/results/crawl/crawl-sitemap-graph.tsx`
- `src/features/scrape/components/results/crawl/crawl-summary.tsx`
- `src/features/scrape/components/results/design/tokens/design-tokens-view.tsx`
- `src/features/scrape/components/results/html/html-preview-panel.tsx`
- `src/features/scrape/components/results/html/html-result-view.tsx`
- `src/styles/buttons.css`
- `src/styles/crawl-sitemap.css`
- `src/styles/design-tokens-layout.css`
- `src/styles/html-result.css`
- `src/styles/progress.css`

**Modified test files (7)**:
- `src/features/scrape/components/workspace/workspace-auth.test.tsx`
- `src/features/scrape/components/history/history-ui.test.tsx`
- `src/features/scrape/components/results/crawl/crawl-result-view.test.tsx`
- `src/features/scrape/components/results/crawl/crawl-sitemap-graph.test.tsx`
- `src/features/scrape/components/results/design/tokens/design-tokens-view.test.tsx`
- `src/features/scrape/components/progress/progress-view.test.tsx`
- `src/features/scrape/components/results/html/html-result-view.test.tsx`

**Created report (1)**:
- `docs/UI-29-interface-polish-and-information-hierarchy.md`

**Deleted files**: None (obsolete code/styles/copy removed inline from the files above).

## 14. Verification commands and actual results

| Command | Result | Scope & Notes |
| --- | --- | --- |
| `bunx --no-install tsc --noEmit` | **PASS** (exit 0) | Full TypeScript check after final edit. |
| `bunx --no-install biome check <24 touched files>` | **PASS** (exit 0) | 24 files checked, 0 errors, 0 warnings after final edit. |
| `bunx --no-install biome check src --max-diagnostics=5` | **FAIL (pre-existing, unrelated)** | 612 files checked; 1 pre-existing CRLF formatting error in untouched `src/features/landing/hooks/use-typewriter.ts`. Zero findings in UI-29 files. |
| `bunx --no-install vitest run workspace-auth.test.tsx crawl-result-view.test.tsx pricing-workspace.test.tsx` | **PASS** (3 files, 25 tests) | Run after final edit to `workspace-auth.test.tsx` and `crawl-result-view.test.tsx`. |
| `bunx --no-install vitest run ...` (12 sibling/target suites in `task-183`) | **PASS** (12 files, 76 tests) | Passed for `html-result-view.test.tsx` (12), `design-result-view.test.tsx` (8), `html-preview-frame.test.tsx` (5), `progress-view.test.tsx` (5), `design-tokens-view.test.tsx` (4), `result-boundary.test.tsx` (5), `history-ui.test.tsx` (8), `crawl-sitemap-graph.test.tsx` (9), `catalog.test.ts` (4), `app-sidebar.test.tsx` (4), `use-delete-flow.test.tsx` (6), `progress.test.ts` (6). Combined with the 3-file final run: 15/15 files, 101/101 tests passing. |
| `bun run build` | **PASS** (exit 0, 1.64s) | Client + SSR production bundles built after final edit; pre-existing `/images/agents/provider-bottom-glow.svg` runtime asset warning unchanged. |
| `rg -o "button-destructive\|crawl-sitemap__legend\|html-preview-info\|result-info-button\|progress-step__icon" dist/client/assets/globals-BcxNvnPE.css` | **PASS** (exit 0) | Confirmed all 5 new/updated CSS selector groups emitted in production CSS bundle. |
| `rg -n "<obsolete strings>" src/` | **PASS** | Zero remaining production occurrences; only negative assertions in tests. |
| `bun run knip` | **FAIL (pre-existing)** | After making `hasRemainingKnownCrawlPages` private, zero unused exports exist in any UI-29 file; failures are pre-existing in untouched files. |

## 15. Acceptance criteria matrix

| Acceptance Criterion | Status | Evidence |
| --- | --- | --- |
| Crawl composer displays concise dynamic max credit estimate | PASS | `workspace-credit-bar.tsx`, `workspace-auth.test.tsx` (`Up to 10 credits`, `Up to 20 credits`). |
| Verbose crawl reservation sentence removed from composer | PASS | `workspace-credit-bar.tsx`, `rg` audit clean. |
| Redundant crawl-limit copy removed from result summary | PASS | `crawl-summary.tsx`, `copy-crawl.ts`, `crawl-result-view.test.tsx`. |
| Material crawl incompleteness remains appropriately communicated | PASS | `hasRemainingKnownCrawlPages` + `limitReachedNotice` / `incompleteQueueNotice` tested in `crawl-result-view.test.tsx`. |
| Residual measurement summary removed from Design Tokens | PASS | `design-tokens-view.tsx`, `design-tokens-layout.css`, `design-tokens-view.test.tsx`. |
| Underlying measurement evidence remains intact | PASS | `DesignTokenModel`, `ScopedDesignTokens.provenance`, `md-render.ts` untouched; test asserts `model.measurementProvenance.elements > 0`. |
| Pending, active, completed, and failed stage indicators share consistent geometry | PASS | `stage-list.tsx`, `progress.css` (`20×20` fixed `.progress-step__icon`, uniform row padding, `20px` title line-height); visual browser inspection pending. |
| Spinner animation does not change indicator position | PASS | Rotation applied solely to inner `16×16` `.progress-step__spinner`; visual frame-by-frame inspection pending. |
| Delete confirmation uses semantic destructive red styling | PASS | `.button-destructive` in `buttons.css`, `delete-dialog.tsx`, `history-list.tsx`; verified in `workspace-auth.test.tsx` and `history-ui.test.tsx`. |
| History and Recent continue using shared deletion behavior | PASS | `DeleteDialog` and `useDeleteFlow` shared identically by `AppSidebar` and `HistoryList`; `app-sidebar.test.tsx` and `use-delete-flow.test.tsx` pass. |
| Sitemap connection explanations replaced with compact legend | PASS | `.crawl-sitemap__legend` inside `.crawl-sitemap__viewport`, `crawl-sitemap-graph.test.tsx`. |
| Observed-link functionality remains intact | PASS | `Page links (N)` toggle inside legend toggles dashed secondary edges (`crawl-sitemap-graph.test.tsx`). |
| HTML Preview technical information uses compact accessible disclosure | PASS | `InfoIcon` trigger + `Tooltip` + `Popover` in `html-result-view.tsx`, verified in `html-result-view.test.tsx`. |
| Material omitted-asset information remains discoverable | PASS | `N asset(s) omitted` trigger label + `N asset(s) were omitted from this preview.` inside popover (`html-result-view.test.tsx`). |
| Preview security remains unchanged | PASS | `HtmlPreviewFrame` (`sandbox=""`, `referrerPolicy="no-referrer"`) and server preview route untouched. |
| No unrelated functionality is modified | PASS | Scope excludes FIX-09, FIX-10, UI-30, UI-31; diff restricted to targeted UI/copy/CSS/test files. |
| Confirmed obsolete presentation code is removed | PASS | Unused copy keys, CSS blocks, and helpers removed and verified via `rg` and `knip`. |
| Manual visual and interactive browser verification | NOT VERIFIED | Excluded per phase verification rules (no automated screenshot Browser QA or live credit extraction). |

## 16. Pending manual acceptance checks

1. Visually verify progress indicator center alignment across `queued → capturing → extracting → generating → saving → completed/failed` transitions (including multi-line descriptions and `prefers-reduced-motion: reduce`).
2. Visually inspect `.button-destructive` contrast, hover, active, disabled, and keyboard focus states on dark elevated dialogs (`DeleteDialog`) and the History selection bar.
3. Verify Crawl Website composer bottom-row wrapping with `Up to N credits` across narrow viewports and sidebar expanded/collapsed states.
4. Inspect Sitemap bottom-left `.crawl-sitemap__legend` legibility over the dot-grid canvas during pan, zoom, and expanded mode, plus keyboard/mouse/touch toggling of `Page links (N)`.
5. Inspect HTML Preview toolbar alignment, `3 assets omitted` trigger layout, and `Popover` positioning/dismissal across mouse, keyboard (`Tab`/`Escape`), and touch viewports.

## 17. Remaining limitations

- Manual browser visual and interactive verification was not executed in this phase (per Section 15 rules prohibiting automated screenshot Browser QA and unnecessary live credit consumption).
- When a crawl is configured with a non-empty `urlRegex` and `counts.queued === 0`, the client summary intentionally avoids evaluating untrusted regex patterns on `outgoingPages` to determine unvisited link eligibility, relying instead on persisted `counts.queued > 0` for incomplete status.
- Pre-existing repository lint issue in `src/features/landing/hooks/use-typewriter.ts` and pre-existing `knip` diagnostics in untouched modules remain outside UI-29 scope.

## 18. Commit hashes

- `0b300fa` — `feat(ui): add semantic destructive button variant for delete confirmations`
- `47aee91` — `refactor(composer): simplify crawl credit estimate copy`
- `232bfe8` — `refactor(crawl): refine crawl summary and add compact sitemap legend`
- `7203a25` — `fix(progress): align stage indicators across all extraction states`
- `ec6ed84` — `refactor(results): move HTML preview info to popover and remove design token summary`
- Completion report commit: committed as `docs(ui-29): record interface polish and information hierarchy report` on `main` (check `git log -1`).
- No push performed (`git push` omitted per Section 18 instructions); `docs/prompts/p1.md` and `docs/prompts/p2.md` remain uncommitted.

## 19. Final implementation status

**COMPLETE** (for UI-29 code, CSS, copy, and automated unit/typecheck/lint/build verification; manual browser visual/interactive acceptance remains pending as recorded in Section 16).
