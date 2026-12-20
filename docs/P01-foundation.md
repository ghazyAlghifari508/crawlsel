# P01 — Foundation & Design System

**Status:** implementation complete; phase-gate checks executed locally
**Date:** 2026-12-20
**Scope:** application foundation, DESIGN.md visual foundation, minimal shell, environment validation, PostgreSQL/Drizzle auth schema, Better Auth foundation, security headers, health endpoint, and development tooling.

No extraction engine, worker, job queue, browser provider, artifact store, AI client, Cloudflare/R2/Turnstile integration, history UI, or account-management UI was added.

## Pinned stack

| Package | Version | Role |
| --- | --- | --- |
| `@tanstack/react-router` | 1.171.0 | File-based routing and links |
| `@tanstack/react-start` | 1.170.1 | SSR, server routes, request middleware |
| `react` / `react-dom` | 19.3.1 | UI runtime |
| `vite` | 8.4.4 | Build and dev server |
| `@vitejs/plugin-react` | 6.3.1 | React transform |
| `typescript` | 7.1.2 | Strict type checking (`strict: true`) |
| `tailwindcss` / `@tailwindcss/vite` | 4.3.5 | CSS-first design tokens and utilities |
| `zod` | 4.6.7 | Environment and boundary validation |
| `drizzle-orm` | 0.45.4 | Typed PostgreSQL access |
| `drizzle-kit` | 0.31.11 | Migration generation |
| `pg` | 8.23.1 | PostgreSQL driver |
| `better-auth` / `@better-auth/drizzle-adapter` | 1.7.31 | Authentication and Drizzle adapter |
| `@phosphor-icons/react` | 2.1.10 | Icon system |
| `@fontsource/geist` | 5.3.1 | Self-hosted Geist 400/500/600 |
| `@fontsource/fraunces` | 5.3.2 | Self-hosted Fraunces italic 500/600 |
| `srvx` | 1.0.11 | Production HTTP server runner for the built fetch handler |
| `@biomejs/biome` | 2.6.11 | Formatting and linting |
| `knip` | 6.57.0 | Dead-code and unused-dependency detection |
| `vitest` | 5.1.2 | Unit and integration tests |

All versions are pinned exactly in `package.json`; `bun.lock` is committed. Bun 1.3.14 is the package manager and script runner. Local verification ran on Node.js 24.20.0 and PostgreSQL 17.10.

## Runtime decision

- **Package manager and scripts:** Bun 1.3.14.
- **Production web process:** Node.js 24.20.0, serving the Vite server bundle (`dist/server/server.js`) and static client assets (`dist/client/`) through `srvx` (`bun run start`).
- **Node 22+ requirement:** `@tanstack/react-start` requires Node `>=22.12.0`; Node 24.20.0 satisfies this.
- **Bun web runtime evidence:** The built application served SSR HTML, `/api/health`, and `/api/auth/get-session` under Bun 1.3.14 after warm-up. On the first request immediately after the production build, the Bun process needed ~11.9 seconds to cold-load the server modules and hit Bun's default server idle timeout (10 seconds), returning an `AbortError` 500 to the first client. A fresh Bun process with a warm file cache answered its first request in ~1.2 seconds, and repeated requests were stable. Node served the cold first request without the idle-timeout failure. Root cause: Bun's server idle timeout versus cold SSR module loading, not an application logic error.
- **Worker:** extraction worker remains Node.js and is deferred to Phase 02.
- **Nitro:** not added; Vite build output (`dist/server/server.js` exposing a fetch handler) is served by `srvx`, avoiding the Nitro RC dependency.

## Commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Vite dev server on `http://localhost:3000` |
| `bun run build` | Production client and SSR build (`dist/`) |
| `bun run start` | Serve production build on `PORT` (default 3000) under Node |
| `bun run typecheck` | `tsc --noEmit` with strict TypeScript |
| `bun run lint` | `biome check .` |
| `bun run format` | `biome check --write .` |
| `bun run test` | Vitest unit and integration tests |
| `bun run knip` | Dead-code and dependency check |
| `bun run db:generate` | Generate Drizzle migration from `src/db/schema` |
| `bun run db:migrate` | Apply migrations to `DATABASE_URL` |

## Environment configuration

Server-only configuration lives in `src/config/env.server.ts` and is validated with Zod at server startup (`src/server.ts`) and lazily by the database/auth modules. Client-safe product configuration lives in `src/config/public.ts`; user-facing copy lives in `src/config/copy.ts`.

| Variable | Phase 01 behavior |
| --- | --- |
| `BETTER_AUTH_URL` | Required. Must be an `http(s)` origin without path, query, credentials, or fragment; normalized to its origin. |
| `DATABASE_URL` | Required. Must be a `postgres://` or `postgresql://` URL with a database name. |
| `DATABASE_URL_TEST` | Required for integration tests only; must point to a database distinct from `DATABASE_URL`. |
| `BETTER_AUTH_SECRET` | Required. Must be at least 32 characters. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional. Both set enables Google OAuth; both empty disables it; a partial pair is an explicit configuration error. |
| `LOG_LEVEL`, 9Router, browser, R2, Turnstile variables | Present in `.env.example` as approved planned integrations; not read during Phase 01. |

