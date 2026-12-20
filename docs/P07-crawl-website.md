# Phase 07 — Crawl Website End-to-End

## A. Final Status

**COMPLETE locally.** Crawl Website is registered and operational as the fourth extraction mode alongside Generate DESIGN.md, Scrape HTML, and Scrape Images. Bounded crawling, persistent frontier recovery, structured page extraction, owner-scoped result APIs, page inventory and Page Explorer, visual sitemap, and deterministic `website-blueprint.md` export are implemented and verified against controlled local fixtures, an isolated PostgreSQL database, and the existing worker lifecycle. Browser UI QA, DevTools QA, and visual screenshot comparison were not performed because explicit authorization was not provided.

## B. Reused and Adapted Implementations

- Reused the existing guarded HTTP transport (`src/lib/fetch-html.ts`), URL validation and DNS pinning, PostgreSQL job claims, lease fencing, retries, timeout/abort, history, deletion, artifact store, workspace submission API, and result orchestration.
- Reused the existing `scrape_pages` and `scrapes` schemas without migration. The crawl-page table already covered URL, parent URL, depth, status, title, HTTP status, structured content, failure code, and error.
- Extracted one shared robots loader (`src/features/scrape/services/robots-policy.ts`) from the duplicated Scrape Images policy so both crawl and image retrieval use the same RFC 9309 handling and crawl-delay parsing (`crawlDelaySeconds`).
- Adapted the EVVibe crawl engine, structured extraction, URL filter, relation derivation, dagre graph layout, blueprint generator, page status, and result surfaces to Crawlsel types, copy, design tokens, and contracts.
- Added one dependency only: `dagre` (`0.8.5`) with `@types/dagre` (`0.7.54`) for the visual sitemap layout. No mermaid or second visualization framework was installed.

## C. Crawl Engine and Access Policy

- Settings remain the existing validated contract: `maxPages` default 10/max 50, `maxDepth` default 2/max 5, optional `urlRegex`, `mainContentOnly` true, `followSubdomains` false, `includeLinks` true, `includeImages` true.
- Bounded breadth-first traversal with visited-URL deduplication, page/depth caps, and a persistent PostgreSQL frontier. Completed pages are reused on recovery without refetching; observed links are re-evaluated so a crash between discovery and persistence still recovers.
- Scope is restricted to the seed host/port, with credentials and non-HTTP(S) schemes rejected. Subdomains are followed only when explicitly enabled. Redirect destinations are revalidated against the same scope.
- URL regex evaluation runs in an isolated worker thread with bounded memory and wall-clock time, preventing pathological expressions from blocking the crawl loop.
- robots.txt is loaded once per origin through the shared loader. Disallowed pages are recorded as skipped (`WEBSITE_ACCESS_DENIED`) without being fetched; 429/5xx or invalid policies fail closed. Per-origin request pacing honors a 1-second floor and robots `Crawl-delay`, serialized with a PostgreSQL advisory lock; delays above 60 seconds are rejected.
- Structured extraction is deterministic HTML extraction only: title, description metadata, heading hierarchy, main content, sections, internal/external links, images, and observed HTML tags. It honors `mainContentOnly`, `includeLinks`, and `includeImages`, enforces content bounds, and never claims JavaScript-rendered content.
- Terminal outcomes are classified from real evidence: partial success stays completed with per-page failures; all-pages-failed fails the job with the dominant HTTP status or typed failure code while preserving persisted failure evidence.

## D. Persistence, Frontier and Recovery

- Discovered pages are inserted as `queued` under the active job claim fence; processed pages are upserted by owner-scoped URL uniqueness so retries never duplicate rows.
- Every write verifies the claim predicate inside a transaction and throws `STORAGE_FAILED` (`lease-lost`) when the lease is gone, so stale workers cannot mutate results.
- Real counters (`discoveredPages`, `visitedPages`, `completedPages`, `skippedPages`, `failedResources`) are recomputed from persisted page rows after each page and reported through progress metadata.
- Retry reuses completed pages and resumes the queued frontier. Timeout/abort exits cleanly without artifacts or fabricated pages.
- Deletion uses the existing soft-delete transaction and artifact outbox; owner-scoped detail and crawl page reads reject foreign, missing, or deleted ids with the same not-found error.

## E. Page Explorer and Visual Sitemap

- Result payload carries only page summaries; completed page content loads on demand from `GET /api/scrape/:id/page/:pageId` and is cached per selection. Full content loads only for explicit blueprint export via `GET /api/scrape/:id/pages`.
- Overview shows actual discovered/completed/skipped/failed/pending counters, source website, configured page limit, HTTP-only limitation note, and honest partial/all-failed notices.
- Page Inventory supports search, status filtering, and keyboard arrow navigation over real persisted pages.
- Page Explorer renders status, HTTP status, depth, title, URL, description, headings, sections, content, internal/external links, image references, observed elements, and truthful notices for pending, skipped, and failed pages. Duplicate headings/sections/links/images use occurrence-based keys.
- Visual sitemap lays out persisted pages with dagre: solid edges are discovery parent relationships; dashed edges are observed HTML links revealed on demand for the selected page. Nodes use real page ids, show status markers and depth, and are regular accessible buttons. Supports zoom controls, wheel zoom, drag pan, keyboard pan, fit-to-view, and selection sync with the Page Explorer. Cycles, duplicate links, self-links, missing parents, and partial results are handled without fabricated edges.

