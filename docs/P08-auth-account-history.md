# Phase 08 — Authentication, Account & History Completion

Date: 2026-12-21

## A. Final Status

**COMPLETE (LOCAL).** Authentication, Google OAuth wiring, single-lookup session resolution, route guards, `/sign-in` and `/account` interfaces, top-bar account navigation, extraction workflow session integration, and history/deletion completion are implemented and verified locally. Live Google OAuth login is **DEFERRED** because `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are unset in `.env`.

## B. Existing Implementations Preserved

- `src/config/env.server.ts`: `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, and pair validation for `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`.
- `src/db/schema/auth.ts`: Better Auth Drizzle tables (`users`, `sessions`, `accounts`, `verifications`) with no billing, admin, credit, or extra provider columns added.
- `src/routes/api/auth/$.ts`: mounted Better Auth handler at `/api/auth/$`.
- `src/features/scrape/services/jobs/`: PostgreSQL `SKIP LOCKED` job queue, 60 s leases, heartbeat renewal, `scrapeClaimPredicate` fencing, idempotency, rate limits, active-job limits, and retry policy.
- `src/features/scrape/services/read/` & `src/features/scrape/services/artifacts/`: owner-scoped detail, crawl page reads, preview/artifact HTTP endpoints, soft-delete transaction, and durable `scrape_artifact_deletions` outbox.
- `src/features/scrape/services/server/production-registry.ts`: all four extraction mode handlers (`crawl`, `design`, `html`, `images`).

## C. Authentication and Google OAuth Integration

- Extended `src/lib/auth.server.ts`:
  - Added `isGoogleAuthEnabled(env)` to expose only a boolean availability indicator (`{ googleEnabled }`) to the client without leaking credentials or raw environment values.
  - Explicitly set `emailAndPassword: { enabled: false }` (Google OAuth remains the only authentication provider).
  - Configured `onAPIError: { errorURL: "${env.BETTER_AUTH_URL}/sign-in" }` so callback/state errors land on `/sign-in?error=...` instead of Better Auth's raw HTML error page.
  - Set `advanced.disableOriginCheck: false` so Better Auth's origin and `callbackURL` validation stay active in every environment, including test runs.
- Added `src/features/auth/client.ts` (`createAuthClient()` from `better-auth/react`) with duplicate-safe `signInWithGoogle` and `signOutAccount` helpers and sanitized error mapping.
- Verified Google OAuth callback path from installed Better Auth 1.7.31 (`/api/auth/callback/:id`):
  - Callback path: `/api/auth/callback/google`
  - Local origin callback URI: `http://localhost:3000/api/auth/callback/google` (derived from `BETTER_AUTH_URL`).

## D. Session Resolution and Route Protection

- Extended `src/features/auth/session.server.ts`:
  - Added `WeakMap<Headers, Promise<SessionIdentity | null>>` caching (`resolveSessionCached`) so root `beforeLoad`, route loaders, and request guards share one Better Auth session lookup per request while preserving `{ id, email }` minimal identity projection.
  - Added `readAccountSummary(db, userId)` for narrow account-page projection (`email`, `emailVerified`, `provider`, `createdAt`) without exposing tokens or expanding `SessionIdentity`.
- Added client-safe server functions in `src/features/auth/session-fn.ts` (`getAuthSession`, `getAuthProviderStatus`, `loadAccountSummary`) using dynamic imports inside handlers so no server secrets, `auth.server`, or database modules enter client bundles.
- Updated `src/routes/__root.tsx` to resolve `session` once in `beforeLoad` and pass it into `SiteHeader`.
- Hardened `src/features/auth/guards.ts` (`sanitizeNextPath`, `resolvePostAuthDestination`, `buildSignInSearch`) to block external URLs, protocol-relative URLs, encoded `/%2f` or `/%5c` traversals, control characters, and `/sign-in` or `/api/auth` redirect loops.
- Updated `src/start.ts`, `src/lib/security-headers.ts`, and `src/routes/api/auth/$.ts` to default non-asset responses to `Cache-Control: private, no-store` so authenticated HTML, `/api/auth/*`, and `/_serverFn/*` payloads are never shared through public caches.

## E. Account Interface and Navigation

