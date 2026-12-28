# FIX-04 — Better Auth Audit, Authentication Architecture & Protected Routes

Date: 2026-12-28

## A. Implementation status

**PARTIAL** — All code changes, route-boundary protection, server-side session centralization, guest-workspace cleanup, unit/integration tests, production build, and local SSR/API/database verification are complete and passing. Live interactive Google OAuth completion (browser consent, Google callback return, live Better Auth session creation, and live sign-out in the browser) remains **NOT VERIFIED** because it requires interactive user authentication and confirmation that the Google Cloud Console OAuth client allows `http://localhost:3001/api/auth/callback/google`.

UI-21.1 (Authentication Gate & Guest State Polish) was cancelled and not implemented.

## B. Direct answer: Is Crawlsel actually using Better Auth?

**Yes.** Crawlsel uses Better Auth (`1.7.31`) as its sole, authoritative authentication system. **No independent custom authentication system was discovered.**

| Area | Actual implementation |
| --- | --- |
| Installed version | `better-auth@1.7.31`, `@better-auth/drizzle-adapter@1.7.31` (`package.json`, `bun.lock`) |
| Server configuration | `src/lib/auth.server.ts` (`createAuthOptions`, `createAuth`, `getAuth`) using `betterAuth()` and `tanstackStartCookies()` |
| Client configuration | `src/features/auth/client.ts` (`createAuthClient()` from `better-auth/react`) calling `authClient.signIn.social({ provider: "google", ... })` and `authClient.signOut()` |
| Auth HTTP endpoint | `src/routes/api/auth/$.ts` mounting `getAuth().handler(request)` for `GET` and `POST` with `Cache-Control: private, no-store` |
| Database adapter | `drizzleAdapter(db, { provider: "pg", schema: { user: users, session: sessions, account: accounts, verification: verifications } })` mapped to `src/db/schema/auth.ts` |
| Google OAuth integration | `socialProviders.google` enabled conditionally when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; `emailAndPassword: { enabled: false }` |
| Session validation | `src/features/auth/session.server.ts` calls `getAuth().api.getSession({ headers })` with per-request `WeakMap<Headers, Promise<SessionIdentity | null>>` deduplication; `src/features/auth/request.server.ts` provides `getRequestSession()` and `requireRequestUser()` |
| Custom auth mechanisms | None found. No custom session cookies, custom JWT auth, password auth, duplicate auth context, localStorage tokens, or dev/mock auth bypass exist. (`localStorage` is used only for sidebar rail collapse preference; `sessionStorage` is used only for remembered extraction mode.) |

## C. Confirmed root cause

Unauthenticated visitors could enter `/scrape`, `/scrape/history`, and `/scrape/<id>` with the full workspace sidebar and header rendered because of a **product access-flow defect and parent-route authentication enforcement defect** (not unauthorized private data exposure):

- **Affected route:** `src/routes/_app.tsx` (`createFileRoute("/_app")`), which wraps `/scrape`, `/scrape/history`, `/scrape/$id`, and `/account`.
- **Affected functions/components:**
  - `src/routes/_app.tsx` had **no `beforeLoad` authentication guard** and set `staleTime: 60_000`.
  - `src/routes/_app.scrape.index.tsx` had no `beforeLoad` guard and passed `authenticated={session !== null}` into `WorkspaceView` -> `WorkspaceForm`, rendering `"Sign in to start an extraction."` inside the workspace.
  - `src/routes/_app.scrape.history.tsx` and `src/routes/_app.scrape.$id.tsx` had no `beforeLoad` guards and rendered `AppShell` around `<SignInNotice />` (including a `"Return to workspace"` link) when their server loaders returned `{ kind: "unauthenticated" }`.
  - `src/components/shell/app-sidebar.tsx` rendered a guest Sign in footer branch (`!session`).
  - `src/features/auth/hooks/use-sign-out-action.ts` exempted `/scrape` from post-sign-out navigation and called `router.invalidate()` before navigating to `/`.
- **Before evidence (unauthenticated requests to `http://localhost:3001`):**
  - `GET /scrape` -> `200`, `app-sidebar-panel` rendered, `"Sign in to start an extraction."` rendered.
  - `GET /scrape/history` -> `200`, `app-sidebar-panel` rendered, `"Sign in to start an extraction."` and `"Return to workspace"` rendered.
  - `GET /scrape/test-id` -> `200`, `app-sidebar-panel` rendered, `"Sign in to start an extraction."` and `"Return to workspace"` rendered.
  - `GET /account` -> `307 Location: /sign-in?next=%2Faccount` (already guarded at child level only).
  - `GET /admin` (and `/admin/*`) -> `307 Location: /sign-in?next=%2Fadmin...`.
  - All protected `/api/scrape/*`, `/api/payments/checkout`, `/api/payments/orders/*/sync`, and `/api/admin/*` endpoints already returned `401 UNAUTHENTICATED`.
