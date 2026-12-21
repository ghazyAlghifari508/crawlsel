# Phase 10 — Product Hardening & Live Integration Verification

Date: 2026-12-21

## A. Final Status

**COMPLETE (LOCAL) with explicit limitations.** Environment configuration was
validated without exposing secrets, four external providers were exercised live,
all four extraction modes were verified through their lifecycle, and three real
integration defects were found and fixed. Interactive Google login, interactive
Midtrans checkout, and actual external webhook delivery require the user or a
public endpoint and remain open. Phase 11 was not started.

## B. Environment and Runtime Configuration

`.env` parses through `parseServerEnv` and is git-ignored (only `.env.example` is
tracked). No secret value is reproduced in this report.

| Area | State |
| --- | --- |
| PostgreSQL | CONFIGURED — connected in 114 ms, PostgreSQL 17.10 |
| Better Auth origin/secret | CONFIGURED — `http://localhost:3000`, secret length valid |
| Google OAuth pair | CONFIGURED — both values present |
| 9Router | CONFIGURED — `http://localhost:20128`, model `crawlsel`, key present |
| Cloudflare Browser Run | CONFIGURED — account id + API token; `SCRAPE_BROWSER_MODE=cloudflare` |
| Cloudflare R2 | CONFIGURED — endpoint, bucket `crawlsel-artifacts`, key pair; `SCRAPE_ARTIFACT_STORE=r2` |
| Midtrans | CONFIGURED — `MIDTRANS_ENVIRONMENT=sandbox`, sandbox key pair |
| Administrator | `ADMIN_EMAILS` EMPTY; authorization falls back to the verified `users.is_admin` flag |
| Turnstile | UNCONFIGURED (optional abuse protection) |
| Worker | concurrency `1`, job timeout `180000` ms |

Runtime selection was resolved from the same env schema the web and worker use:
the browser provider is `cloudflare` and the artifact store is `r2`, not local
Chromium or the filesystem. The live probes below prove those providers were
actually used, so local fallbacks are not masking provider failures.

Environment caveat: port 3000 is currently occupied by another project's Vite
process, so Crawlsel ran on 3001 while its auth origin stayed
`http://localhost:3000`. OAuth initiation was verified against the configured
origin; interactive login must run on the origin registered in Google Cloud.

## C. Live External Integration Verification

| Integration | Outcome | Evidence |
| --- | --- | --- |
| Google OAuth initiation | PASS | `/sign-in` renders the Google action; `/api/auth/sign-in/social` returns an `accounts.google.com` authorize URL whose `client_id` matches the configured value, `redirect_uri=http://localhost:3000/api/auth/callback/google`, `response_type=code`, scopes `email profile openid`, and both `state` and PKCE `code_challenge` |
| Google OAuth interactive login | REQUIRES USER ACTION | Must be completed by the user in a browser; no password/OTP was requested |
| Cloudflare Browser Run | PASS after fixes | Remote Chromium 159.0.8154.107; acquire incl. CDP 2,411 ms; navigation + capture 3,784 ms; release 327 ms; total 6,522 ms; `example.com` 200, DOM 2,373 B, screenshot 72,330 B, 2 guarded requests / 2,540 B / 0 blocked. A second simultaneous session request returned HTTP 429 "Rate limit exceeded", evidencing the account's concurrent-browser quota; application concurrency stays at the configured worker concurrency of 1. |
| Cloudflare R2 | PASS after fix | 49 B object: put 477 ms, get 264 ms with byte-identical integrity, list 172 ms, delete 157 ms, post-delete get MISSING; anonymous GET denied (HTTP 400); bucket stays private |
| 9Router | PASS (connectivity) | One chat completion through the app client: 1,826 ms, model `crawlsel`, `finish_reason=stop`, output `OK`; token usage is not exposed by the app client (UNKNOWN) |
| Midtrans Sandbox | PARTIAL | Snap session created live in 289 ms for a seeded isolated user; order persisted `pending` with the authoritative catalog amount Rp49,000; Core API status lookup in 213 ms returned the documented `404 not_started` state before a payment method is chosen; no transaction existed at Core API, so cancel/expire returned 403 and nothing was charged; credits stayed 50 on the Free plan |
| Midtrans interactive checkout / webhook | REQUIRES USER ACTION / DEFERRED | Checkout must be completed by the merchant owner; no public HTTPS notification endpoint exists, so external webhook delivery is deferred |

