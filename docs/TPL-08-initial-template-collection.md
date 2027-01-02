# TPL-08 — Initial Template Collection and Content Readiness

## 1. Executive summary

The initial collection was prepared entirely through Crawlsel's existing TPL-06/TPL-07 ingestion services: **12 drafts** (6 DESIGN.md, 6 HTML), each with a preserved source artifact, validated structured data or prepared preview, a 1440×900 catalog screenshot, verified metadata and recorded license/rights notes. Ten drafts pass every server-side publication requirement; two project-owned/admin-provided drafts are held by the redistribution gate (`REDISTRIBUTION_NOT_PERMITTED`) because their asset rights are not confirmed for catalog redistribution.

**Nothing was published.** Publication requires explicit project-owner approval, which was not granted in this phase. The public catalog therefore returns 0 items, which is the truthful state.

No extraction jobs were run and no credits were consumed: all HTML/DESIGN.md resources came from MIT-licensed Start Bootstrap repositories (verified per revision), the project-owned Northlight showcase, and an administrator-provided ZIP.

## 2. Final phase status

**Technical preparation: COMPLETE.**
**Collection readiness: READY FOR REVIEW (10 ready, 2 blocked by rights).**
**Publication: NOT PERFORMED (by policy).**

## 3. Initial repository state

- Branch `main`, HEAD `de3ee3a` (`docs(templates): document extraction-to-template integration`), clean tree except user-owned modifications to `docs/prompts/p1.md`…`p5.md`, which were preserved untouched.
- PostgreSQL reachable; R2 artifact storage configured and readable/writable through the existing store.
- Migration ledger showed `0000`–`0004` applied while `0005`/`0006` were pending, so the database lacked `design_language`/`templates` columns used by current code. The pending repository migrations were applied (additive, repo-supplied DDL) before ingestion; no schema was hand-edited. This is environment drift, not a code change.

## 4. Previous-phase prerequisite verification

| Phase | Verified against real code |
| ----- | -------------------------- |
| TPL-01 | `decideTemplateAccess` + `resolveTemplateViewer` rule set (guest/member/admin; drafts admin-only; guests answered before template lookup). |
| TPL-02 | `listCatalog` projection, type/category filters, search over name/description/tags, `listRelatedTemplates` bounded to 4 by type + shared category/tag. |
| TPL-03 | `parseTemplateDesignMarkdown`, `templateDesignDataSchema` v2, `validateDesignMdTemplate` freshness check against the active source hash. |
| TPL-04 | `getTemplateDetail` DESIGN.md branch, `projectTemplateDesignPresentation`, `buildTemplateCopyPrompt`, download of `design_md`. |
| TPL-05 | `handleTemplatePreviewRequest`, `prepareTemplatePreview` sanitization, `standalonePreviewDocument`, `buildHtmlCopyPrompt`, device viewports. |
| TPL-06 | `createTemplateDraft`, `ingestTemplateResource`, `ingestDesignMarkdown`, `ingestHtmlArchive`, archive allowlist (`ALLOWED_EXTENSION_MIME`), thumbnail rules. |
| TPL-07 | `inspectOwnedExtractionBundle`, extraction eligibility, creation intents (not used; no extraction authorised). |

## 5. Collection target

Suggested 6 DESIGN.md + 6 HTML across six categories. The codebase exposes five categories (`saas`, `portfolio`, `ecommerce`, `editorial`, `agency`) — `product` does not exist — so the distribution was adapted rather than inventing a category.

## 6. Actual authorized resource availability

| Priority source | Available | Used |
| --------------- | --------- | ---- |
| Project-owner provided resources | Kedai Lereng ZIP (3 HTML pages), `portfolio-v2-assets.zip` (images only) | Kedai Lereng → 1 DESIGN.md |
| Project-owned site | Northlight showcase (10 pages, CSS, fonts, photos) | Northlight → 1 DESIGN.md |
| Existing Crawlsel extractions | 2 HTML + 2 DESIGN.md (`insforge.dev`, `faizintifada.com`) | **Not used** — third-party sites, redistribution unverified |
| Verified OSS themes | 6 Start Bootstrap MIT repositories (SHA-locked) | 5 themes → 4 DESIGN.md + 5 HTML |
| Original approved resources | none beyond the above | — |

## 7. Candidate acquisition methods

- Manual upload path (`ingestTemplateResource`) for every artifact: DESIGN.md, ZIP package, thumbnail.
- Draft creation via `createTemplateDraft` (strict Zod input, no direct SQL inserts, no R2 key construction).
- All templates kept `draft`; no call to `changeTemplateStatus`.

## 8. Resource licensing review

