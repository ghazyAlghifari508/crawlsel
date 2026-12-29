# UI-28 — Images Gallery & Shared Extraction Progress Refinement

Completion report for the presentation-layer refinement of the Scrape Images gallery and the shared extraction progress component. Scope was limited to presentation, copy, CSS, and the minimal component logic required to make the existing behavior truthful; no extraction engine, backend handler, storage, auth, billing, or schema code was changed.

## 1. Initial repository state

- Branch: `main` at `4a816a0` (`docs(prompts): update implementation phase briefs`), tracking `origin/main`.
- Pre-existing user-owned modification: `docs/prompts/p2.md` was already modified in the working tree before UI-28 work began (782 insertions / 472 deletions relative to `HEAD`). It was read for requirements and **left untouched and uncommitted** throughout.
- No other uncommitted changes existed at the start.
- Clean baseline checks were not assumed: repository lint was known to fail on `.agents/skills` and CRLF formatting in `src/features/landing/hooks/use-typewriter.ts`; one pre-existing integration test failure was known in `src/features/scrape/services/html/handler-failures.integration.test.ts:131` (`content-capture` vs `browser-init`). Neither is related to UI-28 and neither was modified.

## 2. Relevant previous implementation findings

- **FIX-03** (`docs/FIX-03-images-extraction-reliability.md`): confirmed no ZIP/bulk download implementation exists in Crawlsel (searched `src/`, `package.json`, `docs/P06-scrape-images.md` for `zip|ZIP|archive|JSZip|archiver|fflate`; none found). Image extraction handler sets `capturing` → `extracting` → completed, with no `saving` stage.
- **FIX-05** (`docs/FIX-05-implementation-audit-and-security.md`): findings 13/14 (Images gallery presentation and progress indicator polish) were assigned to UI-28. Artifact retrieval is owner-scoped through `/api/scrape/:id/artifact/:artifactId`; no public R2 URLs are exposed.
- **FIX-06** (`docs/FIX-06-html-result-regression-and-preview.md`): re-confirmed no multi-image/ZIP export endpoint exists; a fake "Download images" action was deliberately avoided in that phase for the same reason.
- **UI-26** (`docs/UI-26-workspace-layout-foundation.md`): introduced the shared `ResultHeader` and had already removed the duplicate "Image gallery" heading and repeated domain link in commit `2db1334`. Verification of the current tree confirmed `ImagesResultView` renders no heading and no domain link.
- **UI-24** (`docs/UI-24-global-error-ui-polish.md`): established the shared error card and result-boundary presentation preserved by this phase.
- **FIX-08** (`docs/FIX-08-design-intelligence-upgrade.md`): design mode's real stages include `ai-enrichment` (activity string `"AI enrichment is analyzing..."` in `design/generate.ts:146`), preserved unchanged in `buildProgressView`.
- **UI-21 / UI-22**: standalone reports are not present in `docs/`. Their relevant behavior (result header/workspace foundation and error UI) was inspected directly in code and through UI-24/UI-26 documentation instead. This is recorded as a documentation limitation, not a code gap.

## 3. Actual Images result rendering path

```
/_app/scrape/$id  (src/routes/_app.scrape.$id.tsx)
  └─ DetailView (src/features/scrape/components/detail/detail-view.tsx)
       ├─ ResultHeader (shared website identity header)
       ├─ ProgressView (only while status is non-terminal)
       ├─ ErrorCard (when status === "failed")
       └─ ResultBoundary (src/features/scrape/components/detail/result-boundary.tsx)
            └─ ImagesResultView (src/features/scrape/components/results/images/images-result-view.tsx)
                 ├─ toolbar (count / partial failure / format + type filters / reset)
                 ├─ ImagesFailureSummary (notice variant inside toolbar; empty variant when all failed)
                 ├─ grid of ImageCard
                 │    └─ ImagePreview + filename/meta/format/actions
                 └─ footer progressbar + "Load N more" (batch size 12)
```

The active Images result component is `ImagesResultView`, not any legacy gallery component. `ScrapeDetail.images` supplies persisted image rows; `ScrapeDetail.artifacts` supplies byte length and `artifactId`. Preview and download URLs are built with `artifactUrl(detail.id, artifactId)` / `artifactUrl(detail.id, artifactId, { download: true })`.

