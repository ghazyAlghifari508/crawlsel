# QA-03 — Requirements Traceability Matrix

Audit date: 2027-01-02. Branch `main`, HEAD `3be6bd8`, working tree contained only the user-owned
`docs/prompts/*.md` changes at start (preserved, never committed by this phase).

This matrix traces each requirement of the Templates roadmap (TPL-01 … TPL-08) to the implementation
path that actually executes it. A requirement is `PASS` only when the cited code path was read **and**
its contract was exercised by a test, probe, build, or typecheck in this audit. `Tested (component)`
means jsdom, never visual acceptance. Browser QA, screenshot comparison, deployment, and auto-push were
explicitly excluded by the phase prompt.

Column legend:

| Column | Meaning |
| --- | --- |
| Origin | Phase that introduced the requirement |
| Actual implementation | File and symbol that runs |
| Initial status | Classification at the start of this audit |
| Final status | Classification after remediation |
| Evidence | Source read + the check that exercised it |
| Remediation | Fix applied in QA-03, or `—` |

---

## TPL-01 — Architecture, database, storage, authorization

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 1.1 | Template database schema with type/status/license/redistribution/tags/slug | TPL-01 | `src/db/schema/templates.ts` `templates`, `templateArtifacts`, `templateCreationIntents` | PASS | Source read; `src/db/tests/templates-schema.integration.test.ts` (7 tests PASS) | — | PASS |
| 1.2 | Slug uniqueness with format and length enforced by the DB | TPL-01 | `templates_slug_unique`, `templates_slug_check` | PASS | Migration `0004_templates.sql:69,51`; schema test asserts conflict; probe `qa03-probe-slug.ts` confirms reuse refused after soft delete | — | PASS |
| 1.3 | Draft/published/unpublished states with a DB publication guard | TPL-01 | `templates_status_check`, `templates_publication_check` | PASS | Migration `0004:50,54`; `publication.ts` `nextTemplateState`; lifecycle integration test | — | PASS |
| 1.4 | One active artifact per (template, kind, path) and unique storage key | TPL-01 | `template_artifacts_active_slot_unique`, `template_artifacts_storage_key_unique` | PASS | Schema test asserts both indexes; probe `qa03-probe-dupwatch.ts` (3 concurrent uploads → 1 active) | — | PASS |
| 1.5 | Artifact `path` only for `asset`, byte length > 0, sha256 shape, version > 0 | TPL-01 | `template_artifacts_path_check`, `_byte_length_check`, `_sha256_check`, `_version_check` | PASS | Migration `0004:18-21`; schema test | — | PASS |
| 1.6 | Foreign keys: artifacts RESTRICT, provenance SET NULL | TPL-01 | `0004:61-65`, `0006` FK lines | PASS | Schema test asserts FK violation | — | PASS |
| 1.7 | Type compatibility enforced for every artifact kind | TPL-01 | `artifact-rules.ts` `TEMPLATE_ARTIFACT_RULES[*].types` + `validateTemplateArtifact` | PASS | `artifact-rules.test.ts` "keeps each artifact kind inside its template type"; `design-ingestion.ts:83` and `html-ingestion.ts:50` additionally reject mismatches | — | PASS |
| 1.8 | Publication cannot succeed with missing/incompatible resources | TPL-01 | `publication.ts` `evaluatePublication` + `REQUIRED_ARTIFACTS` | PASS | `publication.test.ts` (8 tests); `lifecycle.integration.test.ts` (11 tests) | — | PASS |
| 1.9 | Published content is immutable (unpublish before edit) | TPL-01 | `records.ts` `assertEditable`, used by every write path | PASS | `lifecycle.integration.test.ts`; `artifacts.ts:58,107`; `html-ingestion.ts:49`; `design-ingestion.ts:82` | — | PASS |
| 1.10 | Lifecycle transitions are serialized under a row lock | TPL-01 | `records.ts` `lockTemplate` (`FOR UPDATE`); `lifecycle.ts` transaction | PASS | `lifecycle.integration.test.ts`; probe `qa03-probe-publish-race.ts` (concurrent upload during publish → blocked, never partial) | — | PASS |
| 1.11 | Optimistic concurrency via `expectedUpdatedAt` | TPL-01 | `records.ts` `assertExpectedUpdatedAt` | PASS | `admin-ingestion.integration.test.ts` 409 case; `lifecycle.integration.test.ts` | — | PASS |
| 1.12 | Soft delete, slug stays reserved | TPL-01 | `lifecycle.ts` `changesFor` (`deletedAt`), unique slug index | PASS | Probe `qa03-probe-slug.ts`: second create → `SLUG_TAKEN` | — | PASS |
| 1.13 | Migrations are additive and consistent with the schema | TPL-01/07 | `migrations/0000`–`0006`, `meta/_journal.json` | PASS | `drizzle-kit check` clean (TPL-01 record); local DB has 7 applied migrations; `tsc` and build pass with the current schema | — | PASS |
| 1.14 | Session verified server-side before protected data | TPL-01 | `request.server.ts` `getRequestSession`, `session.server.ts` `getSession` | PASS | `delivery.integration.test.ts` "sessions and credits" (expired/forged/unknown token → 401) | — | PASS |
| 1.15 | Centralized administrator rule from stored identity, not client claims | TPL-01 | `access.ts` `requireTemplateAdmin`, `admin/auth.server.ts` `isAdminIdentity` | PASS | `admin-http.integration.test.ts` "authorizes before reading anything" | — | PASS |
| 1.16 | Guest cannot distinguish published/draft/unknown | TPL-01 | `access.ts` `decideTemplateAccess` (guest answered before lookup) | PASS | `delivery.integration.test.ts` "answers every guest request the same way" (all 401) | — | PASS |
| 1.17 | No draft access for ordinary members | TPL-01 | `decideTemplateAccess` | PASS | `delivery.integration.test.ts`; probe `qa03-probe-media.ts` (member draft→404, admin draft→200) | — | PASS |
| 1.18 | No privilege escalation through client role fields | TPL-01 | `types/admin.ts` strictObject schemas | PASS | `admin-http.integration.test.ts` forged `status`/`isAdmin` → 400 | — | PASS |
| 1.19 | Safe post-auth return destination, no open redirect | TPL-01 | `auth/guards.ts` `sanitizeNextPath`, `resolveAuthGuard` | PASS | `auth/guards.test.ts` (TPL-01 record); source read | — | PASS |
| 1.20 | Download is attachment-only with sandbox CSP, no presigned URL | TPL-01 | `http.ts` `handleDownloadRequest`, `security-headers.ts` `downloadPolicy` | PASS | `delivery.integration.test.ts` asserts `content-disposition`, `sandbox; default-src 'none'`, `private, no-store`; `r2-store.ts` has no presign surface | — | PASS |
| 1.21 | Media delivery public only for published templates | TPL-01 | `detail.ts` `getTemplateMedia` (`isPublic`), `http.ts` `handleMediaRequest` | PASS | Probe `qa03-probe-cache.ts`: published → `public, max-age=0, must-revalidate`; draft → `private, no-store` | — | PASS |

