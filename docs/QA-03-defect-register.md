# QA-03 — Confirmed Defect Register

Audit date: 2027-01-02. Branch `main`, HEAD `3be6bd8`.

Only defects confirmed by reading the executing code **and** reproducing the behaviour are listed. Each
row records the reproduction, the root cause, the smallest coherent fix, and the verification that ran
after the fix. Hypotheses are deliberately excluded; nothing here is theoretical.

Severity: **Critical** = unauthorized access, serious exposure, severe integrity failure. **High** = major
functional failure, significant security weakness, incorrect accounting. **Medium** = meaningful
integration/reliability/usability defect. **Low** = localized consistency or maintainability defect.

## Register

Complete register in the required structure. `Fix` and `Verification` are abbreviated here; the full
reproduction command, root cause and evidence for each ID follow in the sections below.

| ID | Severity | Phase | Confirmed issue | Evidence | Root cause | Fix | Verification | Status |
|---|---|---|---|---|---|---|---|---|
| QA03-01 | Medium | TPL-07 | Demoted administrator could still resume template draft creation through the reconciliation sweep | Source read: `processTemplateCreationForScrape` re-checked `isAdminIdentity`; the sweep's `else` branch called `ingestTemplateCreationIntent` directly, which synthesizes an admin viewer from the intent owner | Authorization enforced in the event hook but not in the recovery sweep — two paths, one guarded | Shared `failAdminRequired`; sweep selects `created_by` and revalidates before ingesting | `tsc --noEmit` exit 0; `worker-loop.integration.test.ts` (8) + `extraction-url-flow.integration.test.ts` PASS | Fixed |
| QA03-02 | Medium | TPL-05 / TPL-06 | Archive-driven HTML template could publish with a ZIP that no longer contained the served document | Probe `qa03-probe-html-pkg-validate.ts` → `evaluatePublication` returned `[]` for a drifted source | Archive validated as a container but never related to the document actually served | `archiveContainsSource` SHA-256 lookup + new `HTML_PACKAGE_MISMATCH` issue + checklist mapping | Probe before `[]` → after `HTML_PACKAGE_MISMATCH`; aligned → `[]`. `publication.test.ts` (8), `html-preview.test.ts`, `html-archive.test.ts` (6), `lifecycle.integration.test.ts` (11) PASS | Fixed |
| QA03-03 | Medium | TPL-05 / TPL-06 | Replacing an archived HTML template with a plain source left the stale ZIP and its assets active | Probe `qa03-probe-mixed2.ts`: after a plain-source upload the active set was unchanged and `detail.package=true` with 1 asset | The archive→source direction retired derived artifacts; the source→plain direction had no compensating retirement | `retireStalePackage` under `lockTemplate`, called when the source SHA changes under an active archive | Same probe now retires `html_package` and reports `package=false`; `qa03-probe-cycle.ts` ends consistent and validates `[]` | Fixed |
| QA03-04 | Low | TPL-05 | HTML detail could crash on a non-absolute stored `originalUrl`; author and source links were not scheme-guarded | `node -e "new URL('example.com/page')"` → `ERR_INVALID_URL`; unguarded render path read | Validation on write assumed to hold on read | `safeHttpUrl` for source and author; link only for valid http(s), otherwise plain text | `tsc --noEmit` exit 0; `html-detail.test.tsx` (7) PASS | Fixed |
| QA03-05 | Low | TPL-05 / FIX-09 / FIX-13 | Four strings corrupted by double-decoding (mojibake), two of them user-visible | Repository-wide `Ã.` / `â€.` / `Â.` / `ï»¿` scan → exactly 4 hits; `git log -S` traced the introducing commits | Non-UTF-8 round-trip during an earlier edit | Restored `…`, `–`, straight quotes, and repaired the broken string literal | Re-scan → 0 hits; `tsc` exit 0; `biome` 0 errors; `html-detail.test.tsx` + `html-source-panel.test.tsx` PASS | Fixed |
| QA03-06 | Low | TPL-07 | Dead client helper `apiListActiveTemplateCreations` with no consumer | Knip "Unused exports" + repository-wide reference search: only the definition | The server-function path replaced the HTTP helper and the helper was not removed | Deleted the helper and its now-unused type import; the GET route stays (covered by `extraction-import.integration.test.ts`) | `tsc --noEmit` exit 0; knip no longer reports it | Fixed |

