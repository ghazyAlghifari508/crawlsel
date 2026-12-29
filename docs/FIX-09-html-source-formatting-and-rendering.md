# FIX-09 — HTML Source Formatting & Rendering

Date: 2026-12-30 (WIB)

## 1. Initial repository baseline

- Checkout: `C:\Coding\Web Development\saas\crawlsel`, branch `main`, initial HEAD `2b9216d` (`docs(ui-29): record interface polish and information hierarchy report`), remote `origin` at `https://github.com/ghazyAlghifari508/crawlsel.git`.
- Pre-existing user-owned modifications on `docs/prompts/p1.md` and `docs/prompts/p2.md` were preserved untouched and excluded from all commits.
- Installed toolchain from `package.json`: React `19.3.1`, `@tanstack/react-router` `1.171.0`, `@tanstack/react-start` `1.170.1`, Vite `8.4.4`, TypeScript `7.1.2`, Vitest `5.1.2`, Biome `2.6.11`, `knip` `6.57.0`, Playwright `1.62.0`, `css-tree` `3.2.1`.
- Added dependency: `js-beautify` `2.0.3` (MIT).
- No production database rows, stored R2 artifacts, credentials, or extraction credits were mutated. The existing `insforge.dev` HTML artifact (`0baeb101-5efd-431c-8ed0-2d290b194c3d`) was read strictly read-only for root cause investigation and benchmarking.

## 2. Relevant previous implementation context

- **FIX-01 (`docs/FIX-01-html-preview-fidelity.md`)**: Separated the downloadable `html` artifact (inlined external stylesheets right after each `<link>` preserving `media` and remote refs) from the self-contained sanitized `preview_html` artifact (`sandbox=""`, `default-src 'none'`).
- **UI-22**: Standalone report not found in `docs/` or Git history (inherited finding from FIX-05/FIX-06).
- **FIX-06 (`docs/FIX-06-html-result-regression-and-preview.md`)**: Fixed HTML preview overflow (`minmax(0, 1fr)`, `@layer components`, `border-box`, out-of-flow scaled iframe), removed legacy DOM/Screenshot tabs, and established the `Preview` / `HTML` tabs and four ordered toolbar actions (`Refresh preview`, `Download screenshot`, `Copy HTML`, `Download HTML`). Left HTML source on the bounded `HtmlSourcePanel` / `html-source.ts`.
- **FIX-07 (`docs/FIX-07-shared-document-viewer.md`)**: Completed `DocumentSurface` / `MarkdownDocumentView` / `MarkdownSourceView` for `DESIGN.md` and Website Blueprint with per-line flex rows and sticky line-number gutters, removing Markdown source truncation while intentionally leaving `HtmlSourcePanel` and `html-source.ts` separate.
- **UI-29 (`docs/UI-29-interface-polish-and-information-hierarchy.md`)**: Refined information hierarchy across modes, moved HTML Preview technical/omitted-asset notes into an accessible toolbar `Popover`, and preserved the four ordered HTML result actions.
- **QA-01**: Standalone report not found in `docs/`; active behavior was traced directly from source code and the stored `insforge.dev` artifact.

## 3. Confirmed root cause

Confirmed directly by reading the exact reported `insforge.dev` artifact (`0baeb101-5efd-431c-8ed0-2d290b194c3d`, `sha256: 271b28a66ffecb2c2f1d530a32ddd240d410f6deba7f2fd5719fe55002abec23`, `506,130` bytes / `494.3 KB`) read-only from R2 and tracing `html-source.ts` / `html-source-panel.tsx`:

1. **Minified origin HTML + single-line inlined CSS**:
   - The origin page (`insforge.dev`, Next.js) is served with almost zero newlines: `506,081` chars across **6 lines**.
   - Line 1 alone is **505,474 chars** (`99.88%` of the document). Lines 2–6 are only the GTM inline `<script>` snippet (`21`, `22`, `70`, `8`, `481` chars = `602` chars).
   - `inlineStyles()` in `src/features/scrape/services/html/document.ts` inserts 6 external `<style data-crawlsel-inline="...">` blocks directly after their `<link>` tags without adding newlines. Those 6 minified CSS blocks total **`225,515` chars** (`44.6%` of the document; largest single block `132,667` chars) on line 1.
   - `<head>` ends at character offset `243,517` (`48.1%`); `<body>` is `262,557` chars containing `1,726` HTML tags, `26` inline `<svg>` elements (`19,248` chars), and `64` inline `<script>` elements (largest `15,266` chars, zero newlines). `data:` URIs in the `html` artifact: `0` (base64 embedding exists only in `preview_html`). `<pre>` count: `0`, `<textarea>` count: `0`, comments: `6`, longest attribute: `814` chars.