- **Classification:** Product access-flow defect and parent-route guard gap (plus minor cross-domain helper coupling and sign-out redirect bug). **No unauthorized private data access vulnerability was confirmed** because server functions, API routes, and Drizzle queries already enforced session verification and `userId` ownership.
- **Corrected behavior:** `src/routes/_app.tsx` validates `context.session` in `beforeLoad` (with `staleTime: 0`, `gcTime: 0`, `preload: false`), redirects unauthenticated visitors with HTTP `307` to `/sign-in?next=<safePath>` before any loader runs or `AppShell` renders, narrows `context.session` to non-null `SessionIdentity` for all child routes, and handles mid-flight session revocation in route loaders via `redirect()`.

## D. Authentication architecture before and after

### Before

```
Google OAuth initiation -> /api/auth/sign-in/social -> Google -> /api/auth/callback/google
  -> Better Auth session row + signed HttpOnly cookie
  -> __root beforeLoad -> getAuthSession() -> context.session
       ├── _app (NO beforeLoad guard, staleTime: 60_000)
       │     ├── /scrape          -> rendered AppShell + WorkspaceForm guest gate (HTTP 200)
       │     ├── /scrape/history  -> rendered AppShell + SignInNotice (HTTP 200)
       │     ├── /scrape/$id      -> rendered AppShell + SignInNotice (HTTP 200)
       │     └── /account         -> child beforeLoad redirected to /sign-in?next=%2Faccount (dropped ?order=)
       └── Protected APIs         -> imported requireRequestUser from scrape/services/server/session -> 401
```

### After

```
Google OAuth initiation -> /api/auth/sign-in/social -> Google -> /api/auth/callback/google
  -> Better Auth session row + signed HttpOnly cookie (cookieCache disabled -> DB-authoritative)
  -> __root beforeLoad -> getAuthSession() -> getRequestSession() (per-request WeakMap cache)
       ├── _public/*, /sign-in    -> public routes; /sign-in redirects authenticated users safely
       ├── _app (beforeLoad guard, staleTime: 0, gcTime: 0, preload: false)
       │     ├── unauthenticated  -> HTTP 307 /sign-in?next=<sanitizedPath+search> (zero shell HTML)
       │     └── authenticated    -> narrowed SessionIdentity passed to AppShell/AppSidebar
       │           ├── /scrape, /scrape/history, /scrape/$id, /account
       │           └── mid-flight loader unauthenticated -> HTTP 307 /sign-in?next=<sanitizedPath+search>
       ├── /admin (beforeLoad auth + loadAdminAccess) -> 307 or AdminForbiddenView
       └── Protected APIs & server fns -> ~/features/auth/request.server (401/403 + ownership scope)
```

Responsibilities managed by **Better Auth**: OAuth initiation/callback, state & PKCE (`S256`), trusted origin & CSRF checks, user/account/session/verification persistence, cookie signing & attributes, expiration & sliding refresh, and server-side sign-out revocation.

Responsibilities managed by **Crawlsel**: parent route guard & safe `next` validation (`guards.ts`), per-request `Headers` promise cache (`session.server.ts`), request-scoped helper (`request.server.ts`), `isAdmin` / `ADMIN_EMAILS` authorization (`admin/auth.server.ts`), resource ownership (`userId` predicates in reads/mutations/artifacts), credit/billing initialization hook, and expired-session UI recovery (`401 UNAUTHENTICATED`).

## E. External source-code research

Installed package source code matching `bun.lock` was inspected directly in `node_modules`, with upstream release tag commit SHAs confirmed via `git ls-remote`:

