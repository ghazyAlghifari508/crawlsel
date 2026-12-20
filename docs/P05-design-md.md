# P05 — Generate DESIGN.md End-to-End Implementation Report

Date: 2026-12-21

## A. Final Status

**COMPLETE (local)** for the Phase 05 scope. Generate DESIGN.md is registered
in the production handler registry alongside Scrape HTML, enabled by the
workspace, executable by the worker with local Chromium, enriched optionally
through 9Router, and rendered by a model-backed Style Inspector plus safe
DESIGN.md result interface. Crawl Website and Scrape Images remain unavailable.

Live 9Router enrichment (no `NINE_ROUTER_API_KEY`/`SCRAPE_AI_MODEL` configured
in this environment), Cloudflare Browser Run/R2 verification, and manual
browser visual/clipboard/download QA remain deferred. Deterministic extraction,
all local integration tests and the real-Chromium/PostgreSQL end-to-end suite
passed.

## B. Reused and Adapted Implementations

Reference inspected from the local `everythings-vibe` checkout at
`7ea6a319f790b923ebe0bd346cde086046af06ed` (the P00 canonical revision
`f344c106` was not present in the local object store):

- `services/design-visual-evidence.ts`, `services/design-evidence-*.ts`,
  `services/design-model*.ts`, `services/design-capture-comparison.ts`,
  `services/design-page-capture.ts`.
- `utils/design-*` normalization, parsing, rendering, validation and inspector
  modules; `utils/design-synthesis-*` and `services/design-synthesis.ts`.
- `services/ai-client.ts` and provider configuration; the DESIGN.md result,
  inspector, Markdown, context controls, file actions and implementation prompt
  components.

Adaptations into Crawlsel's Phase 02/03/04 infrastructure:

- Visual evidence is collected by the shared guarded `capturePage` browser
  session (`services/capture/evidence.ts`) rather than a separate browser
  manager. The capture plan (`services/design/capture-plan.ts`) runs up to four
  viewport/theme combinations independently through the same lifecycle.
- The deterministic model (`services/design/model.ts`) is the single source for
  both the inspector and canonical document. Validated visual evidence is the
  persisted source of truth; the model is recomputed deterministically on read.
- Synthesis uses Crawlsel's bounded 9Router/Vercel AI SDK client, server-only
  configuration, strict Zod validation and fixed safe failure details instead of
  legacy provider/UI assumptions.
- Retry uses PostgreSQL row locking plus persisted lease/token metadata and
  versioned document insertion (`services/design/enrichment-retry.ts`),
  replacing the reference's in-process map so single-flight and stale-attempt
  fencing hold across worker processes.
- The result interface reuses Crawlsel's result boundary, history/detail
  payloads and design tokens; no new dashboard, editor, canvas, chat or
  independent workflow was added.

## C. Visual Evidence and Design Model

- Bounded collector reads computed styles, CSS custom properties, colors,
  typography, spacing, border/radius, backgrounds/shadows, layout properties and
  component characteristics. Hidden, inert, zero-rect and off-page elements are
  excluded; standard/detailed limits preserve the audited element, stylesheet,
  value, selector and timeout bounds. All evidence is parsed through Zod.
- Capture plan supports desktop/mobile and light/dark combinations with a
  maximum of four independent captures; each capture records its viewport,
  requested color scheme and observed theme. Requested themes that still render
  the opposite appearance or cannot be verified are recorded as limitations,
  never as verified options.
- `buildDesignModel` normalizes and deduplicates colors, typography, spacing,
  radii/shapes, surfaces, elevation, components, guidelines and limitations with
  confidence, provenance selectors/frequencies and per-view contexts. Multi-view
  models partition shared versus view-specific tokens and only compare matched
  measurements.
- Tests cover normalization, model construction, capture planning and real
  Chromium evidence collection across desktop/mobile, light/dark, depth limits
  and storage isolation.

## D. Canonical DESIGN.md Generation

