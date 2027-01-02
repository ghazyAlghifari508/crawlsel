# DI-01 — Open-source Engine Research

Research date: 2027-01-02. Phase: **DI-01** (research, architecture inspection, root cause analysis, and technical decision-making only; no dependencies installed, no upstream source copied).

## 1. Research objectives

Investigate mature upstream open-source implementations across six technical domains to determine which verified mechanisms, schemas, algorithms, or libraries can evolve Crawlsel's `DESIGN.md` engine from a measurement-and-enrichment pipeline into a coherent, implementation-oriented design intelligence engine while preserving Crawlsel's existing infrastructure (TanStack Start, React 19, TypeScript, Bun, PostgreSQL/Drizzle, Better Auth, Playwright `1.62.0`, Cloudflare Browser Run CDP, Vercel AI SDK `7.0.37` + `@ai-sdk/openai@4.0.20` via 9Router, private FS/R2 storage, and bounded worker execution).

Every finding below is backed by direct inspection of live repository HEAD metadata, license files, and actual source code (either downloaded at the exact commit SHA or verified in locally installed `node_modules/`), not README summaries.

## 2. Investigated upstream projects

All 20 repositories specified in the DI-01 research brief were inspected:

- **A. Browser capture & extraction:** `firecrawl/firecrawl`, `gildas-lormeau/SingleFile`, `gildas-lormeau/single-file-core`, `microsoft/playwright`, `apify/crawlee`
- **B. Structural & layout intelligence:** `ChromeDevTools/devtools-frontend`, `ChromeDevTools/devtools-protocol`, `GrapesJS/grapesjs`, `penpot/penpot`
- **C. Design token intelligence:** `style-dictionary/style-dictionary`, `design-tokens/community-group`, `color-js/color.js`, `csstree/csstree`, `postcss/postcss`
- **D. Component & interaction representation:** `storybookjs/storybook`
- **E. Visual & multimodal intelligence:** `vercel/ai`, `huggingface/transformers.js`
- **F. Document generation & implementation formats:** `remarkjs/remark`, `syntax-tree/mdast`, `tailwindlabs/tailwindcss`

Locally installed versions in Crawlsel (`package.json` / `node_modules/*/package.json`) were checked independently: `playwright@1.62.0`, `colorjs.io@0.7.1`, `css-tree@3.2.1`, `ai@7.0.37`, `@ai-sdk/openai@4.0.20`, `zod@4.6.7`, `tailwindcss@4.3.5`, `unified@11.0.6`, `remark-parse@11.0.0`, `remark-gfm@4.0.1`, `remark-frontmatter@5.0.0`, `unist-util-visit@5.2.0`, `js-beautify@2.0.3`, and transitive `postcss@8.5.35`.

## 3. Actual inspected revisions

All default-branch HEAD commit SHAs and commit dates were queried from the GitHub REST API on 2027-01-02:

| # | Project | Branch | Inspected Commit SHA | Commit Date (UTC) | Installed in Crawlsel |
| ---: | --- | --- | --- | --- | --- |
| 1 | `firecrawl/firecrawl` | `main` | `0597caabf5f14b254dbda78fa0e089fc93a4ff12` | 2027-01-01T15:39:38Z | No |
| 2 | `gildas-lormeau/SingleFile` | `main` | `bcfcfd3cf8280c5304d4b3554ae7f707e3ad44a1` | 2026-12-31T15:11:18Z | No |
| 3 | `gildas-lormeau/single-file-core` | `main` | `1a63887117a429e4e5efc5fe04e95bd5d6608054` | 2026-12-30T13:07:18Z | No |
| 4 | `microsoft/playwright` | `main` | `45a1dad04fd14094479fab6cf88dafcdd3f9eecf` | 2027-01-02T16:41:25Z | `1.62.0` (direct) |
| 5 | `apify/crawlee` | `master` | `214173a453f915f2aca7ccc722f13c3f5256ae91` | 2027-01-01T19:28:01Z | No |
| 6 | `ChromeDevTools/devtools-frontend` | `main` | `e3d2a19c2ab463767ec1ca93367514f4c37b3e1b` | 2027-01-02T04:12:05Z | No |
| 7 | `ChromeDevTools/devtools-protocol` | `master` | `e954eeb1e944c59798cf938314da20802a2b3b5e` | 2026-12-29T04:38:09Z | Protocol v1.3 (via Chromium/CDP) |
| 8 | `GrapesJS/grapesjs` | `dev` | `01b5e5495cd5f68fbe861343f1340b79a6a8617c` | 2026-12-23T15:11:52Z | No |
| 9 | `penpot/penpot` | `develop` | `744ce3e1fe2c9e84dddd92e0e5a6cdbe6fba6ca5` | 2027-01-01T12:23:46Z | No |
| 10 | `style-dictionary/style-dictionary` | `main` | `539ed7f8f28d01fede11122966646a3d6011f1fe` | 2026-12-16T12:28:42Z | No |
| 11 | `design-tokens/community-group` | `main` | `3fffac13bbd23ea9ee6b549448158edaee90cbc7` | 2026-12-28T04:05:13Z | Spec only |
| 12 | `color-js/color.js` | `main` | `f70892151238c0c3f34113b363ed088711ee6900` | 2026-12-29T00:10:20Z | `0.7.1` (direct) |
| 13 | `csstree/csstree` | `master` | `f8980154f79110833bf56c391cd45fe5f9205752` | 2026-09-16T15:23:06Z | `3.2.1` (direct) |
| 14 | `postcss/postcss` | `main` | `744108f7da985173e14c2d304af4d81dc37f3324` | 2027-01-02T16:18:27Z | `8.5.35` (transitive) |
| 15 | `storybookjs/storybook` | `next` | `a1617d02954bf317f698838ce85a074c2610a45f` | 2027-01-01T17:13:13Z | No |
| 16 | `vercel/ai` | `main` | `e41be63e22146a69a7984c87ffa13d500832bb49` | 2027-01-01T19:20:01Z | `ai@7.0.37`, `@ai-sdk/openai@4.0.20` (direct) |
| 17 | `huggingface/transformers.js` | `main` | `b29f6cbda02d484c65d5bd4c9603f8c5bbc16867` | 2026-12-28T17:32:14Z | No |
| 18 | `remarkjs/remark` | `main` | `8f5915285177d74d592d420eb8230675f7b63b35` | 2026-12-27T16:18:10Z | `remark-parse@11.0.0` (+ gfm/frontmatter) |
| 19 | `syntax-tree/mdast` | `main` | `c034ec9ddb8ca2ab16de90d668433624bdd92179` | 2026-02-04T18:45:51Z | `@types/mdast@^4.0.4` (dev) |
| 20 | `tailwindlabs/tailwindcss` | `main` | `8a3dafaf06e170d6c14ae795f2f569bd4c1b8c37` | 2027-01-02T00:05:09Z | `4.3.5` (direct/dev) |

## 4. Applicable licenses

GitHub returned `NOASSERTION` or `NONE` for four repositories; their actual license files and `package.json` manifests were read directly to verify terms:

| Project | Verified License | Commercial SaaS Impact |
| --- | --- | --- |
| `firecrawl/firecrawl` | **AGPL-3.0** | Strong network copyleft. **Do not copy source or link as library**; study techniques only and re-implement independently. |
| `gildas-lormeau/SingleFile` | **AGPL-3.0** | Strong network copyleft. **Techniques only**; do not vendor or copy code. |
| `gildas-lormeau/single-file-core` | **AGPL-3.0** (with §7 unmodified-distribution notice in file header) | Strong network copyleft for modified SaaS integration. **Techniques only**. |
| `microsoft/playwright` | **Apache-2.0** | Permissive; already installed (`1.62.0`). |
| `apify/crawlee` | **Apache-2.0** | Permissive; concept reference only (no dependency needed). |
| `ChromeDevTools/devtools-frontend` | **BSD-3-Clause** | Permissive; protocol/algorithm reference only. |
| `ChromeDevTools/devtools-protocol` | **BSD-3-Clause** | Permissive; protocol specification v1.3. |
| `GrapesJS/grapesjs` | **BSD-3-Clause** (verified in `packages/core/LICENSE`, root `LICENSE` redirects to `./packages/core/LICENSE`) | Permissive; data-model reference only. |
| `penpot/penpot` | **MPL-2.0** | File-level copyleft; representation concepts only (Clojure/ClojureScript stack incompatible). |
| `style-dictionary/style-dictionary` | **Apache-2.0** | Permissive; reference for transform/cycle algorithms. |
| `design-tokens/community-group` | **W3C Software and Document License** (reports), **W3C 3-clause BSD** (software/tests), **W3C CLA** (verified in `LICENSE.md`) | Permissive specification reference. |
| `color-js/color.js` | **MIT** | Permissive; already installed (`0.7.1`). |
| `csstree/csstree` | **MIT** | Permissive; already installed (`3.2.1`). |
| `postcss/postcss` | **MIT** | Permissive; already present transitively (`8.5.35`). |
| `storybookjs/storybook` | **MIT** | Permissive; documentation-model reference only. |
| `vercel/ai` | **Apache-2.0** (verified in root `LICENSE`) | Permissive; already installed (`ai@7.0.37`, `@ai-sdk/openai@4.0.20`). |
| `huggingface/transformers.js` | **Apache-2.0** | Permissive; rejected due to resource/inference cost. |
| `remarkjs/remark` | **MIT** | Permissive; `remark-parse`, `remark-gfm`, `remark-frontmatter` already installed. |
| `syntax-tree/mdast` | **MIT** (verified in `package.json`; no standalone `license` file) | Permissive; `@types/mdast` already installed in devDependencies. |
| `tailwindlabs/tailwindcss` | **MIT** | Permissive; already installed (`4.3.5`). |

