# FIX-10: Image Asset Intelligence & Retrieval Reliability

Image extraction no longer presents tracking requests as failed images, accepts ICO files and
mislabelled favicons, and shows undelivered images as a count beside the total.

## 1. Repository baseline

- Branch `main`, starting commit `e777df0`. The working tree held user-owned edits in
  `docs/prompts/`, which were left uncommitted.
- Before any change: `tsc --noEmit` clean; `biome check src` 1 error
  (`src/features/landing/hooks/use-typewriter.ts`, formatting); `vitest run` 2 failed / 681 passed.
- The two baseline failures are `services/html/handler-failures.integration.test.ts` (expects
  `content-capture`, receives `browser-init`) and `utils/html-format.test.ts` (500 KB fixture).

## 2. Previous implementation context

UI-28 introduced the current gallery, its grouped failure panel and the load-more batches. UI-29
introduced the quiet information popover reused here. Robots policy, SSRF protection, artifact reuse
by SHA-256, bounded concurrency and credit settlement existed before and are unchanged.

## 3. Image extraction pipeline

| Step | Location (`src/features/scrape/`) | Role |
| --- | --- | --- |
| Capture | `services/capture/session.ts`, `guard-context.ts` | Guarded Playwright session; Node performs every request |
| Network evidence | `services/capture/resources.ts` | Keeps 2xx responses of type image or `image/*` |
| DOM discovery | `services/capture/image-discovery.ts`, `image-discovery-page.ts` | `img`, `srcset`, lazy attributes, CSS backgrounds, SVG, posters, icons |
| **Classification (new)** | `services/images/prepare-candidates.ts`, `utils/images/tracking.ts` | Normalizes, deduplicates, excludes |
| Retrieval | `services/images/process-queue.ts`, `retrieval.ts` | Robots policy, captured-byte reuse, bounded fetch |
| Validation | `services/images/validate-image.ts`, `image-signature.ts`, `ico.ts` | Verifies bytes, decides the stored type |
| Persistence | `services/images/persistence.ts` | Fenced rows, artifacts shared by SHA-256 |
| Outcome | `services/images/handler.ts` | Counts, outcome, metadata |
| Presentation | `services/read/detail.ts`, `components/results/images/` | Stored result to gallery |

## 4. Confirmed root causes

1. Every successful image-typed network response that the DOM scan had not seen became an image
   candidate. Analytics endpoints answer with a 1×1 GIF, so they qualified.
2. The worker then applied robots.txt to those URLs. A denial was stored as a failed image.
3. Beacons whose robots.txt allowed retrieval were stored and counted as images.
4. Validation required the declared type to equal the detected type. The InsForge favicon is a PNG
   served as `image/vnd.microsoft.icon`, so it was rejected.
5. `INVALID_IMAGE` was presented as "Unsupported format", which hid cause 4.
6. Candidates over the limit were counted once per source in DOM discovery and not at all in the
   network step.

## 5. InsForge evidence

Source: read-only queries on the local database for jobs `c481cca7-423b-4d0b-82c4-805adffd01c4` and
`5250dc23-1bef-41e2-8d11-9152c25f4531` (the user has since deleted the second). Tracking URLs were
not requested. The favicon was requested once because its bytes had not been stored.

- Each job: 106 candidates, 102 stored, 4 failed.
- In `c481cca7`, 15 of the 102 stored rows are 1×1 Google beacons sharing one artifact. The 102 rows
  reference 88 distinct artifacts, 87 of them real images.
- The same job read through the new code gives **87 images and 1 unavailable** (the favicon). No 1×1
  item remains, and all 88 artifacts are still listed.

## 6. Classification of the reported resources

| Resource | Classification | Confidence | Evidence |
| --- | --- | --- | --- |
| `tr.snapchat.com/p` | Tracking | High | Network-only; vendor collection endpoint; stopped by robots.txt |
| `tags.insforge.dev/data` | Tracking | High | Network-only; `event` parameter names a page view; first-party host, so a domain list would miss it |
| `px.ads.linkedin.com/insight_tag_errors.gif` | Tracking | High | Network-only; vendor error-report endpoint |
| `insforge.dev/favicon.ico` | Relevant image, wrongly rejected | Confirmed | HTTP 200, 17,218 bytes, PNG 300×300 labelled as an icon |

