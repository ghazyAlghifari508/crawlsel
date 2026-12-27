# FIX-01 — HTML Capture, Preview Engine & CSS Fidelity

Date: 2026-12-28

## A. Implementation status

**COMPLETE** for the FIX-01 scope. The confirmed causes are fixed, verified with a
controlled Chromium fixture and four public sites, and live-checked on
Cloudflare Browser Run + R2. Not verified: pixel-level visual comparison and the
in-app layout of the scaled frame in a real browser (see I). Nothing was pushed.

## B. Confirmed root causes

Reproduced with local Chromium through the pre-fix pipeline
(`capturePage` → `prepareHtmlDocument` → `sanitizePreviewHtml`) against
`https://www.notion.com/`, comparing the live page at 1440×900 with the stored
preview rendered in the result view's ~900 px frame.

| Metric | Live page | Stored preview (before) |
| --- | --- | --- |
| Stylesheets / CSS rules | 53 / 3,514 | 10 / 157 |
| Stylesheet `<link>`s in capture / inlined | 59 / — | — / 8 |
| Loaded font families | NotionInter, Die Grotesk, Termoli | none |
| `<img>` elements loaded | 80 of 102 | 0 of 120 (no `src` survived) |
| Document height | 5,289 px (1440 px wide) | 22,333 px (900 px wide) |

| # | Cause | File / function | Evidence | Previous → corrected behavior |
| --- | --- | --- | --- | --- |
| 1 | Only 8 external stylesheets inlined; >512 KB dropped | `services/html/document.ts` `inlineStyles` | 59 links, 8 inlined | 8 sheets → up to 200 (1.5 MB each, 5 MB total) |
| 2 | Cascade order and `media` destroyed: copies appended at end of `<head>` | same | print sheet applied on screen; later `<style>` lost to earlier sheet (fidelity test RED) | appended → inserted right after each `<link>` with its `media` |
| 3 | Every non-`data:` CSS `url()` → `none`; `@import` deleted | `services/html/preview.ts` `sanitizeCss` | 0 fonts, no backgrounds | dropped → captured bytes embedded, imports inlined before sanitizing |
| 4 | Every remote image reference removed, never embedded | `preview.ts` attribute policy | 0 `<img>` with `src` | blank → displayed candidate embedded |
| 5 | Frame laid out at container width; `meta viewport` is ignored in iframes | `html-preview-panel.tsx`, `.html-preview__frame` | 900 px layout vs 1440 px capture | fluid → capture viewport, scaled to fit |
| 6 | `<noscript>` rendered because `sandbox=""` disables scripting | `preview.ts` | probe: noscript element present | rendered → removed |
| 7 | Adopted stylesheets and shadow roots not serialized; CSSOM rules only for empty `<style>` | `render-page-helpers.ts`, `page.content()` | code; fidelity test RED | omitted → CSSOM serialization, open shadow roots as declarative templates |
| 8 | `href="#…"` navigated the preview frame to the Crawlsel app URL | `preview.ts` | probe: click requested `http://app.test/#t` | navigation → inert `about:srcdoc#…` |
| 9 | Preview followed the viewer's OS color scheme | `preview.ts` kept `prefers-color-scheme` | probe: `color-scheme: light` on the iframe had no effect | viewer's scheme → captured light scheme |

Found while implementing (pre-existing, same pipeline):

- **tsx `keepNames` broke in-page functions in the worker.** `__name is not
  defined` made the guard init script throw (Worker/SharedWorker blocking never
  installed) and made Scrape Images discovery fail with `ReferenceError`.
  Fixed once in `guard-context.ts` (`KEEP_NAMES_HELPER`). No separate Scrape
  Images investigation was done.
- **Sanitizer parser differential:** `</style x>` ends a style block in browsers
  but not in the old regex, so markup after it passed through as CSS. Fixed.
- **Image negotiation:** the guard fetched with `Accept: */*`, so CDNs sent large
  PNGs the browser would never receive; Linear's preview hit 9.7 MB with 10
  assets omitted. Forwarding the image `Accept` header gave 4.9 MB, 0 omitted.

