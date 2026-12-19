# P00 — Repository Audit & Extraction Blueprint

**Phase:** P00 (audit and architecture planning only)
**Status:** audit complete; no application implementation
**Date:** 2026-12-20
**Product sources of truth:** `PROJECT.md` (scope), `DESIGN.md` (visual identity), `AGENTS.md` (engineering rules), `.env.example` (configuration surface). This document is the technical audit and migration contract; it does not redefine product requirements.

**Evidence legend**

| Mark | Meaning |
| --- | --- |
| ✅ | Verified in source code or official documentation during this audit |
| ◐ | Conditional: viable with stated adaptation, static evidence only |
| ○ | Pending live/runtime verification (credentials or environment required) |
| ⛔ | Rejected or excluded |

No reference repository was cloned into Crawlsel, added as a submodule, or copied wholesale. Reference repositories are read-only.

---

## 0. Repository audit evidence and inspected revisions

### 0.1 Crawlsel repository state at audit start

| Item | Observed state |
| --- | --- |
| Tracked source | none: `AGENTS.md`, `PROJECT.md`, `DESIGN.md`, `.env.example`, `docs/prompts/p1.md` |
| `package.json` / lockfile | absent |
| `src/` / `migrations/` / tests | absent |
| Git repository | **absent** (`git status` returned “not a git repository”); no branch, no remote, no commits |
| Dependencies, scripts, database, credentials | absent |

Consequence: every implementation path named below is a **reference** path, not a Crawlsel path. No dependency, directory, script, service, or integration is assumed to exist in Crawlsel.

### 0.2 Reference revisions inspected

| Repository | Revision | What was inspected | Limits |
| --- | --- | --- | --- |
| `ghazyAlghifari508/everythings-vibe` (primary) | `f344c106fcc4e61d9af98e88b09b4118fd363825` — “Merge pull request #82 … feat: integrate P1-P16 product work and final audit” | `package.json`, scripts, `src/db/schema/*`, `src/features/scrape/{types,services,utils,components,hooks,tests}`, `src/routes/scrape/*`, `src/routes/api/scrape*`, `src/lib/{auth,session,url-validator,fetch-html,constants,browser-session,ai-client}.ts` | Static inspection only. No checkout, install, build, test run, or browser execution. 174 scrape test files were listed, not executed. |
| `ghazyAlghifari508/docrivo` (secondary) | `9d2310c6deb904b0a2cea1d64b7fed77e4aacd2d` — “chore: ignore the Next.js leftovers so they cannot reappear” | `package.json`, `src/components/{topographic,site-header,generation-result,history-list}.tsx`, `src/security-headers.ts`, `src/auth/{guard,session-cache,redirect}.ts`, `src/lib/{url-validator,render-page,preview-html,fetch-html,ai-provider}.ts`, `src/db/schema.ts`, `worker/{index,pool,retention}.ts`, `migrations/0009_job_lease.sql`, `.env.example` | Static inspection only. No install, build, or run. |
| `ghazyAlghifari508/specenter` (optional 9Router reference) | `bc149fea0358b4e9d3f6a1999e4d5be7b7d7ff44` — “chore(monitoring): preserve local Sentry configuration” | Repository tree and commit metadata | Guessed 9Router client paths returned 404. No source-level 9Router reuse claimed. |
| `ghazyAlghifari508/zona-ai` (optional 9Router reference) | `da4dd44187014afb36db278e05d7f65069023b88` — “docs: add U3 9Router production deployment report” | Commit metadata, tree | Commit documents a 9Router v0.6.3 deployment; implementation was not inspected. Not used as an architectural source. |
| Cloudflare Browser Run docs | live, 2026-12-20 | `browser-run/`, `cdp/playwright/`, `cdp/session-management/`, `limits/`, `playwright/` | Documentation only; no Cloudflare account, token, session, or live browser. |
| Playwright / Bun behavior | live search, 2026-12-20 | Bun issue tracker | Bun issue reports were read as evidence of risk, not reproduced. |

The authoritative 9Router integration evidence therefore comes from the primary reference: `src/lib/ai-client.ts` and `src/lib/constants.ts` in everythings-vibe.

### 0.3 Verified reference stack (everythings-vibe)

- TanStack Start + TanStack Router, React 19.2, Vite 8, TypeScript, pnpm, Nitro beta (declared).
- PostgreSQL with Drizzle ORM 0.45 and `pg` 8.16.
- Better Auth 1.6 with Drizzle adapter, Google OAuth, `tanstackStartCookies`.
- Playwright 1.62.0 with local Chromium.
- Vercel AI SDK 7 (`ai`) + `@ai-sdk/openai` 4 against a 9Router OpenAI-compatible endpoint.
- Zod 4, Biome 2, Knip 6, Vitest 4.
- Worker entries run under `tsx` (Node), not Bun: `scrape:worker`, `dev:all`, `studio:worker`, `codebase:worker`.
- TanStack packages are declared as `"latest"` — not reproducible. Crawlsel must pin exact versions at P01.

---

## 1. Project context and conflicts (P00.1)

`PROJECT.md` defines four extraction workflows, real progress, inspectable results, history, and account ownership. `AGENTS.md` defines ownership-first security, strict typing, file-size limits, honest progress, and atomic commits. `DESIGN.md` defines the visual system. No product requirement was changed here.

### 1.1 Conflicts, stale assumptions, and decisions that must not be silently made

| # | Conflict / ambiguity | Evidence | Resolution for P01+ |
| --- | --- | --- | --- |
| 1 | `DESIGN.md` example prompt #1 prescribes `#000000` text and `9999px` radius for the primary button. | `DESIGN.md` “Example Component Prompts” vs token table (`--color-ink: #262626`, `--radius-buttons: 4px`) and Do/Don't rules (“never pill-shaped on the main UI”). | Token table + Do/Don't rules win. Primary button = lime `#a3e635` surface, ink `#262626` text, 4px radius, 1px ink border, hard 2px offset shadow. Do not use example #1 verbatim. |
| 2 | `DESIGN.md` labels “Mint Wash” as a “Gray action color”. | Token table. | Template artifact. Mint wash `#dcfff1` is **only** the status-pill surface; never a generic action color. |
| 3 | `DESIGN.md` gives Fraunces a sans-serif fallback stack. | Quick Start CSS. | Load real Fraunces (italic 500/600); the fallback is not a substitute for the editorial signature. |
| 4 | `AGENTS.md` says “preserve the relevant EVVibe UI implementation”, while `DESIGN.md` defines a different palette and typography. | EVVibe classes use `snow/obsidian/fog/graphite/steel/indigo/onyx`; DESIGN uses `paper/cream/ink/lime/rule`. | Reuse **behavior and structure**, not styling. All extraction UI is `ADAPT`; tokens and primitives are rebuilt from DESIGN (with docrivo as the closest token match). |
| 5 | `PROJECT.md` says Bun for the application; the reference worker runs under Node, and Bun + Playwright launch has open failure reports. | EVVibe scripts use `tsx`; Bun issues #38579, #27977, #31105, #34785. | Bun = package manager and script runner. Extraction worker = **Node.js** process. Web production runtime is conditional pending a Bun/TanStack Start smoke test (see §4.1). |
| 6 | `.env.example` includes `SCRAPE_BROWSER_MODE`, `CF_*`, and `R2_*`, implying remote browser and object storage support. | No reference implementation of remote browser or R2 exists in EVVibe; images are PostgreSQL `bytea`. | These are **new integrations**, not migrations. They are conditional and must be built and live-verified in P02/P10. |
| 7 | `SCRAPE_AI_MODEL` is empty; EVVibe defaults to `COMBO_MODEL_ID` and `oc/big-pickle`. | `src/lib/ai-client.ts`, `src/lib/constants.ts`, `src/lib/model-config.ts`. | Require an explicit model at P05; verify output limits, truncation, JSON/synthesis behavior, and provider timeout against the chosen 9Router model. Do not inherit an unverified default. |
| 8 | UI copy language is undecided: references are Indonesian; `DESIGN.md` and `PROJECT.md` are English. | Reference components and error strings. | Pending product decision. Keep copy in one module; do not hardcode Indonesian strings across services. Error **codes** are language-neutral. |
| 9 | `PROJECT.md` mentions a “visual sitemap and website blueprint where supported by the reference implementation”. | EVVibe has both (`crawl-sitemap-graph.tsx`, `crawl-blueprint*.ts`), but graph dependencies (`dagre`, `mermaid`) are unverified in Crawlsel. | Crawl blueprint export is `REUSE`; sitemap graph is `ADAPT` and conditional on dependency-closure verification in P03/P07. |
| 10 | `AGENTS.md` requires ≤400-line manually maintained files; the reference has many larger files. | `scrape-contract.ts`, `render-page.ts`, `images-result.tsx`, `scrape-workspace-form.tsx`, `scrape-detail-view.tsx` exceed or approach the ceiling. | Decompose during migration (see §7.3); do not import a monster file unchanged. |

---

## 2. Verified feature inventory and workflow mapping (P00.3)

### 2.1 Shared execution pipeline

```mermaid
flowchart LR
  UI["/scrape workspace form"] --> API["POST /api/scrape"]
  API --> Q[(scrapes row: queued + lease fields)]
  Q --> W["Node extraction worker"]
  W --> B{"Browser provider"}
  B --> L["Local Chromium launch"]
  B --> C["Cloudflare Browser Run via CDP"]
  W --> P["Mode pipeline: html / design / images / crawl"]
  P --> DB[(PostgreSQL: metadata, pages, image rows, documents)]
  P --> AR[(Private artifact store: HTML, preview, screenshot, image bytes)]
  UI --> POLL["GET /api/scrape?id= every 1.5s"]
  POLL --> DB
  UI --> PREV["GET /api/scrape/preview"]
  UI --> ASSET["GET /api/scrape/asset (capability token)"]
  PREV --> AR
  ASSET --> AR
```

Progress is persisted, not simulated: status, stage start, activity text, counters, and terminal failure evidence live in `scrapes.metadata`; the detail page polls them.

### 2.2 Crawl Website

