# UI-24 — Global Error UI Polish & Design System Alignment

Date: 2026-12-28

## A. Implementation status

**COMPLETE** for the UI-24 refinement scope. The existing panel-based failure composition is preserved; its surface, typography, iconography, diagnostic presentation, recovery controls and focus styling were refined to match the Wonder-derived design system. The diagnostic hierarchy now reports the persisted error code and failed stage directly (no disclosure), stale Evvibe-derived notice styling was replaced with the shared Crawlsel notice, and the destructive hairline was centralized into one token. Typecheck, lint, targeted tests and the production build pass. Live visual/browser verification was **not** performed (see Sections H and J).

## B. Existing visual problems

| Problem found | Why it was inconsistent |
| --- | --- |
| `.error-card` painted the whole panel `--color-danger-subtle` (`#2a1414`) with a saturated red border | Every other result surface (`design-md-surface`, `crawl-split`, `html-source-panel`, `images-result__grid`) is a neutral `--color-bg-elevated` / `--color-bg` plate with a hairline border. The error panel read as a foreign, differently-themed block. |
| Title was a plain `h2` with no icon, no container, and a 20px inset padding | The header, composer, progress panel and result toolbars all pair an icon container with the first line of content; the panel had no anchor for the eye. |
| Error code was hidden behind `<details><summary>Technical detail</summary>` | Crawlsel is developer-oriented; the code is the single most useful fact and was the only field requiring an extra interaction. |
| "Retry available in Ns." was hardcoded English in the component while the rest of the copy lives in `copy.ts` | Mixed copy ownership; the string could not be revised with the rest of the product copy. |
| Buttons inherited the global `:focus-visible { outline: 2px solid var(--color-accent) }` | A full-width purple outline on a neutral panel read as a second error accent. Result toolbars and token controls already override focus with `1.5px var(--ring)`. |
| Duplicate failure surfaces: `<p className="notice notice--error">` in `detail-view`, `images-result-view`, `crawl-result-view` and `html-result-view` each hand-rolled a paragraph where the shared `Notice` component exists | Same error semantics rendered by three different implementations; the HTML copy notice additionally used a warning-coloured box (`--color-warning`) for a failure. |
| `crawl-detail__notice--error` used `--color-danger` as body text | Destructive text is used for icons/indicators elsewhere; body copy in `--color-fg` is the established pattern (`notice--error`). |

## C. Evvibe comparison

- **Repository:** `https://github.com/ghazyAlghifari508/everythings-vibe` (recorded in `PROJECT.md` and `docs/P00-migration-blueprint.md`).
- **Inspected commit:** `f344c106fcc4e61d9af98e88b09b4118fd363825` ("Merge pull request #82 … feat: integrate P1-P16 product work and final audit").
- **Relevant source files:** `src/features/scrape/components/scrape-error-card.tsx`, `src/features/scrape/utils/scrape-error-presentation.ts`, `src/features/scrape/components/scrape-progress.tsx`, `src/features/scrape/components/scrape-progress-images.tsx`, `src/features/scrape/components/images-failure-summary.tsx`, `src/features/scrape/components/crawl-result.tsx`, `src/app/globals.css` (design tokens).

**Confirmed similarities**

- Crawlsel's `presentScrapeError` derives from Evvibe's `resolveScrapeErrorBase`: same sanitizer (`STACK_TRACE_MARKERS`, 240-char one-line limit), same retry-hint idea, same `retryAfterExpiresAt` / `retryAfterRemaining` pair. This is an intentional adaptation recorded in `docs/P00-migration-blueprint.md:245` ("**ADAPT** … Keep honest data sources; restyle; copy layer").
- Both cards offer a primary retry and a secondary "use another URL" action, and both keep technical detail in a `<details>` disclosure.

**Confirmed differences**

- Evvibe's card is not a panel: it is a flat `<div className={cn("min-w-0", className)}>` with no border, radius, or background, rendered inside the progress section behind `border-t border-graphite`. Crawlsel's `.error-card` box is a Crawlsel addition, not an inherited Evvibe element.
- Evvibe uses Hugeicons (`Alert02Icon`, `RefreshIcon`, `Loading02Icon`) and Tailwind classes (`text-snow`, `text-fog`, `border-graphite`, `bg-onyx`, `focus-visible:ring-indigo`). Crawlsel uses Phosphor icons and CSS classes built on Wonder tokens; no Evvibe class, colour value or icon survives in the current implementation.
- Evvibe's test suite uses Indonesian user copy; Crawlsel uses English copy in `copy.ts`.
- The `.error-card` CSS block was introduced in this repository's own Wonder migration commits (`607bc0c`, `96b117d`), not copied from Evvibe.

