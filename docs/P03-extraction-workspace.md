# P03 - Extraction Workspace & Shared UI: Implementation Report

Date: 2026-12-20

## A. Final Status

**COMPLETE** for the phase scope. All four extraction modes can be inspected and
configured in the workspace, and submission is gated by the production handler
registry. No mode handler is registered yet, so every mode currently reports
unavailable and the server rejects submissions with `UNSUPPORTED_MODE`. That is
the intended Phase 03 state, not a blocker.

## B. Workspace and Navigation

- `src/routes/scrape/index.tsx` is a thin route: validates `mode` search, loads
  mode availability from the server, renders `ScrapeWorkspaceView`.
- `src/features/scrape/components/workspace/` holds the workspace view, form,
  mode switcher, advanced panel, parameter groups and field renderers.
- Mode switcher implements tab semantics (`tablist`/`tab`/`tabpanel`,
  `aria-selected`, roving focus via arrow/Home/End keys), in the reference order
  Crawl Website -> Generate DESIGN.md -> Scrape HTML -> Scrape Images.
- Generate DESIGN.md is the default when no valid mode is selected or
  remembered. Selection is mirrored in the URL search param and persisted to
  `localStorage`; invalid values fall back to the default.
- The public landing shell is unchanged. No sidebar, dashboard, cards grid or
  decorative statistics were added.

## C. Mode Configuration and Submission

- Mode catalogs, defaults and limits live in `src/features/scrape/types/modes.ts`,
  `settings.ts`, `parameter-spec.ts` and `parameter-groups.ts`; the UI renders
  from those specs and does not duplicate Zod schemas.
- Switching modes rebuilds settings from the target mode's defaults, so no
  parameter leaks across modes.
- Submission uses `POST /api/scrape` (`src/routes/api/scrape/index.ts`):
  authenticated session required, body validated against Phase 02 request
  schemas, request-size limit enforced, `Idempotency-Key` honored, rate limit and
  active-job limit enforced by `submitScrapeJob`.
- Mode availability is derived from the production handler registry
  (`createProductionHandlerRegistry`, currently empty). The client disables
  submission and states the status; the server independently rejects with
  `UNSUPPORTED_MODE`.

## D. Authentication and Ownership

- Ownership is only taken from the verified server session
  (`requireRequestUser`); no owner id is accepted from the client.
- Detail, artifact download and retry API routes call the guard directly; delete
  mutations are server functions that call the same guard. A DELETE request to
  the detail route has no handler (it falls back to the page shell) and mutates
  nothing.
- Read/delete services scope every query by `userId`; a foreign id is treated as
  missing (no disclosure of existence).

## E. Progress and Result Orchestration

- `src/routes/scrape/$id.tsx` loads the owner-scoped detail and dispatches on
  status/mode.
- Progress view renders the real persisted stage, progress percentage from the
  Phase 02 state machine, mode-aware stage list and actual metadata (counters,
  timestamps). No timers or fabricated activity.
- Polling (`use-scrape-status.ts`) follows persisted status and stops on terminal
  states and when the page is no longer visible.
- Error presentation maps typed error codes to copy, retry eligibility and
  cooldown; unknown failures show a stored message only after sanitization.
- Retry is offered through `POST /api/scrape/$id/retry` for eligible jobs.
- Result dispatch renders only implemented result components; mode result
  interfaces remain deferred to P04-P07.

## F. History

- `/scrape/history` with validated search params (`q`, `mode`, `status`, `sort`,
  `page`, `pageSize`), stable ordering, clamped pagination and honest empty
  states.
- Row selection, select-all snapshot (bounded id list), and bulk delete via
  soft delete plus the durable artifact-deletion outbox.
- Filters search domain, title and source URL with escaped LIKE patterns.

## G. Reused and Adapted Source Implementations

Adapted from the Phase 00 reference (`everythings-vibe`) and recorded source
paths: workspace form and parameter specs, mode switcher interaction semantics,
progress/error presentation, history filtering and selection semantics. Crawlsel
design tokens, copy conventions and Phase 02 contracts replaced reference
styling and schemas.

## H. Verification Results

| Check | Command | Result |
| --- | --- | --- |
| Install | `bun install --frozen-lockfile` | PASS (no changes) |
| Types | `bun run typecheck` | PASS |
| Lint/format | `bun run lint` | PASS |
| Dead code | `bun run knip` | PASS |
| Tests | `bun run test` | PASS (28 files, 178 tests) |
| Build | `bun run build` | PASS |
| Route smoke | `GET /`, `/scrape`, `/scrape?mode=html`, `/scrape/history`, `/scrape/:id`, `/api/health` | 200; `/api/health` returns `{"status":"ok","service":"crawlsel"}` |
| Signed-out history | `/scrape/history` without session | Renders sign-in notice, no data |
| Server function boundary | POST to `/_serverFn/...` without session | Rejected |

New integration tests (real PostgreSQL, isolated per-test users):

- `src/features/scrape/services/workspace/submit.integration.test.ts`:
  unsupported modes rejected, mode becomes usable once its handler is
  registered, body validation before queueing, idempotency replay and duplicate
  suppression, per-user ownership and active-job limit, unknown owner rejected,
  rejected submission leaves artifacts untouched.
- `src/features/scrape/services/read/history.integration.test.ts`: owner-scoped
  listing and ordering, pagination clamping, search/mode/status filters with
  literal LIKE escaping, empty state, bounded selection snapshot, soft delete
  with artifact-deletion outbox, cross-tenant read/delete denial.

A real bug was found and fixed during this verification: the history search
text (`q`) was dropped by `normalizeScrapeHistoryQuery`, so search filters were
ignored in list/selection/count queries.

## I. Deferred Integrations and Blockers

- No production extraction handler exists yet; each mode becomes usable when its
  phase registers one. No fake handlers were added.
- Live AI, OAuth and remote browser integrations are not exercised here; they
  need real credentials at their verification gate.
- Browser UI QA and screenshot testing were not run (not authorized).

## J. Commit and Push

Committed atomically on `main` and pushed to `origin/main`.

## K. Phase 04 Readiness

The shared workspace, submission boundary, progress/detail orchestration and
history foundation are in place. P04 (Scrape HTML results) can register its
handler and result component without changing the shared workspace.