| Repository | Version/commit | License | Source file | Function | Pattern studied | Adaptation |
| --- | --- | --- | --- | --- | --- | --- |
| `https://github.com/better-auth/better-auth` | `1.7.31` (`4428f08025f4183537a6c29fc924d994a9f974a1`) | MIT | `node_modules/better-auth/dist/integrations/tanstack-start.mjs` | `tanstackStartCookies` | Bridges `set-cookie` headers from Better Auth `after` hook into `@tanstack/react-start/server` `setCookie()` | Confirmed Crawlsel registers `tanstackStartCookies()` as the sole/last plugin in `src/lib/auth.server.ts` |
| `https://github.com/better-auth/better-auth` | `1.7.31` (`4428f08025f4183537a6c29fc924d994a9f974a1`) | MIT | `node_modules/better-auth/dist/cookies/index.mjs` | `createCookieGetter`, `getCookies`, `setCookieCache` | Secure prefix from `baseURL` protocol, `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, optional cookie cache | Kept `cookieCache` disabled so every `getSession()` verifies the DB row; preserved matching cookie attributes |
| `https://github.com/better-auth/better-auth` | `1.7.31` (`4428f08025f4183537a6c29fc924d994a9f974a1`) | MIT | `node_modules/better-auth/dist/api/routes/session.mjs`, `sign-out.mjs` | `getSession`, `signOut` | DB lookup, expiry deletion (`expiresAt < new Date()`), sliding refresh via `updateAge`, DB session deletion & cookie clearing on sign-out | Relied directly on Better Auth `getSession` and `signOut`; ensured sign-out navigates with `replace: true` and clears router cache |
| `https://github.com/better-auth/better-auth` | `1.7.31` (`4428f08025f4183537a6c29fc924d994a9f974a1`) | MIT | `node_modules/better-auth/dist/oauth2/state.mjs`, `callback.mjs`, `api/routes/callback.mjs` | `generateState`, `parseState`, `exchangeOAuthCallback`, `callbackOAuth` | PKCE `codeVerifier`, 10-min state TTL, `onAPIError.errorURL` redirect on missing/invalid state, `callbackURL` redirect after cookie write | Preserved `onAPIError.errorURL` and verified encoded query intent survives callback |
| `https://github.com/better-auth/better-auth` | `1.7.31` (`4428f08025f4183537a6c29fc924d994a9f974a1`) | MIT | `node_modules/better-auth/dist/api/middlewares/origin-check.mjs`, `auth/trusted-origins.mjs` | `originCheckMiddleware`, `validateOrigin`, `isSafeRelativeURL` | Validates `Origin`/CSRF and rejects external or encoded-separator paths in `callbackURL` | Kept `disableOriginCheck: false` and `trustedOrigins: [env.BETTER_AUTH_URL]`; mirrored decoded-path validation in `guards.ts` |
| `https://github.com/better-auth/better-auth` (`@better-auth/drizzle-adapter`) | `1.7.31` (`4428f08025f4183537a6c29fc924d994a9f974a1`) | MIT | `node_modules/@better-auth/drizzle-adapter/dist/index.mjs`, `schema-check-DhNauvWO.mjs` | `drizzleAdapter`, `findDrizzleSchemaProblems`, `toDriverDate`, `fromDriverDate` | Maps singular model keys (`user`/`session`/`account`/`verification`) to explicit Drizzle tables; `transaction` defaults to `false` | Retained existing schema mapping and default `transaction: false` so `databaseHooks.user.create.after` billing init cannot nest/deadlock |
| `https://github.com/TanStack/router` (`@tanstack/react-router` / `@tanstack/react-start`) | `1.171.0` (`848e98097a49a4789c30255ca94983df4efc1208`) / `1.170.1` (`cfb3f5702dd7c061d5f5986970789ce5ce58200`) | MIT | `node_modules/@tanstack/router-core/dist/esm/load-server.js`, `redirect.js` | `contextualize`, `createLoaderTask`, `redirect` | `beforeLoad` runs sequentially from root to child and aborts before `createLoaderTask` runs when a `redirect()` is thrown; `loader` also materializes `redirect()` | Placed auth guard in `_app.tsx` `beforeLoad` and kept `redirect()` fallback in `_app` loaders on mid-flight session loss |
| `https://github.com/drizzle-team/drizzle-orm` | `0.45.4` (`eab8bedbb65d5429c54e612ddbd88aa23091d398`) | Apache-2.0 | `node_modules/drizzle-orm/pg-core/columns/timestamp.js` | `PgTimestamp.mapFromDriverValue`, `PgTimestamp.mapToDriverValue` | Writes UTC ISO string, reads `timestamp without time zone` by appending `"+0000"` | Root-caused the timezone discrepancy observed in `src/db/schema/auth.ts` (documented in Section M) |

## F. Route protection inventory