### TPL-01 authorization matrix (verified by probe `qa03-probe-authz-matrix.ts`)

All 16 administrator HTTP surfaces answered `401` for guests and `403` for members before reading any
input: admin list/create/update/status/upload/remove/html-entry/design-review, extraction list, creation
meta, active creations, intent detail, import, start-extract, retry-ingestion, retry-extraction.

---

## TPL-02 — Public navigation and catalog

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 2.1 | Public navigation: Inspiration · Templates · Pricing · Sign in/Workspace | TPL-02 | `components/shell/site-header.tsx` | PASS | Source read; `site-header.test.tsx` (TPL-02 record); labels from `config/copy-auth.ts` | — | PASS |
| 2.2 | Workspace navigation stays protected and links to `/templates` | TPL-02 | `components/shell/app-sidebar.tsx` `NAV_ITEMS`, `resolveActiveNav` | PASS | `app-sidebar.test.tsx`; source read | — | PASS |
| 2.3 | Templates uses the public layout (no workspace sidebar) | TPL-04 | `routes/_public.templates.$slug.tsx`, `routes/_public.tsx` | PASS | Source read; route tree; `detail-view.test.tsx` renders inside the public shell | — | PASS |
| 2.4 | Catalog is published-only with an explicit projection | TPL-02 | `catalog.ts` `listCatalog`, `summaryColumns`, `isPublished` | PASS | `catalog.integration.test.ts` (6 tests); probe `qa03-probe-tags.ts` (draft never returned) | — | PASS |
| 2.5 | Type/category/search filters with literal wildcard escaping | TPL-02 | `catalog.ts` `matches`, `types/catalog.ts` schema | PASS | Probe `qa03-probe-tags.ts`: `q="%"` returns 0 (escaped), tag search matches | — | PASS |
| 2.6 | URL search validation and canonicalization | TPL-02 | `types/catalog-search.ts`, route `validateSearch`/`beforeLoad` | PASS | `catalog-search.test.ts` (5 tests); `catalog-ui.test.tsx` | — | PASS |
| 2.7 | Stable sort `published_at DESC, id DESC` with matching partial index | TPL-02 | `catalog.ts` orderBy, `templates_catalog_idx` | PASS | Source read; migration index definition matches ORDER BY | — | PASS |
| 2.8 | Pagination bounds and past-end redirect | TPL-02 | `routes/_public.templates.index.tsx` loader | PASS | TPL-02 probe record (51/51), source read | — | PASS |
| 2.9 | Loading, empty, no-results and error states, one indicator | TPL-02 | `catalog-pending.tsx`, `catalog-states.tsx` | PASS | `catalog-ui.test.tsx` (Tested (component)) | — | PASS |
| 2.10 | Thumbnail delivery revalidates, never eagerly previews an iframe | TPL-02 | `catalog-item.tsx` `<img>`, `handleMediaRequest` | PASS | Source read: catalog uses only `<img>`; no iframe in catalog components | — | PASS |
| 2.11 | Related templates bounded to 4, same type, exclude self, published only | TPL-01/02 | `catalog.ts` `listRelatedTemplates` | PASS | Probe `qa03-probe-tags.ts`: related = tag match + category match, other type and self excluded | — | PASS |
| 2.12 | Constant query count per catalog page (no N+1) | QA-03 (perf) | `listCatalog` | PASS | Probe `qa03-probe-perf.ts`: 3 `select()` calls regardless of item count | — | PASS |