Account/session invariants (first-time initialization idempotent, returning users
reuse their account, no duplicated Free allocation, sign-out invalidation,
expired/missing sessions rejected) are covered by the auth and OAuth-flow suites
inside the final full run.

## D. Four-Mode End-to-End Results

Live worker jobs on the isolated test database with real providers:

| Mode | Job | Result | Duration | Credits | Artifacts |
| --- | --- | --- | --- | --- | --- |
| Scrape HTML | `d9ade2c7-0150-48cd-9546-a74d0345ec91` | completed | 5,486 ms | 2 reserved → 2 settled (50 → 48) | html 2,383 B, preview 2,705 B, screenshot 72,330 B, all in R2 |
| Generate DESIGN.md | `3a8cfd3c-11cf-4e14-90f5-a86060f30100` | completed | 24,186 ms | 5 reserved → 5 settled (50 → 45) | canonical document in PostgreSQL; no R2 artifacts |

The DESIGN.md job completed with `aiEnrichmentCause=unknown_value`: the AI
response was rejected by value validation, the deterministic fallback document
was saved, and the outcome was reported as unavailable. **It is not claimed as
successful AI synthesis.**

Focused lifecycle suites (controlled fixtures, local Chromium, filesystem store,
isolated PostgreSQL): 6 files / 21 tests passed covering HTML handler, DESIGN
handler, DESIGN AI enrichment, Images lifecycle, Crawl lifecycle, and cross-mode
billing. Crawl uses guarded HTTP without a browser, and Images/Crawl live-provider
aspects share the already live-verified browser and storage chain, so no
third-party crawl was performed. The full suite (section M) covers every mode.

## E. Confirmed Defects and Applied Fixes

| # | Defect (demonstrated) | Boundary | Fix | Regression |
| --- | --- | --- | --- | --- |
| 1 | `R2ArtifactStore.list()` issued ListObjectsV2 against an object path, so live R2 returned HTTP 404 and the orphan sweeper could never list | artifact storage | Build the request from the bucket root; query string carries the prefix | New assertion on the request path; live list now returns the probe key |
| 2 | Cloudflare session parser only accepted a nested `{success,result}` payload, while the live devtools API returns `{sessionId,webSocketDebuggerUrl}` flat | browser provider | Accept both shapes | New flat-payload provider test |
| 3 | CDP WebSocket handshake was unauthenticated, so live Cloudflare returned 401 | browser provider | Pass `Authorization: Bearer` via Playwright's documented `connectOverCDP(endpoint,{headers})` option | New handshake-header test; live session connected |
| 4 | Unused exported type failed the Knip gate | observability | Kept the readiness report type module-internal | Knip gate passed |

## F. Security and Abuse Prevention

- **Scraping boundaries verified by review and existing tests:** HTTP(S) only,
  no credentials in URLs, blocked hostnames, IPv4 and IPv6 private/loopback/
  link-local/metadata ranges, DNS resolved and every address checked, the socket
  pinned to the validated IP with the original Host and TLS SNI, redirects
  revalidated, response size/time/concurrency bounds.
- **Untrusted content:** preview HTML is rebuilt without scripts, frames,
  objects, event handlers, navigation or remote resources under a sandbox CSP;
  source HTML is a download; artifacts are owner-scoped with `nosniff` and a
  sandbox CSP; SVG is pattern-validated (script/foreignObject/event handlers/
  external URIs/DOCTYPE rejected) and also served under CSP.
- **Authorization:** owner-scoped reads, cross-tenant 404s, admin from
  `is_admin` or a verified allowlist, trusted origins, private `no-store`
  caching, and constant-time Midtrans SHA-512 webhook verification.
- **Dependency audit:** `bun audit` reports one moderate advisory, esbuild
  <= 0.24.2 (GHSA-67mh-4wv8-2f99), a development-server issue reached only
  through dev tooling (drizzle-kit, tsx, vite, tanstack plugin). It is not
  exploitable in the production runtime; no unrelated upgrade was made.
- **Limits:** 60 submissions/minute/user (DB-backed, fail-closed), plan
  concurrency 1/2/4, worker concurrency 1–8, crawl page caps 10/30/50 with depth
  5, capture 500 requests / 50 MB, artifact caps 10–20 MB per kind, 100 MB per
  scrape, 500 MB per owner, 200 image candidates / 50 measurements, AI 45 s
  stall / 120 s total / 2 attempts, 3 job attempts, idle backoff 2 s → 30 s.