## 4. Actual shared extraction progress rendering path

```
/_app/scrape/$id
  └─ DetailView
       ├─ useScrapeStatus (polls every 1500 ms; stops at terminal completed/failed)
       ├─ ResultHeader
       ├─ ProgressView  ← shared by all four modes
       │    ├─ summary button: current stage label + segmented bar + disclosure chevron
       │    └─ StageList: rail, per-stage StageIcon, label, description, facts
       └─ ResultBoundary / ErrorCard once terminal
```

`buildProgressView(current)` in `src/features/scrape/types/progress.ts` converts the persisted `ScrapeStatus` into per-mode `StageView[]` (`done | active | pending | failed | unavailable`). `ProgressView` is rendered only for non-terminal statuses, so terminal states stop showing any active indicator; `useScrapeStatus` also stops polling at terminal states. Disclosure state lives in `ProgressView`'s local `expanded` state and is not reset by polling updates.

## 5. Relevant upstream source research

Actual source was fetched and inspected during this phase; no code was copied, and no dependency was added.

| Source | Commit | License | What was inspected | Adaptation |
| --- | --- | --- | --- | --- |
| Immich | `9fb8ce76f51f86d7d84e876dc7628e8fc3f00278` | AGPL-3.0 (reference only, not copied) | `web/src/lib/components/assets/thumbnail/Thumbnail.svelte`, `ImageThumbnail.svelte`, `Image.svelte`, `asset-viewer/DetailPanel.svelte` | Confirmed the pattern of explicit loading/loaded/errored states, a dedicated fallback instead of the browser broken-image icon, `loading="lazy"`, fixed preview box, and truncated filename with `title`. Reimplemented independently in Crawlsel's own components/CSS. |
| React Photo Album | `30ea99db82b632fd8d8a3b2687cfe209fdd8ed15` | MIT | `src/static/PhotoComponent.tsx`, `src/static/Component.tsx`, `src/client/hooks/useContainerWidth.ts`, `src/styles/modules/common.css`, `src/types.ts` | Confirmed that a CSS Grid with responsive `minmax` columns and `aspect-ratio` preview boxes is sufficient; no container-width JS or new dependency was needed because the existing CSS Grid already adapts to the workspace width. |
| shadcn/ui | `00d00f6a6c64c5854dcfa5be1351d9f00c57383c` | MIT | `collapsible.tsx`, `tooltip.tsx` | Kept native `button[aria-expanded]` disclosure and `title` tooltips already used in Crawlsel; no Radix dependency was introduced. |
| Eagle | Homepage/product reference | Proprietary | Visual behavior only (thumbnail grid, hover preview, batch save) | Visual reference only; no code or assets used. |
| TanStack Query | Not installed | — | `package.json` / `bun.lock` | Confirmed not a dependency; existing `useScrapeStatus` polling was retained rather than introducing a library. |

## 6. Previous gallery composition

- Toolbar was split into separate filter rows with visible uppercase `FORMAT` / `TYPE` labels, each preceded by a full-width label and a native `<select>` with a generic `All` option.
- Summary read `"N images available"`; filtered read `"Showing X of Y images"`.
- Partial failure notice read `"N images could not be retrieved"` and its toggle was styled as a separate bordered control.
- Each card had a 4/3 preview box with `object-fit: cover` behavior and an `<img>` whose loaded state was hidden via opacity; errors fell back to browser UI in some paths.
- Card body showed format/classification/size before dimensions, and included a permanent `<details>` "source" row containing a short URL beneath every thumbnail.
- No bulk download action existed in the previous implementation (verified against `HEAD` and full `git log -S` history).

## 7. Updated gallery composition

```
Shared ResultHeader (website title + clickable source URL)
[ Toolbar ]
  left:  "102 images" (or "X of Y images" when filtered)
         "4 images couldn't be retrieved" + disclosure toggle (when failures exist)
  right: [All formats ▾] [All types ▾] [Reset filters] (reset only when filtered)
[ Responsive grid of ImageCard ]
  preview box (4/3, centered image, loading output, failure fallback + retry)
  filename (single line, title tooltip)
  dimensions · size
  format · type            [download] [open original] [copy URL]
[ Footer: display progressbar + "Load 12 more images" ]
```