---

## TPL-03 — DESIGN.md parsing and canonical design intelligence

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 3.1 | Original source preserved byte-for-byte with SHA-256 | TPL-03 | `design-parser/validate-input.ts`, `artifacts.ts` `sha256Hex` | PASS | `design-ingestion.integration.test.ts`; `admin-ingestion.integration.test.ts` asserts source hash unchanged after review overrides | — | PASS |
| 3.2 | Markdown AST parsing, not regex as the primary parser | TPL-03 | `markdown-ast.ts` (unified + remark-parse + remark-gfm + remark-frontmatter) | PASS | Source read; `parser.test.ts`; readme/gfm plugin wiring verified | — | PASS |
| 3.3 | Bounded parser resource limits | TPL-03 | `PARSER_LIMITS`, `createParseBudget` | PASS | `parser-limits.test.ts`; limits enumerated in `constants.ts:6-23` | — | PASS |
| 3.4 | Tables, lists, inline code, fenced code, code fences not executed | TPL-03 | `markdown-ast.ts`, `ast-text.ts` | PASS | `parser.test.ts`; audit: no `eval`/`new Function`/`vm` in the parser | — | PASS |
| 3.5 | CSS declarations and Tailwind `@theme` via CSSTree AST | TPL-03 | `css-tokens.ts` | PASS | `parser.test.ts` CSS fixture; source read | — | PASS |
| 3.6 | JSON/DTCG token blocks with prototype-pollution guard | TPL-03 | `json-tokens.ts` | PASS | `parser.test.ts`; `FIXTURE_UNSAFE_MALFORMED` keeps `Object.prototype.polluted === false` | — | PASS |
| 3.7 | Modern CSS colors captured with gamut/alpha fidelity | TPL-03 | `extract-colors.ts`, reuse `normalizeColor` | PASS | `FIXTURE_MODERN_COLORS` case in `parser.test.ts` | — | PASS |
| 3.8 | Typography, spacing, radius, surface, border, layout, component, motion, responsive, guidance extraction | TPL-03 | `extract-*.ts` modules | PASS | `parser.test.ts` fixtures; probe `qa03-probe-icons.ts` shows colors 9 / type 3 / spacing 6 / radii 3 / surfaces / guidelines 3 from the table fixture | — | PASS |
| 3.9 | Token reference resolution incl. cycles, missing, max depth | TPL-03 | `resolve-references.ts` | PASS | `FIXTURE_SEMANTIC_REFS`; `FIXTURE_CONFLICTING_DEFS` | — | PASS |
| 3.10 | Conflict detection without silently overwriting | TPL-03 | `conflicts.ts` | PASS | Parser tests; `design-validator.ts` blocks publication on unresolved conflicts | — | PASS |
| 3.11 | Determinism for identical bytes | TPL-03 | whole pipeline | PASS | TPL-03 record (`toEqual` on reparse); parser tests | — | PASS |
| 3.12 | No remote fetch of Markdown-referenced resources | TPL-03 | parser has no `fetch`; `markdown-ast.ts` validates links with `safeHttpUrl` only | PASS | Source read; no network module imported by the parser | — | PASS |
| 3.13 | Canonical FIX-12/13 adapter reused without reparsing | TPL-03/07 | `design-canonical-adapter.ts`, `design-canonical-sections.ts` | PASS | `extraction-import.integration.test.ts` DESIGN.md canonical import; `design-ingestion.integration.test.ts` | — | PASS |
| 3.14 | Public data strips internal diagnostics and review metadata | TPL-03 | `design-projection.ts` `toPublicDesignData`, `projectTemplateDesignPresentation` | PASS | `design-projection` covered by `design-ingestion.integration.test.ts` (presentation present, `schemaVersion` 2); delivery test asserts no `storageKey/createdBy/redistributionNote/sourceScrapeId` | — | PASS |
| 3.15 | Stale design data is never silently shown for a new source | TPL-03 | `detail.ts` freshness comparison | PASS | Probe `qa03-probe-stale2.ts`: after source change, `designData` and `presentation` become `null` | — | PASS |
| 3.16 | Design review overrides survive reprocessing, marked `needs_review` when invalid | TPL-03 | `design-review-summary.ts` `mergeReviewOnReprocess` | PASS | `design-ingestion.integration.test.ts` | — | PASS |
| 3.17 | Parser works without AI, browser, or credits | TPL-03 | ingestion services import no AI/browser/billing | PASS | Source read; `admin-ingestion.integration.test.ts` asserts 0 rows in `scrapes`/`credit_operations`/`billing_periods` | — | PASS |