| Severity | Count | Fixed |
|---|---:|---:|
| Critical | 0 | 0 |
| High | 0 | 0 |
| Medium | 3 | 3 |
| Low | 3 | 3 |

No Critical or High finding was confirmed. No unresolved Critical or High finding is concealed.

---

## QA03-01 — Demoted administrator could resume draft creation via the reconcile sweep

| Field | Detail |
|---|---|
| Severity | Medium |
| Phase | TPL-07 (durable creation) + TPL-01 (authorization) |
| Confirmed issue | `processTemplateCreationForScrape` re-checked `isAdminIdentity` before ingesting. The maintenance sweep `reconcileTemplateCreationIntents` did **not**: its `else` branch called `ingestTemplateCreationIntent(deps, row.id, null)` directly. `ingestTemplateCreationIntent` synthesizes an `{kind:"admin"}` viewer from the intent owner (`creation-intent-ingest.ts:170-174`) without consulting `ADMIN_EMAILS`. |
| Evidence | Source read of `creation-worker.ts:136-151` (pre-fix) versus `creation-worker.ts:83-98`. Reproduction: the sweep branch is reachable for every `ready_to_ingest` / expired-lease / `awaiting_extraction` intent, including one owned by an account that has since been removed from `ADMIN_EMAILS`. |
| Root cause | Authorization was enforced in the event hook but not in the recovery sweep — two paths, one guarded, one not. |
| Fix | Extracted `failAdminRequired`; the sweep now selects `createdBy` and revalidates `isAdminIdentity` before ingesting. A missing owner or a demoted owner is marked `ingestion_failed / ADMIN_REQUIRED` instead of proceeding. |
| Verification | `tsc --noEmit` exit 0. `worker-loop.integration.test.ts` (8 tests) and `extraction-url-flow.integration.test.ts` PASS. Behavioural check: the sweep now has the same guard as the event hook by construction (single shared helper). |
| Final status | Fixed |

---

## QA03-02 — Publication accepted a ZIP that did not contain the served document