| Actual route | Previous access behavior | New access behavior | Protection mechanism | Verification |
| --- | --- | --- | --- | --- |
| `/` (`_public.index.tsx`) | Public (`200`) | Public (`200`) | Under `_public` | Dev & prod SSR `200`, no sidebar |
| `/pricing` (`_public.pricing.tsx`) | Public (`200`) | Public (`200`) | Under `_public` | Dev & prod SSR `200`, no sidebar |
| `/inspiration` (`_public.inspiration.index.tsx`) | Public (`200`) | Public (`200`) | Under `_public` (no workspace shell) | Dev & prod SSR `200`, no sidebar |
| `/inspiration/$slug` (`_public.inspiration.$slug.tsx`) | Public (`200`) | Public (`200`) | Under `_public` (no workspace shell) | Code audit (same `_public` layout) |
| `/sign-in` (`sign-in.tsx`) | Public when signed out; redirected when signed in | Public when signed out (`200`); redirects signed-in users to safe `next` or `/scrape` (`307`) | `beforeLoad` + `validateSearch` (`buildSignInSearch`, `resolvePostAuthDestination`) | Dev & prod guest `200`; isolated auth `307` |
| `/scrape` (`_app.scrape.index.tsx`) | Guest rendered workspace sidebar + `"Sign in to start an extraction."` (`200`) | Guest redirected (`307`) to `/sign-in?next=%2Fscrape...`; authenticated renders workspace (`200`) | Parent `_app.tsx` `beforeLoad` (`staleTime: 0`) | Dev, prod & isolated auth verified |
| `/scrape/history` (`_app.scrape.history.tsx`) | Guest rendered workspace sidebar + `SignInNotice` (`200`) | Guest redirected (`307`) to `/sign-in?next=%2Fscrape%2Fhistory...`; authenticated renders owner history (`200`) | Parent `_app.tsx` `beforeLoad` + loader `unauthenticated` redirect | Dev, prod & isolated auth verified |
| `/scrape/$id` (`_app.scrape.$id.tsx`) | Guest rendered workspace sidebar + `SignInNotice` (`200`) | Guest redirected (`307`) to `/sign-in?next=%2Fscrape%2F$id...`; authenticated renders own (`200`) or `ExtractionNotFound` for foreign (`200`) | Parent `_app.tsx` `beforeLoad` + loader `unauthenticated` redirect + `readScrapeDetail` owner scope | Dev, prod & isolated auth verified |
| `/account` (`_app.account.tsx`) | Child `beforeLoad` redirected to `/sign-in?next=%2Faccount` (dropped `?order=`) | Parent `_app.tsx` redirects with query preserved (`/sign-in?next=%2Faccount%3Forder%3D...`); authenticated renders account (`200`) | Parent `_app.tsx` `beforeLoad` + loader `unauthenticated` redirect | Dev, prod & isolated auth verified |
| `/admin`, `/admin/users`, `/admin/users/$userId`, `/admin/payments`, `/admin/jobs` | Guest redirected (`307`), fallback dropped `searchStr` | Guest redirected (`307`) with `searchStr` preserved; non-admin sees `AdminForbiddenView` | `admin.tsx` `beforeLoad` + `resolveAuthGuard` + `loadAdminAccess` | Dev, prod & isolated auth verified |

## G. Server function and API authorization inventory

| Endpoint / function | Authentication required | Ownership / role required | Enforcement mechanism | Verification |
| --- | --- | --- | --- | --- |
| `GET /api/health` | No (public) | None | DB `select 1` readiness only | Prod server health check `200` |
| `GET|POST /api/auth/$` | Public auth entrypoint | Better Auth origin/CSRF/state | `getAuth().handler(request)`, `private, no-store` | Live `/api/auth/sign-in/social`, `/api/auth/get-session`, `/api/auth/sign-out` |
| `POST /api/payments/midtrans/webhook` | No (provider webhook) | Midtrans SHA-512 signature | Constant-time `verifyMidtransSignature` | Live invalid signature -> `401`; `payments.integration.test.ts` |
| `POST /api/scrape` | Yes (`401`) | Session `user.id` owner | `requireRequestUser()` | Dev & prod `401` |
| `GET /api/scrape/$id` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `readScrapeDetail` | Dev/prod `401`; isolated auth own `200`, foreign `400` |
| `POST /api/scrape/$id/retry` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `retryScrapeJob` | Dev `401`; isolated auth foreign `400` |
| `POST /api/scrape/$id/enrich` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `claimEnrichmentRetry` | Dev `401`; isolated auth foreign `400` |
| `GET /api/scrape/$id/preview` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `handlePreviewRequest` | Dev/prod `401`; isolated auth foreign `404`; `preview-http.integration.test.ts` |
| `GET /api/scrape/$id/artifact/$artifactId` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `handleArtifactRequest` | Dev/prod `401`; `artifact-http.integration.test.ts` |
| `GET /api/scrape/$id/pages` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `readCrawlPages` | Dev/prod `401`; isolated auth foreign `404` |
| `GET /api/scrape/$id/page/$pageId` | Yes (`401`) | Owner (`scrapes.userId`) | `requireRequestUser()` + `readCrawlPage` | Dev/prod `401`; `history-lifecycle.integration.test.ts` |
| `POST /api/payments/checkout` | Yes (`401`) | Session `user.id` | `requireRequestUser()` | Dev/prod `401`; `payments.integration.test.ts` |
| `POST /api/payments/orders/$orderId/sync` | Yes (`401`) | Owner (`paymentOrders.userId`) | `requireRequestUser()` + `syncPaymentOrderStatus` | Dev/prod `401`; `payments.integration.test.ts` |
| `POST /api/admin/users/$userId/credits` | Yes (`401`) | Admin (`403`) | `requireRequestUser()` + `requireAdminUser()` | Dev/prod `401`; isolated non-admin `403`; `admin.integration.test.ts` |
| `POST /api/admin/payments/$orderId/reconcile` | Yes (`401`) | Admin (`403`) | `requireRequestUser()` + `requireAdminUser()` | Dev `401`; `admin.integration.test.ts` |
| `getAuthSession`, `getAuthProviderStatus`, `loadWorkspaceModes`, `loadPricingPageData`, `loadWorkspaceBillingSnapshot` | No / optional | Scopes `billing` to session if present | `getRequestSession()` (no private data when null) | Code audit + SSR smoke |
| `loadAccountSummary`, `loadAccountBillingData`, `loadRecentExtractions` | Session checked | Owner (`session.id`) | `getRequestSession()` / `requireRequestUser()` | Code audit + isolated auth SSR |
| `loadScrapeDetail`, `loadScrapeHistory`, `prepareHistorySelection`, `deleteScrapeItem`, `deleteScrapeItems` | Yes (typed `unauthenticated`) | Owner (`user.id`) | `requireRequestUser()` + owner SQL predicates | `history-lifecycle.integration.test.ts` + isolated auth SSR |
| `loadAdminAccess` | Session checked | Admin boolean | `getRequestSession()` + `isAdminIdentity()` | `admin.integration.test.ts` + isolated auth SSR |
| `loadAdminOverview`, `loadAdminUsers`, `loadAdminUserDetail`, `loadAdminPayments`, `loadAdminJobs` | Yes (`401`) | Admin (`403`) | `requireRequestAdmin()` | `admin.integration.test.ts` |