## 5. Relevant source files, symbols, and 6. Implementation mechanisms

Every evidence row below strictly follows the required DI-01 research evidence table format.

### A. Browser capture and extraction

| Field | `firecrawl/firecrawl` (1 — Playwright Engine & Retry) | `firecrawl/firecrawl` (2 — LLM Extract & Grounding) |
| --- | --- | --- |
| Project | `https://github.com/firecrawl/firecrawl` | `https://github.com/firecrawl/firecrawl` |
| Revision | `0597caabf5f14b254dbda78fa0e089fc93a4ff12` | `0597caabf5f14b254dbda78fa0e089fc93a4ff12` |
| License | AGPL-3.0 | AGPL-3.0 |
| Source path | `apps/api/src/scraper/scrapeURL/engines/playwright/index.ts`; `apps/api/src/scraper/scrapeURL/index.ts` | `apps/api/src/scraper/scrapeURL/transformers/llmExtract.ts`; `transformers/jsonGroundingPrompt.ts`; `transformers/promptInjectionGuard.ts` |
| Symbol | `scrapeURLWithPlaywright`, `landedHttpUrl`, `playwrightMaxReasonableTime`, `looksLikeChromiumPreWrapper`, `ScrapeRetryTracker` | `isTruncatedJson` (L256), `detectRecursiveSchema` (L98), `selectModelForSchema` (L116), `trimToTokenLimit` (L413), `experimental_repairText` (L634), `JSON_GROUNDING_SYSTEM_PROMPT`, `performPromptInjectionGuard` |
| Mechanism | Delegates rendering to an external HTTP microservice with explicit `wait_after_load`, `check_selector`, bounded abort signal (`meta.abort.scrapeTimeout()`), Zod-validated response schema, and landed-URL re-validation (`landedHttpUrl`) for redirect SSRF checks. `playwrightMaxReasonableTime` caps wait time deterministically (`waitMs + 30_000`). `transformers/` execute as a staged pipeline after engine capture. | `isTruncatedJson` scans string/escape state and matching bracket stack (`{`/`[` vs `}`/`]`) to distinguish incomplete token-limit cutoffs (never repairable) from malformed JSON (repairable via `experimental_repairText`). `trimToTokenLimit` caps input using `MAX_CHARS_PER_TOKEN = 5` before synchronous tokenization to prevent event-loop stalls. `JSON_GROUNDING_SYSTEM_PROMPT` mandates empty values/null rather than `"N/A"`/`"unknown"` placeholders. `performPromptInjectionGuard` runs a separate LLM call (skipped when content exceeds `MAX_JSON_EXTRACTION_MARKDOWN_CHARS`). |
| Crawlsel relevance | Confirms Crawlsel's existing `looksTruncatedJson` + single repair pattern (FIX-02) and highlights the gap where Firecrawl keeps empty/absent fields instead of forcing prose placeholders or adding `"unknown"` strings. Also shows a clean post-capture selector/readiness concept (`check_selector` vs fixed idle wait) and non-blocking event-loop budgeting. | Same — validates keeping structural/token grounding strict while avoiding a separate paid LLM injection-guard call (Crawlsel already excludes raw page copy/selectors and sanitizes rendered output). |
| Integration approach | **ADAPT** (bounded truncation/placeholder avoidance & readiness patterns) / **REJECT** (Playwright microservice & separate LLM guard call) | **ADAPT** (non-placeholder grounding rule) / **REJECT** (separate LLM guard call & `tiktoken` dependency) |
| Compatibility | Re-implemented concepts are 100% compatible with Playwright `1.62.0` + Bun/Node worker; no AGPL code reused. | Re-implemented concepts compatible with AI SDK `7.0.37` + 9Router. |
| Resource cost | Zero extra runtime cost for adapted rules; rejecting separate microservice avoids extra network hop & hosting cost. | Rejecting separate LLM guard saves 1 full LLM request per capture (important for latency and token cost). |
| Limitations | AGPL-3.0 prohibits code reuse. Firecrawl's `engines/playwright` does not extract CSSOM/computed-style design graphs or component anatomy. | `performPromptInjectionGuard` is itself an LLM call with non-zero false-negative rate and bypass risk if content exceeds its max char threshold. |

| Field | `gildas-lormeau/SingleFile` & `gildas-lormeau/single-file-core` | `microsoft/playwright` |
| --- | --- | --- |
| Project | `https://github.com/gildas-lormeau/SingleFile`, `https://github.com/gildas-lormeau/single-file-core` | `https://github.com/microsoft/playwright` |
| Revision | `bcfcfd3cf8280c5304d4b3554ae7f707e3ad44a1` / `1a63887117a429e4e5efc5fe04e95bd5d6608054` | `45a1dad04fd14094479fab6cf88dafcdd3f9eecf` (installed `1.62.0`) |
| License | AGPL-3.0 | Apache-2.0 |
| Source path | `single-file-core`: `single-file.js` (L49–L147), `processors/lazy/content/content-lazy-loader.js` (L1–L180), `processors/frame-tree/content/content-frame-tree.js` | `packages/playwright-core/src/server/screenshotter.ts` (L47–L350), `packages/playwright-core/src/server/javascript.ts` |
| Symbol | `getPageData`, `processors.lazy.process`, `findScrollableElement`, `isScrollable`, `triggerLazyLoading`, `MutationObserver` idle backoff (`MAX_IDLE_TIMEOUT_CALLS = 10`) | `Screenshotter.screenshotPage`, `Screenshotter.screenshotElement`, `inPagePrepareForScreenshots`, `collectRoots` (ShadowRoot traversal!), `handleAnimations`, `_preparePageForScreenshot` (`document.fonts.ready`), `normalizeEvaluationExpression` |
| Mechanism | SingleFile detects *inner scrollable containers* (`overflowY`/`overflowX` in `["auto","scroll","overlay"]`, >= 1/3 viewport size, >= 2px overflow) — not just `window.scrollY` — and pairs scroll triggers with a `MutationObserver` watching `src`/`srcset` and inserted `<style>`/`<link>` tags with halving idle timeouts (`Math.max(500, delay / 2)` capped at 10 steps). Frame capture runs asynchronously with cleanup (`frames.cleanup(sessionId)`). | `inPagePrepareForScreenshots` walks **open `ShadowRoot` trees** recursively via `collectRoots(document, roots)` using `TreeWalker`! It also pauses/finishes finite animations, cancels+resumes infinite animations (skipping `ScrollTimeline`), hides carets across shadow roots, and awaits `document.fonts.ready` before encoding JPEG/PNG/WebP. `screenshotElement` supports clipped component screenshots using `boundingBox()` + scroll offset. `normalizeEvaluationExpression` serializes page functions as source text (which is why inner named functions under `tsx` `keepNames` required `KEEP_NAMES_HELPER` in `guard-context.ts`). |
| Crawlsel relevance | Directly addresses Crawlsel's inner-scroll-container blind spot (`navigation.ts` only scrolls `window.scrollBy`!) and fixed `60ms` scroll delay without DOM mutation awareness. | Already installed! Directly informs (1) Shadow DOM open-root traversal in `evidence-page.ts`, (2) optional `animations: "disabled"` + `caret: "hide"` consistency for `captureDesignVisual`, and (3) optional bounded element/region clipping for visual analysis in DI-04. |
| Integration approach | **ADAPT** (inner-scroll detection & bounded `MutationObserver` lazy-load idle decay) / **REJECT** (full-page DOM serialization/archiving) | **DEPENDENCY** (existing `playwright@1.62.0`) + **ADAPT** (open ShadowRoot `collectRoots` pattern & clipped element captures) |
| Compatibility | Re-implemented logic works natively in Playwright `page.evaluate`. | Native to installed `playwright@1.62.0` on both local Chromium and Cloudflare Browser Run (CDP). |
| Resource cost | Minimal CPU overhead in-page if strictly bounded (e.g., max 24 scroll steps, max 2.5s mutation idle cap); no extra memory or browser session. | Zero new dependency. Clipped screenshots stay ephemeral in-memory (`<= 150 KB` cap). |
| Limitations | AGPL-3.0 prohibits copying code. Closed Shadow DOM cannot be inspected via standard JS APIs. Full HTML archiving is unnecessary for DESIGN.md. | `page.screenshot()` with `animations: "disabled"` alters playback state temporarily; must only run after motion declarations are collected. |

