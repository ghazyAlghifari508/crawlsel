# P04 — Scrape HTML End-to-End Implementation Report

Date: 2026-12-20

## A. Final Status

**COMPLETE (local)** for the Phase 04 scope. Scrape HTML is registered in the
production handler registry, enabled through the workspace, executable by the
worker with local Chromium, and rendered by a result interface backed by
owner-scoped artifacts. Crawl Website, Generate DESIGN.md and Scrape Images
remain unavailable.

Cloudflare Browser Run and R2 live verification remain deferred (no
credentials in this environment). Manual browser clipboard/download/visual UI
checks were not performed; their deterministic jsdom/component coverage is
listed below.

## B. Reused and Adapted Implementations

Reference inspected at
`ghazyAlghifari508/everythings-vibe@f344c106fcc4e61d9af98e88b09b4118fd363825`:

- `services/page-capture.ts`, `services/render-page.ts`,
  `services/render-page-helpers.ts`, `services/html-document.ts`.
- `utils/preview-html.ts`, `utils/preview-capabilities.ts`,
  `utils/preview-readiness.ts`, `utils/scrape-preview-document.ts`.
- `services/scrape-preview-http.ts`, `services/scrape-asset-access.ts`,
  `services/scrape-asset-http.ts`, `services/scrape-asset-response.ts`.
- `components/scrape-detail*.tsx`, `components/scrape-detail-toolbar.tsx`,
  `components/scrape-detail-screenshot-view.tsx`,
  `components/scrape-file-actions.ts`, `utils/filename.ts`,
  `hooks/use-scrape-preview.ts`, and the HTML/preview/render-page test suites.

Adaptations into Crawlsel's Phase 02/03 infrastructure:

- `capture/session.ts`, `capture/navigation.ts` and the new
  `capture/render-page-helpers.ts` reuse the shared guarded browser context
  and IP-pinned transport. DOM preparation and same-origin iframe inlining were
  added as bounded capture options.
- `services/html/document.ts`, `preview.ts`, `handler.ts`, `preview-http.ts`,
  `read/artifact-http.ts`, `read/artifact.ts`, `utils/filename.ts` and
  `utils/html-source.ts` keep HTML-specific behavior inside the extraction
  feature boundary.
- The reference `html-scraper-panel.tsx` is a legacy standalone URL form; the
  Phase 03 workspace already owns submission, so only the verified result
  interactions were migrated (tabs, DOM/screenshot selection, source viewer,
  copy/download actions).
- Security boundary deviations from the reference: the arbitrary public
  `?url=` asset proxy is **not** implemented. Previews are stored sanitized
  artifacts served through an owner-scoped preview endpoint, framed with an
  opaque-origin `sandbox=""` iframe; scripts are disabled entirely rather than
  executed through a runtime shim.

## C. HTML Extraction Pipeline

- `createProductionHandlerRegistry()` registers only `html`; `worker/runtime.ts`
  now defaults to that registry. The idle poll timer in `worker/worker-loop.ts`
  no longer calls `unref()`, so an idle worker process stays alive instead of
  exiting when the PostgreSQL pool goes idle (found and fixed during worker
  lifecycle verification).
- Handler (`services/html/handler.ts`):
  1. Validates the stored request through `parseScrapeRequest` and requires
     `mode === "html"`.
  2. Transitions `queued -> capturing`, acquires the configured browser lease.
  3. Captures through the shared guarded session with `waitMs`, bounded
     lazy-load scroll, DOM preparation (live CSSOM rules, canvas snapshots,
     form state, resolved `currentSrc`), best-effort JPEG screenshot (bounded to
     the 6,000 px ceiling) and optional same-origin iframe inlining (`srcdoc`,
     max 10 frames, 1/10 HTML byte cap, cross-origin/oversized skipped and
     counted).
  4. Transitions to `extracting`: inlines up to 8 external stylesheets
     (512 KB each, `text/css` only, relative CSS URLs absolutized,
     `</style>` neutralized), forces the 1440 px desktop viewport, adds
     `<base href>` from the final URL, and extracts the document title.
  5. Prepares the safe preview copy separately; preview failure or oversized
     preview is logged and does not discard the required HTML artifact.
  6. Transitions to `saving`: writes fenced artifacts (`html`, optional
     `preview_html`, optional `screenshot`), then completes through the fenced
     `updater.complete()`. Failed or lease-lost attempts clean up written
     artifacts (deletion outbox) before propagating the typed error.