## H. Redundant authentication audit

| Component / module | Responsibility | Retained / removed | Reason |
| --- | --- | --- | --- |
| `src/lib/auth.server.ts` | Official Better Auth initialization & Google OAuth config | Retained | Authoritative Better Auth instance |
| `src/features/auth/client.ts` | Official `createAuthClient()` wrapper | Retained | Single client auth entry point |
| `src/features/auth/session.server.ts` | Pure `Headers`-based Better Auth `getSession` + `WeakMap` cache | Retained | Shared server session verification |
| `src/features/auth/request.server.ts` | `getRequestSession()` & `requireRequestUser()` | Added (centralized) | Eliminates cross-domain imports from `scrape/` in `payments/` and `admin/` |
| `src/features/scrape/services/server/session.ts` | 11-line wrapper re-calling `requireUser(getRequestHeaders())` | Removed | Superseded by `src/features/auth/request.server.ts` |
| `src/features/auth/guards.ts` | Safe `next` sanitization and auth redirect builder | Retained & hardened | Blocks percent-encoded auth paths (`/%73ign-in`, `/%61pi/auth/...`) and traversal |
| `src/features/admin/auth.server.ts` | Admin authorization derived from verified Better Auth session | Retained & simplified | Reuses `requireRequestUser()` |
| `src/features/scrape/services/artifacts/capability.ts` | HMAC artifact capability token helper (test-only, unused in routes/auth) | Retained (out of scope) | Not session auth; referenced by `capability.test.ts` |

No duplicate session stores, custom JWT auth, or independent password/OAuth implementations exist.

## I. Guest workspace cleanup

- **Removed from `src/components/shell/app-sidebar.tsx` & `src/styles/app-sidebar.css`:** guest `LogIn` icon, `buildSignInSearch` import, `!session` `<Link to="/sign-in">` footer branch, and dead `.app-sidebar__signin` / `.app-sidebar__signin--rail` CSS rules.
- **Removed from `src/components/shell/app-shell.tsx` & `app-sidebar.tsx`:** nullable `session: SessionIdentity | null` props (now strictly `SessionIdentity`).
- **Removed from `src/features/scrape/components/workspace/workspace-view.tsx` & `workspace-form.tsx`:** `authenticated` prop, `!authenticated` guest notice branch, `"Sign in to start an extraction."` alert, and guest-mode billing suppression.
- **Removed from `src/features/scrape/components/shared/sign-in-notice.tsx`:** guest `reason="required"` branch and `showWorkspaceLink` (`"Return to workspace"` button). Simplified strictly to expired-session recovery (`401 UNAUTHENTICATED`).
- **Removed from `src/config/copy.ts` & `src/config/copy-auth.ts`:** `workspace.form.signInRequired`, `workspace.form.signInBody`, `workspace.form.signIn`, and `auth.notice.signInBody`.
- **Retained legitimate recovery:** `sessionExpired` notice in `WorkspaceForm` on `401`, `SignInNotice` in `DetailView` (stopping status polling on `401`), `401` handling in crawl/design/image clients, and `loadError` links for authenticated users.
- **Retained public actions:** `Sign in` / `Workspace` in `SiteHeader`, landing hero/pricing/final-CTA links, and the preserved RainField `/sign-in` page.