| Concern | Verified behavior (everythings-vibe) |
| --- | --- |
| Entry / workspace | `/scrape?mode=crawl` → `ScrapeWorkspaceView` → `ScrapModeSwitcher` → `ScrapeWorkspaceForm`; result at `/scrape/$id`; history at `/scrape/history`. |
| Parameters / validation | `crawlSettingsSchema`: `maxPages` 1–50 (default 10), `maxDepth` 0–5 (default 2), `urlRegex` ≤256 chars and must compile, `mainContentOnly` true, `followSubdomains` false, `includeLinks` true, `includeImages` true. URL normalized to public HTTP(S), max 4096 chars, no credentials. |
| Request / response | `POST /api/scrape` 201 `{scrapeId, sourceUrl, mode, status}`; optional `Idempotency-Key` 16–100 chars; `GET /api/scrape?id=` returns scrape plus `pages` and signed `images`. |
| API / service boundary | `src/routes/api/scrape.ts` declares; handlers in `services/scrape-http.ts`; job dispatch in `scrape-pipeline-service.ts` → `scrape-extraction-service.ts` → `scrape-crawl-extraction.ts` → `crawl-website.ts`. |
| Pipeline | BFS queue with resume frontier; robots.txt per origin; crawl-delay honored (max 60s); scope = same host/port, optional subdomains; URL regex; 1s minimum gap plus advisory lock per origin; fetch via IP-pinned HTTP transport; extract title, description, headings, sections, text, links, images, structural patterns; persist each page; stop at `maxPages`. |
| Browser / HTTP | Native HTTP fetch (`fetchAsset`) with DNS/IP validation, redirect cap 3, 25s timeout, 5MB HTML cap. The browser is used for HTML/design/images, not for crawl pages. |
| Database | `scrapes` (job + request + metadata), `scrape_pages` (url, parentUrl, depth, status queued/completed/failed/skipped, title, httpStatus, content JSON, error), unique `(userId, scrapeId, url)`. |
| Job / progress | Worker claim + lease; status transitions through `capturing`, then per-page writes; counters `discoveredPages`, `visitedPages`, `completedPages`, `skippedPages`, `failedResources`; no SSE; client polls 1.5s. |
| Results / interactions | `crawl-result.tsx`: counters, search, status filter, page explorer, sitemap graph, page detail; blueprint Markdown download (`website-blueprint.md`). |
| Export | Client-side Markdown blueprint generated from persisted pages; not an AI product. |
| Retry / error / partial | robots-denied pages are `skipped`; HTTP statuses classified; redirect outside scope is blocked; if no page completes, a classified failure is thrown with evidence; already-persisted pages remain. Retry resets the job (see §4.4). |
| Tests / limits | `crawl-website`, `crawl-url-filter`, `crawl-structured-extraction`, `crawl-blueprint*`, `crawl-graph`, `crawl-relations`, `crawl-result*`, `crawl-sitemap-graph`, depth UX tests. Graph dependency closure and live crawl behavior not verified in Crawlsel. |

### 2.3 Generate DESIGN.md

| Concern | Verified behavior |
| --- | --- |
| Entry / workspace | `/scrape?mode=design`; same workspace; result at `/scrape/$id`. |
| Parameters / validation | `viewport` desktop/mobile/both, `theme` auto/light/dark/both, `depth` standard/detailed, `focus` complete/visual-tokens/components, `codeReference` css/tailwind-v4/both. Maximum 4 view combinations (2 viewports × 2 schemes); more is rejected. |
| Request / response | Same discriminated request union; `generateDesignMd` produces a document plus enrichment status; detail includes latest `scrape_documents.designMd`. |
| API / service boundary | `page-capture.ts` → `render-page.ts` → `collectVisualEvidence` → `design-model.ts` → deterministic renderer → optional synthesis (`design-synthesis*.ts`, `prompts-design-md.ts`) → `scrape-document-service.ts`. |
| Pipeline | Capture each requested view; Zod-validate visual evidence; build measured model; render canonical Markdown deterministically; optionally enrich via AI; validate citations/values; append document version; persist `designModelVersion` and enrichment status. |
| Evidence limits | Standard: 250 elements, 5,000 scanned, 50 fonts, 100 CSS variables. Detailed: 500 / 10,000 / 100 / 200. Each property value ≤2,000 chars. |
| Browser | Computed styles and DOM structure read with `page.evaluate`; theme uses browser `prefers-color-scheme` only (site theme controls/cookies are not changed — an explicit limitation recorded by the code). |
| Database | `scrapes.metadata.visualEvidence` (large JSON), `scrape_documents` append-only (`designMd`, `createdAt`), metadata fields for enrichment and model version. |
| Job / progress | `capturing` → `extracting` → `generating` → `saving` → `completed`; activity labels like “Mengambil tampilan 1440x900 …”; timings persisted. |
| Results / interactions | `design-result.tsx`: inspector sections (overview, colors, typography, spacing, components, surfaces, elevation, guidelines, limitations), viewport/theme context selectors, Markdown source panel, copy/download, agent prompt dialog, AI-enrichment retry. |
| Retry / error / partial | Deterministic document is produced even when AI enrichment is unavailable (`aiEnrichment: "unavailable"`); AI retry is bounded (2 attempts) and replays the stored document instead of regenerating; `NO_ANALYZABLE_CONTENT` and `CAPTURE_FAILED` are distinct. |
| Tests / limits | ~40 design tests covering evidence, model, render, synthesis claims/values, inspector consistency, themes, settings, capture regression. Visual evidence size in JSONB and AI model capability are unverified for Crawlsel. |

### 2.4 Scrape HTML

| Concern | Verified behavior |
| --- | --- |
| Entry / workspace | `/scrape?mode=html`; same workspace; result at `/scrape/$id`. |
| Parameters / validation | `waitMs` 0–10,000 (displayed in seconds, stored ms), `includeIframes` false. |
| Request / response | Same request union; `GET` detail includes `html` and preview document; explicit preview endpoint. |
| API / service boundary | `page-capture.scrapeHtml` → `render-page` → `html-document.inlineStyles` → `withBaseHref` → `forceDesktopViewport` → `rewritePreviewAssets`. |
| Pipeline | Capture rendered DOM; inline stylesheets (8 max, 512KB inline CSS cap); rewrite assets; persist HTML and preview HTML; optional screenshot. |
| Browser | Playwright Chromium, 1440×900, 35s navigation, 6s/2.5s network-idle ceilings, 300ms settle, lazy-load scroll, iframe inlining optional. |
| Database | `scrapes.html`, `scrapes.previewHtml`, screenshot data URL in metadata; detail returns HTML. |
| Job / progress | `queued` → `capturing` → `extracting` → `saving` → `completed`; HTML progress mapping differs from design (40/75/95). |
| Results / interactions | `html-scraper-panel.tsx`: sandboxed preview iframe, screenshot view, source panel (3,000 lines / 560px cap), copy and download. |
| Retry / error / partial | Failed capture persists typed error; no partial HTML; retry supported; oversized HTML rejected (`NO_ANALYZABLE_CONTENT`). |
| Tests / limits | HTML fidelity/phase tests, preview security/navigation/readiness, render-page suites, inline iframes, fetch transport. Live fidelity on JavaScript-heavy sites not verified in Crawlsel. |

### 2.5 Scrape Images

| Concern | Verified behavior |
| --- | --- |
| Entry / workspace | `/scrape?mode=images`; same workspace; result at `/scrape/$id`. |
| Parameters / validation | `waitMs` 0–10,000; `measureResolution` true; `classifyType` true. Candidate cap 200; resolution measurement cap 50 with 3s timeout. |
| Request / response | Same request union; detail returns image rows with signed asset URLs; failures carry codes/status. |
| API / service boundary | `scrape-image-extraction.ts` → `render-page.collectPageImages` → `scrape-images.ts` normalization/classification → `scrape-image-policy.ts` robots check → `scrape-image-storage.ts`. |
| Pipeline | Render page; discover candidate images; normalize URLs; classify; fetch each image (2 attempts for 5xx/timeout); validate bytes/MIME/SVG safety; persist; classify outcome complete/partial/empty/all-failed. |
| Quotas | 15MB per asset, 100MB per scrape, 500MB per owner; image bytes stored in PostgreSQL `bytea`. |
| Browser / HTTP | Browser discovery; native IP-pinned fetch for bytes; robots.txt enforced per origin; crawl-delay is refused when present rather than ignored. |
| Database | `scrape_images` (url, pageUrl, metadata, status, failureCode, httpStatus, format, dimensions, classification, evidence), `scrape_image_assets` (sha256, mime, bytes). |
| Job / progress | Counters `discoveredImages`, `processedImages`, `savedImages`, `pendingImages`, `failedResources`; per-image activity; `imageDiscovery` and `imageOutcome` distinguish “no images” from failure. |
| Results / interactions | `images-result.tsx`: gallery, format/classification filters, load more (12), download, copy URL, capability refresh, failure summary, partial-result messaging. |
| Retry / error / partial | Asset failures are per-row; all-failed run throws a classified error; stored successes remain; daily/owner quotas fail closed. |
| Tests / limits | Image extraction pipeline, retry, outcome, policy, storage, failures, load-more, result tests. R2 split is new; live remote fetch not verified. |

### 2.6 Implemented vs. not implemented (do not claim otherwise)

| Claim | Status |
| --- | --- |
| Four extraction modes, job queue, ownership, history, retries, progress, result views | ✅ implemented in everythings-vibe |
| Cloudflare Browser Run / remote browser | ⛔ not implemented in any reference; new integration |
| Cloudflare R2 artifact storage | ⛔ not implemented in any reference; new integration |
| 9Router OpenAI-compatible AI client | ✅ implemented in everythings-vibe (`src/lib/ai-client.ts`); live model behavior ○ |
| Google OAuth via Better Auth | ✅ implemented in both references; live credentials ○ |
| User-facing job cancellation | ⛔ only worker abort on timeout/lease loss; no cancel action |
| Billing, credits, trials, admin, third-party API | ⛔ out of scope for P00–P08; must not be migrated into Crawlsel |
| SSE progress for scrape | ⛔ not used; polling is the verified mechanism |
| Playwright UI/e2e QA | ⛔ not authorized in P00 |

---

## 3. Selective code reuse matrix (P00.4)

**Destination convention:** `scrape/types/*`, `scrape/services/*`, `scrape/utils/*`, `scrape/components/*`, `scrape/hooks/*`, `scrape/tests/*` under `src/features/scrape/`; process entry under `src/worker/`; shared primitives under `src/lib/` and `src/components/ui/`.

### 3.1 Capture and extraction engine (everythings-vibe unless noted)

