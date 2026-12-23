# UI-03 - Complete Application UI Redesign & UX Refinement

## A. Final status

Complete. Manual visual and interaction evaluation remains with the user; no browser QA was performed.

## B. Application audit

| Route / interface | Purpose | Previous problems | Implemented improvement |
| --- | --- | --- | --- |
| `/` landing | Product entry | Generic AI marketing hero | Rebuilt in UI-02; shell and primitives shared with the app |
| `/scrape` workspace | Configure and start an extraction | Cream card around the whole form, marketing heading, thick outlines | Composer-first elevated panel, underline mode tabs, schema-driven advanced disclosure, credit estimate, entitlement strip |
| `/scrape/$id` detail | Follow and inspect one extraction | Generic "Result" titles, inconsistent borders, mixed densities | Unified detail header (status tag, mode, start time), honest progress, mode-specific result viewers |
| `/scrape/history` | Find and manage previous work | Eyebrow, large rows, weak filtering hierarchy | Compact hairline list, mono filters, selection bar, pagination, contextual delete |
| `/pricing` | Compare plans and check out | Thick-bordered cards, eyebrow and italic emphasis, one unsupported benefit | Wonder-style plan cards and tables from the canonical catalog; corrected the false ZIP export claim |
| `/sign-in` | Authenticate | Topographic decoration and marketing headline | Focused single-action card with official Google mark and an honest provider-unavailable state |
| `/account` | Profile, session, billing | Eyebrow and emphasis, stacked cards with mixed hierarchy | Account, session and billing sections with consistent labels, actions and table density |
| `/admin`, `/admin/users`, `/admin/users/$userId`, `/admin/payments`, `/admin/jobs` | Operations | Inline-style sprawl, mixed billing classes, generic hero | Shared admin shell, hairline nav, unified tables/forms, styles extracted to `admin.css` |
| Not found, pending and error states | Recover from missing or failed routes | Generic presentation | Consistent `Notice` states with an explicit next action |

## C. Reference research

- **Wonder**: dense panel hierarchy, hairline separators, mono metadata, restrained accent use, and the distinction between a document surface and an inspector. The application adapts this to extraction rather than copying the canvas.
- **Linear**: information density without clutter, clear active states, and a single primary action per view.
- **Raycast**: interaction quality over decoration; keyboard-first tab lists and menus.
- **Firecrawl / Browserbase**: results are presented as real artifacts with honest metadata, not marketing cards.
- **Apify**: compact tables and status labels for operational data.

No interface was copied wholesale. No sidebar, layers panel or inspector was added merely because Wonder has one; the two-pane DESIGN.md view and crawl explorer exist because their data needs them.

## D. Application shell

- Sticky 64px header with the original Crawlsel mark, primary navigation (Workspace, Pricing, History when signed in), and either the account menu or a Sign in action.
- Active state comes from the router (`data-status="active"`), not duplicated state.
- On narrow screens the header wraps into two rows instead of hiding destinations.
- No oversized branding, workspace selector, breadcrumb duplication, promotional banner or upgrade button was added.
- Page widths: 1280px shell, 672px reading measure, 960px detail measure where appropriate.

## E. Workspace and composer

- Four modes remain: Scrape HTML, Generate DESIGN.md, Scrape Images, Crawl Website, ordered by the shared registry order and disabled when the server registration is unavailable.
- One form serves all modes. Only the active mode's settings object is read or written, so settings cannot leak between modes.
- The URL field keeps the scheme segment, the input and the submit action in one control, with a single primary action.
- Mode-specific options live in an advanced disclosure built from the authoritative request schemas (bounds are probed, not restated).
- The cost line uses `estimateExtractionCredits`; the entitlement strip shows the real plan, available/reserved credits, active jobs and crawl cap.
- Auth notice, unavailable-mode notice, field errors, pending state and idempotent submission are preserved.
- `mode`, `url`, `maxPages`, `viewport` and `theme` can arrive from the landing composer and prefill the form; only settings valid for the selected mode are applied.

## F. Extraction result interfaces