## J. Session and OAuth security

- **Session validation:** Every SSR navigation (`__root.tsx` `beforeLoad`), protected layout (`_app.tsx` `beforeLoad`), loader, server function, and API route calls Better Auth `getSession({ headers })` against PostgreSQL (`cookieCache` disabled).
- **Cookie configuration:** `HttpOnly: true`, `SameSite: "lax"`, `Path: "/"`, `Secure: BETTER_AUTH_URL.startsWith("https://")` (`http://localhost:3001` locally -> `Secure: false`; HTTPS production -> `Secure: true`). No session tokens stored in `localStorage` or exposed to JS.
- **Session expiration & sliding refresh:** `expiresIn: 604800` (7 days), `updateAge: 86400` (24 hours). Expired and revoked sessions are deleted/rejected by Better Auth.
- **OAuth configuration:** Google provider enabled when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are present (no values logged). `BETTER_AUTH_URL=http://localhost:3001`, `trustedOrigins: [env.BETTER_AUTH_URL]`, `onAPIError.errorURL: "${env.BETTER_AUTH_URL}/sign-in"`, `disableOriginCheck: false`. Live `POST /api/auth/sign-in/social` returns `accounts.google.com/o/oauth2/v2/auth` with `redirect_uri=http://localhost:3001/api/auth/callback/google`, `state`, and PKCE `code_challenge_method=S256`.
- **Redirect validation:** `sanitizeNextPath` blocks external URLs, protocol-relative URLs, backslashes, control characters, percent-encoded slashes/backslashes, and percent-encoded auth paths (`/%73ign-in`, `/%61pi/auth/...`, `/scrape/..%2fsign-in`). `resolveAuthGuard` omits `?next=` for invalid or root paths so users land on `/scrape` instead of looping or falling back to `/`.
- **Extraction intent:** Landing and inspiration composers pass `?mode=&url=&viewport=&theme=&maxPages=` via `buildSignInSearch`; `parseScrapeWorkspaceSearch` re-validates after login without auto-submitting or consuming credits.
- **Sign-out behavior:** `useSignOutAction()` calls Better Auth `signOutAccount()`, clears the router cache, replaces protected routes (including `/scrape`) with `/` (`replace: true`), and invalidates router state. `AccountView` reuses the same hook when no test override is supplied.
- **Cache control:** Non-asset responses carry `Cache-Control: private, no-store`; `/_app` and child routes use `preload: false`, `gcTime: 0`, `staleTime: 0`.
- **Client bundle check:** `dist/client` scan reported `CLIENT_SCAN_CLEAN` (zero secrets, server auth modules, or Drizzle references).

## K. Verification matrix

