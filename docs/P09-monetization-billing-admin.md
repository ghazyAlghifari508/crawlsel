# Phase 09 — Monetization, Credits, Payments, Pricing & Admin

Date: 2026-12-21

## A. Final Status

**COMPLETE (LOCAL).** Authoritative pricing catalog, PostgreSQL billing and payment schemas, idempotent migration and Free backfill, UTC calendar-month billing periods, atomic reservation/settlement credit ledger, extraction entitlement enforcement, monthly subscription lifecycle (activation, renewal, immediate full-price upgrade, scheduled downgrade, expiration-during-checkout fallback), Midtrans Snap checkout + SHA-512 webhook + Core API reconciliation, `/pricing`, workspace credit UX, `/account` billing/usage integration, and role-gated `/admin` operational and credit-adjustment tools are implemented and verified locally. Live interactive Midtrans Snap checkout and webhook delivery are **DEFERRED** because `MIDTRANS_SERVER_KEY` and `MIDTRANS_CLIENT_KEY` are empty in `.env`.

## B. Existing Code & Reference Audit

- Audited reference patterns externally via `gh api` (no reference repository cloned into the workspace):
  - `everythings-vibe` (`f344c106fcc4e61d9af98e88b09b4118fd363825`): ledger-backed atomic credit accounting and Midtrans Snap/signature verification patterns; adapted strictly to Crawlsel's PostgreSQL/Drizzle monthly period architecture without copying top-ups, SaaS credit-pack schemas, or Convex/Clerk layers.
  - `docrivo` (`9d2310c6deb904b0a2cea1d64b7fed77e4aacd2d`): subscription entitlement boundary checks, webhook deduplication, and server-side checkout truth.
  - Official Midtrans documentation (`docs.midtrans.com`): Snap API (`POST /snap/v1/transactions`), Core API status verification (`GET /v2/{order_id}/status`, treating HTTP 404 before method selection as still pending), and SHA-512 signature digest using raw `gross_amount` strings (`SHA512(order_id + status_code + gross_amount + serverKey)`).
- Resolved pre-existing AI retry bug in `src/features/scrape/services/design/enrichment-retry.ts`: checked `resolveAiConfig(process.env)` before incrementing `aiEnrichmentAttempts` when AI is unconfigured so unavailable provider config never consumes user recovery retries or grants unbilled re-runs.

## C. Pricing Catalog & Entitlement Rules

- `src/features/billing/catalog.ts` (`PRICING_CATALOG`, `EXTRACTION_CREDIT_COSTS`, `getPublicPricingCatalog`, `estimateExtractionCredits`, `formatIdr`):
  - **Free (`free`)**: `Rp0` / month, `50` credits/month, `1` concurrent job, max `10` pages per crawl.
  - **Pro (`pro`)**: `Rp49,000` / month, `1,000` credits/month, `2` concurrent jobs, max `30` pages per crawl.
  - **Max (`max`)**: `Rp129,000` / month, `3,000` credits/month, `4` concurrent jobs, max `50` pages per crawl.
  - **Extraction Credit Rules**:
    - Scrape HTML: `2` credits fixed.
    - Scrape Images: `3` credits fixed.
    - Generate DESIGN.md: `5` credits fixed (includes AI synthesis when configured; AI-only retries remain bounded to `DESIGN_ENRICHMENT_MAX_ATTEMPTS` without extra credit charge).
    - Crawl Website: reserves `1` credit × requested `maxPages`, settles `1` credit per unique `completed` row in `scrape_pages`, and returns unused reserved credits cleanly.

## D. Billing Schema & Migration

- Extended `src/db/schema/auth.ts`: added non-null `is_admin` boolean (`default(false)`) on `users`.
- Added `src/db/schema/billing.ts`: `billing_periods`, `credit_operations`, `credit_ledger_entries`, and `admin_audit_logs` with check constraints (`billing_periods_balances_check`, `credit_ledger_entries_conservation_check`, `credit_operations_bounds_check`), partial unique indexes (`billing_periods_active_user_unique`, `billing_periods_scheduled_user_unique`, `credit_operations_active_scrape_unique`), and `onDelete: "set null"` + `scrapeReference` on `credit_operations.scrapeId` so extraction deletion never destroys financial records.
- Added `src/db/schema/payments.ts`: `payment_orders` and `payment_events` with partial unique `payment_orders_active_checkout_unique` (`status IN ('creating_payment', 'pending')`), `payment_orders_user_idem_unique`, `payment_events_dedupe_key_unique`, and positive IDR amount/entitlement constraints.
- Generated `migrations/0003_brief_black_cat.sql` via `bun run db:generate` and appended idempotent Free-plan backfill statements (`INSERT INTO billing_periods ... ON CONFLICT DO NOTHING` and initial `allocation` `credit_ledger_entries` for existing users).
- Applied `bun run db:migrate` cleanly and verified `src/db/tests/billing-migration.integration.test.ts` (`0000 -> 0001 -> 0002 -> 0003` + repeated backfill idempotency on an isolated schema with Phase 08 users).
- Updated `src/config/env.server.ts` & `.env.example` with `MIDTRANS_ENVIRONMENT` (`sandbox` | `production`), `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY` (pair validation + rejection of `SB-Mid-*` keys in production), and `ADMIN_EMAILS`.