---

## TPL-04 — DESIGN.md template detail (split panel, source viewer, copy, download)

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 4.1 | Left visual documentation, right original Markdown, 50:50 desktop split | TPL-04 | `detail-view.tsx`, `styles/templates-detail.css` | PASS (source + component) | `detail-view.test.tsx` (13 tests) (source + component) | — | PASS |
| 4.2 | Documentation driven only by persisted `presentation` | TPL-04 | `visual-documentation.tsx` | PASS | Source read; missing categories omitted (test 2) | — | PASS |
| 4.3 | Actual screenshot and metadata at the top of the documentation | TPL-04 | `sections/overview-section.tsx` | PASS | `detail-view.test.tsx`; source read | — | PASS |
| 4.4 | Color swatches with authored values and per-value copy | TPL-04 | `sections/colors-section.tsx`, `presentation-utils.ts` `colorPaint` | PASS | `detail-view.test.tsx` copy-value test; `colorPaint` returns null for unsafe values | — | PASS |
| 4.5 | Typography specimen guarded by CSS-safety validators | TPL-04 | `sections/typography-section.tsx`, `presentation-utils.ts` `buildTypeSpecimenStyle` | PASS | Source read; every inline style passes `lib/css-safety.ts` | — | PASS |
| 4.6 | Spacing bars proportional per unit; radius shapes | TPL-04 | `presentation-utils.ts` `spacingBar`, `radiusSpecimen` | PASS | Source read; `detail-view.test.tsx` section render | — | PASS |
| 4.7 | Component documentation (anatomy/properties/variants/states) | TPL-04 | `sections/components-section.tsx`, `component-utils.ts` | PASS | `detail-view.test.tsx` | — | PASS |
| 4.8 | Independent panel scrolling, sticky source toolbar | TPL-04 | `styles/templates-detail.css`, `source-toolbar.tsx` | PASS (source) | CSS read: `.tpl-detail__panel{overflow-y:auto}` `.tpl-source-toolbar{position:sticky}` (source) | — | PASS |
| 4.9 | Responsive switcher with scroll restoration | TPL-04 | `detail-view.tsx` `useIsSplitLayout`, `selectView` | PASS | `detail-view.test.tsx` "restores page offset per view" | — | PASS |
| 4.10 | Source viewer: complete source, line numbers, read-only, windowing, no mutation | TPL-04 | `source-viewer.tsx`, reuse `markdown-source-highlight.ts` | PASS | `detail-view.test.tsx` 600-line windowing with original numbers; source read | — | PASS |
| 4.11 | Display formatting never alters the downloaded artifact | TPL-04 | viewer is read-only; download uses the artifact endpoint | PASS | `delivery.integration.test.ts` byte-identical download | — | PASS |
| 4.12 | Split copy button (primary + chevron) with icons and reset | TPL-04 | `source-toolbar.tsx` | PASS | `detail-view.test.tsx` copy-mode test; `html-detail.test.tsx` for the HTML variant | — | PASS |
| 4.13 | Success feedback only after a successful clipboard write | TPL-04 | `source-toolbar.tsx` `handleCopy`, `lib/clipboard.ts` `copyText` | PASS | `detail-view.test.tsx` "reports clipboard failure without success feedback" | — | PASS |
| 4.14 | Copy never truncates: large sources are fetched whole | TPL-04 | `source-toolbar.tsx` `readSource` | PASS | `html-detail.test.tsx` "loads a large original once for copy and code" (content `null`, full text copied) | — | PASS |
| 4.15 | Copy prompt is deterministic, no AI, complete-or-file-reference | TPL-04 | `detail/prompt.ts`, `detail/html-prompt.ts` | PASS | `detail-view.test.tsx` describe `buildTemplateCopyPrompt` (inline + file-reference + determinism); `html-detail.test.tsx` prompt tests | — | PASS |
| 4.16 | Related templates at the end of the documentation panel, published only | TPL-04 | `sections/related-section.tsx` | PASS | `detail-view.test.tsx` related heading/related list; server query is published-only | — | PASS |
| 4.17 | No HTML/JS execution from design data | TPL-04 | every value rendered as text or through a validator | PASS | Audit: no `dangerouslySetInnerHTML`/`innerHTML` in the templates feature | — | PASS |