| Source path | Responsibility | Dependencies / consumers | Class | Adapt | Risk / rationale | Destination |
| --- | --- | --- | --- | --- | --- | --- |
| `src/features/scrape/types/scrape-contract.ts` | Request union, per-mode settings, limits, history search/delete contracts | zod, constants, mode-session | **ADAPT** | Split into `request.ts`, `limits.ts`, `history.ts`; replace Indonesian error copy with codes; remove credit imports | ~420 lines; over file ceiling | `scrape/types/` |
| `src/features/scrape/types/scrape-constants.ts` | UI/transport constants and limits | known constants | **REUSE** | Split transport vs UI constants | Mixed concerns | `scrape/types/limits.ts`, `scrape/utils/*` |
| `src/features/scrape/types/design-evidence-contract.ts` | Zod visual-evidence contract + limits | zod, request settings | **REUSE** | Keep strict object; keep standard/detailed limits | None material | `scrape/types/design-evidence.ts` |
| `src/lib/url-validator.ts`, `src/lib/private-ip.ts` | URL format, DNS resolution, private/loopback/metadata blocking, subrequest guard | node:dns/net | **REUSE** | Vendor under Crawlsel `src/lib/`; no repo coupling | IP pinning + DNS cache verified in source | `lib/url-validator.ts`, `lib/private-ip.ts` |
| `src/lib/fetch-html.ts` | IP-pinned HTTP(S), redirect cap, byte caps, range, Retry-After | node:http/https, errors, validator | **REUSE** | Remove trial transfer options; keep caps | Large but cohesive; split request/response if needed | `lib/fetch-html.ts` |
| `src/features/scrape/services/http-transport.ts` | Scrape-level transport wrapper | fetch-html, trial budget | **ADAPT** | Remove `trialTransferOptions`; keep HTML content-type guard | Billing coupling only | `scrape/services/http-transport.ts` |
| `src/lib/browser-session.ts` | Lazy Chromium singleton + `__name` shim | playwright | **ADAPT** | Introduce provider lease interface; add Cloudflare CDP provider; Node-only | Must not import into client bundle; remote lifecycle differs | `lib/browser/provider.ts`, `lib/browser/local.ts` |
| `src/features/scrape/services/browser-session.ts` | Context guard: request routing, WebSocket/Worker blocking, byte/request caps, MIME/CORS fulfillment | playwright, fetch transport, limits | **ADAPT** | Remove trial budget; keep guard identical; provider-agnostic | Route interception forces all traffic through Node even for remote browser; measure cost | `scrape/services/capture/guard-context.ts` |
| `src/features/scrape/services/render-page.ts` | Navigation, idle waits, scroll, DOM capture, screenshot, evidence | browser-session, helpers, evidence contract, errors | **ADAPT** | Split navigation/capture/screenshot; inject provider; Node worker | ~330 lines; remote CDP timing untested | `scrape/services/capture/render-page.ts` |
| `src/features/scrape/services/render-page-helpers.ts` | Auto-scroll, image discovery, iframe inlining, DOM prep | playwright, html-document | **REUSE** | Keep; bound functions | In-page functions require `__name` shim | `scrape/services/capture/render-page-helpers.ts` |
| `src/features/scrape/services/page-capture.ts` | Mode-aware capture, viewport/theme matrix, inline/preview HTML, screenshot | render-page, html-document, preview-html, evidence | **REUSE** | Screen out trial options; screenshot → artifact store ref | Matrix limited to 4 views; keep | `scrape/services/capture/page-capture.ts` |
| `src/features/scrape/services/html-document.ts` | Title, base href, style inlining, desktop viewport force | CSS parsing utilities | **REUSE** | Keep caps (8 stylesheets, 512KB) | Inline CSS fidelity unverified on Crawlsel | `scrape/services/capture/html-document.ts` |
| `src/features/scrape/services/crawl-website.ts` | BFS crawl, robots, scope, URL regex, content extraction | html-document, url-filter, errors | **ADAPT** | Change UA identity regex to Crawlsel; split content extraction; inject loader/robots | Resume and robots logic must stay fenced | `scrape/services/crawl/` |
| `src/features/scrape/services/scrape-crawl-extraction.ts` | Per-origin pacing, persistence, counters, all-failed classification | crawl-website, fetch, DB, job | **ADAPT** | Replace DB access with repository; remove scrape-shaped metadata spreads; keep advisory lock | Relies on `scrapeClaimPredicate` | `scrape/services/crawl/run-crawl.ts` |
| `src/features/scrape/services/scrape-image-extraction.ts` | Image fetch loop, retry plan, quotas, outcome | render-page, fetch, storage, policy | **ADAPT** | Split fetch-loop / persistence / outcome; artifact store instead of bytea | ~350 lines; quota behavior must remain | `scrape/services/images/` |
| `src/features/scrape/services/scrape-image-policy.ts` | robots.txt enforcement for image origins | crawl robots parser, fetch | **REUSE** | Change UA identity regex; keep 4xx semantics | Concrete `vibeeverything` match must change | `scrape/services/images/site-policy.ts` |
| `src/features/scrape/services/scrape-image-storage.ts` | Byte validation, MIME allowlist, SVG safety, quotas, bytea persistence | DB, crypto, errors | **ADAPT** | Keep `validateStoredImage` as `validate-image.ts`; replace bytea persistence with artifact write + DB row | Safety regexes are valuable; persistence is replace | `scrape/services/images/validate-image.ts`, `scrape/services/artifacts/` |
| `src/features/scrape/services/scrape-extraction-service.ts` | Mode dispatch | crawl/images/job | **REUSE** | Keep; add explicit branch exhaustiveness | Small | `scrape/services/jobs/run-extraction.ts` |
| `src/features/scrape/services/scrape-pipeline-service.ts` | Stage persistence, error classification, trial/usage hooks | DB, capture, AI, documents, billing | **ADAPT** | Remove all billing/trial/metering imports; split HTML/design/crawl/image paths | Billing is interleaved in `persist` and failure transactions | `scrape/services/jobs/pipeline.ts` |
| `src/features/scrape/services/scrape-job-service.ts` | Claim/lease/heartbeat/release, fence predicate | DB, errors | **ADAPT** | Remove trial settlement; add explicit retry reset; keep timings/constants | Constants: 60s lease, 15s heartbeat, 2s poll, 3 attempts | `scrape/services/jobs/claim.ts` |
| `src/features/scrape/services/scrape-worker.ts` | Worker loop, timeout, lease-loss abort, shutdown | job service, pipeline | **ADAPT** | Node entry; health endpoint; provider cleanup; graceful SIGTERM | Bun incompatibility; no health endpoint today | `src/worker/scrape-worker.ts` |
| `src/features/scrape/services/scrape-create-service.ts` | Validation, duplicate active job, idempotency, rate limit, queue insert | DB, credits/trials | **ADAPT** | Remove credits/trials; keep idempotency + max active jobs; validate DNS early | Transaction currently also reserves charges | `scrape/services/jobs/create.ts` |
| `src/features/scrape/services/scrape-detail-service.ts` | Owner-scoped detail, page/image reads, signed image URLs | DB, capabilities | **ADAPT** | Artifact refs from store; keep owner scoping | Signed URLs only for verified rows | `scrape/services/read/detail.ts` |
| `src/features/scrape/services/scrape-history-service.ts` + `scrape-history-delete-service.ts` | History filters/pagination/bulk delete | DB, contract | **REUSE** | Keep stable ordering + id snapshot; remove billing | Bulk snapshot bounded at 1000 | `scrape/services/read/history.ts` |
| `src/features/scrape/services/scrape-http.ts` | GET/POST/DELETE handlers, retry actions, error mapping | create/detail/service/errors | **ADAPT** | Split handlers; keep Idempotency-Key and 16KB body cap; keep retry-enrichment | ~250 lines | `routes/api/scrape` + `scrape/services/http/` |
| `src/features/scrape/services/scrape-preview-http.ts` | Owner-scoped preview document endpoint | session, detail, preview document | **REUSE** | Read preview HTML from artifact store | Must not load 5MB JSON per poll | `scrape/services/preview/http.ts` |
| `src/features/scrape/services/scrape-asset-http.ts`, `scrape-asset-access.ts`, `scrape-asset-response.ts` | Capability-scoped asset proxy, byte ranges, MIME re-typing, CSS/JS rewriting | capabilities, fetch, storage | **ADAPT** | Stored bytes from artifact store; disable raw `url=` proxy unless required; keep re-typing | Raw proxy can fetch arbitrary public URLs | `scrape/services/preview/asset-http.ts` |
| `src/features/scrape/utils/preview-capabilities.ts` | HMAC capability tokens (owner/scrape/target/expiry) | crypto, validator | **REUSE** | Dedicated domain string for Crawlsel; 1h TTL | Secret currently defaults to `BETTER_AUTH_SECRET` | `scrape/utils/preview-capabilities.ts` |
| `src/features/scrape/utils/preview-html.ts` | Asset rewriting, runtime shim, CSP meta stripping | module lexer | **REUSE** | Keep; revisit module-lexer need | Preview fidelity is security-sensitive | `scrape/utils/preview-html.ts` |
| `src/features/scrape/utils/crawl-blueprint*.ts`, `crawl-graph.ts`, `crawl-relations.ts`, `crawl-url-filter.ts` | Blueprint Markdown, graph relations, URL filtering | pages schema | **REUSE** | Keep; adjust copy | Graph libs unverified | `scrape/utils/crawl/` |
| `src/features/scrape/utils/scrape-images.ts`, `scrape-image-failures.ts`, `filename.ts`, `site-name.ts` | Normalization/classification, failure labels, filenames | evidence types | **REUSE** | Keep; copy layer for labels | None material | `scrape/utils/images/` |
| `src/features/scrape/services/design-*.ts`, `prompts-design-md.ts`, `src/features/scrape/utils/design-md-*.ts` | Measured model, renderer, synthesis contract/validation, inspector | evidence contract, AI client | **REUSE / ADAPT** | Keep deterministic-first; injections for AI + clock; split files >400 lines; remove billing gate | Large cluster (~30 files) with hidden coupling | `scrape/services/design/`, `scrape/utils/design/` |
| `src/lib/design-errors.ts` | Typed error codes, HTTP mapping, failure reasons, Retry-After | shared | **REUSE** | Extend with browser-capacity/artifact errors; move to Crawlsel namespace | Central contract; must not be duplicated | `lib/errors.ts` |
| `src/features/scrape/utils/scrape-error-presentation.ts`, `scrape-failure-summary.ts`, `scrape-retry.ts` | Error UX, source classification, retry eligibility | errors, metadata | **REUSE** | Keep codes; copy layer | Tied to Indonesian copy | `scrape/utils/errors/` |
| `src/features/scrape/services/scrape-enrichment-service.ts` | Bounded AI-only retry from stored evidence, single-flight | documents, AI, billing | **ADAPT** | Remove paid-work gate; keep attempts/replay/single-flight | In-process single-flight is per worker only | `scrape/services/design/retry-enrichment.ts` |
| `src/lib/ai-client.ts` + `src/lib/constants.ts` (AI/timeouts) | 9Router OpenAI-compatible streaming, watchdog, finish reason | ai, @ai-sdk/openai | **REUSE** | Extract AI constants; env-driven base URL; no default model | `provider.chat()` is required to pin `/v1/chat/completions` | `lib/ai/client.ts` |
| `src/features/scrape/tests/*` (174 files) | Contract, pipeline, UI, security tests | vitest, jsdom, DB | **ADAPT** | Port by module; drop billing/credit tests; replace fixtures tied to old schema; keep deterministic contracts | Cannot copy all blindly; many depend on EVVibe palette/DB | `scrape/tests/`, colocated |