The gallery begins directly with the toolbar; no replacement heading was added. All-failed results still render the dedicated empty failure state outside the toolbar. Empty results and filtered-empty results keep their existing `EmptyState` presentations.

## 8. Thumbnail sizing strategy

- Grid: `grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr))` with `gap: var(--spacing-20) var(--spacing-16)` and `min-width: 0; max-width: 100%` (within the ~180–240 px target range, `auto-fill`, no horizontal overflow). At `max-width: 599px` the gap tightens and controls take full width.
- Preview: fixed `aspect-ratio: 4 / 3`, `display: flex`, centered, restrained padding/border/background; layout does not shift when images load or fail.
- Raster images: `width: auto; height: auto; max-width: 100%; max-height: 100%; object-fit: contain`, with intrinsic `width`/`height` attributes from persisted metadata when available. No upscaling of small rasters.
- Vector images: `.image-card__image--vector` fills the preview bounds (`width: 100%; height: 100%`) so SVGs scale cleanly.
- Existing `loading="lazy"` and `decoding="async"` retained; `LOAD_MORE_BATCH_SIZE = 12` batching unchanged; no new image pipeline or virtualization was introduced.

## 9. Small asset presentation

- Small raster assets (e.g. avatars/icons) render at their natural pixel size centered in the preview box because CSS uses `width: auto; height: auto` with only `max-width`/`max-height` constraints; no `object-fit: cover` cropping or upscaling occurs.
- SVG assets use the vector modifier to fill available bounds, since vectors scale without quality loss.
- Transparent-capable formats (`png`, `webp`, `svg`, `gif`) get a restrained 12 px checkerboard via `.image-card__preview--transparent` (low-opacity neutral conic gradient, not a loud pattern).

## 10. Metadata and source URL presentation

- Filename: derived from the source URL path basename (`imageFilenameFromUrl`), with hostname fallback; if unavailable, `copy.imagesResult.untitledImage` ("Untitled image"). No filename field exists in the persisted manifest, so nothing was invented. Displayed single-line with ellipsis and a `title` tooltip.
- Metadata: `"W × H · size"` from persisted `width`/`height` and artifact `byteLength` (only when present; otherwise `"No verified metadata recorded."`).
- Format/type: compact footer `"FORMAT · classification"` using persisted `format` and `classification`; type is CSS-capitalized.
- Source URL: no longer shown as a permanent row. It remains accessible through the existing **Open original** link (only for `http(s)` URLs, with `title` containing the full source URL) and **Copy image URL** action (`title` includes the URL or the copied state). Stored artifact URLs remain separate and owner-scoped; no private R2 URL is exposed.
- Removed the per-card `<details className="image-card__source">` disclosure and its `.image-card__source` / `.image-card__url` CSS.

## 11. Filter and export behavior

- Format and type filters are native `<select>` controls with accessible labels (`Filter by format`, `Filter by type`) and options `All formats` / `All types`; no visible uppercase decorative labels.
- Filtering still uses the existing client-side predicate on saved gallery items; reset appears only when a filter is active and restores the initial batch size.
- Counts: unfiltered shows the number of successfully retrieved/downloadable images (`summaryAvailable`); filtered shows `"X of Y images"` (`summaryFiltered`) where `Y` is the available count. Failed retrievals are not counted as available.
- Individual download, open original, and copy URL use the existing `downloadStoredImage` / `artifactUrl` paths and error handling; download shows a spinner and disables during the request.
- **Bulk export:** no bulk/ZIP export exists in Crawlsel before or after this phase (see §17 findings and §21 Known limitations). No decorative "Download all" control was added.

## 12. Partial failure presentation

- Compact notice in the toolbar's left column: `"N images couldn't be retrieved"` (singular/plural), where `N` is the actual failed-image count from `detail.images` with `status === "failed"`.
- Disclosure toggle (`aria-expanded`, `aria-controls`) expands the existing failure details panel listing each failed image with its recorded failure code/status; no failure reasons are invented.
- All-failed case (`saved === 0 && failed > 0`) renders the existing dedicated `ImagesFailureSummary` empty variant outside the toolbar; successful images never show per-card warnings.
- Genuinely failed jobs still use the existing global `ErrorCard`; partial failures never present as total failures.

