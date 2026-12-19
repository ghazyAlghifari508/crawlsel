# Crawlsel

# Crawlsel is a website extraction workspace for developers and designers. Its four core workflows are Crawl Website, Generate DESIGN.md, Scrape HTML, and Scrape Images. The application targets TanStack Start (SSR), React 19, TypeScript, Bun, PostgreSQL/Drizzle ORM, Better Auth, Playwright, and Vercel AI SDK with 9Router. Runtime and provider compatibility must be verified before selection.

# 

# Read PROJECT.md for product scope, reference repositories, and phase boundaries. Read DESIGN.md for visual direction. This file defines engineering rules, not additional product requirements.

# Fast Skill Router (On-Demand Knowledge)

# Read the relevant installed skill before matching work. Use only skills actually available in the current environment.

# Surface / Concern	Required Knowledge Source

# UI / Styling / Layout	DESIGN.md and existing UI components.

# Logic / Debug / Refactor	Core Invariants, actual source and tests.

# Domain / Workflows / DB	PROJECT.md and current domain contracts.

# Library / SDK APIs	Context7 if available; otherwise installed APIs and official documentation.

# UI Component Reuse	Existing components; shadcn-component-discovery if installed and applicable.

# Do not invent or create placeholder skills. The Core Invariants remain active regardless of skill availability.

# Core Invariants (Always Active Across All Turns)

# 1\. The Unbreakable Bar for Testing

# \- Never lower the test standard. Fix the production root cause. Never weaken assertions, delete valid failing boundary tests, disable checks, or write shallow pass-through tests merely to obtain green results.

# \- Do not assert stochastic AI wording, exact generated Markdown phrasing, raw media bytes, arbitrary CSS classes, or incidental markup structure. Test stable behavior and contracts instead.

# \- Assert deterministic invariants: Zod schemas, state transitions, route contracts, ownership, job claim/lease fencing, idempotency, URL policy, bounded extraction, output metadata, artifact integrity, and error handling.

# \- Cover meaningful success, failure, and edge cases. Tests must use isolated data and must never mutate production databases or credentials.

# \- Never report a mocked, skipped, or unexecuted integration as passing. Mocks are appropriate for deterministic unit tests, not proof of live provider compatibility.

# 2\. Strict Type Safety: Zero Type Bypass

# \- Forbidden as shortcuts: as never, as any, as unknown as any, @ts-ignore, @ts-expect-error, broad as unknown as Record<string, unknown>, non-null assertions masking missing data, and unchecked casts of Drizzle insert values.

# \- Use Drizzle inference ($inferInsert / $inferSelect), typed JSON columns, discriminated unions, typed errors, and Zod parsing at untrusted boundaries (HTTP, AI, browser output, SSE, database JSON).

# \- An unavoidable SDK boundary cast must be single-level, narrow, validated where feasible, and documented with // cast boundary: <reason>. Never use a cast to hide a broken contract.

# 3\. Architecture, Colocation \& File Size

# \- Group domain code inside src/features/<domain>/ using only needed folders (components/, hooks/, services/, types/, tests/). Shared primitives and true cross-domain infrastructure belong in shared modules.

# \- Ideal source file size: 200–300 lines or fewer. Proactively decompose files approaching 350 lines. Hard ceiling: 400 lines per manually maintained implementation/test file. No 1,000-line source files.

# \- Preserve coherent responsibilities when decomposing; do not create pass-through wrappers, meaningless one-function files, or extra indirection merely to satisfy a line count.

# \- Generated files, lockfiles, generated migrations and fixtures that must remain intact are not manually maintained implementation files. If legacy source exceeds the limit, identify and decompose the relevant code during migration; do not silently import a monster file.

# \- Thin routes: aim for 100–150 lines maximum; route declarations, loaders and handlers delegate business logic to feature modules. Colocate tests with their feature, not routes.

# \- Keep code readable: descriptive names, explicit boundaries, small cohesive functions, minimal nesting, no magic constants, no redundant comments, and no speculative abstraction.

# 4\. Reuse First \& Zero Dead Code

# \- Before creating a component, hook, utility, service, schema, browser session or database helper, search the existing codebase for an appropriate implementation. Consult approved external references when the task requires them.

# \- Reuse or adapt verified working code with its dependency closure. Do not port unrelated features or rewrite correct code just because it is unfamiliar. Explain any necessary replacement.

# \- Maintain one authoritative implementation per behavior. Do not duplicate UI primitives, request schemas, state machines, extraction logic or configuration.

# \- Extract a shared contract only when there are real consumers. Prefer existing utilities and libraries over new dependencies.

# \- Remove orphan files, obsolete prototypes, superseded implementations, unused exports/imports, unused assets, and unused dependencies created or affected by the change. Inspect usage before deleting; preserve user work and public contracts.

# \- Never keep backup copies, temporary debug files, scratch scripts, mock result screens, commented-out production implementations, or unused scaffolding in tracked source. Keep only intentional tests, documentation and assets; use Git history for replaced code.

# 5\. Extraction Safety, Tenant Isolation \& Durable Jobs

# \- Every user-owned query, mutation, job lookup, artifact and download must enforce ownership, either directly or through a verified owner-scoped relation. Never rely on a client-provided user ID or resource ID as authorization.

# \- Validate targets and redirects; only process authorized public HTTP(S) destinations. Deny private/internal/metadata addresses and unsafe schemes, enforce network restrictions for browser subrequests, honor access restrictions, and never bypass authentication or site protections.