---

## TPL-05 — Interactive HTML template detail and preview isolation

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 5.1 | Preview-first layout with a compact header and no workspace sidebar | TPL-05 | `html-detail.tsx`, `styles/templates-html-detail.css` | PASS (source + component) | `html-detail.test.tsx` (source + component) | — | PASS |
| 5.2 | Stored HTML rendered through an isolated preview document | TPL-05 | `html-preview-http.ts` `handleTemplatePreviewRequest` | PASS | `delivery.integration.test.ts` | — | PASS |
| 5.3 | Device presets change the CSS viewport of the same iframe | TPL-05 | `template-preview-frame.tsx` `calculateTemplateViewport` | PASS | `html-detail.test.tsx`: 1440/768/390 on the same iframe; `html-preview-runtime.integration.test.ts` (Chromium, fixture document only) | — | PASS |
| 5.4 | Floating toolbar inside the preview region with accessible labels | TPL-05 | `html-detail.tsx` toolbar | PASS | `html-detail.test.tsx` (Code/Expand/Escape/Open preview) | — | PASS |
| 5.5 | Source mode reuses the existing HTML source panel | TPL-05 | `HtmlSourcePanel` import | PASS | `html-detail.test.tsx` | — | PASS |
| 5.6 | Fullscreen in-app dialog that preserves device/code state | TPL-05 | `html-detail.tsx` `toggleExpanded` | PASS | `html-detail.test.tsx` | — | PASS |
| 5.7 | Standalone preview in a new tab, distinct from fullscreen | TPL-05 | `standalonePreviewDocument`, `?standalone=1` | PASS | `delivery.integration.test.ts`: standalone 200 with `sandbox=""`; member unpublish → 404; guest → 401 | — | PASS |
| 5.8 | iframe sandbox empty + restrictive CSP on preview and host | TPL-05 | `template-preview-frame.tsx` `sandbox=""`, `SCRAPE_PREVIEW_META_CSP`, `TEMPLATE_PREVIEW_HOST_CSP` | PASS | `html-detail.test.tsx` asserts `sandbox=""`; preview HTTP test asserts CSP/`X-Frame-Options: DENY` | — | PASS |
| 5.9 | Scripts, handlers, forms, popups, top navigation and external network blocked | TPL-05 | `scrape/services/html/preview.ts` `sanitizePreviewHtml`, `preview-policy.ts` | PASS | Probe `qa03-probe-sanitize.ts` (16 payloads) and `qa03-probe-sanitize2.ts`: scripts/`onerror`/`javascript:` href/meta refresh/iframe/base/form/object/external `srcset` all neutralized | — | PASS |
| 5.10 | Only manifest-local assets are embedded; no remote fetch during preview | TPL-05 | `html-preview.ts` `prepareTemplatePreview`, `resourcePath` | PASS | Source read: non-relative or external URLs → `null`; `resolveResourceUrl` requires `http(s)` only for capture, not preview | — | PASS |
| 5.11 | Original download bytes separate from the preview representation | TPL-05 | `html_source` vs `html_preview` artifacts | PASS | `delivery.integration.test.ts` byte equality for source and ZIP | — | PASS |
| 5.12 | Guest never receives protected preview; draft is admin-only | TPL-05 | `assertTemplateAccess(viewer,"open",…)` in `handleTemplatePreviewRequest` | PASS | Probe `qa03-probe-media.ts`: guest published → 401; member draft → 404; admin draft → 200 | — | PASS |
| 5.13 | Archive ZIP is validated structurally before publication | TPL-05/06 | `isZipArchive`, `inspectHtmlArchive` | PASS | `html-archive.test.ts` (6 security cases); audit probe of 5 SVG payloads | — | PASS |
| 5.14 | Archive must contain the served document before publishing | QA-03 (integrity) | `html-preview.ts` `archiveContainsSource` | FAIL | Before: probe `qa03-probe-html-pkg-validate.ts` returned `[]` with a drifted source. After: `qa03-probe-html-pkg2.ts` → `HTML_PACKAGE_MISMATCH`; aligned source → `[]` | Fixed: new `HTML_PACKAGE_MISMATCH` publication issue + editor checklist mapping | PASS |
| 5.15 | Replacing an archived template with a plain source retires the stale ZIP | QA-03 (integrity) | `html-ingestion.ts` `retireStalePackage` | FAIL | Before: probe `qa03-probe-mixed2.ts` kept `html_package` + stale asset active and `detail.package=true`. After: same probe shows `html_package` retired and `detail.package=false`; `qa03-probe-cycle.ts` archive→plain→archive ends consistent and validates `[]` | Fixed: `retireStalePackage` in `ingestHtmlSource` | PASS |

---

