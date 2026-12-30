# UI-30 — Sitemap Canvas & Edge Refinement

## 1. Initial repository baseline

- Branch: `main`, initial HEAD `2dbd122` (`docs(fix-10): record image asset intelligence and retrieval report`), tracking `origin/main` (`https://github.com/ghazyAlghifari508/crawlsel.git`).
- Working tree at baseline contained pre-existing user-owned modifications on `docs/prompts/p1.md`, `docs/prompts/p2.md`, `docs/prompts/p3.md`, and `docs/prompts/p4.md`. All four files were preserved untouched and excluded from every commit.
- Active Crawl Website result route: `src/routes/_app.scrape.$id.tsx` → `DetailView` → `ResultBoundary` → `CrawlResultView` → `CrawlSitemapGraph`.
- Dependencies verified from `package.json`: `dagre@0.8.5` (`@types/dagre@0.7.54`), React `19.3.1`, `@tanstack/react-router@1.171.0`, `@phosphor-icons/react@2.1.10`, `zod@4.6.7`. No React Flow / XYFlow package is installed; none was added in this phase.
- Current crawl limits verified from `src/features/scrape/types/limits.ts` and `src/features/billing/catalog.ts`: `SCRAPE_LIMITS.maxPages = 50` (`free: 10`, `pro: 30`, `max: 50`), `SCRAPE_LIMITS.maxDepth = 5`.

## 2. Relevant previous implementation context

- **P07 (`docs/P07-crawl-website.md`)**: Introduced bounded HTTP crawl engine, `scrape_pages` persistence, `buildCrawlRelations`, `dagre@0.8.5` layout, `useCanvasZoom`, and `website-blueprint.md` export.
- **UI-25 (`docs/UI-25-crawl-result-and-sitemap-redesign.md`)**: Rebuilt Crawl Website results into `Sitemap`, `Pages`, and `Blueprint` tabs with a shared `CrawlPageDrawer`. Replaced the previous curve paths with orthogonal `buildSmoothStepPath`, introduced `initialCrawlViewport` with `CRAWL_READABLE_ZOOM = 0.62`, and added `ResizeObserver`-driven re-fitting when `!userAdjustedRef.current`.
- **UI-26 (`docs/UI-26-workspace-layout-foundation.md`)**: Unified the authenticated workspace shell (`.app-main` → `.app-content` → `.workspace-page`) and removed crawl-specific width overrides.
- **UI-29 (`docs/UI-29-interface-polish-and-information-hierarchy.md`)**: Replaced `.crawl-sitemap__footer` with the compact viewport-independent bottom-left `.crawl-sitemap__legend` overlay carrying the `Page links (N)` toggle.
- **FIX-09 (`docs/FIX-09-html-source-formatting-and-rendering.md`) & FIX-10 (`docs/FIX-10-image-asset-intelligence-and-retrieval-reliability.md`)**: Directly inspected; scoped to HTML source formatting and Image Asset Intelligence respectively, with zero changes to sitemap canvas rendering or crawl graph contracts.

## 3. Existing graph library and architecture

- **Layout engine**: `dagre@0.8.5` (MIT), invoked exclusively inside `layoutCrawlGraph` (`src/features/scrape/utils/crawl/graph.ts`) using `rankdir: "TB"` and discovery edges (`primaryEdges`) only.
- **Canvas renderer**: Custom HTML/CSS-transform viewport (`crawl-sitemap__viewport` → `crawl-sitemap__canvas` → `crawl-sitemap__world` with `transform: translate(x, y) scale(zoom)`).
- **Edges**: Inline SVG `<svg class="crawl-sitemap__edges">` inside `.crawl-sitemap__world` (`overflow: visible`), rendered by `CrawlSitemapEdges`.
- **Nodes**: Accessible `<button>` elements positioned absolutely at Dagre coordinates, rendered by `CrawlSitemapNodes`.
- **Pan & zoom**: `useCanvasZoom` (`src/features/scrape/hooks/use-canvas-zoom.ts`) providing bounded scale (`0.08`–`1.8`), frame-coalesced pointer panning, pointer-anchored native non-passive wheel zoom, and keyboard arrow pan.

## 4. Confirmed root cause of initial zoom-out

Read-only inspection of the reported InsForge crawl in local PostgreSQL (`scrape_id: c7017e50-7714-49ae-8c06-eb4a1e7e888a`, `source_url: https://insforge.dev/`, 10 completed pages: 1 depth-0 seed + 9 depth-1 children, 9 discovery edges, 81 observed cross-links) proved three interacting root causes:

1. **Forced fit-with-readable-floor heuristic (`viewport.ts`)**: `layoutCrawlGraph` produced a `2224×236` graph (9 siblings × `208px` + 8 gaps × `36px` + `64px` padding). On a `1216×560` canvas, `fitCrawlViewport` computed `min((1216 − 64) / 2224, (560 − 64) / 236, 1) ≈ 0.518`. Because `0.518 < CRAWL_READABLE_ZOOM (0.62)`, `initialCrawlViewport` clamped initial zoom to **`0.62` (62%)** instead of `1.0`. Even at 62%, `2224 × 0.62 = 1378.88px > 1216px`, so outer siblings (`/agents`, `/templates`) still clipped past the canvas edge.
2. **Whole-graph vertical centering (`viewport.ts`)**: `placeAxis(padding, 236, 560, 0.62, 32)` saw `236 × 0.62 = 146.32 <= 560` and vertically centered the graph (`y = 206.84`) instead of placing the homepage in the upper 20–30% of the canvas.
3. **Resize-triggered re-fit & auto-selected bright cables (`crawl-sitemap-graph.tsx`, `crawl-sitemap-edges.tsx`)**:
   - After initialization, any `ResizeObserver` size change (sidebar toggle, window resize, fullscreen toggle) while `!userAdjustedRef.current` invoked `fitToView()`, dropping zoom from `62%` down to `~52%` (or `~38%` at `900px` width).
   - `CrawlResultView` selects `pages[0]` (the homepage) on mount, and `CrawlSitemapEdges` colored `fromSelected` edges `stroke="var(--color-fg)"` (`#ffffff`, `2px`, `opacity: 1`), turning all 9 homepage edges into bright white cables on first paint.

## 5. Existing viewport initialization lifecycle

Before UI-30:

1. `CrawlResultView` mounts `CrawlSitemapGraph` on the default `Sitemap` tab.
2. `layoutCrawlGraph(pages)` runs synchronously in `useMemo` (Dagre layout on discovery edges).
3. `ResizeObserver` measures `.crawl-sitemap__canvas` (`0×0` while hidden via `display: none`).
4. Once non-zero, `initialCrawlViewport` calls `fitCrawlViewport` and clamps to `max(fitted.zoom, 0.62)`.
5. Subsequent container resizes re-ran `fitToView()` unless `userAdjustedRef.current` was set.
6. No per-result viewport persistence existed across unmounts or route switches.

## 6. Existing edge rendering implementation

Before UI-30, `buildSmoothStepPath` in `src/features/scrape/utils/crawl/graph.ts` generated orthogonal SVG paths (`M x1 y1 V midY-r Q x1 midY ... H ... Q x2 midY ... V y2`). Because all 9 InsForge children share `parentUrl = "https://insforge.dev/"` and identical `y = 146`, every edge computed the exact same `midY = 118`:

- `/agents`: `M 1112 90 V 108 Q 1112 118 1102 118 H 146 Q 136 118 136 128 V 146`
- `/alternatives/insforge-vs-firebase`: `M 1112 90 V 108 Q 1112 118 1102 118 H 390 Q 380 118 380 128 V 146`
- `/alternatives/insforge-vs-hosted-postgres`: `M 1112 90 V 108 Q 1112 118 1102 118 H 634 Q 624 118 624 128 V 146`

All 9 edges overlapped along `y = 118` into one long horizontal connection bus. Arrowheads also omitted `markerUnits="userSpaceOnUse"` and used `refX="6"` for an `8`-unit triangle tip, causing markers to scale with `strokeWidth` and poke slightly inside target node borders.

## 7. Upstream source research findings

Repositories were shallow sparse-cloned into `%TEMP%\crawlsel-ui30-research`, inspected directly, and deleted after research completed. Installed `dagre@0.8.5` was also inspected in `node_modules/dagre`. No new dependencies were installed.