- `renderDesignMd` deterministically renders the canonical document: overview
  and capture confidence, visual identity, AI agent implementation guide,
  foundations (colors, typography, typefaces, spacing/shapes, surfaces,
  elevation), component specifications, responsive/theme differences, Do's and
  Don'ts, CSS/Tailwind references when requested, and coverage limitations.
- Focus and code-reference settings are respected; a useful document is
  produced without AI. `validateDesignMd` checks section/value coherence and
  the archived/current version predicates before persistence.
- Documents are stored through the existing `scrape_documents` version model
  (`saveScrapeDocument` / `appendScrapeDocumentVersion`) and exposed through the
  owner-scoped detail payload. No new migration was required: design settings,
  evidence, enrichment metadata and fencing state live in the existing scrape
  metadata JSONB.
- The renderer and parsers are split into modules under 400 lines each:
  `md-render-*`, `md-parse-*`, `md-inspector*`, `md-validate`, `md-css*`,
  `md-version`, `view-contexts`.

## E. 9Router and AI Enrichment Status

- Dependencies: `ai@7.0.37`, `@ai-sdk/openai@4.0.20`.
- Server-only config (`src/lib/ai/config.ts`): `NINE_ROUTER_URL` normalized to
  an http(s) base ending in `/v1` (no credentials/query/hash), explicit
  `SCRAPE_AI_MODEL` required with no default invented, and server-side
  `NINE_ROUTER_API_KEY` fallback.
- Client (`src/lib/ai/client.ts`): `provider.chat(model)` pins
  `/v1/chat/completions`, streams via `streamText`, bounds tokens/response
  chars, enforces stall and total deadlines, surfaces typed timeout/abort/
  provider/empty/oversized errors, and never includes credentials or raw
  provider errors in persisted details.
- Synthesis contract sends a bounded structured model payload that excludes page
  text, samples, custom-property names, credentials, cookies, auth headers and
  internal URLs. Responses are parsed strictly; measured values, evidence
  references, factual claims and theme claims are validated. Truncated/empty/
  provider failures retry a bounded number of times, then degrade to an
  unavailable outcome while preserving the canonical document.
- Worker deadlines bound the optional AI step; external job aborts remain
  `JOB_TIMEOUT`. Enrichment outcome, detail, cause, attempts and lease state are
  persisted in scrape metadata.
- `POST /api/scrape/$id/enrich` is owner-scoped and uses PostgreSQL lease/token
  fencing with a maximum of two retries, replay/in-progress decisions, stale
  attempt fencing and versioned document insertion. It never recaptures the
  website and preserves the last valid document on failure.
- Live 9Router verification is deferred: no approved model or key was available
  in this environment. The deterministic provider/fallback paths, strict
  response validation, unit tests and mocked provider integration are verified.

## F. Design Result Interface

- Desktop split view pairs the Style Inspector (Overview, Colors, Typography,
  Spacing, Components, Surfaces, Elevation, Guidelines, Limitations) with the
  DESIGN.md panel; mobile uses Inspector/DESIGN.md tabs. Navigation and headings
  stay accessible and responsive.
- Inspector data comes from the same deterministic model as the document;
  previews show measured context and verified theme controls only when actual
  captures support them.
- The document panel offers Rendered/Source tabs, safe Markdown rendering
  without `dangerouslySetInnerHTML` or raw HTML execution, complete canonical
  Copy and Download actions, and the reference-supported implementation prompt
  dialog. Viewport/theme selection filters only the preview; copy/download always
  use the complete canonical document.
- AI enrichment status is truthful: unavailable/in-progress/applied/failed states
  are distinct, retry is offered only when eligible and attempts remain, and
  failures never present as success.

## G. End-to-End Extraction Evidence

- Real Chromium evidence tests validate computed styles, custom properties,
  hidden/zero-size exclusion, desktop/mobile and light/dark captures,
  standard/detailed sampling bounds and storage isolation.