- **Identified gap (MEDIUM):** failed extractions release their reservation but
  still consume worker and browser time. The rate limit and concurrent-job limit
  bound the blast radius; no charge for failed jobs was introduced and the
  credit policy was not changed. A failure budget is a product decision.

## G. Worker Stability and Recovery

Reviewed: bounded FIFO pool, `FOR UPDATE SKIP LOCKED` claim, 60 s lease, 15 s
heartbeat, fenced writes through `scrapeClaimPredicate`, deadline abort, lease
and browser release in `finally`, graceful shutdown that stops claiming, aborts
in-flight work and drains, recovery of expired leases, attempt cap 3 →
`WORKER_INTERRUPTED` with reservation release, maintenance every 60 s, unref'd
and cleared timers, and exponential idle backoff. Evidence comes from
`worker-loop.integration.test.ts`, `shutdown.test.ts`, queue, billing, crawl and
images recovery suites inside the full run. The documented Windows signal
caveat (Node terminates before the handler drains) is unchanged and verified
in-process by tests.

LOW observation: `void pool.run(...)` in the worker loop has no explicit catch.
`runJob` handles its own errors after the initial read, but an unexpected
pre-read database failure could surface as an unhandled rejection. It was not
observed in the suite and was not changed without a demonstrated failure.

## H. Billing and Financial Integrity

Invariants exercised by the billing, ledger, subscription, payment, admin and
billing-integration suites in the final run: monthly allocation exactly once,
ledger conservation constraints, single-winner concurrent reservation, atomic
reservation with job creation, idempotent settlement bound to the originating
period, failed-job release, expired-period isolation, active-job deletion
reconciliation, completed-job deletion without refund, renewal/upgrade/
downgrade/expiration transitions, payment reconciliation idempotency, and
auditable admin adjustments. The live Midtrans probe confirmed a pending order
does not activate a plan or allocate credits.

Approved prices were not changed: Free Rp0, Pro Rp49,000, Max Rp129,000.
Approved credit costs were not changed: HTML 2, Images 3, DESIGN.md 5, Crawl 1
per successful page.

## I. Performance and Resource Measurements

Environment: Windows 11 Home, Intel Core 7 240H (16 logical processors), 15.7 GB
RAM, Node 24.20.0, Bun 1.3.14, PostgreSQL 17.10, web and worker as separate Node
processes, Cloudflare browser + R2 storage active.

| Measurement | Value |
| --- | --- |
| Worker idle RSS | 294.1 MB |
| Web production startup to first healthy response | 7.9 s |
| Web idle RSS | 361.7 MB |
| Representative route latency (13 requests) | 1–69 ms |
| Live HTML job | 5,486 ms |
| Live DESIGN.md job | 24,186 ms |
| Browser acquire / capture / release | 2,411 / 3,784 / 327 ms |
| R2 put / get / list / delete (49 B) | 477 / 264 / 172 / 157 ms |
| 9Router probe | 1,826 ms |
| PostgreSQL connect | 114 ms |
| Claim query at 5,000 synthetic scrapes | 0.867 ms, uses `scrapes_queue_idx` |
| Active-job count query | 0.398 ms, uses `scrapes_queue_idx` |
| History page query | 1.236 ms (sequential scan is rational when one user owns every row; `scrapes_user_id_idx` exists) |

The synthetic workload ran inside a transaction that was rolled back (0 rows
persisted). Samples are small, so no p95/p99 is claimed. The planned
three-concurrent and burst workloads were not run: the live provider account
serializes browser sessions (429 on a second session) and manufacturing a
Max-plan load test would not prove additional provider capacity. Functional
concurrency is covered by the queue integration tests. No optimization was
made: no bottleneck was demonstrated; the R2 issue was correctness, not speed.
Queue wait and transaction duration were not separately instrumented and are
reported as UNKNOWN rather than inferred.

## J. Database and Storage Readiness

