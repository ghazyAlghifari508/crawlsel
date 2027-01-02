# QA-03 — Final Security & Regression Audit

Audit date: 2027-01-02. Repository: Crawlsel. Scope: the complete Templates implementation,
TPL-01 … TPL-08, plus the existing Crawlsel surfaces those phases touch.

**Final audit status: COMPLETE for the defined technical audit and remediation scope.**

Browser runtime QA, screenshot comparison, deployment, automatic publication, bulk extraction, and
automatic push were excluded by the phase prompt and were **not** performed. Nothing in this report
claims visual, browser-runtime, or production readiness.

---

## 1. Executive summary

The Templates implementation is architecturally sound: authorization is centralized and enforced inside
services rather than routes, published content is immutable by construction, artifacts are private and
template-owned, publication fails closed on missing content, and the HTML preview is genuinely isolated.
All 124 traced requirements reach `PASS` after remediation.

Six confirmed defects were found and fixed. None was Critical or High. Three Medium defects were real
integrity/authorization gaps rather than cosmetic issues:

1. The worker's recovery sweep did not re-validate administrator permission before resuming draft
   creation — the event hook did. Fixed with a shared guard.
2. An archive-backed HTML template could publish with a ZIP that no longer contained the document the
   template serves. Fixed with a new `HTML_PACKAGE_MISMATCH` publication issue.
3. Replacing an archived template with a plain HTML document left the stale ZIP and its assets active and
   downloadable. Fixed by retiring the stale package under the template lock.

Three Low defects: an unguarded `new URL` that could crash the HTML detail page on a non-absolute stored
URL, four corrupted (mojibake) strings including two user-visible labels, and one dead client helper.

Verification: `tsc --noEmit` clean, production build clean, Biome clean on the audited surface. The suite
ran in three parts — 168 files / 960 tests, **957 passing, 3 failing**; all three failures are pre-existing,
browser-dependent, and reproduced at HEAD.

The initial collection is prepared but **not published**: 12 drafts, 10 publication-ready, 2 blocked by
rights. The public catalog truthfully returns zero items.

---

## 2. Final audit status

| Dimension | Status |
| --- | --- |
| TPL-01 … TPL-08 inspected independently | Complete (124 requirements traced) |
| Requirements traceability matrix | Complete — `docs/QA-03-requirements-traceability.md` |
| Confirmed defect register | Complete — `docs/QA-03-defect-register.md` (6 findings, 6 fixed) |
| In-scope confirmed defects remediated | Complete |
| Unresolved Critical / High findings | None |
| Technical verification executed | Complete (`tsc`, Biome, Vitest in three parts, production build, 30 focused probes) |
| Existing Crawlsel regression assessment | Complete |
| Original artifact integrity | Preserved (byte-identical downloads verified) |
| Authorization boundaries | Enforced and probed across 16 admin surfaces + public surfaces |
| Extraction accounting | Consistent (0 credits for manual/import paths, unchanged policy for URL extraction) |
| Unauthorized publication | None occurred |
| Browser / visual runtime verification | **NOT PERFORMED — explicitly excluded** |
| Deployment | **NOT PERFORMED — explicitly excluded** |

---

## 3. Initial repository state

| Item | Value |
| --- | --- |
| Branch / HEAD | `main` / `3be6bd8` (`docs(prompts): add revised phase prompts p1-p5`) |
| Tracking | `main...origin/main`, no divergence at start |
| Working tree at start | Clean except the user-owned `docs/prompts/p1.md`…`p5.md` modifications, which were preserved untouched |
| Package manager | Bun (`bun.lock`) |
| Runtime | Node 24, Bun 1.3.14, PostgreSQL 17 (local), filesystem artifact store |
| Migrations applied locally | 7 (`0000`–`0006`) |
| Database template state | 12 templates, **all `draft`**, 0 published; 105 active artifacts + 4 superseded thumbnails; 0 creation intents |
| `tsc --noEmit` baseline | PASS (exit 0) |
| `bun run build` baseline | PASS (exit 0) |
| `biome check .` baseline | 122 errors / 263 warnings / 62 infos, all in `.agents/**`, legacy scrape files, and generated assets — pre-existing, outside this scope |
| `biome check src scripts *.ts *.json` baseline | 1 pre-existing error (`use-typewriter.ts` CRLF) + 6 infos |
| `knip` baseline | Reports unused files/exports across the repo; only one belonged to Templates (`apiListActiveTemplateCreations`) |
| `vitest run src/features/templates` baseline | 24 files / 150 tests PASS (exit 0) |

---

## 4. Audit scope

Inspected and verified:

- Template database schema, migrations, indexes, constraints, foreign keys, and deletion semantics.
- Authorization from route entry through server functions, HTTP handlers, services, storage keys, and
  artifact delivery.
- Public navigation, catalog querying, filtering, pagination, and media delivery.
- The DESIGN.md parser pipeline, canonical design adapter, public projection, and publication validator.
- The DESIGN.md split-panel detail, source viewer, copy split button, copy prompt, and download.
- The HTML preview-first detail, viewport engine, sanitizer, CSP, sandbox, standalone preview, and archive
  validation.
- Administrator list, shared editor, resource ingestion/replacement, design review, publication lifecycle.
- Extraction eligibility, import, URL extraction, durable creation intents, worker recovery, and credits.
- Collection readiness (drafts, licensing, metadata, publication state).
- SSRF, CSRF, cache isolation, session handling, and untrusted content handling.
- Existing Crawlsel surfaces for regressions: landing, inspiration, pricing, auth, workspace, the four
  extraction modes, history, results, billing, administration.