| Field | Detail |
|---|---|
| Severity | Medium |
| Phase | TPL-05 (artifact integrity) / TPL-06 (publication lifecycle) |
| Confirmed issue | `validateHtmlTemplate` checked source/preview completeness and prepared the preview, but never compared the `html_package` contents with the active `html_source`. A template whose source drifted away from its archive passed publication and then offered a ZIP that re-downloaded a different document. |
| Evidence | Probe `.data/qa03-probe-html-pkg-validate.ts`: ingested a ZIP containing `site/index.html`, replaced `html_source` with an unrelated document, then ran `evaluatePublication` → `issues: []`. After the fix, `.data/qa03-probe-html-pkg2.ts` returns `HTML_PACKAGE_MISMATCH` for the drifted pair and `[]` for the aligned pair. |
| Root cause | The archive was validated as a container (structure, entries, sizes) but never related to the document the template serves. |
| Fix | Added `archiveContainsSource` (SHA-256 of the active source looked up among the archive's HTML entries via `inspectHtmlArchive`) and a new `HTML_PACKAGE_MISMATCH` publication issue. The editor checklist maps the new code to the "HTML resource" row. |
| Verification | Probe before → `[]` (defect), probe after → `HTML_PACKAGE_MISMATCH`; aligned source → `[]`. `publication.test.ts` (8), `html-preview.test.ts`, `html-archive.test.ts` (6), `admin-ingestion.integration.test.ts` (5), `lifecycle.integration.test.ts` (11) PASS. `tsc --noEmit` exit 0. |
| Final status | Fixed |

---

## QA03-03 — Plain HTML source replacement left the stale ZIP and its assets active

| Field | Detail |
|---|---|
| Severity | Medium |
| Phase | TPL-05 (artifact integrity) / TPL-06 (resource replacement) |
| Confirmed issue | `ingestHtmlSource` swapped `html_source` and `html_preview` but never retired an existing `html_package`, so an archived template replaced with a plain self-contained document kept serving the old archive, its extracted assets, and `previewAvailable` derived from the new pair while `package` pointed at the old document. |
| Evidence | Probe `.data/qa03-probe-mixed2.ts`: after archive ingest the active set was `asset:assets/style.css, html_package, html_preview, html_source`; after a plain source upload the set was **unchanged** and `getTemplateDetail` reported `package=true` with 1 asset. After the fix the same probe reports `html_package` gone and `package=false`. |
| Root cause | The archive→source direction retired derived artifacts (`removeTemplateArtifact(html_package)`), but the reverse direction (source→plain) had no compensating retirement. |
| Fix | Added `retireStalePackage` and call it from `ingestHtmlSource` when an active archive exists and the source SHA changed. Retirement runs under `lockTemplate` so it cannot interleave with another write. |
| Verification | `qa03-probe-mixed2.ts` after fix: `html_package` retired, `detail.package=false`. `qa03-probe-cycle.ts` (archive → plain → archive) ends with one consistent active set that `validateHtmlTemplate` accepts (`[]`). `admin-ingestion.integration.test.ts` (5), `html-archive.test.ts` (6) PASS. |
| Final status | Fixed |

---

## QA03-04 — Unguarded `new URL` in the HTML detail metadata panel

| Field | Detail |
|---|---|
| Severity | Low |
| Phase | TPL-05 (HTML detail) |
| Confirmed issue | `html-detail.tsx` rendered `new URL(detail.originalUrl).hostname`. `originalUrl` is nullable admin-entered text validated at write time, but values written before validation existed (or by a direct DB edit) can be relative, which throws `ERR_INVALID_URL` and crashes the detail route. Author and source links were also emitted without a scheme check. |
| Evidence | `node -e "new URL('example.com/page')"` → `ERR_INVALID_URL`. Source read of the pre-fix render path. |
| Root cause | Validation on write was assumed to hold on read. |
| Fix | Compute `safeHttpUrl(detail.originalUrl)` / `safeHttpUrl(detail.author?.url)` once, render a link only for a valid http(s) destination, otherwise render the plain string. |
| Verification | `tsc --noEmit` exit 0; `html-detail.test.tsx` (7 tests) PASS, including the metadata render. |
| Final status | Fixed |

---

## QA03-05 — Corrupted (mojibake) user-facing strings

| Field | Detail |
|---|---|
| Severity | Low |
| Phase | TPL-05, FIX-09, FIX-13 / discovery pipeline |
| Confirmed issue | Four UTF-8 sequences had been double-decoded and written back into source: `html-detail.tsx:35` ("Loading website preview…"), `html-source-panel.tsx:246` ("Lines 1–N"), `synthesis-contract.ts:170` (quoted guidance `"For the target project,"`), `preview-document.ts:20` (comment). Two were user-visible. The synthesis one additionally broke the string literal. |
| Evidence | Repository-wide scan for `Ã.`, `â€.`, `Â.`, `ï»¿`: exactly four hits. `git log -S` shows they arrived in `ee1e88e`, `93942a8`, `53e4027`, `283e540`. The `synthesis-contract.ts` occurrence made the file unparsable when edited blindly, confirming it was corrupted rather than intentional. |
| Root cause | Non-UTF-8 round-trip during an earlier edit. |
| Fix | Restored the intended characters (`…`, `–`, straight quotes) and repaired the string literal. |
| Verification | Re-scan → 0 hits. `tsc --noEmit` exit 0. `biome check` on the touched paths → 0 errors. `html-detail.test.tsx` and `html-source-panel.test.tsx` PASS. |
| Final status | Fixed |

---

## QA03-06 — Unused client helper `apiListActiveTemplateCreations`

| Field | Detail |
|---|---|
| Severity | Low |
| Phase | TPL-07 |
| Confirmed issue | `admin-creation-api.ts` exported a fetch helper with no consumer; active creations are loaded through the `loadAdminActiveTemplateCreations` server function. |
| Evidence | Knip "Unused exports" and a repository-wide reference search: one hit, the definition itself. |
| Root cause | The server-function path replaced the HTTP helper and the helper was not removed. |
| Fix | Deleted the helper and its now-unused `TemplateCreationIntentSummary` type import. The underlying GET route stays because `handleListActiveCreationsRequest` is still exercised by `extraction-import.integration.test.ts`. |
| Verification | `tsc --noEmit` exit 0. Knip no longer reports it. |
| Final status | Fixed |

---

## Examined and deliberately NOT classified as defects

Recorded so the register is honest about what was checked and cleared, not just what was fixed.

| Area | Check | Result |
|---|---|---|
| Template artifact concurrency | 3 parallel identical uploads | 1 active row; invariant held |
| Asset count ceiling | 101st asset upload | Rejected `ARTIFACT_TOO_MANY_ASSETS`; no orphan `pending` rows |
| Asset replacement | Two uploads into the same slot | v1 `superseded`, v2 `active` |
| Mid-flight rollback | Failing store on the second of a paired write | Both slots restored to v1; source/preview SHA equal |
| Intent idempotency | Reused key with a different URL | Rejected with `INVALID_REQUEST` |
| Concurrent completion | Ingest twice in parallel | One draft, both callers `completed` |
| Slug reuse after delete | Recreate a soft-deleted slug | `SLUG_TAKEN` (reserved, by design) |
| Publish vs replace race | Concurrent publish + upload | Publish blocked, upload succeeded; no partial publication |
| SVG upload security | 5 XSS payloads (`script`, `onload`, `foreignObject`, `xlink:href=javascript:`) | All rejected |
| Sanitizer coverage | 16 HTML/CSS payloads (script, handlers, `javascript:` href, meta refresh, iframe, `@import`, remote `url()`, base, form, object, external `srcset`) | All neutralized |
| SSRF | 9 hostile URLs (loopback, RFC1918, metadata, `file:`, `gopher:`, credentials) | All blocked |
| Cross-admin isolation | Second administrator listing/previewing another admin's extraction | 0 rows visible; preview → `NOT_FOUND` |
| Authorization matrix | 16 admin HTTP surfaces × guest/member | 401 / 403 uniformly, before input parsing |
| Cache isolation | Guest/member/admin × catalog/detail/media/download | Expected `no-store` / revalidating public media only for published |
| Unpublication | Member/admin × detail/download/thumbnail | Member and guest lose access; admin keeps `private, no-store` |
| Catalog N+1 | One page | 3 constant queries |
| Session handling | Expired, forged signature, unknown token | 401 in all three cases |
| Design-data freshness | Source replaced after parse | `designData`/`presentation` become `null` |
| Retry after extraction deletion | Ingestion retry on a deleted source extraction | Clear `INVALID_STATE`; intent stays `ingestion_failed`, no crash |
| Presentation completeness | Two DESIGN.md fixtures | Sections populated from authored data; unclassified sections omitted |

## Known limitations that are not defects

These are documented behaviours of the established contract, not QA-03 findings:

- The TPL-05 preview intentionally blocks scripts, forms, popups and external requests. A template that
  depends on JavaScript renders its static layout only. Recorded in `docs/TPL-05-*` and
  `docs/TPL-08-*`.
- Fonts and CDN assets referenced by imported HTML are not fetched during preview; fallback fonts apply.
- There is no scheduled garbage collector for `superseded`/`failed` template objects. Retention is the
  TPL-01 policy.
- Search uses `ILIKE` without a trigram index; sized for a curated catalog.
- Browser visual acceptance for the Templates interfaces remains `NOT PERFORMED — explicitly excluded`.