- Oversized HTML (`ARTIFACT_TOO_LARGE`), empty/empty-after-timeout captures
  (`NO_ANALYZABLE_CONTENT` / `ASSET_FETCH_FAILED`), navigation timeouts,
  blocked/denied targets, browser failures, storage failures and aborts all
  preserve their `ExtractionError` code/source/failure reason.

## D. Artifact Persistence and Security

- Artifacts are owner-scoped rows plus store objects with stable IDs and
  domain/path-derived filenames: `html`/`preview_html` (`text/html`) and
  optional `screenshot` (`image/jpeg`). Details/status payloads contain only
  metadata and artifact references; no HTML/screenshot bytes are stored in
  PostgreSQL.
- `writeArtifact` accepts an optional live job claim, verifies it before the
  pending insert and again before activation, deletes the object on fence loss
  and records the durable deletion entry. Existing orphan/pending sweeper and
  deletion outbox remain compatible.
- Preview document (`sanitizePreviewHtml`): removes scripts (including unclosed
  blocks), iframes/objects/embeds/applets/base/link tags, meta refresh/CSP,
  comments, event handlers, `srcdoc`, navigation/form targets (`target`,
  `ping`, `action`, `formaction`, `formtarget`), remote `src`/`poster`/`data`/
  `background`/`srcset`, and non-hash links; keeps embedded `data:` media;
  removes CSS `@import`/`expression()` and non-data `url()`; injects the
  restrictive preview CSP meta plus no-referrer/scroll shell. Output never
  mutates the extracted source.
- HTTP boundaries:
  - `GET /api/scrape/$id/preview` — authenticated owner only, serves only the
    scrape's active `preview_html` artifact after MIME validation, inline with
    `Content-Security-Policy: sandbox; default-src 'none'; ...; frame-ancestors 'self'`,
    `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`,
    `Cache-Control: private, no-store`.
  - `GET /api/scrape/$id/artifact/$artifactId[?download=1]` — owner-scoped;
    HTML/preview exports are always `attachment` with sandboxed CSP; images
    stream inline for preview with `download=1` forcing an attachment.
  - `start.ts` applies route-scoped middleware policies from
    `lib/security-headers.ts` without loosening the application-wide policy.
  - Unsupported methods on touched extraction routes return `405` with `Allow`
    and no-store JSON (`METHOD_NOT_ALLOWED`), never the SSR page shell.
- Result interface frames the sanitized document with `sandbox=""`,
  `referrerPolicy="no-referrer"` and `srcDoc`; the preview endpoint itself is
  also CSP-sandboxed. No Crawlsel cookie/storage/internal endpoint is reachable
  from the framed content.

## E. Result Interface and File Actions

- `ResultBoundary` renders `HtmlResultView` for completed HTML jobs; other
  modes keep their honest placeholder.
- Accessible tablist (`Visual` / `HTML Source`, arrow/Home/End keyboard
  navigation).
  - Visual: loading state, sandboxed DOM preview when the safe preview loads,
    real screenshot when its artifact exists, DOM/Screenshot selector only when
    both are genuinely available, screenshot fallback on preview failure with
    retry, and an honest unavailable state when neither exists. No artifact is
    ever fabricated.
  - HTML Source: lazy-fetched from the stored `html` artifact only when opened
    or copied; bounded to 3,000 lines / 250,000 characters for rendering with
    a truncation notice. Syntax highlighting is a small deterministic HTML
    tokenizer (`utils/html-source.ts`, no new runtime dependency).
  - Copy loads and copies the **complete** artifact text. Download HTML and
    Download screenshot links point at the real artifact endpoints with
    `?download=1` and the derived filenames; the screenshot link is rendered
    only when the screenshot artifact exists.
