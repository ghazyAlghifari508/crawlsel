# FIX-03 — Scrape Images Extraction Reliability & Capture Engine Investigation

Date: 2026-12-28

## A. Implementation status

**COMPLETE** for the FIX-03 scope. The historical Notion `CAPTURE_FAILED` failure was investigated using the stored database job record and credit ledger, reproduced, and linked to the pre-FIX-01 `tsx` `keepNames` bug fixed in `ec829a1`. Additional confirmed reliability defects across browser lifecycle, Playwright abort handling, responsive `srcset` expansion, lazy-image settling, discovery parsing, sequential retrieval, captured-byte reuse, SHA-256 unique-constraint races, and stage diagnostics were fixed and verified against controlled fixtures, local Chromium, live public websites, and live Cloudflare Browser Run + Cloudflare R2 on an isolated test database.

Not performed or not applicable: visual Browser QA (prohibited without explicit authorization), live multi-session concurrency stress-testing on Cloudflare Browser Run (account quota serializes sessions), and global extraction error-state redesign (deferred to UI-24). Per `docs/prompts/p3.md` Section 48, commits remain local and were **not pushed**.

## B. Confirmed root cause

### Historical Notion failure (`d3f45751-338d-423e-9ede-b59e7a23d1f5`)

The local database contains one stored Scrape Images job against `https://www.notion.com/`:

- **Job ID:** `d3f45751-338d-423e-9ede-b59e7a23d1f5`
- **Timestamps:** created `2026-12-27T14:30:43.661Z`, updated `2026-12-27T14:32:20.288Z` (2 attempts; both before FIX-01 commit `ec829a1` on `2026-12-28T06:50:58+07:00` / `2026-12-27T23:50:58Z`)
- **Failure metadata:** `errorDetail: "CAPTURE_FAILED"`, `errorSource: "capture"`, `failureReason: "content-capture"`, `failedAtStage: "capturing"`, `imageDiscovery: "capture-failed"`, `errorMessage: "Image discovery could not be completed."`
- **Affected file / function:** `src/features/scrape/services/capture/image-discovery.ts` (`collectPageImages` → `page.evaluate(discoverImagesInPage, ...)`)
- **Actual failure stage:** Image discovery (after browser launch, navigation, and DOM readiness) — **not** browser initialization or navigation.
- **Root cause:** Under `tsx`, esbuild `keepNames: true` wraps named inner functions inside serialized `page.evaluate(...)` callbacks in `__name(...)`. Pre-`ec829a1`, `guardBrowserContext` did not inject `globalThis.__name ??= (target) => target;`, so `discoverImagesInPage` threw `ReferenceError: __name is not defined`. Probe 1 reproduced the exact exception (`page.evaluate: ReferenceError: __name is not defined`).
- **Diagnostic limitation:** The historical database row did not persist the underlying `cause` message (only the static wrapper `"Image discovery could not be completed."`), and `handler.ts` stamped `imageDiscovery: "capture-failed"` instead of `"discovery-failed"`. Thus the pre-`ec829a1` timestamp, exact wrapper string, and `tsx` reproduction strongly corroborate the FIX-01 `keepNames` root cause while noting the original raw exception string was not persisted.
- **Credit ledger evidence:** Two credit operations (`41f4843f-...`, `5c55044c-...`) each reserved `3` credits and released `3` credits (`settled_credits: 0`, reason `Extraction failed (CAPTURE_FAILED)`).

### Additional confirmed defects found and fixed in FIX-03