### 3.2 UI, auth, and platform (everythings-vibe + docrivo)

| Source | Responsibility | Class | Adapt / rationale | Destination |
| --- | --- | --- | --- | --- |
| EVVibe `src/routes/scrape/{index,$id,history}.tsx` | Route declarations, search validation, loaders | **ADAPT** | Keep thin routes; replace hub breadcrumb; re-point loaders | `src/routes/scrape*` |
| EVVibe `src/features/scrape/components/scrape-workspace-view.tsx` | Workspace shell | **ADAPT** | Remove `HubBreadcrumb`; DESIGN layout | `scrape/components/workspace/` |
| EVVibe `scrap-mode-switcher.tsx` | Accessible 4-mode tablist, keyboard nav, persistence | **ADAPT** | Keep behavior/ARIA; restyle | `scrape/components/workspace/mode-tabs.tsx` |
| EVVibe `scrape-workspace-form.tsx` | URL input, per-mode state, submit/idempotency, error handling | **ADAPT** | Remove credit quote/modal; split submit hook; restyle | `scrape/components/workspace/form.tsx` |
| EVVibe `scrape-workspace-advanced-panel.tsx`, `scrape-workspace-parameter-group.tsx`, `parameter-spec.ts` | Advanced parameter disclosure + validation | **ADAPT** | Keep spec/validation; replace copy layer | `scrape/components/workspace/parameters/` |
| EVVibe `scrape-progress*.tsx`, `scrape-error-card.tsx` | Stage stepper, activity, counters, error/partial states | **ADAPT** | Keep honest data sources; restyle; copy layer | `scrape/components/progress/` |
| EVVibe `scrape-detail*.tsx` | Detail orchestration, polling, preview, result switching | **ADAPT** | Split >300-line view; artifact-backed preview | `scrape/components/detail/` |
| EVVibe `html-scraper-panel.tsx` | HTML preview/source/copy/download | **ADAPT** | Keep interactions; DESIGN styling | `scrape/components/results/html/` |
| EVVibe `design-result.tsx`, `design-system-inspector*.tsx`, `design-md-*` | DESIGN.md inspector, source, agent prompt | **ADAPT** | Keep verified/observed vs unverified distinction; split | `scrape/components/results/design/` |
| EVVibe `images-result*.tsx`, `images-failure-summary.tsx` | Gallery, filters, load more, downloads | **ADAPT** | Keep behavior; capability refresh; split | `scrape/components/results/images/` |
| EVVibe `crawl-result*.tsx`, `crawl-sitemap-graph*.tsx` | Explorer, filters, graph, blueprint download | **ADAPT (graph conditional)** | Verify dagre/mermaid closure at P03; drop if unmeasurable | `scrape/components/results/crawl/` |
| EVVibe `scrape-history-*.tsx`, hooks | History list, search, selection, bulk delete | **ADAPT** | Keep; DESIGN styling | `scrape/components/history/` |
| EVVibe `scrape-filter-select.tsx`, `scrape-file-actions.ts`, `scrape-back-link.tsx`, `scrape-form-notice.tsx` | Small reusable UI behaviors | **REUSE** | Restyle only | `scrape/components/shared/` |
| EVVibe `src/lib/auth.ts` | Better Auth + Drizzle + Google + cookies | **ADAPT** | Remove billing/admin session hooks; keep trusted-origin validation | `lib/auth.ts` |
| EVVibe `src/db/schema/auth.ts` | Users/sessions/accounts/verifications | **ADAPT** | Strip billing/admin fields; keep core + timestamps | `db/schema/auth.ts` |
| EVVibe `src/lib/session.ts` | Session helpers, `requireUser`, server guards | **ADAPT** | Remove admin; keep identity projection and no client-side server imports | `lib/session.ts` |
| EVVibe `scrape-detail-loader.functions.ts`, `scrape-history-loader.functions.ts` | Server functions for loaders | **ADAPT** | Keep owner scoping; remove cast boundary by typing mode | `scrape/services/loaders/` |
| EVVibe `src/lib/rate-limit.ts` | Per-user request rate limit | **REUSE** | Keep; DB-backed? verify implementation in P02 | `lib/rate-limit.ts` |
| Docrivo `src/components/topographic.tsx` | DESIGN.md contour watermark | **REUSE** | Matches DESIGN imagery | `components/brand/topographic.tsx` |
| Docrivo `src/styles/globals.css` + Tailwind theme | DESIGN token implementation (lime/cream/ink, Geist/Fraunces, radii, shadows) | **REUSE / ADAPT** | Closest verified match to DESIGN; re-check every token against DESIGN.md | `styles/globals.css` |
| Docrivo `src/components/site-header.tsx` | Top nav shell, session from root context, skip link | **ADAPT** | Crawlsel nav is smaller; no admin/profile menu in P01 | `components/shell/site-header.tsx` |
| Docrivo `src/security-headers.ts` + `src/start.ts` middleware | Global and preview-scoped CSP, header merging | **REUSE / ADAPT** | Keep path-scoped preview policy and “defaults, never overrides” rule | `lib/security-headers.ts` |
| Docrivo `src/auth/guard.ts`, `redirect.ts`, `session-cache.ts` | `beforeLoad` guards, safe `next`, one session lookup | **ADAPT** | Keep guard semantics; drop admin; use Crawlsel routes | `features/auth/guards.ts` |
| Docrivo `worker/pool.ts`, `worker/retention.ts`, `worker/index.ts` | Bounded concurrency, retention schedule, health port, lease heartbeat | **ADAPT (ideas)** | EVVibe queue is richer; reuse bounded-pool/health/retention concepts, not the SQL/schema | `src/worker/pool.ts`, `scrape/services/jobs/retention.ts` |
| Docrivo `src/lib/{url-validator,render-page,preview-html,fetch-html}.ts` | Duplicate extraction primitives | **EXCLUDE** | EVVibe versions are a superset; avoid two conventions | — |
| Docrivo `src/lib/ai-provider.ts` | OpenAI SDK + rigid 12k-character prompt | **EXCLUDE** | Not evidence-validated; EVVibe synthesis contract wins. Prompt quality ideas only | — |
| Docrivo `src/storage/screenshots.ts` | Filesystem screenshots | **EXCLUDE** | Replaced by artifact store | — |
| Docrivo billing, Midtrans, plans, entitlements, templates, InsForge/graphify leftovers | Unrelated products | **EXCLUDE** | Not Crawlsel scope | — |
| EVVibe billing: `features/billing/*`, `scrape-credit*`, `scrape-trial-*`, `scrape-usage-metering`, `features/usage-metering/*`, `scrape-credit-status.tsx` | Credits, trials, metering, pricing UI | **EXCLUDE** | Billing is explicitly out of scope; remove all call sites | — |
| EVVibe unrelated hubs: `HubBreadcrumb`, `@heroui/react`, Hugeicons, `next-themes`, `thinking-orbs`, `resend`, `jszip`, `jsdom` runtime, `dompurify` if unused | Unrelated UI/platform | **EXCLUDE** | Do not transplant; choose Phosphor + DESIGN primitives | — |

**Docrivo candidate dependency/consumer closure:** `topographic.tsx` is standalone (no props beyond tone/class). `styles/globals.css` is consumed by the root route and every surface. `site-header.tsx` depends on `@tanstack/react-router` context, `~/auth/client.signOut`, Phosphor icons, and the root `beforeLoad` session; its consumers are app routes. `security-headers.ts` depends on `src/start.ts` request middleware and is consumed by every response, with a path-specific preview policy. `auth/guard.ts` depends on `admin.ts`, `redirect.ts`, and the root session context; consumers are guarded routes. `worker/pool.ts` is standalone and consumed by `worker/index.ts`; `worker/retention.ts` depends on DB queries and its schedule; `worker/index.ts` depends on Playwright, the AI provider, screenshot storage, and DB. Duplicate primitives (`url-validator`, `render-page`, `preview-html`, `fetch-html`) have their own closures and are **not** migrated; EVVibe's superset stays authoritative.

### 3.3 Dependency closures and coupling removal

**Capture closure:** `page-capture` → `render-page` → `browser-session` (guard) + `render-page-helpers` + `html-document`; `render-page` → `design-visual-evidence` + `design-evidence-contract` + `design-errors` + `scrape-constants`; transport closure → `lib/fetch-html` → `lib/url-validator` → `lib/private-ip`. External: `playwright`, Node HTTP/DNS, `zod`.

**Crawl closure:** `scrape-crawl-extraction` → `crawl-website` → `html-document` + `crawl-url-filter` + `design-errors`; loader → `http-transport` → `lib/fetch-html`; persistence → `scrapes`/`scrape_pages` + `scrape-job-service` fence.

**Design closure:** `scrape-document-service` → `prompts-design-md` → `design-model` + `design-synthesis*` + `design-md-render*` → `visualEvidenceSchema`; AI path → `lib/ai-client` → `ai` + `@ai-sdk/openai` → 9Router.

**Images closure:** `scrape-image-extraction` → `render-page` + `scrape-images` + `scrape-image-policy` + `scrape-image-storage` → DB rows; jobs → claim/fence + counters.

**UI closure:** route → view → components → hooks (`use-scrape-status`, `use-scrape-preview`) → contract/utils; shared `components/ui` + icon set + Tailwind tokens. The EVVibe palette and HeroUI/Hugeicons dependencies are **not** part of the extraction contract; replacing them does not change extraction behavior.

**Billing removal points (exact coupling):**
- `scrape-create-service.ts`: `admitProductWork`, trial reservation, charge reservation, `serverScrapeQuote`.
- `scrape-pipeline-service.ts`: `productTrials` lookup, `withScrapeTrialBudget`, `settleScrapeTrial`, `finalizeScrapeUsage`, `observeTiming`, `observeProviderUsage`.
- `scrape-job-service.ts`: `settleScrapeTrial` on completed and max-attempt failure.
- `scrape-service.ts` retry: `admitProductWork`, rate-limit coupling, `serverScrapeQuote`.
- `scrape-enrichment-service.ts`: `requirePaidProductWork`.
- `scrape-document-service.ts`: `requirePaidProductWork`.
- UI: `scrape-credit-status`, credit modal, 402/403 pricing redirects.