- Styling uses existing DESIGN tokens only (`styles/html-result.css` imported
  by `globals.css`); no new navigation, builder, editor or dashboard surfaces.
- `jsdom` and `@testing-library/react` were added as dev dependencies solely
  for deterministic user-facing component tests.

## F. End-to-End Extraction Evidence

- Real local Chromium integration (`services/html/extraction.integration.test.ts`)
  against a controlled fixture served through a test-only transport policy for
  `fixture.crawlsel.test`. Production request validation and default network
  validation remain untouched. Verified: authenticated submission (201 queued)
  → worker claim → configured 1,800 ms wait respected (elapsed ≥ 1.8 s) →
  JavaScript-rendered heading captured → stylesheet inlined → same-origin
  iframe inlined as `srcdoc` → JPEG screenshot persisted → sanitized preview
  artifact persisted separately → completed metadata/URL status recorded →
  detail, preview and artifact HTTP responses work for the owner, cross-tenant
  requests return 404 → history lists the completed job → deletion immediately
  removes read access and store bytes. A timed-out real capture fails with
  `JOB_TIMEOUT` and leaves no artifacts.
- Deterministic handler suites cover all listed failure classifications,
  optional preview/screenshot failures with partial completion, required
  storage failure, retry after failure, stale/mismatched claim fencing, and
  corrupted artifact MIME rejection.
- HTTP smoke against the dev server with a seeded Better Auth session:
  signed-out endpoints return 401; unsupported methods return 405 with `Allow`;
  authenticated detail returns artifact references only (no embedded HTML);
  preview returns sandboxed inline HTML; HTML artifact returns attachment with
  sandboxed CSP; screenshot serves inline/download; foreign tenant gets 400/404;
  `/scrape/$id` SSR includes Visual/HTML Source/Copy HTML; `/scrape?mode=html`
  marks only Scrape HTML available; retry returns queued.
- Live worker process (`bun run dev:worker`) started with the production
  registry, claimed an HTTP-submitted `https://example.com/` job, stayed alive
  after the idle-timer fix, and recorded the target's own HTTP 403 as
  `WEBSITE_ACCESS_DENIED` (honest website failure, not a Crawlsel defect).

## G. Verification Results

| Check | Command | Result |
| --- | --- | --- |
| Install | `bun install --frozen-lockfile` | PASS (no changes) |
| Typecheck | `bun run typecheck` | PASS |
| Lint/format | `bun run lint` | PASS |
| Dead code | `bun run knip` | PASS |
| Tests | `bun run test` | PASS (39 files, 222 tests) |
| Build | `bun run build` | PASS |
| Migrations | `bun run db:migrate` | PASS (no new migration required; existing schema applied) |
| HTTP smoke | Dev server + seeded session checks above | PASS |
| Worker lifecycle | `bun run dev:worker` start/claim/idle-stability/stop | PASS |

## H. Deferred Integrations and Manual Checks

- Cloudflare Browser Run CDP provider live check: deferred (no credentials;
  covered by P02 doubles/tests only).
- R2 artifact storage live check: deferred (no credentials; local filesystem
  store verified).
- Live public-site completion was not used as the acceptance gate:
  `https://example.com/` returned HTTP 403 to the extraction transport and the
  job failed honestly with `WEBSITE_ACCESS_DENIED`. Local controlled-fixture
  Chromium extraction is the verified lifecycle evidence.
- Manual clipboard writes, real browser download clicks, and visual UI review
  were not performed in a live browser (component interactions are verified in
  jsdom; browser UI QA was not authorized). No claim of complete offline
  website cloning is made: external resources/scripts remain limited by the
  security boundary, and the screenshot covers visual fidelity limitations.

## I. Commit and Push Status

Committed atomically on `main` in logical commits for the HTML handler,
preview/artifact integration, result interface, and Phase 04 report; pushed to
`origin/main`. `docs/prompts/p5.md` was preserved as an untracked user file.

## J. Phase 05 Readiness

The shared capture, fenced artifact storage, preview isolation, result
orchestration and deterministic test patterns are in place. Phase 05 can add
the DESIGN.md handler and result interface through the same registry and
lifecycle without changing the workspace, submission API or worker protocol.