## 13. Removed progress summary icon implementation

- Removed `SummaryIcon` from `src/features/scrape/components/progress/progress-view.tsx` and the `<span className="progress__summary-icon">` wrapper entirely.
- Removed `ProgressSummaryTone` and `summaryTone` from `src/features/scrape/types/progress.ts`; `buildProgressView` now returns `{ stages, summaryLabel, announcement }`.
- Removed `.progress__summary-icon` and its `[data-tone]` rules from `src/styles/progress.css`.
- Removed now-unused icon imports (`ClockIcon`, `CheckCircleIcon`, `CircleNotchIcon`, `WarningCircleIcon`) from `ProgressView`.
- Tests assert `.progress__summary-icon` is absent and the summary button contains exactly one SVG (the disclosure chevron).

## 14. Detailed stage indicator changes

`StageIcon` in `src/features/scrape/components/progress/stage-list.tsx`:

| State | Indicator | Notes |
| --- | --- | --- |
| `done` | `CheckCircleIcon` (regular) | Consistent check for completed stages |
| `active` | `CircleNotchIcon` with `.progress-step__spinner` + `CircleHalfIcon` with `.progress-step__static-active` | CSS swaps animated spinner for static half-circle under `prefers-reduced-motion: reduce` |
| `pending` | `CircleIcon` | Neutral outline circle |
| `failed` | `WarningCircleIcon` | Only rendered when backend records a failed stage |
| `unavailable` | `MinusCircleIcon` | Existing unavailable representation preserved |

Active step keeps `aria-current="step"`. The connected vertical stage rail/list markup, labels, descriptions, and facts are unchanged.

## 15. Active spinner behavior

- `.progress-step__spinner` uses `animation: crawlsel-spin 900ms linear infinite; transform-origin: center;` (the keyframes already existed in `globals.css` and remain in the production bundle).
- Under `@media (prefers-reduced-motion: reduce)`, `.progress-step__spinner` is `display: none; animation: none;` and `.progress-step__static-active` is shown, so active stages remain identifiable without animation.
- Previously the active stage relied only on `.spin` with no reduced-motion static alternative, and the summary rendered a non-spinning `CircleNotchIcon` (the "broken" indicator). The summary spinner is gone; exactly one animated indicator exists for the single active stage.
- Terminal states: `DetailView` unmounts `ProgressView` when status is `completed` or `failed` (the stage list is replaced by results/error), and polling stops at terminal status, so no spinner persists after completion/failure.

## 16. Actual backend stage mapping

`buildProgressView` uses only the persisted stage model per mode (no fabricated stages):

| Mode | Stages (in order) | Backend evidence |
| --- | --- | --- |
| Scrape HTML | `queued`, `capturing`, `extracting`, `saving` | `html/handler.ts` sets `capturing` → `extracting` → `saving` → completed |
| Generate DESIGN.md | `queued`, `capturing`, `extracting`, `generating`, `ai-enrichment`, `saving` | `design/handler.ts` sets `capturing` → `extracting` → `generating` (AI enrichment activity in `design/generate.ts:146`) → `saving` |
| Scrape Images | `queued`, `capturing`, `extracting` | `images/handler.ts` sets `capturing` → `extracting` → completed (no `saving` stage) |
| Crawl Website | `queued`, `capturing` | `crawl/handler.ts` sets `capturing` → completed |

Failures map to `metadata.failedAtStage` written by `jobs/update.ts`; a failed stage is marked `failed` and later stages stay pending. No stage definitions were added or removed in this phase.

## 17. Modified and removed files

Modified (implementation commits `2e776a4`, `8a6ccdd`):