- **HTML**: segmented Visual / HTML Source tabs; sandboxed DOM preview (`sandbox=""`), real screenshot when present, bounded tokenized source with line numbers, copy and download of the complete artifact. No unsafe live renderer was added.
- **DESIGN.md**: inspector and document panes with a section index; mobile tab switching; viewport/theme context filtering; rendered Markdown and raw source; enrichment status and bounded retry; copy, download and agent-prompt actions. Unverified values stay explicitly labelled and confidence is never promoted.
- **Images**: gallery with format and type filters, 12-per-batch loading, real metadata, source disclosure, per-image download/open/copy, and truthful partial or all-failed summaries grouped by typed cause. No unsupported selection or bulk operations were invented.
- **Crawl**: overview counters from persisted pages, interactive sitemap with zoom/pan/fit and keyboard support, searchable/filterable inventory, lazily loaded page explorer, and website blueprint download. No fabricated page relationships or HTTP statuses.

## G. Supporting pages

History, account, session, billing, pricing, authentication and system states were restyled and, where needed, recomposed. Admin pages received the same shell and table system. Existing settings were not expanded with invented fields.

## H. Copywriting

Removed decorative eyebrows and italic emphasis from the main pages, replaced the generic "Result" headings with format-specific ones, corrected the pricing claim that advertised ZIP export, tightened admin navigation, and kept technical error detail behind an explicit disclosure so useful errors stay visible without exposing internals.

## I. Anti-slop improvements

Removed default card wrappers and nested cards, the lime/cream/mint palette, thick black outlines, hard offset shadows, arbitrary pill badges, repeated eyebrow labels, decorative emphasis, the robot icon (replaced by a terminal icon), and oversized empty containers. Status pills and cards remain where they carry functional meaning.

## J. Motion and interaction

Mode tab underlines, advanced-panel reveal, account menu pop, dialog enter, progress-width transitions, sitemap node and tab transitions, and hover states on interactive rows. All use the shared easing/duration tokens and are disabled or collapsed under `prefers-reduced-motion`. No page-entry fades, floating objects, bouncing controls, fake progress or scroll hijacking were added.

## K. Design system consistency

Every route consumes `tokens.css` and the shared classes in `globals.css`. The legacy lime/cream/mint palette and Geist/Fraunces fonts were removed. There is one design system, not one per extraction mode, and no separate marketing system.

## L. Functionality preservation

No extraction engine, browser provider, queue, worker, PostgreSQL schema, Drizzle migration, Better Auth logic, authorization policy, credit ledger, subscription policy, Midtrans integration, webhook verification, R2 storage, 9Router or AI enrichment behavior was modified. Route contracts, server functions and data models were left intact. The existing integration and unit tests were run to confirm behavior.

## M. Technical verification

- `tsc --noEmit`: pass.
- `biome check src`: pass.
- `vite build`: pass.
- `knip`: pass.
- Dev-server SSR check: `/`, `/scrape`, `/scrape/history`, `/pricing`, `/sign-in` = 200; `/account`, `/admin` = expected 307 when signed out; unknown route = 404.
- Workspace prefill check: `/scrape?mode=crawl&url=https%3A%2F%2Fexample.com&maxPages=20` rendered the URL and the 20-credit reservation.
- Focused UI suites: 45 + 49 tests passed.
- Unit suite after UI-03 (`vitest run --exclude "**/*.integration.test.ts"`): 68 files and 411 tests passed.
- Full suite (run before UI-03): 543 of 544 passed; the one failure is the environment-bound `images/handler.recovery.integration.test.ts` hook timeout, which also fails standalone and is unrelated to UI changes.

## N. Remaining limitations

- Responsive layouts, contrast and interaction states are implemented but not visually verified; browser QA was explicitly out of scope.
- `interDigits` is approximated with Inter Variable plus the `salt` feature; Uncut Sans is the real Fontsource family.
- The reference ships light and dark themes; Crawlsel implements the dark theme only, because the captured reference is dark and the app has no theme switch.
- The landing showcase uses clearly labelled example documents; there are no real image or crawl artifacts in the repository to display.
- Admin screens were verified statically and by typecheck/build, not visited visually.
- Dense technical surfaces (crawl sitemap, source viewer, billing tables) rely on controlled scrolling at narrow widths.
- Any deeper UX change that needs new backend data (for example richer crawl relationship data) is left as a future task.

## O. Repository status

Commits:

- `9a8b6b7 feat(ui): redesign extraction workspace and result interfaces`
- `f0af854 refactor(ui): redesign account billing authentication and admin interfaces`

Unrelated user-owned working-tree changes (`DESIGN.md`, `docs/prompts/*`, `DESIGN.html`) were preserved and not committed. Nothing was pushed.