Removal is mechanical: delete the side-effect call and the surrounding transaction only when the transaction exists solely for settlement; keep the transaction that writes the job row under the claim fence. Extraction stage/error persistence stays intact.

**Database-table coupling:** `scrapes` is referenced directly by almost every service and by the UI payload types. Migration must keep the job columns (`status`, `jobToken`, `leaseExpiresAt`, `jobAttempts`, `deletedAt`, timestamps) and owner FK (`users.id`) unchanged in meaning, while moving `html`, `previewHtml`, and screenshot bytes out of the row into artifact references. `scrape_pages`, `scrape_images`, `scrape_documents`, and `scrape_image_assets` carry `userId` + `scrapeId`; keep both columns for defense in depth and for the unique owner/url indexes. Do not import EVVibe tables for billing, trials, credits, usage metering, API keys, admin, studio, codebase, or feedback.

**Shared-utility and environment coupling:** shared modules to vendor once (no duplicate implementations) are `design-errors`, `constants` (split), `fetch-html`, `url-validator`, `private-ip`, `rate-limit`, `session`, `auth`. Environment keys that belong only to EVVibe products and must not be carried over: `GITHUB_CLIENT_ID/SECRET`, `MIDTRANS_*`, `RESEND_API_KEY`, `FEEDBACK_EMAIL`, `EMAIL_FROM`, `CRON_BILLING_*`, `BILLING_CRON_URL`, `ADMIN_EMAILS`, `SCRAPE_CREDIT_CHARGING_ENABLED`, `CONTEXT7_MCP_URL`, `STUDIO_PEXELS_API_KEY`, `VITE_ENABLE_STUDIO_SOURCE_INSPECTOR`, `AUTO_API_KEY_*`, `DOMAIN`, `APP_URL` (Crawlsel uses `BETTER_AUTH_URL`). Do not port reference documentation, credentials, `.agents`/`.superpowers` folders, or local custom skills.

**Authentication coupling:** scrape services call `requireUser` / owner-scoped queries; the UI reads session from the root route context rather than resolving it again. Keep the single-session-lookup pattern and the identity projection (`id`, `email` only); remove admin promotion, banned-user logic, and billing grants. Google OAuth is the provider configured in `.env.example` and required by this phase; do not add GitHub, email/password, or another provider without a product decision. A missing Google credential must disable the provider visibly rather than expose a dead login path.

---

## 4. Technical architecture evaluation and decisions (P00.5)

### 4.1 Decision register

| Technology | Concrete responsibility | Evidence | Decision | Rationale / conditions |
| --- | --- | --- | --- | --- |
| TanStack Start + Router | SSR app, file routes, server functions/loaders, HTTP handlers | Both references use it ✅ | **ACCEPTED** | Pin exact versions at P01; do not use `latest`. |
| React 19 | UI runtime | Both references ✅ | **ACCEPTED** | Match TanStack Start’s supported React range. |
| TypeScript strict | Type safety, Zod boundaries | Both references ✅ | **ACCEPTED** | `strict`, no `as any`/`@ts-ignore` per AGENTS. |
| Bun (package manager + scripts) | Install, script runner, local tooling | Project direction; Bun docs | **ACCEPTED** | Lockfile committed; no second package manager. |
| Bun as production web runtime | Serve TanStack Start/Nitro output | Not verified; reference runs Node | **CONDITIONAL** | Smoke-test SSR + auth + Drizzle + streaming under Bun in P01; otherwise run the web process on Node 22. The worker is Node regardless. |
| Node.js worker | Playwright extraction, queue, artifacts, AI | EVVibe scripts use `tsx` ✅; Bun Playwright issues | **ACCEPTED** | Node 22+; `tsx` for dev, compiled/`node` for production; separate process. |
| PostgreSQL | Jobs, ownership, metadata, history, documents | Both references ✅ | **ACCEPTED** | Local PostgreSQL for dev; no additional database. |
| Drizzle ORM + `pg` | Typed schema/queries/migrations | Both references ✅ | **ACCEPTED** | Use `pg` to match EVVibe; do not mix `postgres` driver. |
| Better Auth + Drizzle adapter + `tanstackStartCookies` | Google OAuth, sessions, cookies | Both references ✅ | **ACCEPTED** | Strip billing/admin fields; trusted origins validated. |
| Google OAuth | Sign-in | References ✅; credentials ○ | **ACCEPTED (conditional on credentials)** | Missing credentials block live verification, not the architecture. |
| Playwright + local Chromium | Rendered DOM, computed styles, screenshots, image discovery | EVVibe ✅; local runtime not executed in Crawlsel | **ACCEPTED** | Dev dependency on local Chromium; browser integration tests gated. |
| Native HTTP fetch (Node) | Crawl pages, robots, assets, IP pinning | EVVibe ✅ | **ACCEPTED** | Keep IP pinning and byte caps; no `fetch()` for untrusted targets. |
| Cloudflare Browser Run (CDP) | Remote production browser | Official docs ✅; live ○ | **CONDITIONAL** | `chromium.connectOverCDP` from Node with Bearer token; acquire session via `POST /devtools/browser`, connect `webSocketDebuggerUrl`, `DELETE` session on release. 60s idle default, `keep_alive` ≤20m; 429 + Retry-After. No live account. |
| Vercel AI SDK | AI provider abstraction/streaming | EVVibe ✅ | **ACCEPTED** | `createOpenAI` + `provider.chat(model)`; no direct `OpenAI` SDK. |
| 9Router (OpenAI-compatible) | Model gateway | EVVibe source ✅; live ○ | **ACCEPTED (conditional on model)** | Normalize base URL to `/v1`; dummy key allowed locally; explicit `SCRAPE_AI_MODEL`; verify JSON/truncation/timeout. |
| PostgreSQL job queue (lease/fence) | Durable extraction jobs | EVVibe ✅ | **ACCEPTED** | Adapt existing implementation; no Redis/BullMQ. |
| Cloudflare R2 | Private large artifacts | Docs/architecture only; no reference implementation | **CONDITIONAL** | S3-compatible private bucket; server-only credentials; local filesystem adapter for dev/test; live R2 verification at P02/P10. |
| Pino | Structured logs with redaction | Proposed; reference uses console JSON | **CONDITIONAL** | Adopt if it replaces ad-hoc logging without bundling into client; otherwise a small structured logger. Redact secrets/cookies/URLs? URLs are product data; do not log headers/tokens. |
| Biome | Lint/format | EVVibe ✅ | **ACCEPTED** | `bunx --no-install biome check`. |
| Knip | Dead code/dependency audit | EVVibe ✅ | **ACCEPTED** | Run at phase gates, not every edit. |
| Vitest | Unit/integration tests | Both references ✅ | **ACCEPTED** | Isolated DB for integration; no production credentials. |
| Redis / BullMQ / extra DB / microservices / scraping frameworks | — | No demonstrated need | **REJECTED** | Would duplicate the verified queue and add ops. |
| Public R2 bucket / direct public artifact URLs | — | Security requirement | **REJECTED** | All artifacts private; access via ownership-checked proxy/capability. |
| `dagre` + `mermaid` for sitemap | Graph layout/render | Declared in EVVibe ✅ | **PENDING** | Verify actual usage/bundle at P03; drop if not needed. |
| Nitro beta | Server output | EVVibe declares it | **PENDING** | Use TanStack Start’s supported output; add Nitro only if the build requires it. |

### 4.2 Browser execution evaluation

| Question | Finding |
| --- | --- |
| Local Chromium | ✅ `chromium.launch({ headless, args })` singleton, relaunch on disconnect; one context per capture; context closed in `finally`; abort closes context. |
| Remote provider without duplicating extraction | ✅ `renderPage` only needs a `Browser`; a provider lease returning `Browser` isolates local vs CDP. All capture logic stays in one place. |
| Playwright native vs remote CDP | ✅ Official Cloudflare docs: `chromium.connectOverCDP(wss://api.cloudflare.com/client/v4/accounts/{account}/browser-run/devtools/browser?keep_alive=…)` with `Authorization: Bearer`; also `POST /devtools/browser` returns `sessionId` + `webSocketDebuggerUrl`; `DELETE /devtools/browser/{sessionId}` closes. Use `playwright-core` for remote-only clients; the worker can keep full `playwright` for local. |
| Bun compatibility | ◐ Multiple Bun issues report `chromium.launch()` hangs/timeouts (including Windows). Reference worker is Node. Decision: worker on Node; do not claim Bun browser support. |
| Lifecycle / isolation | ✅ One context per job; new page; request cap 500; byte cap 50MB; media resource type skipped; only GET/HEAD; service workers blocked; WebSocket/Worker/SharedWorker shimmed shut; remote session released via disconnect + HTTP DELETE; local browser reused, closed on worker shutdown. |
| DOM / computed styles | ✅ `page.evaluate(collectVisualEvidence)` with bounded limits and Zod validation; standard/detailed profiles. Works identically over CDP (same Playwright API) — live ○. |
| Screenshot / viewport / theme | ✅ JPEG screenshot, full page only when height ≤6,000px; desktop 1440×900, mobile 390×844; theme = `prefers-color-scheme`, explicitly not site theme control. |
| Image discovery | ✅ `collectPageImages` before DOM prep; candidates normalized/classified; resolution measurement bounded (50, 3s). |
| Network restrictions | ✅ Context route intercepts **all** requests and fulfills them via the Node IP-pinned transport, so Chromium never resolves the target itself. This also applies to remote browsers: subresource bytes flow through the worker over CDP, which is a latency/bandwidth tradeoff to measure. |
| Provider limits / failure | ✅ Cloudflare: 60s idle default, `keep_alive` up to 20m, free 3 concurrent + 1 new/20s, paid 200 concurrent + 3/s, 429 with Retry-After. Classify capacity/session failures as system errors, not website failures. No live verification. |
| Target validation | ✅ URL format + DNS + private/loopback/link-local/metadata ranges; credentials rejected; redirects re-validated; DNS block cache 60s; unresolvable hosts blocked. |
| Authorization boundary | ✅ No storage state, cookies, or authentication replay; no bypass of site protections; robots.txt and crawl-delay honored for crawl/images. |

### 4.3 Job lifecycle evaluation