| Resource | License | Reference | Notes |
| -------- | ------- | --------- | ----- |
| startbootstrap-agency `b2d5d5c` | MIT | repo `LICENSE`, compiled CSS header | demo images ship in the MIT repo without a separate per-asset file |
| startbootstrap-freelancer `5bc65b4` | MIT | same | demo illustrations/avatar likewise |
| startbootstrap-grayscale `d974402` | MIT | same | demo photography likewise |
| startbootstrap-shop-homepage `fb3a490` | MIT | same | product images are remote placeholder URLs, not bundled |
| startbootstrap-clean-blog `1ebc4f8` | MIT | same | header imagery bundled |
| startbootstrap-creative `b1762d8` | MIT | same | portfolio photography bundled |
| Northlight | Project-owned HTML/CSS | `docs/showcase/manifest.md` | fonts SIL OFL 1.1; photos Unsplash License, showcase-scoped |
| Kedai Lereng | No notice | archive README (ZonaLLM-generated) | redistribution unverified |

HTML5 UP was unreachable from this environment (`curl` returned 000), so no HTML5 UP asset was used or assumed redistributable. No Astro theme was acquired: Start Bootstrap already supplied verified MIT resources, so no unverified catalog was consulted for assets.

## 9. Extraction budget assessment

- Configured mode: live R2 + Cloudflare browser provider (paid sessions) with unchanged worker concurrency.
- 0 extraction jobs planned or executed; 0 browser sessions; 0 AI synthesis requests.
- Reusable artifacts existed (4 admin extractions) but their sites' redistribution rights are unresolved, so they were not converted into templates.
- Credits consumed by this phase: **0**.

## 10. Actual extraction operations performed

None.

## 11. Actual extraction costs

0 credits, 0 provider sessions. Template preparation used only local services (`createTemplateDraft`, `ingestTemplateResource`) and local Chromium for screenshot production (content asset generation, not application browser QA).

## 12. DESIGN.md preparation results

Six original implementation-ready documents were authored from the actual tokens of each source and ingested through `ingestDesignMarkdown` with `origin: "authored"`:

| Document | Parser state | Structured data | Notable source |
| -------- | ------------ | --------------- | -------------- |
| Northlight Editorial Journal | `valid` | v2, 16 colors, 7 type steps, 14 spacing, 4 radii, 4 components, 8 guidelines | `site.css` custom properties |
| Kedai Lereng Coffee | `valid` (conflict `--line` normalized) | v2, 19 colors, 11 type steps, 13 spacing, 5 radii | inline CSS of the prototype |
| Agency Bold Yellow | `valid` | v2, 16 colors, 6 type steps | compiled Bootstrap overrides |
| Freelancer Flat Teal | `valid` | v2, 10 colors, 5 type steps | compiled Bootstrap overrides |
| Grayscale Dark Teal | `valid` | v2, 17 colors, 5 type steps | gradients + token overrides |
| Creative Coral Launch | `valid` | v2, 11 colors, 5 type steps | token overrides |

All six avoid internal diagnostics, model identifiers and measurement counts. Original bytes are stored unmodified; the `design_data` artifact is derived and hash-linked to the source.

## 13. HTML preparation results

Five Start Bootstrap themes were packaged from their `dist/` output and ingested with `ingestHtmlArchive`:

| Template | Archive | Entry | Preview assets |
| -------- | ------- | ----- | -------------- |
| Agency Bold Yellow Site | 24 entries, 1.0 MB | `index.html` | 23 |
| Freelancer Teal Site | 10 entries, 187 KB | `index.html` | 9 |
| Grayscale Launch Site | 8 entries, 1.1 MB | `index.html` | 7 |
| Creative Coral Site | 16 entries, 1.5 MB | `index.html` | 15 |
| Shop Homepage Grid | 3 entries, 34 KB | `index.html` | 2 |
| Clean Blog Editorial | 11 entries, 5.9 MB | `index.html` (4 HTML pages) | 7 |

Archives follow the existing contract: `js/`, `README.md`, `LICENSE` and `.txt` entries are not accepted by `ALLOWED_EXTENSION_MIME`, so they are absent; every accepted entry is byte-preserved. Multi-page themes keep all HTML pages, and `index.html` is the chosen entry.

## 14. Screenshot preparation

All 12 templates have a 1440×900 raster thumbnail:

- 5 Start Bootstrap themes and Kedai Lereng were rendered with local headless Chromium and captured at 1440×900 (JPEG q82).
- Northlight reuses the existing project-owned `public/showcase/northlight-hero.webp`.
- Each capture was verified deterministically: applied body/heading fonts, non-white brand backgrounds where applicable, non-empty heading text, zero broken images and zero console errors. Kedai renders without the stray `X`.