| Scenario | Expected behavior | Actual behavior | Status | Evidence |
| --- | --- | --- | --- | --- |
| Guest direct `/scrape` | `307` -> `/sign-in?next=%2Fscrape`, no sidebar/HTML | `307`, `Location: /sign-in?next=%2Fscrape`, `private, no-store`, no sidebar | PASS | Dev (`3001`) & prod (`3012`) HTTP checks |
| Guest direct `/scrape` with extraction intent query | `307` preserving safe query string | `307` -> `/sign-in?next=%2Fscrape%3Fmode%3Dhtml%26url%3Dhttps%253A%252F%252Fexample.com%252F` | PASS | Dev HTTP check |
| Guest direct `/scrape/history` | `307` -> `/sign-in?next=%2Fscrape%2Fhistory`, no sidebar | `307`, no sidebar | PASS | Dev & prod HTTP checks |
| Guest direct `/scrape/history?mode=crawl&page=2` | Redirect to `/sign-in` without protected HTML | `307` canonicalization -> `307` `/sign-in?...` -> `200` `/sign-in`, no sidebar | PASS | Dev `curl -i -L` trace |
| Guest direct `/scrape/<id>` | `307` -> `/sign-in?next=%2Fscrape%2Ftest-id`, no sidebar | `307`, no sidebar | PASS | Dev & prod HTTP checks |
| Guest direct `/account?order=CSL-1` | `307` preserving `?order=` | `307` -> `/sign-in?next=%2Faccount%3Forder%3DCSL-1` | PASS | Dev & prod HTTP checks |
| Guest direct `/admin/payments?status=pending` | `307` preserving query | `307` -> `/sign-in?next=%2Fadmin%2Fpayments%3Fstatus%3Dpending` | PASS | Dev & prod HTTP checks |
| Guest protected API access | `401 UNAUTHENTICATED` JSON | All tested GET/POST scrape, payments, and admin routes returned `401` | PASS | Dev & prod HTTP checks |
| Invalid Midtrans webhook signature | `401 INVALID_SIGNATURE` | `401 {"error":"Invalid Midtrans webhook signature.","code":"INVALID_SIGNATURE"}` | PASS | Dev HTTP check + `payments.integration.test.ts` |
| Public page access (`/`, `/pricing`, `/inspiration`, `/sign-in`) | `200` without sidebar | `200`, `private, no-store`, `sidebar=False` | PASS | Dev & prod HTTP checks |
| Authenticated workspace, history, own detail, account | `200` with owner data & sidebar | All `200`, owner email & own scrape rendered, no foreign data, no guest gate | PASS | Isolated `DATABASE_URL_TEST` server (`3013`) |
| Authenticated user accessing `/sign-in` | `307` -> safe `next` or `/scrape` | `/sign-in` -> `/scrape`; `?next=%2Fscrape%3Fmode%3Dhtml` -> `/scrape?mode=html`; `?next=https://evil.example` -> `/scrape` | PASS | Isolated `DATABASE_URL_TEST` server (`3013`) |
| Cross-user resource access & non-admin action | Denied without data disclosure | Foreign `/scrape/<id>` `Extraction not found`; foreign preview/pages `404`; foreign API/retry/enrich `400`; non-admin credits `403`, `/admin` forbidden | PASS | Isolated `DATABASE_URL_TEST` server (`3013`) + integration tests |
| Invalid session cookie | Rejected (`307` / `401`) | `/scrape` -> `307 /sign-in?next=%2Fscrape` | PASS | Isolated `DATABASE_URL_TEST` server (`3013`) |
| Expired session (UTC ISO per Drizzle) | Rejected (`307` / `401` / `null`) | `get-session` `null`; `/scrape` `307 /sign-in?next=%2Fscrape`; API `401` | PASS | Isolated `DATABASE_URL_TEST` server (`3015`) + `oauth-flow.integration.test.ts` |
| Revoked (deleted) session | Rejected (`307` / `401`) | `/scrape` `307 /sign-in?next=%2Fscrape`; API `401` | PASS | Isolated `DATABASE_URL_TEST` server (`3015`) + `oauth-flow.integration.test.ts` |
| Sign-out | DB session deleted, cookie cleared, `/scrape` -> `/` | API `200`, cookie cleared, post-sign-out `/scrape` `307`, API `401`; UI hook redirects `/scrape` -> `/` | PASS | Isolated test server (`3013`) + `auth-ui.test.tsx` |
| OAuth initiation | Redirect URL to `accounts.google.com` with state & PKCE | `200 redirect=true`, `redirect_uri=http://localhost:3001/api/auth/callback/google`, `state`, PKCE `S256` | PASS | Live `POST /api/auth/sign-in/social` on `3001` |
| OAuth callback & session creation (test double) | User/account/billing init, intent redirect | Passed including `/scrape?mode=html&url=https%3A%2F%2Fexample.com%2F` | PASS | `oauth-flow.integration.test.ts` |
| Live interactive Google OAuth login & callback | End-to-end Google consent in browser | Not executed (requires interactive user login) | NOT VERIFIED | Manual step required |
| Safe & invalid return destination | Safe preserved; external/encoded-auth rejected | All cases verified in unit tests & SSR | PASS | `guards.test.ts` + dev/prod SSR |
| Quality checks (`typecheck`, targeted `biome`, `vitest`, `build`, bundle scan) | Zero errors introduced | `tsc` exit 0; targeted `biome` 59 files exit 0; 12 Vitest files / 49 tests + `auth-ui.test.tsx` re-run 8/8 passed; `vite build` 2.93s; `CLIENT_SCAN_CLEAN` | PASS | Command outputs |

## L. Repository changes