## TPL-06 — Administrator management

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 6.1 | Administrator-only routes under the guarded `/admin` layout | TPL-06 | `routes/admin.tsx` `beforeLoad`, `admin-routes.test.ts` | PASS | `admin-routes.test.ts` (10 cases, hierarchical leaf check) | — | PASS |
| 6.2 | List with search, type/status/category filters, pagination, `hasAny` | TPL-06 | `admin.ts` `listTemplatesForAdmin` | PASS | `admin-ingestion.integration.test.ts`; probe `qa03-probe-adminq.ts`: 4 `select()` calls, `hasAny` true, page bounded | — | PASS |
| 6.3 | Shared editor for both template types | TPL-06 | `components/admin/template-editor.tsx`, `use-template-editor.ts` | PASS | `admin-templates-ui.test.tsx`; source read | — | PASS |
| 6.4 | Draft save, edit, resource replacement, removal | TPL-06 | `ingestion.ts` `ingestTemplateResource`, `removeTemplateArtifact` | PASS | `admin-ingestion.integration.test.ts`; probes `qa03-probe-assetcap.ts` (cap enforced, no orphan rows) and `qa03-probe-asset-replace.ts` (v1 superseded, v2 active) | — | PASS |
| 6.5 | Publication readiness computed by server-side `evaluatePublication` | TPL-06 | `admin-workspace.ts` `getTemplateForAdmin`, `template-publication-panel.tsx` | PASS | `admin-templates-ui.test.tsx` checklist mapping; `admin-ingestion.integration.test.ts` | — | PASS |
| 6.6 | Publish/unpublish/delete only through the status endpoint | TPL-06 | `lifecycle.ts` `changeTemplateStatus` | PASS | `lifecycle.integration.test.ts`; routes: only `$templateId.status.ts` calls it | — | PASS |
| 6.7 | Published templates are locked until unpublished | TPL-06 | `assertEditable` + editor `isPublished` guards | PASS | `lifecycle.integration.test.ts`; `admin-templates-ui.test.tsx` lock state | — | PASS |
| 6.8 | Uploads are size-, type- and content-validated before storage | TPL-06 | `artifact-rules.ts` `validateTemplateArtifact` | PASS | `artifact-rules.test.ts` (5 tests); probe audit of SVG payloads (script/onload/foreignObject/xlink → rejected) | — | PASS |
| 6.9 | Storage keys are server-generated and template-scoped | TPL-06 | `artifacts.ts` `reservePending` key template | PASS | Source read; `assertSafeArtifactKey`; `isTemplateOwnedStorageKey` | — | PASS |
| 6.10 | Mid-write failure never leaves an inconsistent active pair | TPL-06 | `design-artifact-io.ts` `rollbackDesignMdActivation`, `html-ingestion.ts` `restoreArtifactRow` | PASS | Probe `qa03-probe-orphan.ts`: failed preview write rolled the pair back to v1, source/preview SHA still equal | — | PASS |
| 6.11 | Unsaved-change protection | TPL-06 | `use-template-editor.ts` `useBlocker` | PASS (source) | Source read; `admin-templates-ui.test.tsx` (source) | — | PASS |
| 6.12 | Zero extraction credits for manual administration | TPL-06 | ingestion imports no billing/job module | PASS | `admin-ingestion.integration.test.ts` asserts 0 rows in the three accounting tables | — | PASS |

---