- `src/config/copy.ts`
- `src/features/scrape/components/results/images/image-result-asset.ts`
- `src/features/scrape/components/results/images/image-card.tsx`
- `src/features/scrape/components/results/images/images-result-view.tsx`
- `src/features/scrape/components/results/images/images-failure-summary.tsx`
- `src/styles/image-card.css`
- `src/styles/images-result.css`
- `src/styles/images-failures.css`
- `src/features/scrape/components/results/images/images-result-view.test.tsx`
- `src/features/scrape/components/detail/result-boundary.test.tsx`
- `src/features/scrape/types/progress.ts`
- `src/features/scrape/components/progress/progress-view.tsx`
- `src/features/scrape/components/progress/stage-list.tsx`
- `src/styles/progress.css`
- `src/features/scrape/types/progress.test.ts`
- `src/features/scrape/components/progress/progress-view.test.tsx`

Removed obsolete code/symbols:

- `ProgressSummaryTone`, `summaryTone`, `SummaryIcon`, `.progress__summary-icon` and tone CSS.
- `copy.imagesResult.allOption`, `copy.imagesResult.sizeUnavailable`.
- `images-result__filters` / `images-result__filter` CSS and markup; uppercase filter labels.
- `image-card__source`, `image-card__url` CSS and per-card `<details>` source row.
- `data-loaded` opacity-hiding logic on preview images.
- `SummaryIcon` icon imports from `ProgressView`.

Not modified: extraction handlers, browser-run config, image discovery/fetching, R2/storage, HTML preview engine, DESIGN.md synthesis, design tokens, shared document viewer, crawl engine, auth, DB schema, credits/billing, deployment config. `docs/prompts/p2.md` remains uncommitted and untouched.

## 18. Acceptance criteria matrix

Legend: PASS = implemented and statically verified by code inspection/tests/build; PASS (static) = implementation verified statically, interactive visual check pending (see §20); PASS (N/A) = criterion assumed an artifact that does not exist in the repository.

### Images gallery

| Criterion | Status | Evidence |
| --- | --- | --- |
| Actual active Images result component is identified | PASS | `ResultBoundary` → `ImagesResultView` (§3) |
| Redundant "Image gallery" heading is removed | PASS | Already removed in UI-26 (`2db1334`); current `ImagesResultView` has no heading; no replacement heading added |
| Duplicate website information is removed | PASS | No domain/title/source URL rendered in gallery; shared `ResultHeader` remains |
| Shared website result header is preserved | PASS | `DetailView` still renders `ResultHeader` above results; unchanged |
| Image count is accurate | PASS | `savedGalleryItems` filters `status === "completed"` with artifact; `summaryAvailable(saved)`; filtered `summaryFiltered(visible.length, saved)`; tests assert counts |
| Partial failure information remains available | PASS | `ImagesFailureSummary` notice + disclosure; test asserts `"1 image couldn't be retrieved"` and details toggle |
| Gallery controls use a compact shared toolbar | PASS | `.images-result__toolbar` with left summary/notice and right controls; CSS grid layout |
| Existing format filter remains functional | PASS | Native `<select aria-label="Filter by format">`; test filters by format |
| Existing type filter remains functional | PASS | Native `<select aria-label="Filter by type">`; test filters by type |
| Existing bulk download remains functional | PASS (N/A) | No bulk download existed in `HEAD` or git history (verified `git show HEAD`, `git log -S`, repo grep, FIX-03/FIX-06); nothing was removed or broken. Not added (see §21) |
| Responsive grid uses available workspace width appropriately | PASS (static) | `repeat(auto-fill, minmax(min(100%, 200px), 1fr))`, `min-width: 0`, `max-width: 100%` |
| Image aspect ratios are preserved | PASS | `object-fit: contain`, `width/height: auto`, max constraints, 4/3 box; no `cover` |
| Small raster assets are not unnecessarily enlarged | PASS (static) | No `width: 100%`/`height: 100%` for raster; natural size centered |
| SVG and transparent assets remain usable | PASS | `.image-card__image--vector` fills bounds; `.image-card__preview--transparent` checkerboard; test asserts both classes |
| Metadata presentation is compact | PASS | Filename, `W × H · size`, `FORMAT · type`; tests assert `"321 × 201 · 1.0 KB"`, `"JPG · logo"` |
| Long source URLs no longer dominate image cards | PASS | `<details>` source row removed; URL only in tooltips/actions |
| Existing source URL access remains available | PASS | Open original link (`title` includes URL) + Copy URL action; only http(s) sources get open-original |
| Existing individual image actions remain functional | PASS | Download via `downloadStoredImage`/artifact download URL; copy via clipboard; tests assert download button remains after preview failure |
| Gallery loading and error states remain truthful | PASS | `aria-busy`, `Loading image…` output, decode/network failure fallback + retry; test covers loading → error → retry; no broken browser icon as final state |
| Gallery does not introduce workspace-level horizontal overflow | PASS (static) | Grid min/max constraints and flex-wrap toolbar; visual check pending |