**Direct copying:** **Not established.** The presentation *logic* is an acknowledged adaptation, but the visual implementation was authored locally. The similarity that remained — a destructive-tinted panel with disclosed diagnostics — was a Crawlsel styling decision, and it is what this phase corrects.

## D. External reference research

| Reference | Version/commit | Source file | Pattern studied | Adaptation |
| --- | --- | --- | --- | --- |
| shadcn/ui | `42c55c5e1be513ae0229df1a328816b6bd116e62` | `apps/v4/registry/new-york-v4/ui/alert.tsx` | Destructive alert on a neutral `bg-card` plate, destructive only on icon/title, description at `destructive/90`, no coloured panel fill | Panel now uses `--color-bg-elevated`; destructive colour limited to a 28px icon container and a hairline border; guidance text in `--color-fg-secondary` |
| shadcn/ui | same | `apps/v4/registry/new-york-v4/ui/button.tsx` | `focus-visible:ring-[3px] ring-ring/50` plus a ring border; variants are colour-only, no per-context buttons | Added one `:focus-visible` override for `.button-*` using `1.5px var(--ring)`; no new button component |
| shadcn/ui | same | `apps/v4/registry/new-york-v4/ui/collapsible.tsx` | Disclosure only for genuinely verbose content | Used as the justification to *drop* the disclosure for a single short code and stage |
| Wonder.design | captured in `DESIGN.md` / `DESIGN.html` (376fb5f) | captured stylesheet | Neutral `#0d0d0d`/`#141414` surfaces, `rgba(255,255,255,0.07)` hairlines, 10px cards, 8px controls, `--foreground-secondary` at 70% | Panel uses `--radius-cards`, `--color-border-subtle`, `--color-fg-secondary`; no new radius or colour family introduced |
| Knowns UI | vendored in `src/components/ui/knowns` | `tooltip.tsx`, `button.tsx`, `accordion.tsx` | `focus-visible:ring-2 ring-ring/50` neutral focus; accordion disclosure for verbose-only content | Focus override aligns with the same neutral ring; Knowns primitives reused where they already fit (buttons, tooltip) |

## E. Visual changes

| Element | Previous implementation | Refined implementation | Reason |
| --- | --- | --- | --- |
| Panel background | `--color-danger-subtle` fill (`#2a1414`) | `--color-bg-elevated` (`#141414`), same as `design-md-surface` and `crawl-split` | One neutral plate family across results; failure signalled by border + icon |
| Border | `1px` literal `color-mix(--color-danger 32%)` | `1px var(--color-danger-border)` (new root token, same colour) | Single destructive hairline token for error card, notices, images panel, crawl notice, DESIGN.md error strip |
| Radius | `--radius-cards` | `--radius-cards` (unchanged) | Already matches other result panels |
| Padding | `--spacing-20` uniform, no internal rhythm | `--spacing-20` outer, `display:grid` with `--spacing-12` gaps | Removes ad-hoc `margin-top`s while keeping the same outer size |
| Typography | `--font-heading` `--text-subheading` semibold title; unbounded guidance | Same title step, `text-wrap: balance`; guidance `--text-body-sm` / `--leading-body-sm` in `--color-fg-secondary`, `text-wrap: pretty` | Clear hierarchy without a larger heading; readable secondary description |
| Iconography | None | 28px `--radius-md` container, `--color-danger-subtle` fill, 16px `WarningCircleIcon` in `--color-danger`, aligned with the heading block | Small, unobtrusive failure marker consistent with `result-header__icon` and `empty-state__icon` |
| Technical information | `<details>` disclosure with `Error code: X` | Always-visible definition list: `ERROR CODE` + code (mono, `--text-caption`), `FAILED AT` + stage label when a real stage is persisted | Developer-oriented; progressive disclosure reserved for verbose diagnostics, of which there are none |
| Retry hint | Raw `<p>` with hardcoded English countdown | `copy.detail.retryAvailableIn()` plus the shared retry-policy hint when both apply; `--text-caption` in `--color-fg-secondary` | Copy ownership restored; no duplicate failure message |
| Recovery buttons | `button-primary` + `button-secondary` (unchanged) | Same classes, same order, `--spacing-8` gap, one wrapping row | Retry is not destructive; no new button component or destructive styling |
| Focus states | Global 2px `--color-accent` outline on all three buttons | `.button-primary/.button-secondary/.button-ghost:focus-visible` → `1.5px var(--ring)`, offset 2px | Matches result toolbars/token controls; still fully visible, never disabled globally |
| Inline error notices | Three hand-rolled `<p className="notice notice--error">` + a warning-coloured `html-result__notice` | Shared `<Notice tone="error">` everywhere; `html-result__notice` rule deleted | One authoritative notice implementation |
| Crawl page failure notice | `--color-danger` body text | `--color-fg` body text on `--color-danger-subtle` | Destructive colour reserved for indicators |