2. **Missing HTML formatting**: Neither the capture/storage pipeline nor `HtmlSourcePanel` formatted minified HTML before rendering source.
3. **Character-based truncation mid-line**:
   - `buildHtmlSourceView()` applied `SCRAPE_SOURCE_PREVIEW_MAX_LINES = 3_000` (not triggered: 6 lines) and `SCRAPE_SOURCE_PREVIEW_MAX_CHARS = 250_000` (**triggered**: `506,081 > 250,000`).
   - `visible = visible.slice(0, 250_000)` truncated line 1 mid-attribute only ~`6,476` chars into `<body>` (ending at `"...group-hover:text-shadow-[0_0_8px_rgba(255,255,255,0.5)] after:content-[''] after:absolute after:bot"`).
   - That 250,000-char slice contained zero newlines, so `emit()` produced **1 row** (`shownLines: 1`, `totalLines: 6`, `truncatedLines: false`, `truncatedChars: true`).
4. **Resulting UI failure**: Users saw a 250,000-character horizontal scrollbar on line 1, only a partial fragment of line 1 (`Showing 1 of 6 lines`), almost none of `<body>`, and a permanent diagnostic banner (`Showing a bounded preview. Copy and download always use the complete artifact. Showing 1 of 6 lines.`).
5. **Non-parser-aware highlighting regex**: `HTML_TOKEN` in `html-source.ts` tokenized the entire visible string with one regex and did not track `<style>`, `<script>`, `<textarea>`, `<title>`, or multiline opening tag states.
6. **Eager DOM rendering**: Rendering thousands of lines and token `<span>`s directly inside `.html-source-panel__rows` did not scale to formatted 500 KB–multi-MB documents.

Hypotheses checked and rejected for the `html` artifact: embedded base64 images (`0` `data:` URIs in `html` artifact — those only live in `preview_html`), missing line data on R2/DB (`byte_length` matches full `506,130` bytes), or broken `Copy HTML` / `Download HTML` (both already returned the full original artifact).

## 4. Existing HTML serialization and rendering pipeline

```
Website capture (Playwright `capturePage` in services/capture/session.ts)
  → prepareRenderedDom() (live CSSOM, adopted sheets, canvas/form/img sync)
  → page.content() (preserves origin minified whitespace)
  → inlineIframes() (optional)
  → prepareHtmlDocument() (services/html/document.ts)
       ├─ inlineStyles(): inserts up to 200 external `<style data-crawlsel-inline>` blocks in cascade order (no newlines added)
       ├─ forceDesktopViewport()
       └─ withBaseHref()
  → artifact storage: `kind: "html"` (R2/FS, max 10 MB, untouched original bytes & sha256)
  → artifact retrieval: GET /api/scrape/$id/artifact/$artifactId (owner-scoped, sandboxed CSP)
  → HtmlResultView.loadSource() (lazy fetch on first HTML tab open or Copy HTML click; cached in sourceHtmlRef.current)
  → HtmlSourcePanel (active={sourceOpened})
       ├─ useFormattedHtmlSource() → same-origin module Web Worker (`html-format.worker.ts`) running `js-beautify` (fallback: lazy dynamic import)
       ├─ indexHtmlSource() → zero-copy line offsets + per-line parser entry states (`Int32Array` / `Uint8Array`)
       └─ HtmlSourceViewport → direct rows for small docs, fixed-row (21px) viewport virtualization for large docs, on-demand `tokenizeIndexedLine()`
```

The four landing-page components (`workflow-manual.tsx`, `workflow-crawlsel.tsx`, `showcase-html.tsx`, `build-recreate.tsx`) continue using `buildHtmlSourceView()` and `HTML_SOURCE_TOKEN_CLASS` from `src/features/scrape/utils/html-source.ts` on small static excerpts without change.

## 5. Existing bounded-preview behavior (before FIX-09)

- Message: `Showing a bounded preview. Copy and download always use the complete artifact. Showing 1 of 6 lines.`
- Triggered in `src/features/scrape/utils/html-source.ts` by `SCRAPE_SOURCE_PREVIEW_MAX_CHARS = 250_000` (line cap `SCRAPE_SOURCE_PREVIEW_MAX_LINES = 3_000` was not reached).
- Operated on characters after slicing lines, so a minified single-line document lost >50% of line 1 and all subsequent lines while reporting `Showing 1 of 6 lines`.
- Copy and Download already read the complete `sourceHtmlRef.current` / `?download=1` endpoint, not the bounded slice.
- Replaced in `HtmlSourcePanel` with viewport-based virtualization so full formatted and original documents stay scrollable with no arbitrary 250 KB / 3,000-line truncation. The only remaining display guard is the browser fixed-precision DOM height ceiling (`SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT = 7_000_000px` → `333,333` rows at `21px`), communicated via a concise `Partial source preview` popover trigger when exceeded.

## 6. Upstream research findings

All six repositories were shallow-cloned (`--depth 1 --filter=blob:none --sparse`) outside the repository in the conversation scratch directory and inspected directly; no upstream code was copied verbatim.

