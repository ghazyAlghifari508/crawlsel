# FIX-01 — HTML Capture, Preview Engine & CSS Fidelity

Date: 2026-12-28

## A. Implementation status

IN PROGRESS (root cause, research and architecture recorded; implementation follows).

## B. Confirmed root causes

Reproduced with local Chromium through the existing pipeline
(`capturePage` → `prepareHtmlDocument` → `sanitizePreviewHtml`) against
`https://www.notion.com/`, comparing the live page at 1440×900 with the stored
preview document rendered in the result view's ~900 px frame.

| Metric | Live page | Stored preview (before) |
| --- | --- | --- |
| Stylesheets / CSS rules | 53 / 3,514 | 10 / 157 |
| Stylesheet `<link>`s in capture / inlined | 59 / — | — / 8 |
| Loaded font families | NotionInter, Die Grotesk, Termoli | none |
| `<img>` elements loaded | 80 of 102 | 0 of 120 (no `src` survived) |
| Document height | 5,289 px (1440 px wide) | 22,333 px (900 px wide) |

| # | Cause | File / function | Evidence | Previous behavior |
| --- | --- | --- | --- | --- |
| 1 | Only the first 8 external stylesheets are inlined; larger than 512 KB are dropped | `services/html/document.ts` `stylesheetHrefs`, `inlineStyles` (`SCRAPE_MAX_STYLESHEETS`, `SCRAPE_MAX_INLINE_CSS_BYTES`) | 59 links, 8 inlined, 157 of 3,514 rules in preview | Remaining `<link>`s then removed by the sanitizer |
| 2 | Cascade order and `media` are destroyed: inlined copies are appended at the end of `<head>` without `media` | `services/html/document.ts` `inlineStyles` | Code: single `join` inserted before `</head>` | Page `<style>` rules lose to earlier external sheets; `media="print"` sheets apply on screen |
| 3 | Every non-`data:` CSS `url()` is replaced with `none`, and `@import` is deleted | `services/html/preview.ts` `sanitizeCss` | 0 loaded font families; no background images | No web fonts, no backgrounds, no imported rules |
| 4 | Every remote image reference is removed (`src`, `srcset`, `poster`) and never embedded | `services/html/preview.ts` `isAllowedAttribute` | 0 `<img>` with `src` | All images blank |
| 5 | Preview renders at the frame's width, not the capture viewport | `components/results/html/html-preview-panel.tsx`, `styles/html-result.css` `.html-preview__frame` (`width:100%`) | `meta viewport` is ignored inside iframes; preview laid out at 900 px vs 1440 px capture | Different media queries than captured |
| 6 | `<noscript>` content is rendered | `services/html/preview.ts` (not forbidden) | `sandbox=""` disables scripting, so `<noscript>` renders; it did not during capture | Fallback banners/markup appear |
| 7 | Adopted (constructable) stylesheets and shadow roots are not captured; CSSOM-only rules only when a `<style>` is empty | `services/capture/render-page-helpers.ts` `prepareRenderedDom`, `session.ts` (`page.content()`) | `page.content()` omits shadow roots; no `adoptedStyleSheets` handling (Notion has 1 shadow root) | Component styles/content missing |
| 8 | `#fragment` links navigate the preview frame to the Crawlsel app URL | `services/html/preview.ts` (keeps `href="#…"`) | Probe: clicking `href="#t"` in a `sandbox=""` `srcdoc` frame requested `http://app.test/#t` and replaced the preview | Preview destroyed by clicking an anchor |
| 9 | Preview follows the viewer's OS color scheme, not the captured one | `sanitizePreviewHtml` keeps `prefers-color-scheme` queries verbatim | Probe: `color-scheme: light` on the iframe element did not stop `prefers-color-scheme: dark` from matching inside | Dark-OS viewers see the dark variant of a light capture |

Rejected hypotheses (for the reproduced target):

- **Premature capture**: all 59 stylesheet links were present in the captured DOM and `assetFailures` was 0.
- **Resource MIME type / URL rewriting**: `rewriteCssUrls` produced correct absolute URLs; they were then removed by cause 3.
- **CSP blocking stored resources**: the preview referenced no stored or remote resources, so CSP never blocked anything needed. CSP stays unchanged.
- **Base URL**: the preview intentionally drops `<base>`; relative URLs are dead because the resources are removed, not because of the base.
- **`url(x) format()` → `none format()` invalidating the whole `src` list**: Chromium drops only the invalid entry. Not a cause by itself.