No browser chrome, badges or overlays were added.

## 15. Metadata quality

Every template has a unique slug, specific short description, category from the real vocabulary, 5 tags, author, source URL (except Kedai, which has none), SPDX-style license ID, license notes, and an alt-text thumbnail description. No popularity, download counts, compatibility claims or endorsements were fabricated.

## 16. Artifact integrity

- `design_md` downloads are byte-identical to the ingested source (SHA-256 verified for all 6).
- `html_package` downloads are byte-identical to the ingested ZIP (SHA-256 verified for all 6).
- Inline source content length equals the stored artifact length for every template.
- 109 artifact rows, 105 active (4 superseded from re-ingestion during iteration), all stored under template-scoped private keys by the existing store.
- Original extraction artifacts were not touched.

## 17. Draft creation results

12 drafts, 0 published, 0 unpublished. All created by `createTemplateDraft` with `createdBy`/`updatedBy` set to the verified administrator.

## 18. Publication readiness

`evaluatePublication` run against each draft with the real validators:

- 10 templates: `[]` (no issues) — publication would succeed if approved.
- `northlight-editorial-journal`, `kedai-lereng-coffee`: `REDISTRIBUTION_NOT_PERMITTED`.

## 19. Actual publication status

**Not published.** No `changeTemplateStatus` publish call was made; owner approval was not granted. Public catalog: 0 items, 0 total.

## 20. Catalog integration verification

- `listCatalog` returns 0 items while all templates are drafts (published-only filter holds).
- Admin list returns 12; type filter gives 6/6; category filter returns 2 editorial; search `teal` returns 3.
- Thumbnail resolution (`getTemplateMedia`) returns the correct active artifact with 1440×900 dimensions.
- No source artifact is loaded while listing (projection is explicit).

## 21. DESIGN.md detail verification

For all 6 design drafts: `detail.type === "design_md"`, `designData` present, `presentation` present, `source.content` complete, download SHA matches, copy prompt built (`11,641` chars for Agency, inline markers present), related templates query executes (0 because nothing is published).

## 22. HTML detail verification

For all 6 HTML drafts: `detail.type === "html"`, `package` links the ZIP, `previewAvailable` true, `handleTemplatePreviewRequest` returns HTTP 200 for admin on every template, source content complete, ZIP download SHA matches, HTML copy prompt references the 32 real file paths for Agency.

## 23. Administrator integration

`getTemplateForAdmin` returns publication issues identical to `evaluatePublication` for all 12 drafts, `archiveInfo` for HTML and `designReview` for DESIGN.md. No new admin UI was added; no bulk publish.

## 24. Existing components reused

`createTemplateDraft`, `updateTemplate`, `ingestTemplateResource`, `ingestDesignMarkdown`, `ingestHtmlArchive`, `inspectHtmlArchive`, `prepareTemplatePreview`, `validateTemplateArtifact`, `evaluatePublication`, `PUBLICATION_VALIDATORS`, `getTemplateDetail`, `getTemplateDownload`, `getTemplateMedia`, `getTemplateForAdmin`, `listCatalog`, `listRelatedTemplates`, `listTemplatesForAdmin`, `handleTemplatePreviewRequest`, `buildTemplateCopyPrompt`, `buildHtmlCopyPrompt`, `projectTemplateDesignPresentation`.

## 25. Relevant upstream sources and licenses inspected

- `StartBootstrap/startbootstrap-agency` @ `b2d5d5c` (MIT)
- `StartBootstrap/startbootstrap-freelancer` @ `5bc65b4` (MIT)
- `StartBootstrap/startbootstrap-grayscale` @ `d974402` (MIT)
- `StartBootstrap/startbootstrap-shop-homepage` @ `fb3a490` (MIT)
- `StartBootstrap/startbootstrap-clean-blog` @ `1ebc4f8` (MIT)
- `StartBootstrap/startbootstrap-creative` @ `b1762d8` (MIT)
- HTML5 UP: site unreachable from this environment; no resource used.

## 26. Changed files

Tracked changes in this phase:

- `docs/TPL-08-collection-manifest.md` (new)
- `docs/TPL-08-initial-template-collection.md` (new)

No application source was modified. Draft content lives in PostgreSQL/R2 through the existing services, not in repository files. All packaging/screenshot/verification scripts were throwaway `.data/` artifacts (git-ignored) and were removed.

## 27. Actual verification commands and results