Migrations 0000–0003 remain compatible and were re-applied repeatedly during
probes and by the suite; no new migration was needed. Each process uses a pool of
at most 10 connections (web + worker ≤ 20 against the PostgreSQL default 100).
Indexes cover the hot paths: queue claim, per-user history, crawl pages,
artifacts by owner/status/storage key, images, documents, deletion outbox,
billing periods, credit operations and ledger, admin audit, payment orders and
events. Queries are paginated or limited (history pages, outbox 25, payment
sweep 20). Deletion is a durable outbox with attempt counts and last error, and
an orphan-pending sweeper exists.

Findings: the orphan sweeper and outbox drain are only invoked by user deletion
or tests, not by the worker maintenance tick (MEDIUM recommendation: schedule
them). No retention period is configured for user history or purchased results;
none was invented. Financial and audit rows survive extraction deletion by
schema design.

## K. Logging and Observability

The structured JSON logger redacts sensitive keys and values (bearer tokens,
credential-looking blobs, PostgreSQL URLs) and bounds depth, arrays and strings.
Worker startup/shutdown, shutdown request, claim, timeout, failure, lease loss,
maintenance failure and handler activity are logged with job identifiers.

Applied improvement: `/api/health` now probes the database and returns HTTP 503
with `{status:"degraded", checks:{database:"unavailable"}}` instead of claiming
`ok`; a web startup event was added. Covered by two new unit tests.

Documented gaps (not changed): no per-job completion log (aggregate stats only),
no job-creation log, no web shutdown log (stateless web process; srvx owns
signals), per-order payment reconciliation errors are swallowed, artifact
cleanup failures surface only as `cleanupPending` in the UI, and worker
availability cannot be observed from the web health endpoint because no worker
heartbeat registry exists. Phase 11 should monitor queue depth, failed jobs,
maintenance warnings, payment reconciliation errors and R2 deletion backlog.

## L. Operational Cost and Pricing Sustainability

Official rates fetched on 2026-12-21: Cloudflare Browser Run $0.09/browser-hour
after 10 h/month included and $2.00 per additional averaged concurrent browser
after 10; Workers Paid minimum $5/month; R2 $0.0185/GB-month, $4.50/M Class A,
$0.36/M Class B, free egress, free tier 10 GB / 1M A / 10M B; Midtrans per
successful transaction (VA Rp4,000, QRIS 0.7%, GoPay 2%, card 2.9% + Rp2,000,
over-the-counter Rp5,000).

Assumptions, explicitly labelled: USD→IDR 16,500; AI usage ~2,400 blended
tokens per synthesis at $0.20/$1/$5/$15 per million tokens (the actual upstream
model price is UNKNOWN, and a DESIGN job can synthesize once per view, up to 4).

| Mode | Measured resource usage | Estimated variable cost | Credit charge | Estimated cost per credit |
| --- | --- | --- | --- | --- |
| Scrape HTML | 6.5 s browser; 77,418 B artifacts; 3 Class A + 3 Class B R2 ops | ≈ Rp3 (US$0.00018) | 2 | ≈ Rp1.5 |
| Generate DESIGN.md | 24.2 s browser; document in PostgreSQL; 1–4 AI calls, tokens UNKNOWN | Rp10 without AI; Rp18–Rp604 with AI scenarios | 5 | Rp3.6–Rp120.8 |
| Scrape Images | Not live-measured; shares the verified browser path; lifecycle verified locally | UNKNOWN | 3 | UNKNOWN |
| Crawl Website | Guarded HTTP only, no browser or artifact per page | Negligible, not measured | 1/page | < Rp1 |

| Plan | Monthly revenue | Credits | Gross revenue per credit |
| --- | --- | --- | --- |
| Free | Rp0 | 50 | Rp0 |
| Pro | Rp49,000 | 1,000 | Rp49 |
| Max | Rp129,000 | 3,000 | Rp43 |

At 100% utilization with DESIGN-heavy usage, Pro contribution ranges from
+Rp45,420 (AI at $0.20/M) to −Rp71,797 (AI at $15/M); Max ranges from +Rp118,259
to −Rp233,390. At 25% and 50% utilization those variable costs scale roughly
linearly, so contribution stays positive except in the high-AI-price scenario
approaching full utilization. HTML-heavy usage stays negligible (under Rp200 of
variable cost per 1,000 credits). Free-user subsidy is at most about
Rp6,040/month under the worst AI scenario. Payment fees reduce Pro by
Rp343–Rp5,000 and Max by Rp903–Rp5,741 per sale. These are contribution
estimates, not net profit.