| Repository / Package | Inspected Commit / Version | License | Findings & Compatibility |
| --- | --- | --- | --- |
| [n8n-io/n8n](https://github.com/n8n-io/n8n) | `a6ba875f7f6535e0b5022702e6a98b2edcc4edd3` | **Sustainable Use License v1.0** (source-available, non-OSI) | Primary interaction & geometry reference. Uses explicit `initialViewport` instead of unconditional fit, `defaultZoom = 1`, one-shot init guard, resize delta centering preserving zoom, Bézier curves for normal edges, dashed secondary connections, and neutral gray dark-mode strokes. **No n8n source code copied.** Patterns reimplemented independently. |
| [xyflow/xyflow](https://github.com/xyflow/xyflow) | `762270c4788104322c3f77c6ef6e0203f9cc8eb6` | **MIT** | Authoritative cubic Bézier formulation (`getBezierPath`, `calculateControlOffset`, `getControlWithCurvature`) and `getViewportForBounds`. Compatible; curve math independently reimplemented in `graph.ts` without installing `@xyflow/react`. |
| [bcakmakoglu/vue-flow](https://github.com/bcakmakoglu/vue-flow) | `8f609f99842cd97717dfb6e849fecce4a1b8c67f` | **MIT** | Confirms the same `getBezierPath` math and `useViewportHelper` (`setCenter`, `setViewport`, `fitView`, `zoomIn`/`zoomOut` factor `1.2`) used underneath n8n. Vue was not introduced into Crawlsel. |
| `dagre` (installed) | `0.8.5` (`node_modules/dagre/lib/layout.js`) | **MIT** | Default `ranksep: 50, edgesep: 20, nodesep: 50, rankdir: "tb"`. Computes layout bounds including `marginx`/`marginy` and honors measured node `width`/`height`. Kept as Crawlsel's sole layout engine. |

## 8. Relevant upstream source files and functions

- **n8n**:
  - `packages/frontend/editor-ui/src/features/workflows/canvas/components/Canvas.vue` — `defaultZoom = 1`, `onInit` honoring `props.initialViewport` before falling back to `onFitView({ maxZoom: defaultZoom, padding: FIT_VIEW_PADDING })`, `edgesHoveredById`.
  - `packages/frontend/editor-ui/src/features/workflows/canvas/components/WorkflowCanvas.vue` — `initialFitViewDone` one-shot initialization guard.
  - `packages/frontend/editor-ui/src/features/workflows/canvas/composables/useViewportAutoAdjust.ts` — `useViewportAutoAdjust`: shifts `x/y` by `(newRect - oldRect) / 2` keeping `zoom` unchanged; tracks `document.hidden` to skip spurious resize deltas after returning from a hidden tab.
  - `packages/frontend/editor-ui/src/features/workflows/canvas/components/elements/edges/CanvasEdge.vue` — dashed secondary links (`strokeDasharray: '5,6'`), neutral gray strokes, omitted arrowheads on secondary links.
  - `packages/frontend/editor-ui/src/features/workflows/canvas/components/elements/edges/utils/getEdgeRenderData.ts` — `getEdgeRenderData`: calls `getBezierPath` for forward and non-main connections; reserves smooth-step routing only for backwards main LR edges.
  - `packages/frontend/editor-ui/src/features/workflows/canvas/components/elements/edges/CanvasArrowHeadMarker.vue` — compact `orient="auto-start-reverse"` marker geometry.
  - `packages/frontend/editor-ui/src/features/workflows/canvas/composables/useZoomAdjustedValues.ts` — `calculateEdgeLightness` neutral gray dark-mode baseline (`0.42` lightness at 100% zoom).
  - `packages/frontend/editor-ui/src/features/workflows/canvas/composables/useCanvasLayout.ts` — `@dagrejs/dagre` layout consuming measured node dimensions.
  - `packages/frontend/editor-ui/src/app/stores/canvas.store.ts` — lightweight client UI state (no DB table for viewport preferences).
  - `packages/frontend/editor-ui/src/features/workflows/canvas/components/elements/buttons/CanvasControlButtons.vue` — compact floating Fit/Zoom-in/Zoom-out toolbar.
- **xyflow**:
  - `packages/system/src/utils/edges/bezier-edge.ts` — `getBezierPath`, `calculateControlOffset`, `getControlWithCurvature`.
  - `packages/system/src/utils/edges/positions.ts` — `getHandlePosition` (side-center anchor resolution).
  - `packages/system/src/utils/general.ts` — `getViewportForBounds` (explicit fit computation).
- **vue-flow**:
  - `packages/core/src/components/Edges/utils/bezier.ts` — `getBezierPath`.
  - `packages/core/src/composables/useViewportHelper.ts` — `setCenter`, `fitView`, `zoomIn`/`zoomOut`.

## 9. Licensing and compatibility considerations

- **n8n** uses the Sustainable Use License v1.0, which restricts commercial/SaaS redistribution. Consequently, zero n8n source code was copied into Crawlsel; only general UI/interaction concepts (initial 100% viewport, resize-delta centering with hidden-tab guard, smooth Bézier forward curves, restrained dark-mode edge contrast) were independently reimplemented.
- **xyflow** and **vue-flow** are MIT licensed. Rather than adding `@xyflow/react` (unnecessary overhead for Crawlsel's ≤50-node CSS-transform canvas) or Vue, Crawlsel reimplements the compact cubic Bézier offset function cleanly inside `src/features/scrape/utils/crawl/graph.ts`.
- **dagre@0.8.5** is MIT licensed and already installed; no dependency was added or removed.

## 10. Selected initial viewport strategy

- Replaced `CRAWL_READABLE_ZOOM = 0.62` with `CRAWL_DEFAULT_ZOOM = 1` (100% scale) in `src/features/scrape/utils/crawl/viewport.ts`.
- `initialCrawlViewport` always returns `zoom = clamp(CRAWL_DEFAULT_ZOOM, minZoom, maxZoom)` (`1.0` under the configured `0.08`–`1.8` bounds) regardless of node count, graph width, graph height, sibling count, or fit feasibility (including 50-page Max-plan crawls).
- `fitCrawlViewport` remains a strictly separate function invoked only by explicit user action (Fit button or `F` key). `CRAWL_MIN_ZOOM` was lowered from `0.15` to `0.08` after benchmarking 50-page graphs so explicit Fit View can fit even a worst-case 50-page flat star (`12572×268` needing `~9%` at `1216px` width) and a 50-page branching tree (`8476×694` needing `~14%`).

## 11. Homepage positioning behavior

- Root resolution continues using the persisted crawl model (`depth === 0 && !parentUrl`, with `!parentUrl` fallback). No root node or edge is ever fabricated.
- At `zoom = 1.0`, `initialCrawlViewport` places the root node's horizontal center at `viewportWidth / 2` and its vertical center at `CRAWL_INITIAL_ROOT_Y_RATIO = 0.22` (22% of measured canvas height), clamped so the node stays within `[padding, viewportHeight - padding - scaledHeight]`.
- When no root node exists (e.g., pure cycle), `CrawlSitemapGraph` passes `fallbackFocus = layout.nodes[0] ?? null` (deterministically sorted by `depth ASC, url ASC`) without marking it `isRoot`, falling back to graph top-center if absent.
- Verified on the real InsForge crawl (`2332×268`, root `x: 1056, y: 32, w: 220, h: 62`):
  - `1216×560` canvas: `zoom = 1`, `x = -558`, `y = 60.2` (root spans X `[498, 718]` and Y `[92.2, 154.2]`; center at exact 22% height; level-1 row at Y `[234.2, 296.2]` with `264px` below it).
  - `1024×560`: `zoom = 1`, `x = -654`, `y = 60.2`.
  - `900×560`: `zoom = 1`, `x = -716`, `y = 60.2`.
  - `390×560`: `zoom = 1`, `x = -971`, `y = 60.2`.
  - Explicit Fit View on `1216×560`: `zoom ≈ 0.494` (`x = 32`, `y = 213.8`).

## 12. Viewport lifecycle and persistence behavior

- Extracted `useCrawlSitemapViewport` (`src/features/scrape/components/results/crawl/use-crawl-sitemap-viewport.ts`) to isolate viewport measurement, initialization, resize adjustment, persistence, and pointer/keyboard navigation from rendering.
- **Resize stability**: Removed the `fitToView()` call on resize. Container resizes (sidebar expand/collapse, window resize, fullscreen toggle) call `shiftViewportForResize` to shift `pan` by `(deltaW / 2, deltaH / 2)` while keeping `zoom` unchanged. A `visibilitychange` guard ignores spurious deltas after background tabs.
- **Tab switching stability**: `ResizeObserver` ignores `rect.width <= 0 || rect.height <= 0` so hiding the Sitemap tab (`display: none`) never discards measured size or resets zoom/pan.
- **Per-result persistence**: Added Zod-validated `readSavedCrawlViewport` and `writeSavedCrawlViewport` using `sessionStorage` keyed by `crawlsel:sitemap-viewport:${scrapeId}` (no new database table). Only manual interactions (pan, zoom, wheel, arrow pan, explicit Fit View) mark `dirtyScopeRef` and write storage. Changing `scrapeId` clears `dirtyScopeRef` before initializing so one website's coordinates can never leak into another. Invalid JSON or restricted storage fails closed to the 100% homepage-focused default.
- **Node click vs drag safety**: Removed immediate `setPointerCapture` from `useCanvasZoom.startPan`; `useCrawlSitemapViewport` captures the pointer safely (`try/catch` for `setPointerCapture` / `releasePointerCapture`) only after movement exceeds `DRAG_THRESHOLD_PX (4px)`. When a drag occurs, click suppression is armed during `handlePointerEnd` and cleared on the next macrotask (`setTimeout(..., 0)`, cleaned up on unmount) so trailing post-drag pointer clicks are ignored without ever swallowing a subsequent keyboard `Enter`/`Space` activation on a node.

## 13. Bézier edge implementation

- Replaced `buildSmoothStepPath` and `CRAWL_GRAPH_EDGE_RADIUS` in `src/features/scrape/utils/crawl/graph.ts` with `buildBezierEdgePath`, `calculateControlOffset`, `controlPointForSide`, `anchorPoint`, and `resolveEdgeAnchors`.
- **Top-to-bottom discovery edges**: Always exit bottom-center of the parent node and enter top-center of the child node as `M x1,y1 C cx1,cy1 cx2,cy2 x2,y2`. Because `distance >= 0` uses `0.5 * distance`, curves are strictly monotonic in X and Y with zero overshoot and zero shared horizontal bus.
- **Observed hyperlinks & rare cycles**: Downward links use `bottom → top`; upward links use `top → bottom`; adjacent same-rank links use `right → left` or `left → right`. Non-adjacent same-rank observed cross-links (skipping intermediate siblings) arc gently below the row (`bottom → bottom`) with bounded sag `clamp(dx * 0.08, 44, 110)` so they do not slice through sibling labels.
- **Verified InsForge paths**:
  - Discovery `/agents`: `M 1166,94 C 1166,134 142,134 142,174`
  - Discovery `/alternatives/insforge-vs-firebase`: `M 1166,94 C 1166,134 398,134 398,174`
  - Discovery `/alternatives/insforge-vs-hosted-postgres`: `M 1166,94 C 1166,134 654,134 654,174`
  - Same-rank cross-link `/agents → /customers`: `M 142,236 C 462,338.4 1102,338.4 1422,236`
- **Styling & direction indicators (`crawl-sitemap-edges.tsx`, `crawl-sitemap.css`)**:
  - Default discovery edge: `var(--color-fg-tertiary)`, `1.5px`, opacity `0.75` (calm neutral gray on `#0d0d0d`).
  - Default observed link: `var(--color-fg-tertiary)`, `1.3px`, opacity `0.55`, `stroke-dasharray: "5 4"`.
  - Selected-node direct edges (noting homepage is auto-selected on mount): restrained `var(--color-fg-secondary)` at `1.6px`/opacity `0.62` (outgoing) and `1.55px`/opacity `0.56` (incoming) — avoiding both bright white cables and flooding all 9 homepage edges with purple. Unrelated edges soften to `0.32` (discovery) / `0.25` (observed).
  - Hover emphasis: pure CSS `.crawl-sitemap-edge:hover .crawl-sitemap-edge__line` over an invisible `10px` `pointer-events: stroke` hit path (zero JS state, zero React re-renders, zero a11y lint warnings).
  - Arrowheads: switched to `markerUnits="userSpaceOnUse"`, `viewBox="0 0 8 8"`, `refX="7.5"`, `refY="4"`, `orient="auto"` so arrowheads remain a crisp constant `8px` and terminate flush on the node border. Discovery edges use a compact filled triangle; observed hyperlinks use a lighter open chevron (`strokeOpacity="0.65"`) so upward/cross-rank direction remains legible without visually overpowering dashed lines.

## 14. Discovery and observed-link semantics

- `src/features/scrape/utils/crawl/relations.ts` was left unchanged: `primaryEdges` continue representing persisted `parentUrl` discovery relationships only, and `secondaryEdges` continue representing HTML links observed between captured pages only.
- Observed links never influence Dagre node placement; cycles and duplicates remain deduplicated and self-links dropped.
- The compact UI-29 `.crawl-sitemap__legend` overlay (`Discovery` solid sample, `Page links` dashed sample / interactive `Page links (N)` toggle) remains unchanged inside `.crawl-sitemap__viewport`.

## 15. Node readability and layout changes

- Node dimensions in `graph.ts` adjusted modestly from `208×58` to `220×62`; `CRAWL_GRAPH_GAP_Y` increased from `56` to `80` so cubic Bézier curves breathe naturally between ranks while keeping root + level 1 + level 2 comfortably framed at 100% zoom on a `560px`-tall canvas.
- `CRAWL_GRAPH_GAP_X` stays `36`; `CRAWL_GRAPH_PAD` stays `32`; `CRAWL_GRAPH_LABEL_MAX` stays `28`.
- `crawl-sitemap.css` updated node label typography from `12px` → `13px`, path typography from `10px` → `11px` (`line-height: 1.35`), and padding from `8px 11px` → `9px 12px`. Long titles/paths continue truncating with ellipsis and remain inspectable in full via node tooltip and `CrawlPageDrawer`.
- Removed unused `onOpenDetails` prop from `CrawlSitemapNodes` (consolidated into `onSelect` inside `CrawlSitemapGraph` after checking `consumeNodeClickSuppression()`).

## 16. Canvas navigation behavior

- Preserved pointer panning, native non-passive wheel zoom anchored to cursor, arrow-key panning, `F`-key Fit View (now guarded against `ctrlKey`/`metaKey`/`altKey` so browser `Ctrl+F`/`Cmd+F` works), compact top-right zoom controls (`-`, live `%`, `+`, Fit, Expand), and node click selection / drawer opening.
- Added `onPointerCancel={handlePointerEnd}` alongside `onPointerUp`/`onPointerLeave`.
- Replaced `ArrowUUpLeftIcon` (which resembled Undo/Reset) with `FrameCornersIcon` from already-installed `@phosphor-icons/react` to clearly signify Fit View.

## 17. Fullscreen and responsive behavior

- Preserved `.crawl-sitemap` `min-width: 0` and `.crawl-sitemap__viewport` `overflow: hidden` inside the shared UI-26 workspace boundary; graph bounds cannot expand the page horizontally.
- Preserved `.crawl-sitemap--expanded .crawl-sitemap__viewport` fullscreen styling with accessible `aria-pressed` toggle. Entering/exiting fullscreen triggers `ResizeObserver` which shifts `pan` by half the size delta while keeping the user's `zoom` intact.
- Reduced-motion media query updated to include `.crawl-sitemap-edge__line`.

## 18. Performance considerations

- Layout computation (`layoutCrawlGraph`) remains memoized solely on `[pages]` and never re-runs on pan, zoom, resize, or selection changes.
- Edge hover emphasis uses pure CSS `:hover` with zero React state updates or SVG re-renders.
- No WebGL renderer, animation particles, or new runtime libraries were introduced; supports Crawlsel's `maxPages = 50` limit with minimal DOM/SVG nodes.
- **50-page layout benchmark (`layoutCrawlGraph` via `tsx`)**:
  - Worst-case 50-page flat star (1 root + 49 depth-1 siblings): `92.69ms`, `12572×268`, **0 node overlaps** (`initialCrawlViewport`: `zoom: 1`; `fitCrawlViewport` with `minZoom: 0.08`: fits width cleanly at `~9%`).
  - Realistic 50-page multi-level tree (branching factor 3, depth 0–4, 49 primary edges + 97 cross-links with cycle): `41.30ms`, `8476×694`, **0 node overlaps** (`initialCrawlViewport`: `zoom: 1`; `fitCrawlViewport` with `minZoom: 0.08`: fits width cleanly at `~14%`).

## 19. Preserved crawl and billing behavior

- Zero changes to crawl engine (`services/crawl/*`), database schema, `scrape_pages` rows, `relations.ts`, `CrawlPagesTable`, `CrawlBlueprintView`, `CrawlPageDrawer`, artifact ownership, credit estimation/ledger, or `maxPages` entitlements.
- Historical crawl results (including the inspected InsForge crawl) immediately use the refined canvas without recrawling or consuming credits.

## 20. Modified and removed files

**Created**
- `src/features/scrape/components/results/crawl/use-crawl-sitemap-viewport.ts` (352 lines)
- `src/features/scrape/components/results/crawl/crawl-sitemap-viewport.test.tsx` (255 lines)
- `docs/UI-30-sitemap-canvas-and-edge-refinement.md`

**Modified**
- `src/features/scrape/utils/crawl/graph.ts` (324 lines) — replaced `buildSmoothStepPath` / `CRAWL_GRAPH_EDGE_RADIUS` with cubic Bézier routing, `220×62` nodes, `80px` rank gap.
- `src/features/scrape/utils/crawl/graph.test.ts` (268 lines) — updated primary edge assertions to cubic Bézier, added wide-sibling curve and same-rank cross-arc tests.
- `src/features/scrape/utils/crawl/viewport.ts` (177 lines) — replaced `CRAWL_READABLE_ZOOM` / `placeAxis` with `CRAWL_DEFAULT_ZOOM = 1`, `CRAWL_INITIAL_ROOT_Y_RATIO = 0.22`, `shiftViewportForResize`, and Zod-validated `readSavedCrawlViewport` / `writeSavedCrawlViewport`.
- `src/features/scrape/utils/crawl/viewport.test.ts` (157 lines) — updated for 100% homepage-focused initialization, 50-page-wide test, fallback focus, resize shift, and scoped persistence.
- `src/features/scrape/hooks/use-canvas-zoom.ts` (226 lines) — removed eager `setPointerCapture` from `startPan`.
- `src/features/scrape/components/results/crawl/crawl-sitemap-edges.tsx` (130 lines) — neutral gray stroke hierarchy, `userSpaceOnUse` markers (`strokeOpacity="0.65"` on observed chevron), pure CSS hover hit path.
- `src/features/scrape/components/results/crawl/crawl-sitemap-nodes.tsx` (73 lines) — removed obsolete `onOpenDetails` prop.
- `src/features/scrape/components/results/crawl/crawl-sitemap-graph.tsx` (253 lines) — decomposed viewport lifecycle into hook, passed `scrapeId`, guarded `pointercancel`, swapped Fit icon to `FrameCornersIcon`.
- `src/features/scrape/components/results/crawl/crawl-sitemap-graph.test.tsx` (239 lines) — retained core graph interaction tests (viewport lifecycle & 50-page tests split into `crawl-sitemap-viewport.test.tsx` to stay well under the 400-line ceiling).
- `src/features/scrape/components/results/crawl/crawl-result-view.tsx` (206 lines) — passes `scrapeId={detail.id}`.
- `src/styles/crawl-sitemap.css` (321 lines) — edge hover CSS, `13px`/`11px` node typography, `9px 12px` padding, reduced-motion rule.

**Removed code (inline)**: `CRAWL_READABLE_ZOOM`, `placeAxis`, `buildSmoothStepPath`, `CRAWL_GRAPH_EDGE_RADIUS`, resize-triggered `fitToView()` reset, and unused `onOpenDetails` prop on `CrawlSitemapNodes`. `rg` confirms zero remaining matches for obsolete symbols in `src/`.

## 21. Verification commands and actual results

| Command | Result | Notes |
| --- | --- | --- |
| Read-only PostgreSQL + `tsx` InsForge measurement (before & after) | **PASS** | Confirmed `62%` → `100%` initial zoom, root centered horizontally at `22%` vertical height, and cubic Bézier paths on the 10-page stored InsForge crawl. |
| `bunx --no-install tsc --noEmit` | **PASS** (exit 0) | Zero TypeScript errors across the entire project. |
| `bunx --no-install biome check <all 11 touched TS/TSX/CSS files>` | **PASS** (exit 0) | Zero errors or warnings in UI-30 files (CSS checked cleanly in final pass). |
| `bunx --no-install biome check src --max-diagnostics=5` | **FAIL (pre-existing, unrelated)** | Only 1 pre-existing CRLF formatting finding in untouched `src/features/landing/hooks/use-typewriter.ts`; 0 findings in UI-30 files. |
| `bunx --no-install vitest run viewport.test.ts graph.test.ts use-canvas-zoom.test.ts crawl-sitemap-graph.test.tsx crawl-result-view.test.tsx` | **PASS** (5 files, 47 tests) | All viewport, Bézier geometry, zoom math, sitemap graph, and crawl result view tests passed. |
| `bunx --no-install vitest run relations.test.ts result-boundary.test.tsx` | **PASS** (2 files, 13 tests) | Relations and result boundary regression tests passed. Total targeted runs: **7/7 files, 60/60 tests PASS**. |
| `50-page` graph benchmark (`tsx`) | **PASS** | Star: `92.69ms`, `12572×268`, 0 overlaps; Tree: `41.30ms`, `8476×694`, 0 overlaps; both start at `zoom: 1` and fit under `CRAWL_MIN_ZOOM = 0.08`. |
| `bunx --no-install vitest run crawl-sitemap-graph.test.tsx crawl-sitemap-viewport.test.tsx` | **PASS** (2 files, 11 tests) | Core graph, drag-click suppression/reset, resize stability, `Ctrl+F`, scoped persistence, and 50-page Fit View (`~9%`). |
| `bunx --no-install vitest run crawl-sitemap-viewport.test.tsx blueprint.test.ts blueprint-analysis.test.ts` | **PASS** (3 files, 20 tests) | Verified `Sitemap` → `Pages` → `Blueprint` → `Sitemap` tab-switch zoom/pan preservation plus all Blueprint unit suites. Combined crawl/sitemap suite: **10/10 files, 79/79 tests PASS**. |
| `bun run build` | **PASS** (exit 0) | Client and SSR (`2.15s`) production bundles rebuilt after audit fixes; pre-existing `/images/agents/provider-bottom-glow.svg` warning unchanged. |
| `rg -o ... dist/client/assets/globals-BRgfqwRA.css` | **PASS** (exit 0) | Confirmed `crawl-sitemap-edge__line`, `crawl-sitemap-edge__hit`, `crawl-sitemap-node__label` (`13px`), and `crawl-sitemap-node__path` (`11px`) emitted. |
| `rg -n "CRAWL_READABLE_ZOOM\|buildSmoothStepPath\|CRAWL_GRAPH_EDGE_RADIUS\|placeAxis" src/` | **PASS** (exit 1, 0 matches) | Zero obsolete symbols remain. |
| `bun run knip` (filtered to touched sitemap/crawl/zoom files) | **PASS** (0 matches) | Zero unused exports/files introduced by UI-30. |

## 22. Acceptance criteria matrix

| Acceptance Criterion | Status | Evidence |
| --- | --- | --- |
| Actual cause of excessive initial zoom-out identified | **PASS** | Section 4 (InsForge DB measurement proved `0.518 < 0.62` clamp + resize `fitToView`). |
| New sitemap views initialize at 100% zoom | **PASS** | `viewport.ts` (`CRAWL_DEFAULT_ZOOM = 1`), `viewport.test.ts`, `crawl-sitemap-graph.test.tsx`, InsForge measurement. |
| Initial viewport focuses on actual homepage | **PASS** | `initialCrawlViewport` centers root horizontally at 22% canvas height; deterministic fallback when root absent. |
| Entire graph is not automatically forced into initial viewport | **PASS** | Verified on 10-page InsForge (`2332×268`) and 50-page-wide test fixture (`12800×600`). |
| Users can pan to nodes outside visible region | **PASS (unit)** / **NOT VERIFIED (live browser)** | Unbounded `pan` state via pointer drag, wheel zoom, arrow keys. |
| Explicit Fit View remains available | **PASS** | `FrameCornersIcon` Fit button + un-modified `F` key tested in `crawl-sitemap-graph.test.tsx`. |
| Manual zoom changes remain respected | **PASS** | `useCrawlSitemapViewport` never resets zoom on resize or rerender; tested in `crawl-sitemap-graph.test.tsx`. |
| Ordinary component updates do not reset viewport | **PASS** | Tested with rerender, `0×0` hide simulation, resize, and selection updates. |
| Discovery edges use smooth Bézier geometry | **PASS** | `buildBezierEdgePath` in `graph.ts`, `graph.test.ts`, InsForge path verification. |
| Rigid orthogonal connection buses removed | **PASS** | `buildSmoothStepPath` / `CRAWL_GRAPH_EDGE_RADIUS` deleted; `rg` clean. |
| Connections remain attached to actual source and target nodes | **PASS** | `graph.test.ts` asserts `x1/y1/x2/y2` match parent bottom-center and child top-center. |
| Observed hyperlinks retain distinct visual semantics | **PASS** | Dashed `5 4`, lighter opacity, open chevron marker; same-rank cross-row links arc below row. |
| Existing graph legend and visibility controls remain functional | **PASS** | `.crawl-sitemap__legend` and `Page links (N)` toggle verified in `crawl-sitemap-graph.test.tsx`. |
| Nodes remain readable at normal zoom | **PASS (unit/CSS)** / **NOT VERIFIED (live browser)** | `220×62` nodes with `13px` label / `11px` mono path emitted in production CSS bundle. |
| Actual graph relationships remain unchanged | **PASS** | `relations.ts` untouched; `relations.test.ts` passed (8/8). |
| Existing node details remain accessible | **PASS** | `crawl-result-view.test.tsx` (15/15) confirms drawer opens from node and Pages row. |
| Canvas navigation does not expand workspace horizontally | **PASS (unit/CSS)** / **NOT VERIFIED (live browser)** | `.crawl-sitemap` `min-width: 0`, `.crawl-sitemap__viewport` `overflow: hidden`. |
| Existing Pages and Blueprint tabs remain functional | **PASS** | `crawl-result-view.test.tsx` (15/15). |
| Existing completed crawl results do not require recrawling | **PASS** | Verified directly against stored InsForge crawl row without new jobs. |
| No additional extraction credits consumed | **PASS** | Client-only rendering/layout changes; zero billing/crawl mutations. |
| Existing security and ownership boundaries remain intact | **PASS** | API routes, loaders, and DB queries untouched. |
| Confirmed obsolete viewport and edge rendering code removed | **PASS** | `rg` and filtered `knip` clean. |

## 23. Pending manual acceptance checks

Because automated screenshot Browser QA was prohibited in this phase, the following require manual browser review:

1. Open the stored InsForge crawl result (`/scrape/c7017e50-7714-49ae-8c06-eb4a1e7e888a`) and confirm initial zoom displays `100%`, homepage sits centered in the upper ~22% region, level-1 nodes sit comfortably below it, and node titles/paths read crisply.
2. Visually inspect cubic Bézier discovery curves fanning from the InsForge homepage (no shared horizontal bus, subtle neutral gray stroke, crisp flush arrowheads) and toggle `Page links (N)` to inspect dashed observed cross-links curving beneath the sibling row.
3. Hover individual edges to confirm subtle pure-CSS highlight without jitter, and drag starting both on canvas background and over a node button (verify dragging pans without accidentally opening the drawer).
4. Toggle sidebar collapse/expand, resize browser window, switch tabs (`Sitemap` → `Pages` → `Blueprint` → `Sitemap`), and enter/exit expanded fullscreen — confirm zoom stays unchanged and focal center holds steady.
5. Navigate to a different crawl result and back to InsForge within the same session — confirm per-result viewport state stays isolated.
6. Test touch/trackpad pinch/wheel panning and keyboard shortcuts (`Arrow*`, `F`, `Ctrl+F`/`Cmd+F`) plus `prefers-reduced-motion: reduce`.

## 24. Remaining limitations

- Visual polish, font anti-aliasing, curve aesthetics, and trackpad/touch gesture feel were verified mathematically and via jsdom/CSS inspection rather than a live browser.
- When `CrawlResultView` auto-selects the homepage (`pages[0]`), its direct outgoing discovery edges use restrained `--color-fg-secondary` (`0.62` opacity) rather than pure neutral `--color-fg-tertiary` (`0.75` opacity); verify visually in dark mode that contrast feels balanced.
- Same-rank non-adjacent observed cross-links arc below the row using bounded sag (`44`–`110px`); with `overflow: visible` they remain visible without altering `layout.height`, so when many cross-links are toggled on simultaneously at a very dense node, multiple arcs may overlap below the row.
- `kieler/elkjs` was not re-cloned during UI-30 because `dagre@0.8.5` was already the active layout engine; UI-25 previously inspected `elkjs` (`ac0e4e26958683be9b4cfd99a7c3f8f7c7a29300`, EPL-2.0 OR GPL-3.0-or-later) and rejected it.
- Adding `tabIndex={0}` to `<div class="crawl-sitemap__viewport" role="application">` was attempted and reverted because Biome's `lint/a11y/noNoninteractiveTabindex` rule forbids `tabIndex` on `<div>`; keyboard users still reach arrow-key pan and `F` fit through every focusable toolbar and node button.
- Pre-existing unrelated Biome CRLF formatting error in `src/features/landing/hooks/use-typewriter.ts` was left untouched.
- Full repository-wide `knip` and full repository-wide `vitest` suite were not executed during this scoped phase (targeted 10-file / 79-test crawl verification and touched-file `knip` check were run instead).

## 25. Commit hashes

- `573b3fa` — `feat(sitemap): replace orthogonal edges with cubic bezier curves`
- `9cad500` — `fix(sitemap): initialize viewport at 100% centered on homepage`
- `e2c6304` — `style(sitemap): improve node readability at default zoom`
- `71331fb` — `docs(ui-30): record sitemap canvas and edge refinement report`
- `e922761` — `fix(sitemap): harden drag suppression, 50-page fit floor, and chevron contrast`
- `a87ade8` — `docs(ui-30): record post-audit fixes and 50-page benchmark`
- Final test & report commit (`test(sitemap): verify zoom preservation across result tabs`) committed on `main` (see `git log -1`).
- Note: `resetZoom` remains part of `useCanvasZoom`'s reusable hook return object (unused by `CrawlSitemapGraph`, left intact as part of the hook API).
- Note: hovered unselected edges highlight their stroke via pure CSS (`--color-fg-secondary`, `1.75px`) while keeping the existing arrowhead marker fill (`--color-fg-tertiary`) to avoid React re-renders or inline `<style>` hacks.
- No push performed (`git push` omitted per Section 23 instructions). Pre-existing uncommitted user changes in `docs/prompts/p1.md`, `p2.md`, `p3.md`, and `p4.md` remain untouched.

## 26. Final implementation status

**COMPLETE** for the UI-30 implementation scope (code, CSS, focused tests, typecheck, scoped Biome lint, filtered `knip`, and production client/SSR build). Manual browser visual and interactive acceptance checks remain pending as listed in Section 23.