### Extraction progress

| Criterion | Status | Evidence |
| --- | --- | --- |
| Actual shared progress component is identified | PASS | `ProgressView` + `StageList` + `buildProgressView` rendered by `DetailView` (§4) |
| Redundant summary status icon is removed | PASS | No `SummaryIcon`, no `.progress__summary-icon`; test asserts absent |
| No empty summary icon wrapper remains | PASS | Summary button children: label span, tail span (segments + chevron), visually-hidden text; test asserts exactly 1 svg |
| Current stage label remains visible | PASS | `.progress__summary-label` renders `progress.summaryLabel` |
| Segmented progress remains visible | PASS | `.progress__segments` maps stages with `data-state`; test asserts 4 segments `["active","pending","pending","pending"]` |
| Disclosure chevron remains functional | PASS | Button toggles `expanded`; `aria-expanded`, `aria-controls`, chevron open class; existing disclosure tests pass |
| Completed stages use consistent check indicators | PASS | `CheckCircleIcon` for `done` |
| Active stages use appropriate animated indicators | PASS | `CircleNotchIcon.progress-step__spinner` animating `crawlsel-spin`; test asserts spinner + static-active inside active step only |
| Pending stages use neutral outline indicators | PASS | `CircleIcon` for `pending` |
| Failed states remain truthful | PASS | `WarningCircleIcon` only for backend `failed` stage; `ErrorCard` for failed job; `failedAtStage` mapping unchanged |
| Reduced-motion behavior is respected | PASS | CSS swaps spinner for `CircleHalfIcon` static active; existing reduced-motion rules retained |
| Stage updates reflect actual backend state | PASS | `buildProgressView` maps persisted `ScrapeStatus`/`metadata.failedAtStage`; no fabricated stages (§16) |
| Polling does not unnecessarily reset disclosure state | PASS | `expanded` local state not keyed/reset by status updates; `ProgressView` not remounted per poll |
| Terminal states stop active animations appropriately | PASS | `ProgressView` only rendered when non-terminal in `DetailView`; `useScrapeStatus` stops polling at terminal |
| All four extraction modes remain supported | PASS | Shared `DetailView` → `ProgressView`; mode-specific stage definitions unchanged; existing html/design/crawl result tests pass |
| Workspace loading remains distinct from extraction progress | PASS | `BrandLoading` in workspace loading path unchanged; `ProgressView` not used for workspace boot |

### Regression protection

| Criterion | Status | Evidence |
| --- | --- | --- |
| Existing image extraction behavior is preserved | PASS | No changes under `src/features/scrape/services` or `utils/images` |
| Existing artifact authorization remains intact | PASS | No changes to artifact routes/URLs; downloads still use `artifactUrl` owner-scoped paths |
| Existing image exports remain intact | PASS | Per-image download path unchanged; `result-boundary.test.tsx` passes |
| Existing credit semantics remain unchanged | PASS | No billing/credits code touched |
| FIX-06 HTML result behavior is preserved | PASS | `html-result-view.test.tsx` passes (regression run) |
| FIX-07 shared document viewer remains unaffected | PASS | No document-viewer files changed; `document-surface.test.tsx` passes |
| FIX-08 design intelligence changes remain unaffected | PASS | No design synthesis files changed; `design-result-view.test.tsx` passes |
| No unrelated application functionality is modified | PASS | Diff limited to 16 files listed in §17 plus this report |

## 19. Verification commands and actual results

All commands run from the repository root on Windows (Git Bash) after the final edits:

| Command | Result |
| --- | --- |
| `bun run typecheck` | **PASS** — exit 0 (`$tsc --noEmit`) |
| `bunx --no-install biome check <12 changed source/test files>` | **PASS** — exit 0, 12 files checked, no errors |
| `bunx --no-install biome check src --max-diagnostics=10` | **FAIL (pre-existing, unrelated)** — 1 error in `src/features/landing/hooks/use-typewriter.ts` (CRLF/formatting); no errors in UI-28 files |
| `bunx --no-install vitest run src/features/scrape/components/results/images/images-result-view.test.tsx src/features/scrape/components/detail/result-boundary.test.tsx src/features/scrape/components/progress/progress-view.test.tsx src/features/scrape/types/progress.test.ts` | **PASS** — 4 files, 28 tests passed (12 + 5 + 5 + 6) |
| `bunx --no-install vitest run src/features/scrape/components/results/html/html-result-view.test.tsx src/features/scrape/components/results/design/design-result-view.test.tsx src/features/scrape/components/results/crawl/crawl-result-view.test.tsx src/features/scrape/components/shared/document-surface.test.tsx src/features/scrape/components/progress/error-card.test.tsx` | **PASS** — 5 files, 40 tests passed |
| `bun run build` | **PASS** — exit 0; client and SSR bundles built (pre-existing chunk-size warning only) |
| `grep -o "progress-step__static-active\|progress-step__spinner\|image-card__preview--transparent\|images-result__select\|crawlsel-spin\|images-failures__notice-row" dist/client/assets/*.css` | **PASS** — all present in `dist/client/assets/globals-TcLUOokD.css` |
| `git diff --check` | **PASS** — no whitespace errors (CRLF warnings only) |

No live extraction credits were consumed, no production data was manipulated, and no screenshot-based Browser QA was run.

## 20. Remaining manual verification

**Manual visual and interactive verification: NOT VERIFIED.** Not performed in this environment (no browser screenshot QA, no live extraction).

Recommended manual pass in QA-01:

- Images gallery with representative assets: large screenshot, landscape photo, portrait image, small raster avatar, small icon, transparent PNG, SVG, long filename, missing optional metadata, partial retrieval failure, empty result, filtered result with no matches.
- Confirm no heading/domain duplication under the shared result header, toolbar wraps at narrow widths, no horizontal overflow, raster assets are not upscaled, SVG fills bounds, transparent checkerboard is restrained, long URLs are not permanently shown, hover/focus tooltips expose full source URL.
- Progress in all four modes: queued, running, stage transition, completed, failed, retry where supported; verify summary icon absence, segmented bar, chevron toggle preserved across polling, spinner animation, reduced-motion static indicator, and terminal state stopping animations.
- Keyboard and touch checks for toolbar controls, card actions, and progress disclosure.

## 21. Known limitations and blockers

- **No bulk image export exists in the repository.** The brief assumed an existing bulk download/archive action (§7, §17, acceptance criteria). Verification of `HEAD`, full git history (`git log -S`), repository grep, FIX-03, and FIX-06 confirms no ZIP/archive endpoint, library, or "Download all" control ever existed. Adding one would require a backend archive endpoint or multi-download behavior outside this presentation-layer scope (and §31 forbids storage/engine changes; §16 forbids decorative controls), so none was fabricated. The preservation criterion is vacuously satisfied; if bulk export is a product requirement, it needs a dedicated phase.
- **UI-21 / UI-22 standalone reports are absent from `docs/`.** Relevant behavior was verified in code and via UI-24/UI-26 docs.
- **Manual visual verification is pending** (see §20); all "PASS (static)" rows depend on it for final interactive sign-off.
- **Pre-existing lint error** in `src/features/landing/hooks/use-typewriter.ts` (CRLF formatting) is unrelated and untouched.
- **No persistence of disclosure state across reloads** — only across polling updates within the mounted view, matching existing behavior.
- Images manifest has no persisted filename; filename is derived from the source URL basename (documented, not invented).

## 22. Commit hashes

- `2e776a4` — `refactor(images): refine gallery toolbar and image card presentation`
- `8a6ccdd` — `refactor(progress): remove summary icon and fix stage indicators`
- This report is committed in a separate `docs(ui-28)` commit; its hash is the HEAD commit that adds `docs/UI-28-images-gallery-and-progress-refinement.md` (see `git log -1`).
- `docs/prompts/p2.md` remains modified and uncommitted (user-owned).
- No push, no deploy.