| # | File / function | Confirmed defect | Previous behavior → corrected behavior |
| --- | --- | --- | --- |
| 1 | `image-discovery.ts` `discoverImagesInPage` | `srcset` expansion starved the 200-candidate cap | Notion probe on pre-FIX-03 `HEAD` yielded `{"icon":2,"img":42,"srcset":172,"background":1}` (hit 200 halfway down the page with 12+ resized `w=32..3840` copies of single assets) → prefers `currentSrc` (with `"srcset"`/`"picture"` provenance) or single best descriptor when `currentSrc` is absent; Notion discovered 100 distinct assets including `video-poster` |
| 2 | `handler.ts` / `process-queue.ts` | Sequential downloads & zero reuse of captured browser image bytes | Notion probe on pre-FIX-03 `HEAD` spent `68,143 ms` sequentially downloading 200 URLs and hit 90s timeout (`14` `JOB_TIMEOUT`) → reuses verified `2xx` `image/*` responses from `guardBrowserContext` (still gated by `robots.txt` on initial + final hop and `validateStoredImage`) with bounded concurrency (`4`) and `10s` per-resource timeout (`890 ms` locally; `28,648 ms` total live on CF+R2) |
| 3 | `image-discovery.ts` `collectPageImages` | 50 parallel in-browser `new Image()` probes | Fired up to 50 extra requests through `guardBrowserContext`, ignored `AbortSignal`, consumed capture budget and Browser Run time → replaced by pure Node binary header parsing (`image-dimensions.ts`) with DOM `naturalWidth`/`naturalHeight` fallback when `measureResolution: true` |
| 4 | `session.ts` / `guard-context.ts` | Playwright 1.62.0 abort deadlock on concurrent `context.close()` | Reproduced in isolation and in `handler.recovery.integration.test.ts` (pre-existing hang even in FIX-02): calling `context.close()` while `context.newPage()` is in flight left `newPage()` pending indefinitely (25s+ timeout + 10s `HookTimeoutError`) → `raceWithAbort()` wraps context guard setup and `context.newPage()` (closing late pages), and `guarded.dispose()` is bounded to 5s |
| 5 | `persistence.ts` / `process-queue.ts` | Concurrent SHA-256 unique-index race (`23505`) | Caught by `handler.lifecycle.integration.test.ts` when concurrent downloads shared identical `IMAGE_PNG` bytes: both saw no active row and one hit `scrape_artifacts_scrape_kind_sha_idx` → per-SHA serialization in `process-queue.ts` plus `23505` fallback reuse in `persistence.ts` |
| 6 | `session.ts` | `loading="lazy"` settling skipped for Scrape Images | `settleVisualResources` ran only for `options.preview` → now also runs (bounded 4s) for `options.collectImages` |
| 7 | `image-discovery.ts`, `handler.ts`, `navigation.ts`, `local-provider.ts`, `cloudflare-provider.ts`, `worker-loop.ts`, `errors.ts` | Misleading stage diagnostics & missing lifecycle checks | Discovery errors tagged `image-discovery` / `imageDiscovery: "discovery-failed"`; browser close during `page.goto()` tagged `browser-disconnect` instead of `WEBSITE_BLOCKED`; `worker-loop.ts` now persists `error.failureReason`; `LocalChromiumProvider` checks `browser.isConnected()` and clears stale references on `disconnected`; `CloudflareBrowserProvider` tags `browser-init` and bounds `connectOverCDP` with `connectTimeoutMs` (releasing session and closing late connections) |
| 8 | `image-discovery.ts`, `candidates.ts`, `data-url.ts`, `prepare-candidates.ts`, `validate-image.ts`, `site-policy.ts`, `image-card.tsx`, `images-failure-summary.tsx` | Discovery gaps & URL/scheme handling | Stateful WHATWG-style `srcset` parser; open Shadow DOM traversal; quote- and escape-aware CSS `background-image`/`image-set()` (ignoring gradients) + bounded `::before`/`::after` (1,000 elements); SVG `<image>`/`<feImage>`, `<video poster>`, `<input type="image">`; bounded `data:image/*` decoding (2 MB max, canonicalized by SHA-256 above 4,096 chars); `blob:` and unsupported schemes counted as skipped without failing the job; unseen `2xx` `image/*` network responses added as `"network"`; `image/jpg` and `image/pjpeg` aliases for verified JPEG; `parseAndValidateFormat` checked before `robots.txt` fetch; `openOriginal` hidden for non-HTTP(S) URLs |

## C. External source-code research

Cloned `--depth 1` into a temporary directory outside the repository (`$env:TEMP\crawlsel-fix03-research`), inspected directly, and deleted after research. No external source code was copied into Crawlsel.

- **AGPL-3.0-or-later** repositories (`SingleFile`, `single-file-core`, `browsertrix-crawler`, `firecrawl`) were studied for technique only; copying source would impose AGPL source disclosure incompatible with Crawlsel.
- **Apache-2.0** repositories (`playwright`, `crawlee`) and **MIT** helper (`html-srcset-parser.js` inside `single-file-core/vendor`) were also studied conceptually and implemented independently.
- **Installed Playwright version:** `1.62.0` (`node_modules/playwright-core/package.json`).