- Added `/sign-in` (`src/routes/sign-in.tsx`, `src/features/auth/components/sign-in-view.tsx`):
  - Redirects already-signed-in users to the sanitized destination (`resolvePostAuthDestination`).
  - Displays the Google sign-in action with loading state and duplicate-click guard when configured, or an honest provider-unavailable notice when credentials are absent, plus a return link to `/scrape`.
- Added `/account` (`src/routes/account.tsx`, `src/features/auth/components/account-view.tsx`):
  - Guarded in `beforeLoad` via `resolveAuthGuard` (`preload: false`, `gcTime: 0`, `staleTime: 0`) and verified server-side in `loadAccountSummary`.
  - Shows authenticated email, verified Google provider status, member-since date, links to `/scrape/history` and `/scrape`, and sign-out with loading/error handling and `router.clearCache()` + `router.invalidate()`.
- Updated `src/components/shell/site-header.tsx` and added `src/components/shell/account-menu.tsx`:
  - Signed-out top navigation shows `Workspace` and `Sign in` (preserving safe `?next=`).
  - Signed-in top navigation adds `History` and an accessible `AccountMenu` (authenticated email, `/account`, `/scrape/history`, `Sign out`, `Escape` focus restoration, outside-click dismissal, narrow-screen responsive layout).
- Styled auth, account, menu, and route pending/error states in `src/styles/auth.css` using existing `DESIGN.md` tokens (`paper`, `cream`, `ink`, `lime`, Geist, restrained Fraunces italic, Phosphor icons).

## F. History and Deletion Completion

- Fixed clamped pagination mismatch in `src/features/scrape/services/server/loaders.ts`: `loadScrapeHistory` now returns `search: { ...search, page: result.page }` so out-of-range page numbers reconcile accurately in `HistoryView`.
- Updated `src/features/scrape/services/read/history-delete.ts`, `src/features/scrape/services/server/mutations.ts`, and `src/features/scrape/components/history/history-view.tsx`:
  - `prepareHistorySelection`, `deleteScrapeItem`, and `deleteScrapeItems` return typed `unauthenticated` outcomes instead of opaque RPC errors when sessions expire.
  - `deleteScrapeHistoryEntryWithCleanup` and `deleteScrapeHistoryItemsWithCleanup` report `cleanupPending` from `processArtifactDeletions` so UI feedback never claims physical artifact removal when outbox deletion fails and remains pending retry.
  - Fixed single-item deletion in `HistoryView` to inspect the `deleted` boolean and reconcile selected IDs.
- Polished `src/features/scrape/components/history/history-row.tsx`, `history-filters.tsx`, `history-list.tsx`, and `delete-dialog.tsx`:
  - `HistoryRow` uses TanStack Router `<Link to="/scrape/$id">` and shared `scrapeModeLabel(mode)` labels.
  - `HistoryList` exposes a `Clear filters` action in the filtered-empty state and `aria-busy` navigation status.
  - `DeleteDialog` identifies the target domain/title for single deletions, moves focus to the cancel button on open, and restores focus on close.
- Updated `src/routes/scrape/history.tsx` and `src/routes/scrape/$id.tsx` with `PageContainer`, `preload: false`, `gcTime: 0`, `staleTime: 0`, `pendingComponent`, `errorComponent`, and `nextPath`-preserving `SignInNotice`.
- Integrated expired-session (`401 UNAUTHENTICATED`) detection and polling stop across `WorkspaceForm`, `useScrapeStatus`, `DetailView`, `result-client.ts`, `HtmlResultView`, `DesignResultView`, `CrawlPageExplorer`, and `CrawlResultView`.

## G. Ownership and Security Verification

- Verified `src/features/auth/session.test.ts` and `src/features/auth/oauth-flow.integration.test.ts`:
  - Per-request `Headers` session cache deduplication.
  - Rejection of untrusted `callbackURL` (`403`) even during Vitest runs (`disableOriginCheck: false`).
  - Controlled Google OAuth callback double: first-time user creation, returning-user reuse, error callback redirection, `onAPIError` redirect on missing state, expired session rejection, deleted/revoked session rejection, sign-out session invalidation, and zero token exposure in `readAccountSummary`.