## E. Credit Allocation, Conservation & Extraction Integration

- `src/features/billing/services/periods.ts` & `src/lib/auth.server.ts`:
  - Implemented `addCalendarMonthsUtc` (UTC calendar-month anniversaries with Feb 28/29 month-end clamping and anchor-day preservation), `ensureUserBillingInitialized`, Better Auth `user.create.after` provisioning, lazy `reconcileUserBillingPeriodsInTx` under `users FOR UPDATE`, and batch `reconcileDueBillingPeriods`.
- `src/features/billing/services/ledger.ts` & `src/features/billing/services/ledger-queries.ts`:
  - Atomic `reserveScrapeCreditsInTx` with `Idempotency-Key` protection and overdraft rejection (`INSUFFICIENT_CREDITS`, HTTP 402).
  - Atomic `settleScrapeCreditsInTx` bound strictly to originating `billingPeriodId`, preventing expired-credit resurrection on late/expired-period settlement.
  - Integrated into `createScrapeJob` (`src/features/scrape/services/jobs/create.ts`), `retryScrapeJob` (`retry.ts`), `createScrapeJobUpdater` (`update.ts`, atomic inside `scrapeClaimPredicate` so stale lease-lost workers mutate zero credits), `claimScrapeJob` (`claim.ts` for `WORKER_INTERRUPTED`), and `deleteScrapeHistoryItem` (`read/history.ts` via `reconcileDeletedScrapeCreditsInTx`).
  - Added `PLAN_ENTITLEMENT_EXCEEDED` (HTTP 403) and structured rejection details on `src/lib/errors.ts` and `src/features/scrape/services/http/errors.ts`.

## F. Subscription Lifecycle

- `src/features/billing/services/subscriptions.ts`:
  - Pure `resolvePlanEligibility` and transactional `activatePaidOrderPeriodInTx`:
    - `Free -> Pro/Max` (`activation`): immediately supersedes Free period without unused carryover.
    - `Pro -> Max` (`upgrade`): immediately supersedes Pro at full `Rp129,000` with `3,000` fresh credits while preserving any in-flight `reserved` operations on the superseded Pro period until settled.
    - `Pro -> Pro` / `Max -> Max` (`renewal`) and `Max -> Pro` (`scheduled_downgrade`): schedules next monthly period starting at `activePeriod.periodEnd` with preserved `anchorDay`, preventing premature loss of paid credits and rejecting conflicting scheduled changes.
    - Handles expiration-during-checkout fallback: when a pending `renewal` or `scheduled_downgrade` settles after the prior paid period expired onto `Free`, it activates immediately instead of queuing next month.

## G. Midtrans Snap Checkout, Webhook & Reconciliation

- `src/features/payments/config.ts`, `types.ts`, `services/midtrans-api.ts`, `services/checkout.ts`, `services/events.ts`, `services/reconcile.ts`:
  - Server computes authoritative `amountIdr` and entitlement snapshots strictly from `PRICING_CATALOG` (ignoring client amounts).
  - Two-phase checkout (`creating_payment` -> Midtrans `POST /snap/v1/transactions` outside DB locks -> `pending`) prevents holding Postgres locks during HTTP calls, enforces `Idempotency-Key`, reuses/reopens matching pending checkouts, and rejects conflicting concurrent orders (`409 PENDING_CHECKOUT_EXISTS`).
  - Fails closed (`503 PAYMENT_UNAVAILABLE`) when Midtrans credentials are empty — zero fabricated tokens.
  - Webhook route (`src/routes/api/payments/midtrans/webhook.ts`) enforces constant-time SHA-512 signature check, raw `gross_amount` + currency matching, `payment_events` deduplication, fraud `challenge`/`deny` gates, out-of-order transition immunity, and reversal (`refund`/`chargeback`) flagging (`pending_review`) without negative credit balances.
  - Owner-scoped sync route (`src/routes/api/payments/orders/$orderId.sync.ts`) and worker maintenance sweep (`reconcilePendingPayments` + `reconcileDueBillingPeriods` hooked into `src/worker/worker-loop.ts` & `src/worker/runtime.ts`) recover crashed/pending checkouts without external queue services.
  - Scoped Snap CSP origins in `src/lib/security-headers.ts` (`paymentRouteSecurityPolicies`) & `src/start.ts` strictly to `/pricing` and `/account` only when Midtrans is configured, preserving sandbox CSP on extraction previews and all other routes.