| Field | `apify/crawlee` |
| --- | --- |
| Project | `https://github.com/apify/crawlee` |
| Revision | `214173a453f915f2aca7ccc722f13c3f5256ae91` |
| License | Apache-2.0 |
| Source path | `packages/browser-pool/src/browser-pool.ts` (L1–L160), `packages/browser-pool/src/playwright/playwright-controller.ts` (L1–L110), `packages/playwright-crawler/src/internals/playwright-crawler.ts` |
| Symbol | `BrowserPool`, `BrowserPoolOptions` (`maxOpenBrowsers`, `maxOpenPagesPerBrowser`, `retireBrowserAfterPageCount`, `operationTimeoutSecs`, `closeInactiveBrowserAfterSecs`), `PlaywrightController._newPage`, `registerPageTeardown`, `PlaywrightCrawler.navigationHandler` |
| Mechanism | Manages browser lifecycle via explicit caps (`maxOpenBrowsers` counting launching-until-actually-closed slots to prevent remote `429` bursts), per-page teardown registration (`registerPageTeardown`), page-count retirement to bound browser memory bloat, and timeout-wrapped lifecycle ops (`PAGE_CLOSE_TIMEOUT_MILLIS = 5000`, `PAGE_CLOSE_KILL_TIMEOUT_MILLIS = 1000`). Note: `BrowserPool` enables `useFingerprints: true` by default — **Crawlsel must NOT adopt fingerprinting/evasion features**. |
| Crawlsel relevance | Crawlsel already has `BoundedPool` (`src/worker/pool.ts`), fenced PostgreSQL queue, `guard-context.ts` 5s dispose race, and `CloudflareBrowserProvider` per-lease sessions. Only the teardown/slot-accounting discipline is relevant (e.g., releasing the browser lease *before* running AI synthesis in `handler.ts` so remote browser slots aren't held idle for up to 120s during LLM calls!). |
| Integration approach | **REFERENCE** (browser-slot release discipline) / **REJECT** (adding Crawlee dependency or fingerprinting) |
| Compatibility | Crawlee's queue/storage model overlaps Crawlsel's PostgreSQL queue; adding it creates duplicate orchestration. |
| Resource cost | Rejecting dependency avoids heavy transitive graph (`fingerprint-generator`, `fingerprint-injector`, `memory-storage`, etc.). Releasing browser leases before AI synthesis *reduces* remote browser session duration and 429 risk. |
| Limitations | Fingerprinting features are out of scope and excluded by project policy. Remote CDP browser retirement is controlled by Cloudflare session `keep_alive`, not local process killing. |

### B. Structural and layout intelligence

| Field | `ChromeDevTools/devtools-frontend` | `ChromeDevTools/devtools-protocol` |
| --- | --- | --- |
| Project | `https://github.com/ChromeDevTools/devtools-frontend` | `https://github.com/ChromeDevTools/devtools-protocol` |
| Revision | `e3d2a19c2ab463767ec1ca93367514f4c37b3e1b` | `e954eeb1e944c59798cf938314da20802a2b3b5e` (CDP v1.3) |
| License | BSD-3-Clause | BSD-3-Clause |
| Source path | `front_end/panels/css_overview/CSSOverviewModel.ts` (L56–L345), `front_end/core/sdk/CSSModel.ts` (L104–L515) | `json/browser_protocol.json` |
| Symbol | `CSSOverviewModel.getNodeStyleStats`, `storeColor`, `isSVGNode`, `isTableElementWithDefaultStyles`, `CSSModel.getMatchedStyles`, `getBackgroundColors`, `getPlatformFonts`, `getMediaQueries` | `DOMSnapshot.captureSnapshot(computedStyles, includePaintOrder?, includeDOMRects?, includeBlendedBackgroundColors?, includeTextColorOpacities?)`, `CSS.getMatchedStylesForNode`, `CSS.getPlatformFontsForNode`, `CSS.getMediaQueries`, `CSS.forcePseudoState`, `CSS.getBackgroundColors`, `CSS.getLayersForNode` [experimental], `Accessibility.getPartialAXTree` [experimental], `DOM.getBoxModel`, `Animation.enable` |
| Mechanism | `CSSOverviewModel.getNodeStyleStats` uses a **single** `DOMSnapshot.captureSnapshot` call with `includeBlendedBackgroundColors: true` and `includeTextColorOpacities: true`, collecting all 4 borders (`top/bottom/left/right` width+color), SVG `fill`, font tuples, AND Chromium-computed **blended background colors** (including alpha/opacity/gradient ancestors!) for exact WCAG 2.1 & APCA contrast checks. Separates `isSVGNode` and `isTableElementWithDefaultStyles` so UA table/SVG quirks don't trigger false style diagnostics. `CSS.getMatchedStylesForNode` exposes author vs UA rule origin, cascade order, and custom-property definitions; `CSS.getMediaQueries` lists active/inactive `@media` rules including cross-origin sheets where permitted by Chromium. | Protocol v1.3 officially defines all inspected commands. Note: `Accessibility.getPartialAXTree`, `Accessibility.getFullAXTree`, `CSS.getLayersForNode`, and `DOM.getContentQuads` are tagged `[experimental]`. |
| Crawlsel relevance | **Highest-value upstream finding for DI-02.** Crawlsel currently uses CDP *only* for `CSS.getPlatformFontsForNode` on 4 elements. Adding a capability-gated `DOMSnapshot.captureSnapshot` probe (with `includeBlendedBackgroundColors` + `includeTextColorOpacities` + `includePaintOrder` + `includeDOMRects`) fixes: (1) broken backdrop compositing on translucent/opacity/gradient ancestors, (2) cross-origin CSSOM blindness for `@media` rules (`CSS.getMediaQueries`), (3) real accessibility role/name/state tree (`Accessibility.getPartialAXTree`), and (4) single-RPC bulk geometry/paint extraction. | Defines exact parameter contracts and flags experimental methods requiring graceful fallback to `page.evaluate`. |
| Integration approach | **ADAPT** (bounded capability-gated CDP probe for `DOMSnapshot.captureSnapshot`, `CSS.getMediaQueries`, optional `CSS.getMatchedStylesForNode` on representative nodes, optional `Accessibility.getPartialAXTree`, keeping `page.evaluate` fallback) | **REFERENCE** (protocol contract & experimental flags) |
| Compatibility | Verified working in local Chromium (`FIX-11` probed `DOMSnapshot.captureSnapshot`, `CSS.getPlatformFontsForNode`, `Accessibility.getPartialAXTree`). **UNVERIFIED on Cloudflare Browser Run CDP** — requires capability-gated probe + graceful fallback in DI-02. | Same — Chromium-only protocol; never assume unrestricted CDP on remote providers. |
| Resource cost | 1 `DOMSnapshot` RPC is typically cheaper and faster than thousands of `getComputedStyle` calls, *if* `computedStyles` allowlist is bounded and string-table indexing stays capped; `getMatchedStylesForNode` must be restricted to representative samples only (e.g., <= 25 nodes) to avoid latency spikes. | Zero new dependencies. |
| Limitations | Remote Browser Run may disable or throttle experimental CDP domains (`Accessibility`, `CSS.getLayersForNode`). `DOMSnapshot` returns string-indexed flat arrays requiring strict size/count validation before entering Node memory. `CSS.forcePseudoState` requires per-node RPC and must not be assumed free of side effects on complex SPAs (evaluate carefully in DI-02 before enabling). | Cross-origin frames remain isolated unless frame CDP targets are permitted; do not bypass restrictions. |

| Field | `GrapesJS/grapesjs` | `penpot/penpot` |
| --- | --- | --- |
| Project | `https://github.com/GrapesJS/grapesjs` | `https://github.com/penpot/penpot` |
| Revision | `01b5e5495cd5f68fbe861343f1340b79a6a8617c` | `744ce3e1fe2c9e84dddd92e0e5a6cdbe6fba6ca5` |
| License | BSD-3-Clause (`packages/core/LICENSE`) | MPL-2.0 |
| Source path | `packages/core/src/dom_components/model/Component.ts` (L1–L160), `packages/core/src/css_composer/model/CssRule.ts` (L30–L100), `packages/core/src/device_manager/model/Device.ts` (L1–L78) | `common/src/app/common/types/tokens_lib.cljc` (L1–L160), `common/src/app/common/types/shape/layout.cljc` (L1–L120), `common/src/app/common/types/component.cljc` (L22–L187) |
| Symbol | `Component` (`idRefAttributes`, `keySymbols`, `keySymbolOvrd`), `CssRule` (`selectors`, `atRuleType`, `mediaText`, `state`), `Device` (`width`, `widthMedia`, `priority`) | `Token` record (`id`, `name`, `type`, `value`, `description`), `schema:layout-attrs` (`layout`, `layout-flex-dir`, `layout-gap-type`, `layout-padding-type`, `layout-grid-columns` typed `:percent/:flex/:auto/:fixed`, `layout-item-h-sizing` `:fill/:fix/:auto`), `schema:component` + `variant-component` + `:applied-tokens` |
| Mechanism | GrapesJS separates structural node trees (`Component` with ARIA `idRefAttributes` like `aria-controls`/`aria-labelledby` and symbol/override links) from stylesheet rules (`CssRule` keyed by `selectors` + `atRuleType` + `mediaText` + `state`!) and viewport definitions (`Device` separating iframe `width` from `widthMedia` breakpoint priority). | Penpot models layout cleanly with *intent-oriented sizing modes* (`:fill`, `:fix`, `:auto`), explicit simple vs multiple gap/padding, typed grid tracks (`:percent`, `:flex`, `:auto`, `:fixed` — instead of only frozen pixel tracks like `467.5px 467.5px`!), DTCG token integration via `tokenscript`, and explicit `:applied-tokens` binding attributes on component/variant shapes. |
| Crawlsel relevance | Directly addresses: (1) storing `mediaText` + `state` + `selectors` cleanly on extracted declarations (`CssRule` model) so `@media (max-width: 600px)` isn't dropped, (2) tracking ARIA `idRefAttributes` (`aria-controls`, `aria-labelledby`, `for`) to link `<label>`↔`<input>` and tab↔tabpanel! | Directly addresses: (1) representing grid tracks as authored `1fr 1fr` / `repeat(...)` (from CSSOM/matched rules) instead of frozen computed `467.5px 467.5px`, (2) distinguishing `fill` vs `fixed` vs `auto` sizing constraints on component anatomy, and (3) separating primitive tokens from component `:applied-tokens` bindings. |
| Integration approach | **REFERENCE** (data modeling for `CssRule`, `idRefAttributes`, `Device`) | **REFERENCE** (layout sizing modes & typed grid tracks, variant-token bindings) |
| Compatibility | Conceptual schema alignment only inside existing TypeScript/Zod contracts (`design-evidence.ts` / `design-language.ts`). | Clojure/ClojureScript runtime incompatible with Crawlsel; conceptual adaptation only (respects MPL-2.0 cleanly). |
| Resource cost | Zero dependency cost; minimal JSON bytes for `idRef` links and authored `grid-template-columns`. | Zero dependency cost. |
| Limitations | Both are authoring editors (forward design), not reverse-engineering extractors; they do not infer component roles or design intent from arbitrary live DOMs. | Penpot's full token engine (`tokenscript`) is Clojure-centric and unnecessary for Crawlsel. |

### C. Design token intelligence

| Field | `style-dictionary/style-dictionary` | `design-tokens/community-group` (DTCG 2025.10) |
| --- | --- | --- |
| Project | `https://github.com/style-dictionary/style-dictionary` | `https://github.com/design-tokens/community-group` |
| Revision | `539ed7f8f28d01fede11122966646a3d6011f1fe` | `3fffac13bbd23ea9ee6b549448158edaee90cbc7` |
| License | Apache-2.0 | W3C Software and Document License / W3C 3-clause BSD |
| Source path | `types/DesignToken.ts` (L1–L100), `lib/utils/references/resolveReferences.js` (L1–L191), `lib/common/transforms.js` | `technical-reports/format/aliases.md`, `technical-reports/format/composite-types.md` |
| Symbol | `TransformedToken` (`original`, `path`, `name`, `isSource`), `DTCGColorSpace`, `DTCGColorValue`, `resolveReferences`, `_resolveReferences` (stack-based cycle tracking), transform pipeline (`attribute`, `name`, `value`) | Curly-brace token references (`{group.token}`), composite token schemas (`shadow`, `border`, `typography`, `transition`), array aliasing for layered shadows |
| Mechanism | Preserves pristine `original` alongside transformed values, separates semantic path/name/value transforms into deterministic ordered passes, and resolves alias graphs recursively with an explicit DFS cycle stack (`stack.indexOf(reference)` -> `Circular definition cycle`). Supports DTCG v2025.10 color spaces including `oklch`, `oklab`, `display-p3`, `lab`, `lch`, `xyz-d65`. | Defines canonical primitive→semantic alias semantics and composite typed objects (e.g., `shadow` with `color`, `offsetX`, `offsetY`, `blur`, `spread` — keeping multi-layer shadows as arrays without shattering them into unrelated tokens). |
| Crawlsel relevance | Crawlsel's TPL-03 parser (`resolve-references.ts`) already adapted Style Dictionary's DFS cycle stack. For **DI-03**, applying `original` preservation + ordered token-naming transforms fixes primitive-name leakage (`--color-palette-text` → neutral primitive name like `--ds-color-slate-900` or `--ds-palette-1` while semantic aliases hold `--ds-color-text`, `--ds-color-border`, `--ds-color-action-fill`) and preserves composite typography/border/shadow tokens cleanly instead of 9–12 flat variables! | Aligns `DesignLanguage` (DI-03) and `TemplateDesignDataV2` (TPL-03) around consistent composite token shapes without locking `DESIGN.md` to raw DTCG JSON dumps. |
| Integration approach | **ADAPT** (ordered naming transform & pristine `original` separation in `implementation-tokens.ts` / DI-03) / **REJECT** (adding Style Dictionary build pipeline as runtime dependency) | **REFERENCE** (schema semantics for aliases & composites) |
| Compatibility | Pure TypeScript inside existing `design-language.ts` and `implementation-tokens.ts`. | Specification only; compatible with existing Zod schemas. |
| Resource cost | Zero new dependencies; negligible CPU cost. | Zero new dependencies. |
| Limitations | Style Dictionary assumes authored token files as input; it cannot discover roles or cluster DOM measurements. | DTCG format does not describe layout systems, component anatomy, art direction, or visual hierarchy prose. |

| Field | `color-js/color.js` | `csstree/csstree` | `postcss/postcss` |
| --- | --- | --- | --- |
| Project | `https://github.com/color-js/color.js` | `https://github.com/csstree/csstree` | `https://github.com/postcss/postcss` |
| Revision | `f70892151238c0c3f34113b363ed088711ee6900` (installed `0.7.1`) | `f8980154f79110833bf56c391cd45fe5f9205752` (installed `3.2.1`) | `744108f7da985173e14c2d304af4d81dc37f3324` (transitive `8.5.35`) |
| License | MIT | MIT | MIT |
| Source path | `src/parse.js`, `src/toGamut.js` (L1–L120), `src/deltaE/deltaEOK.js` (L1–L23), `src/contrast/WCAG21.js` (L1–L25), `src/contrast/APCA.js` (L1–L112) | `lib/parser/create.js` (L1–L120) | `lib/parser.js` (L29–L120), `lib/at-rule.js` |
| Symbol | `parse`, `toGamut`, `deltaEOK` (Euclidean distance in OKLab!), `contrastWCAG21`, `contrastAPCA` (APCA 0.0.98G) | `createParser`, `lexer.matchProperty`, `onParseError` tolerant parsing | `Parser.atrule`, `Parser.decl(tokens, customProperty)` |
| Mechanism | Already installed! Beyond `parse` + `inGamut` + `xyz-d65` identity (used in FIX-08), Color.js ships **`contrastWCAG21`**, **`contrastAPCA`**, and **`deltaEOK`** natively — zero extra libraries needed to compute real foreground/background contrast ratios (for semantic muted vs primary text roles and accessibility insights) and perceptual near-duplicate diagnostics (keeping exact CSS values distinct while flagging near-duplicates!). | `createParser` + W3C CSS grammar `lexer.matchProperty` validates arbitrary CSS properties and values, parses stylesheets/at-rules/custom properties, and supports fault-tolerant `onParseError`. Already installed and used in `color-parse.ts`, `implementation-tokens.ts`, `public-document.ts`, and TPL-03 `css-tokens.ts`. | PostCSS provides permissive lossless raw-token CSS AST (`raws.before/between/afterName`) optimized for plugin transformation pipelines. |
| Crawlsel relevance | **Huge untapped capability in an existing dependency.** DI-03 can immediately compute `contrastWCAG21` / `contrastAPCA` for `paintRelationships` (fixing semantic primary vs secondary vs muted text classification!) and `deltaEOK` for near-identical browser serialization detection *without* flattening distinct authored colors! | DI-02/DI-03 can reuse `css-tree` to parse **CSS shorthand/longhand collapsing** (4 uniform `border-{top,right,bottom,left}-*` → `border`, `gap`/`row-gap`/`column-gap` → `gap`), **CSS gradient stops** (`linear-gradient`/`radial-gradient`), and **custom-property `var()` reference graphs** in stylesheets! | **Not needed** as a direct dependency — `css-tree@3.2.1` already handles AST parsing, grammar validation (`lexer.matchProperty`), and declaration generation cleanly. |
| Integration approach | **DEPENDENCY** (existing `colorjs.io@0.7.1`, expand usage to `contrastWCAG21`, `contrastAPCA`, `deltaEOK`) | **DEPENDENCY** (existing `css-tree@3.2.1`, expand usage to gradient/border/shorthand normalization & stylesheet parsing) | **REJECT** (redundant with installed `css-tree@3.2.1`) |
| Compatibility | Already bundled server-side / isomorphic in Crawlsel. | Already installed in Crawlsel (`src/lib/css-tree.d.ts` exists). | Transitive dev/build dependency via Tailwind/Vite only. |
| Resource cost | Zero new install; `contrastWCAG21` and `deltaEOK` are ~5–15 float ops per pair (microseconds). | Zero new install; reuse existing lexer cache pattern. | Avoiding direct PostCSS saves duplicate CSS parser bundle/maintenance. |
| Limitations | `contrastAPCA` expects sRGB inputs (out-of-gamut colors must be handled explicitly and flagged, not silently clipped). `toGamut` is lossy and must never overwrite canonical CSS values. | `css-tree` grammar matcher lags brand-new CSS drafts occasionally (must test `oklch`/`color()`/`@theme` — note `public-document.ts` already parses `@theme` cleanly). | PostCSS does not ship W3C property value syntax validation like `css-tree`'s `lexer.matchProperty`. |

### D. Component and interaction representation

| Field | `storybookjs/storybook` |
| --- | --- |
| Project | `https://github.com/storybookjs/storybook` |
| Revision | `a1617d02954bf317f698838ce85a074c2610a45f` |
| License | MIT |
| Source path | `code/core/src/types/modules/csf.ts` (L1–L98), `code/core/src/docs-tools/argTypes/convert/typescript/convert.ts` (L1–L80), `docs/writing-docs/autodocs.mdx` (L1–L120) |
| Symbol | `ComponentAnnotations`, `StoryAnnotations`, `ArgTypes`, `StrictInputType`, `Args`, Autodocs structure (`Title` → `Subtitle` → `Description` → `Primary` → `Controls` → `Stories`) |
| Mechanism | Organizes component documentation cleanly by separating component identity/purpose, primary example, structured axes/controls (`ArgTypes` enum/union/boolean variant axes), and distinct named stories/states — rather than flattening every rendered instance into a numbered variant list (`Variant 1`, `Variant 2`, `Control 2`, `Control 3`). |
| Crawlsel relevance | Guides DI-03/DI-05 component documentation: present each component family as **Purpose → Anatomy → Visual & Layout Spec → Semantic Variant Axes (emphasis, size, shape, density) → States (default / aria-selected / disabled / hover CSS) → Concise Example**, instead of flat `Variant 1 / Variant 2` tables with duplicated base declarations. |
| Integration approach | **REFERENCE** (documentation structure & variant-axis concept) / **REJECT** (Storybook runtime/CLI dependency) |
| Compatibility | Pure documentation/schema pattern; zero runtime coupling. |
| Resource cost | Zero dependency cost. |
| Limitations | Storybook consumes *authored* TypeScript props/CSF stories; it cannot reverse-engineer React/Vue/HTML component APIs from a live rendered website. |

### E. Visual and multimodal intelligence

| Field | `vercel/ai` | `huggingface/transformers.js` |
| --- | --- | --- |
| Project | `https://github.com/vercel/ai` | `https://github.com/huggingface/transformers.js` |
| Revision | `e41be63e22146a69a7984c87ffa13d500832bb49` (installed `ai@7.0.37`, `@ai-sdk/openai@4.0.20`) | `b29f6cbda02d484c65d5bd4c9603f8c5bbc16867` |
| License | Apache-2.0 | Apache-2.0 |
| Source path | `packages/ai/src/generate-text/output.ts` (L1–L180), `packages/openai/src/responses/openai-responses-language-model.ts` (L412–L887, L1902–L3510), `packages/openai/src/responses/convert-to-openai-responses-input.ts` (L320–L400) | `packages/transformers/src/models/auto/processing_auto.js` (L1–L85), `packages/transformers/src/utils/image.js` (L85–L384), `packages/transformers/src/pipelines/image-to-text.js` (L1–L78) |
| Symbol | `Output.object`, `parseCompleteOutput`, `OpenAIResponsesLanguageModel` (`strictJsonSchema`, `max_output_tokens`, `instructions`, `incomplete_details.reason`), `convertToOpenAIResponsesInput` (`input_image`, `image_url` data URI, **`detail: imageDetail`**) | `AutoProcessor.from_pretrained`, `RawImage` (`fromURL`, `resize`, `rgba`), `ImageToTextPipeline._call` |
| Mechanism | Already installed! `Output.object` derives JSON Schema response format (`text.format.json_schema`, `strict: true` by default in `OpenAIResponsesLanguageModel`), maps `maxOutputTokens` → `max_output_tokens`, and sends `providerOptions.openai.instructions` as the Responses `instructions` field (avoiding 9Router's Codex system-prompt injection). Critically, **`convertToOpenAIResponsesInput` lines 327–367 supports `item.providerOptions.openai.imageDetail` (`low` / `high` / `auto`) on `file` image parts** — Crawlsel currently omits this option! Also surfaces `finishReason` / `incomplete_details.reason` cleanly. | Downloads ONNX vision-language/captioning models from Hugging Face Hub at runtime, decodes/resizes images in JS/sharp (`RawImage`), runs local WASM/ONNX inference (`model.generate`), and decodes caption tokens. |
| Crawlsel relevance | Directly actionable for **DI-04**: pass explicit `imageDetail` (`"low"` for global composition/mood vs `"high"` when inspecting dense UI screenshots), capture and inspect `rawFinishReason` / incomplete reasons, and consider structured per-section/focused output rather than one huge 32,780-char monolithic JSON schema. | **Not justified** for Crawlsel's architecture. Generic captioning models (`vit-gpt2-image-captioning`, `trocr`) produce shallow photo captions, not design-system art direction, while adding hundreds of MB of ONNX weights, sharp native binaries, high RAM, and slow CPU inference inside the constrained worker. |
| Integration approach | **DEPENDENCY** (existing `ai@7.0.37` + `@ai-sdk/openai@4.0.20`, adopt `imageDetail` option + tighter output contract) | **REJECT** (disproportionate RAM/storage/CPU cost and inferior design reasoning vs multimodal LLM via existing 9Router) |
| Compatibility | Already verified on configured 9Router alias (`FIX-02`, `FIX-12`, `FIX-13`); note non-Codex upstreams behind 9Router still require local Zod/semantic validation. | Poor fit for economically constrained Bun/Node worker (`SCRAPE_WORKER_CONCURRENCY=1`); adds native `sharp`/ONNX runtime risk. |
| Resource cost | Zero new dependencies. Explicit `imageDetail: "low"` bounds vision token consumption predictably vs unspecified default. | Unacceptable for target deployment: ~200 MB–1.5 GB model artifacts + high peak RSS + multi-second CPU inference per image (estimated; not benchmarked locally). |
| Limitations | SDK capability != upstream router/model capability. `9Router` translation layers may ignore `text.format` or `detail` depending on the target upstream behind the alias. | Small local VLM/captioners cannot perform reliable UI layout, typography character, or art-direction synthesis compared to frontier multimodal models. |

### F. Document generation and implementation formats

| Field | `remarkjs/remark` & `syntax-tree/mdast` | `tailwindlabs/tailwindcss` |
| --- | --- | --- |
| Project | `https://github.com/remarkjs/remark`, `https://github.com/syntax-tree/mdast` | `https://github.com/tailwindlabs/tailwindcss` |
| Revision | `8f5915285177d74d592d420eb8230675f7b63b35` / `c034ec9ddb8ca2ab16de90d668433624bdd92179` | `8a3dafaf06e170d6c14ae795f2f569bd4c1b8c37` (installed `4.3.5`) |
| License | MIT (both) | MIT |
| Source path | `packages/remark-parse/lib/index.js`, `packages/remark-stringify/lib/index.js`; `mdast/readme.md` | `packages/tailwindcss/src/theme.ts` (L1–L311), `packages/tailwindcss/theme.css` (L1–L511) |
| Symbol | `remarkParse` (`fromMarkdown`), `remarkStringify`, MDAST nodes (`Heading`, `Table`, `Code`, `List`, `Paragraph`, `InlineCode`) | `ThemeOptions` (`NONE`, `INLINE = 1 << 0`, `REFERENCE = 1 << 1`, `DEFAULT = 1 << 2`, `STATIC = 1 << 3`, `USED = 1 << 4`), `Theme.add`, `Theme.resolve` (L253), `Theme.namespace`, `ignoredThemeKeyMap` |
| Mechanism | Structured AST representation guarantees balanced headings, table column arity, escaped cells, and fenced code blocks — eliminating regex-based document validation fragility. (Crawlsel already has `unified`, `remark-parse`, `remark-gfm`, `remark-frontmatter`, and `@types/mdast` installed for TPL-03!) | Crucially, `Theme.resolve()` checks `if ((options \| value.options) & ThemeOptions.INLINE) return value.value`! Therefore **`@theme inline { --color-canvas: var(--ds-color-canvas); }`** binds Tailwind v4 utilities directly to canonical `:root` custom properties **without duplicating raw values** and without breaking runtime theme overrides! Conversely, `@theme static` (which Crawlsel currently uses!) emits *every* custom property verbatim, forcing 100% duplication alongside `:root`! Also `ignoredThemeKeyMap` defines exact namespace disambiguation (`--font` ignores `--font-weight`/`--font-size`; `--text` ignores `--text-color`/`--text-shadow`, etc.). |
| Crawlsel relevance | **DI-05** can validate generated `DESIGN.md` using the already-installed `unified` + `remark-parse` + `remark-gfm` AST parser instead of brittle line-by-line regex scanning in `public-document.ts` (lines 273–283), catching heading hierarchy, table structure, raw HTML nodes, and unbalanced fences accurately. Building Markdown via typed section/block nodes (and optionally `remark-stringify` only if justified) also eliminates accidental escaping bugs like `publicProse` mangling `#20242b` into `\#20242b`. | **Direct root-cause fix for DI-05.** Switching combined `"both"` (**Tailwind v4 + CSS**) output to `:root { --ds-*: <value>; }` + `@theme inline { --color-*: var(--ds-color-*); }` eliminates **50% duplicate token declarations** verified in all four `docs/evaluations/fix-13/*.DESIGN.md` artifacts while staying 100% valid under the installed Tailwind `4.3.5` compiler! |
| Integration approach | **REUSE** (already-installed `unified`/`remark-parse`/`remark-gfm` for AST validation in DI-05) / **DEFER** (`remark-stringify` unless builder escaping bugs warrant the extra dependency) | **DEPENDENCY** (existing `tailwindcss@4.3.5` compiler for verification) + **ADAPT** (`@theme inline` referencing `--ds-*` canonical `:root` vars + `ignoredThemeKeyMap`-aware namespaces) |
| Compatibility | Already installed in `package.json` (`server`-side only; TPL-03 already confirmed clean client bundle isolation). | Already installed (`4.3.5`); `fix13-evaluation.ts` already invokes `compile(theme)`. |
| Resource cost | Zero new installs to reuse `remark-parse` + `remark-gfm` for AST validation; ~1–3 ms per document. | Zero new installs; reduces emitted `DESIGN.md` token-section bytes by ~35–48% on combined output! |
| Limitations | `remark-stringify` is *not* currently in `package.json` (only `remark-parse`, `remark-gfm`, `remark-frontmatter`). | `@theme inline` omits utility CSS variables from `:root` if a user copies *only* `@theme inline` without the paired `:root` block; standalone `tailwind-v4` mode must continue emitting resolved values or `@theme` self-contained definitions. |

## 7. Technical comparisons

| Domain | Crawlsel Current Mechanism | Best Upstream Pattern Found | Practical Delta |
| --- | --- | --- | --- |
| Lazy/dynamic readiness | `window.scrollBy` × 24, fixed `60ms` wait + `networkidle` (`navigation.ts`) | SingleFile inner scrollable container detection + `MutationObserver` idle backoff | Captures SPAs & inner-scroll dashboards without arbitrary sleeps |
| DOM coverage | `TreeWalker` on `document.documentElement` only (`evidence-page.ts`) | Playwright `collectRoots` open `ShadowRoot` recursion | Captures Web Components / Radix-style shadow-rooted UIs |
| Paint/contrast/backdrop | Manual parent walk in JS that stops at gradients/opacity (`design-language.ts`), no contrast calc | DevTools `DOMSnapshot.captureSnapshot` (`includeBlendedBackgroundColors`, `includeTextColorOpacities`) + `colorjs.io` `contrastWCAG21`/`contrastAPCA` | Accurate blended backgrounds, WCAG/APCA contrast, SVG `fill`, 4-side borders in 1 RPC (when CDP permitted) |
| Stylesheets / media queries | `evidence-declarations.ts` capped at 250 rules, 350ms, drops grouped/compound state selectors, misses cross-origin | DevTools `CSS.getMediaQueries` + GrapesJS `CssRule` (`selectors`, `atRuleType`, `mediaText`, `state`) + `css-tree` | Preserves real `@media` breakpoints, state selectors, authored `grid-template-columns` (`1fr 1fr` vs `467.5px`) |
| Semantic relationships | DOM tag/class `roleOf` heuristic; drops `aria-hidden` SVGs & `idRef` links | GrapesJS `idRefAttributes` + DevTools `Accessibility.getPartialAXTree` | Links `<label>`↔`<input>`, `aria-controls` tab↔panel, and retains decorative button icons as component anatomy |
| Token naming & composites | Primitive tokens named `--color-palette-text`; numeric suffixes (`--color-text-2`); 9 flat type vars + 12 border longhands | Style Dictionary `original`/transform separation + DTCG composites + `css-tree` shorthand collapsing | Clean neutral primitives, semantic aliases, readable composite CSS shorthands |
| Multimodal visual input | `captureDesignVisual` skips pages without `<img>`/`<figure>` ≥ 2.5%; omits `imageDetail`; 1 view only | Vercel AI `convertToOpenAIResponsesInput` `imageDetail` + Playwright clipped element captures | Real visual analysis on typography-led / CSS-only / dashboard sites with explicit token-cost control |
| Combined Tailwind v4 + CSS | Duplicates 100% of tokens verbatim in `:root` AND `@theme static` | Tailwind v4 `ThemeOptions.INLINE` (`@theme inline` referencing `:root` `--ds-*`) | Cuts token-block bloat by ~50% with zero duplicate values and full theme-switch compatibility |

## 8. Compatibility assessment

- **Runtime & package manager:** All recommended existing packages (`playwright@1.62.0`, `colorjs.io@0.7.1`, `css-tree@3.2.1`, `ai@7.0.37`, `@ai-sdk/openai@4.0.20`, `zod@4.6.7`, `tailwindcss@4.3.5`, `unified@11.0.6`, `remark-parse@11.0.0`, `remark-gfm@4.0.1`) are already verified under Bun/Node 24 in Crawlsel.
- **Browser provider boundary (local Chromium vs Cloudflare Browser Run CDP):**
  - `page.evaluate`, open `ShadowRoot` traversal, inner-scroll detection, `MutationObserver` backoff, and `page.screenshot` run over standard Playwright APIs and are compatible with both providers.
  - CDP commands (`DOMSnapshot.captureSnapshot`, `CSS.getMediaQueries`, `CSS.getPlatformFontsForNode`, `CSS.getMatchedStylesForNode`, `Accessibility.getPartialAXTree`, `CSS.forcePseudoState`) are Chromium-only and **unverified on Cloudflare Browser Run**. Every CDP enhancement MUST be capability-gated with a bounded timeout and clean fallback to `page.evaluate`.
- **9Router AI compatibility:** `@ai-sdk/openai` `provider.responses` works on verified Codex-backed alias (`FIX-02`, `FIX-12`, `FIX-13`), but non-Codex upstreams behind 9Router may drop `text.format.json_schema` or `imageDetail`. Local Zod + semantic validation remains mandatory.
- **Client bundle isolation:** `css-tree`, `colorjs.io`, `unified`/`remark-*`, `playwright`, and `ai` stay strictly server-side (or behind existing client-safe helpers as verified in TPL-03 / QA-03).

## 9. Resource implications

| Proposed Mechanism | CPU Impact | RAM Impact | Storage / Network Impact |
| --- | --- | --- | --- |
| Inner-scroll + `MutationObserver` bounded lazy load | Low (in-page event driven) | Negligible | None extra |
| Open `ShadowRoot` traversal (same bounded scan cap) | Low | Negligible | None extra |
| `DOMSnapshot.captureSnapshot` (single RPC, bounded allowlist) | Lower or comparable to 500× `getComputedStyle` | Moderate transient (string table; immediately normalized & discarded) | **Zero** raw snapshot persisted |
| `CSS.getMediaQueries` + bounded `getMatchedStylesForNode` (≤25 nodes) | Low-moderate (capped RPC count) | Low | Only compact rule summaries kept |
| `colorjs.io` `contrastWCAG21`/`contrastAPCA`/`deltaEOK` | Negligible (microseconds) | Zero | None |
| `css-tree` shorthand/gradient/custom-prop normalization | Low (already in-memory) | Negligible | **Reduces** canonical & `DESIGN.md` bytes |
| Always-eligible viewport screenshot (≤150 KB, `imageDetail: "low"`) | Low (Chromium encode) | Transient ≤150 KB buffer (ephemeral, never persisted) | Network: +1 base64 JPEG (~200 KB) on eligible AI calls when vision enabled |
| Releasing browser lease *before* AI synthesis | None | **Reduces** concurrent browser RAM / Cloudflare session hold time | **Reduces** remote Browser Run cost & 429 pressure |
| `@theme inline` referencing `:root` `--ds-*` | None | None | **Reduces** `DESIGN.md` Implementation Tokens lines/bytes by ~35–48% |
| `remark-parse` + `remark-gfm` AST validator | Low (~1–3 ms/doc) | Negligible | None |

All resource numbers above are structural estimates based on inspected algorithms (except the ~50% token duplication measured directly on `docs/evaluations/fix-13/*.DESIGN.md`). No remote Browser Run benchmark was executed in DI-01.

## 10. Upstream adaptation matrix

| Technique | Upstream Source | Crawlsel Deficiency Addressed | Expected Improvement | Integration Boundary | Resource Impact | License | Risks | Decision | Phase |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Inner-scroll + `MutationObserver` lazy wait | `single-file-core` `content-lazy-loader.js` | `navigation.ts` scrolls only `window` with fixed `60ms` delay | Captures lazy/SPA content inside dashboards & scroll panels | `services/capture/navigation.ts` | Low CPU, 0 deps | AGPL-3.0 (technique only) | Infinite scroll sites → keep hard step & timeout cap | **ADAPT** | DI-02 |
| Open `ShadowRoot` traversal | `playwright` `screenshotter.ts` (`collectRoots`) | `evidence-page.ts` misses Web Components / shadow DOM | Accurate styles/components on shadow-DOM sites | `services/capture/evidence-page.ts` | Low CPU, 0 deps | Apache-2.0 | Closed shadows inaccessible; enforce scan budget | **ADAPT** | DI-02 |
| `DOMSnapshot.captureSnapshot` blended BG + opacity + paint order | `devtools-frontend` `CSSOverviewModel.ts` + `devtools-protocol` | Broken translucent/gradient backdrops & partial 4-side paint | True blended backgrounds, contrast-ready paint, SVG `fill` | `services/capture/evidence*.ts` (capability-gated) | Transient string table; 1 RPC | BSD-3-Clause | Remote Browser Run parity unverified → fallback required | **ADAPT** | DI-02 |
| `CSS.getMediaQueries` + bounded `getMatchedStylesForNode` | `devtools-frontend` `CSSModel.ts` + `devtools-protocol` | `evidence-declarations.ts` hits 250-rule cap & misses cross-origin / `1fr` authored tracks | Real `@media` breakpoints, authored grid tracks, state selectors | `services/capture/evidence-declarations.ts` (capability-gated) | Low-moderate RPC (≤25 nodes) | BSD-3-Clause | Remote CDP & cross-origin limits → fallback | **ADAPT** | DI-02 |
| `Accessibility.getPartialAXTree` + ARIA `idRefAttributes` | `devtools-protocol` + `grapesjs` `Component.ts` | Heuristic `roleOf` misses implicit/computed roles & `<label>`/`aria-controls` links | Higher component recognition & part-relation accuracy | `services/capture/evidence-page.ts` + CDP probe | Low (representative nodes) | BSD-3-Clause | Experimental CDP domain → fallback to DOM attrs | **ADAPT** | DI-02 |
| `CssRule` (`selectors`, `atRuleType`, `mediaText`, `state`) structure | `grapesjs` `CssRule.ts` | Compound/grouped state selectors & `@media` queries dropped | Accurate hover/focus/disabled & responsive rules | `types/design-evidence.ts` + `evidence-declarations.ts` | Minimal JSON bytes | BSD-3-Clause | Bounded rule count required | **ADAPT** | DI-02 |
| Layout sizing modes (`fill`/`fix`/`auto`) & typed grid tracks | `penpot` `shape/layout.cljc` | Frozen pixel tracks (`467.5px 467.5px`) & missing flex/grid sizing intent | Actionable layout recipes instead of viewport-frozen pixels | `services/design/language-styles.ts` | Negligible | MPL-2.0 (concept only) | Requires matched/authored rule or heuristic distinction | **REFERENCE** | DI-02/03 |
| Browser lease release before AI synthesis | `crawlee` `browser-pool.ts` (slot discipline) | `handler.ts` holds browser lease across 120s AI call | Eliminates idle remote browser cost & 429 capacity contention | `services/design/handler.ts` | **Saves** remote browser time | Apache-2.0 | Ensure abort/cancel still releases correctly | **REFERENCE** | DI-02 |
| `contrastWCAG21`, `contrastAPCA`, `deltaEOK` | `color.js` `src/contrast/*`, `src/deltaE/deltaEOK.js` | No contrast-aware role inference; no near-duplicate diagnostics | Grounds primary/secondary/muted text roles & contrast notes | `utils/design/color-parse.ts` + `design-language.ts` | Microseconds, **0 new deps** | MIT (installed `0.7.1`) | APCA assumes sRGB → flag wide gamut | **DEPENDENCY** (existing) | DI-03 |
| `css-tree` gradient / shorthand / custom-prop graph parsing | `csstree` `lib/parser/create.js` | 12 exploded border longhands, triple `gap`, unparsed gradients | Clean CSS shorthands, gradient stop tokens, true `var()` alias proof | `utils/design/` + `services/design/design-language.ts` | Low CPU, **0 new deps** | MIT (installed `3.2.1`) | Keep `lexer.matchProperty` error guards | **DEPENDENCY** (existing) | DI-03 |
| Ordered naming transforms + pristine `original` separation | `style-dictionary` `DesignToken.ts`, `resolveReferences.js` | `--color-palette-text` leaks semantic role into primitive; `--color-text-2` | Neutral primitives + semantic aliases + cycle-free graph | `utils/design/implementation-tokens.ts` + `design-language.ts` | Negligible | Apache-2.0 | Legacy v2 compatibility retained separately | **ADAPT** | DI-03 |
| DTCG composite token modeling | `design-tokens/community-group` `composite-types.md` | 9 flat type vars + split border tokens + raw longhand bloat | Cohesive composite typography/border/shadow representations | `types/design-language.ts` + `implementation-tokens.ts` | Negligible | W3C Software & Doc | Keep public Markdown human/agent readable | **REFERENCE** | DI-03 |
| Variant-axis & CSF-style component documentation | `storybook` `csf.ts`, `autodocs.mdx` | Flat `Variant 1`/`Variant 2` & duplicated `Control` state rows | Semantic axes (emphasis/size/shape/state), clear anatomy + example | `utils/design/public-components.ts` | Negligible | MIT | Don't invent unobserved prop APIs | **REFERENCE** | DI-03/05 |
| `imageDetail` option + focused multimodal `Output.object` | `vercel/ai` `convert-to-openai-responses-input.ts`, `output.ts` | Unbounded/default vision detail; 1 monolithic 32.8k-char response | Predictable vision token cost, fewer truncations/repairs | `lib/ai/client.ts` + `services/design/synthesis*.ts` | **Reduces/bounds** AI tokens | Apache-2.0 (installed `7.0.37`) | Non-Codex router upstreams may ignore `detail` | **DEPENDENCY** (existing) | DI-04 |
| Truncation bracket-stack check & no-placeholder grounding | `firecrawl` `llmExtract.ts`, `jsonGroundingPrompt.ts` | Mandatory prose fields force filler (`overview` + `identityNarrative` + `essence`) | Honest omission instead of repetitive filler | `services/design/synthesis-contract.ts` | Reduces output tokens | AGPL-3.0 (technique only) | Keep strict schema & local validation | **ADAPT** | DI-04 |
| `@theme inline` referencing `:root` `--ds-*` | `tailwindcss` `src/theme.ts` (`ThemeOptions.INLINE`) | **50% verbatim duplication** across `:root` and `@theme static` | Single canonical value source; valid Tailwind v4 `bg-*` utilities | `utils/design/implementation-tokens.ts` + `public-document.ts` | **Saves** ~35–48% token chars | MIT (installed `4.3.5`) | Standalone `tailwind-v4` mode stays self-contained | **ADAPT** | DI-05 |
| AST Markdown validation (`remark-parse` + `remark-gfm`) | `remarkjs/remark` + `syntax-tree/mdast` | Regex line validator misses edge cases; `publicProse` mangles `#hex` | Exact AST heading/table/fence/HTML validation | `utils/design/public-document.ts` | ~1–3 ms/doc, **0 new deps** | MIT (installed) | Server-only import (verify client bundle) | **REUSE** (existing) | DI-05 |
| `CSS.forcePseudoState` safe state probe | `devtools-protocol` | Only default static computed styles collected | Real `:hover`/`:focus-visible` computed states | `services/capture/` (optional) | High RPC/time risk if broad | BSD-3-Clause | Side effects on dynamic JS pages; verify before enabling | **DEFER** | DI-02/04 (evaluate) |
| Clipped element region screenshots | `playwright` `Screenshotter.screenshotElement` | Only 1 viewport screenshot, skipped if no `<img>`/`<figure>` | Focused component visual analysis for cards/heroes | `services/capture/design-visual.ts` | Extra JPEG bytes & encode time | Apache-2.0 (installed) | Start with viewport screenshot first; defer crops until justified | **DEFER** | DI-04 (optional) |
| Local `transformers.js` VLM / captioner | `huggingface/transformers.js` `image-to-text.js` | Visual art direction when router lacks vision | Local captioning only | N/A | Very high RAM/storage/CPU | Apache-2.0 | Weak design reasoning; breaks low-cost worker | **REJECT** | — |
| `postcss` direct dependency | `postcss/postcss` `lib/parser.js` | CSS parsing | Duplicate parser alongside `css-tree` | N/A | Extra dependency | MIT | Redundant with `css-tree@3.2.1` | **REJECT** | — |
| Firecrawl Playwright microservice / LLM injection guard | `firecrawl/firecrawl` | Browser orchestration / prompt injection | Extra network service + extra LLM cost | N/A | High infra/cost | AGPL-3.0 | Duplicates Crawlsel's guarded worker & adds cost | **REJECT** | — |
| `crawlee` library / fingerprinting | `apify/crawlee` | Browser pool management | Anti-bot/fingerprinting excluded; duplicates PG queue | N/A | Heavy dependency tree | Apache-2.0 | Out of scope & duplicates queue | **REJECT** | — |
| `SingleFile` full HTML archiver | `gildas-lormeau/SingleFile` | DOM/CSS preservation | Full archival unnecessary for DESIGN.md extraction | N/A | High CPU/memory | AGPL-3.0 | Copyleft + wrong problem | **REJECT** | — |
| `style-dictionary` runtime dependency | `style-dictionary/style-dictionary` | Token pipeline | Multi-platform build tool unneeded at runtime | N/A | Extra dependency | Apache-2.0 | Crawlsel needs only JS helpers, not CLI/build engine | **REJECT** | — |
| `storybook` runtime / `penpot` / `grapesjs` integration | `storybook`, `penpot`, `grapesjs` | Component/design representation | Wrong runtime (editor/docs frameworks) | N/A | Massive bloat | MIT / MPL-2.0 / BSD-3 | Forward-authoring tools, not extractors | **REJECT** | — |

**New production dependencies justified by DI-01:** **None (0).** Every recommended dependency capability (`playwright`, `colorjs.io`, `css-tree`, `ai`, `@ai-sdk/openai`, `zod`, `tailwindcss`, `unified`, `remark-parse`, `remark-gfm`) is already installed in `package.json`.

## 11. Rejected approaches and reasons

1. **Installing `transformers.js` for local visual analysis:** Generic captioners (`vit-gpt2`, `trocr`) cannot synthesize art direction, typography character, or visual hierarchy, while requiring large ONNX weights and heavy RAM/CPU on a constrained worker.
2. **Replacing Crawlsel's Playwright pipeline with Firecrawl or SingleFile:** Both are **AGPL-3.0** (incompatible with direct embedding in a proprietary SaaS without source disclosure), duplicate Crawlsel's already-working guarded Node transport (`guard-context.ts`), and still do not solve semantic design intelligence, component anatomy, or `DESIGN.md` composition.
3. **Adopting Crawlee or fingerprinting:** Crawlsel already owns a fenced PostgreSQL queue, `BoundedPool`, and lease recovery; anti-bot/fingerprinting evasion is explicitly prohibited.
4. **Adding `postcss`, `style-dictionary`, or `storybook` packages:** `css-tree@3.2.1` already outperforms PostCSS for grammar validation; Style Dictionary's pipeline assumes authored inputs; Storybook is a docs runtime, not an extraction engine.
5. **Adding a separate LLM prompt-injection guard call (Firecrawl pattern):** Doubles AI latency/cost per capture without eliminating risk. Crawlsel's primary defense—excluding raw page copy/selectors from the synthesis payload, strict system/data separation, strict Zod/value/ref validation, and safe escaped rendering—is cheaper and architecturally stronger.
6. **Deploying `remark-stringify` preemptively:** Keep DI-05 minimal; reuse already-installed `remark-parse` + `remark-gfm` for AST validation and fix the small deterministic block builders directly before considering another package.

## 12. Research limitations

- **GitHub REST API budget:** Only metadata + HEAD SHAs and targeted directory listings were fetched via REST API; source files were fetched from `raw.githubusercontent.com` at the exact inspected SHA. All 20 repositories were covered.
- **No Cloudflare Browser Run live probe:** CDP availability (`DOMSnapshot.captureSnapshot`, `CSS.getMediaQueries`, `CSS.getMatchedStylesForNode`, `Accessibility.getPartialAXTree`, `CSS.forcePseudoState`) was verified against CDP protocol v1.3 and prior local Chromium probes (`FIX-11`), *not* against Cloudflare Browser Run production endpoints.
- **No live AI provider benchmark:** No new paid AI requests or model swaps were executed during DI-01.
- **Resource estimates:** Memory/latency impacts for unimplemented DI-02–DI-05 features are engineering estimates, not measured production metrics.