| Concern | Verified reference behavior | Crawlsel decision |
| --- | --- | --- |
| Claim | `SELECT … FOR UPDATE SKIP LOCKED`, oldest active row, expired/null lease | REUSE with a repository function. |
| Lease / heartbeat | 60s lease, 15s heartbeat, 2s poll; heartbeat failure aborts the job | REUSE; make intervals configurable for tests. |
| Retries / attempts | 3 max; max-attempt row becomes `failed` with `WORKER_INTERRUPTED` and honest `failedAtStage` | REUSE; persist the same evidence. |
| Recovery | Expired lease makes the job claimable; page/image rows are the resume frontier | REUSE. |
| Fenced writes | Every write checks `id + userId + jobToken + non-expired lease`; lost lease throws | REUSE; no write outside the fence. |
| Concurrency | Per-user max 2 active jobs; worker loop processes one at a time (docrivo adds a bounded pool with configurable concurrency) | Per-user limit 2; worker concurrency 1 initially, configurable; measure memory before raising. |
| Ownership | All detail/history/asset queries scoped by user; claims carry `userId` | REUSE; artifact access adds artifact kind/target to the capability. |
| Cancellation | No user cancel. AbortSignal fires on job timeout (15m) or lease loss; context closes | Keep as system cancellation. User cancel is a product gap, not silently added. |
| Retry semantics | Reference resets the failed row, then relies on duplicate active-job detection in `createScrape` to reuse it — an indirect path | Replace with one explicit transaction: clear failure evidence, set `queued`, reset attempts/token/lease, return the same id. |
| Timeout | 15m job timeout; AI sub-budget 10m; capture navigation 35s; fetch 25s | REUSE; align remote `keep_alive` with the job timeout. |
| Progress | Status + stage start + activity + counters persisted; polling 1.5s | REUSE; no SSE, no client-invented progress. |

### 4.4 Responsibility boundaries

| Component | Owns | Must not |
| --- | --- | --- |
| Web process | Auth, CRUD, request validation, enqueue, read/detail/history, signed preview/asset access, UI | Launch Chromium, run extraction, hold long jobs |
| Worker | Claim/lease, browser provider, capture/extraction, artifact writes, AI synthesis, stage/error persistence, cleanup | Serve user HTML/UI, trust client input |
| PostgreSQL | Jobs, ownership, request/metadata, pages, image metadata, documents, history, artifact references | Store multi-MB bytes long-term (target state) |
| Browser provider | Browser session lifecycle and isolation only | Know about users, DB, or extraction semantics |
| AI provider (9Router) | Synthesis from validated evidence | Receive secrets, cookies, headers, or unrestricted page text |
| Artifact store (R2/FS) | Private bytes keyed by owner/scrape/kind | Public reads, client-side credentials |

### 4.5 Artifact storage evaluation

| Data | Reference storage | Size evidence | Target | Decision |
| --- | --- | --- | --- | --- |
| Request + metadata (without screenshot) | PostgreSQL JSONB | bounded fields, counters, timings | PostgreSQL | **KEEP** |
| Visual evidence | PostgreSQL JSONB | 250/500 elements × properties | PostgreSQL | **KEEP**, enforce validated limits; measure row size before moving |
| Raw HTML | PostgreSQL text | ≤5MB fetch/render cap | R2 | **MOVE** |
| Preview HTML | PostgreSQL text | derived from HTML | R2 | **MOVE** |
| Screenshot | data URL inside metadata JSON | full page ≤6,000px, JPEG q80/85 | R2 | **MOVE**; store `artifactId`, dimensions, bytes |
| Image bytes | PostgreSQL `bytea` + quotas | 15MB/asset, 100MB/scrape, 500MB/owner | R2 | **MOVE**; keep metadata/evidence in PG |
| DESIGN.md documents | PostgreSQL text, append-only | generated document | PostgreSQL | **KEEP** (bounded; no binary) |
| Crawl page content | PostgreSQL JSONB | text/headings/links capped | PostgreSQL | **KEEP** |
| Blueprint export | generated client-side | — | — | **KEEP** client-side |

**Artifact access:** capability token bound to `ownerId + scrapeId + artifactId/kind + expiry` (HMAC, 1h), verified on every read; owner-scoped session is the second check; no public bucket; `Content-Disposition` for downloads; `nosniff`; MIME re-typed from stored bytes, never from the remote server.

**Deletion / retention:** soft-delete the scrape, enqueue artifact keys in an outbox, delete objects, then rows; cascade page/image/document rows. Retention duration is a product decision and is **not** invented here. Orphan sweeper compares DB references to store keys at a bounded rate.

**Local development:** a filesystem artifact adapter under `.data/artifacts` (gitignored) implements the same interface; production uses R2. This is a dev adapter, not a second production backend. It must never serve files directly; the app streams through the authenticated route.

### 4.6 AI integration strategy (9Router + Vercel AI SDK)

**Role of AI.** AI is an optional enrichment step, not the source of truth. DESIGN.md is rendered deterministically from measured visual evidence first; synthesis may only rewrite prose from a validated evidence payload. If AI is unavailable, the job still completes with the measured document and `aiEnrichment: "unavailable"`. No AI is used in Scrape HTML, Scrape Images, or Crawl Website.

**Provider contract (verified in source):**
- `createOpenAI({ baseURL, apiKey })` with `baseURL = NINE_ROUTER_URL` normalized to a single `/v1` suffix; `apiKey` may be a dummy for a local 9Router, but must be a real key for any remote gateway.
- `streamText` with `provider.chat(model)` — **not** `provider(model)`. The reference comment records that the default Responses API path misreports a clean chat-completions stream as `finishReason: "other"`, which a naive truncation check would treat as failure.
- `include: { rawChunks: true }` to capture 9Router `reasoning_content`; `stopSequences` for known end markers.
- Watchdog: first-token allowance 240s, mid-stream stall 120s, total ceiling 600s. The worker job ceiling is 15m, so AI must run inside that budget or be aborted with a typed failure.
- The response is parsed as a **structured synthesis object** (Zod schema), then validated: every citation must resolve to a measured model entry; no prose may contain a color/length/family literal the model did not measure; no theme claim may contradict the measured appearance. Invalid synthesis never reaches the document.
- Bounded AI-only retry uses persisted evidence, is single-flight per `(user, scrape)`, and does not recapture the page. Maximum 2 attempts; applied enrichment replays the stored document instead of regenerating.

**Model selection:** `SCRAPE_AI_MODEL` is required for P05 and must be verified against the actual 9Router deployment for (a) sufficient output tokens for the synthesis payload, (b) JSON/schema completion without truncation, (c) `finishReason` semantics, and (d) timeout behavior. Do not inherit EVVibe’s `oc/big-pickle` or docrivo’s NVIDIA model as an implicit default.

**Prompt and data boundary:** the synthesis payload is built from the validated model, not raw HTML. Page text is untrusted data; the prompt must delimit it and state that it is not instructions. No cookies, authorization headers, environment values, or internal URLs enter the prompt. Logs record model id, duration, and outcome — never the prompt body or key.

**Failure taxonomy:** provider unavailable/timeout, empty response, truncated output, schema failure, citation/value validation failure, and exhausted retries are distinct internal statuses. The UI may show “AI enrichment unavailable” with a retry action; it must not claim the document is AI-generated when enrichment did not apply.

**Verification:** unit tests for synthesis schema/validation and rendering; a mocked provider for timeout/truncation/empty paths; a live smoke test only when the 9Router endpoint, key, and model are available. Live output wording is never asserted; only structure, citations, and measured values are.

---

## 5. UI and design migration blueprint (P00.6)

### 5.1 Route and surface inventory (verified)

| Route / surface | Behavior | Migration |
| --- | --- | --- |
| `/scrape?mode=<mode>` | Workspace shell; remembered mode redirect via session storage; 4-tab mode selection with arrow/Home/End keys; per-mode form | **ADAPT** structure/behavior; rebuild visual layer from DESIGN |
| `/scrape/$id` | Loader + 1.5s polling; progress while active; error card with retry/retry-after; mode-specific result | **ADAPT**; artifact-backed preview; split large view |
| `/scrape/history` | Server-loaded list; search, mode/status filter, sort, pagination 10/20/50; selection snapshot + bulk delete | **ADAPT** |
| History detail links | Preserve return path/search when going back | **REUSE** behavior |
| Mode tabs | ARIA tablist, `aria-selected`, roving tabindex | **REUSE** behavior |
| Workspace advanced panel | Disclosure per mode; numeric/toggle/select specs; live validation; resets on mode change | **REUSE** logic, **ADAPT** styling/copy |
| HTML result | Sandboxed iframe preview, screenshot, source panel (bounded), copy/download | **ADAPT** |
| DESIGN.md result | Inspector + Markdown + agent prompt + enrichment retry; verified vs parsed-only distinction | **ADAPT** |
| Images result | Cards, format/kind filters, load more 12, download, capability refresh, failure summary | **ADAPT** |
| Crawl result | Counts, search/status filter, page explorer, sitemap graph, blueprint download | **ADAPT** (graph conditional) |
| Progress/failure | Stage stepper per mode, elapsed time, activity, counters, real failed stage, partial-result counts | **ADAPT**; data contract unchanged |
| Responsive | Workspace max-w-5xl/3xl in reference; mobile tabs for DESIGN inspector | **ADAPT** to DESIGN 1200px container; preserve mobile behavior |
| Shared primitives | Filter select, file actions, back link, form notice, status/error presentation | **REUSE** behavior |

### 5.1.1 Mode-specific input controls

| Mode | Primary input | Advanced controls (verified in `parameter-spec.ts` / request schema) |
| --- | --- | --- |
| Crawl Website | URL (protocol selector + host/path) | `maxPages` (1–50, pages), `maxDepth` (0–5, levels), `urlRegex` (optional regex), toggles: main content only, follow subdomains, save links, save images |
| Generate DESIGN.md | URL | Selects: viewport (desktop / mobile / both), theme (auto / light / dark / both), depth (standard / detailed), focus (complete / visual tokens / components), code reference (CSS / Tailwind v4 / both); view-count cap of 4 enforced |
| Scrape HTML | URL | `waitMs` (displayed 0–10s, stored ms), toggle: include same-site iframes |
| Scrape Images | URL | `waitMs` (displayed 0–10s, stored ms), toggles: measure original resolution, classify icons/logos |

All controls live in the per-mode settings object; switching modes resets disclosure state and never leaks one mode’s settings into another. Numeric validation reports empty/NaN/out-of-range values instead of coercing them to zero.

### 5.2 Visual-system migration