## 23. Handoff instructions for QA-01

1. Start from the UI-28 commits (`2e776a4`, `8a6ccdd`, plus the docs commit); do not push/deploy as part of QA-01 unless separately authorized.
2. Run the static checks first: `bun run typecheck`, targeted vitest suites from §19, `bun run build`.
3. Perform the manual visual/interactive matrix in §20 using isolated fixtures or existing stored artifacts; do not consume live credits solely for presentation checks.
4. Verify the four-mode progress flow (HTML, DESIGN.md, Images, Crawl) including reduced-motion emulation.
5. Confirm the known limitation regarding bulk export (no existing endpoint) with product ownership before treating it as a QA defect; do not add a fake control.
6. Confirm `docs/prompts/p2.md` remains uncommitted and no unrelated files were altered.
7. Record QA-01 results in its own report; UI-28 does not proceed to QA-01 automatically.

---

## Explicit answers to the required questions

1. **Which redundant gallery elements were removed?** The standalone "Image gallery" heading and repeated website title/domain (already removed in UI-26 and confirmed absent), the visible uppercase FORMAT/TYPE labels and separate full-width filter rows, the per-card `<details>` short source URL row, and the `"available"` / `"Showing …"` wording redundancy in favor of concise counts.
2. **How are small raster images displayed now?** At natural size, centered inside the 4/3 preview box using `width: auto; height: auto` with only max constraints, so they are not upscaled or cropped; intrinsic width/height attributes are set when metadata exists.
3. **Are image aspect ratios preserved?** Yes. Raster images use `object-fit: contain` with auto sizing and max constraints inside a fixed 4/3 box; no `object-fit: cover` is applied. SVGs intentionally fill the box as vectors.
4. **Are actual image metadata and source URLs still accessible?** Yes. Cards show filename (derived from URL basename or "Untitled image"), dimensions × size, and format · type from persisted data only. The source URL is accessible via the Open original link (http/https only, tooltip shows the full URL) and Copy image URL action (tooltip includes the URL); stored artifact URLs remain owner-scoped and separate.
5. **Are existing filters and downloads functional?** Yes. Format and type `<select>` filters with accessible labels and reset remain functional and tested; individual download, open original, and copy URL remain functional and tested. No bulk download existed to preserve.
6. **How are partial retrieval failures represented?** A compact toolbar-left notice `"N images couldn't be retrieved"` with an `aria-expanded` disclosure toggle revealing the existing failure-details list; all-failed results keep the dedicated empty failure state; per-image warnings are not repeated on successful cards.
7. **Is the summary progress icon completely removed?** Yes — `SummaryIcon`, `ProgressSummaryTone`/`summaryTone`, the `.progress__summary-icon` wrapper, and its CSS were removed; tests assert the element is absent and only the chevron SVG remains in the summary button.
8. **Which indicators are used for completed, active, pending, and failed stages?** Completed: `CheckCircleIcon`; active: `CircleNotchIcon` spinner (`crawlsel-spin`) with `CircleHalfIcon` static fallback under reduced motion; pending: `CircleIcon` outline; failed: `WarningCircleIcon` (only when backend records the failed stage); unavailable: `MinusCircleIcon`.
9. **Does progress remain grounded in actual backend state?** Yes — `buildProgressView` maps only persisted `ScrapeStatus`, `metadata.failedAtStage`, and per-mode stage definitions that match handler transitions; no stages were added or fabricated.
10. **Do all four extraction modes use the corrected shared progress implementation?** Yes — `DetailView` renders the shared `ProgressView`/`StageList` for HTML, DESIGN.md, Images, and Crawl, with mode-specific real stage definitions unchanged; result-view regression tests for HTML/Design/Crawl pass.
11. **Are any implementation requirements still unresolved?** No mandatory presentation-layer requirement is unfinished. The only open items are: manual visual/interactive verification (NOT VERIFIED), and the brief's assumption of an existing bulk export that does not exist in the repository (documented, not fabricated).