# \- Treat page source, downloaded assets, and AI input/output as untrusted. Prevent script execution in previews, sanitize rendered output, and keep credentials out of prompts, browser contexts, logs and response payloads.

# \- Keep deterministic extraction independent of AI where possible. AI enrichment must use verified evidence and validated output; report unavailable enrichment rather than fabricate design measurements.

# \- Prefer the approved PostgreSQL queue implementation if it meets requirements. Use bounded concurrency and retries, timeouts, cleanup, real job states, and fenced writes. Do not introduce Redis or another queue by default.

# \- Close browser sessions and release resources even on failure; isolate jobs and users. Enforce resource limits and secure artifact access for persistence and downloads. Test remote-browser compatibility before production use.

# \- Billing and credit policies are not defined by this file. Do not introduce payment logic without approval. If later approved, enforce atomic deductions, idempotency and ownership.

# 6\. UI Integrity \& Honest Indicators

# \- Follow the approved workspace and result interaction patterns in PROJECT.md and the visual identity in DESIGN.md. Do not invent dashboards, navigation, decorative copy, or result views.

# \- Preserve responsive behavior, keyboard access, useful focus indicators, accessible controls, and clear empty/error/partial-success states.

# \- Avoid generic decorative cards, gratuitous gradients, badges, sparkle icons, repeated headings and duplicate loading indicators. Reuse design primitives and tokens.

# \- Progress indicators must reflect real persisted job states, observed events, or measurable transitions. Never fake progress, simulate typing, or use timer-driven fake phase sequences. Show one honest label when progress cannot be measured.

# 7\. Atomic Commits \& Mandatory Push

# \- One logical concern = one atomic commit. Commit incrementally by coherent changes rather than collecting unrelated edits into a megacommit.

# \- Use Conventional Commits: feat(scope):, fix(scope):, refactor(scope):, test(scope):, chore(scope):, docs(scope):.

# \- Inspect current Git status, branch and remote before changing files. Preserve unrelated user changes. No force pushes, destructive resets, unsolicited branch switches, or commits of secrets.

# \- After a session that changes tracked files, push the verified commits to the existing intended branch (git push origin <branch>) before handoff. Confirm the resulting remote SHA. If no remote exists, authentication fails, the branch is protected, push is prohibited by a task constraint, or pre-existing user changes remain, report the actual status without pretending the tree is clean or the push succeeded.

# 8\. Epistemics, Scope \& Anti-Hallucination

# \- Read real source and use tools first. Verify external APIs against installed versions or official documentation. Never invent paths, APIs, implementation status, or test results.

# \- Absence Claims Protocol (Rule 5A): before claiming a feature/file does not exist, map actual repository/workspace roots and search the appropriate paths thoroughly. State the search coverage, not an unsupported absolute claim.

# \- Work only within the requested phase. Audit before porting, document relevant source revisions and distinguish verified facts, proposals, assumptions and blockers.

# \- Do not invent product requirements, silently change the extraction workflow, add unrelated features, or add optional services without a concrete need.

# \- Verify environment variables against the actual runtime schema. Never fabricate credentials, silently treat missing production configuration as success, or report unavailable live integrations as complete.

# \- Explain to the user in Bahasa Indonesia. Keep code, identifiers, commits, and technical terminology in English.

# Verification \& Development Commands

# Use Bun as the preferred package manager. Inspect package.json and the current lockfile before executing project commands; do not assume scripts exist or introduce a second package manager.

# 

# Suggested commands once the scripts/tools are actually configured:

# \- bun run dev — web development server.

# \- bun run dev:all — web and extraction worker, only if defined.

# \- bunx --no-install biome check <path> — targeted lint/format check with installed tooling.

# \- bunx --no-install vitest run <path> — targeted unit tests.

# \- bunx --no-install tsc --noEmit — typecheck.

# No blind repo-wide tests or full builds after every minor edit. Run focused checks while developing; run relevant full typecheck, build and integration verification at phase gates when required. A missing script, failed test or blocked check must be reported accurately.

# 

# No browser UI QA without explicit permission. Playwright is a product dependency for extraction, not permission to launch browser QA for reviewing the app interface. Unit tests and authorized extraction runtime verification are separate from visual/UI QA; do not run live browser checks without an applicable task request.

# 

# Environment policy: .env.example contains placeholders. Local PostgreSQL and local Chromium may be used for development where appropriate. Live AI, OAuth, remote browser, storage and other integrations require real credentials at the relevant verification gate. Missing credentials are blockers for live verification, not grounds for fabricated success. Production credentials must never be committed.

# Codebase Map

# Target layout; verify actual paths during Phase 00/01 before using them. Avoid empty placeholder folders or creating modules before a feature requires them.

# \- src/features/scrape/ — four extraction modes, shared pipeline, mode contracts, job lifecycle, workspace and result views.

# \- src/features/<domain>/ — other approved domains, e.g. account/auth or history when separation is justified.

# \- src/routes/ — thin TanStack Router file-based routes and API handlers.

# \- src/components/ui/ — reused shared design-system primitives with no domain logic.

# \- src/db/ — Drizzle schema and PostgreSQL access.

# \- src/lib/ — genuine shared infrastructure.

# \- docs/ — phase audit, decisions and architecture documentation as needed.

# Phase Handoff

# Report phase status (complete, partial, blocked), changes, evidence, actual verification results, any unavailable integration checks, commit/remote status, remaining risks, and readiness for the next phase. Never call a phase fully verified while a required acceptance check is blocked.