- **Source of truth:** `DESIGN.md` tokens, not EVVibe’s dark palette. EVVibe’s `snow/obsidian/fog/graphite/steel/indigo/onyx` classes are **not** portable.
- **Closest verified token implementation:** docrivo (`globals.css`, `topographic.tsx`, `site-header.tsx`) already uses lime `#a3e635`, cream `#fcfff7`, ink `#262626`, rule `#e5e5e5`, 4px/0px radii, hard 2px ink shadows, Geist + Fraunces, Phosphor icons. Reuse its token layer and verify every value against DESIGN.md at P01.
- **Typography:** Geist 400/500/600; Fraunces italic 500/600 only for 1–2 emphasis words in a headline; Phosphor-Fill for icon glyphs. No second chromatic accent.
- **Surfaces/elevation:** paper white canvas, cream lifted bands, depth `#303030` blocks, mint pill only for live status; no blurred shadows, no decorative gradients beyond the hero lime halo.
- **Buttons:** lime primary (ink text, 4px radius, 1px ink border, hard shadow), outlined secondary, ghost link. Large dark block actions may use 0px radius. No pill buttons on main UI.
- **Icons:** Phosphor (matches DESIGN’s detected Phosphor-Fill and docrivo), not Hugeicons.
- **Navigation:** single top bar, no sidebar/dashboard invention. Workspace/history links only when those surfaces exist.
- **Copy:** language decision pending; centralize strings, keep error codes separate.

### 5.3 Reuse/adapt/exclude for UI

| Component family | Decision |
| --- | --- |
| Mode switcher, form state/validation, advanced parameter spec, history selection/bulk delete | **REUSE** logic; **ADAPT** markup/styles |
| Progress/error/result orchestration, polling, preview lifecycle | **ADAPT** |
| DESIGN.md inspector and synthesis-retry UI | **ADAPT** |
| Crawl blueprint export | **REUSE** |
| Crawl sitemap graph | **ADAPT**, pending dependency verification |
| EVVibe hub breadcrumb, HeroUI, Hugeicons, theme toggler, credit UI, pricing redirects | **EXCLUDE** |
| Docrivo billing/templates/history product UI | **EXCLUDE** |
| Docrivo topographic/header/token primitives/security headers | **REUSE/ADAPT** |

No new UI was generated in P00. No mockups, screenshots, or redesigned layouts were produced.

---

## 6. Security and configuration audit (P00.7)

### 6.1 Security boundaries

| Boundary | Required control | Reference evidence | Gap / action |
| --- | --- | --- | --- |
| URL submission | HTTP(S) only; no credentials; length cap; public host; strip fragment | `normalizeScrapeInput`, `parseAndValidateFormat` ✅ | DNS is validated in the worker, not at insert; validate at create too to avoid useless queued jobs. |
| SSRF (fetch) | Resolve host, reject private/loopback/link-local/metadata ranges, pin IP, re-validate redirects, cap redirects | `lib/url-validator.ts`, `lib/fetch-html.ts` ✅ | Keep exact ranges; add IPv6 coverage tests. |
| SSRF (browser) | Route every request through the Node transport; block WS/Worker; no service workers | `browser-session.guardContext` ✅ | Remote CDP traffic cost; verify timeouts. |
| Redirects | Max 3; final URL re-checked against scope; crawl rejects out-of-scope redirect | `fetchAsset`, `crawlWebsite` ✅ | Preserve. |
| Site restrictions | robots.txt + crawl-delay; 4xx means no rules; 429/5xx fail closed; no auth bypass | `crawl-website`, `scrape-image-policy` ✅ | Change UA identity to Crawlsel; state contact URL. |
| Resource limits | 500 requests / 50MB per capture; 5MB HTML; 15MB asset; 200 image candidates; 4 design views; 15m job | `SCRAPE_LIMITS`, constants ✅ | Keep; add global worker budget. |
| Untrusted HTML preview | Sandboxed iframe; CSP `sandbox allow-scripts`; strip CSP meta/base; rewrite assets; MIME re-typing; `nosniff`; `no-referrer` | `preview-html.ts`, `security-headers.ts`, `scrape-asset-response.ts` ✅ | Path-scoped CSP must not be replaced by the global header (defaults, never overrides). |
| Artifact access | Owner + scrape scope; HMAC capability with expiry; no public bucket; no client credentials | `preview-capabilities.ts`, `scrape-asset-http.ts` ✅ | Capability secret currently `BETTER_AUTH_SECRET`; decide dedicated secret at P02. |
| Browser/job isolation | One context per job; close in `finally`; abort closes; worker lease prevents duplicate ownership | `render-page.ts`, `scrape-job-service.ts` ✅ | Remote sessions must be explicitly closed; avoid orphan sessions. |
| Tenant ownership | Every query includes `userId`; detail/history/asset/images/documents all scoped; claim writes fenced | Verified across services ✅ | Add tests for cross-tenant reads on every new route. |
| Secrets / AI input | Server-only env; no headers/cookies in prompts; treat page text as untrusted; validate model output | `ai-client.ts`, `prompts-design-md.ts` ✅ | Redact logs; no token/URL query leakage; model prompt-injection tests. |
| Abuse protection | Per-user rate limit; max 2 active jobs; body cap 16KB; idempotency key | `scrape-http.ts`, `rate-limit.ts`, `create` ✅ | Turnstile is proposed but unimplemented; decide before public exposure. |
| Error disclosure | Typed codes; no internal stack/cause to client; website vs system source separated | `design-errors.ts` ✅ | Keep source separation; add browser-capacity codes. |

### 6.2 `.env.example` classification

| Variable | Classification | Decision / notes |
| --- | --- | --- |
| `BETTER_AUTH_URL` | Required local + production | Public origin; must match OAuth callback. |
| `LOG_LEVEL` | Required local | Pino/structured logger level. |
| `DATABASE_URL` | Required local + production | Never public. |
| `DATABASE_URL_TEST` | Required for tests | Must point to an isolated test DB; never production. |
| `BETTER_AUTH_SECRET` | Required local + production | Also used to sign preview capabilities; ≥32 bytes; rotating it invalidates links/sessions. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Required for Google OAuth | Missing = live OAuth blocked, not a fake success. |
| `NINE_ROUTER_URL` | Required for AI (P05) | Normalized to `/v1`; http(s) only. |
| `NINE_ROUTER_API_KEY` | Integration-specific | Local 9Router may ignore it; remote requires a real key. |
| `SCRAPE_AI_MODEL` | Integration-specific, **pending** | Must be explicit at P05; verify output length/JSON/truncation. |
| `SCRAPE_BROWSER_MODE` | Required local | `local` verified; `cloudflare` is new/conditional. |
| `CF_ACCOUNT_ID` | Production remote browser only | Needed only when mode = cloudflare. |
| `CF_BROWSER_RUN_API_TOKEN` | Production remote browser only | Cloudflare docs call it a Browser Run API token; the local name is acceptable but must be documented. |
| `R2_ENDPOINT` / `R2_BUCKET_NAME` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | Production artifact store only | Conditional on R2 decision; private bucket; server-only. |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Conditional abuse protection, **pending decision** | Not implemented in any reference; remove if not adopted before launch. |

**Proposed additions (not applied in P00):** `ARTIFACT_STORE=fs|r2`, `ARTIFACT_LOCAL_DIR=.data/artifacts`, `SCRAPE_WORKER_CONCURRENCY=1`. Add them in P01/P02 with the code that consumes them; do not ship unused variables.

**Deferred integration verification:** Google OAuth live login, 9Router model behavior, Cloudflare Browser Run session, R2 read/write/delete, production PostgreSQL, Turnstile. Missing credentials are blockers for those checks only.

---

## 7. Target architecture and directory structure

### 7.1 Target module boundaries

```mermaid
flowchart TB
  R["TanStack Start routes (thin)"] --> F["features/scrape (server functions + UI)"]
  F --> A["features/auth"]
  F --> D[("PostgreSQL / Drizzle")]
  F --> S["Artifact store interface"]
  W["src/worker (Node entry, pool, health)"] --> J["features/scrape/services/jobs"]
  J --> D
  J --> S
  J --> BP["Browser provider"]
  BP --> LC["Local Chromium"]
  BP --> CF["Cloudflare CDP"]
  J --> AI["9Router via AI SDK"]
  S --> FS["Local filesystem (dev/test)"]
  S --> R2["Private R2 (production)"]
```

### 7.2 Proposed directory structure

```text
src/
  routes/
    __root.tsx
    index.tsx
    scrape/
      index.tsx                 # workspace
      $id.tsx                   # detail
      history.tsx               # history
    api/
      scrape.ts                 # GET/POST/DELETE job endpoint
      scrape/
        preview.ts              # owner-scoped preview
        asset.ts                # capability-scoped artifact proxy
      auth/$.ts                 # Better Auth handler
  features/
    auth/
      guards.ts
      session.ts
    scrape/
      components/
        workspace/              # view, mode tabs, form, parameters
        progress/               # stepper, activity, error card
        detail/                 # orchestration, polling, preview
        results/
          html/
          design/
          images/
          crawl/
        history/
        shared/                 # filter select, file actions, back link
      hooks/                    # use-scrape-status, use-scrape-preview
      services/
        jobs/                   # create, claim, pipeline, retry, retention
        capture/                # render-page, guard-context, helpers, html-document
        crawl/                  # run-crawl + content extraction
        images/                 # run-images, policy, validation
        design/                 # evidence, model, render, synthesis, retry
        artifacts/              # store interface, fs adapter, r2 adapter, keys
        read/                   # detail, history, loaders
        preview/                # preview document, asset proxy
        http/                   # route handlers
      types/
        request.ts              # discriminated union + settings
        limits.ts               # shared limits/constants
        history.ts              # history search/bulk delete
        design-evidence.ts
        errors.ts               # re-export/extend
      utils/
        crawl/
        design/
        images/
        errors/
        preview-capabilities.ts
        preview-html.ts
      tests/                    # colocated, split by concern
    history/                    # only if history grows beyond scrape read models
  db/
    index.ts
    schema/
      auth.ts
      scrape.ts                 # scrapes, pages, images, documents
      artifacts.ts              # artifact rows + deletion outbox
      index.ts
  lib/
    ai/
      client.ts
      constants.ts
    browser/
      provider.ts               # BrowserLease interface + factory
      local.ts
      cloudflare.ts
    fetch-html.ts
    url-validator.ts
    private-ip.ts
    errors.ts
    logger.ts
    storage/
      artifact-store.ts
      fs-store.ts
      r2-store.ts
    security-headers.ts
    rate-limit.ts
  components/
    ui/                         # DESIGN primitives only
    shell/                      # top nav, page container
    brand/                      # topographic, wordmark
  styles/
    globals.css
  worker/
    scrape-worker.ts            # Node entry, signals, health
    pool.ts
    retention.ts
worker/                         # optional root entry if the runtime requires it
docs/
  P00-migration-blueprint.md
```
`AGENTS.md`, `PROJECT.md`, `DESIGN.md`, and `.env.example` remain at the repository root as in the current project layout.