- Verified `src/features/scrape/services/read/history-lifecycle.integration.test.ts`:
  - Owner-scoped history and mode filtering across `crawl`, `design`, `html`, and `images`, plus clamped pagination.
  - Repeated idempotent deletion, outbox failure and recovery via `processArtifactDeletions`, and active-worker lease-loss fencing after soft-delete.
  - Unauthenticated (`401`), cross-tenant (`404`), and deleted-record (`404`) denial across preview HTTP, artifact HTTP, detail, retry, enrichment retry, and crawl page/export reads.
- Verified `dist/client` contains zero references to `GOOGLE_CLIENT_SECRET`, `DATABASE_URL`, `NINE_ROUTER_API_KEY`, `R2_SECRET_ACCESS_KEY`, `ARTIFACT_CAPABILITY_SECRET`, `auth.server`, `env.server`, `pgTable`, or `drizzle-orm`.

## H. Four-Mode Regression and Phase Gates

Executed after the final edit on 2026-12-21:

| Check | Command | Result |
| --- | --- | --- |
| Install | `bun install --frozen-lockfile` | Passed (271 installs, 454 packages, no changes) |
| Typecheck | `bun run typecheck` | Passed (`tsc --noEmit`) |
| Lint/format | `bun run lint` | Passed (373 files checked, 0 errors) |
| Dead code | `bun run knip` | Passed (0 unused exports, files, or deps) |
| Full test suite | `bun run test` | Passed (**93 files, 509 tests**) |
| Production build | `bun run build` | Passed (client + SSR builds) |
| Production HTTP smoke | `node --env-file-if-exists=.env` against `dist/server/server.js` | Passed (`/api/health` 200, `/` 200 `private, no-store`, `/sign-in` 200 showing unavailable state, `/account` 307 -> `/sign-in?next=%2Faccount`, `/scrape` 200, `/scrape/history` 200, `/api/auth/get-session` 200, `POST /api/scrape` 401) |

All modified and newly created TypeScript/TSX files remain under the 400-line ceiling (largest changed TS file: `src/config/copy.ts` at 374 lines; largest new test file: `history-lifecycle.integration.test.ts` at 345 lines).

## I. Live Integration Status and Deferred Checks

- **Authentication implementation complete:** YES.
- **Local authentication verification passed:** YES (all unit, integration, UI, and controlled OAuth boundary double tests pass).
- **Google OAuth provider configured:** NO (`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are empty in `.env`).
- **Live Google sign-in verified:** DEFERRED (no Google OAuth credentials configured in this environment).
- **Browser UI QA / screenshot testing:** Not executed (not authorized).
- **Cloudflare Browser Run, R2, and 9Router live checks:** Unchanged from prior phases (deferred until credentials exist).

## J. Required User Actions

To enable and verify live Google OAuth sign-in locally:

1. In Google Cloud Console, create an OAuth 2.0 Client ID (Web application).
2. Add Authorized JavaScript origin: `http://localhost:3000`.
3. Add Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`.
4. Populate `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.
5. Restart the app (`bun run dev` or `bun run start`), verify `/sign-in` presents the Google sign-in button, and complete an interactive Google login in your browser.

## K. Commit and Confirmed Remote SHA

Atomic commits created on `main` (pre-existing user changes in `docs/prompts/p3.md` and `docs/prompts/p4.md` were preserved unstaged):

- `75319d84952f82b3b83d20f6f892cf913e66abd9` — `feat(auth): complete Google authentication and session integration`
- `571d5f2ed826451f2c45396be5a4078804a49043` — `feat(account): add authenticated account navigation and information`
- `bd2608b3f91677c08e02dcad9dca0f75ef0e8ff6` — `fix(history): complete authenticated history and deletion interactions`
- `8e3931e0b10279e5d79a9700d1fdeba85116d7c1` — `test(auth): cover authentication and ownership regressions`

This report is added in the subsequent `docs(auth): document Phase 08 implementation and verification` commit and pushed to `origin/main` (confirmed local and remote SHA reported in handoff).

## L. Phase 09 Readiness and Pending Product Decisions

Phase 08 local deliverables are complete and verified. Phase 09 (Monetization & Administration) has not been started and remains gated on explicit product decisions regarding pricing, quotas/credits, Midtrans payment workflows, administrative tooling, and deployment/storage infrastructure targets.