| Command | Result |
| ------- | ------ |
| `bunx tsc --noEmit` | pass (exit 0) |
| `bunx --no-install biome check src/features/templates` | pass, 6 pre-existing infos, 0 errors |
| `bunx --no-install vitest run src/features/templates/services/publication.test.ts src/features/templates/services/artifact-rules.test.ts` | 13 passed |
| `bunx --no-install vitest run src/features/templates/services/catalog.integration.test.ts src/features/templates/services/design-ingestion.integration.test.ts` | 12 passed |
| `bunx --no-install vitest run src/features/templates/services/delivery.integration.test.ts src/features/templates/services/lifecycle.integration.test.ts` | 21 passed |
| `bunx --no-install vitest run src/features/templates/services/html-preview-runtime.integration.test.ts` | 1 passed |
| `bun run build` | success |
| Parser check over 6 documents | 6 × `valid`, 0 conflicts, 0 warnings |
| Archive inspection over 7 archives | 7 × `OK` |
| Integration pass over 12 drafts | 12 × download SHA match, 200 preview, access denied to guest/member |

## 28. Manual visual acceptance checklist

Recorded as **PENDING** — no automated browser QA was run against the application UI, per the phase rules.

- Public catalog: pending (currently empty by design, so catalog cards cannot be visually reviewed).
- DESIGN.md detail: pending manual check of specimens and typography.
- HTML detail: pending manual check of device modes, fullscreen, standalone preview.
- Administrator management: pending manual check of editor, review and replacement flows.
- Responsive behaviour: pending.

What *was* verified visually and deterministically is the content itself: every thumbnail renders the real template with correct fonts/colors and no defects.

## 29. Remaining content requirements

- 2 more publishable DESIGN.md templates to reach 6 publishable DESIGN.md: both rights-blocked drafts are DESIGN.md, so 4 of 6 DESIGN.md are currently publishable while all 6 HTML drafts are.
- Missing categories if the two blocked drafts stay blocked: `ecommerce` and `editorial` lose their DESIGN.md coverage.
- Kedai Lereng has no HTML template counterpart.

## 30. Blockers and unresolved permissions

1. **Northlight photos**: Unsplash License cleared only for the landing showcase; catalog redistribution of the photographs is unconfirmed.
2. **Kedai Lereng**: administrator-provided archive has no license or copyright notice; explicit redistribution grant needed.
3. **Script-dependent behaviours**: the TPL-05 preview is script-free, so navbar scroll states, portfolio modals, lightbox and contact forms do not run in preview. Static layout/styling is accurate. This is a documented preview limitation, not a broken template.
4. **CDN dependencies**: Bootstrap CSS/some assets load from CDNs in upstream HTML (fonts, Font Awesome, lightbox); preview blocks them, so typography falls back in the preview.
5. **Migration drift**: DB required migrations `0005`/`0006` to be applied; any other environment without them will fail DESIGN.md ingestion the same way.

## 31. QA-03 handoff

- Verified acquisition paths: manual upload service for DESIGN.md, ZIP archive and thumbnail; extraction path inspected but intentionally not exercised.
- Prepared resources: 12 drafts with complete artifact sets, all unpublished.
- Authorization boundaries confirmed: guest → sign-in, member → 404 on drafts, admin → full access; downloads scoped by template id; preview requires `open` access; standalone preview also requires auth.
- Preview restrictions: scripts, forms, external requests blocked; static fidelity verified by the TPL-05 runtime test.
- Artifact ownership: every artifact row is template-scoped; no public R2 URL is exposed.
- Publication state: all drafts; public catalog empty.
- Unverified browser-runtime behaviour: manual visual acceptance above is still PENDING.
- Defects to review: none newly introduced; migration drift is environmental and now resolved locally.

## 32. Atomic commit hashes

- `4e55a98` — `docs(templates): prepare initial collection manifest`
- `49bdcd5` — `docs(templates): document collection readiness and verification`

Both committed on `main` and pushed to `origin` (remote HEAD `49bdcd54f2f1c0a80f8692a068751a60004d96ab`).

## 37. Required collection summary

| Metric | Value |
| ------ | ----- |
| Target DESIGN.md templates | 6 |
| Target HTML templates | 6 |
| Authorized DESIGN.md resources available | 6 |
| Authorized HTML resources available | 6 |
| DESIGN.md drafts created | 6 |
| HTML drafts created | 6 |
| Templates ready for review | 12 |
| Templates ready for publication | 10 |
| Templates actually published | 0 |
| Candidates blocked by licensing | 2 (Northlight photo scope, Kedai no grant) |
| Candidates blocked by missing resources | 0 |
| Candidates blocked by preview compatibility | 0 (Shop Homepage has a documented image limitation) |
| New extraction jobs executed | 0 |
| Credits consumed | 0 |