The response bytes of the first three were never stored, so their pixel size is unknown. The
classification does not depend on it.

## 7. Upstream research

| Project | Commit | Licence | Finding | Use |
| --- | --- | --- | --- | --- |
| Playwright | `0b42939e` | Apache-2.0 | Resource type comes from the browser and describes the request, not whether the result is content. Favicon requests are hidden from interception | Resource type alone cannot classify; favicons always use direct retrieval |
| Crawlee | `6fa1bd5f` | Apache-2.0 | Blocks by URL pattern; separates retryable from non-retryable errors | Blocking rejected; error split already present |
| single-file-core | `1cbaf350` | AGPL-3.0-or-later | Builds its resource list from the document; bytes override the declared type; HTML is refused as media | Provenance and byte-first validation, as ideas |
| SingleFile | `ba768439` | AGPL | Extension around the core above | Nothing further |
| Firecrawl | `7badcba5` | AGPL-3.0 | Image candidates come from the document only; treats bytes as the source of truth; blocks ad domains | Byte-first idea; domain list rejected |
| file-type | `5c400da1` | MIT | Four-byte ICO check | Too weak alone; payloads are also checked here |
| image-size | `06fad4ff` | MIT | Reads ICO sizes from the directory; picks the largest | Largest-image convention; sizes read from payloads instead |
| sharp | `c9234b9b` | Apache-2.0 | No ICO entry in its image type enum | Not adopted: native decoder, no ICO benefit |

No code was copied and no dependency was added. The sharp conclusion rests on the enum only, because
the partial clone did not allow a full history search.

## 8. Upstream files and functions