**Rules:**
- Routes stay ≤150 lines; no business logic.
- Feature services ≤300 lines target, 400 hard ceiling; split by responsibility, not by line count alone.
- One authoritative implementation per behavior; do not wrap for the sake of wrapping.
- No `src/features/scrape/index.ts` barrel that re-exports everything; import explicit modules.
- Node-only modules (`playwright`, `node:dns`, `node:http`, artifact credentials, AI key) must never enter the client graph; use server-only imports/dynamic imports.

### 7.3 Decomposition plan for oversized reference files

| Reference file | Approx. size | Split |
| --- | --- | --- |
| `scrape-contract.ts` | ~420 lines | `types/request.ts`, `types/limits.ts`, `types/history.ts` |
| `render-page.ts` | ~330 lines | navigation/wait, evidence/screenshot, return assembly |
| `scrape-pipeline-service.ts` | ~340 lines | stage writer, HTML path, design path, failure classifier |
| `scrape-image-extraction.ts` | ~350 lines | fetch loop, persistence, outcome |
| `scrape-http.ts` | ~250 lines | GET/POST/DELETE handlers + shared error/body helpers |
| `scrape-workspace-form.tsx` | ~350 lines | form state hook, fields, submit, advanced panel |
| `scrape-detail-view.tsx` | ~300 lines | data/polling hook, layout, result router |
| `images-result.tsx` | ~300 lines | gallery, filters, load-more, download actions |
| `crawl-result.tsx` | ~300 lines | header/export, filters, explorer, graph |

---

## 8. Known defects, risks, uncertainties, and external blockers

### 8.1 Defects / hazards to fix during migration

| # | Issue | Evidence | Fix in |
| --- | --- | --- | --- |
| 1 | Billing/trial/usage calls interleaved with job persistence | `scrape-pipeline-service.ts`, `scrape-create-service.ts`, `scrape-enrichment-service.ts` | P02 |
| 2 | Artifacts in PostgreSQL (`html`, `previewHtml`, screenshot data URL, image `bytea`) | `db/schema/scrape.ts`, `scrape-image-storage.ts` | P02 |
| 3 | Preview response can carry large HTML `srcDoc` | `scrape-preview-http.ts` / detail payload | P02/P04 |
| 4 | Raw asset-proxy `url=` path allows authenticated arbitrary public fetch | `scrape-asset-http.ts` | P02 |
| 5 | No remote browser provider | References only local Chromium | P02 |
| 6 | No R2/object store | References only PG bytea / disk | P02 |
| 7 | Retry relies on duplicate-job detection to reuse the reset row | `retryScrape` + `createScrape` | P02 |
| 8 | Crawl robots UA matches `vibeeverything|everythings-vibe` | `crawl-website.ts`, `scrape-image-policy.ts` | P02 |
| 9 | Auth schema carries admin/billing fields | `db/schema/auth.ts` | P01 |
| 10 | UI palette/copy coupled to EVVibe | all scrape components | P03–P07 |
| 11 | `latest` TanStack versions | `package.json` | P01 |
| 12 | No user-facing cancel | worker abort only | product decision, not P00 |
| 13 | `WORKER_INTERRUPTED` path settles a trial | `scrape-job-service.ts` | P02 |
| 14 | 174 tests include billing/UI-palette fixtures | `scrape/tests/*` | port selectively |

### 8.2 Risks / uncertainties

| Risk | Impact | Mitigation | Gate |
| --- | --- | --- | --- |
| Bun + Playwright launch instability (issues #38579, #27977, #31105, #34785) | worker hangs/fails | Node worker; local Chromium smoke test | P02 |
| Cloudflare Browser Run behavior differs from docs | remote capture fails | live session smoke test; provider fallback to local; capacity error codes | P02/P10 |
| CDP routing means all subresource bytes flow through the worker | latency/bandwidth | measure representative pages; consider Cloudflare guardrails only if SSRF guarantees are preserved | P02/P10 |
| R2 S3 API client choice unverified | storage integration churn | pick one small SigV4 client, verify read/write/delete/range, or use AWS SDK if justified | P02 |
| AI model truncation/JSON failure | missing enrichment | deterministic document remains; bounded retries; explicit model verification | P05 |
| Visual evidence JSON size | DB row bloat | validated caps; measure; move to artifact if a real threshold is exceeded | P05 |
| Sitemap graph dependencies | bundle/perf | verify usage; drop or lazy-load | P03/P07 |
| Design token drift (DESIGN contradictions) | inconsistent UI | tokens + Do/Don't win; P01 visual check | P01 |
| Copy language undecided | rework | centralize strings; decide before P03 | P01/P03 |
| No git remote | cannot push | local commit only; creating a remote is provisioning (forbidden) | P00 report |
| Remote/preview origin cookie leakage | XSS/session risk | `srcDoc` sandbox; path-scoped CSP; no same-origin raw HTML | P02/P04 |
| Rate limiting implementation unknown | abuse | inspect `rate-limit.ts` in P02; DB-backed or in-memory must be explicit | P02 |

### 8.3 External blockers (not phase-blocking for P01)

- Google OAuth live login: credentials absent.
- 9Router live model: endpoint/model/key absent.
- Cloudflare Browser Run: account/token absent.
- R2: bucket/credentials absent.
- Playwright UI QA: not authorized.
- Production deployment target: undecided.

No unresolved **architecture** blocker prevents Phase 01. The conditional items above are gated to the phases that consume them.

---

## 9. Dependency-aware implementation sequence

| Phase | Scope | Depends on | Exit evidence |
| --- | --- | --- | --- |
| P01 | Foundation: pinned TanStack Start/React/TS/Bun; DESIGN tokens + primitives + shell; env schema; PostgreSQL/Drizzle; Better Auth schema + Google config; Biome/Knip/Vitest; health route | P00 | dev server, typecheck, lint, unit tests, auth migration smoke |
| P02 | Extraction core: artifact store interface + FS/R2 adapters; browser provider local + Cloudflare; capture guard; job queue/lease/fence/retry; typed errors; security limits; ownership tests | P01 | queue + fake job integration; local Chromium capture test; artifact read/write; cross-tenant denial |
| P03 | Workspace shell, mode tabs, form, progress, history read/delete API/UI, detail orchestration | P02 | workspace submit → queued → progress → detail (with a stub/low-cost mode) |
| P04 | Scrape HTML end to end | P03 | capture, artifact persistence, preview, source, copy/download, failure/retry |
| P05 | Generate DESIGN.md end to end | P03, P02 AI client | deterministic document; optional 9Router enrichment; inspector; retry-enrichment |
| P06 | Scrape Images end to end | P03, P02 artifacts | discovery, fetch/validate/store, filters, downloads, quotas, partial failure |
| P07 | Crawl Website end to end | P03, P02 fetch/robots | bounded crawl, resume, counters, blueprint export, graph decision |
| P08 | Account/history polish | P03–P07 | Google login, user-scoped history, deletion/purge, empty/error states |
| P09 | Monetization/admin | product decision | not planned here |
| P10 | Hardening/performance | all | measured workloads, remote provider verification, retention, load tests |
| P11 | Production release | P10 | deployment, secrets, backup/restore, runbook |

Do not start a phase whose dependency is unverified. In particular, do not expose extraction endpoints publicly before P02 ownership and P08 account controls; UI may exist behind guards earlier.

---

## 10. Phase 01 acceptance criteria and prerequisites

### 10.1 Prerequisites

- Node.js 22+ and Bun installed; one package manager (Bun) with a committed lockfile.
- Local PostgreSQL database and `DATABASE_URL`; isolated `DATABASE_URL_TEST`.
- Local Chromium available for later phases (not required for P01 UI).
- No production credentials required. Google OAuth/R2/Cloudflare/9Router remain deferred.
- `AGENTS.md`, `PROJECT.md`, `DESIGN.md` unchanged unless a verified inconsistency is documented.

### 10.2 Concrete P01 scope

1. Scaffold TanStack Start + React 19 + TypeScript strict, pinned versions, Vite, Tailwind v4, Bun scripts.
2. Implement DESIGN tokens exactly (`--color-*`, type scale, spacing, radii, shadows) and fonts Geist/Fraunces/Phosphor; add a token test that asserts the DESIGN values.
3. Build only the primitives the shell needs: container, top nav, button (primary/secondary/ghost), input, card/surface, tabs, status pill, callout, focus styles, skip link.
4. Build the minimal shell and an empty workspace route; no extraction form/result yet.
5. Add Zod-validated env loading for web and worker with fail-closed messages; keep `.env.example` in sync.
6. Add PostgreSQL connection + Drizzle config; create Better Auth core tables (`users`, `sessions`, `accounts`, `verifications`) and a migration; no billing/admin fields.
7. Configure Better Auth with Google (disabled gracefully without credentials), trusted origins, session helper, and a route guard skeleton.
8. Add Biome, Knip, Vitest, and scripts: `dev`, `build`, `typecheck`, `lint`, `test`, `db:generate`, `db:migrate`.
9. Add security headers middleware (global + path-scoped preview policy placeholder) and a `/api/health` route.
10. Document the artifact-store and browser-provider interfaces in code (types only) **only if** P02 immediately consumes them; otherwise defer.

### 10.3 Acceptance checks

| Check | Command / evidence |
| --- | --- |
| Install | `bun install` succeeds; lockfile committed |
| Typecheck | `bunx --no-install tsc --noEmit` |
| Lint/format | `bunx --no-install biome check .` |
| Dead code | `bunx --no-install knip` |
| Unit tests | `bunx --no-install vitest run` (env schema, token mapping, guards) |
| Dev server | `bun run dev` serves the shell at `http://localhost:3000` |
| DB | migration applies to an empty local database; auth tables exist |
| Auth | signed-out guard redirects; session helper returns null without error; live Google login deferred |
| Env | missing required var produces an explicit startup error, not a silent fallback |
| Security headers | health/page responses carry `nosniff`, frame denial, referrer policy, CSP |
| No scope creep | no extraction worker, R2, Cloudflare, or result UI in P01 |

### 10.4 P01 non-goals

Extraction engine, job queue, browser provider, artifact storage, AI calls, Cloudflare/R2 integrations, history UI, pricing/billing, admin, deployment, browser UI QA.

---

## 11. Phase status summary

- All four workflows were traced from route to persisted result against actual source.
- Reuse/adapt/replace/exclude decisions are traceable to source paths and dependency closures.
- Architecture decisions are explicit; conditional and unverified integrations are separated from accepted findings.
- Security boundaries and environment prerequisites are documented.
- No production implementation, dependency installation, migration, UI, or infrastructure was introduced in P00.
- Phase 01 has concrete scope and acceptance checks.

**No unresolved architecture blocker for Phase 01.** The remaining unverified integrations (Google OAuth, 9Router model, Cloudflare Browser Run, R2) are deferred to the phases that consume them and require credentials/live execution.