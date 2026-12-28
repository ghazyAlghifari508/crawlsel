# UI-25 — Crawl Result, Sitemap & Page Explorer Redesign

Date: 2026-12-29

## A. Implementation status

**COMPLETE** for the UI-25 implementation scope. The completed Crawl Website result is now a focused exploration workspace: a compact summary over three primary views (`Sitemap`, `Pages`, `Blueprint`) plus one shared contextual page drawer, with the old all-in-one stack deleted rather than hidden. Typecheck, scoped lint, targeted component/unit tests and the production build pass. Live browser visual/responsive verification and live-artifact verification against a real stored crawl were **NOT** performed (see Sections K and M), per the phase rules that forbid automated screenshot Browser QA.

## B. Previous implementation audit

| Area | Previous implementation | Confirmed problem |
| --- | --- | --- |
| Result architecture | `CrawlResultView` rendered `CrawlOverview` → `CrawlSitemapGraph` → `.crawl-split` (`CrawlPageInventory` + `CrawlPageExplorer`) in one vertical stack (`src/features/scrape/components/results/crawl/crawl-result-view.tsx`, 154 lines) | Every view competed for one long page; the reader scrolled past a sitemap, an inventory and a permanent explorer to reach anything. |
| Graph library | `dagre@0.8.5` (`package.json`), used in `src/features/scrape/utils/crawl/graph.ts` | Adequate engine; the configuration was the problem, not the library. |
| Layout algorithm | Dagre layered `rankdir: "TB"`, `nodesep: 48`, `ranksep: 64`, node `200×64`, cubic Bézier edges from `dagre` control points or node-centre fallbacks | Curves passed through node bodies, and the widening `ranksep` inflated total graph height. |
| Viewport behavior | `useCanvasZoom` defaults `minZoom 0.54 / maxZoom 1.54`; `fitToView` clamped to `min(..., 1)` then `max(minZoom, ...)` inside a `clamp(360px, 52vh, 560px)` viewport, re-fitting on every `ResizeObserver` tick while the user had not dragged | Small viewport + forced whole-graph fit + a 0.54 floor = the reported unreadable opening zoom. The 0.54 floor also made a genuine “fit everything” impossible. |
| Root identity | `isRoot: row.depth === 0 \|\| !row.parentUrl` | Any orphan row (no parent, deeper) was also labelled `Start`. |
| Node content | 200×64 button with a status glyph + truncated label + a second row of `depth N` and `in in, out out` metrics, plus a `Start` badge | Four metadata fragments in one small card; labels unreadable at the fitted zoom. |
| Page inventory | A `max-height: 560px` internal scroller of list buttons, each with title, full URL and a status/HTTP/depth meta line | A nested scroll area inside an already long page; visually heavy rows. |
| Page explorer | Permanent right-hand panel of the split that eagerly loaded `detail.pages[0]` content and re-rendered every captured section at once (`CrawlPageExplorer` → `CrawlPageDetailView`) | Loaded content the reader never asked for, forced a wide split on desktop, and stacked every field. |
| Blueprint | Not a view: a `Download .md` button in the overview header that lazily fetched all pages and generated the document | The blueprint artifact was invisible in the UI and the only action was an opaque download. |
| Scroll ownership | Document scroll plus `max-height: 560px` inventory plus `max-height: 480px` content blocks | Competing nested scrollbars and an extremely long page. |

## C. External source-code research

Repositories were shallow sparse-cloned into `%TEMP%\crawlsel-ui25-research`, inspected directly, and deleted afterward. No code from them was copied into Crawlsel, and **no dependency was added**.