| Repository | Version / Commit | License | Compatibility & Decision |
| --- | --- | --- | --- |
| [prettier/prettier](https://github.com/prettier/prettier) | `3.11.0-dev` (npm `3.10.3`) / `3a60c0aeb7a8cf76982be21a80daa94b735fccc7` | MIT | Rejected. Unpacked npm size `11.49 MB` (standalone + HTML/CSS/JS plugins add megabytes), async API, and `parseHtml` throws on malformed HTML (`if (errors.length > 0) throwParseError(errors[0])`), making it risky for browser-tolerated scraped markup. |
| [beautify-web/js-beautify](https://github.com/beautify-web/js-beautify) | `2.0.3` / `4209e0e291e97df39d5cf08b72c50e6368d5b962` | MIT | **Selected.** `js-beautify/js/lib/beautify-html.js` is `114.8 KB` raw (`22.4 KB` gzipped standalone; `136.7 KB` raw / `29.0 KB` gzipped bundled inside the worker chunk with CSS + JS beautifiers), zero Node runtime deps (`fs`/`path`/`process` absent), zero unsafe APIs (`eval`/`new Function`/`fetch`/`innerHTML` absent), tolerant tokenizer/tag stack handles malformed HTML gracefully, preserves `<pre>`/`<textarea>`/inline whitespace, and formats embedded `<style>` and `<script>`. |
| [shikijs/shiki](https://github.com/shikijs/shiki) | `4.8.3` / `9a780d06596b8ac90755281931b345de1262a685` | MIT | Rejected. Does not format minified HTML; requires async highlighter initialization, grammar/theme payloads, and tokenizes entire documents into heavy `ThemedToken[][]` arrays. Noted singleton/escaping patterns only. |
| [codemirror/dev](https://github.com/codemirror/dev) | meta-repo / `c010426d06689a7115aa9df08425126b6d3ead2f` | MIT | Rejected as a dependency. Confirms modular split (`@codemirror/view`, `@codemirror/lang-html`, etc.) that would pull editor/state/Lezer machinery unnecessarily for a read-only viewer. |
| [codemirror/view](https://github.com/codemirror/view) | `6.41.0` / `fbff59ba004d80d8c914f64c42586387b08706ac` | MIT | Not installed; **adapted conceptual patterns**: fixed overscan viewport virtualization (`VP.Margin`), browser DOM height cap (`VP.MaxDOMHeight = 7e6`), sticky non-selectable gutter beside line content, and avoiding excessive DOM span generation on extreme single lines (`LineGap` concept → plain-text threshold). |
| [codemirror/lang-html](https://github.com/codemirror/lang-html) | `6.4.11` / `06eec80142b8d13f33f938cbd0c7f329e7ee69af` | MIT | Not installed; **adapted conceptual pattern**: nested HTML/CSS/JS context tracking inside `<style>` and `<script>` blocks. |

## 7. Relevant upstream source files and functions

- `prettier/src/language-html/parse/parse.js`: `parseHtml`, `parseVue`, `throwParseError` (confirmed strict failure on HTML parse errors).
- `prettier/src/language-html/options.js` & `constants.evaluate.js`: `htmlWhitespaceSensitivity`, `CSS_DISPLAY_TAGS`, `CSS_WHITE_SPACE_TAGS`.
- `prettier/src/language-html/print/element.js` & `embed/element.js` & `embed/style.js`: `shouldPreserveContent`, `printElement`, `printScriptLikeElement`, `printStyle`.
- `js-beautify/js/src/html/options.js`: `Options` (`inline`, `void_elements`, `content_unformatted: ['pre', 'textarea']`, `indent_scripts`, `extra_liners`).
- `js-beautify/js/src/html/beautifier.js`: `Beautifier.prototype.beautify`, `_handle_tag_open`, `_handle_tag_close`, `_handle_text`, `_print_custom_beatifier_text`, `_do_optional_end_element`, `get_custom_beautifier_name`.
- `js-beautify/js/src/html/tokenizer.js`: `Tokenizer.prototype._read_raw_content`, `_read_script_and_style`, `_read_comment_or_cdata`.
- `js-beautify/js/src/core/output.js` & `js/src/html/index.js` & `js/src/css/beautifier.js`: `OutputLine`, `style_html`, CSS nested at-rule indentation.
- `shiki/packages/core/src/constructors/highlighter.ts`: `createHighlighterCore`, `createHighlighterCoreSync`, `makeSingletonHighlighterCore`.
- `shiki/packages/core/src/highlight/code-to-tokens-base.ts` & `code-to-html.ts`: `codeToTokensBase`, `escapeHtmlText`, `escapeHtmlAttr`.
- `codemirror-view/src/viewstate.ts`: `VP.Margin`, `VP.MaxDOMHeight`, `VP.MaxHorizGap`, `LineGap`, `ViewState`.
- `codemirror-view/src/gutter.ts` & `docview.ts`: `gutter`, `gutters`, sticky `position: sticky` gutter, `DocView` viewport sync.
- `codemirror-lang-html/src/html.ts`: `defaultNesting` (nesting CSS/JS parsers inside `<style>`/`<script>`).

## 8. Architecture alternatives considered

| Approach | Summary | Assessment |
| --- | --- | --- |
| A — Client-side formatting before presentation | Format fetched HTML in browser for source display only; keep original artifact intact | **Selected (combined with D).** Zero backend/DB changes, works for all legacy extractions, zero credit/job impact, zero server CPU/DoS surface. |
| B — Persisted derived formatted artifact | Store a second formatted HTML artifact in R2/DB | Rejected. Requires storage/schema lifecycle, migration/backfill for historical extractions, and doubles HTML storage with no requirement to persist formatting. |
| C — Dedicated CodeMirror 6 / Shiki viewer | Replace source viewer with full read-only editor + grammar engine | Rejected. Heavy dependency footprint, unrelated editor abstraction, styling mismatch risk, and still requires a separate formatter. |
| D — Extend Crawlsel's existing source viewer | Keep shared read-only visual design/palette; add virtualized viewport and stateful HTML/CSS/JS tokenizer | **Selected (combined with A).** Smallest reliable diff, exact visual consistency with `DESIGN.md`/Blueprint viewers, zero editor bloat. |

## 9. Selected formatter and viewer implementation

- **Dependency**: `js-beautify@2.0.3` (MIT), declared cleanly via `src/lib/js-beautify.d.ts` (zero `any`/`as` casts).
- **Formatter**: `src/features/scrape/utils/html-format.ts` wrapping `html_beautify` with 2-space indentation (`indent_size: 2`, `indent_char: " "`, `indent_inner_html: true`, `wrap_line_length: 0`, `preserve_newlines: true`, `max_preserve_newlines: 2`, `extra_liners: []`, `content_unformatted: ["pre", "textarea"]`, `space_before_self_closing_tag: false`). Returns discriminated union `HtmlFormatResult` (`formatted` | `skipped` | `failed`).
- **Off-main-thread execution**: `src/features/scrape/workers/html-format.worker.ts` emitted by Vite as a same-origin module asset (`dist/client/assets/html-format.worker-wnZ06fYR.js`, `136,726` bytes raw / `28,999` bytes gzipped), referenced via `new Worker(new URL('/assets/html-format.worker-wnZ06fYR.js', '' + import.meta.url))` — compatible with `script-src 'self'` without `blob:` or `data:`. Lazy dynamic `import()` fallback (`dist/client/assets/html-format-CKY8SXNJ.js`, `136,276` bytes raw / `28,791` bytes gzipped) handles environments without `Worker` (e.g., jsdom). Verified `_app.scrape._id-*.js` does **not** bundle `html_beautify`.
- **Viewer**: `HtmlSourcePanel` + `HtmlSourceViewport` + `indexHtmlSource` (`html-source-lines.ts`, `html-source-scan.ts`, `html-source-embed-tokens.ts`). Styling extracted to `src/styles/html-source.css` (imported in `src/styles/globals.css`), mirroring FIX-07's `markdown-source.css`.

## 10. Original artifact preservation strategy

- Original `html` artifact bytes, `sha256` checksum, `byteLength`, metadata, extraction history, ownership, and `preview_html` isolation are completely untouched.
- `document.ts`, `handler.ts`, `preview.ts`, `preview-document.ts`, `session.ts`, `artifact-http.ts`, and all database schemas/routes were **not modified**.
- Formatting never writes back to R2/DB/preview, never consumes credits, never creates jobs, and never opens browser sessions.
- Existing completed extractions (including the `insforge.dev` artifact) benefit immediately upon opening the `HTML` tab with zero recapture.

## 11. Formatted representation lifecycle

- `HtmlResultView` tracks `sourceOpened` and passes `active={sourceOpened}` to `HtmlSourcePanel`, so formatting never starts when merely loading `Preview` or clicking `Copy HTML` from `Preview`, and survives switching `HTML → Preview → HTML` without aborting or restarting.
- `useFormattedHtmlSource(sourceHtml, enabled)` caches the result keyed by `sourceHtml` reference; toggling sidebar, resizing, switching tabs, or toggling `Formatted` ↔ `Original` triggers zero reformatting.
- Workers are terminated immediately on completion, timeout (`10,000 ms`), `sourceHtml` change, or unmount.
- Default view is `Formatted` once ready; if the user clicks `Original` while formatting is running, their explicit choice is preserved even after formatting finishes.

## 12. Large-document handling strategy

- Constants centralized in `src/features/scrape/types/limits.ts`:
  - `SCRAPE_HTML_FORMAT_MAX_BYTES = 3_000_000` (3 MB deterministic auto-format cap; larger artifacts up to the existing 10 MB artifact limit open immediately as `Original`).
  - `SCRAPE_HTML_FORMAT_TIMEOUT_MS = 10_000` (10 s worker termination guard).
  - `SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS = 4_000` (plain-text fallback per ultra-long line to prevent thousands of token `<span>`s).
  - `SCRAPE_HTML_VIRTUALIZE_LINE_THRESHOLD = 1_500` and `SCRAPE_HTML_VIRTUALIZE_CHAR_THRESHOLD = 150_000`.
  - `SCRAPE_HTML_SOURCE_ROW_HEIGHT = 21` and `SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT = 7_000_000` (`333,333` max rows).
- Small documents mount all rows directly for native `Ctrl+A` / `Ctrl+F`. Large documents switch to fixed-row (`21px`) viewport virtualization with `OVERSCAN_ROWS = 15` and `requestAnimationFrame`-throttled scroll updates.
- `indexHtmlSource()` stores line bounds in compact `Int32Array`s and parser entry states in a `Uint8Array` (zero per-line string copies upfront). Fixed an O(N²) `findRawClose` scan caught during real benchmarking (`551.93 ms` → `183.49 ms` indexing; `687.45 ms` → `283.57 ms` full-document tokenization).

## 13. Syntax highlighting strategy

- Stateful, context-aware per-line scanner (`html-source-scan.ts` + `html-source-embed-tokens.ts`) tracks `HTML`, `COMMENT`, `STYLE`, `SCRIPT`, `TEXTAREA`, `TITLE`, `CDATA`, and `OPEN_TAG` across lines and follows HTML5 raw-text closing rules (`</style(?=[\s/>])`, `</script(?=[\s/>])`, etc.).
- Reuses Crawlsel's exact existing dark token palette (`html-source__token--tag` `#f4f4f5`, `--attr` `#c9a6ee`, `--value` `#9be2b8`, `--comment` `#9a9a9a`, `--doctype` `#e3b4f4`, `--entity` `var(--color-warning)`): CSS at-rules→`tag`, properties→`attr`, values/hex/strings→`value`, comments→`comment`; JS keywords→`attr`, strings→`value`, numbers→`doctype`, comments→`comment`.
- Pure React JSX text rendering — zero `dangerouslySetInnerHTML`, zero HTML injection.
- Lines > `4,000` chars and any unexpected line tokenizer error fall back cleanly to plain text.
- Verified `roundTripMismatches: 0` across all `15,004` formatted lines (`53,018` tokens) of the real `insforge.dev` artifact.

## 14. Line-number and scrolling behavior

- Each displayed line is one `.html-source-panel__line` flex row (`height: 21px`, `line-height: 21px`) containing its own sticky `.html-source-panel__number` (`position: sticky; left: 0; user-select: none; font-variant-numeric: tabular-nums`) and `.html-source-panel__text` (`white-space: pre`), guaranteeing numbers and source text cannot desync or stack vertically.
- Line counts and byte sizes strictly reflect the active representation (`15,004 lines` / `632.2 KB` formatted with `title="Original artifact: 494.3 KB"` vs `6 lines` / `494.3 KB` original). Counts use `toLocaleString("en-US")` so formatting stays consistent across OS locales.
- Single scroll container (`.html-source-panel__body`, `maxHeight: 560`, `overflow: auto`, `overscroll-behavior: contain`, `min-width: 0`, `max-width: 100%`) owns vertical and horizontal scrolling inside `.html-result__shell` (`grid-template-columns: minmax(0, 1fr)`).
- Switching `Formatted` ↔ `Original` remounts `HtmlSourceViewport` via `key` so scroll resets cleanly to `(0, 0)`.

## 15. Copy and download contracts

- Toolbar structure is unchanged: left side retains `Preview` and `HTML`; right side retains `Refresh preview`, `Download screenshot`, `Copy HTML`, `Download HTML` (plus `Preview information` popover on `Preview`).
- `Copy HTML` copies the complete untouched original `sourceHtmlRef.current` artifact string — never visible rows, tokens, virtualized subsets, or formatted output.
- `Download HTML` links directly to `/api/scrape/$id/artifact/$artifactId?download=1` serving the complete original artifact.
- No extra toolbar buttons or top-level tabs were added. The `Formatted` / `Original` `<fieldset>` control sits compactly inside the existing `.html-source-panel__meta` row.

## 16. Security considerations

- Extracted HTML is never executed, evaluated, injected into the DOM via `innerHTML`, or fetched for subresources during formatting or highlighting.
- Audited `js-beautify/js/lib/{beautify-html,beautify-css,beautify}.js`: zero occurrences of `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `innerHTML`, `outerHTML`, `document.write`, or dynamic `import()`.
- Same-origin module Web Worker runs under existing CSP (`script-src 'self'`), with no `blob:`/`data:` worker URLs and strict incoming/outgoing message shape checks (`isFormatRequest` / `isFormatResponse`).
- Preview iframe (`sandbox=""`, `referrerPolicy="no-referrer"`), `SCRAPE_PREVIEW_META_CSP`, `SCRAPE_ARTIFACT_HEADER_CSP`, and owner-scoped endpoints remain completely unchanged.
- Verified with unit test that `<script>window.__xssRan=true</script><img src=x onerror="window.__xssRan=true">` renders strictly as inert text with zero `<script>`/`<img>` DOM elements created.

## 17. Failure and fallback behavior

- **File > 3 MB**: `formatHtmlSource()` returns `{ status: "skipped", reason: "too-large" }`; `Original` opens immediately via the virtualized viewer; `Formatted` button is disabled with a concise tooltip/info icon (`Original source shown (automatic formatting skipped for files over 3 MB).`).
- **Timeout (> 10 s)**: Worker is terminated cleanly; returns `{ status: "failed", reason: "timeout" }`; `Original` stays readable with concise notice (`Original source shown (formatting timed out).`).
- **Formatter error / empty output guard / unavailable**: Caught safely; never erases source content; never alters extraction job status; never displays raw stack traces.
- **Worker construction/runtime error**: Gracefully falls back to lazy dynamic `import()` of `formatHtmlSource`.
- **Line highlight error or > 4,000-char line**: Plain-text fallback for that line.
- **Legacy artifacts missing `html` or `preview_html`**: Existing empty/fallback handling preserved.

## 18. Representative performance measurements

Measured on Windows 11 (`bunx --no-install tsx`, Node `v24.20.0`) using the real `insforge.dev` artifact (`0baeb101-5efd-431c-8ed0-2d290b194c3d`) and scaled repeats (`verify-real-pipeline.ts`):

| Workload | Original bytes | Formatted bytes | Lines (orig → fmt) | Max line (orig → fmt) | Format ms | Index ms | 60-line viewport token ms | Full-doc token ms | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `insforge.dev` (real artifact) — Original | `506,130` | — | `6` | `505,474` | — | `25.13` | `0.24` (line 1 plain fallback) | — | Rendered |
| `insforge.dev` (real artifact) — Formatted | `506,130` | `647,362` | `6 → 15,004` | `505,474 → 15,273` | `1,223.0` | `183.49` | `0.69` | `283.57` (`53,018` tokens, `0` mismatches) | Formatted |
| `2× insforge.dev` (~1 MB) | `1,012,260` | — | `→ 30,008` | — | `2,154.2` | — | — | — | Formatted |
| `4× insforge.dev` (~2 MB) | `2,024,520` | — | `→ 60,016` | — | `4,038.8` | — | — | — | Formatted |
| `6× insforge.dev` (>3 MB) | `3,036,780` | — | — | — | — | — | — | — | Skipped (`too-large`) |
| `7× insforge.dev` (>3.5 MB) | `3,542,910` | — | — | — | — | — | — | — | Skipped (`too-large`) |

Note: These are Node/V8 server-machine timings, not real browser paint/scroll FPS benchmarks. Browser formatting runs off the main thread in the Web Worker. Production client chunk sizes verified from `dist/client/assets/`:
- `html-format.worker-wnZ06fYR.js`: `136,726` bytes raw (`28,999` bytes gzipped)
- `html-format-CKY8SXNJ.js` (lazy fallback): `136,276` bytes raw (`28,791` bytes gzipped)
- `_app.scrape._id-*.js`: `containsBeautify=false`

## 19. Modified and removed files

**Created files (11)**:
- `src/lib/js-beautify.d.ts` (35 lines)
- `src/features/scrape/utils/html-format.ts` (91 lines)
- `src/features/scrape/utils/html-format.test.ts` (93 lines)
- `src/features/scrape/workers/html-format.worker.ts` (27 lines)
- `src/features/scrape/hooks/use-formatted-html.ts` (205 lines)
- `src/features/scrape/utils/html-source-embed-tokens.ts` (109 lines)
- `src/features/scrape/utils/html-source-scan.ts` (336 lines)
- `src/features/scrape/utils/html-source-lines.ts` (101 lines)
- `src/features/scrape/utils/html-source-lines.test.ts` (91 lines)
- `src/features/scrape/components/results/html/html-source-viewport.tsx` (194 lines)
- `src/features/scrape/components/results/html/html-source-panel.test.tsx` (146 lines)
- `src/styles/html-source.css` (229 lines) — extracted HTML source styles

**Modified files (9)**:
- `package.json` / `bun.lock` (`js-beautify@2.0.3`)
- `src/config/copy.ts` (438 lines; added `sourceFormat*`/`sourcePartial*` copy, removed `truncationNotice`)
- `src/features/scrape/types/limits.ts` (131 lines; added formatting/virtualization bounds)
- `src/features/scrape/components/results/html/html-source-panel.tsx` (241 lines)
- `src/features/scrape/components/results/html/html-result-view.tsx` (430 lines; pre-existing 425 lines, +5 lines for `sourceOpened`)
- `src/features/scrape/components/results/html/html-result-view.test.tsx` (443 lines; pre-existing 409 lines, updated bounded-preview assertion to virtualized + formatted/original contract)
- `src/styles/html-result.css` (312 lines; source styles moved to `html-source.css`)
- `src/styles/globals.css` (252 lines; imports `html-source.css`)

**Removed obsolete code inline**:
- Removed `copy.htmlResult.truncationNotice` and the permanent diagnostic banner branch in `HtmlSourcePanel`.
- Removed old `.html-source-panel__notice`, `.html-source-panel__numbers`, `.html-source-panel__code` layout rules and dead `.html-source-panel__status` rule.
- Kept `buildHtmlSourceView()` and `HTML_SOURCE_TOKEN_CLASS` in `src/features/scrape/utils/html-source.ts` solely because 4 active landing components still depend on them.

**Report created (1)**: `docs/FIX-09-html-source-formatting-and-rendering.md`.

## 20. Verification commands and actual results

| Command | Result | Actual evidence |
| --- | --- | --- |
| `bunx --no-install biome check <19 touched files>` | **PASS** | `Checked 19 files in 103ms. 0 errors, 0 warnings.` (`BIOME_EXIT=0`). |
| `bunx --no-install tsc --noEmit` | **PASS** | Exit 0 (`TSC_EXIT=0`). |
| `bunx --no-install vitest run` (10 suites: `html-format`, `html-source-lines`, `html-source`, `html-source-panel`, `html-result-view`, `html-preview-frame`, `document-surface`, `design-result-view`, `crawl-result-view`, `result-boundary`) | **PASS** | `10 passed (10)`, `64 passed (64)` (`VITEST_EXIT=0`). |
| `bun run build` | **PASS** | Client + SSR built in `4.44s` (`BUILD_EXIT=0`), zero dynamic-import warnings; pre-existing `/images/agents/provider-bottom-glow.svg` warning unchanged. |
| Worker & CSS bundle checks | **PASS** | Same-origin `new Worker(new URL('/assets/html-format.worker-wnZ06fYR.js', '' + import.meta.url))`; `_app.scrape._id-*.js` `containsBeautify=false`; all 6 checked selectors emitted in `globals-B--GoIer.css`. |
| `bun run knip` (filtered for touched files) | **PASS** | Zero unused exports/files in FIX-09 modules (pre-existing untouched repo findings unchanged). |
| Obsolete copy/class check (`rg`) | **PASS** | Zero production matches for `truncationNotice`, `Showing a bounded preview`, `html-source-panel__numbers`, `html-source-panel__code`, `html-source-panel__notice`. |
| Real `insforge.dev` pipeline script (`verify-real-pipeline.ts`) | **PASS** | `506,130` B (`6` lines) → `647,362` B (`15,004` lines), `0` round-trip token mismatches, `0.69 ms` per 60-line viewport. |
| Live interactive / visual Browser QA | **NOT VERIFIED** | Prohibited by `AGENTS.md` and phase instructions (no automated screenshot Browser QA). |

## 21. Acceptance criteria matrix

| Acceptance criterion | Status | Evidence |
| --- | --- | --- |
| Actual cause of unreadable HTML source identified | PASS | Section 3 (exact `insforge.dev` artifact metrics + `250_000`-char slice mid-line 1). |
| Minified HTML displayed as readable formatted source | PASS | `html-format.test.ts`, `html-result-view.test.tsx`, `insforge.dev` `6 → 15,004` lines. |
| Formatting uses a parser-aware implementation | PASS | `js-beautify@2.0.3` tolerant HTML/CSS/JS tokenizer & tag stack. |
| Original extracted artifacts remain unchanged | PASS | No backend/storage/schema/handler edits; read-only R2 read verified sha256 untouched. |
| Formatted and original representations distinguishable | PASS | Compact `Formatted` / `Original` `<fieldset>` toggle inside `.html-source-panel__meta`. |
| Existing completed extractions require no recapture | PASS | Client-side formatting runs on existing stored `html` artifacts. |
| Formatting consumes no extraction credits | PASS | Pure client-side worker; zero API/billing calls. |
| Formatting initiates no browser sessions | PASS | Pure client-side worker; zero extraction/browser calls. |
| Large source documents remain accessible | PASS | Virtualized viewport handles 15k–60k+ lines and 3 MB+ `Original`; only `>333,333` lines hit DOM height cap. |
| Source rendering does not block the main thread for formatting | PASS | Dedicated same-origin Web Worker with `10s` timeout + `rAF`-throttled scroll. |
| Line numbers align with displayed source | PASS | Per-line `.html-source-panel__line` flex row (`21px`) with sticky gutter (visual browser check pending). |
| Line counts accurately reflect selected representation | PASS | `html-result-view.test.tsx` (`1 line` vs formatted `>10 lines`, `3,005 lines` on 3,005-line fixture). |
| Workspace horizontal overflow does not regress | PARTIAL | CSS containment (`minmax(0, 1fr)`, `min-width: 0`, `overflow: auto`, `max-width: 100%`) verified in bundle; real browser `scrollWidth` check NOT VERIFIED. |
| Copy HTML retrieves complete original artifact | PASS | `html-result-view.test.tsx` copies exact 3,005-line and minified originals. |
| Download HTML retrieves complete original artifact | PASS | Links directly to `/api/scrape/s1/artifact/a-html?download=1`. |
| Formatting failures preserve original-source access | PASS | `html-source-panel.test.tsx` (`>3 MB` skipped + worker timeout fallback). |
| Source display limitations communicated concisely | PASS | Permanent banner removed; tooltip/popover disclosures only when skipped/failed/partial. |
| Extracted content never executed during formatting or rendering | PASS | `js-beautify` audited; JSX text rendering; `html-source-panel.test.tsx` XSS test. |
| Preview sandbox restrictions remain intact | PASS | `preview.ts`, `preview-http.ts`, `html-preview-frame.tsx`, `security-headers.ts` untouched. |
| DESIGN.md and Blueprint viewers do not regress | PASS | `document-surface.test.tsx` (3/3), `design-result-view.test.tsx` (8/8), `crawl-result-view.test.tsx` (15/15). |
| Obsolete source presentation code removed | PASS | `rg` audit and `knip` clean for touched files. |

## 22. Pending manual acceptance checks

1. Open the existing `insforge.dev` HTML extraction in a real browser, switch to the `HTML` tab, and visually verify formatted indentation across `<head>`, `<style>`, `<body>`, `<svg>`, and `<script>`.
2. Scroll vertically and horizontally through both `Formatted` (`15,004` lines) and `Original` (`6` lines, line 1 `505,474` chars) to verify smooth scrolling, sticky line-number gutter alignment, no workspace horizontal overflow (`expanded` and `collapsed` sidebar, narrow/mobile viewports), and that line 1 of `Original` reaches its end cleanly.
3. Verify keyboard focus outlines, tooltips, and switching `Formatted ↔ Original` and `Preview ↔ HTML` without flickering or duplicate loading indicators.
4. Verify in DevTools Network that opening `HTML` loads `html-format.worker-*.js` from the app origin with zero CSP errors, zero external requests, and zero extra extraction calls.
5. Verify real-browser `Copy HTML` and `Download HTML` output matches the exact original artifact (`506,130` bytes for `insforge.dev`).

## 23. Remaining limitations

- **Auto-format size cap (`3 MB`)**: Artifacts between `3 MB` and the `10 MB` storage limit skip automatic formatting to avoid excessive worker runtime/memory, opening immediately in `Original` mode with a concise info icon explanation.
- **Inline element runs & single JS string literals**: `js-beautify` preserves whitespace-sensitive inline elements (`<span>`, `<a>`) and indivisible JS string literals, so lines such as Next.js RSC flight payloads (`15,273` chars) or dense marquee `<span>` strips (`8,005` chars) remain single lines and intentionally fall back to plain text highlighting above `4,000` chars.
- **Selection / find-in-page on virtualized documents**: Small documents (`<= 1,500` lines, `<= 150 KB`, max line `<= 4,000` chars) mount every row for native `Ctrl+A` / `Ctrl+F`. Virtualized large documents mount only the visible window plus overscan; complete copying remains guaranteed through `Copy HTML` and `Download HTML`.
- **Ultra-long `Original` line width calculation**: `canvasMinWidth` on line 1 of `Original` (`505,474ch`) approaches `~3.6M px` in monospace fonts; horizontal scrolling ergonomics on extreme single-line raw artifacts require manual browser confirmation (Section 22 #2).
- **Real browser visual/performance QA** was not performed per repository/phase rules.
- **Pre-existing unrelated files** (`html-result-view.tsx` 430 lines, `html-result-view.test.tsx` 443 lines, `copy.ts` 438 lines, and repo-wide `knip`/Biome baseline issues documented in FIX-06/UI-29) were not refactored outside FIX-09 scope.

## 24. Commit hashes

- `da3dc79` — `chore(deps): add js-beautify for client-side HTML source formatting`
- `1e6ae99` — `feat(html-source): add worker-backed HTML formatter and stateful line indexer`
- `791b1b2` — `feat(html-source): render formatted HTML with virtualized viewport and Original toggle`
- Completion report committed on `main` as `docs(fix-09): record HTML source formatting and rendering report`.
- **Not pushed** (per FIX-09 Section 22: "Do not automatically push"). No deploy performed; FIX-10 not started.

## 25. Final implementation status

**COMPLETE** (for FIX-09 non-browser implementation scope; manual visual/interactive browser acceptance checks in Section 22 remain `NOT VERIFIED`).
