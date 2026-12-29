# FIX-06 — HTML Result Regression, Preview Fidelity & Legacy Feature Removal

Date: 2026-12-29 (WIB)

Final implementation status: **COMPLETE (non-browser implementation scope; `Download images` remains the existing single JPEG `screenshot` export contract; manual visual browser QA NOT VERIFIED)**.

## 1. Initial repository and runtime baseline

- Checkout: `C:\Coding\Web Development\saas\crawlsel`, branch `main`, HEAD `5c6e75f` (`docs(ui-27): record composer audit follow-up and all-mode test`), remote `origin` at `https://github.com/ghazyAlghifari508/crawlsel.git`.
- Pre-existing user-owned modifications on `docs/prompts/p1.md`, `docs/prompts/p2.md`, `docs/prompts/p3.md`, and `docs/prompts/p4.md` were preserved untouched and excluded from commits.
- Local dev listener observed on port `3001` (PID `38420`). Not killed, restarted, or queried via browser UI QA.
- Installed runtime toolchain (from `package.json` / installed packages): React `19.3.1`, `@tanstack/react-router` `1.171.0`, `@tanstack/react-start` `1.170.1`, Vite `8.4.4`, TypeScript `7.1.2`, Vitest `5.1.2`, Biome `2.6.11`, Playwright `1.62.0` (`playwright-core` `1.62.0`, Apache-2.0), `css-tree` `3.2.1` (MIT), `@phosphor-icons/react` `2.1.10`.
- Existing prerequisite reports checked:
  - `docs/FIX-01-html-preview-fidelity.md` (present)
  - `docs/FIX-05-implementation-audit-and-security.md` (present)
  - `docs/UI-26-workspace-layout-foundation.md` (present)
  - `docs/UI-27-extraction-composer-simplification.md` (present)
  - Standalone `UI-22` report/brief: **not found** in `docs/` or Git history (`git log -S "UI-22"` only matched `docs/FIX-05-implementation-audit-and-security.md` and `docs/prompts/`). That limitation is inherited from FIX-05.

## 2. Relevant findings from previous phases

- **FIX-01 (`ad72fc5`)**: Replaced fluid iframe width with capture-viewport scaling (`HtmlPreviewFrame`), introduced `preview-snapshot.ts` / `preview-document.ts` / `preview-assets.ts` / `preview-policy.ts` / `css-rewrite.ts` (self-contained `preview_html` artifact under `sandbox=""` and `default-src 'none'`), and added `useHtmlPreview` with `refresh()`. However, `refresh()` was wired only to the error-state `Retry` button, not a normal toolbar action. FIX-01 also explicitly noted that removing DOM/Screenshot tabs must not remove `captureScreenshot` or the screenshot artifact/download.
- **FIX-05 (`9318236`)**: Confirmed that no standalone UI-22 commit existed, that `HtmlResultView` was still rendering `Visual` / `HTML Source` tabs, DOM/Screenshot selector, and screenshot download labeled via `ImageIcon` with no toolbar Refresh button, and flagged `.html-preview__viewport` (`box-sizing: content-box` + `border`) and intrinsic/grid sizing as overflow candidates.
- **UI-26 (`2db1334`)**: Unified outer authenticated workspace boundaries (`.app-main` `--workspace-gutter`, `.workspace-page`), removed duplicate HTML result heading (`HTML result`), and kept `ResultHeader` as the sole website identity/title/URL header.
- **UI-27 (`c58d980`, `586deaa`)**: Simplified extraction composer only; no changes to HTML result rendering.

## 3. Actual HTML result rendering path

```
src/routes/_app.scrape.$id.tsx (DetailPage; no search params for HTML tabs)
  └─ DetailView (src/features/scrape/components/detail/detail-view.tsx)
       ├─ ResultHeader (shared identity, title, clickable source URL)
       └─ ResultBoundary (src/features/scrape/components/detail/result-boundary.tsx)
            └─ mode === "html" && status === "completed"
                 └─ HtmlResultView (src/features/scrape/components/results/html/html-result-view.tsx)
                      ├─ useHtmlPreview (src/features/scrape/hooks/use-html-preview.ts)
                      ├─ HtmlPreviewPanel (src/features/scrape/components/results/html/html-preview-panel.tsx)
                      │    └─ HtmlPreviewFrame (src/features/scrape/components/results/html/html-preview-frame.tsx)
                      └─ HtmlSourcePanel (src/features/scrape/components/results/html/html-source-panel.tsx)
```

- Verified via repository search that `ResultBoundary` is the sole caller of `HtmlResultView`.
- No duplicate HTML result component, feature flag, legacy rendering branch, reverted commit, or alternative route import was found.
- Historical and new completed HTML extractions both use this exact route and component tree.

## 4. Explanation of previous UI-22 discrepancies

- The missing UI-22 features resulted from **missing implementation**, not stale Vite output, an incorrect branch, or a feature flag:
  - `git log -S "UI-22"` and file history for `src/features/scrape/components/results/html/` show only P04 (`8a97184`), UI-03/redesign (`9a8b6b7`, `ba53f4b`), empty-state/error alignment (`1895f65`, `5808cab`), FIX-01 (`ad72fc5`), and UI-26 (`2db1334`).
  - **DOM & Screenshot tabs**: remained active because `HtmlPreviewPanel` still exported `HtmlVisualMode = "dom" | "screenshot"` and rendered `<fieldset className="html-preview__modes">` whenever both `preview_html` and `screenshot` artifacts existed (`showSelector = domReady && hasScreenshot`).
  - **Refresh action**: `useHtmlPreview.refresh()` already existed from FIX-01 (`ad72fc5`), but it was only wired to the error-state `Retry` button in `html-preview-panel.tsx`, never exposed in the toolbar, and previously wiped `html` to `null` during refresh instead of preserving the loaded preview on failure or guarding duplicate requests.
  - **Tab labels**: `copy.htmlResult.visualTab` was `"Visual"` and `sourceTab` was `"HTML Source"` instead of `"Preview"` and `"HTML"`.
  - **Download images vs Download screenshot**: The toolbar's `ImageIcon` link downloads the single stored `screenshot` artifact (`?download=1`). Scrape HTML does **not** extract or store multi-image assets (`scrape_images` rows or `kind: "image"` artifacts), and no ZIP/archive library or multi-image export endpoint exists in this repository.