## H. Pricing Page, Workspace UX & Account Billing

- Built public `/pricing` (`src/routes/pricing.tsx`, `src/features/billing/components/pricing-view.tsx`, `src/styles/billing.css`) using `DESIGN.md` tokens and semantic markup, displaying catalog plans, workflow credit costs, honest renewal/no-rollover/upgrade disclosures, sign-in return preservation (`/sign-in?next=%2Fpricing`), pending order resume/sync, and accurate unavailable notice when unconfigured.
- Integrated workspace entitlement bar, dynamic crawl credit estimator, and contextual rejection links (`402`/`403`/`409`) without clearing user inputs across `src/routes/scrape/index.tsx`, `workspace-view.tsx`, `workspace-form.tsx`, `workspace-credit-bar.tsx`, `detail-view.tsx`, and `routes/scrape/$id.tsx`.
- Integrated billing summary, UTC period window, scheduled period banner, reopenable pending payments with verified status check, and credit ledger history into `/account` (`src/routes/account.tsx`, `account-view.tsx`, `account-billing-section.tsx`).

## I. Protected Admin Authorization, Credit Adjustments & Console

- `src/features/admin/auth.server.ts`: authorizes admins strictly from `users.isAdmin` or verified-email `ADMIN_EMAILS` matches (`emailVerified === true`); rejects regular/unverified accounts with `403 FORBIDDEN` (`ForbiddenError`) and never auto-promotes first-registered users.
- `src/features/billing/services/admin-adjustments.ts`: applies bounded integer deltas with mandatory audit reason, negative/reserved balance protection, idempotency key, immutable `credit_ledger_entries` (`admin_adjustment`), and `admin_audit_logs`.
- Built role-gated `/admin` routes (`admin.tsx`, `admin/index.tsx`, `admin/users.tsx`, `admin/users.$userId.tsx`, `admin/payments.tsx`, `admin/jobs.tsx`), mutation APIs (`POST /api/admin/users/$userId/credits`, `POST /api/admin/payments/$orderId/reconcile`), and read-only jobs metadata inspection (`admin/jobs`, never exposing extracted HTML or artifacts).

## J. Alignment with `PROJECT.md`, `DESIGN.md` & `AGENTS.md`

- Followed `DESIGN.md` broadsheet tokens (`paper` `#ffffff`, `cream` `#fcfff7`, `ink` `#262626`, `rule` `#e5e5e5`, `mint` status pills only, Geist + restrained Fraunces italic, 1200px container, hard ink offset shadows) without gratuitous gradients, fake stats, or fake auto-renew/paid buttons.
- Zero `as any` / `as never` / `@ts-ignore` / `@ts-expect-error` type bypasses; every new/modified implementation & test file stays strictly below 400 lines (largest file: `payments.integration.test.ts` at 398 lines; largest route: `account.tsx` at 99 lines).

## K. Four-Mode & Full Gate Verification Results

Executed after the final code edit on 2026-12-21:

| Check | Command | Result |
| --- | --- | --- |
| Install | `bun install --frozen-lockfile` | Passed (271 installs, 454 packages, no changes) |
| Typecheck | `bun run typecheck` | Passed (`tsc --noEmit`, 0 errors) |
| Lint / Format | `bun run lint` | Passed (`biome check .` on 425 files, 0 errors) |
| Dead Code | `bun run knip` | Passed (0 unused exports, types, files, or deps) |
| Production Build | `bun run build` | Passed (`dist/client` + `dist/server`, zero import-protection errors) |
| Full Test Suite | `bun run test` | Passed (**103 files, 540 tests passed, 0 failed, 0 skipped**) |
| Client Secret Scan | `rg` across `dist/client` | Passed (0 occurrences of `MIDTRANS_SERVER_KEY`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `ADMIN_EMAILS`, `NINE_ROUTER_API_KEY`) |
| Production HTTP Smoke | `node --env-file-if-exists=.env` against `dist/server/server.js` on port `3187` | Passed (`/pricing` 200 `private, no-store` rendering Rp49,000 & Rp129,000; `/scrape` 200; `/account` 307 -> `/sign-in?next=%2Faccount`; `/admin` 307 -> `/sign-in?next=%2Fadmin`; `POST /api/payments/checkout` 401; `POST /api/payments/midtrans/webhook` 503 when unconfigured; `POST /api/admin/users/u1/credits` 401) |