Conclusion: infrastructure cost is not the risk; AI token price is the only
plausible loss-maker. Recommendation for the user, without changing the
catalog: obtain the real 9Router upstream pricing, and consider capping AI calls
per DESIGN job or choosing a cheaper model if utilization grows.

## M. Final Verification Gates

| Gate | Result |
| --- | --- |
| `bun install --frozen-lockfile` | PASS — 271 installs, 454 packages, no changes |
| `bun run typecheck` | PASS |
| `bun run lint` | PASS |
| `bun run knip` | PASS after keeping one type internal |
| `bun run test` | PASS — 104 files, 544 tests, 0 failed, 0 skipped |
| `bun run build` | PASS — client + SSR |
| Database migration compatibility | PASS — through 0003, no new migration |
| Production HTTP smoke | PASS — 13/13: `/`, `/api/health`, `/pricing`, `/sign-in`, `/scrape`, `/scrape/history`, `/api/auth/get-session` 200; `/account`, `/admin` 307; `POST /api/scrape`, `/api/payments/checkout`, Midtrans webhook, admin credits 401 |
| Client bundle secret scan | PASS — no secret values in `dist/client`; the `BETTER_AUTH_SECRET` name appears only inside Better Auth's own client env getter and the configured model name coincides with the product brand |

The baseline was 103 files / 540 tests; the increase is exactly the four new
hardening tests in `src/lib/health.test.ts` and the browser-provider suite.

## N. Remaining Blockers and Required User Actions

1. Complete an interactive Google login on the registered origin (port 3000 is
   currently occupied by another project).
2. Complete one Midtrans Sandbox checkout and provide a public HTTPS endpoint to
   verify real webhook delivery (production-activation gate).
3. Choose the 9Router model used for DESIGN.md enrichment; the configured model's
   output was rejected by validation (`unknown_value`).
4. Decide whether a failed-job resource budget is needed.
5. Provide actual upstream AI model pricing for cost validation.
6. Decide whether a retention policy for history/artifacts is desired.

No BLOCKER prevents local Phase 10 completion. Items 1–2 are HIGH for production
activation, item 3 is MEDIUM, and the rest are MEDIUM/LOW decisions.

## O. Production Readiness Matrix

| Area | Implementation | Verification |
| --- | --- | --- |
| Google OAuth | Complete | REQUIRES USER ACTION (initiation PASS) |
| Cloudflare Browser Run | Complete | PASS (live, two fixes) |
| Cloudflare R2 | Complete | PASS (live, one fix) |
| 9Router | Complete | PASS connectivity; applied enrichment REQUIRES USER ACTION |
| Midtrans Sandbox checkout | Complete | REQUIRES USER ACTION (Snap session verified live) |
| Midtrans provider status verification | Complete | PASS (documented pre-method 404 path) |
| Actual external webhook delivery | Complete | DEFERRED (no public HTTPS endpoint) |
| PostgreSQL | Complete | PASS |
| Four-mode extraction | Complete | PASS (lifecycle suites; HTML and DESIGN live) |
| Authentication and authorization | Complete | PASS (suite); live login REQUIRES USER ACTION |
| Billing consistency | Complete | PASS |
| Worker stability | Complete | PASS |
| Resource limits | Complete | PASS with the failed-job gap documented |
| Security hardening | Complete | PASS; one dev-only advisory accepted |
| Logging and health checks | Complete | PASS after readiness improvement; gaps documented |
| Operational cost validation | Complete | PASS (estimated; AI price UNKNOWN) |
| Database and storage readiness | Complete | PASS with the sweeper scheduling recommendation |

## P. Atomic Commits and Confirmed Remote SHA

Implementation commits on `main`:

- `54f4127` `fix(storage): target the bucket root for R2 listing`
- `92bf818` `fix(capture): connect to live Cloudflare Browser Run sessions`
- `65c93d6` `fix(observability): report database readiness and web startup`

The documentation commit for this report follows them. Final local HEAD and the
confirmed `origin/main` SHA are reported in the delivery response.

## Q. Phase 11 Readiness

Local hardening is complete and the production build passes. Phase 11 (deployment)
was not started and must not begin without explicit approval. It still needs a
real origin/HTTPS domain, a public webhook endpoint, interactive provider checks,
hosting decisions, and a retention decision.