## F. Website Blueprint Generation

- `buildWebsiteBlueprint` generates `website-blueprint.md` deterministically from persisted pages: website overview and crawl summary, page inventory table, hierarchical relationships, shared navigation observations, page-specific links, heading-structure patterns, shared observed HTML elements, per-page details, crawl coverage, failed/skipped pages, raw evidence appendix, and an evidence/interpretation boundary statement.
- Untrusted titles, descriptions, section text, URLs, and errors are sanitized before entering Markdown (control characters stripped, single-lined, `<`/`>` escaped, table cells pipe-escaped).
- Coverage limitations state observed depth, configured limits, page-limit versus depth-limit stops, and skipped/failed counts without claiming complete website coverage. No page content, relationship, or template is fabricated; patterns require matching heading structure across at least two pages.
- Download uses the complete persisted document fetched only when requested; no AI enrichment or separate document infrastructure was added.

## G. End-to-End Extraction Evidence

Controlled local fixtures, an isolated PostgreSQL database, and temporary filesystem artifact storage verified:

- Authenticated submission, all-four-mode production registration, real worker claim/execution, page persistence, counters, lazy page reads, full-page export, blueprint generation, history listing, cross-tenant denial, and deletion cleanup.
- Crawl scope (seed host restriction, subdomain opt-in), robots disallow/allow override, out-of-scope redirect blocking, in-scope redirect handling, `mainContentOnly`, `includeLinks`, `includeImages`, 1-second pacing floor, robots `Crawl-delay: 2`, and fail-closed robots.txt errors.
- Max page and depth limits, breadth-first order, regex filtering, partial page failures (404, non-HTML, oversized, empty), all-pages-failed classification with preserved evidence, and zero artifacts stored by crawl.
- Interrupted-job recovery reusing completed pages and resuming queued frontier without refetching, duplicate prevention, lease-loss rejection on stale tokens, and timeout cleanup.
- Component tests cover overview counters and notices, inventory search/filter, lazy explorer caching and selection sync, blueprint export over complete pages, sitemap edges/selection/zoom/pan/keyboard accessibility, duplicate-key safety, and crawl result boundary for completed, partial-failed, and empty-failed runs.

## H. Four-Mode Availability and Regression Results

All four production handlers are registered: `crawl`, `design`, `html`, `images`. Mode-availability tests for DESIGN.md, Scrape HTML, and Scrape Images were updated to assert the new crawl registration instead of its former unavailability.

Final commands and results after the last edit:

- `bun install --frozen-lockfile`: passed; 271 installs across 454 packages, no changes.
- `bun run typecheck`: passed.
- `bun run lint`: passed; 360 files checked.
- `bun run knip`: passed with no unused files, exports, or dependencies.
- `bun run test`: passed; **89 files, 493 tests**.
- Focused crawl suite (engine, utils, components, contracts, progress, result boundary, and existing mode lifecycle tests): **23 files, 128 tests**, passed.
- `bun run build`: passed for client and SSR production builds.
- Manual TypeScript/TSX files remain below the 400-line ceiling; the largest is `src/db/schema/scrape.ts` at 399 lines (unchanged).

The previously observed recovery integration timeout did not recur; recovery tests passed on their own and in the full suite without weakening assertions or raising timeouts.

## I. Deferred Integrations and Blockers

- Cloudflare Browser Run live verification: deferred; credentials unavailable. Crawl Website intentionally uses guarded HTTP and does not acquire a browser.
- Live R2 verification: deferred; credentials unavailable.
- Live 9Router verification for other modes: unchanged from prior phases.
- Browser UI QA, DevTools QA, and automated screenshot comparison: not performed without explicit authorization.

These deferrals do not affect local crawl, sitemap, blueprint, persistence, or four-mode registration evidence.

## J. Commit and Confirmed Remote SHA

Atomic implementation commits on `main`:

- `f2bbb25c02879a20e542b787123a6a270928d2ba` — `feat(crawl): add bounded website crawl engine and access policy`
- `db31e3e40b6a8de5bed9180680b0caf3502c523b` — `feat(crawl): expose crawl pages and register the crawl mode`
- `c07c096407d97add981343e13bd5f47e6f81afce` — `feat(crawl): add deterministic website blueprint and sitemap graph`
- `2de1285c527ed7ffaac85e55d147054f8990689e` — `feat(crawl): add crawl result, page explorer, and visual sitemap`
- `1f6aad05bdf2a50051c08c7c5315475725568554` — `refactor(robots): keep one crawl-delay reader`

Documentation commits for this report: `b0552007af3f8376c410ca28ae776f020fef91fb`, `1b1a1482ee823dda2ce035eb64ff388381eed160`, `ea92e290ded3f71559b03fe9218fe5d6b8927495`, and the commit that records this line. `docs/prompts/p3.md` remains a pre-existing uncommitted user change and is excluded from all commits. Verified remote: `origin/main` was `ea92e290ded3f71559b03fe9218fe5d6b8927495` after the implementation and cleanup chain and was pushed; the final remote SHA at handoff is reported in the delivery response.

## K. Phase 08 Readiness

Phase 07 implementation and local acceptance checks are complete. Phase 08 has not been started. Any next phase should preserve the crawl contracts, shared robots policy, owner-scoped crawl page reads, persistent frontier semantics, and all-four-mode availability.