Invalid configuration throws `EnvironmentConfigurationError` with field names and no secret values. Importing the built server entry without required variables fails immediately (exit code 1). `.env` is gitignored; `.env.example` contains only placeholders.

## Database and authentication

- Local databases: `crawlsel` (development) and `crawlsel_test` (integration tests). Both were created and migrated locally.
- Initial migration: `migrations/0000_equal_senator_kelly.sql` creates only `users`, `sessions`, `accounts`, and `verifications`, with the fields, unique constraints, indexes, and cascading foreign keys expected by Better Auth 1.7.31. No billing, admin, credit, extraction, queue, or artifact tables exist.
- `src/db/index.server.ts` owns the `pg.Pool` and Drizzle instance. `src/db/schema/auth.ts` is the authoritative schema; `drizzle.config.ts` configures Drizzle Kit.
- Better Auth (`src/lib/auth.server.ts`) uses the Drizzle adapter (`provider: "pg"`), conditional Google provider, `trustedOrigins` derived from the validated auth origin, `httpOnly`/`SameSite=Lax` cookies with `secure` enabled only for HTTPS origins, 7-day sessions, and `tanstackStartCookies()` as the sole/last plugin.
- The API handler is mounted at `/api/auth/$` (GET/POST). Server session helpers (`src/features/auth/session.server.ts`) return only `{ id, email }` or throw `AuthenticationError` (`UNAUTHENTICATED`). Guards (`src/features/auth/guards.ts`) keep `next` paths internal and produce a redirect location for signed-out users.
- Live Google OAuth verification is deferred until credentials exist.

## Design system and shell

- `src/styles/tokens.css` contains the DESIGN.md `@theme` tokens: palette, Geist/Fraunces/Phosphor-Fill families, type scale, weights, spacing, layout, radii, shadows, and surfaces. `src/styles/design-tokens.test.ts` asserts the contract.
- `src/styles/globals.css` contains base focus/selection styles and shell component classes built from the tokens (page container, skip link, top navigation, primary action, type roles, hero, topographic watermark, callout, not-found state).
- Geist 400/500/600 and Fraunces italic 500/600 are loaded from local `@fontsource` files imported in `src/routes/__root.tsx`; the production build emits the woff/woff2 assets.
- Routes: `/` (minimal hero linking to the workspace), `/scrape` (workspace placeholder with no form/switcher), `/api/health`, and `/api/auth/$`.
- The shell has a skip link, top navigation, active link state, focus-visible outlines, reduced-motion handling, and the approved paper/cream/ink/lime/rule visual language. No sidebar, dashboard, pricing, analytics, or unimplemented feature links were added.

## Security headers and health

- `src/start.ts` installs global request middleware that sets CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and HSTS for HTTPS production requests.
- `src/lib/security-headers.ts` resolves a global policy and supports optional path-scoped route policies (with inherited defaults) so future preview routes can receive stricter policies without an unused preview implementation.
- Production CSP permits `'unsafe-inline'` scripts because TanStack Start emits inline hydration/streaming scripts in the production HTML; accepting that is required for the shell to hydrate. Development CSP additionally allows `'unsafe-eval'` and WebSocket connections for Vite. A nonce-based CSP is a future hardening step.
- `GET /api/health` returns `{ "status": "ok", "service": "crawlsel" }` with `Cache-Control: no-store`, no credentials, configuration, or stack traces.

## Verification summary

| Check | Result |
| --- | --- |
| Install | `bun install --frozen-lockfile` succeeds with `bun.lock` |
| Type safety | `bun run typecheck` passes |
| Lint/format | `bun run lint` passes |
| Dead code | `bun run knip` passes |
| Unit/integration tests | `bun run test` passes (6 files, 21 tests) |
| Dev server | Vite dev server serves `/`, `/scrape`, `/api/health`, `/api/auth/get-session` with secure headers |
| Production | `bun run build` succeeds; `bun run start` serves SSR shell, static assets, health, and signed-out auth responses |
| Runtime | Node 24 production smoke passes; Bun 1.3.14 smoke tested (SSR/health/auth warm; cold idle-timeout limitation documented) |
| Database | Initial migration applied to `crawlsel`; integration migration applied to `crawlsel_test`; tables and cascading FK verified |
| Authentication | Signed-out session lookup returns null; invalid session token returns null through Drizzle; guard redirect/sanitization tests pass; missing/partial Google config behavior tested; live OAuth deferred |
| Environment | Missing required variables fail server startup with explicit field messages; client bundle contains no server env references |
| Security | Header assertions in unit tests and HTTP smoke checks; health endpoint JSON and headers verified |
| Browser UI QA | Not run (not authorized) |

## Deferred integrations / blockers

- Live Google OAuth login: credentials absent.
- 9Router / AI models: deferred to Phase 05.
- Cloudflare Browser Run: deferred to Phase 02.
- Cloudflare R2 artifact storage: deferred to Phase 02.
- Turnstile / abuse protection: product decision pending.
- Production deployment target and remote repository: not configured; no remote exists, so no push was performed.