| Repository | Commit/version | Source file | Function | Pattern studied | Adaptation |
| --- | --- | --- | --- | --- | --- |
| [SingleFile](https://github.com/gildas-lormeau/SingleFile) | `5f8aa2a3` (`v1.2.4`, AGPL-3.0-or-later) | `package.json` | — | Wrapper over `single-file-core` (`^1.36.0`) | Not installed; inspected `single-file-core` directly |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `9249fd98` (`v1.37.0`, AGPL-3.0-or-later) | `core/helper.js` | `getCurrentSrc`, `getSourceSize`, `getResourcesInfo`, `getShadowRoots` | Prefer browser-selected `currentSrc`, match `<picture> > source`, traverse open shadow roots | Independent in-page selection & shadow traversal in `image-discovery.ts` |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `9249fd98` (`v1.37.0`, AGPL-3.0-or-later) | `core/lib/processor-helper-common.js` | `keepDisplayedSrcsets`, `processSrcset`, `IMAGE_SET_FUNCTION_NAMES` | Keep displayed responsive candidate instead of expanding unused variants; handle `image-set()`/`-webkit-image-set()` | Prefer `currentSrc` + `"srcset"`/`"picture"` provenance; pick first/best `image-set()` URL |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `9249fd98` (`v1.37.0`, MIT vendor file) | `vendor/html-srcset-parser.js` | `process` | WHATWG character-state `srcset` parsing preserving commas in URLs and `data:` URIs | Independent stateful parser in `candidates.ts` (`parseSrcsetEntries`) and `image-discovery.ts` |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `9249fd98` (`v1.37.0`, AGPL-3.0-or-later) | `processors/lazy/content/content-lazy-loader.js` | `process`, `triggerLazyLoading` | Bounded lazy-loading wait with idle/force timeouts | Reused Crawlsel's existing bounded `settleVisualResources` (4s) for Scrape Images |
| [Playwright](https://github.com/microsoft/playwright) | `854ed017` (`v1.67.0-next` upstream; `v1.62.0` installed, Apache-2.0) | `packages/playwright-core/src/server/chromium/crBrowser.ts`, `src/server/frames.ts` | `CRBrowser.connect`, `isConnected`, `_didDisconnect`, `_recalculateNetworkIdle` | Connection-state check via `isConnected()`; `networkidle` tracks active requests and can remain busy on streaming pages | Checked `browser.isConnected()` + `disconnected` listener in `local-provider.ts`; retained bounded `domcontentloaded` + bounded idle wait + `raceWithAbort()` around `newPage()` |
| [Crawlee](https://github.com/apify/crawlee) | `1e2b8231` (Apache-2.0) | `packages/browser-crawler/src/internals/browser-crawler.ts`, `packages/browser-pool/src/browser-pool.ts` | `navigate`, `isNavigationTimeoutError`, `closePage`, `retireBrowserController` | Shared navigation timeout window; separating timeout from disconnection/blocked errors; best-effort cleanup on close | Explicit timeout/disconnect classification in `navigation.ts`; bounded `dispose()` in `guard-context.ts`; `connectTimeoutMs` in `cloudflare-provider.ts` |
| [Browsertrix Crawler](https://github.com/webrecorder/browsertrix-crawler) | `ec9d9a47` (`v1.16.0-beta.0`, AGPL-3.0-or-later) | `src/util/browser.ts`, `src/util/reqresp.ts`, `src/util/constants.ts` | `Browser.close`, `_init`, `RequestResponseInfo.fillResponse`, `PAGE_OP_TIMEOUT_SECS` | Clear browser ref on `disconnected`; bound `close()` to 5s; strip `#hash` and record response `resourceType` | `disconnected` reset in `local-provider.ts`; 5s bound in `guarded.dispose()`; hash-free reuse key in `resources.ts` |
| [Firecrawl](https://github.com/firecrawl/firecrawl) | `dc892313` (AGPL-3.0) | `apps/api/src/scraper/scrapeURL/lib/extractImages.ts`, `error.ts` | `parseSrcsetUrls`, `extractImageCandidates` | Data-URI/CDN comma-aware `srcset` scan; extracting `<video poster>`, `background-image`, `<picture>`, and not copying `<img>` box sizes onto responsive variants | Same separation of intrinsic vs display dimensions; `<video poster>` and `<picture>` provenance; kept independent error codes |
| [Cloudflare Browser Run docs](https://developers.cloudflare.com/browser-rendering/) | Official docs (via search) | DevTools Browser / Limits | `POST /devtools/browser?keep_alive`, `DELETE .../devtools/browser/{id}` | Default 60s idle close, max 20 min `keep_alive`, HTTP `429` with `Retry-After` on concurrency/rate limits, explicit `DELETE` cleanup | Preserved `keepAliveMs` (60s default, 20 min cap), `429 -> BROWSER_CAPACITY`, added `connectTimeoutMs` + late-close guard, kept worker concurrency `1` |
| [Cloudflare R2 docs](https://developers.cloudflare.com/r2/) | Official docs (via search) | S3 compatibility / Limits | `PutObject` / `ListObjectsV2` / SigV4 | Private buckets by default; `Content-Type` header maps to `httpMetadata.contentType`; 5 GiB single-part, 8 KB custom metadata, 1,024 B key limit | Confirmed `R2ArtifactStore` uses SigV4 private bucket, bucket-root listing, safe keys well under 1,024 B, no public bucket exposure |

Note: Installed `playwright-core` `1.62.0` ships bundled JS (`coreBundle.js`) rather than raw `lib/server/*.js` files, so server source citations above reference the cloned upstream `microsoft/playwright` commit `854ed017`.

## D. Extraction architecture before and after

### Before

```text
Job queued (worker concurrency = 1)
  -> acquireBrowser() (no isConnected() check; no connectOverCDP timeout)
  -> policy(request.url) (robots.txt)
  -> capturePage(collectImages)
       -> navigateAndSettle (disconnect misclassified as WEBSITE_BLOCKED)
       -> NO settleVisualResources for loading="lazy"
       -> page.evaluate(discoverImagesInPage) (pre-ec829a1 threw __name ReferenceError;
          expanded all srcset variants into 200-cap; regex CSS url(); no shadow DOM)
       -> up to 50 parallel in-browser new Image() probes (ignored AbortSignal)
       -> discarded all captured image response bytes
  -> sequential for-loop fetchImageAsset (concurrency = 1, 25s timeout, Accept: */*)
  -> validateStoredImage -> persistVerifiedImage (no SHA-256 race lock)
  -> on deadline/abort: throw JOB_TIMEOUT, discard usable partial progress
```

### After

```text
Job queued (worker concurrency = 1)
  -> acquireBrowser() (Local checks isConnected() + disconnected listener;
                       CF bounds connectOverCDP with connectTimeoutMs + cleanup)
  -> policy(request.url) (validates URL format/private IP before robots.txt)
  -> capturePage(collectImages)
       -> raceWithAbort() on guardBrowserContext() and context.newPage()
       -> recordImageResource() retains only 2xx image/* responses (within 50 MB cap)
       -> navigateAndSettle (disconnect -> browser-disconnect; timeout -> WEBSITE_NAVIGATION_TIMEOUT)
       -> bounded settleVisualResources(4s) triggers loading="lazy" images
       -> collectPageImagesDetailed(): shadow DOM, selected currentSrc/picture/srcset,
          lazy attrs, quote-aware CSS url()/image-set() + bounded ::before/::after,
          SVG <image>/<feImage>, <video poster>, <input type="image">, icon <link>,
          bounded data:image/*, skip tally for blob/unsupported/malformed/over-cap
  -> prepareImageCandidates(): HTTP(S) normalize + unseen 2xx network images ("network")
     + bounded data:image/* decoding & SHA-256 canonicalization + skip counts
  -> processImageQueue(): bounded concurrency (4), 10s per-image timeout, image Accept header,
     reuses captured bytes (still gated by robots.txt on initial + final hop and delete-after-use),
     validates content signature (incl. image/jpg, image/pjpeg aliases), reads intrinsic dimensions
     from binary headers (fallback to DOM naturalWidth/Height), per-SHA write lock + 23505 reuse,
     serialized progress updates, deadline-safe partial completion when >= 1 image is saved
  -> outcome classification ("complete" | "partial" | "empty" | "all-failed")
     + sanitized stage failure logging + credit settlement
```

## E. Image discovery support matrix

| Image source | Previous support | New support | Verification | Limitations |
| --- | --- | --- | --- | --- |
| Standard `<img>` (`currentSrc`/`src`) | Yes | Yes (with `complete && naturalWidth > 0` check) | Unit, integration, Notion, Linear, CF+R2 | Elements beyond `domScanElements` (5,000) not scanned |
| `<picture>` / `<source>` | Partial (dumped all `srcset` entries ignoring `media`) | Yes (`mediaMatches()` + prefers `currentSrc`, fallback to best entry) | `image-discovery.integration.test.ts` (`/extended`) | Only matching media query at 1440×900 viewport |
| Responsive `srcset` | Expanded all variants (starved 200 cap on Notion) | Stateful WHATWG-style parser; prefers `currentSrc` (or best descriptor when unloaded) | `candidates.test.ts`, `image-discovery.integration.test.ts`, Notion | Intentionally does not download unselected width/density variants |
| Lazy-loaded images | `data-src`, `data-original`, `data-lazy-src` only; no `settleVisualResources` | Adds bounded `settleVisualResources` (4s) for `loading="lazy"` + `data-srcset`/`data-lazy-srcset` (best entry) | `image-discovery.integration.test.ts`, Notion | Infinite-scroll/click-triggered JS loaders not triggered |
| CSS `background-image` | Fragile regex; no `image-set()`, no pseudo-elements | Quote/escape-aware parser for `url()` + `image-set()`/`-webkit-image-set()`; ignores gradients; bounded `::before`/`::after` (1,000 elements) | `image-discovery.integration.test.ts`, Notion, Linear | Pseudo-element scan bounded to 1,000 elements; hover/other-state backgrounds not loaded |
| Open Shadow DOM | No | Yes (within 5,000 element budget) | `image-discovery.integration.test.ts` (`/extended`) | Closed shadow roots inaccessible |
| External SVG (`<img>`, icon, CSS, `<svg><image>`) | `<img>`, icon, CSS only; strict `<svg>...</svg>` check | Also `<svg><image>`/`<feImage>`, served with `CSP: sandbox; default-src 'none'` | `artifact-http.integration.test.ts`, Notion (38 SVGs saved) | Unsafe SVG (`<script>`, `DOCTYPE`, handlers, external URIs) rejected |
| Inline `<svg>` elements | Not extracted | Not extracted (documented; avoids unsafe standalone SVG synthesis) | Code review | Out of scope for FIX-03 |
| `<video poster>` & `<input type="image">` | No | Yes | `image-discovery.integration.test.ts`, Notion (`video-poster: 1`) | Video frames/streams remain blocked (`media`) |
| `data:` image URLs | Dropped silently | Bounded RFC 2397 decoding (2 MB max, allowed image MIME, SHA-256 canonical key above 4,096 chars, `openOriginal` hidden) | `data-url.test.ts`, `prepare-candidates.test.ts`, `image-discovery.integration.test.ts`, `images-result-view.test.tsx` | Non-image `data:` (e.g. `data:,` favicon on `example.com`) skipped as `unsupported-scheme` |
| `blob:` URLs | Dropped silently | Not fetched from Node; counted accurately in `imageSkipReasons["blob-url"]` | `image-discovery.integration.test.ts` | Context-scoped blob extraction not implemented |
| Network-discovered images | Discarded | Unseen `2xx` `image/*` responses added as `"network"` (capped at 200) and cached bytes reused | `prepare-candidates.test.ts`, `handler.recovery.integration.test.ts`, Notion, CF+R2 | Does not inspect non-`2xx` or non-`image/*` responses; honors `robots.txt` |

## F. Failure handling

- **Browser initialization:** Local launch errors/timeouts and Cloudflare session/CDP errors/timeouts throw `CAPTURE_FAILED` with `failureReason: "browser-init"` (Cloudflare `429` remains `BROWSER_CAPACITY` with `Retry-After`).
- **Browser disconnection:** Closed page or CDP disconnect errors during navigation or discovery throw `CAPTURE_FAILED` with `failureReason: "browser-disconnect"` instead of misreporting `WEBSITE_BLOCKED`.
- **Navigation timeout:** Remains `WEBSITE_NAVIGATION_TIMEOUT` (`failureReason: "navigation-timeout"`).
- **Image discovery failure:** Throws `CAPTURE_FAILED` (or `NO_ANALYZABLE_CONTENT` on invalid list) with `failureReason: "image-discovery"` and sets `metadata.imageDiscovery = "discovery-failed"`.
- **Resource-level failure:** Individual HTTP errors, validation errors (`INVALID_IMAGE`, `UNSAFE_SVG`, `IMAGE_TOO_LARGE`), `robots.txt` denials (`WEBSITE_ACCESS_DENIED`), private URL blocks (`PRIVATE_URL_BLOCKED`), or origin rate limits (`429` stops further fetches on that origin) persist failed `scrape_images` rows without failing the job when other images succeed (`imageOutcome: "partial"`).
- **Empty image result:** Completed capture with 0 eligible images completes with `imageDiscovery: "none"`, `imageOutcome: "empty"` (never classified as a capture failure).
- **All-resources-failed:** Records every failed row, updates counts, logs sanitized diagnostic metadata, then fails with `classifyImageFailures(...)`.
- **Artifact persistence / quota failure:** Stops further writes (`quotaFailure`), persists remaining rows as failed with `STORAGE_FAILED`, cleans up newly written objects on metadata-write failure. Concurrent identical SHA-256 writes share the existing active artifact without throwing `23505`.
- **Retry behavior:** Per-resource HTTP retrieval retries once after 400 ms only for `5xx` or `FETCH_TIMEOUT` (never for `4xx`, invalid content, or blocked URLs). Durable job retries follow existing `retry-policy.ts` and `SCRAPE_JOB_MAX_ATTEMPTS = 3`.
- **Cancellation & deadline:** `raceWithAbort()` prevents `context.newPage()`/`guardBrowserContext()` from hanging on concurrent `context.close()`. Near `deadlineAt - 5s`, if at least one image is persisted, unstarted items are counted under `imageSkipReasons.deadline` and the job completes as `"partial"`; if zero images are persisted or `signal.aborted` fired, it throws `JOB_TIMEOUT`.
- **Job finalization & cleanup:** `updater.complete()` returning `false` throws `lease-lost`. `lease.release()` and `guarded.dispose()` (5s cap) ignore cleanup errors so cleanup never overrides a successful result. `worker-loop.ts` now preserves `error.failureReason` on failed jobs.

## G. Provider compatibility

| Provider | Scenario | Expected | Actual | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| Local Chromium | Controlled discovery & extended fixtures | All supported sources discovered, skipped schemes counted | 3/3 tests passed | PASS | `image-discovery.integration.test.ts` |
| Local Chromium | Full worker lifecycle, partial/empty/all-failed, security, recovery | Stored artifacts, owner scope, retry recovery, abort lease release | 10/10 integration tests passed | PASS | `handler.lifecycle`, `handler.security`, `handler.recovery` |
| Local Chromium | Live `https://www.notion.com/` probe | Complete without `srcset` starvation or timeout | 100/100 saved, 0 failed, 98 reused, 99 with dims, 11.46 s total | PASS | Scratch probe (`probe-live-sites.ts`) |
| Local Chromium | Live `https://linear.app/` probe | Preserve allowed images, honor `robots.txt` (`Disallow: /cdn-cgi/`) | 8/31 saved, 23 `WEBSITE_ACCESS_DENIED`, partial, 12.59 s total | PASS | Scratch probe + `linear.app/robots.txt` |
| Local Chromium | Live `https://example.com/` probe | Truthful empty result | 0 discovered, 1 `unsupported-scheme` (`data:,`), 0 failed, 3.21 s | PASS | Scratch probe |
| Cloudflare Browser Run | Unit adapter (flat/nested payload, auth header, 429, CDP timeout cleanup) | Session acquired, timeout releases session & closes late browser | 10/10 tests passed | PASS | `browser-providers.test.ts` |
| Cloudflare Browser Run + R2 | Bounded live Notion extraction (isolated test DB, concurrency 1) | Completed job, R2 artifacts, manifest, HTTP delivery, credit settlement, cleanup | `completed` in 28.65 s, 100/100 saved in R2 (`31 png`, `31 webp`, `38 svg`), 99 with dims, lease released (`1`), 3 credits settled, inline 200 / download attachment / foreign 404, 100/100 R2 objects deleted | PASS | Scratch live verifier (`verify-cf-r2-images.ts`) |
| Cloudflare Browser Run | Simultaneous multi-session concurrency | Not tested (P10 confirmed HTTP 429 on 2nd session) | Not run; worker concurrency stays `1` | NOT VERIFIED | Bounded quota policy |

## H. Resource limits and performance

| Limit | Value | Notes |
| --- | --- | --- |
| `imageCandidates` | `200` | Unchanged; no longer starved by unselected `srcset` variants |
| `domScanElements` | `5,000` | Unchanged; skips non-visual tags for `getComputedStyle` |
| `pseudoScanElements` | `1,000` | New bound for `::before`/`::after` background inspection |
| `imageDownloadConcurrency` | `4` | New bound replacing sequential (`1`) loop |
| `imageFetchTimeoutMs` | `10,000 ms` | New per-image cap (down from 25s transport default) |
| `imageDataUrlMaxBytes` | `2,000,000 B` | New decoded bound for `data:image/*` (checked before decoding) |
| `SCRAPE_MAX_ASSET_BYTES` / `image` artifact | `15,000,000 B` | Unchanged |
| `scrapeBytes` / `ownerBytes` | `100 MB` / `500 MB` | Unchanged |
| `captureMaxRequests` / `captureMaxBytes` | `500` / `50 MB` | Unchanged; `recordImageResource` retains only `image/*` for Scrape Images |
| `DEADLINE_SAFETY_MARGIN_MS` | `5,000 ms` | Reserves finalization window for partial results |
| `guarded.dispose()` bound | `5,000 ms` | Prevents hung Chromium close from stalling worker pool |
| Worker concurrency | `1` | Unchanged |

Measured Notion comparison (single runs; network timing varies):

- Pre-FIX-03 `HEAD` (local Chromium, sequential, 200 expanded `srcset` URLs, 50 browser probes): `captureMs: 20,651`, `downloadMs: 68,143`, `totalMs: 90,198` (timed out with 14 `JOB_TIMEOUT`).
- Post-FIX-03 (local Chromium, byte reuse, concurrency 4, header dims, selected `srcset`): `captureMs: 9,182`, `downloadMs: 890`, `totalMs: 11,460` (100/100 saved, 0 failed).
- Post-FIX-03 (live Cloudflare Browser Run + R2 + test PostgreSQL): `elapsedMs: 28,648` (100/100 saved, 0 failed, 100 R2 objects persisted and subsequently deleted).

## I. Artifact and download integrity

- **Manifest integrity:** `scrape_images` rows link to active `scrape_artifacts` rows; counts (`discoveredImages`, `processedImages`, `savedImages`, `failedResources`, `pendingImages`, `duplicateCandidates`, plus new optional `skippedCandidates` / `imageSkipReasons`) reflect actual persisted state and never fabricate artifacts.
- **Local FS and R2 compatibility:** Both stores work unchanged; live R2 verification persisted 100 objects and removed all 100 via `deleteScrapeHistoryEntry` (first 25) + `processArtifactDeletions(db, store, 200)` (remaining 75, `failed: 0`).
- **Individual downloads:** Owner-scoped `GET /api/scrape/$id/artifact/$artifactId` revalidates bytes via `validateStoredImage`, serves `image/*` inline by default or `attachment` with `?download=1`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`. Verified live on R2 (`200`, `image/svg+xml`, `attachment; filename="www.notion.com.svg"`, foreign `404`).
- **ZIP downloads:** Searched `src/`, `package.json`, and `docs/P06-scrape-images.md` for `zip|ZIP|archive|JSZip|archiver|fflate` — **no ZIP download implementation exists in Crawlsel**; none was added per Section 33 scope boundary.
- **Metadata accuracy:** Verified `format` derives from sniffed MIME; intrinsic `width`/`height` derive from binary headers (or DOM `naturalWidth`/`naturalHeight` when header returns `null`, e.g. AVIF) when `measureResolution: true`, and remain `null` when disabled.

## J. Security verification

- **URL / SSRF / redirects:** Public HTTP(S) only; `parseAndValidateFormat` runs before `robots.txt` lookup in `site-policy.ts`; `fetchAsset` pins validated DNS IP and revalidates every redirect hop; `guardBrowserContext` blocks WebSocket/Worker/SharedWorker, non-GET/HEAD, media, private hosts, and unsafe schemes.
- **Reused browser bytes:** Still pass `policy(image.url)` (and `policy(cached.finalUrl)` on redirects) and `validateStoredImage` before persistence; `data:` URLs are strictly MIME-filtered and size-bounded before decoding.
- **Content validation & SVG safety:** Magic-byte signature checks for PNG, JPEG (including `image/jpg` and `image/pjpeg` aliases), GIF, WebP, AVIF, ICO; HTML disguised as image rejected; SVG rejects `DOCTYPE`/`ENTITY`, scripts, handlers, `foreignObject`, and external URIs; served with sandbox CSP.
- **UI link safety:** `ImageCard` and `ImagesFailureSummary` suppress external `openOriginal` links for non-HTTP(S) URLs (e.g. `data:` URLs).
- **Authorization & secrets:** Unchanged FIX-04 session/ownership enforcement; foreign artifact reads return `404`; live logs/reports emit no credentials, cookies, tokens, or signed query strings.

## K. Credit accounting

- **Policy verified in `src/features/billing/catalog.ts` & `src/features/billing/services/ledger.ts`:** Scrape Images costs a fixed `3` credits per extraction job (reserved atomically at creation).
- **Successful (`complete`) & usable partial (`partial`):** Settles `3` credits once (`outcome === "completed"`). Confirmed live on CF+R2 (`reserved: 3, settled: 3, status: "settled"`).
- **All-failed / total capture failure / timeout / storage failure:** Releases the `3`-credit reservation (`outcome === "failed"`). Confirmed on historical Notion job (both failed attempts released `3` credits each).
- **Internal retries:** Image-level retries (`fetchImageAsset`) and worker retries consume no extra reservation.
- **Empty image result (`imageOutcome: "empty"`):** Because `handler.ts` marks the job `completed` when page capture succeeds with 0 eligible images, `settleScrapeCreditsInTx` currently settles `3` credits. **Policy ambiguity noted:** this phase preserves existing settlement behavior rather than inventing a new refund policy.

## L. Verification results

| Scenario | Expected behavior | Actual behavior | Status | Evidence |
| --- | --- | --- | --- | --- |
| Pre-`ec829a1` `tsx` `keepNames` reproduction | Throws `ReferenceError: __name is not defined` without helper | Threw exact `ReferenceError: __name is not defined` | PASS | Scratch Probe 1 |
| Unit: `data-url.test.ts` | Decode bounded valid data URLs, reject invalid/oversized | 3/3 passed | PASS | Vitest (`task-248`) |
| Unit: `image-dimensions.test.ts` | Parse PNG/GIF/JPEG/WebP/ICO/SVG dims, null for missing/AVIF | 2/2 passed | PASS | Vitest (`task-248`) |
| Unit: `candidates.test.ts` | Stateful `srcset`, best picker, skip merge/total, normalization | 8/8 passed | PASS | Vitest (`task-248`) |
| Unit: `validate-image.test.ts` | Signature check, SVG safety, JPEG aliases, HTML-as-PNG rejected | 4/4 passed | PASS | Vitest (`task-248`) |
| Unit: `prepare-candidates.test.ts` | Network merge, cap, data URL dedup, skip tracking | 2/2 passed | PASS | Vitest (`task-248`) |
| Unit: `navigation.test.ts` | Disconnect -> `browser-disconnect`; network err -> `WEBSITE_BLOCKED` | 2/2 passed | PASS | Vitest (`task-248`) |
| Unit: `browser-providers.test.ts` | Local/CF contracts, `browser-init`, CDP timeout cleanup | 10/10 passed | PASS | Vitest (`task-248`) |
| Unit: `guard-context.test.ts` | Blocking, negotiation, caps, abort, dispose | 5/5 passed | PASS | Vitest (`task-281`) |
| Unit: `retrieval.test.ts` & `failures.test.ts` | Bounded retry, 4xx non-retry, failure classification | 4/4 & 3/3 passed | PASS | Vitest (`task-248`) |
| Component: `images-result-view.test.tsx` | Gallery metadata, filters, copy/download, `data:` hides `openOriginal` | 10/10 passed | PASS | Vitest (`task-248`) |
| Integration: `image-discovery.integration.test.ts` | Standard, `picture`, `srcset` selection, lazy, shadow, `image-set`, SVG, poster, input, data, blob/unsupported skip, cap, dedup | 3/3 passed | PASS | Vitest (`task-308`) |
| Integration: `handler.lifecycle.integration.test.ts` | Full worker lifecycle, partial/empty/all-failed, SHA-256 concurrency | 4/4 passed | PASS | Vitest (`task-248`) |
| Integration: `handler.security.integration.test.ts` | Safe/private redirects, quota failure, no dangling artifacts | 2/2 passed | PASS | Vitest (`task-248`) |
| Integration: `handler.recovery.integration.test.ts` | Retry recovery, 100ms timeout abort & lease release, `discovery-failed` tag, byte reuse + robots | 4/4 passed (3.8s) | PASS | Vitest (`task-281`) |
| Integration: `artifact-http.integration.test.ts` | Safe SVG inline/download, unsafe SVG/mismatch 415, formats, 401 | 3/3 passed | PASS | Vitest (`task-248`) |
| Integration: Cross-mode regression | `html/preview-fidelity`, `html/handler`, `design/handler`, `crawl/handler.lifecycle`, `jobs/billing-integration`, `read/history-lifecycle` | 7/7 files, 29/29 tests passed | PASS | Vitest (`task-308`) |
| Live local Chromium: Notion / Linear / Example | Bounded public extraction | Notion 100/100 (11.46s), Linear 8/31 partial (robots.txt), Example 0/0 empty | PASS | Scratch `probe-live-sites.ts` |
| Live Cloudflare Browser Run + R2: Notion | End-to-end job, R2 storage, HTTP auth, credit settlement, cleanup | `completed` (28.65s), 100/100 R2 objects, 3 credits settled, foreign 404, 100/100 cleaned | PASS | Scratch `verify-cf-r2-images.ts` |
| Typecheck (`tsc --noEmit`) | 0 diagnostics | Passed | PASS | Final check (`task-314`) |
| Biome check (51 touched/scoped files) | 0 errors, 0 warnings | Passed | PASS | Final check |
| Knip (touched/created image modules) | 0 unused exports | Passed after removing unused `collectPageImages` | PASS | Final check (`task-314`) |
| Production build (`bun run build`) | Client + SSR build | Passed (`1.51s`) | PASS | `vite build` |
| Browser UI / visual QA | Excluded without explicit permission | Not executed | NOT VERIFIED | Policy boundary |

Note: `capturePage` `deadline-safe partial completion` logic is implemented in `process-queue.ts` and typechecked/built, though not separately isolated in a unit test beyond timeout recovery.

## M. Repository changes

- **Created:**
  - `src/features/scrape/utils/images/data-url.ts` (+ `data-url.test.ts`)
  - `src/features/scrape/services/images/image-dimensions.ts` (+ `image-dimensions.test.ts`)
  - `src/features/scrape/services/images/prepare-candidates.ts` (+ `prepare-candidates.test.ts`)
  - `src/features/scrape/services/images/process-queue.ts`
  - `src/features/scrape/services/capture/navigation.test.ts`
  - `docs/FIX-03-images-extraction-reliability.md` (this report)
- **Modified:**
  - `src/lib/errors.ts`, `src/worker/worker-loop.ts`, `src/db/schema/scrape.ts`, `src/features/scrape/types/limits.ts`
  - `src/features/scrape/services/capture/{local-provider,cloudflare-provider,navigation,guard-context,session,resources,image-discovery}.ts`
  - `src/features/scrape/utils/images/candidates.ts`
  - `src/features/scrape/services/images/{validate-image,site-policy,retrieval,persistence,handler}.ts`
  - `src/features/scrape/components/results/images/{image-card,images-failure-summary}.tsx`
  - Existing tests: `browser-providers.test.ts`, `image-discovery.integration.test.ts`, `handler.recovery.integration.test.ts`, `validate-image.test.ts`, `candidates.test.ts`, `images-result-view.test.tsx`
- **Deleted:** None (removed unused export `collectPageImages` inside `image-discovery.ts`).
- **Dependencies added / removed:** None.
- **Database migrations:** None (new `ScrapeMetadata` fields are optional JSONB properties).
- **Atomic commits** (local on `main`, **not pushed** per Section 48):
  - `0dce411` `fix(capture): harden browser lifecycle, abort races, and stage diagnostics`
  - `26fbde1` `fix(images): improve candidate discovery, srcset parsing, and data URL support`
  - `44e6d88` `fix(images): bound concurrent retrieval, reuse captured bytes, and guard persistence`
  - `d0e469a` `test(images): cover discovery, lifecycle, abort, and validation regressions`
  - plus the `docs(images): report extraction reliability verification` commit adding this report.
- **Unrelated pre-existing user changes preserved untouched:** `docs/prompts/p1.md`, `docs/prompts/p2.md`, `docs/prompts/p3.md`, `docs/prompts/p4.md`, `docs/prompts/p5.md`.

## N. Remaining limitations

- Historical Notion DB row `d3f45751-338d-423e-9ede-b59e7a23d1f5` did not retain the raw exception `cause` string; the pre-`ec829a1` `keepNames` bug matches timing, error message, and reproduction, without an archived stack trace from the original run.
- Inline `<svg>` elements are not extracted as standalone artifacts; closed shadow roots are inaccessible; JS-triggered infinite scroll or click-gated loaders are not automated.
- `blob:` URLs cannot be downloaded over Node HTTP and are skipped with `imageSkipReasons["blob-url"]` rather than fetched in-context.
- `robots.txt` restrictions (e.g. `linear.app` `Disallow: /cdn-cgi/`) intentionally produce partial results with `WEBSITE_ACCESS_DENIED`; Crawlsel never bypasses access restrictions.
- `AVIF` intrinsic dimensions rely on DOM `naturalWidth`/`naturalHeight` (ISOBMFF `ispe` parsing is not implemented); SVGs without explicit numeric `width`/`height` stay `null`.
- Unselected responsive `srcset` variants are intentionally not downloaded to avoid candidate-cap starvation.
- `deleteScrapeHistoryEntry` drains at most 25 deletion-outbox items per call; scrapes with >25 artifacts leave remaining outbox entries pending until drained (a periodic outbox drain remains a Phase 11 operational recommendation from P10).
- ZIP bulk downloads do not exist in Crawlsel.
- Credit settlement ambiguity for `imageOutcome: "empty"` (`3` credits settled) remains documented pending a product decision.
- Pre-existing `src/db/schema/scrape.ts` is 404 lines (401 before + 3 metadata type lines).
- Full repo-wide `vitest run` and repo-wide `biome check .` were not run (focused and cross-mode suites plus scoped 51-file Biome check passed; FIX-01/FIX-02 documented pre-existing unrelated Biome/Knip items elsewhere).
- Global user-facing extraction error-state redesign is deferred to **UI-24**. Do not proceed automatically.