## C. Open-source research

All repositories were cloned with `--depth 1` into a temporary directory outside
this repository; nothing was copied into Crawlsel.

| Repository | Commit | License | Source file | Function / class | Technique studied | Crawlsel adaptation |
| --- | --- | --- | --- | --- | --- | --- |
| [SingleFile](https://github.com/gildas-lormeau/SingleFile) | `9d759628` | AGPL-3.0 | `package.json` | — | The extension is a shell over `single-file-core` | Not installed; architecture learned from core |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) | `0189d864` | AGPL-3.0 | `core/helper.js` | `getStylesheetsData`, `getStylesheetsContent` | Compare `<style>` text with `sheet.cssRules`; serialize CSSOM when they differ; serialize adopted stylesheets | Same decision rule, independently implemented in `preview-snapshot.ts` |
| | | | `core/helper.js` | `getCurrentSrc`; `core/lib/processor-helper-common.js` `keepDisplayedSrcsets` | Keep only the displayed responsive candidate with its descriptor | Embed only `currentSrc`, keep its `w`/`x` descriptor |
| | | | `core/lib/processor-helper-inline.js` | `resolveImportURLs`, `resolveLinkStylesheetURLs` | Recursive `@import` with ancestor-set cycle detection, wrapped in `@layer`/`@media`/`@supports`; live CSSOM fallback | Same semantics with depth limit; raw response first, CSSOM fallback |
| | | | `core/lib/processor-helper-common.js` | `resolveStylesheetURLs`, `processStylesheet`, `replacePseudoClassDefined` | URLs resolve against the sheet URL; `:defined` rewritten because custom elements never upgrade without scripts | Both adopted |
| | | | `core/index.js` | `replaceStyleContents`, `insertShadowRootContents`, `insertMetaCSP` | Declarative shadow DOM templates; CSP meta | Native `Element.getHTML({shadowRoots})` instead of manual templates |
| | | | `processors/hooks/content/content-hooks-frames-web.js` | `insertRule`/`replaceSync`/`attachShadow` hooks | Record CSS text and closed shadow roots at page start | Rejected: requires page-world monkeypatching; closed roots documented as unsupported |
| | | | `processors/lazy/content/content-lazy-loader.js` | `triggerLazyLoading` | Scroll and observe until images settle | Existing bounded scroll kept; `loading="lazy"` switched to `eager` with a bounded wait |
| [single-file-cli](https://github.com/gildas-lormeau/single-file-cli) | `984a81dc` | AGPL-3.0 | `options.js` | `browser-wait-until`, `browser-wait-until-fallback`, `network-timeout` | Bounded load with fallback to DOMContentLoaded | Already equivalent in `navigateAndSettle`; added bounded visual-readiness wait |
| [rrweb](https://github.com/rrweb-io/rrweb) | `498fec7c` | MIT | `packages/rrweb-snapshot/src/utils.ts` | `stringifyStylesheet`, `stringifyRule`, `absolutifyURLs` | CSSOM serialization resolving URLs per sheet, following `@import` rules | CSSOM fallback for unreadable/modified sheets; URL resolution per sheet base |
| | | | `packages/rrweb-snapshot/src/snapshot.ts` | `serializeElementNode`, `serializeNodeWithId` | Inline link sheets in place, keep form values, walk shadow roots | Replace `<link>` in place; walk open shadow roots |
| | | | `packages/rrweb-snapshot/src/rebuild.ts` | `createSandboxedIframe` | Replay frame forced to `allow-same-origin` | Rejected: Crawlsel keeps the stricter `sandbox=""` |
| | | | `packages/rrweb/src/record/stylesheet-manager.ts` | `StylesheetManager.adoptStyleSheets` | Adopted stylesheets as separate rule sets | Appended after document sheets (spec cascade order) |
| [replayweb.page](https://github.com/webrecorder/replayweb.page) | `0fbc4840` | AGPL-3.0 | `src/embed.ts` | `Embed` iframe `sandbox` | Replay needs `allow-scripts allow-same-origin` | Rejected: would weaken isolation |
| [wabac.js](https://github.com/webrecorder/wabac.js) | `e6d0927c` | AGPL-3.0 | `src/swmain.ts`, `src/archivedb.ts`, `src/rewrite/index.ts`, `src/notfound.ts` | `SWReplay.handleFetch`, `ArchiveDB.getResource`, `Rewriter.rewriteCSS`, `notFoundByTypeResponse` | Service-worker resource resolution with fuzzy URL matching and explicit not-found | Rejected: service workers need a non-opaque origin and running scripts. Kept the idea of explicit missing-resource handling |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) | `01b5e549` | BSD-3-Clause | `packages/core/src/canvas/view/FrameView.ts`, `FrameWrapView.ts`, `CanvasView.ts` | `renderScripts`, `renderBody`, `__handleSize`, `updateFrames` | Fixed-size frame document scaled with CSS `transform` by the host | Frame sized to the capture viewport and scaled to the container |
| [Monolith](https://github.com/Y2Z/monolith) | `7b5b0ee4` | 0BSD-style | `src/css.rs`, `src/html.rs`, `src/url.rs` | `embed_css`, `import_stylesheet`, `embed_font_url`, `preferred_srcset_url`, `compose_csp`, `create_data_url` | Data-URL embedding, import cycle detection, one srcset candidate, CSP isolation | Same ideas in TypeScript; no Rust binary |
| [Firecrawl](https://github.com/firecrawl/firecrawl) | `f9f78bea` | AGPL-3.0 | `apps/playwright-service-ts/api.ts`; `apps/api/src/scraper/scrapeURL/engines/playwright/index.ts`; `.../lib/removeUnwantedElements.ts` | `createContext`, `scrapePage`, `scrapeURLWithPlaywright`, `transformHtmlCheerio` | `goto` + optional wait + `page.content()`; cleanup removes `script, style, noscript, meta, head` | No visual replay exists there; nothing adopted |

Licensing: SingleFile, single-file-core, single-file-cli, replayweb.page,
wabac.js and Firecrawl are AGPL-3.0 — reusing their source in this SaaS would
impose source-disclosure obligations, so only techniques were learned and all
code was written independently. rrweb (MIT) and GrapesJS (BSD-3) code was not
copied either. The one new dependency is [`css-tree`](https://github.com/csstree/csstree)
(MIT), used for its spec-compliant CSS tokenizer.

## D. Architecture decision

Measured resource needs for the reproduced Notion capture (bytes the browser
actually downloaded and used): CSS 2,351,056 (60 files, largest 473,133), web
fonts 290,973 (6 `woff2`), used images 551,993 (72), SVG 150,804.

| Criterion | A: self-contained preview | B: HTML + stored resource bundle | C: hybrid |
| --- | --- | --- | --- |
| Fidelity | All used resources embedded | Same | Same |
| Complexity | CSS/resource embedding in the worker | Plus resource rows, serving routes, capability URLs, deletion flows | Both A and B |
| Browser Run / local | Identical (resources come from the guarded Node transport) | Identical | Identical |
| Worker memory | Resource buffers already held during capture (≤ 50 MB cap) | Same | Same |
| Storage | ~4 MB per preview for Notion (10 MB cap) | ~140 extra objects and DB rows per job | Between |
| Preview loading | One request | ~140 requests | Few |
| Export | Unchanged document | Unchanged | Unchanged |
| Security | CSP stays `default-src 'none'; img-src data:; font-src data:` | Needs `img-src`/`font-src` to the app origin; `sandbox=""` frames send no `SameSite=Lax` cookie, so requires bearer capability URLs; `Cross-Origin-Resource-Policy: same-origin` and font CORS would need loosening | Same as B |
| Maintainability | One artifact | Resource lifecycle to maintain | Two mechanisms |
| Existing architecture | No migration, no new route | New artifact kind and routes | New kind and routes |

**Decision: A.** It is the only option that keeps the current isolation exactly,
needs no migration or new endpoint, and measured payloads fit comfortably inside
the existing 10 MB `preview_html` limit. Resources are reused from the capture
(no extra downloads, browser sessions or provider calls). The downloadable
`html` artifact keeps its semantics (rendered DOM with stylesheets inlined and
remote references intact) and is not made self-contained.