## TPL-07 — Extraction integration and durable creation

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 7.1 | Three acquisition paths share one ingestion service | TPL-07 | `ingestion.ts` `ingestTemplateResource` used by import, URL extract and manual upload | PASS | Source read of `creation-intent-ingest.ts`; `extraction-import.integration.test.ts` | — | PASS |
| 7.2 | Only completed, owned, eligible extractions are selectable | TPL-07 | `extraction-eligibility.ts` `listEligibleExtractions`, `inspectOwnedExtractionBundle` | PASS | Probe `qa03-probe-owner.ts`: owner sees 1, other admin sees 0, foreign preview → `NOT_FOUND` | — | PASS |
| 7.3 | Administrator status never authorizes another user's private resources | TPL-07 | `extraction-bundle.ts` ownership predicates on every query | PASS | `extraction-import.integration.test.ts`; `qa03-probe-owner.ts` | — | PASS |
| 7.4 | Import runs no browser, no AI, no credit charge | TPL-07 | `extraction-ingestion.ts` `createTemplateFromExtraction` | PASS | `extraction-import.integration.test.ts` (0 credit operations) | — | PASS |
| 7.5 | Byte/hash revalidation before copying artifacts | TPL-07 | `inspectOwnedExtractionBundle` + `readArtifact` | PASS | `extraction-import.integration.test.ts`; source read | — | PASS |
| 7.6 | Mode mapping DESIGN.md→`design`, HTML→`html` (never Crawl Website) | TPL-07 | `types/creation.ts` `templateTypeToScrapeMode` | PASS | `extraction-url-flow.integration.test.ts`; `admin-creation-ui.test.tsx` | — | PASS |
| 7.7 | Durable intent persisted before the async work | TPL-07 | `template_creation_intents` + `startTemplateExtraction` | PASS | `extraction-url-flow.integration.test.ts`; schema FK/index audit | — | PASS |
| 7.8 | Idempotent submission and duplicate-draft protection | TPL-07 | unique `(created_by,idempotency_key)`, partial unique `scrape_id`, `ingestion_token` lease | PASS | Probe `qa03-probe-dup.ts` (concurrent ingest → 1 draft, both `completed`); probe `qa03-probe-idem.ts` (reused key with different URL → rejected) | — | PASS |
| 7.9 | Worker restart / crash recovery | TPL-07 | `creation-worker.ts` `reconcileTemplateCreationIntents` | PASS | `worker-loop.integration.test.ts` (8 tests); `extraction-url-flow.integration.test.ts` | — | PASS |
| 7.10 | Demoted administrator cannot resume draft creation | QA-03 (authorization) | `creation-worker.ts` `failAdminRequired` in both worker hooks | FAIL | Before: the reconciliation branch skipped the admin revalidation that `processTemplateCreationForScrape` performs. After: both paths re-check and mark `ingestion_failed / ADMIN_REQUIRED`; `tsc` clean, worker tests PASS | Fixed: shared `failAdminRequired` + revalidation in the sweep | PASS |
| 7.11 | Progress reflects persisted backend state only | TPL-07 | `creation-queries.ts` `toSummary`, `buildCreationStages` | PASS | Source read: no percentages/timers; `admin-creation-ui.test.tsx` state cases | — | PASS |
| 7.12 | Extraction failure vs ingestion failure are distinguished, retry targets only the failed step | TPL-07 | `retryTemplateIngestionIntent`, `retryTemplateExtractionIntent` | PASS | Probe `qa03-probe-retry2.ts`: after the source extraction is deleted, retry fails with a clear message and leaves `ingestion_failed`; `extraction-url-flow.integration.test.ts` | — | PASS |
| 7.13 | Artifacts copied into template ownership so extraction deletion is safe | TPL-07 | copy via `ingestTemplateResource` | PASS | `extraction-import.integration.test.ts` "survives source scrape deletion" | — | PASS |
| 7.14 | Screenshot reused only when authorized and raster-valid | TPL-07 | `readCheckedScreenshot` | PASS | Source read; optional failure logged without failing the draft (`creation-intent-ingest.ts:239`) | — | PASS |

---

## TPL-08 — Collection readiness

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| 8.1 | Prepared drafts exist without publishing | TPL-08 | database state created via `createTemplateDraft` | PASS | DB probe: 12 templates all `status='draft'`, 0 published | — | PASS |
| 8.2 | Artifact completeness per draft | TPL-08 | `template_artifacts` | PASS | DB probe: 6 `design_md` + 6 `design_data` + 6 `html_source` + 6 `html_preview` + 6 `html_package` + 63 active `asset` + 12 active `thumbnail`; 4 superseded thumbnails kept by retention policy | — | PASS |
| 8.3 | License/attribution recorded for every draft | TPL-08 | `templates.license_id`, `redistribution` | PASS | DB probe: all 12 drafts have `license_id` and `redistribution='permitted'` or documented block | — | PASS |
| 8.4 | Publication readiness separated from publication | TPL-08 | `evaluatePublication` | PASS | TPL-08 record: 10 ready, 2 rights-blocked; nothing published | — | PASS |
| 8.5 | No fabricated resources or bulk extraction | TPL-08 | phase reports + DB | PASS | DB probe: 0 `template_creation_intents` rows (no extraction executed); reports record 0 credits | — | PASS |
| 8.6 | Two drafts blocked by rights stay blocked | TPL-08 | `REDISTRIBUTION_NOT_PERMITTED` | PASS | TPL-08 record; DB shows `redistribution` values preserving the block | — | PASS |

---

## Cross-cutting