- **Created:** `src/features/auth/request.server.ts`, `docs/FIX-04-better-auth-protected-routes.md`
- **Modified:** `src/features/auth/guards.ts`, `src/features/auth/session-fn.ts`, `src/features/auth/hooks/use-sign-out-action.ts`, `src/features/auth/components/account-view.tsx`, `src/features/admin/auth.server.ts`, `src/features/admin/services/server-fn.ts`, `src/features/billing/services/server-fn.ts`, `src/features/scrape/services/server/loaders.ts`, `src/features/scrape/services/server/mutations.ts`, `src/features/scrape/services/server/workspace.ts`, `src/routes/_app.tsx`, `src/routes/_app.account.tsx`, `src/routes/_app.scrape.index.tsx`, `src/routes/_app.scrape.history.tsx`, `src/routes/_app.scrape.$id.tsx`, `src/routes/admin.tsx`, 12 API route files under `src/routes/api/`, `src/components/shell/app-shell.tsx`, `src/components/shell/app-sidebar.tsx`, `src/styles/app-sidebar.css`, `src/features/scrape/components/workspace/workspace-view.tsx`, `src/features/scrape/components/workspace/workspace-form.tsx`, `src/features/scrape/components/shared/sign-in-notice.tsx`, `src/features/scrape/components/detail/detail-view.tsx`, `src/config/copy.ts`, `src/config/copy-auth.ts`, `src/features/auth/guards.test.ts`, `src/features/auth/oauth-flow.integration.test.ts`, `src/features/auth/components/auth-ui.test.tsx`, `src/features/scrape/components/workspace/workspace-auth.test.tsx`, `src/features/billing/components/pricing-workspace.test.tsx`
- **Deleted:** `src/features/scrape/services/server/session.ts`
- **Added/removed dependencies:** None
- **Database migrations:** None
- **Atomic commits on `main` (not pushed per FIX-04 instructions):**
  - `1bc616f` — `fix(auth): centralize request-level session validation`
  - `b928efd` — `fix(auth): harden redirect validation and sign-out flow`
  - `89b5c81` — `fix(auth): enforce authenticated workspace route boundary`
  - `eb9067f` — `refactor(auth): remove obsolete guest workspace states`
  - `083e398` — `test(auth): cover protected workspace routes, redirects, and sign-out`
  - Final commit: `docs(auth): report authentication architecture verification`
- Pre-existing unstaged user edits in `docs/prompts/p1.md`–`p5.md` were preserved untouched.

## M. Remaining limitations

1. **Live interactive Google OAuth login (NOT VERIFIED):** OAuth initiation on `http://localhost:3001` succeeds, but full browser consent -> Google callback -> Better Auth session cookie -> workspace load -> sign-out must be completed interactively by the user. Verify Google Cloud Console includes Authorized JavaScript origin `http://localhost:3001` and redirect URI `http://localhost:3001/api/auth/callback/google` (Phase 10 noted port `3000`).
2. **Confirmed schema timezone mismatch (`src/db/schema/auth.ts`):** All timestamp columns in `users`, `sessions`, `accounts`, and `verifications` use `timestamp` (`without time zone`), unlike `billing.ts`, `payments.ts`, and `scrape.ts` (`withTimezone: true`). On non-UTC hosts (this machine is `Asia/Bangkok`, UTC+7), PostgreSQL `defaultNow()` / raw SQL `now()` writes local wall-clock time while Drizzle's `PgTimestamp.mapFromDriverValue` appends `"+0000"`, causing `createdAt` and raw-SQL-written `expires_at` to read +7 hours ahead of UTC (`createdAt: 2026-12-28T16:28:37.081Z` vs `updatedAt: 2026-12-28T09:28:37.174Z`). Normal Better Auth writes go through Drizzle `toISOString()` (UTC), so Drizzle-managed expiry rejects accurately. **No migration was run in FIX-04** per Section 27; a planned future migration should convert `auth.ts` columns to `timestamptz` with explicit backfill rules separating Better Auth UTC-stored columns (`expires_at`, token expiries) from `defaultNow()` columns (`created_at`, `updated_at`), tested on a snapshot with rollback plan.
3. **Foreign scrape HTTP status inconsistency:** `GET /api/scrape/$id`, `POST /api/scrape/$id/retry`, and `POST /api/scrape/$id/enrich` return `400 INVALID_REQUEST` for missing/foreign scrape IDs while `preview`, `artifact`, `pages`, and `page` return `404`. Ownership isolation holds identically (foreign IDs are indistinguishable from missing IDs).
4. **Search canonicalization hop on `/scrape/history?mode=crawl&page=2`:** TanStack Router canonicalizes `page=2` to `page=%222%22` in a first `307` before `_app` redirects to `/sign-in`. No protected layout HTML is sent on either hop.
5. **Pre-existing lint/knip items outside scope:** `biome check .` reports 141 pre-existing errors inside `.agents/skills/**`; all 59 touched/auth/route/shell files pass `biome check` with 0 errors. `knip` reports pre-existing vendored `knowns` exports plus 3 pre-existing helper exports (`accountInitials`, `resolveActiveNav`, `formatShortDate`).
6. **Push deferred:** Changes are committed locally on `main` and were not pushed automatically per FIX-04 Section 36.