Rejected hypotheses: premature capture (all 59 links captured, 0 asset failures);
wrong MIME types or URL rewriting (URLs were correct, then removed by cause 3);
CSP blocking stored resources (the preview referenced none); base URL; `none
format()` invalidating a whole `@font-face src` list (Chromium drops only the
invalid entry).

## C. Open-source research

Cloned `--depth 1` into a temporary directory outside the repository; nothing
copied into Crawlsel.

| Repository | Commit | License | Source file | Function / class | Technique studied | Crawlsel adaptation |
| --- | --- | --- | --- | --- | --- | --- |
| [SingleFile](https://github.com/gildas-lormeau/SingleFile) | `9d759628` | AGPL-3.0 | `package.json` | — | Extension shell over `single-file-core` | Not installed |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `0189d864` | AGPL-3.0 | `core/helper.js` | `getStylesheetsData`, `getStylesheetsContent` | Use CSSOM when it differs from `<style>` text; serialize adopted sheets | Same rule, independently written (`preview-snapshot.ts`) |
| | | | `core/helper.js`; `core/lib/processor-helper-common.js` | `getCurrentSrc`; `keepDisplayedSrcsets` | Keep only the displayed candidate with its descriptor | Embed `currentSrc`, keep `w`/`x` descriptor and `sizes` |
| | | | `core/lib/processor-helper-inline.js` | `resolveImportURLs`, `resolveLinkStylesheetURLs` | Recursive imports with cycle detection, wrapped in `@layer`/`@supports`/`@media`; CSSOM fallback | Same semantics plus depth limit |
| | | | `core/lib/processor-helper-common.js` | `resolveStylesheetURLs`, `replacePseudoClassDefined` | Resolve against sheet URL; rewrite `:defined` | Adopted |
| | | | `core/index.js` | `insertShadowRootContents`, `insertMetaCSP` | Declarative shadow templates; CSP meta | Native `Element.getHTML({shadowRoots})` |
| | | | `processors/hooks/content/content-hooks-frames-web.js` | `insertRule`/`attachShadow` hooks | Record CSS text and closed roots at page start | Rejected: page-world monkeypatching; closed roots documented |
| | | | `processors/lazy/content/content-lazy-loader.js` | `triggerLazyLoading` | Observe until images settle | Kept bounded scroll; lazy images requested with a bounded wait |
| [single-file-cli](https://github.com/gildas-lormeau/single-file-cli) | `984a81dc` | AGPL-3.0 | `options.js` | `browser-wait-until`, `network-timeout` | Bounded load with fallback | Added bounded visual-readiness wait |
| [rrweb](https://github.com/rrweb-io/rrweb) | `498fec7c` | MIT | `packages/rrweb-snapshot/src/utils.ts`, `snapshot.ts` | `stringifyStylesheet`, `stringifyRule`, `absolutifyURLs`, `serializeElementNode`, `serializeNodeWithId` | CSSOM serialization per sheet base; inline link sheets in place; shadow roots | CSSOM fallback, in-place replacement, open shadow roots |
| | | | `packages/rrweb-snapshot/src/rebuild.ts` | `createSandboxedIframe` | Forces `allow-same-origin` | Rejected: kept stricter `sandbox=""` |
| | | | `packages/rrweb/src/record/stylesheet-manager.ts` | `StylesheetManager.adoptStyleSheets` | Adopted sheets as separate rule sets | Appended after document sheets |
| [replayweb.page](https://github.com/webrecorder/replayweb.page) | `0fbc4840` | AGPL-3.0 | `src/embed.ts` | `Embed` iframe `sandbox` | Needs `allow-scripts allow-same-origin` | Rejected: weakens isolation |
| [wabac.js](https://github.com/webrecorder/wabac.js) | `e6d0927c` | AGPL-3.0 | `src/swmain.ts`, `archivedb.ts`, `rewrite/index.ts`, `notfound.ts` | `SWReplay.handleFetch`, `ArchiveDB.getResource`, `Rewriter.rewriteCSS`, `notFoundByTypeResponse` | Service-worker replay with fuzzy URL lookup | Rejected: needs non-opaque origin and scripts; kept explicit missing-resource accounting |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) | `01b5e549` | BSD-3 | `packages/core/src/canvas/view/FrameView.ts`, `FrameWrapView.ts`, `CanvasView.ts` | `renderScripts`, `renderBody`, `__handleSize`, `updateFrames` | Fixed-size frame scaled by CSS transform | Capture-viewport frame scaled to container |
| [Monolith](https://github.com/Y2Z/monolith) | `7b5b0ee4` | 0BSD-style | `src/css.rs`, `html.rs`, `url.rs` | `embed_css`, `import_stylesheet`, `embed_font_url`, `preferred_srcset_url`, `compose_csp`, `create_data_url` | Data URLs, import cycles, single candidate, CSP isolation | Same ideas in TypeScript; no Rust binary |
| [Firecrawl](https://github.com/firecrawl/firecrawl) | `f9f78bea` | AGPL-3.0 | `apps/playwright-service-ts/api.ts`; `engines/playwright/index.ts`; `lib/removeUnwantedElements.ts` | `createContext`, `scrapePage`, `scrapeURLWithPlaywright`, `transformHtmlCheerio` | `goto` + wait + `page.content()`; strips `script, style, noscript, meta, head` | No visual replay there; nothing adopted |

Licensing: the AGPL-3.0 projects were studied only for technique; reusing their
source in this SaaS would impose source disclosure. No rrweb or GrapesJS code
was copied either, so no attribution is required. New dependency:
[`css-tree`](https://github.com/csstree/csstree) 3.2.1 (MIT), tokenizer only
(plus `@types/css-tree` for development).

## D. Architecture decision

Measured needs for the Notion capture (bytes downloaded and used): CSS 2.35 MB
(60 files, largest 473 KB), fonts 291 KB (6 `woff2`), used images 552 KB (72),
SVG 151 KB.

| Criterion | A: self-contained preview | B: HTML + stored resources | C: hybrid |
| --- | --- | --- | --- |
| Fidelity | All used resources | Same | Same |
| Complexity | Embedding in the worker | Plus rows, routes, capability URLs, deletion flows | A and B |
| Browser Run / local | Identical (guarded Node transport) | Identical | Identical |
| Worker memory | Capture buffers reused (≤50 MB cap) | Same | Same |
| Storage | ~4–5 MB per preview | ~140 objects + rows per job | Between |
| Loading | One request | ~140 requests | Few |
| Export | Unchanged document | Unchanged | Unchanged |
| Security | CSP unchanged (`default-src 'none'; img-src data:; font-src data:`) | Needs app-origin `img-src`/`font-src`; opaque frames send no `SameSite=Lax` cookie, so bearer URLs; loosened CORP/CORS | As B |
| Maintainability | One artifact | Resource lifecycle | Two mechanisms |
| Fit | No migration or route | New artifact kind and routes | New kind and routes |

**Chosen: A.** Only option that keeps isolation exactly, needs no migration or
endpoint, and fits the 10 MB `preview_html` limit.

## E. Implementation changes

- **Browser capture** (`capture/session.ts`, `preview` option): collects loaded
  stylesheet/font/image responses (`resources.ts`, via `guard-context.ts`
  `onAsset`); bounded 4 s wait for `document.fonts.ready`, pending sheets and
  images, requesting lazy images then restoring `loading` (`visual-readiness.ts`).
  Viewport stays 1440×900 and is persisted in `metadata.viewport`.
- **HTML serialization** (`preview-snapshot.ts`, run last): every stylesheet
  replaced in place by a placeholder (CSSOM when it differs from text; adopted
  sheets appended), displayed `<img>` candidate, posters, SVG `<image>` and
  external `<use>` sprites (ids prefixed), canvas bitmaps, iframes as sized
  boxes; scripts, noscript, templates, non-stylesheet links removed; open shadow
  roots serialized with `getHTML`.
- **CSS processing** (`utils/css-rewrite.ts`, replaces regex `css-urls.ts`):
  token walk that rewrites `url()` (incl. escaped names), `image-set()` strings,
  `@import` with layer/supports/media, `:defined`, `prefers-color-scheme`.
  Export inlines each sheet after its `<link>` preserving `media`.
- **Fonts / images** (`preview-assets.ts`): signature-checked MIME types
  (an HTML error page labeled `image/png` is never embedded); only faces the
  browser requested are embedded; missing vs over-budget counted separately.
- **Resource limits** (`types/limits.ts`): see H.
- **Artifact storage:** unchanged kinds (`html`, `preview_html`, `screenshot`);
  no migration. `metadata.preview: PreviewReport` added (jsonb).
- **Preview rendering:** `preview.ts` + `preview-policy.ts` sanitize the rebuilt
  document; `html-preview-frame.tsx` renders `sandbox=""` at the capture
  viewport, scaled to fit, stays mounted when switching DOM/screenshot.
- **Preview refresh:** `hooks/use-html-preview.ts`.
- If snapshotting fails, the preview falls back to sanitizing the export and is
  recorded as `source-fallback` (the UI says so).

## F. Before and after

| Capability | Before | After | Verification evidence |
| --- | --- | --- | --- |
| External stylesheets | 8 (≤512 KB) at end of head | All, in place, with `media` | Notion 8 of 59 inlined → 60 sheets, 0 missing; fidelity test |
| Cascade / `media` | Broken | Preserved | fidelity test `#order`, `#order2`, print sheet |
| `@import` | Deleted | Inlined, conditions kept, cycle-safe | fidelity test (nested cycle) |
| CSSOM / dynamic styles | Empty `<style>` only | Any modified `<style>` | fidelity test `#inserted`, `#appended` |
| Adopted stylesheets | Missing | Preview and export | fidelity test (document and shadow) |
| Shadow DOM | Missing | Open roots | fidelity test |
| Web fonts | None | Captured faces | Notion 0 → 4 families; `document.fonts` loaded |
| Backgrounds / images | None | Embedded | Notion 0 → 115 loaded; `w`/`x`/`<picture>`/lazy tests |
| SVG sprites | Dropped | Symbols inlined | fidelity test `getBBox` |
| Viewport | Frame width | Capture viewport, scaled | exact document height on 4 sites; component test |
| Color scheme | Viewer's OS | Captured | fidelity test in a dark-scheme context |
| `<noscript>` | Rendered | Removed | fidelity test |
| Anchor clicks | Loaded app in frame | Inert | fidelity test, 0 requests |
| Export inlining | 8 sheets, reordered | All, in order, remote refs kept | `document.test.ts`, fidelity export test |
| Refresh | Retry after error only | `refresh()`, artifact read only | component test: two `GET`s, nothing else |

## G. Resource and performance impact

Local Chromium, one back-to-back run per column (network timing varies):

| Measure | Notion before | Notion after | Linear before | Linear after |
| --- | --- | --- | --- | --- |
| Capture ms | 5,143 | 6,868 | 6,833 | 7,582 |
| Export + preview processing ms | 271 | 559 | 173 | 428 |
| Captured requests | 231 | 358 | 363 | 405 |
| Captured bytes | 7.77 MB | 7.90 MB | 18.24 MB | 17.60 MB |
| Export artifact | 1.35 MB | 2.77 MB | 1.09 MB | 1.54 MB |
| Preview artifact | 1.24 MB | 4.09 MB | 0.81 MB | 4.91 MB |
| Peak process RSS | 218 MB | 319 MB | 320 MB | 337 MB |

- Extra requests are lazy images now loaded before the snapshot.
- Preview load in headless Chromium after: 0.8–1.2 s (before: not measured).
- Browser sessions per extraction: 1 (unchanged). Worker concurrency unchanged.
- No extra artifacts, rows or storage objects.
- Replacing per-token objects with typed arrays cut build-stage RSS growth from
  ~58 MB to ~1 MB.

## H. Security

- **Isolation:** `sandbox=""` (no scripts, no same-origin, no forms, no popups),
  `referrerPolicy="no-referrer"`; preview CSP meta and header unchanged.
- **Sanitization:** removes scripts, noscript, iframes, objects, raw-text
  elements, meta refresh/CSP, event handlers, SMIL animations targeting `href`;
  `a`/`area` links become `about:srcdoc` fragments; CSS keeps only `data:` and
  `#fragment` references (escaped `url` names included); `srcset` only when all
  candidates are `data:` images; SVG/MathML style text cannot open tags.
- **Authorization:** preview and artifact endpoints unchanged (owner-scoped;
  foreign owner gets 404 in the integration test).
- **Network:** no new fetch path. Embedding reuses responses the guard already
  validated (IP pinning, private-range and redirect checks). Export fallback
  stylesheet fetches use the same `fetchAsset`. Only image requests forward the
  browser's `Accept` header.
- **Resource limits:** capture 500 requests / 50 MB; stylesheets 200, 1.5 MB
  each, 5 MB total; import depth 5 with cycle detection; fonts 1 MB and images
  2 MB each; preview ≤10 MB; export CSS capped so the document stays ≤10 MB.
- **Regression checks:** `preview.test.ts` (active content, breakouts, escaped
  URLs), fidelity test (0 requests, clicks stay in the frame, no `javascript:`,
  `evil`/tracker hosts absent), `preview-document.test.ts` (oversize and
  mislabeled resources), `guard-context` / capture tests (Worker blocked).

## I. Verification matrix

| Target / scenario | Provider | Capture | CSS | Fonts | Images | Preview | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Controlled fidelity fixture | Local Chromium (worker pipeline) | PASS | PASS | PASS | PASS | PASS | PASS |
| Controlled fidelity fixture | Browser Run + R2 (final code) | PASS | PASS | PASS | PASS | PASS | PASS |
| notion.com | Local | PASS | PASS (60/60 sampled styles) | PASS 4/4 | PASS 115/115 | PASS | PASS |
| notion.com | Browser Run + R2 | PASS | NOT VERIFIED against live | PASS 4/4 | PASS 115/115 | PASS (0 requests) | PASS |
| linear.app | Local | PASS | PASS (60/60) | PASS 2/2 | PASS 34/34 | PASS | PASS |
| stripe.com | Local | PASS | PASS (60/60) | PASS 2/2 | PARTIAL 41/42 | PASS | PASS |
| firecrawl.dev | Local | PASS | PASS (60/60) | PASS 4/4 | PARTIAL 99/103 | PASS | PASS |
| linear / stripe / firecrawl | Browser Run | NOT VERIFIED | — | — | — | — | NOT VERIFIED (bounded quota) |
| Legacy preview artifacts | — | n/a | n/a | n/a | n/a | Renders, now at capture viewport | PASS (code path; no re-extraction) |
| Scaled frame layout inside the app UI | Real browser | — | — | — | — | jsdom only | NOT VERIFIED |
| Pixel-level visual comparison | — | — | — | — | — | — | NOT VERIFIED |

"Sampled styles" = color, font size/weight/family, background and width of the
first 60 `h1–h3, a, button, p`; document height matched exactly on all four
sites and every preview made 0 network requests. The Notion Browser Run job ran
before the final `sizes`-attribute fix; the fixture was rerun after it. The first
Notion attempt on Browser Run failed with `BROWSER_CAPACITY` (back-to-back
sessions) and succeeded on one retry. R2 objects and the test-database owner were
deleted after each live run.

Quality checks: `tsc --noEmit` PASS; `vite build` PASS and built server smoke
(health 200, preview unauthenticated 401); Vitest full suite (see K);
Biome PASS on changed files. `bun run lint` fails on pre-existing files
(`.agents/`, `DESIGN.html`, CRLF `use-typewriter.ts`); `bun run knip` fails on
pre-existing unused files/exports.

## J. Remaining limitations

- Closed shadow roots are not captured.
- The preview never shows iframe content (sized empty boxes); the export inlines
  same-origin frames when requested, as before.
- Video/audio show posters only. JS-driven carousels, menus and scroll
  animations are frozen at capture state. WebGL canvases may be blank.
- `url()` used only in other states or viewports (hover, other breakpoints) was
  never loaded and is not embedded.
- The preview is pinned to the captured 1440×900 light rendering.
- Runtime CSSOM edits to `<link>` sheets are lost (the response is preferred);
  CSSOM serialization can blank longhands when a `var()` shorthand is partly
  overridden.
- Stylesheets are decoded as UTF-8. Relative URLs in a redirected stylesheet
  resolve against its pre-redirect URL during capture.
- `a[href^=…]` selectors no longer match rewritten links.
- Over-budget assets are omitted and counted; very heavy sites may lose some.
- The export is not self-contained by design (remote images/fonts remain).
- Previews stored before this change cannot recover CSS or assets that were
  never captured; a new extraction is required.
- Capture blocks (403/429) and Browser Run capacity limits are unchanged.

## K. Repository changes

- **Created:** `services/capture/{resources,visual-readiness,preview-snapshot}.ts`,
  `services/html/{preview-assets,preview-document,preview-policy}.ts`,
  `hooks/use-html-preview.ts`, `components/results/html/html-preview-frame.tsx`,
  `utils/css-rewrite.ts`, `src/lib/css-tree.d.ts`, tests
  (`css-rewrite.test.ts`, `preview-document.test.ts`,
  `preview-fidelity.integration.test.ts`, `tests/fidelity-fixture.ts`,
  `tests/fixture-transport.ts`).
- **Modified:** capture session/guard/helpers, `lib/fetch-html.ts`, HTML
  handler/document/preview, result view/panel/source panel, `copy.ts`,
  `html-result.css`, `types/{limits,results}.ts`, `db/schema/scrape.ts` (type
  only), related tests.
- **Deleted:** `utils/css-urls.ts`.
- **Dependencies:** added `css-tree` 3.2.1, `@types/css-tree` 3.2.0 (dev).
  Removed none.
- **Commits** (local, not pushed):
  - `0788cda` docs(extraction): document html preview root cause and reference research
  - `ec829a1` fix(extraction): support tsx-transpiled in-page functions
  - `ff81957` fix(extraction): preserve rendered stylesheet information
  - `d44ef3a` feat(extraction): reconstruct html preview resources
  - `bac6237` fix(preview): keep captured styling while neutralizing active content
  - `ad72fc5` feat(preview): render at the capture viewport with artifact-only refresh
  - `0fde7cb` test(extraction): cover html reconstruction regressions
  - plus the commit adding this report
- Full Vitest suite on the committed code: 110 files, 589 tests pass.

## L. UI-22 handoff

- **Artifacts:** `html` (downloadable source), `preview_html` (self-contained,
  sanitized; `GET /api/scrape/$id/preview`), `screenshot`.
  `metadata.viewport` and `metadata.preview: PreviewReport`
  (`types/results.ts`: `source`, `stylesheets`, `missingStylesheets`,
  `embeddedResources`, `missingResources`, `omittedResources`).
- **Hook:** `useHtmlPreview(scrapeId, previewArtifactId)` returns
  `{ state, html, error, revision, refresh }`. `refresh()` only re-reads the
  stored artifact: no job, browser session, credit, history or artifact change.
  Wire the toolbar refresh button to it.
- **Frame:** `<HtmlPreviewFrame key={revision} html title viewport />`; key on
  `revision` so a refresh reinitializes the document.
- **Panel:** `<HtmlPreviewPanel preview viewport report … />`; `report` drives
  the omitted-asset / fallback note.
- Removing the DOM/Screenshot tabs must not remove `captureScreenshot` or the
  screenshot artifact/download.