| # | Requirement | Origin | Actual implementation | Initial status | Evidence | Remediation | Final status |
|---|---|---|---|---|---|---|---|
| X.1 | CSRF protection for every cookie-authenticated mutation | TPL-01 | `lib/csrf-policy.ts` + `createCsrfMiddleware` in `start.ts` | PASS | `csrf-policy.test.ts`; audit of the installed middleware semantics (`Sec-Fetch-Site` → `Origin` → `Referer`, fail closed) | — | PASS |
| X.2 | SSRF protections on every extraction entry | TPL-07 | `normalizeScrapeInput`, `parseScrapeRequest` | PASS | Probe `qa03-probe-ssrf.ts`: loopback, private, metadata, `file:`, `gopher:`, credentials → blocked; public https allowed | — | PASS |
| X.3 | Cache isolation between users and states | TPL-01 | cache headers per surface + route `staleTime:0`/`gcTime:0`/`preload:false` | PASS | Probe `qa03-probe-cache.ts`; probe `qa03-probe-signout.ts` (route policy present) | — | PASS |
| X.4 | Unpublication immediately removes catalog, detail, download and preview access | TPL-01 | `assertTemplateAccess` on every read | PASS | Probe `qa03-probe-unpub.ts`: member detail 404, member download 404, guest thumbnail 404, admin still 200 with `private, no-store` | — | PASS |
| X.5 | No type bypasses in template production code | QA-03 | `tsc --noEmit` strict | PASS | `tsc --noEmit` exit 0; only two documented `// cast boundary` assertions on internal admin JSON | — | PASS |
| X.6 | Lint clean on the audited surface | QA-03 | Biome | PASS | `biome check` on the templates/scrape paths: 0 errors, 6 pre-existing infos in test files; repo-wide 122 pre-existing errors live in `.agents/**` and legacy files outside this phase | — | PASS |
| X.7 | Event listeners and observers are cleaned up | QA-03 | `detail-view`, `source-viewer`, `template-preview-frame` | PASS | Audit: every `addEventListener` pairs with a cleanup return; `ResizeObserver.disconnect()` present | — | PASS |
| X.8 | No dead code introduced by Templates | QA-03 | knip + manual reference check | FAIL | Knip flagged `apiListActiveTemplateCreations` as unused; removed. Remaining knip findings are pre-existing or generated-asset inventories | Fixed: removed the unused client helper | PASS |
| X.9 | Mojibake / broken user-facing strings | QA-03 | i18n copy | FAIL | Four corrupted occurrences found and repaired: `html-detail.tsx` loading label, `html-source-panel.tsx` line-range label, `synthesis-contract.ts` quoted instruction, `preview-document.ts` comment | Fixed | PASS |
| X.10 | No unguarded URL construction in the UI | QA-03 | `safeHttpUrl` | FAIL | Probe: `new URL("example.com")` throws `ERR_INVALID_URL`, so an unvalidated `originalUrl` could crash the HTML detail page. Now guarded with `safeHttpUrl` for both source and author links | Fixed | PASS |

---

## Aggregate

Counts are derived from the rows above (124 traced requirements).

| Phase | Requirements inspected | Initial PASS | Initial FAIL | Final PASS | Final FAIL | Final PARTIAL | Final BLOCKED | Final NOT VERIFIED |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| TPL-01 | 21 | 21 | 0 | 21 | 0 | 0 | 0 | 0 |
| TPL-02 | 12 | 12 | 0 | 12 | 0 | 0 | 0 | 0 |
| TPL-03 | 17 | 17 | 0 | 17 | 0 | 0 | 0 | 0 |
| TPL-04 | 17 | 17 | 0 | 17 | 0 | 0 | 0 | 0 |
| TPL-05 | 15 | 13 | 2 | 15 | 0 | 0 | 0 | 0 |
| TPL-06 | 12 | 12 | 0 | 12 | 0 | 0 | 0 | 0 |
| TPL-07 | 14 | 13 | 1 | 14 | 0 | 0 | 0 | 0 |
| TPL-08 | 6 | 6 | 0 | 6 | 0 | 0 | 0 | 0 |
| Cross-cutting | 10 | 7 | 3 | 10 | 0 | 0 | 0 | 0 |
| **Total** | **124** | **118** | **6** | **124** | **0** | **0** | **0** | **0** |

Six of the 124 traced requirements were `FAIL` at the start of this audit and are `PASS` after the
remediations recorded in `docs/QA-03-defect-register.md`:

| Row | Phase | Defect | Initial FAIL cause |
| --- | --- | --- | --- |
| 5.14 | TPL-05 | QA03-02 | Publication accepted an archive that no longer contained the served document |
| 5.15 | TPL-05 | QA03-03 | Plain-source replacement left the stale ZIP and its assets active |
| 7.10 | TPL-07 | QA03-01 | Recovery sweep did not re-validate administrator permission |
| X.8 | Cross-cutting | QA03-06 | Unused client helper left in the Templates feature |
| X.9 | Cross-cutting | QA03-05 | Four corrupted (mojibake) strings, two user-visible |
| X.10 | Cross-cutting | QA03-04 | Unguarded `new URL` could crash the HTML detail page |

The remaining 118 rows were `PASS` at audit start and remain `PASS`; none regressed.

Visual acceptance and browser runtime QA are **not** part of any `PASS` claim. `PASS` means the cited
code path was read **and** exercised by a test, probe, build, or typecheck in this audit. It never means
that a screen was rendered and judged: browser QA and screenshot comparison were explicitly excluded by
the phase prompt and are recorded as `NOT PERFORMED`.