## F. Preserved structure and functionality

- The error panel remains a full-width, left-aligned section inside `.detail__top`, directly under the shared `ResultHeader` and above the mode-specific result boundary. No centering, no empty-state composition, no illustration.
- `presentScrapeError` remains the single classification source; retry eligibility still comes from `resolveScrapeRetryDecision`, and the button stays enabled during a cooldown or a full queue so the server remains the retry authority.
- Retry still posts to `POST /api/scrape/:id/retry` through the unchanged `retryScrape` client; the secondary action still links to `/scrape?mode=<failing mode>`.
- Cooldown countdown, retry-error notice, session-expiry recovery (FIX-04), progress transitions, credits and artifact retrieval are untouched.
- Partial results still render through `ResultBoundary` for failed crawls and failed image runs; DESIGN.md enrichment limitations and HTML preview/source fallbacks keep their existing notices.

## G. Extraction mode coverage

| Mode | Surface refined |
| --- | --- |
| Scrape HTML | Shared `ErrorCard` (fatal), `Notice`-based HTML copy failure, HTML preview/source error states, DESIGN fallback note styling unchanged |
| Generate DESIGN.md | Shared `ErrorCard` (fatal), `design-md-surface__error` border now uses the shared destructive token, `DesignEnrichmentNotice` unchanged |
| Scrape Images | Shared `ErrorCard` (fatal), `images-failures__panel` now neutral with destructive hairline, copy/download failures now `<Notice tone="error">` |
| Crawl Website | Shared `ErrorCard` (fatal), crawl overview partial/all-failed notices, `crawl-detail__notice--error`, download failure now `<Notice tone="error">` |

## H. Verification

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `bunx --no-install tsc --noEmit` | Pass |
| Lint (changed paths) | `bunx --no-install biome check src/features/scrape src/config/copy.ts src/styles` | Pass |
| Lint (repo) | `bunx --no-install biome check src` | **Pre-existing failure** in untouched `src/features/landing/hooks/use-typewriter.ts` (CRLF formatting, last changed in `5a295fd`); not caused by this phase |
| Error card contract test | `bunx --no-install vitest run src/features/scrape/components/progress/error-card.test.tsx` | Pass (4 tests) |
| Affected component tests | `bunx --no-install vitest run …images-result-view / html-result-view / crawl-result-view / design-result-view / result-boundary / workspace-auth` | Pass |
| Production build | `bunx --no-install vite build` | Pass |
| Live visual rendering | not run | **NOT VERIFIED** |

Runtime rendering in a real browser (contrast, spacing, wrapping, 320/768/1440 widths, collapsed sidebar) was not verified; the prompt forbids automated screenshot QA. No extraction job was created and no provider quota was consumed. The existing stored failed images row (`CAPTURE_FAILED` at `capturing`) was inspected only through the persisted metadata contract, not rendered.

## I. Repository changes

Created:

- `src/features/scrape/components/progress/error-card.test.tsx`
- `src/styles/error-card.css`

Modified:

- `src/features/scrape/components/progress/error-card.tsx`
- `src/features/scrape/types/error-presentation.ts`
- `src/features/scrape/components/detail/detail-view.tsx`
- `src/features/scrape/components/results/images/images-result-view.tsx`
- `src/features/scrape/components/results/crawl/crawl-result-view.tsx`
- `src/features/scrape/components/results/html/html-result-view.tsx`
- `src/config/copy.ts`
- `src/styles/tokens.css`, `buttons.css`, `notices.css`, `progress.css`, `images-failures.css`, `crawl-explorer.css`, `design-result.css`, `design-tokens-layout.css`, `html-result.css`, `globals.css`

Deleted:

- The `.error-card` block in `progress.css` (moved to `error-card.css`, disclosure rules removed).
- `.html-result__notice` (replaced by the shared notice).

Dependency changes: none.

Commits: `5808cab` refactor(errors), `2ff9de0` test(errors), and this report commit.

## J. Remaining limitations

1. **No live visual verification.** The panel's real rendering at each breakpoint, the 28px icon alignment against the Uncut Sans title, and long error codes (e.g. `PLAN_ENTITLEMENT_EXCEEDED`) on 320px screens were reasoned from CSS, not observed.
2. **Failed-stage label dependency.** The `FAILED AT` row reuses the mode's own lifecycle stage from `buildProgressView` and only renders when a stage with that persisted status actually exists and is marked failed. When the persisted stage is not part of the mode's lifecycle (or is only `queued`), the row is omitted rather than naming a stage that never ran.
3. **FIX-02 scope untouched:** enrichment-only limitations, `DesignEnrichmentNotice` and the token model are unchanged by this phase.
4. **Push deferred** per Section 28; commits stay local on `main` (`main` is 3 commits ahead of `origin/main`).
