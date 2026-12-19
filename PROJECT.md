# Crawlsel

## Product

Crawlsel is a website extraction SaaS for developers and designers who need useful, inspectable website artifacts. It is a new application built using selectively reused code from the owner's prior projects, not a wholesale rebrand or fork.

The first release focuses on four extraction workflows from a shared URL-based workspace. Users should be able to configure extraction, follow real progress, inspect results and export the appropriate artifact. Persisted history and account-level access are part of the planned application.

## Feature scope

| Mode | Expected result |
| --- | --- |
| Crawl Website | A bounded crawl of accessible pages, page inventory and exploration, visual sitemap and website blueprint where supported by the reference implementation. |
| Generate DESIGN.md | A measured design-system extraction with inspectable visual tokens/components and a canonical Markdown document, with AI enrichment where appropriate. |
| Scrape HTML | Extracted page HTML, visual preview and source inspection, copy/download output. |
| Scrape Images | Discovered image assets, thumbnails, metadata, filtering, source inspection and permitted downloads. |

Shared behavior: mode-specific configuration, genuine job progress, useful error and partial-result states, result inspection, history and account-level ownership. Preserve reference-supported details such as viewport/theme selection and output variants rather than inventing new controls. During Phase 00, enumerate the precise existing behavior from source and flag gaps or ambiguities.

No generic chat product, visual website builder or unrelated AI tools are part of this scope. Monetization, quotas, API access for third parties, admin capabilities and payment integration require separate product decisions. Do not assume that every feature in a reference repository belongs in Crawlsel.

## Sources of truth

| Source | Use |
| --- | --- |
| [Everythings Vibe (EVVibe)](https://github.com/ghazyAlghifari508/everythings-vibe) | Primary implementation reference: workspace, four extraction modes, parameters, results, job lifecycle, extraction engine, history, shared components and contracts. |
| [Docrivo](https://github.com/ghazyAlghifari508/docrivo) | Secondary reference: relevant UI/theme implementation and reusable code that fits Crawlsel. Does not override EVVibe's product behavior. |
| [Brainfish AI](https://brainfishai.com/) | Visual inspiration only. The local DESIGN.md governs Crawlsel's own visual identity; do not reproduce proprietary interfaces or assets. |
| [Specenter](https://github.com/ghazyAlghifari508/specenter) and [ZonaLLM](https://github.com/ghazyAlghifari508/zona-ai) | Optional references for existing 9Router integration if accessible and relevant; not required architectural dependencies. |

Access references directly via GitHub. Do not create permanent reference folders inside this project. Determine current source revisions during the audit. Use actual source, not README claims alone, to establish migration candidates.

## Technical direction

Preferred starting stack:

- TanStack Start, React, TypeScript and Bun for the web application and package management.
- Preserve the relevant EVVibe UI implementation and apply DESIGN.md, rather than selecting an unrelated new component system.
- Reuse verified EVVibe extraction and browser automation logic where suitable; Playwright is the initial browser automation candidate.
- Vercel AI SDK with the existing 9Router OpenAI-compatible integration pattern. Use AI only where it adds value, particularly DESIGN.md enrichment.
- PostgreSQL, Drizzle and Better Auth are preferred candidates for persistence and authentication; confirm their fit during the source audit.

These are technical direction, not verified compatibility results. Phase 00 must check the existing dependencies, Bun compatibility, browser execution, AI model capabilities, job lifecycle and migration effort before implementation. A separate Node.js worker, durable job queue, object storage (including R2), Pino or other infrastructure may be selected when justified; they are not automatic requirements.

Performance means real responsiveness, bounded resource usage and reliable extraction under realistic workloads, not simply choosing Bun or claiming a faster framework. Measure representative workloads before making performance claims.

## Phase roadmap

| Phase | Objective |
| --- | --- |
| P00 | Audit source repositories and define the selective migration blueprint. No application implementation. |
| P01 | Establish project foundation and visual system. |
| P02 | Migrate shared extraction engine, job lifecycle and security boundaries. |
| P03 | Build extraction workspace and shared progress/result navigation. |
| P04 | Deliver Scrape HTML end to end. |
| P05 | Deliver Generate DESIGN.md end to end, including relevant 9Router integration. |
| P06 | Deliver Scrape Images end to end. |
| P07 | Deliver Crawl Website end to end. |
| P08 | Complete authentication, history and account functionality. |
| P09 | Monetization and administration, only after product decisions. |
| P10 | Integrate and harden the product. |
| P11 | Prepare and verify production deployment and release. |

The roadmap is a proposed delivery sequence, not a claim of implementation status. Establish job ownership and access boundaries before exposing user data; P08 completes account-facing functionality rather than introducing security for the first time. Do not expose unfinished extraction endpoints publicly.

## Open decisions

- Hosting target, runtime split, browser isolation, job persistence and artifact retention.
- Authentication methods, storage provider and extraction limits.
- Pricing, credits, payment processing, administration and third-party API access.

Resolve only decisions needed for the current phase. See AGENTS.md for implementation rules and DESIGN.md for UI rules.