| Repository | Commit / version | Source file | Component / function | Pattern studied | Adaptation into Crawlsel |
| --- | --- | --- | --- | --- | --- |
| [xyflow/xyflow](https://github.com/xyflow/xyflow) | `69efc8ec49fd8521326898377a568ece0870da7b` (`@xyflow/react` 13.1.0), MIT | `packages/system/src/utils/general.ts` | `getViewportForBounds`, `getBoundsOfRects` | Fit computes `min(xZoom, yZoom)` from *measured* viewport minus padding, then `clamp(zoom, minZoom, maxZoom)` and centres on bounds centre | Reimplemented as the pure `fitCrawlViewport` in `src/features/scrape/utils/crawl/viewport.ts`; same math, no library, because Crawlsel’s canvas is a CSS transform, not React Flow. |
| xyflow | same | `packages/react/src/hooks/useNodesInitialized.ts`, `packages/system/src/utils/general.ts` | `useNodesInitialized`, `getNodeDimensions` | Do not fit before nodes are measured; node dimensions come from measurement | Initial fit now requires a measured canvas (`ResizeObserver`) and the layout’s own node dimensions; no fit runs at zero size. |
| xyflow | same | `packages/react/src/types/general.ts` (`FitViewOptions`), `packages/react/src/hooks/useReactFlow.ts` | `fitView({ padding, minZoom, maxZoom })` | Fit is an explicit, bounded user action with padding, not an implicit reset on every render | `handleFit` in `crawl-sitemap-graph.tsx` is explicit; resize only re-fits while the reader has not taken manual control. |
| xyflow | same | `packages/react/src/additional-components/Controls/Controls.tsx`, `packages/react/src/components/Panel/index.tsx` | `Controls` (zoom in/out, fit), `Panel` | One compact floating control group instead of several toolbars | Single `crawl-sitemap__controls` panel with zoom −/%, zoom +, Fit and Expand; no duplicate zoom toolbars. |
| xyflow | same | `packages/system/src/utils/graph.ts`, `packages/system/src/xypanzoom/utils.ts` | `getSmoothStepPath`, `wheelDelta` | Orthogonal “smooth step” connector with a corner radius; wheel delta normalized for line/page modes | `buildSmoothStepPath` in `graph.ts`; wheel normalization retained from the existing `normalizeWheelDelta` hook. |
| [kieler/elkjs](https://github.com/kieler/elkjs) | `ac0e4e26958683be9b4cfd99a7c3f8f7c7a29300` (0.13.0), EPL-2.0 OR GPL-3.0-or-later | `README.md`, `src/js/elk-api.js`, `package.json` | `ELK.layout`, `layoutOptions`, `org.eclipse.elk.layered` | Layered layout with ports and per-element options; Web Worker or bundled build required | **Rejected.** Its layered options (port placement, orthogonal routing) are richer than needed, it ships as a GWT bundle or worker pair, and the licence is EPL/GPL — all avoidable for a ≤50-node, single-edge-kind tree. Round 6 of the phase forbids installing both engines without a justified requirement. |
| [dagrejs/dagre](https://github.com/dagrejs/dagre) | `0408ab879c8a0cfb105889fdc1c70a52027f9910` (3.1.6-pre), MIT | `lib/layout.ts`, `lib/types.ts` | `layout(g, opts)`, `graphDefaults`, `ranksep/nodesep/edgesep/marginx/marginy` | Defaults are `ranksep 50`, `nodesep 50`; margins are part of the computed `width/height`; node label carries measured `width/height` | Kept `dagre@0.8.5` (already installed) and tightened `nodesep 36` / `ranksep 56` with `margin 32`, feeding measured `208×58` node labels. |
| [firecrawl/firecrawl](https://github.com/firecrawl/firecrawl) | `dc89231329ee47833ef13ef96e6f4bf87066a900`, AGPL-3.0 | `apps/api/src/lib/crawl-redis.ts`, `apps/api/src/lib/entities.ts`, `apps/api/src/lib/robots-txt.ts` | crawl state store, `ScrapeMetadata`, robots handling | Crawl results are organized per-page with a status, an HTTP code and optional error, and “discovered” is distinct from “successfully scraped” | **Reference only, no code and no engine change.** Crawlsel keeps its own persisted `scrape_pages` rows; the model confirms the summary must separate `discovered` from `crawled` and keep failed/skipped distinct. AGPL is not compatible with direct copying, so nothing was reused. |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | inspected in the previous phase (`42c55c5e1be513ae0229df1a328816b6bd116e62`), MIT | `apps/v4/registry/new-york-v4/ui/tabs.tsx`, `tooltip.tsx` | `TabsList` line variant, `Tooltip` | Minimal underline tabs; icon-only buttons carry a tooltip | Reused Crawlsel’s own `useTabIndicator` + `nextTabTarget` in the new shared `ResultTabs`; icon buttons use the existing Knowns `TooltipGroup`. No Radix or new UI framework. |
| Knowns UI (vendored, MIT) | in-repo `src/components/ui/knowns` | `tooltip.tsx` | `Tooltip`, `TooltipGroup`, `TooltipGroupHighlight` | Shared floating tooltip for a toolbar of icon buttons | Used directly for the sitemap controls and the document toolbar. |
| [Relume](https://www.relume.io/) | Public product pages only | n/a | Sitemap product | Hierarchy-first website architecture exploration | **Visual reference only.** No proprietary asset or code was obtained; the node/path/hierarchy presentation is an original Crawlsel implementation from its own graph data. |
| [TanStack Table](https://github.com/TanStack/table) | Not cloned | n/a | n/a | Server/client table state | **Not introduced.** Crawlsel’s maximum crawl is `SCRAPE_LIMITS.maxPages = 50`, so a plain semantic `<table>` with `useMemo` filtering is sufficient and avoids a new dependency. |

## D. Graph architecture

- **Graph data contract** (`src/features/scrape/utils/crawl/relations.ts`): `primaryEdges` come from the persisted `parent_url` the crawler recorded when it queued a URL; `secondaryEdges` come from links the crawler actually observed in captured page HTML (`outgoingPages`). Both are deduplicated per direction, self-links and links to pages outside the result are dropped, and cycles are handled by the key sets (existing `relations.test.ts` covers all four cases).
- **Node semantics**: one node per persisted `scrape_pages` row — real URL, title, status, HTTP code, depth, and observed in/out counts. A node is never synthesized.
- **Edge semantics**: solid = discovery parent; dashed = observed HTML link. The dashed edges are **not** a fabricated parent-child hierarchy; the existing behaviour (only the selected page’s observed links are revealed, and only on request) is preserved.
- **Observed vs derived**: nothing derived. There is no URL-path-derived hierarchy in the graph; the path shown inside a node is the page’s own normalized path, labelled as such.
- **Root**: `isRoot` is now the persisted seed — the depth-0 row without a parent — with a no-parent fallback. A deeper orphan is no longer marked `Start` (asserted in `graph.test.ts` and `crawl-sitemap-graph.test.tsx`).
- **Layout**: Dagre layered `TB` on discovery edges only, so observed cross-links can never move a node (existing assertion retained).
- **Node dimensions**: `208×58` measured for the new two-line node (title 12 px + path 10 px with padding), fed into Dagre so the layout uses real sizes.
- **Edge routing**: orthogonal smooth-step (`M … V … Q … H … Q … V`), corners radius 10, leaving the parent’s bottom edge and entering the child’s top edge; `overflow: visible` on the SVG keeps the connectors outside the world bounds visible.
- **Initial viewport**: `initialCrawlViewport` shows a graph that fits at ≤100 %; a graph that would shrink below `CRAWL_READABLE_ZOOM = 0.62` opens at 0.62 on the root instead. `Fit` (`fitCrawlViewport`) always computes the true whole-graph zoom with 32 px padding.
- **Zoom behaviour**: canvas bounds are `0.15 … 1.8`, so Fit can genuinely show a wide crawl; wheel zoom is anchored at the pointer and clustered per frame.
- **Fit view**: explicit control (plus `F`), never an automatic reset on selection.
- **Selection**: `aria-pressed` on a real button; selection is a hairline accent plus a subtle surface change, and the selected node’s edges are emphasized.

## E. Layout engine decision

| Option | Fit for Crawlsel | Decision |
| --- | --- | --- |
| Previous Dagre configuration | Library already installed and working; only spacing, node size, edge routing and viewport were wrong | **Kept and corrected** |
| xyflow (`@xyflow/react`) | Strong, but a virtualized React canvas + d3-zoom for ≤50 nodes duplicates the existing CSS-transform canvas and adds a large dependency | Not adopted |
| Dagre (newer release) | Same algorithm, no behaviour gain for this graph shape | Not upgraded |
| ELK.js | Better orthogonal routing/ports, but a GWT/worker bundle for a dependency-free need, EPL/GPL licence, and no justification for two engines | Not adopted |

**Dependency changes:** none added, none removed. `dagre@0.8.5` remains the only layout engine.

## F. Result information architecture

- **Website identity**: unchanged shared `ResultHeader` (captured title or normalized hostname + one clickable source URL). No duplicate domain, URL, Completed badge, timestamps or New extraction button. The crawl top area now shares the full workspace width (`detail--full`), replacing the design-only override.
- **Crawl summary**: one restrained line — `30 discovered · 28 crawled · 2 failed` — from `countCrawlPages` over the persisted rows, plus the real scope limit, optional skipped/pending counts, and the existing partial/all-failed notice. No statistic cards, no charts, no rings.
- **Sitemap tab (default)**: the graph canvas described in Section D; it fills the workspace height (`clamp(420px, calc(100dvh − 340px), 920px)`), with one compact control group, a dot grid, and a one-line legend. An in-workspace Expand toggle gives a larger canvas without a marketing-style fullscreen overlay.
- **Pages tab**: compact table — Page (title over path, seed labelled), Status, HTTP, Depth, and one `Page details` action. Search covers title, URL and path; the status filter offers only real persisted statuses.
- **Blueprint tab**: the deterministic `website-blueprint.md` built from persisted pages, shown through the shared document surface (Rendered/Source, Copy, Download). The all-pages payload is fetched only when this tab is first opened.
- Views mount on first open and stay mounted, so search, scroll and the fetched blueprint survive tab switches, and switching tabs never triggers a crawl or a credit charge.

## G. Page detail explorer

- **Shared component**: `CrawlPageDrawer` (+ `CrawlPageDetailViews`) is the single explorer, opened from a Sitemap node or a Pages row.
- **Presentation**: a dismissible right-side drawer (480 px, full-width bottom sheet under 600 px) with a backdrop, `Escape` to close, focus moved to Close on open and returned to the trigger on close. It is not part of the main layout and does not exist until a page is selected.
- **Viewport preservation**: opening and closing the drawer never touches the graph transform.
- **Available views**: Overview (status, HTTP, depth, path, discovered-from, description, outgoing count), Content (captured text), Headings (levels preserved as H1–H6 with restrained indentation), Links (internal/external groups or the flat list), Images (captured references only).
- **Data sources**: `CrawlPageSummary` for the header and Overview facts; `GET /api/scrape/:id/page/:pageId` (owner-scoped, `readCrawlPage`) for content, loaded once per page and cached in the drawer.
- **Unavailable fields**: no canonical URL, content type, stored image files or AI descriptions exist in the crawl contract, so none are shown.

## H. Blueprint integration

- **Artifact contract**: there is no stored blueprint file. The document is produced deterministically by `buildWebsiteBlueprint` from the persisted pages plus `captureAt`/scope/domain, and the old download did exactly this on demand. UI-25 keeps that pipeline untouched and shows the same bytes.
- **Rendered / Source**: `DocumentSurface` with the shared safe Markdown renderer (`MarkdownDocumentView`, raw HTML never interpreted, `http(s)` links only) and the shared line-numbered source view.
- **Copy** copies the complete generated document; **Download** writes `website-blueprint.md` (`text/markdown;charset=utf-8`) with the existing blob helper. Both reuse one in-memory document.
- **Legacy compatibility**: missing content, older rows without `outgoingPages`, and partial crawls all flow through the existing blueprint generator, which already handles them; when no page completed, the view states that no blueprint can exist instead of generating an empty one.

## I. Data integrity

- Nodes represent actual persisted page rows only; no node is synthesized.
- Edges preserve the two actual semantics (discovery parent, observed link) and are still deduplicated and cycle-safe.
- There is no derived hierarchy claiming to be observed relationships; the graph carries no path-derived edges.
- Every metadata value comes from the persisted crawl row; the summary distinguishes `discovered` from `crawled`.
- Missing data is never fabricated: unsupported sub-crawls (no content, no description, no images) render explicit empty states.
- Partial results stay accessible: the sitemap, the inventory and the blueprint all render for `failed` crawls that persisted pages, and the failed rows are labelled and colour-coded without a saturated card.

## J. Removed legacy UI

| Removed feature | Deleted components / state | Retained infrastructure |
| --- | --- | --- |
| All-in-one result containers | `crawl-overview.tsx`, `.crawl-overview*`, `.crawl-stats*`, `.crawl-section-title`, `.crawl-split`, `.crawl-panel*` CSS | `CrawlSummary` (new, same real counters) |
| Old sitemap parts | `crawl-sitemap-graph-edges.tsx`, `crawl-sitemap-graph-nodes.tsx`, `crawl-sitemap-selection.tsx` and their CSS; the `topbar` + fixed `52vh` viewport | `dagre`, `layoutCrawlGraph`, `useCanvasZoom`, `buildCrawlRelations` |
| Permanent inventory + explorer split | `crawl-page-inventory.tsx`, `crawl-page-explorer.tsx`, `crawl-page-detail.tsx` (and its test), `.crawl-inventory*`, `.crawl-explorer`, `.crawl-detail*` CSS | `loadCrawlPageDetail`, `crawlStatusText`, `EmptyState`, `Notice` |
| Duplicate download button in the header | `downloading`/`downloadNotice` state in the result view and the overview download action | `buildWebsiteBlueprint`, `downloadTextFile` |
| Duplicate blueprint renderer | `design-md-panel.tsx` (its markup became the shared `DocumentSurface`) | `design-markdown-*` moved to `shared/markdown-*` |
| Duplicate tab markup | Hand-rolled `design-tabs` list in `DesignResultView` | Shared `ResultTabs` used by both results |
| Obsolete copy | `crawlResult.title/sitemapTitle/inventoryTitle/explorerTitle/viewDetails/startBadge/allLinks/…` | The keys the new views actually use |

Repository-wide search confirms no remaining references to `crawl-split`, `crawl-panel`, `crawl-inventory`, `crawl-overview`, `crawl-detail__*` or `design-md-surface`.

## K. Verification matrix

| Scenario | Expected behaviour | Actual behaviour | Status | Evidence |
| --- | --- | --- | --- | --- |
| Type checking | No type error | `tsc --noEmit` exits 0 | **PASS** | `TSC_EXIT=0` |
| Scoped lint/format | Clean for touched trees | `biome check src/features/scrape src/config src/styles src/lib` clean after formatting | **PASS** | 431 files, no findings |
| Repo-wide lint | Clean | `biome check .` reports 122 errors, all outside UI-25: `.agents/skills/**` (untracked agent skill files) and one pre-existing format finding in `src/features/landing/hooks/use-typewriter.ts`; `biome check src` reports exactly that one error | **PARTIAL** | Pre-existing; `git status` shows neither file modified by UI-25 |
| Targeted tests | Pass | 16 files / 104 tests pass (crawl result, sitemap, drawer, blueprint, viewport, graph, relations, boundary, DESIGN.md, markdown renderer) | **PASS** | Final run after last edit |
| Full `src/features/scrape` suite | Pass | 89 files / 521 tests pass; 1 pre-existing HTML handler integration assertion fails (`failureReason` `content-capture` vs actual `browser-init`) | **PARTIAL** | Failure pre-dates UI-25; `services/` untouched (`git diff` empty) and it reproduces standalone |
| Production build | Succeeds | `vite build` succeeds | **PASS** | `BUILD_EXIT=0` |
| Unused exports | No new dead exports | `knip` findings in touched areas cleared (`crawlUrlReferenceLabel`, relation interfaces narrowed) | **PASS** | `knip` |
| Default Sitemap tab | Sitemap selected, only the canvas mounted | Asserted | **PASS** | `crawl-result-view.test.tsx` |
| Tab switching | Keyboard arrows switch, panels mount on first open only | Asserted | **PASS** | same |
| Graph layout / edges | Discovery-only layout, orthogonal edges, dedup, root = seed | Asserted | **PASS** | `graph.test.ts`, `crawl-sitemap-graph.test.tsx` |
| Initial viewport | Small graph whole, large graph readable on root, Fit shows everything | Asserted through the pure functions | **PASS (unit)** / **NOT VERIFIED (visual)** | `viewport.test.ts` |
| Zoom / Fit / pan | Controls work, reader zoom preserved across updates | Asserted | **PASS** | `crawl-sitemap-graph.test.tsx` |
| Page drawer | Opens from node and row, caches, retries, closes on Escape, focus returns | Asserted | **PASS** | `crawl-result-view.test.tsx` |
| Pages search/filter | Title, URL, path, status filter, clear | Asserted | **PASS** | same |
| Blueprint | One load, copy, download, error, empty | Asserted | **PASS** | same |
| Partial / all-failed results | Accessible with real counters | Asserted | **PASS** | `crawl-result-view.test.tsx`, `result-boundary.test.tsx` |
| Live crawl result in a browser | Visual/responsive behaviour | Not executed (forbidden screenshot QA) | **NOT VERIFIED** | — |
| Live stored-artifact replay | Real DB + real crawl | Not executed (no DB configured in this session) | **NOT VERIFIED** | — |

## L. Repository changes

**Created**
- `src/features/scrape/components/shared/result-tabs.tsx`, `src/styles/result-tabs.css`
- `src/features/scrape/components/shared/document-surface.tsx`, `src/styles/design-agent-dialog.css`
- `src/features/scrape/components/shared/markdown-document-view.tsx`, `markdown-source-view.tsx`, `markdown-source-highlight.ts` (+ tests) — moved from `results/design`
- `src/styles/markdown-document.css` (from `design-markdown.css`)
- `src/features/scrape/components/results/crawl/crawl-summary.tsx`, `crawl-pages-table.tsx`, `crawl-page-drawer.tsx`, `crawl-page-detail-views.tsx`, `crawl-blueprint-view.tsx`, `crawl-sitemap-edges.tsx`, `crawl-sitemap-nodes.tsx`
- `src/features/scrape/utils/crawl/viewport.ts` (+ `viewport.test.ts`), `url-label.ts`
- `src/lib/safe-url.ts`

**Modified**
- `src/features/scrape/components/results/crawl/crawl-result-view.tsx`, `crawl-sitemap-graph.tsx`, `crawl-page-status.ts` (+ both tests)
- `src/features/scrape/utils/crawl/graph.ts` (+ test), `relations.ts`
- `src/features/scrape/components/results/design/design-result-view.tsx` (+ test)
- `src/features/scrape/components/detail/detail-view.tsx`, `result-boundary.test.tsx`
- `src/config/copy-crawl.ts`
- `src/styles/{globals,crawl-result,crawl-explorer,crawl-sitemap,design-result,result-shell}.css`

**Deleted**
- `results/crawl/{crawl-overview,crawl-page-inventory,crawl-page-explorer,crawl-page-detail,crawl-page-detail.test,crawl-sitemap-graph-edges,crawl-sitemap-graph-nodes,crawl-sitemap-selection}.tsx`
- `results/design/design-md-panel.tsx`
- `src/styles/design-markdown.css` (content moved)

**Dependencies:** none added, none removed.

**Commits**
- `2949e7b` `refactor(results): share document surface, markdown renderer, and result tabs`
- `e1c6fa6` `fix(sitemap): improve graph layout and viewport initialization`
- `890f49e` `feat(crawl-result): introduce sitemap pages and blueprint views`
- `f6edf12` `refactor(crawl-result): remove obsolete result presentation`
- `76b2460` `refactor(crawl-result): refine drawer focus and page inventory actions`

## M. Remaining limitations

- **Unsupported graph relationships**: the crawl contract records one discovery parent plus observed links; it has no navigation/component semantics, so the UI does not claim any.
- **Layout limitations**: Dagre’s layered placement is deterministic but can still place a very wide sibling group off-centre; the reader can always Fit or pan. Level-of-detail culling is not implemented because the product caps crawls at 50 pages.
- **Missing page metadata**: canonical URL, content type and stored image files are not captured by Crawl Website, so they are absent from the detail views.
- **Legacy artifact limitations**: a stored crawl without page content (older schema) shows the real metadata and an explicit empty content state; the blueprint generator already handles those rows.
- **Visual verification**: initial zoom, node legibility and responsive drawer behaviour were verified through pure functions and jsdom only — not with a live browser.
- **Verification blockers**: no PostgreSQL instance or live provider credentials were available, so a real stored crawl was not replayed end to end.
- **Pre-existing failure**: `src/features/scrape/services/html/handler-failures.integration.test.ts` fails on a `failureReason` assertion (`content-capture` vs `browser-init`). It is unrelated to UI-25 (no `services/` diff) and was left untouched.