## 5. Upstream source research matrix

Cloned `--depth 1 --filter=blob:none` with sparse checkout into the conversation scratch directory outside the repository (no upstream code copied; Playwright inspected directly from installed `node_modules/playwright-core`).

| Repository | Version / Commit | License | Inspected files & functions | Comparison & Crawlsel decision |
| --- | --- | --- | --- | --- |
| [SingleFile](https://github.com/gildas-lormeau/SingleFile) | `1.2.4` / `12e80ae7fff8ff18f121199caa70cf680d01b269` | `AGPL-3.0-or-later` | `package.json` (extension shell wrapping `single-file-core`) | Not installed or copied (AGPL incompatible with SaaS reuse). Core serialization lives in `single-file-core`. |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `1.37.1` / `c9e129ec5ad7829f12c49c76343dc3b72e9118d1` | `AGPL-3.0-or-later` | `core/helper.js` (`getStylesheetsData`, `getStylesheetsContent`, `getCurrentSrc`), `core/lib/processor-helper-inline.js` (`resolveImportURLs`, `resolveLinkStylesheetURLs`) | Confirms FIX-01's existing strategy (CSSOM diff fallback, adopted sheets, displayed `currentSrc`, cycle-safe recursive `@import` wrapped in `@layer`/`@media`/`@supports`) already matches the required fidelity techniques. No capture-engine replacement needed; AGPL code not copied. |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) | `0.23.9` / `01b5e5495cd5f68fbe861343f1340b79a6a8617c` | `BSD-3-Clause` | `packages/core/src/canvas/view/FrameWrapView.ts` (`__handleSize`, `updateDim`, `ResizeObserver` wrapped to avoid loop notifications), `FrameView.ts` (`getBoxRect`, `getOffsetRect`), `CanvasView.ts` (`updateFramesArea`, `fitViewport`) | Adopted the conceptual pattern: fixed logical frame dimensions scaled by `transform: scale(...)`, separating visual scale from wrapper dimensions, and guarding `ResizeObserver` against resize loops. Rejected GrapesJS's editor drag/zoom/spot overlay machinery because Crawlsel only needs read-only fit-to-width display. |
| [ReplayWeb.page](https://github.com/webrecorder/replayweb.page) | `2.6.0` / `0fbc484091cbf91bb2731331061af3ba60c10e93` | `AGPL-3.0-or-later` | `src/embed.ts` (`Embed.render`, `onLoad`, `fullReload`) | Uses Service Worker replay and iframe `sandbox` with `allow-scripts allow-same-origin allow-forms` when sandboxed. Rejected: combining `allow-scripts` + `allow-same-origin` undermines iframe isolation and allows untrusted script execution. Kept `sandbox=""` + self-contained `preview_html`. |
| [rrweb](https://github.com/rrweb-io/rrweb) | monorepo / `437e348c29ce1ec68351a6c5fcb027ca6c14135b` | `MIT` | `packages/rrweb-snapshot/src/rebuild.ts` (`createSandboxedIframe`, `rebuildIntoSandboxedIframe`), `packages/rrweb-snapshot/src/utils.ts` (`stringifyStylesheet`, `stringifyRule`, `absolutifyURLs`) | CSSOM rule serialization per sheet base URL aligns with FIX-01 (`preview-snapshot.ts` / `preview-document.ts`). Rejected `createSandboxedIframe`'s forced `sandbox="allow-same-origin"` because Crawlsel loads inert `srcDoc` HTML without live DOM rebuilding and retains stricter `sandbox=""`. |
| [Playwright](https://github.com/microsoft/playwright) (installed) | `1.62.0` (`playwright-core`) | `Apache-2.0` | `node_modules/playwright-core/lib/coreBundle.js` (`setViewportSize`, `doUpdateDefaultViewport`, `doUpdateDefaultEmulatedMedia`) | Confirms Playwright emulates viewport size (`viewportSize`/`screenSize`) and `colorScheme` at the context/page level; Crawlsel persists that exact `captured.viewport` (`1440×900`) into `metadata.viewport` and uses it for frame layout and scaling. |

Browser platform references verified via MDN documentation:
- `ResizeObserver`: `contentRect` measures content box excluding padding/border; CSS `transform` does not alter layout metrics or trigger resize observations; guard updates to avoid resize feedback loops.
- `min-width`: CSS Grid and Flex items default to `min-width: auto`, preventing shrinking below intrinsic `min-content` size unless overridden with `min-width: 0` / `minmax(0, 1fr)`.
- `transform`: `transform: scale()` affects visual rendering only and does **not** alter an element's layout box dimensions.
- `iframe` `sandbox`: never combine `allow-scripts` and `allow-same-origin` on same-origin frames; Crawlsel keeps empty `sandbox=""`.

## 6. Original HTML artifact architecture

```
POST /api/scrape (mode: "html")
  └─ worker/scrape-worker.ts → services/html/handler.ts
       ├─ capturePage(browser, { waitMs, screenshot: true, prepareDom: true, includeIframes, preview: true })
       │    ├─ Persists metadata.viewport (1440×900) and metadata.finalUrl
       │    ├─ Collects loaded stylesheet/font/image responses (capture/resources.ts)
       │    ├─ Runs preview-snapshot.ts (CSSOM, adopted sheets, open shadow roots, displayed srcset/currentSrc, SVG sprites, posters)
       │    └─ Runs best-effort captureScreenshot (JPEG, max height 6,000px)
       ├─ prepareHtmlDocument() → downloadable `html` artifact (inlined stylesheets in order with media, <base href>, remote refs retained)
       ├─ buildPreviewDocument() + sanitizePreviewHtml() → separate `preview_html` artifact (self-contained data: URLs, active content stripped, meta CSP injected) + metadata.preview report
       └─ writeArtifact() (owner-scoped, job-claim fenced)
            ├─ kind: "html"         → GET /api/scrape/$id/artifact/$artifactId[?download=1] (always attachment, sandboxed CSP)
            ├─ kind: "preview_html" → GET /api/scrape/$id/preview (inline, sandboxed CSP, frame-ancestors 'self', X-Frame-Options SAMEORIGIN, no-store)
            └─ kind: "screenshot"   → GET /api/scrape/$id/artifact/$artifactId[?download=1] (inline or attachment JPEG)
```

- Downloadable HTML (`html`) and visual preview (`preview_html`) are intentionally separate artifacts: `html` keeps the extracted document intact with remote references; `preview_html` is self-contained and sanitized for zero-network `sandbox=""` replay.
- `metadata.viewport` persists `{ width, height }` from capture; historical records missing it fall back to `SCRAPE_DESKTOP_WIDTH × SCRAPE_DESKTOP_HEIGHT` (`1440×900`).
- All FIX-01 capture, stylesheet serialization, resource embedding, and sanitization modules remain untouched.

## 7. Confirmed preview overflow root cause

Confirmed and reproduced in real Chromium (`preview-layout-probe.mjs` / `prefix-overflow-repro.mjs` in scratch directory against the exact CSS sizing chain):

1. **Unlayered `box-sizing: content-box` + `border: 1px` on `.html-preview__viewport`**: `src/styles/html-result.css` was not wrapped in `@layer components`, so `box-sizing: content-box` overrode `@layer base { *, *::before, *::after { box-sizing: border-box; } }`. With `width: 100%` and `border: 1px solid`, the outer box was always `100% + 2px`.
2. **Unconstrained CSS Grid tracks and grid items (`min-width: auto`)**: `.detail` (`result-shell.css`), `.html-result`, and `.html-preview` used single-column `display: grid` without `grid-template-columns: minmax(0, 1fr)`, and `#html-visual-panel`, `#html-source-panel`, and the `<div hidden={!showDom}>` wrapper around `HtmlPreviewFrame` lacked `min-width: 0`.
3. **Normal-flow unscaled `<iframe>` layout box**: `.html-preview__frame` used `display: block; width: 1440px; height: 900px; transform: scale(...)`. Because CSS `transform` does not alter layout dimensions, the iframe kept a `1440px × 900px` layout box. Initial state also started at `useState(viewport.width)` (`scale = 1`) before an asynchronous `useEffect` `ResizeObserver`.

Empirical pre-fix Chromium reproduction (`1280×800` window, `256px` sidebar, `.app-main.clientWidth = 1024px`):

```json
{
  "docScrollW": 1730,
  "innerW": 1280,
  "parentW": 1442,
  "toolbarW": 1442,
  "viewportBorderBoxW": 1442,
  "viewportScrollW": 1440,
  "mainScrollW": 1474,
  "mainClientW": 1024
}
```

The grid track expanded to `1442px` (`1440px` normal-flow iframe + `2px` `content-box` border), forcing `+450px` of workspace and document horizontal overflow (`1730px` in a `1280px` viewport). Because the container grew to `1440px` inner width, `ResizeObserver` measured `1440px` and computed `scale = 1`, locking in the overflow.

## 8. Evaluated sizing strategies

| Strategy | Summary | Assessment |
| --- | --- | --- |
| A — Responsive iframe | Resize iframe layout width to match available workspace width | **Rejected.** `preview_html` is captured at desktop `1440×900` with desktop CSS breakpoints, `vh` units, and desktop `currentSrc` images (`meta viewport` is ignored in iframes). Narrowing the iframe layout width breaks fidelity (FIX-01 measured Notion jumping from `5,289px` to `22,333px`). |
| B — Original viewport + fit-to-width scaling + fixed parent constraints | Preserve `metadata.viewport` inside an out-of-flow iframe scaled by `Math.min(1, availableWidth / viewport.width)` inside a `border-box`, `minmax(0, 1fr)` layout chain | **Selected.** Preserves desktop breakpoints and capture fidelity while fitting cleanly at every workspace/sidebar width with zero horizontal overflow and no upscaling beyond `1x`. |
| C — Parent constraints only (no scaling) | Fix `content-box` and `min-width: 0` without scaling | **Rejected.** Fixes the `2px` border and grid expansion, but a `1440px` capture inside a `958px–1118px` workspace would either clip the right side or force horizontal scrolling. |

## 9. Selected sizing implementation and rationale

- `src/styles/result-shell.css`: added `grid-template-columns: minmax(0, 1fr)` to `.detail`.
- `src/styles/html-result.css`:
  - Wrapped the entire stylesheet in `@layer components` so base `box-sizing: border-box` applies and cascade order with `markdown-document.css` (`.result-icon-button:focus-visible`) is respected.
  - Added `grid-template-columns: minmax(0, 1fr)` to `.html-result`, `.html-preview`, and `.html-source-panel`, plus `min-width: 0` on `.html-result__shell`, `.html-result__panel`, `.html-preview__viewport`, and `.html-preview__stage`.
  - Changed `.html-preview__viewport` to `box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; overflow: hidden;` inside `.html-result__shell` (exact same outer width as `.html-result__toolbar`).
  - Positioned `.html-preview__frame` `position: absolute; top: 0; left: 0;` with `transform-origin: top left` so its unscaled capture dimensions never contribute intrinsic width to ancestors.
- `src/features/scrape/components/results/html/html-preview-frame.tsx`:
  - `normalizePreviewViewport()` sanitizes missing/non-positive/non-finite historical viewport metadata to `1440×900`.
  - `useLayoutEffect` measures `stageRef.current.clientWidth` synchronously before paint (avoiding an initial `1440px` flash) and attaches a `ResizeObserver` cleaned up on unmount.
  - Guards ignore `width <= 0` (hidden tab panel preserves last visible width) and sub-pixel deltas `< 0.5px` (prevents feedback loops).
  - Never refetches artifacts on resize.
  - Computes `scale = Math.min(1, effectiveWidth / safeViewport.width)`, sizing `.html-preview__stage` height and `.html-preview__canvas` width/height to the scaled visual dimensions (centered when `effectiveWidth > viewport.width`, never upscaled).

## 10. Preview fidelity considerations

- Preserved the entire FIX-01 capture and reconstruction pipeline untouched: stylesheets in cascade order with `media`, CSSOM rules, adopted stylesheets, open shadow roots, CSS variables, `@import` inlining, `url()`/`image-set()` data URLs, fonts, images, SVG sprites, and `metadata.preview` reconstruction notes (`fallbackNote`, `missingStylesNote`, `omittedNote`).
- No screenshot replaced the HTML preview; no live external website is loaded in the iframe.
- Known FIX-01 fidelity boundaries remain unchanged (closed shadow roots, JS-driven widgets frozen, nested iframes rendered as sized empty boxes, over-budget resources omitted and reported).
- `previewNote` was shortened and stripped of its obsolete reference to the removed Screenshot tab: `"Scripts, forms, and network requests are disabled in preview."`

## 11. Preview security considerations

- `iframe` keeps `sandbox=""` (no `allow-scripts`, no `allow-same-origin`, no forms, no popups) and `referrerPolicy="no-referrer"`.
- `preview_html` artifact continues to pass through `sanitizePreviewHtml()` and `SCRAPE_PREVIEW_META_CSP`.
- `GET /api/scrape/$id/preview` continues to enforce authentication, ownership, `text/html` MIME validation, `Content-Disposition: inline`, `Cache-Control: private, no-store`, `Content-Security-Policy: sandbox; ...; frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: no-referrer`.
- Source HTML and screenshot downloads remain owner-scoped through `GET /api/scrape/$id/artifact/$artifactId?download=1`.
- No private R2 URLs, credentials, SSRF guards, or CSRF protections were modified.

## 12. Updated toolbar implementation

- `HtmlResultView` wraps the toolbar and panels in one cohesive `.html-result__shell` hairline-bordered container (dark neutral surface, matching `DocumentSurface`). Toolbar and preview share the exact same outer width without clipping keyboard focus rings.
- Left side (`role="tablist"`): exactly two primary tabs with arrow/Home/End keyboard navigation (`nextTabTarget` reused from `~/components/ui/tab-navigation`):
  1. **Preview** (default active view, `EyeIcon` 16px)
  2. **HTML** (`CodeIcon` 16px)
- Right side (`.html-result__actions`, `TooltipGroup` + `Tooltip` reused from Knowns UI, consistent 32×32 `.result-icon-button` buttons, 16px icons, accessible `aria-label` and tooltips, no visible text labels; unavailable actions use `aria-disabled="true"` with click guards so keyboard users can still focus and hear the tooltip reason):
  1. **Refresh preview** (`ArrowClockwiseIcon`; spins while refreshing; `aria-disabled="true"` when on `HTML` tab, when no `preview_html` artifact exists, or while refreshing)
  2. **Download screenshot** (`ImageIcon`; links to existing authorized `?download=1` endpoint when `screenshot` artifact exists, or renders an `aria-disabled="true"` button labeled `"No screenshot available"` when absent so all four action slots stay aligned) — honestly labeled `"Download screenshot <filename>"` because Scrape HTML stores a single JPEG screenshot artifact, not multi-image extracted assets
  3. **Copy HTML** (`CopyIcon` / `CheckIcon`; copies the complete stored `html` artifact, or `aria-disabled="true"` labeled `"No HTML source available"` for legacy records lacking `html`)
  4. **Download HTML** (`DownloadSimpleIcon`; links to existing authorized `?download=1` endpoint, or `aria-disabled="true"` labeled `"No HTML source available"` for legacy records lacking `html`)
- Removed the extra `Final URL` meta row (`.html-result__meta`) above the toolbar so no secondary URL appears below `ResultHeader`.
- Wired `onUnauthenticated` from `DetailView` → `ResultBoundary` → `HtmlResultView` → `useHtmlPreview` and `loadSource` so `401 UNAUTHENTICATED` responses trigger the existing session-expiry flow cleanly without refetch loops.

## 13. Refresh implementation and side effects

- `useHtmlPreview(scrapeId, previewArtifactId)` now exposes `{ state, html, error, refreshing, revision, refresh }`.
- Clicking **Refresh preview**:
  - Ignores repeat clicks while `inFlight.current` is true (prevents uncontrolled duplicate requests).
  - Performs a read-only `GET /api/scrape/$id/preview` via `fetchPreviewDocument(scrapeId, signal)`.
  - Preserves the existing preview iframe and workspace layout while refreshing (no flash back to spinner).
  - Increments `revision` on success so `<HtmlPreviewFrame key={preview.revision}>` reinitializes the isolated iframe with the reloaded stored artifact.
  - On failure (non-abort): keeps `state: "ready"` and the previous usable `html`, sets `refreshing: false`, exposes `error`, and renders an inline `<Notice tone="error">` with a `Retry` button above the preserved preview.
  - Uses a monotonic `requestId` ref plus `AbortController` cleanup so unmounts and stale responses cannot corrupt state.
- Confirmed zero forbidden side effects (verified in source and unit tests):
  - Does NOT insert a new extraction record.
  - Does NOT dispatch a worker job.
  - Does NOT open a Browser Run session.
  - Does NOT reserve or deduct credits.
  - Does NOT trigger AI synthesis.
  - Does NOT modify extraction history or create replacement artifacts.
  - Does NOT reload the workspace.
  - Only `GET /api/scrape/$id/preview` is called.

## 14. Removed DOM and Screenshot functionality

- Removed `DOM` and `Screenshot` mode selector (`<fieldset className="html-preview__modes">`) and buttons.
- Removed inline `Screenshot` viewer component (`data-testid="html-visual-screenshot-view"`, `data-testid="html-result-screenshot"`).
- Removed screenshot fallback on preview error and screenshot-only view when `preview_html` is missing.
- Removed `HtmlVisualMode` type, `visualMode` / `setVisualMode` state, `screenshotUrl` variable, and `onVisualMode` prop.
- Removed obsolete `html-visual-tab` / `html-visual-panel` IDs (replaced by `html-preview-tab` / `html-preview-panel`).
- Removed obsolete `copy.htmlResult` keys: `visualTab`, `previewFailedWithScreenshot`, `screenshotOnlyNote`, `visualModeLabel`, `domMode`, `screenshotMode`.
- Removed obsolete CSS rules: `.html-preview__modes`, `.html-preview__mode`, `.html-preview__mode[aria-pressed="true"]`, `.html-preview__screenshot-scroll`, `.html-preview__screenshot`.
- Updated `html-result-view.test.tsx` to assert absence of DOM/Screenshot controls and inline screenshot rendering, and split `useHtmlPreview` + `HtmlPreviewFrame` tests into `html-preview-frame.test.tsx`.

## 15. Removed files, components, state, handlers, and styles

- **Deleted files**: none (no standalone exclusive DOM/Screenshot component files existed; all obsolete UI lived inside `html-preview-panel.tsx`, `html-result-view.tsx`, `copy.ts`, and `html-result.css`).
- **Removed types/props/state/components**: `HtmlVisualMode`, `visualMode`, `onVisualMode`, `screenshotUrl`, `Screenshot` helper component, `<fieldset className="html-preview__modes">`.
- **Removed copy keys**: `visualTab`, `previewFailedWithScreenshot`, `screenshotOnlyNote`, `visualModeLabel`, `domMode`, `screenshotMode` in `src/config/copy.ts`.
- **Removed CSS selectors**: `.html-preview__modes`, `.html-preview__mode`, `.html-preview__mode[aria-pressed="true"]`, `.html-preview__screenshot-scroll`, `.html-preview__screenshot` in `src/styles/html-result.css`.
- **Removed unused export**: `normalizePreviewViewport` made module-private after `knip` flagged it unused externally.
- **Obsolete-code audit (`rg`)**: zero remaining production matches in `src/` for `HtmlVisualMode`, `visualMode`, `domMode`, `screenshotMode`, `visualModeLabel`, `previewFailedWithScreenshot`, `screenshotOnlyNote`, `html-visual-`, `html-result-screenshot`, `html-preview__modes`, `html-preview__mode`, `html-preview__screenshot`, `visualTab`. Only negative assertions (`expect(screen.queryByTestId("html-result-screenshot")).toBeNull()`) remain in `html-result-view.test.tsx`.

## 16. Retained shared infrastructure and justification

Classification of remaining `screenshot` references in `src/` (production files):

| Location | Classification | Justification |
| --- | --- | --- |
| `src/features/scrape/services/capture/session.ts` (`captureScreenshot`, `options.screenshot`) | Active shared capture infrastructure | Shared browser capture API; retained per FIX-01 handoff and p4.md Section 18. |
| `src/features/scrape/services/html/handler.ts` (`screenshot: true`, `writeArtifact` kind `screenshot`) | Required internal capture / export behavior | Produces the `screenshot` artifact downloaded by the toolbar's `ImageIcon` export action and preserves historical parity. |
| `src/db/schema/scrape.ts` (`screenshotArtifactId`, `kind: "screenshot"`, image classification `screenshot`) | Historical data compatibility & shared schema | Preserves historical database rows and Scrape Images classification enum; no destructive migration. |
| `src/features/scrape/types/results.ts`, `limits.ts`, `services/artifacts/service.ts`, `services/read/artifact.ts`, `services/read/artifact-http.ts`, `routes/api/scrape/$id.artifact.$artifactId.ts` | Active shared infrastructure & historical compatibility | Artifact validation, limits, owner-scoped reads, and `?download=1` export for HTML screenshots (and `designResultSchema` optional screenshot reference). |
| `src/features/scrape/components/results/html/html-result-view.tsx` + `src/config/copy.ts` (`downloadScreenshot`) | Active export action | Powers the 2nd toolbar icon (`ImageIcon`) downloading the stored JPEG screenshot artifact. |
| `src/features/scrape/types/detail.ts` (`classification: ... \| "screenshot"`) | Active shared domain (Scrape Images) | Image classification value unrelated to the removed HTML Screenshot tab. |
| `src/features/landing/*`, `src/features/inspiration/*`, `src/styles/landing-showcase-images.css`, `src/styles/inspiration.css` | Active unrelated product surfaces | Public landing/inspiration showcases referencing static gallery images. |

## 17. Historical artifact compatibility

- Historical HTML extractions use the exact same route (`_app.scrape.$id.tsx` → `ResultBoundary` → `HtmlResultView`).
- No route or query parameter (`?tab=`, `?view=`) existed for HTML result tabs in `_app.scrape.$id.tsx`, so no obsolete tab parameter path remains.
- Historical extractions missing `metadata.viewport` safely fall back to `1440×900` via `normalizePreviewViewport`.
- Historical extractions missing `preview_html` (even if they still have a `screenshot` artifact) show the honest `previewUnavailable` notice pointing to the `HTML` tab, mark `Refresh preview` `aria-disabled="true"` with tooltip `"No stored preview available"`, never revive the Screenshot tab, and still expose `Download screenshot`, `Copy HTML`, and `Download HTML`.
- Historical extractions missing `html` (but possessing `preview_html` or `screenshot`) keep the shell and available preview/screenshot actions accessible while the `HTML` tab immediately displays `sourceEmpty` (`hasSourceArtifact={false}`) and `Copy HTML` / `Download HTML` are `aria-disabled="true"`. Only records missing all three artifacts render the full empty state.
- Historical extractions missing `metadata.preview` omit fidelity sub-notes cleanly.
- No historical DB records or stored R2/FS objects were modified or deleted.

## 18. Scroll and responsive behavior

- Long unbroken HTML source lines scroll horizontally inside `.html-source-panel__body` (`overflow: auto; max-height: 560px; overscroll-behavior: contain;`), never expanding the workspace or document.
- Captured documents taller than the viewport scroll vertically inside the isolated iframe (`html{overflow-y:auto!important}`).
- Fixed-width captured pages wider than the capture viewport remain contained inside the isolated iframe.
- Verified across 8 synthetic Chromium layout cases (using actual `tokens.css`, `app-shell.css`, `result-shell.css`, and `html-result.css`):

| Case | Window | Sidebar | `docScrollW` | `toolbarW` | `viewportW` | `canvasW` | `scale` | Source scroll contained |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `desktop-1440-expanded` | 1440×900 | 256 | 1440 | 1118 | 1118 | 1118 | 0.7764 | yes (`16214` in `1118`) |
| `desktop-1440-collapsed` | 1440×900 | 56 | 1440 | 1278 | 1278 | 1278 | 0.8875 | yes (`16214` in `1278`) |
| `desktop-1280-expanded` | 1280×800 | 256 | 1280 | 958 | 958 | 958 | 0.6653 | yes (`16214` in `958`) |
| `desktop-1280-collapsed` | 1280×800 | 56 | 1280 | 1158 | 1158 | 1158 | 0.8042 | yes (`16214` in `1158`) |
| `desktop-1024-expanded` (2000px doc) | 1024×768 | 256 | 1024 | 702 | 702 | 702 | 0.4875 | yes (`16214` in `702`) |
| `tablet-768` | 768×1024 | 0 | 768 | 718 | 718 | 718 | 0.4986 | yes (`16214` in `718`) |
| `mobile-390` | 390×844 | 0 | 390 | 356 | 356 | 356 | 0.2472 | yes (`16214` in `356`) |
| `narrow-capture-390-in-1440` | 1440×900 | 256 | 1440 | 1118 | 1118 | 390 | 1.0 | yes (`16214` in `1118`) |

All 8 cases kept `docScrollW === window.innerWidth`, `toolbarW === viewportW`, `scale <= 1`, `sandbox === ""`, vertical scroll accessible (`childScrollH > captureH`), and media breakpoints preserved (`rgb(243, 244, 246)` desktop vs `rgb(254, 226, 226)` 390px capture).

## 19. Modified files and their purposes

| File | Lines | Purpose |
| --- | --- | --- |
| `src/styles/result-shell.css` | 164 | Adds `grid-template-columns: minmax(0, 1fr)` to `.detail` so children cannot expand the grid track. |
| `src/styles/html-result.css` | 349 | Wraps in `@layer components`, fixes `.html-preview__viewport` to `border-box`, adds unified `.html-result__shell`, out-of-flow `.html-preview__frame`, removes DOM/Screenshot CSS and `.html-result__meta`, adds `[aria-disabled="true"]` button rules, fixes `.result-icon-button` selector order. |
| `src/config/copy.ts` | — | Renames `Visual`/`HTML Source` to `Preview`/`HTML`, adds Refresh and unavailable-artifact copy, removes obsolete DOM/Screenshot keys, trims `previewNote`. |
| `src/features/scrape/components/detail/detail-view.tsx` | 106 | Passes `onUnauthenticated` down to `ResultBoundary`. |
| `src/features/scrape/components/detail/result-boundary.tsx` | 47 | Forwards `onUnauthenticated` to `HtmlResultView`. |
| `src/features/scrape/hooks/use-html-preview.ts` | 116 | Adds `refreshing`, duplicate-request guard, `requestId` race guard, `onUnauthenticated` callback ref on 401, and preserves previous usable preview on refresh failure. |
| `src/features/scrape/components/results/html/html-preview-frame.tsx` | 105 | Adds viewport normalization, synchronous `useLayoutEffect` measurement, sub-pixel/zero-width `ResizeObserver` guards, out-of-flow scaled iframe inside full-width viewport. |
| `src/features/scrape/components/results/html/html-preview-panel.tsx` | 115 | Removes DOM/Screenshot mode selector and inline screenshot viewer/fallback; renders refresh failure feedback above preserved preview. |
| `src/features/scrape/components/results/html/html-result-view.tsx` | 361 | Uses `Preview`/`HTML` tabs, unified `.html-result__shell`, `TooltipGroup`/`Tooltip`, four consistent ordered actions (`aria-disabled` for keyboard-accessible unavailable tooltips), removes `Final URL` row, supports legacy records lacking `html`, wires `onUnauthenticated`. |
| `src/features/scrape/components/results/html/html-source-panel.tsx` | 154 | Handles missing `html` artifact (`hasSourceArtifact={false}`) cleanly and aligns padding for error/empty/truncation notices inside `.html-result__shell`. |
| `src/features/scrape/components/results/html/html-preview-frame.test.tsx` | 199 | Focused test file covering `useHtmlPreview` (incl. 401 `onUnauthenticated` notification) and `HtmlPreviewFrame` scaling/guards/fallback. |
| `src/features/scrape/components/results/html/html-result-view.test.tsx` | 374 | Tests covering Preview/HTML tabs, 4 ordered actions (incl. unavailable screenshot slot), `aria-disabled` Refresh guard, legacy missing-`html` record & no `Final URL`, source 401 `onUnauthenticated`, DOM/Screenshot removal, refresh failure preservation, copy/download. |
| `docs/FIX-06-html-result-regression-and-preview.md` | — | This completion report. |

## 20. Acceptance criteria matrix

### Active implementation
| Criterion | Status | Evidence |
| --- | --- | --- |
| Actual HTML result rendering path identified | PASS | `_app.scrape.$id.tsx` → `DetailView` → `ResultBoundary` → `HtmlResultView` (sole caller verified via `rg`). |
| Previous UI-22 discrepancies explained | PASS | Section 4 (missing implementation, no alternate renderer/feature flag/stale Vite proof). |
| Corrected component used by active routes | PASS | Edited `HtmlResultView` / `HtmlPreviewPanel` / `HtmlPreviewFrame` directly; no parallel component created. |
| Historical results use corrected implementation | PASS | Same route and component; unit test covers missing `preview_html` and invalid `viewport`. |
| No obsolete parallel HTML result implementation remains active | PASS | `rg` audit confirmed single `HtmlResultView` path. |

### Preview sizing
| Criterion | Status | Evidence |
| --- | --- | --- |
| Root cause of horizontal overflow identified | PASS | Reproduced in Chromium: `1730px` in `1280px` window caused by unlayered `content-box`, unconstrained grid tracks, and normal-flow `1440px` iframe. |
| Shared workspace width constraints respected | PASS | Uses UI-26 `.workspace-page` / `.app-main` `--workspace-gutter`; no hardcoded sidebar width math. |
| Preview fits available content area | PASS | 8/8 synthetic Chromium fixture cases (`docScrollW === winInnerW`, `toolbarW === viewportW`). Live app browser QA: NOT VERIFIED. |
| Expanded sidebar layout supported | PASS | Synthetic Chromium cases at 1440, 1280, 1024 with 256px sidebar. Live app: NOT VERIFIED. |
| Collapsed sidebar layout supported | PASS | Synthetic Chromium cases at 1440, 1280 with 56px sidebar. Live app: NOT VERIFIED. |
| Preview responds correctly to container resizing | PASS | `ResizeObserver` unit tests (720px → `0.5`, 1800px → `1`, 0px preserved) + cleanup. Live transition: NOT VERIFIED. |
| Workspace-level horizontal overflow eliminated | PASS | Synthetic Chromium 8/8 cases PASS; live app `scrollWidth` in real browser: NOT VERIFIED. |
| Captured website fidelity preserved | PASS | FIX-01 capture/CSS/resource pipeline untouched; desktop breakpoint verified in fixture probe. Real-site visual fidelity: NOT VERIFIED. |
| Appropriate scroll behavior preserved | PASS | Vertical scroll inside iframe (`childScrollH > captureH`); long source lines scroll inside `.html-source-panel__body`. |

### Toolbar
| Criterion | Status | Evidence |
| --- | --- | --- |
| Preview tab present | PASS | `html-result-view.test.tsx` (`["Preview", "HTML"]`). |
| HTML tab present | PASS | `html-result-view.test.tsx`. |
| Preview is default view | PASS | `aria-selected="true"` on `Preview` tab. |
| Refresh icon present | PASS | 1st action in `.html-result__actions`. |
| Download images icon present | PARTIAL | 2nd action uses `ImageIcon` and downloads the existing single JPEG `screenshot` artifact (`Download screenshot`). Multi-image bundle export does not exist in Scrape HTML and was honestly not fabricated. |
| Copy HTML icon present | PASS | 3rd action; copies complete source artifact. |
| Download HTML icon present | PASS | 4th action; links to `?download=1` HTML artifact endpoint. |
| All four actions appear in one toolbar | PASS | Verified via `.html-result__actions` DOM order assertion. |
| Action order matches approved design | PASS | `Refresh preview`, `Download screenshot`, `Copy HTML`, `Download HTML`. |
| Accessible labels and tooltips present | PASS | `aria-label` + Knowns `TooltipGroup`/`Tooltip` on all 4 controls. |

### Refresh functionality
| Criterion | Status | Evidence |
| --- | --- | --- |
| Refresh reloads existing stored preview | PASS | `GET /api/scrape/s1/preview`, increments `revision`, remounts frame with updated `srcDoc`. |
| Refresh is not a decorative control | PASS | Wired to `preview.refresh()`; unit tests verify DOM remount & reload. |
| Refresh does not create an extraction | PASS | `fetchMock` asserts only `GET /api/scrape/s1/preview`. |
| Refresh does not dispatch a worker job | PASS | Same; no POST/worker endpoint invoked. |
| Refresh does not create a browser session | PASS | Same; read-only preview HTTP handler only. |
| Refresh does not consume credits | PASS | Same; no billing mutation invoked. |
| Refresh failure handled correctly | PASS | Preserves previous preview, shows inline error notice + Retry, allows recovery. |

### Legacy feature removal
| Criterion | Status | Evidence |
| --- | --- | --- |
| DOM tab removed | PASS | Removed + `rg` audit clean + negative test assertion. |
| Screenshot tab removed | PASS | Removed + `rg` audit clean + negative test assertion. |
| Exclusive DOM viewer code removed | PASS | `HtmlVisualMode`, selector fieldset, state removed. |
| Exclusive Screenshot viewer code removed | PASS | `Screenshot` component, fallback & screenshot-only branches removed. |
| Exclusive obsolete state and handlers removed | PASS | `visualMode`, `onVisualMode`, `screenshotUrl` removed. |
| Exclusive obsolete styles and imports removed | PASS | 5 CSS rules & 6 copy keys removed; Biome + knip clean for touched files. |
| Obsolete tab routes/parameters removed or normalized | PASS | Verified `_app.scrape.$id.tsx` has no HTML tab route/query params. |
| Historical results cannot expose obsolete viewers | PASS | Tested with `[HTML, SCREENSHOT]` (no `preview_html`). |
| Required shared capture infrastructure remains intact | PASS | Section 16 table. |
| Historical user artifacts preserved | PASS | No migration or deletion of DB/R2/FS records. |

### Security and functionality
| Criterion | Status | Evidence |
| --- | --- | --- |
| Preview isolation remains intact | PASS | `sandbox=""`, `referrerPolicy="no-referrer"`, `preview.test.ts` PASS. |
| Arbitrary captured scripts remain restricted | PASS | `preview.test.ts` 9/9 PASS; `preview-http.ts` untouched. |
| Artifact authorization remains intact | PASS | `preview-http.ts` & `artifact-http.ts` untouched. |
| Existing resource fetching protections remain intact | PASS | Capture/guard/CSS pipeline untouched. |
| HTML copy and download remain functional | PASS | Complete 3005-line copy test + `?download=1` link test PASS. |
| Image download remains functional | PASS | Screenshot `?download=1` link test PASS (single JPEG screenshot artifact). |
| Other extraction modes remain unaffected | PASS | Design (8), Crawl (14), Images (10), ResultBoundary (5) tests all PASS. |

## 21. Verification commands and actual results

- `bun run typecheck`: **PASS** (exit 0).
- `bunx --no-install biome check` (all modified/created files incl. follow-up `detail-view.tsx` and `result-boundary.tsx`): **PASS** (0 errors, 0 warnings).
- `bunx --no-install biome check src --max-diagnostics=5`: **1 pre-existing error** out of 606 files — CRLF formatting in untouched `src/features/landing/hooks/use-typewriter.ts` (zero findings in any FIX-06 file).
- `bun run knip` (filtered for touched HTML/detail files): **PASS** (0 unused exports). Repo-wide pre-existing knip issues outside scope were not touched.
- `bun run build`: **PASS** (`vite build` client + SSR server completed in 1.91s). Pre-existing `/images/agents/provider-bottom-glow.svg` runtime asset warning unchanged.
- `bunx --no-install vitest run src/features/scrape/components/results/html/html-preview-frame.test.tsx src/features/scrape/components/results/html/html-result-view.test.tsx src/features/scrape/components/detail/result-boundary.test.tsx src/features/scrape/services/html/document.test.ts src/features/scrape/services/html/preview.test.ts src/features/scrape/services/html/preview-document.test.ts src/features/scrape/utils/html-source.test.ts src/features/scrape/utils/css-rewrite.test.ts`: **PASS** (8 files, 45 tests).
- `bunx --no-install vitest run src/features/scrape/services/html/preview-http.integration.test.ts src/features/scrape/services/html/handler.integration.test.ts src/features/scrape/services/html/extraction.integration.test.ts src/features/scrape/services/html/preview-fidelity.integration.test.ts`: **PASS** (4 files, 21 tests — real PostgreSQL test DB + local Chromium fidelity/E2E/security).
- `bunx --no-install vitest run src/features/scrape/components/results/html/html-result-view.test.tsx src/features/scrape/components/results/html/html-preview-frame.test.tsx src/features/scrape/components/results/design/design-result-view.test.tsx src/features/scrape/components/results/images/images-result-view.test.tsx src/features/scrape/components/results/crawl/crawl-result-view.test.tsx`: **PASS** (prior run, 5 files, 45 tests; sibling views untouched in follow-up).
- Standalone Chromium pre-fix reproduction (`prefix-overflow-repro.mjs`): reproduced `docScrollW: 1730` in `1280px` window.
- Standalone Chromium post-fix layout probe (`preview-layout-probe.mjs`): **PASS** (8/8 cases `ok: true`).
- `git diff --check`: **PASS** (no whitespace errors; CRLF notices only).
- Pre-existing unrelated baseline items **not modified**: `.agents/skills/**` lint diagnostics, `src/features/landing/hooks/use-typewriter.ts` CRLF, and FIX-03's `src/features/scrape/services/html/handler-failures.integration.test.ts` (`content-capture` vs `browser-init` assertion).

## 22. Remaining manual verification

- Live interactive browser verification on `/scrape/$id` with real completed HTML extractions (new and historical):
  - Confirm visual fit with expanded (256px) and collapsed (56px) sidebar and live sidebar toggle transition.
  - Confirm toolbar alignment, hover tooltips, focus outlines, and mobile layout at narrow widths.
  - Confirm clicking Refresh reloads the rendered iframe smoothly without flashing or calling any non-GET endpoint.
  - Confirm real captured site visual fidelity inside the scaled frame (Notion/Linear/etc.) and vertical scroll ergonomics inside the iframe.
  - Confirm clipboard copy and file downloads in a real browser.
- Automated screenshot-based Browser QA was explicitly prohibited and not performed.

## 23. Known limitations and blockers

- **Multi-image export ("Download images")**: Scrape HTML only captures `html`, `preview_html`, and `screenshot` (JPEG). It does not extract separate page image assets or provide a ZIP archive endpoint. The 2nd toolbar icon therefore remains the existing authorized `screenshot` JPEG download (`Download screenshot`) rather than fabricating a fake multi-image download or launching a new Scrape Images job. If a true multi-image ZIP export is desired, it needs a dedicated product/backend phase.
- **No standalone UI-22 document** exists in `docs/` or Git history.
- **Live visual browser QA** and **live Cloudflare Browser Run / R2** end-to-end verification remain NOT VERIFIED in this phase.
- **HTML source panel styling** was kept minimal; broader shared document/source viewer unification belongs to FIX-07.

## 24. Commit hashes

- `951e4ca` — `fix(preview): contain HTML preview layout and preserve refresh state`
- `44eed40` — `feat(html-result): remove legacy DOM/Screenshot tabs and add toolbar Refresh`
- `afef514` — `docs(fix-06): record HTML result regression audit and preview verification`
- `42ebc9d` — `fix(html-result): close FIX-06 accessibility, auth, and legacy gaps`
- This report update is delivered in its own `docs(fix-06)` commit on `main`. No push, no deploy, and FIX-07 not started.

## 25. Handoff instructions for FIX-07

- **Explicit answers checklist**:
  - *Why was the HTML preview wider than the workspace?* Unlayered `box-sizing: content-box` + `border: 1px` on `.html-preview__viewport`, missing `grid-template-columns: minmax(0, 1fr)` / `min-width: 0` on grid parents/tabpanel wrappers, and a normal-flow `1440px` `<iframe>` whose layout box was unaffected by `transform: scale(...)` (reproduced as `1730px` in a `1280px` viewport).
  - *Why were DOM and Screenshot still visible?* `HtmlPreviewPanel` still rendered `<fieldset className="html-preview__modes">` and the inline `Screenshot` view whenever both `preview_html` and `screenshot` artifacts existed; no UI-22 commit had ever removed them.
  - *Why was Refresh missing?* `useHtmlPreview.refresh()` existed from FIX-01 but was only wired to the error-state `Retry` button, never placed in the toolbar.
  - *Which previous requirements were not actually implemented?* Preview/HTML tab labels, normal toolbar Refresh button, removal of DOM/Screenshot tabs and inline screenshot viewer, overflow fix, and multi-image bundle export (not supported by Scrape HTML artifact contract).
  - *Which sizing approach was selected and why?* Approach B (original capture viewport scaled to fit inside a `border-box`, `minmax(0, 1fr)` container with an out-of-flow iframe), preserving desktop breakpoints and fidelity without horizontal overflow or upscaling.
  - *Does the preview preserve the original captured viewport?* Yes — `metadata.viewport` (normalized with `1440×900` fallback) sets the iframe's internal layout width and height.
  - *Does Refresh operate exclusively on existing artifacts?* Yes — read-only `GET /api/scrape/$id/preview` only, guarded against duplicates, preserving the previous preview on failure.
  - *Which obsolete files and components were deleted?* No standalone files existed to delete; removed `HtmlVisualMode`, `visualMode`, `onVisualMode`, `screenshotUrl`, `Screenshot` view/fallbacks, selector fieldset, 6 copy keys, and 5 CSS rules.
  - *Which DOM or screenshot infrastructure remains, and why?* `captureScreenshot`, `screenshot` artifact storage/validation/download, `downloadScreenshot` toolbar link, and `preview-snapshot.ts` — required for the existing screenshot download action, historical artifacts, shared capture infrastructure, and Scrape Images classification enum.
  - *Are historical HTML results still supported?* Yes — missing `viewport`, missing `preview_html`, and missing `metadata.preview` all degrade cleanly without reviving removed tabs.
  - *Are preview security protections preserved?* Yes — `sandbox=""`, `referrerPolicy="no-referrer"`, `SCRAPE_PREVIEW_META_CSP`, owner-scoped preview/artifact handlers unchanged.
  - *Is the implementation ready for FIX-07?* **Yes (non-browser implementation ready)** — `result-shell.css` now enforces `minmax(0, 1fr)` on `.detail`, `html-result.css` is properly layered in `@layer components`, and `HtmlSourcePanel` shares the clean shell without touching `DocumentSurface`, `MarkdownDocumentView`, or `MarkdownSourceView`. FIX-07 can proceed directly to the shared DESIGN.md / Blueprint document viewer and gutter CSS restoration without altering `HtmlResultView`.
