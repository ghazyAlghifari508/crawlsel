# Phase 02 — Core Scraping Engine & Infrastructure

Status: **COMPLETE (local)**. Live Cloudflare Browser Run and R2 verification is deferred: no credentials are available in this environment.

## Scope

Shared extraction infrastructure for all four modes (Crawl Website, Generate DESIGN.md, Scrape HTML, Scrape Images). No mode-specific extraction pipelines, result pages, workspace UI, AI client, billing, or admin features were added. The Phase 01 UI, auth, and database foundation are preserved.

## Architecture

| Area | Implementation |
| --- | --- |
| Contracts | `src/features/scrape/types/` — discriminated `scrapeRequestSchema` per mode, `SCRAPE_STATUSES` with allowed transitions and progress, typed result references, `ScrapeMetadata`. |
| Errors | `src/lib/errors.ts` — one `ExtractionError` class with a code table, source classification (`website` / `internal` / `config`), failure reasons, and retryability. |
| Database | `src/db/schema/scrape.ts` + additive migrations `0001`/`0002`. `scrapes`, `scrape_pages`, `scrape_images`, `scrape_documents`, `scrape_artifacts`, `scrape_artifact_deletions`, `scrape_rate_limits`. Ownership is by `user_id`; the deletion outbox survives owner deletion by design. |
| Queue | `src/features/scrape/services/jobs/` — create with idempotency key and active-job deduplication, `FOR UPDATE SKIP LOCKED` claim, 60 s leases, heartbeat renewal, fenced updates, explicit retry transaction, interrupted-job recovery. |
| Security transport | `src/lib/url-validator.ts`, `src/lib/private-ip.ts`, `src/lib/fetch-html.ts` — public HTTP(S) only, IPv4/IPv6 private, loopback, link-local and metadata blocking, DNS resolution pinned to the validated address, per-redirect revalidation, size and time bounds. |
| Browser | `src/features/scrape/services/capture/` — provider boundary (`provider.ts`), local Chromium provider, Cloudflare Browser Run CDP provider, guarded contexts with route-level request policy, shared capture session (navigation, DOM, screenshot, evidence, abort, cleanup). |
| Artifacts | `src/lib/storage/` + `src/features/scrape/services/artifacts/` — store contract, filesystem adapter, R2 SigV4 adapter (aws4fetch), owner-scoped service with content validation, quotas, durable deletion outbox, HMAC download capabilities. |
| Worker | `src/worker/` — bounded pool, heartbeat/timeout/abort, fenced writes, graceful shutdown, handler registry; production registry is intentionally empty so unimplemented modes fail explicitly as `UNSUPPORTED_MODE`. |

## Key decisions

- **One shared pipeline, mode handlers own specifics.** The worker only claims, times out, classifies, and persists; `ExtractionHandler` receives browser, artifact, updater, and abort context.
- **Fenced every write.** `scrapeClaimPredicate` requires matching token, active status, and live lease, so a stale worker can never commit.
- **No fabricated handlers.** The default registry is empty; a mode without a handler fails with `UNSUPPORTED_MODE` and stage `queued`.
- **Provider boundary, not provider switching.** `SCRAPE_BROWSER_MODE` selects one provider; no silent fallback that would hide errors or costs.
- **DNS pinning.** The transport validates the resolved address and connects to it, revalidating each redirect.
- **Deletion outbox.** Artifact rows and object deletion are separate durable steps; the outbox is drained by `processArtifactDeletions`.

## Verification evidence

Run on 2026-12-20 (Windows, Node 24.20, Bun 1.3.14):

| Gate | Command | Result |
| --- | --- | --- |
| Install | `bun install --frozen-lockfile` | Passed, no changes |
| Typecheck | `bun run typecheck` | Passed |
| Lint | `bun run lint` (Biome) | Passed |
| Unused code | `bun run knip` | Passed |
| Tests | `bun run test` | 24 files, 156 tests passed |
| Build | `bun run build` | Passed (SSR server + client) |
| Migration | `bun run db:migrate` | Applied to dev DB; test DB migrated by integration suites |
| Worker | `node --env-file-if-exists=.env --import tsx src/worker/scrape-worker.ts` | Starts, logs structured startup, claims nothing while the registry is empty |

Notable integration coverage: local Chromium capture against a controlled fixture, queue concurrency with SKIP LOCKED, lease renewal and stale-worker rejection, retry/backoff, rate limits, artifact outbox draining, cross-tenant artifact denial, path traversal, and worker timeout/abort/shutdown with deterministic handlers.

## Deferred / blockers

- **Cloudflare Browser Run live check** — needs `CF_ACCOUNT_ID` and `CF_BROWSER_RUN_API_TOKEN`. The CDP adapter is tested with doubles only.
- **R2 live check** — needs `R2_*` credentials. The SigV4 adapter is validated against the S3 contract with a fake fetch; local filesystem storage is fully verified.
- **Windows signal caveat** — Node on Windows terminates the worker process before its SIGTERM handler drains the pool; shutdown and drain are verified in-process by the worker integration tests. On POSIX, `dev:all`/`worker` receive SIGINT/SIGTERM and drain normally.
- Cloudflare Browser Run and R2 are not presented as production-ready until live-verified.

## Phase 03 readiness

Shared contracts, schema, queue, security, browser capture, artifacts, and worker are in place with deterministic tests. Phase 03 can add mode-specific handlers on top of the registry without changing the shared lifecycle.