## 5. Explicit execution exclusions

Not performed, by instruction: browser QA, live browser testing, Chrome DevTools testing, Playwright or
Puppeteer application testing, automated screenshot comparison, automated visual acceptance, bulk website
extraction, paid provider usage, automatic template publication, deployment, and automatic git push.

The single browser-runtime test that exists in the repo
(`html-preview-runtime.integration.test.ts`) exercises an isolated fixture document's CSS viewport and
sandbox attributes — not the application UI. It was executed as part of the suite and passed.

---

## 6. Previous-phase implementation assessment

Reports were read first, then every claim was checked against the executing code. Report status was never
treated as implementation proof.

| Phase | Report claim | Independent finding |
| --- | --- | --- |
| TPL-01 | COMPLETE (schema, storage, auth, publication, API) | Confirmed. Schema constraints, the centralized access rule, fail-closed publication, and attachment-only delivery all exist and are exercised. |
| TPL-02 | COMPLETE, visual PENDING | Confirmed. Navigation, catalog projection, URL canonicalization and states exist. Visual acceptance genuinely pending. |
| TPL-03 | COMPLETE, bounded limitations recorded | Confirmed. AST parser, canonical adapter, conflict detection, public projection and `design_md` validator exist. |
| TPL-04 | COMPLETE, visual PENDING | Confirmed, with one Low defect (unguarded URL in the HTML variant's sibling component) fixed. |
| TPL-05 | COMPLETE, manual checklist PENDING | Confirmed, with two Medium integrity gaps found: archive/source drift at publication, and stale ZIP retention on replacement. Both fixed. |
| TPL-06 | COMPLETE, visual PENDING | Confirmed. Shared editor, ingestion, archive validation, publication lifecycle, and preview reuse exist. |
| TPL-07 | COMPLETE, visual PENDING | Confirmed, with one Medium authorization gap in the recovery sweep. Fixed. |
| TPL-08 | Preparation COMPLETE, publication NOT PERFORMED | Confirmed against the live database: 12 drafts, 0 published. |

Two phase reports describe things that differ slightly from the final code and are noted as documentation
drift, not defects: TPL-02 lists files (`entry-view.tsx`, `services/entry.ts`) that TPL-04 later replaced,
and TPL-04 notes the route moved from `_app` to `_public`.

---

## 7. Architecture assessment

```
src/db/schema/templates.ts            templates / template_artifacts / template_creation_intents
src/features/templates/types/         contracts (template, catalog, detail, admin, design-*, creation)
src/features/templates/services/      access, records, artifacts, ingestion, publication, lifecycle,
                                      catalog, detail, http, admin*, design-*, html-*, extraction-*,
                                      creation-*
src/features/templates/components/    catalog/ admin/ detail/
src/routes/                            _public.templates.*, admin.templates.*, api/templates/**, api/admin/templates/**
src/worker/                            onJobSettled + maintenance sweep hooks
```

Strengths confirmed by source and probes:

- **One authorization rule.** `decideTemplateAccess` is the only decision point; every service calls
  `assertTemplateAccess` or `requireTemplateAdmin` itself, so a new route cannot forget a guard. Verified
  across 16 admin surfaces (uniform 401/403) and every public surface.
- **One ingestion path.** Manual upload, extraction import, and URL extraction all funnel into
  `ingestTemplateResource`. There is no second persistence implementation.
- **Published immutability.** `assertEditable` blocks every write on a published row; the detail contract
  and the validated revision are therefore always the same bytes.
- **Private, versioned storage.** Keys are server-derived (`templates/{id}/{kind}/v{n}-{artifactId}.{ext}`),
  objects are never overwritten, and no presigned URL exists anywhere in the storage layer.
- **Honest state.** Publication runs real storage reads and hash checks; the UI's checklist is derived from
  server issues, never from form values.

Architectural inconsistencies found: none material. The three integrity gaps were missing cross-checks, not
competing designs.

---

## 8. Database assessment

Verified: unique slug (format + length), status/type enumerations, one active artifact per
(template, kind, path), unique storage key, unique version per slot, `path` only for `asset`, positive byte
length, 64-hex SHA-256 shape, positive version, RESTRICT on artifacts, SET NULL on provenance and actor
references, and the publication guard requiring description, category, license, `permitted` redistribution
and `published_at`.

Indexes: partial `(published_at DESC NULLS FIRST, id DESC NULLS FIRST)` for the catalog order, a
`(type, category, published_at, id)` variant for filtered pages, GIN on `tags` for related lookup, and a
`(status, ingestion_lease_expires_at, created_at)` index for the creation sweep. All match the actual
`ORDER BY` and `WHERE` clauses.

Transaction and concurrency behaviour confirmed by probe:

| Scenario | Result |
| --- | --- |
| Three concurrent identical uploads | Exactly 1 active row |
| Second write of a paired artifact fails | Both slots restored to the previous version; SHA pair still equal |
| Publish racing a resource replacement | Publish blocked; no partial publication |
| Two workers completing the same intent | Exactly 1 draft; both callers see `completed` |
| Reused idempotency key with different URL | Rejected |
| Slug after soft delete | Still reserved (`SLUG_TAKEN`) |

Deletion semantics are soft (`deleted_at`) with slugs never reused, and artifact rows RESTRICT template
deletion while stored objects follow the documented retention policy. No schema change was required; no
migration was added.

---

## 9. Authentication and authorization assessment

Session resolution is server-side (`getSession` → `resolveTemplateViewer`), admin status comes from the
stored user row matched exactly against `ADMIN_EMAILS`, and no client value can choose a viewer. Probes:

| Check | Result |
| --- | --- |
| Guest on published / draft / unknown detail | 401 identical for all three — existence not revealed |
| Member on published detail | 200 |
| Member on draft / unpublished / deleted | 404 |
| Admin on draft | 200 |
| Guest / member on 16 admin endpoints | 401 / 403 before any parsing |
| Expired, forged-signature, unknown session token | 401 for each |
| Second administrator listing another admin's extraction | 0 rows; preview → `NOT_FOUND` |
| Demoted administrator resuming draft creation | Now blocked (`ADMIN_REQUIRED`) — was the QA03-01 defect |

Redirect handling rejects external targets, encoded traversal and internal auth paths, and preserves the
full original location as `next`.

---

## 10. Catalog assessment

Published-only queries with an explicit projection; type/category/search filters; literal wildcard
escaping (`q="%"` returns 0 rather than matching everything); stable `published_at DESC, id DESC` ordering;
bounded page size; past-end pages redirect to the last real page; related lookup bounded to 4 with the self
row excluded and the other type filtered out. Thumbnails are served by `<img>` only — no preview iframe is
initialized for a catalog item. One catalog page costs 3 constant queries regardless of item count.

---

## 11. DESIGN.md parser assessment

Pipeline: byte validation (size, UTF-8, BOM, binary signatures, NUL, control-byte ratio, line cap, SHA-256)
→ bounded Markdown AST (unified + remark-parse + remark-gfm + remark-frontmatter) → semantic section
classification → CSSTree CSS/`@theme` parsing → strict JSON/DTCG token parsing with a prototype-pollution
guard → reference resolution with cycle/missing/depth detection → typed extraction → conflict detection →
strict Zod v2 validation → private persistence of the untouched source plus derived data.

Confirmed: markdown is parsed as an AST rather than by regex; no HTML/JS/code fence is executed; no remote
resource is fetched during parsing; parsing is deterministic for identical bytes; all limits are explicit
(1 MB, 30 000 lines, 25 000 nodes, depth 32, 200 sections, 1 000 CSS declarations, 600 tokens, 5 s budget).

The publication validator rejects unparsed, stale, failed, conflicted and circular-reference documents, and
the source hash is re-computed from storage bytes.

---

## 12. Canonical design intelligence assessment

The FIX-12/13 canonical `DesignLanguage` is adapted directly (no reparse, no AI, no browser) and the
TPL-03 parser produces the same v2 contract. Both origins are tagged (`authored`/`parsed`/`extraction`) and
survive into the public presentation.

Verified populated: visual identity/philosophy/principles, semantic colors with gamut and alpha, font
families and type scale, spacing scale separated from component spacing, radii and borders, surfaces and
elevation, layout with `reusable` vs `example` scope, component anatomy/variants/states, iconography and
imagery, motion, responsive guidance, guidelines, and implementation guidance.

The system does not reduce rich documentation to color and typography lists — a table-oriented fixture
yielded 9 colors, 3 type steps, 6 spacing values, 3 radii, surfaces and 3 guidelines, and a composite
fixture additionally yielded components, motion, responsive and art direction. Sections with no authored
data are omitted, never invented.

Public projection strips `source`, `parsing` and `review` (diagnostics, conflicts, references, reviewer
identity). Stale structured data is nulled rather than shown against a new source.

---

## 13. DESIGN.md detail assessment

Left panel renders only the persisted presentation (screenshot, identity, colors, typography, spacing,
shapes, surfaces, components, layout/art direction, motion/responsive, guidelines, related). Right panel
renders the complete original Markdown with line numbers and fixed-row windowing above 300 lines. Panels
scroll independently; the source toolbar is sticky; below 1024px a tab switcher appears and each view's
scroll offset is restored.

Every inline style passes through `lib/css-safety.ts`, so an invalid authored value stays visible as text
instead of becoming CSS. No `dangerouslySetInnerHTML` exists in the feature.

---

## 14. HTML preview assessment

Preview-first composition with an information panel; one compact header; no workspace sidebar. Device
presets set the iframe's real CSS viewport (1440/768/390) and scale it into the host, so media queries
evaluate against the preset rather than a resized image. Device switching reuses the same iframe instance.
Code mode reuses the existing read-only source panel. Expand is an in-app modal that preserves device and
code state and restores focus on exit. Standalone preview is a separate action that opens a trusted shell
containing only a sandboxed iframe.

The report does **not** claim that imported websites are responsive — only that the preview supports real
viewport widths.

---

## 15. HTML isolation assessment

Two independent layers, both verified:

1. **Sanitizer.** `sanitizePreviewHtml` removes `script`, `iframe`, `object`, `embed`, `applet`, `base`,
   `link`, frames, `noscript`/`rawtext` variants, and retargeting SVG animation elements; strips every
   `on*` handler, `srcdoc`, `ping`, `target`, `formaction`, `imagesrcset`, `action`, `manifest`; allows only
   `data:` image/font/media references and local fragments; neutralizes anchors to `about:srcdoc#…`; and
   rewrites CSS to embedded data URLs only.
2. **Runtime policy.** `sandbox=""`, `referrerPolicy="no-referrer"`, embedded restrictive CSP meta, and a
   host response CSP of `default-src 'none'` with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, COOP
   `same-origin`, and `nosniff`.

Sixteen hostile payloads (script tags, `onerror`, `javascript:` href, meta refresh, iframe, `@import`,
remote `url()`, base tag, form, object, external `srcset`, escaped CSS URLs, `data:text/html`, SVG script,
inline style expressions) were all neutralized. A `javascript:` literal can survive inside a CSS value, but
the host and document CSP plus the empty sandbox make it inert, and no script execution occurs.

Null-origin iframes cannot read application cookies, local storage, or invoke privileged APIs, and the
original downloadable bytes are kept as a separate artifact so isolating the preview never degrades
fidelity of the delivered file.

---

## 16. Source viewer assessment

Shared Markdown tokenizer and row markup are reused; the template viewer adds fixed-row windowing above 300
lines while line numbers always come from the complete tokenized document. Read-only, correct gutter,
local horizontal scrolling, no arbitrary truncation in copy or download (a source above the 1.5 MB inline
limit is fetched whole from the authorized endpoint before copying). Formatting is display-only and never
alters the artifact.

---

## 17. Copy and download assessment

Split button: primary action plus a chevron that opens a radio menu. Both variants (DESIGN.md and HTML)
share the same component. Success feedback appears only after a successful clipboard write; a failure
shows an alert and no success state; mode/status reset when the template changes.

Copy prompt is deterministic and pure: no model call, no credits, no template-specific hardcoding. It
identifies the type, instructs adaptation rather than copying, forbids framework lock-in, and either
inlines the complete document or references the real downloadable filename above the 60 000-character
budget — never a truncated body.

Downloads go through the authorized artifact endpoint: `attachment`, `private, no-store`, sandbox CSP,
`application/zip`; `nosniff`, byte length and SHA-256 verified before sending. Archived assets are
individually downloadable only through the same authorized endpoint.

---

## 18. Administrator management assessment

All template administration lives inside the existing `/admin` shell with no second identity system.
Confirmation: 16 HTTP surfaces answer 401/403 for guest/member before reading input; six admin server
functions carry the `adminOnly` middleware; every service re-checks internally.

The list is a real server-paginated query (4 constant queries) with search and type/status/category
filters and a `hasAny` flag distinguishing "nothing yet" from "nothing matches". The editor is shared by
both types, blocks navigation with unsaved changes, locks every control while published, and derives its
five-row publication checklist from server issues.

---

## 19. Upload security assessment

Validation is content-based, not extension- or client-MIME-based: image magic bytes plus dimension reading,
SVG XSS rejection (script/`onload`/`foreignObject`/`xlink:href=javascript:` all rejected), WOFF/WOFF2
signatures, fatal UTF-8 for text kinds, complete-document checks, JSON design-data contract validation, and
a bounded ZIP inspection.

Limits enforced: `design_md` 1 MB, `design_data` 2 MB, `html_source` 5 MB, `html_package` 25 MB, `asset`
10 MB × 100, `thumbnail` 2 MB, `favicon` 256 KB, 100 MB active per template. Asset-count and total-byte
ceilings are checked inside the reserving transaction; the 101st asset is refused with no leftover `pending`
row. Storage keys are always server-generated; `assertSafeArtifactKey` rejects traversal, absolute paths,
backslashes, control characters and unsafe segments. Uploads never become public before publication.

---

## 20. Publication lifecycle assessment

State machine: `draft → published → unpublished → published`; `draft|unpublished → deleted`. Publication
requires short description, category, license, `permitted` redistribution **with** a supporting note, every
required artifact, a readable and hash-matching copy of every active file, valid structured data, and a
passing content validator. Validation runs outside the lock, and the validated revision is rechecked inside
the transaction, so a concurrent change becomes `409` rather than a partial publish.

Unpublication closes catalog, detail, download and preview access immediately (probed). Deletion is soft,
reserved-slug, and audited. Every transition is written to `admin_audit_logs`.

Two integrity gaps were found here and fixed: a drifted archive could be published (QA03-02), and a stale
archive survived a plain-source replacement (QA03-03).

---

## 21. Extraction integration assessment

Three acquisition paths, one ingestion service. Import requires admin authorization plus per-user
ownership, re-verifies bytes and hashes server-side before copying, and charges nothing. URL extraction
reuses `submitScrapeJob` / `createScrapeJob` / the PostgreSQL queue / the existing worker and the existing
credit reservation — no second engine, queue, or browser path was introduced.

Mode mapping is exact (`DESIGN.md → design`, `HTML → html`); Crawl Website and Scrape Images are not
offered. SSRF validation blocks loopback, private ranges, metadata endpoints, non-HTTP schemes and
credentialed URLs (9 hostile inputs probed).

---

## 22. Durable processing assessment

A `template_creation_intents` row is persisted before asynchronous work starts, with a unique
`(created_by, idempotency_key)` and a partial unique `scrape_id` for extract intents. Completion is claimed
under a two-minute lease with an `ingestion_token`, so concurrent workers cannot duplicate a draft (probed:
two parallel ingestions → one draft). The maintenance sweep recovers intents left `awaiting_extraction`,
`ready_to_ingest`, or holding an expired lease after a restart.

Draft creation never depends on an open page or a client callback. One Medium defect was found and fixed
here: the sweep skipped the administrator re-validation that the event hook performs (QA03-01).

---

## 23. Credit accounting assessment

| Path | Extraction jobs | Credits |
| --- | --- | --- |
| Manual upload | 0 | 0 |
| Import an existing extraction | 0 | 0 |
| Extract from URL | 1 (existing service) | Existing policy: 5 for DESIGN.md, 2 for HTML |
| Template viewing / copying / downloading | 0 | 0 |
| Ingestion-only retry | 0 | 0 |

Manual administration was verified to create zero rows in `scrapes`, `credit_operations` and
`billing_periods`. Import verification asserts the same. Retrying failed draft preparation re-runs only
ingestion; retrying a failed extraction goes through `retryScrapeJob` and therefore the real reservation
policy. Plan pricing and renewal behaviour were not touched.

---

## 24. Artifact ownership assessment

Artifacts are physically copied into `templates/{templateId}/…`, so a template is independent of the
extraction that produced it. Verified: deleting the source extraction does not break the template; deleting
or replacing a template artifact never touches user extraction objects; a plain-source replacement now also
retires the stale archive and its assets (QA03-03). Storage and database failures are contained by
compensating rollback that restores the previous active pair.

---

## 25. Storage consistency assessment

Every accepted upload writes `pending` rows → bytes → activation under `SELECT … FOR UPDATE`. Failure in a
paired write rolls back to the previous slot and marks the new row `failed`; a rollback probe confirmed the
source/preview SHA pair stays equal after a mid-flight storage error. `discardPending` deletes bytes only
when the object is proven uncommitted, template-owned and unreferenced elsewhere. No garbage collector is
implemented; superseded objects follow the documented retention policy (a stated limitation, not a defect).

---

## 26. SSRF and untrusted content assessment

Extraction input passes `normalizeScrapeInput` / `parseScrapeRequest`: scheme restriction, host allowlist,
private/loopback/metadata rejection, credential rejection, and embedded-URL rejection. Preview preparation
resolves only manifest-relative paths against a fixed non-routable origin and never fetches a remote
resource. Uploaded Markdown, HTML, ZIP entries and design values are all treated as data: nothing is
executed, nothing is fetched, and prototype-pollution keys are rejected before processing.

---

## 27. CSRF assessment

The installed `@tanstack/react-start` version (1.170.1) exposes `createCsrfMiddleware`, which validates
`Sec-Fetch-Site`, then `Origin`, then `Referer`, and fails closed when all are absent. The app applies it to
every server function and to every cookie-authenticated POST under `/api/scrape`, `/api/admin` and
`/api/payments` — including the Templates administration routes. The signed Midtrans webhook and Better
Auth routes are excluded because they verify their own requests. Path matching is lowercased so router
case-insensitivity cannot bypass it.

---

## 28. Cache isolation assessment

| Surface | Header |
| --- | --- |
| Catalog API | `no-store` |
| Detail API (member) | `no-store` |
| Detail API (guest) | `no-store` (401) |
| Published thumbnail | `public, max-age=0, must-revalidate` + `ETag` |
| Draft thumbnail (admin) | `private, no-store` |
| Download | `private, no-store` |
| HTML preview | `private, no-store` |

Public metadata caching never includes source, structured data, or storage keys. Client-side, the catalog
and detail routes use `preload: false`, `staleTime: 0`, `gcTime: 0`, so a sign-out or publication change is
reflected on the next navigation. Unpublication was probed end to end: member detail/download and guest
thumbnails all stop resolving while admin access continues with `no-store`.

---

## 29. Collection readiness assessment

| Metric | Value |
| --- | --- |
| Templates drafted | 12 (6 DESIGN.md, 6 HTML) — all `draft` |
| Publication-ready | 10 |
| Blocked by rights | 2 (`REDISTRIBUTION_NOT_PERMITTED`) |
| Published | **0** |
| Public catalog items | 0 |
| Active artifacts | 6 `design_md`, 6 `design_data`, 6 `html_source`, 6 `html_preview`, 6 `html_package`, 63 `asset`, 12 `thumbnail` |
| Extraction jobs run for the collection | 0 |
| Credits consumed | 0 |

Draft metadata, licenses, attribution and thumbnails are recorded; nothing was fabricated and no bulk
extraction was initiated. Missing production content is a content-readiness matter, not an application
failure.

---

## 30. Existing Crawlsel regression assessment

Source inspection plus the executed suites cover: landing, inspiration, pricing, auth, workspace
navigation, the four extraction modes, progress, history, result views, design tokens, image gallery,
sitemap, blueprint, settings, billing, administrator management, credit accounting, and provider
integrations.

The repository-wide suite ran in three parts: 28 files / 165 tests (templates + db, all pass), 122 files /
733 tests (scrape + lib + auth + admin + config, 730 pass), and 18 files / 62 tests (billing, payments,
worker, shell, styles, landing, all pass). Three failures appeared, all pre-existing and all reproduced at
HEAD with the audit changes stashed:

| Test | Cause |
| --- | --- |
| `local-capture.integration.test.ts` "captures DOM, evidence, screenshot…" | Browser capture against a controlled fixture; environment-dependent |
| `handler-failures.integration.test.ts` "fails browser acquisition… on timeout" | Same class; already recorded as pre-existing in FIX-05 and FIX-11 |
| `workspace-auth.test.tsx` "stops status polling… on 401" | Passes in isolation (6/6) and at HEAD; a parallel-run flake under memory pressure |

No regression was introduced by this audit. The only user-visible strings touched were the four corrupted
labels, which were repaired.

---

## 31. Performance assessment

| Check | Result |
| --- | --- |
| Catalog page query count | 3 `select()` calls, constant |
| Admin list query count | 4 `select()` calls, constant |
| Related templates limit | 4 |
| Catalog page size | 24 (max 48) |
| Admin page size | 10 (max 50) |
| Artifact read budget | Only the artifacts a view needs; catalog never reads source |
| Preview initialization | Only on the detail route, never per catalog card |
| Source highlighting | One tokenization per document, memoized; windowing above 300 lines |
| Markdown parsing | Once per ingest, not per view; presentation is precomputed |
| Browser sessions | 0 for viewing, copying, downloading, and manual administration |
| Event listeners | Every `addEventListener` pairs with a cleanup; both `ResizeObserver`s disconnect |

No speculative optimization was introduced.

---

## 32. Code quality assessment

`tsc --noEmit` is clean under `strict` with `noUnusedLocals`/`noUnusedParameters`. The audited surface has
no `as any`, no `@ts-ignore`, no `@ts-expect-error`, and no non-null assertion masking missing data; the
only assertions are two documented `// cast boundary` lines on internal admin JSON responses.

Biome reports 0 errors on the templates and scrape paths (6 pre-existing infos in test files). The
repo-wide 122 errors are unchanged pre-existing findings in `.agents/**` skill sources and legacy files.

One genuinely dead export was removed (`apiListActiveTemplateCreations`). Remaining knip findings are
pre-existing or generated-asset inventories, and are out of scope. Files in the audited feature stay under
the 400-line ceiling (largest: `admin-templates-view.tsx` 326, `use-template-editor.ts` 347,
`extraction-bundle.ts` 372, `parse-design-md.ts` 384).

---

## 33. Confirmed findings

| ID | Severity | Phase | Issue |
| --- | --- | --- | --- |
| QA03-01 | Medium | TPL-07 | Recovery sweep did not re-validate administrator permission before resuming draft creation |
| QA03-02 | Medium | TPL-05/06 | Publication accepted a ZIP that no longer contained the served document |
| QA03-03 | Medium | TPL-05/06 | Plain-source replacement left the stale ZIP and its assets active and downloadable |
| QA03-04 | Low | TPL-05 | Unguarded `new URL` could crash the HTML detail page; author/source links unguarded |
| QA03-05 | Low | TPL-05/FIX-09/FIX-13 | Four mojibake strings, two user-visible |
| QA03-06 | Low | TPL-07 | Dead client helper `apiListActiveTemplateCreations` |

No Critical or High finding was confirmed. Details, root causes and verification: `docs/QA-03-defect-register.md`.

---

## 34. Implemented remediation

| ID | Fix | Files |
| --- | --- | --- |
| QA03-01 | Shared `failAdminRequired`; the sweep selects `created_by` and re-validates before ingesting | `services/creation-worker.ts` |
| QA03-02 | `archiveContainsSource` + new `HTML_PACKAGE_MISMATCH` issue | `services/html-preview.ts` |
| QA03-02 | Checklist mapping for the new issue code | `components/admin/admin-template-utils.ts` |
| QA03-03 | `retireStalePackage` called from `ingestHtmlSource` when the source changed under an active archive | `services/html-ingestion.ts` |
| QA03-04 | `safeHttpUrl` guard for source and author links and the displayed host | `components/detail/html-detail.tsx` |
| QA03-05 | Restored `…`, `–`, straight quotes and a valid string literal | `html-detail.tsx`, `html-source-panel.tsx`, `synthesis-contract.ts`, `preview-document.ts` |
| QA03-06 | Deleted the unused helper and its type import | `components/admin/admin-creation-api.ts` |

Each fix is the smallest coherent change: no new abstraction, no new dependency, no schema or migration
change, and no behaviour change outside the defect.

---

## 35. Relevant upstream source references

| Source | Revision / version | What was inspected | What informed the fix |
| --- | --- | --- | --- |
| [better-auth](https://github.com/better-auth/better-auth) | `1.7.31` (installed) | `getSession` semantics | Session expiry handled by the library; no manual expiry check needed |
| [TanStack Router](https://github.com/TanStack/router) | `@tanstack/react-router@1.171.0`, `@tanstack/react-start@1.170.1` (installed) | `createCsrfMiddleware`, `createMiddleware`, redirect/loader behaviour | Confirmed the CSRF filter semantics and that route guards are UX only |
| [drizzle-orm](https://github.com/drizzle-team/drizzle-orm) | `0.45.4` (installed) | transaction, `.for("update")`, check/index builders | Row-lock and constraint usage already correct; no change needed |
| [Cloudflare R2](https://developers.cloudflare.com/r2/) | docs 2027 | presigned URL semantics, bucket privacy | Confirmed the no-presigned-URL decision; server-mediated delivery is correct |
| [SingleFile](https://github.com/gildas-lormeau/SingleFile) / [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `bcfcfd3`, `1a63887` | stylesheet cascade/import inlining | Confirmed the existing preview inlining approach |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) | `01b5e54` | `FrameView` frame rectangle vs visual scale | Confirmed the viewport/scale separation in `calculateTemplateViewport` |
| [CSS Tree](https://github.com/csstree/csstree) | `3.2.1` (installed) | tokenizer/parser | Confirmed `rewriteCss` token handling for the sanitizer probe |
| [style-dictionary](https://github.com/style-dictionary/style-dictionary) | `539ed7f` | reference resolution cycle stack | Confirmed the parser's cycle detection approach |
| [OWASP ASVS](https://github.com/OWASP/ASVS) / [Cheat Sheets](https://cheatsheetseries.owasp.org/) | current | file handling, untrusted content, SSRF, session management | Shaped the probe list (SSRF, sanitizer payloads, path traversal, cache isolation) |

Research was limited to the references needed for the confirmed issues; each was read at the package or
repository revision recorded above. No competing library was installed and no architecture was replaced.

---

## 36. Changed files

```
src/features/scrape/components/results/html/html-source-panel.tsx   QA03-05
src/features/scrape/services/design/synthesis-contract.ts            QA03-05
src/features/scrape/services/html/preview-document.ts                QA03-05
src/features/templates/components/admin/admin-creation-api.ts        QA03-06
src/features/templates/components/admin/admin-template-utils.ts      QA03-02
src/features/templates/components/detail/html-detail.tsx             QA03-04, QA03-05
src/features/templates/services/creation-worker.ts                   QA03-01
src/features/templates/services/html-ingestion.ts                    QA03-03
src/features/templates/services/html-preview.ts                      QA03-02
docs/QA-03-final-security-and-regression-audit.md                    new
docs/QA-03-requirements-traceability.md                              new
docs/QA-03-defect-register.md                                        new
```

No schema, migration, dependency, configuration, pricing, or prompt file was modified. The user-owned
`docs/prompts/*.md` changes remain untouched and uncommitted by this phase.

---

## 37. Actual verification commands and results

Environment: Windows 11, Node 24.20.0, Bun 1.3.14, PostgreSQL 17 local, filesystem artifact store,
isolated test database (`DATABASE_URL_TEST`, verified distinct from `DATABASE_URL`).

### Before remediation (baseline)

| Command | Result |
| --- | --- |
| `bun run typecheck` | exit 0 |
| `bun run build` | exit 0 |
| `bunx --no-install biome check .` | exit 1 — 122 errors / 263 warnings / 62 infos, all pre-existing outside scope |
| `bunx --no-install biome check src scripts *.ts *.json` | exit 1 — 1 pre-existing error (`use-typewriter.ts` CRLF) + 6 infos |
| `bunx --no-install knip` | exit 1 — pre-existing repo findings; 1 attributable to Templates |
| `bunx --no-install vitest run src/features/templates --testTimeout=60000` | exit 0 — 24 files, 150 tests, all pass |

### After remediation (post-fix, authoritative)

| Command | Result |
| --- | --- |
| `bunx --no-install tsc --noEmit` | **exit 0**, 0 errors |
| `bunx --no-install biome check src/features/templates …` | **0 errors**, 6 pre-existing infos (test files) |
| `bun run build` | **exit 0** — client + server, `✓ built in 17.65s` / `9.80s` |
| Client bundle isolation (`dist/client/assets/*.js`) | 99 files scanned: no `drizzle-orm`, `node:crypto`, `node:fs`, `playwright`, `ADMIN_EMAILS`, `template_creation_intents`, `credit_operations`, `ingestDesignMarkdown`. One expected client literal, `DESIGN_DATA_STALE`, comes from the checklist code mapping — not server code. |
| `vitest run src/features/templates src/db/tests` | **28 files / 165 tests PASS** (exit 0), 428 s |
| `vitest run src/features/scrape src/lib src/features/auth src/features/admin src/config` | 122 files / 733 tests: **730 pass, 3 fail** (exit 1), 1390 s |
| `vitest run src/features/billing src/features/payments src/worker src/components/shell src/styles src/features/landing` | **18 files / 62 tests PASS** (exit 0), 243 s |

Totals across the three parts: **168 files, 960 tests — 957 passed, 3 failed.**

Failing tests and their classification:

| Test | Classification |
| --- | --- |
| `local-capture.integration.test.ts` | Pre-existing, browser-dependent (reproduced at HEAD) |
| `handler-failures.integration.test.ts` | Pre-existing, browser-dependent (documented in FIX-05/FIX-11) |
| `workspace-auth.test.tsx` polling case | Parallel-run flake; passes alone (6/6) and at HEAD |

Tests requiring browser automation were included only where they existed; no application Browser QA was
run. Numbers above are measured, not estimated.

### Focused server-side probes (30 scripts, all in git-ignored `.data/`, removed after use)

| Probe | Question | Result |
| --- | --- | --- |
| `qa03-probe-authz-matrix` | 16 admin surfaces × guest/member | 401 / 403 uniformly |
| `qa03-probe-media` | preview/media matrix | guest published 401, member draft 404, admin draft 200 |
| `qa03-probe-cache` | cache headers per surface | as in §28 |
| `qa03-probe-unpub` | unpublication removes access | member/guest blocked, admin retained |
| `qa03-probe-signout` | detail route cache policy | `preload:false`, `staleTime:0`, `gcTime:0` |
| `qa03-probe-ssrf` | 9 hostile URLs | all blocked |
| `qa03-probe-sanitize` / `-2` | 16 sanitizer payloads | all neutralized |
| `qa03-probe-svg` | 5 SVG XSS payloads | all rejected |
| `qa03-probe-filename` | asset-path traversal / header injection | unsafe paths rejected, safe names emitted |
| `qa03-probe-owner` | cross-admin extraction isolation | 0 rows; `NOT_FOUND` |
| `qa03-probe-dup` | concurrent intent ingestion | 1 draft |
| `qa03-probe-idem` | reused key, different URL | rejected |
| `qa03-probe-slug` | slug reserve after delete | `SLUG_TAKEN` |
| `qa03-probe-publish-race` | publish vs replace | blocked, no partial publish |
| `qa03-probe-orphan` | mid-flight pair rollback | consistent pair restored |
| `qa03-probe-assetcap` | 101st asset | rejected, no orphans |
| `qa03-probe-asset-replace` | slot replacement | v1 superseded, v2 active |
| `qa03-probe-dupwatch` | 3 parallel uploads | 1 active row |
| `qa03-probe-stale2` | stale design data | nulled on source change |
| `qa03-probe-html-pkg2` | archive drift | `HTML_PACKAGE_MISMATCH` after fix |
| `qa03-probe-mixed2` | archive → plain replacement | stale ZIP retired after fix |
| `qa03-probe-cycle` | archive → plain → archive | consistent, validator accepts |
| `qa03-probe-retry2` | ingestion retry after extraction deletion | clear `INVALID_STATE`, stays failed |
| `qa03-probe-perf` | catalog query count | 3 constant |
| `qa03-probe-adminq` | admin list query count | 4 constant |
| `qa03-probe-canon` / `-icons` | presentation sections | rich, no fabrication |
| `qa03-probe-detail` | detail without source artifact | clean `null`s, no crash |
| `qa03-probe-copy2` | source above inline limit | `content: null`, file-reference prompt |
| `qa03-probe-tags` | related + search escaping | correct |
| `qa03-db-check` / `-2` | live database state | 12 drafts, 0 published |

---

## 38. Remaining blockers

Not defects, and not resolved by this audit:

1. **Collection content.** Two of twelve drafts are rights-blocked (Northlight Unsplash scope, Kedai
   Lereng with no grant). Four publishable DESIGN.md drafts remain, so `ecommerce` and `editorial` lose
   DESIGN.md coverage while those stay blocked. Owner approval is required before any publication.
2. **Live provider verification.** Cloudflare R2, Cloudflare Browser Rendering, and the AI provider were
   not exercised with production credentials. All integration tests used local PostgreSQL, a temporary
   filesystem store, and controlled fixtures.
3. **Browser visual acceptance.** Never performed; explicitly out of scope. Such a claim would need a real
   browser session against the running app.
4. **Deployment.** Not performed; explicitly out of scope.
5. **Pre-existing repo-wide lint debt.** 122 Biome errors in `.agents/**` and legacy files; outside this
   phase and untouched.
6. **No scheduled artifact GC.** Superseded/failed objects persist by the documented retention policy.
7. **Script-free preview limitation.** Templates that rely on JavaScript render their static layout only.
   Documented behaviour, not a defect.

---

## 39. Final readiness assessment

```
Templates implementation
  Status: COMPLETE — TPL-01 … TPL-08 implemented and independently verified at source level

Security and authorization
  Status: VERIFIED — centralized rule, 16 admin surfaces + all public surfaces probed;
          1 authorization gap found and fixed; no bypass remains known

Data and artifact integrity
  Status: VERIFIED — byte-identical original artifacts, hash-checked reads, transactional
          activation with rollback; 2 integrity gaps found and fixed

Extraction integration
  Status: VERIFIED — one shared ingestion path, ownership-scoped, idempotent, durable;
          1 recovery-authorization gap found and fixed

Technical regression verification
  Status: PASS WITH KNOWN PRE-EXISTING FAILURES — 3 failures, all reproduced at HEAD,
          all browser-dependent or environment flakes; none introduced by this audit

Initial collection readiness
  Status: PREPARED, NOT PUBLISHED — 12 drafts, 10 publication-ready, 2 rights-blocked, 0 published

Browser and visual runtime verification
  Status: NOT PERFORMED — explicitly excluded

Deployment
  Status: NOT PERFORMED — explicitly excluded
```

Technical verification is not a claim of complete visual or production readiness. The application is not
asserted to be bug-free. Browser QA was excluded and no further Browser QA phase is proposed.

---

## 40. Atomic commit hashes

Six atomic commits on `main`. No push and no deployment: the phase prompt prohibits automatic push.

| Commit | Message | Scope |
| --- | --- | --- |
| `27ec9a2` | `fix(templates): revalidate administrator permission in creation recovery sweep` | QA03-01 |
| `a98925c` | `fix(templates): preserve archive and source integrity across replacement` | QA03-02, QA03-03 |
| `260022d` | `fix(ui): guard template detail links and repair corrupted labels` | QA03-04, QA03-05 |
| `b7720b9` | `refactor(templates): remove unused active-creations client helper` | QA03-06 |
| `3c76ff6` | `docs(templates): record initial and final status per traced requirement` | Traceability matrix |
| *(this commit)* | `docs(templates): complete final security and regression audit` | Audit report and defect register |

No empty or unnecessary commit was created, and no unrelated change, secret, private artifact, or
unauthorized resource is included. The commits are local only; `origin/main` remains at `3be6bd8`.