- Updated 4 existing concurrency tests (`submit.integration.test.ts`, `queue.integration.test.ts`, `html/handler.integration.test.ts`, `design/handler.integration.test.ts`) to match the authoritative Free plan `concurrentJobs: 1` boundary while preserving Pro (`2`) and Max (`4`) coverage in `src/features/scrape/services/jobs/billing-integration.integration.test.ts`.
- All 4 extraction modes (`crawl`, `design`, `html`, `images`), history lifecycle, worker loop, Better Auth OAuth lifecycle, migrations, subscriptions, payments, UI components, and admin authorization suites ran and passed inside the 103-file `bun run test` run.

## L. Security & Integrity Verification

- Verified `admin.integration.test.ts`, `payments.integration.test.ts`, `periods-ledger.integration.test.ts`, `subscriptions.integration.test.ts`, and `billing-integration.integration.test.ts`:
  - Concurrent reservation race prevention (single winner under `users FOR UPDATE`), SQL ledger delta conservation per period, expired-period isolation, stale-worker lease fencing, active-job deletion cleanup, forged/invalid SHA-512 webhook rejection (`401`), gross amount/currency mismatch flagging, fraud challenge/deny protection, chargeback non-negative protection, cross-tenant payment sync denial (`404`), and non-admin/unverified `ADMIN_EMAILS` denial (`403`).

## M. Unconfigured Live Integrations & Deferred Checks

- **Live Midtrans Snap popup & webhook delivery:** DEFERRED (`MIDTRANS_SERVER_KEY` and `MIDTRANS_CLIENT_KEY` are empty in `.env`; checkout fails closed with HTTP `503`). Verified against controlled provider HTTP doubles.
- **Live Google OAuth login, 9Router AI synthesis, Cloudflare Browser Run & R2:** DEFERRED (credentials unset in `.env`, unchanged from prior phases).
- **Browser visual UI QA / screenshots:** Not executed (prohibited without explicit task permission).

## N. Recommended User Setup Actions (Production / Sandbox Activation)

1. Obtain Sandbox Server Key (`SB-Mid-server-...`) and Client Key (`SB-Mid-client-...`) from the Midtrans Dashboard and set `MIDTRANS_ENVIRONMENT=sandbox`, `MIDTRANS_SERVER_KEY`, and `MIDTRANS_CLIENT_KEY` in `.env` (switching to `production` with `Mid-server-...` / `Mid-client-...` keys when going live).
2. Configure the Midtrans Payment Notification URL to point to `https://<your-domain>/api/payments/midtrans/webhook`.
3. Configure `ADMIN_EMAILS` with verified administrator email addresses. (Superseded by FIX-11: `users.is_admin` no longer grants access.)
4. Start both processes (`bun run dev:all` locally or web + `bun run worker` in production) and perform an end-to-end Midtrans Sandbox checkout test.

## O. Commit Sequence & Remote Push

Atomic commits created on `main` (pre-existing unstaged user edit in `docs/prompts/p5.md` preserved):

1. `37f8c2914573b83d20f6f89a7f4573314b7fdb22849c2074` — `feat(billing): add pricing catalog and billing persistence`
2. `5e17a1b16c9d49b3e526626f9a75f0b19e14bc56` — `feat(credits): implement monthly allocations and credit ledger`
3. `35dd095404cb6a770ae5858a633cf2db3b7304a8` — `feat(scrape): enforce plan entitlements and credit settlement`
4. `ecf3c176ff11d99718c459a5d7323ec6b7ce3c7b` — `feat(subscription): implement monthly entitlement lifecycle`
5. `726e39dc317fe9dfe20ddcefc8ce2ecba37692ad` — `feat(payments): integrate checkout and verified payment notifications`
6. `e616216bcd70b438121454fe6913ba218d7d2736` — `feat(pricing): add pricing and workspace credit experience`
7. `91533aa2473c69db1b418dcc6b9e34676ad3ca1e` — `feat(account): integrate billing and usage history`
8. `595ec7b7f2ed9398cd58eb489a861081817eb1b5` — `feat(admin): add protected administration and credit adjustments`
9. `b86b02898b0100a565c7f9c4fbca551db3351b0d` — `chore(billing): tighten internal exports for knip`
10. Followed by `docs(billing): document Phase 09 implementation and verification` and `git push origin main`.