- [Playwright](https://github.com/microsoft/playwright): `packages/playwright-core/src/server/network.ts`
  (`_isFavicon`, `resourceType`), `server/frames.ts` (`requestStarted`),
  `server/chromium/crNetworkManager.ts` (`toResourceType`)
- [Crawlee](https://github.com/apify/crawlee): `packages/playwright-crawler` `playwright-utils.ts`
  (`blockRequests`), `packages/core/src/errors.ts`
- [single-file-core](https://github.com/gildas-lormeau/single-file-core): `core/util.js`
  (`guessMIMEType`, `testMediaContentType`), `core/helper.js` (`getResourcesInfo`)
- [SingleFile](https://github.com/gildas-lormeau/SingleFile): inspected for its use of the core
- [Firecrawl](https://github.com/firecrawl/firecrawl): `apps/api/src/lib/image-formats.ts`
  (`sniffImageContentType`), `scrapeURL/lib/extractImages.ts`, `apps/playwright-service-ts/api.ts`
  (`AD_SERVING_DOMAINS`)
- [file-type](https://github.com/sindresorhus/file-type): `source/index.js`
- [image-size](https://github.com/image-size/image-size): `lib/types/ico.ts`, `lib/lookup.ts`
- [sharp](https://github.com/lovell/sharp): `src/common.h` (`ImageType`)

## 9. Alternatives considered

| Alternative | Reason not selected |
| --- | --- |
| Drop all network-only images | Loses real assets; the InsForge job has legitimate network-only SVGs |
| Domain blocklist | The same vendors serve real images, and first-party collectors are missed |
| Remove every 1×1 image | A size alone does not prove tracking |
| Block trackers in the browser | Changes the capture shared by all four modes |
| Decode images with a library | Adds a native decoder for untrusted input without solving classification |

## 10. Selected classification strategy

Classification runs once, before robots lookups and retrieval, on evidence the capture already holds:
provenance, request purpose, final URL, byte signature and size. It makes no request and uses no AI.

| Outcome | Meaning |
| --- | --- |
| Relevant or uncertain | Stays a candidate |
| Tracking resource | Excluded, reason `tracking-resource` |
| Non-image response | Excluded, reason `non-image-response` |
| Duplicate | Merged, or stored once |
| Genuine failure | A candidate that could not be delivered |

## 11. Exclusion rules

- **Network-only:** excluded when the URL is a known collection endpoint (host *and* path) or an event
  parameter names a standard analytics event. Also excluded when the body measures 1×1 and the URL
  has telemetry hints.
- **Referenced by the document:** needs a tracking purpose *and* a one-pixel size, measured or
  declared in the markup.
- **Network-only without an image signature:** excluded as a non-image response.
- **Site icon:** never excluded as tracking.

Metadata stores counts per reason. The worker log adds host names. Paths and parameters are not
recorded, and users see neither the URLs nor an action for them.

## 12. False-positive prevention

A vendor domain, a 1×1 size, a suspicious path or tracking-like parameters are never sufficient alone.
Anything ambiguous stays a candidate. A referenced image that returns HTML also stays, and is reported
as a failure. Regression tests cover each of these.

## 13. Deduplication

- The same URL found in the DOM and in network traffic is one candidate.
- Different URLs with identical bytes share one artifact, as before. The gallery now shows one card
  per stored asset, and `duplicateAssets` records the difference.
- Neither kind counts as a failure.

## 14. ICO support

- Accepted labels: `image/x-icon`, `image/vnd.microsoft.icon`, other icon aliases, and
  `application/octet-stream` when the signature is valid.
- `ico.ts` checks the directory, payload bounds, and each PNG or bitmap payload. One usable image is
  required. Inspection stops once entries claim more bytes than the file has. Pixels are not decoded.
- Dimensions are those of the largest usable image in the file.
- Original bytes are stored and downloaded unchanged, as `image/x-icon` with an `.ico` name.
- An icon label over another verified raster format is accepted and stored under its real type. The
  InsForge favicon is therefore stored as PNG.

## 15. Retrieval reliability

- Mislabelled favicons and untyped raster responses are now accepted when their bytes verify.
- Excluded resources no longer use robots lookups, requests or places under the 200-candidate limit.
- Timeouts, concurrency, retry policy, robots handling and access rules are unchanged.

## 16. Failure classification

| Outcome | Stored as | Shown as |
| --- | --- | --- |
| Retrieved | `completed` row | Gallery card |
| Excluded | Count and reason | Not shown |
| Duplicate | `duplicateCandidates`, `duplicateAssets` | One card |
| Unavailable | Access, network or HTTP code | "The website restricts access" or "The file couldn't be reached" |
| Unsupported | `UNSUPPORTED_FORMAT`, `UNSUPPORTED_MIME` | "This image format isn't supported" |
| Resource limit | `IMAGE_TOO_LARGE`, `ASSET_TOO_LARGE`, `limitedImages` | "The file is too large", or the limit note |
| Invalid content | `INVALID_IMAGE` | "The file isn't a valid image" |

`UNSUPPORTED_FORMAT` is now also assigned to recognised but unsupported images such as TIFF, which
were `INVALID_IMAGE` before. Unsafe SVG and storage failures keep their own categories.

## 17. Count semantics

| Field | Meaning |
| --- | --- |
| `discoveredImages` | Unique relevant candidates, without exclusions |
| `savedImages` | Candidates with a stored artifact |
| `duplicateAssets` | Stored candidates whose bytes another candidate already provided |
| `failedResources` | Relevant candidates that failed |
| `excludedCandidates`, `imageExclusionReasons` | Confirmed exclusions |
| `limitedImages` | Relevant images left out by a limit |

The gallery total is the number of distinct stored assets. "Unavailable" is failed rows plus
`limitedImages`. A job with limited images is `partial`. The new fields live in the existing JSON
metadata, so there is no migration.

## 18. Legacy results

`readScrapeDetail` applies the same tracking rules to stored rows when reading. Rows, artifacts and
metadata are not modified, jobs are not rerun and artifact links still work. Old results have no
`limitedImages`, which reads as zero. A favicon that failed earlier stays unavailable until the user
runs a new extraction.

## 19. Gallery presentation

- Complete: `103 images`. Partial: `102 images · 2 unavailable`, where the second part opens a popover
  with a short explanation and the affected files.
- The popover shows file name, host and a plain reason. URL parameters are not displayed. A name links
  to the original, except for files rejected by safety checks.
- Empty: "No images found". Failed: the shared error card and its retry; the gallery adds only the
  unavailable count when there are affected files.
- The grouped diagnostics panel, its copy and its stylesheet were removed.
- Columns start at 160px instead of 200px, and previews are 120px high instead of 4:3. Small images
  keep their natural size.
- Filters, copy, open, download and load-more are kept. ICO appears in the format filter.

## 20. Credits and jobs

Credit, claim, lease, retry and settlement code was not modified. Settlement still follows job status.
Because beacons no longer count, two unusual pages now end differently:

- A page whose only image traffic is tracking completes as **empty** and is charged as any empty
  result. If those beacons had all been denied, it previously failed and was refunded.
- A page whose only real image fails now **fails** and is refunded, even if a beacon was stored.

## 21. Shared capture

The capture session, guard, resource recorder and browser provider are unchanged. Discovery was split
into two files and gained the `declaredPixel` flag and unique limit counts; it runs for Scrape Images
only. HTML, DESIGN.md and Crawl do not use the changed classification code.

## 22. Security

- SSRF protection, redirect checks, robots policy, byte limits and SVG safety checks are unchanged.
- The declared type never decides the stored type. HTML served as an image is rejected.
- Serving an artifact now also requires its verified type to equal the stored type.
- ICO parsing is bounded by file size and reads headers only.
- SVG is still displayed through `<img>`, never inserted into the page.

## 23. Performance

Classification is linear in the number of candidates and reads headers from bytes already in memory.
Bytes of excluded resources are released before retrieval. No timing comparison was measured.

## 24. Files

**Added:** `utils/images/tracking.ts`, `services/images/image-signature.ts`, `services/images/ico.ts`,
`services/capture/image-discovery-page.ts`, `components/results/images/gallery-model.ts`,
`components/results/images/unavailable-images.tsx`, `tests/image-bytes.ts`,
`utils/images/tracking.test.ts`, `services/images/handler.classification.integration.test.ts` (all
under `src/features/scrape/`); `src/config/copy-images.ts`; `src/db/schema/scrape-records.ts`;
`src/styles/images-unavailable.css`.

**Removed:** `components/results/images/images-failure-summary.tsx`, `src/styles/images-failures.css`,
`groupImageFailures` and `shortUrl`.

**Modified:** discovery, candidate preparation, handler, validation, dimensions, detail read, artifact
response, candidate and failure utilities, gallery view and asset helper, their tests, `copy.ts`,
`globals.css`, `image-card.css`, `images-result.css`, and the scrape schema. `scrape.ts` was already
over the 400-line ceiling, so its JSON record types moved to `scrape-records.ts`; `copy.ts` was split
for the same reason. No table changed.

**Test expectations changed with the contract:**

- TIFF is `UNSUPPORTED_FORMAT` instead of `INVALID_IMAGE`.
- `INVALID_IMAGE` maps to `invalid_content` instead of `format_unsupported`.
- Counts include `duplicateAssets`.
- The ICO and WebP fixtures now contain structurally valid bytes. Their assertions are unchanged.
- Failure-panel assertions now target the popover, and the grouping test was removed with its function.

## 25. Verification

| Check | Result |
| --- | --- |
| `bunx --no-install tsc --noEmit` | Clean, also for each code commit separately |
| `bunx --no-install biome check src` | 1 error, the baseline one in `use-typewriter.ts` |
| `bun run build` | Succeeded |
| `vitest run src/features/scrape src/worker src/db` | 592 passed, 1 failed (102 files) |
| `vitest run`, remaining files | 111 passed (24 files) |
| `validate-image.test.ts`, rerun after an AVIF test was added | 9 passed |
| `bunx --no-install knip`, image-related entries | None reported |

The failing test is `handler-failures.integration.test.ts`, which failed identically at baseline and
covers HTML browser startup. It was neither changed nor hidden. The other baseline failure,
`html-format.test.ts`, passed this time without a related change, so it appears intermittent.

Case coverage: "Automated" means a test exercises the case directly. "Existing data" means the stored
InsForge result rows, read through the new code. The stored image files of that job are in remote
storage and were not re-validated.

| Cases | Evidence |
| --- | --- |
| 1 to 5: PNG, JPEG, WebP, AVIF, SVG | Automated with minimal valid files, not real photographs |
| 6: 40×40 avatar | Automated |
| 7: 48×48 avatar | No separate test; no rule depends on a size above 1×1 |
| 8: valid ICO | Automated, including byte-identical download. The real InsForge favicon bytes validate as PNG 300×300 |
| 9: CSS background | Automated, controlled Chromium page |
| 10, 11: query parameters, third-party host | Automated and existing data |
| 12, 13, 14: pixel, page view, advertising beacon | Automated and existing data |
| 15: non-image response | Automated |
| 16: DOM and network duplicate | Automated |
| 17, 18: access error, timeout | Automated |
| 19: resource limit | Automated |
| 20, 21, 22: malformed ICO, misleading type, HTML content | Automated |
| 23: ambiguous small image | Automated |
| 24 to 27: complete, partial, empty, failed | Automated component tests |
| 28: legacy result | Automated and existing data |

## 26. Acceptance criteria

| Criterion | Status |
| --- | --- |
| Pipeline documented | PASS |
| Root cause of misleading failure counts identified | PASS |
| Relevant assets distinguished from confirmed tracking | PASS |
| Evidence-based classification, no simple domain blocklist | PASS |
| Legitimate small images supported | PASS |
| Exclusions do not inflate failures | PASS |
| Duplicates do not inflate failures | PASS |
| ICO supported in validation, storage, manifest and gallery | PASS |
| Original bytes preserved | PASS |
| Malformed content rejected safely | PASS |
| Genuine failures classified accurately | PASS |
| Counts reflect actual results | PASS |
| Verbose diagnostics removed | PASS |
| Partial results discoverable | PASS |
| Empty results distinct from failures | PASS |
| Legacy artifacts accessible | PASS |
| Gallery density refined | PARTIAL: implemented, visual acceptance pending |
| Image actions functional | PASS in component tests; browser check pending |
| Credit and job semantics unchanged | PASS: code unchanged; see section 20 for affected edge cases |
| Shared HTML, DESIGN.md and Crawl do not regress | PASS in automated tests, except the HTML test that already failed at baseline; no live run |
| Budgets and security boundaries intact | PASS |
| Obsolete code removed | PASS |

## 27. Pending manual checks

- Gallery density, small-image previews and dark mode on desktop and mobile.
- Popover placement, scrolling, keyboard and screen-reader behaviour in a real browser.
- Copy, open and download, including an ICO file, in a real browser.
- One new live extraction of the InsForge page. None was run for this phase.
- Extraction through Cloudflare Browser Run.

## 28. Limitations

- An unknown tracker without an analytics event name, telemetry hints or 1×1 bytes stays a candidate.
  This is deliberate.
- The endpoint list needs maintenance when vendors change their URLs.
- Old results are filtered from URL, source and stored size only. When resolution was not measured,
  weaker matches remain visible.
- An icon label over a verified raster is accepted; other mismatches, such as PNG labelled JPEG, are
  still rejected as before.
- TIFF, BMP, HEIC, JPEG XL and JPEG 2000 remain unsupported.

## 29. Commits

- `280001e` fix(images): verify formats from file signatures and support ICO
- `b8e4f2e` fix(images): exclude confirmed tracking resources from image results
- `3a64d8e` fix(images): omit confirmed tracking rows when reading stored results
- `185d6e0` feat(images): show unavailable images beside a denser gallery
- This report is committed separately as `docs(fix-10)`.

Nothing was pushed or deployed, as the phase instructions require.

## 30. Final status

**COMPLETE** for implementation. Visual acceptance and live verification remain pending, as listed in
section 27.