- Production registry and handler integration tests validate registered
  design+HTML availability, up-to-four-view capture metadata, deterministic
  document persistence without AI, ownership/cross-tenant denial, history/delete,
  missing/invalid/denied target failures and job timeout handling.
- AI integration tests validate enrichment during `generating`, provider failure
  preserving the canonical document, and budget timeout inside worker timeout.
- Enrichment retry tests validate apply/replay, owner scoping, failure
  preservation and exhaustion, invalid/missing evidence, concurrent duplicate
  prevention and stale attempt fencing.
- The local Chromium + PostgreSQL end-to-end test validates a four-context
  extraction, canonical document, model/inspector consistency, viewport/theme
  options, cross-tenant denial and history/delete behavior.
- HTTP smoke against the Vite dev server with seeded Better Auth sessions:
  signed-out detail returned `401`; owner detail returned `200` with
  `designMd` and persisted visual evidence; stranger detail returned `400`;
  owner SSR `/scrape/:id` contained `Style Inspector` and `Copy DESIGN.md`;
  `/scrape?mode=design` marked Generate DESIGN.md available and left other
  unavailable modes marked; enrich `GET` returned `405` with `Allow: POST`;
  stranger enrich returned `400`; owner enrich returned `200` unavailable with
  attempts incrementing `0 -> 1 -> 2` and document version preserved, then a
  third retry returned `400 RETRY_EXHAUSTED`. Smoke users/files were cleaned up.

## H. Verification and Regression Results

| Command | Result |
| --- | --- |
| `bun install --frozen-lockfile` | PASS — 267 installs across 450 packages, no changes |
| `bun run typecheck` | PASS — `tsc --noEmit` clean |
| `bun run lint` | PASS — Biome checked 273 files, no fixes needed |
| `bun run knip` | PASS — no unused exports/files |
| `bun run test` | PASS — 58 test files, 338 tests passed |
| `bun run build` | PASS — client/server production build completed |
| `bun run db:migrate` | PASS — migrations applied (no new migration needed) |

Additional checks: production build client bundle contains no `NINE_ROUTER_*`
references; route tree includes `/api/scrape/$id/enrich`; all manually maintained
implementation/test files stay under the 400-line ceiling (existing legacy
`globals.css` remains pre-existing); `docs/prompts/p1.md` user changes were
preserved and not committed.

## I. Deferred Integrations and Required User Actions

- Live 9Router AI smoke: set `NINE_ROUTER_URL`, server-side
  `NINE_ROUTER_API_KEY`, and explicit `SCRAPE_AI_MODEL` to an approved model,
  then run an authorized capture and verify applied enrichment through the
  result UI/API. No code changes are required for configuration.
- Cloudflare Browser Run and R2 live verification remain deferred from earlier
  phases due to missing credentials.
- Manual browser UI QA for clipboard/download/visual rendering was not run
  because it requires explicit permission; component tests cover the safe
  Markdown renderer, actions, retry states and context controls.
- Billing/credits were not introduced, per project scope.

## J. Commit and Push Status

Atomic commits on `main`:

- `82d7fe3` `feat(design): add visual evidence collector and structured design model`
- `19e26d9` `feat(design): render canonical DESIGN.md with validated parsers`
- `d8fd784` `feat(ai): add 9Router DESIGN.md enrichment and fenced retries`
- `1c23c5f` `feat(design): add DESIGN.md inspector and result interface`
- `969738a` `test(design): cover Generate DESIGN.md verification end to end`
- Final docs commit: `docs(design): add Phase 05 Generate DESIGN.md implementation report`

All commits are pushed to `origin main` after this report; the resulting remote
SHA is confirmed in the handoff. Unrelated user changes in `docs/prompts/p1.md`
were preserved.

## K. Phase 06 Readiness

Phase 05 is complete locally and Phase 06 is ready to start only after explicit
approval. Generate DESIGN.md and Scrape HTML are the verified available modes;
Crawl Website and Scrape Images remain unavailable until their approved phases.
No Phase 06 changes were started.
