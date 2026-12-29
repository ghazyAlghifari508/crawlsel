# FIX-07 — Shared Document Viewer, Markdown Rendering & Source Viewer Reliability

Date: 2026-12-30 (WIB)

Final implementation status: **COMPLETE (non-browser implementation scope; live visual/interactive browser verification NOT VERIFIED)**.

## 1. Initial repository state

- Checkout: `C:\Coding\Web Development\saas\crawlsel`, branch `main`, HEAD `811cc7c` (`docs(fix-06): record follow-up verification and closed gaps`), remote `origin` present (`https://github.com/ghazyAlghifari508/crawlsel.git`).
- Pre-existing user-owned modifications on `docs/prompts/p1.md`–`docs/prompts/p5.md` were preserved untouched and excluded from all commits.
- No production database rows, stored artifacts, credentials, or external services were modified or queried. No extraction, AI synthesis, or regeneration was triggered.
- Installed toolchain relevant to this phase: React `19.3.1`, TanStack Router `1.171.0`, Vite `8.4.4`, TypeScript `7.1.2`, Vitest `5.1.2`, Biome `2.6.11`. No dependency was added or removed.

## 2. Relevant findings from previous phases

- **UI-23 (`docs/UI-23-design-result-and-tokens-redesign.md`)**: introduced the DESIGN.md / Design tokens two-tab workspace, icon-only Rendered/Source toolbar, `920px` centered reading column, `72ch` text measure, and the first line-numbered Markdown source viewer (`design-markdown-highlight.ts` / `design-markdown-source.tsx`) with a bounded preview. UI-23 already noted the source viewer was intentionally bounded while Copy/Download stayed complete.
- **UI-25 (`docs/UI-25-crawl-result-and-sitemap-redesign.md`)**: introduced Sitemap / Pages / Blueprint tabs and moved the document surface into `shared/` (`DocumentSurface`, `MarkdownDocumentView`, `MarkdownSourceView`, `markdown-source-highlight.ts`) so Blueprint and DESIGN.md shared one surface. It explicitly recorded the shared Markdown renderer and line-numbered source view as the Blueprint presentation.
- **Commit `2949e7b` (`refactor(results): share document surface, markdown renderer, and result tabs`)**: deleted the old `design-result.css` block containing every `.md-source*` rule and created `markdown-document.css` without migrating those rules. This is the direct origin of the line-number defect.
- **FIX-05 (`docs/FIX-05-implementation-audit-and-security.md`)**: findings 8, 9, 12 assigned to FIX-07 — shared rendered column `920px` + `72ch` measure, missing `.md-source` gutter CSS with separate number/code divs, and Blueprint sharing the same defects.
- **FIX-06 (`docs/FIX-06-html-result-regression-and-preview.md`)**: HTML result preview/overflow/toolbar fixes are complete; HTML source remains a separate bounded `HtmlSourcePanel` (`.html-source-panel*` rules in `html-result.css` still exist and were not touched). Its handoff explicitly left shared DESIGN.md / Blueprint document viewer work to FIX-07.
- **UI-26 (`docs/UI-26-workspace-layout-foundation.md`)**: `.workspace-page` / `.app-main` shared gutters and `min-width: 0` boundaries are the outer workspace constraints the document viewer sits inside.

## 3. Actual DESIGN.md and Blueprint rendering paths

```
DESIGN.md:
ScrapeDetail.document.designMd (latest persisted immutable version from readScrapeDetail)
  → DesignResultView (src/features/scrape/components/results/design/design-result-view.tsx)
      → DocumentSurface (src/features/scrape/components/shared/document-surface.tsx)
          ├── MarkdownDocumentView (markdown-document-view.tsx + markdown-document-parse.ts)
          └── MarkdownSourceView   (markdown-source-view.tsx + markdown-source-highlight.ts)

Website Blueprint:
loadCrawlExportPages(detail.id) (existing owner-scoped crawl page payload)
  → buildWebsiteBlueprint(...) (deterministic in-memory Markdown, existing generator)
      → CrawlBlueprintView (src/features/scrape/components/results/crawl/crawl-blueprint-view.tsx)
          → DocumentSurface (same shared component)
              ├── MarkdownDocumentView (same renderer)
              └── MarkdownSourceView   (same source viewer)
```

- The complete DESIGN.md string reaches the client through the existing `readScrapeDetail` detail payload; no preview-specific transformation is applied. Copy and Download use `markdown` unchanged.
- Blueprint is generated deterministically from persisted crawl pages and kept in component state; Copy and Download use the complete generated string unchanged.
- Line numbers are generated independently by `buildMarkdownSourceView` from `content.split(/\r?\n/)`; they were never stored in or derived from a modified artifact.
- Both documents already shared `DocumentSurface` before this phase; the remaining defects were in the shared CSS, the source row structure, truncation defaults, and Markdown typography/table rendering.

## 4. Upstream source research matrix

All repositories were shallow-cloned (`git clone --depth 1`) into a scratch directory outside the repository and inspected directly; no upstream code was copied into Crawlsel and no library was installed. Licenses were read from each repository's license file.

| Repository | Version / commit | License | Inspected files & functions | Comparison and decision |
| --- | --- | --- | --- | --- |
| [remarkjs/react-markdown](https://github.com/remarkjs/react-markdown) | `10.1.0` / `f9ca66ec73d218127bff56b41a583bba1fb96125` | MIT | `lib/index.js` (`post`, `transform`, `defaultUrlTransform`, `safeProtocol`), `readme.md` security/HTML sections | Confirms raw HTML nodes are turned into text unless a raw-HTML plugin is enabled, and URL attributes pass through a protocol allowlist. Crawlsel's dependency-free renderer already keeps tag-like text as text and restricts links to `http(s)` only via `safeHttpUrl` (stricter than react-markdown's `mailto`/`irc` allowance). **Adopted pattern:** keep raw HTML as inert text and validate links; **rejected** installing react-markdown/unified/remark/rehype because the existing parser is sufficient and avoids a large dependency tree for a bounded feature set. |
| [remarkjs/remark-gfm](https://github.com/remarkjs/remark-gfm) | `4.0.1` / `109972e8a773bf5dac1d6d2da0776557f36971aa` | MIT | `lib/index.js` (`remarkGfm` registering `micromark-extension-gfm` / `mdast-util-gfm`), `index.js` | Confirms GFM tables, task lists, autolinks, strikethrough and footnotes are parser extensions. **Adopted behavior:** GFM-style tables with delimiter alignment, task list checkboxes (`- [ ]` / `- [x]`), and nested lists were implemented in the existing dependency-free parser. Autolinks/strikethrough/footnotes were not added because they are not required by the Crawlsel document contract and would expand parser scope. |
| [shikijs/shiki](https://github.com/shikijs/shiki) | `4.8.3` / `9a780d06596b8ac90755281931b345de1262a685` | MIT | `packages/core/src/constructors/highlighter.ts` (`createHighlighterCore`, `createHighlighterCoreSync`, singleton highlighter), `packages/core/src/highlight/code-to-tokens-base.ts` (`codeToTokensBase`), `packages/core/src/utils/strings.ts` (`splitLines`) | Confirms Shiki produces `ThemedToken[][]` line arrays and requires async highlighter/grammar/theme initialization; the repo documents bundle weight of grammar/engine payloads. **Rejected** for this phase: no Shiki dependency is installed, source tokenization must stay SSR-safe and synchronous for a 4,000+ line document, and the existing lightweight Markdown tokenizer already produces line-level restrained tokens. Lazy singleton initialization pattern was noted but unnecessary without a highlighter. |
| [codemirror/dev](https://github.com/codemirror/dev) | meta-repository / `c010426d06689a7115aa9df08425126b6d3ead2f` | MIT | repository layout (`bin/`, `demo/`), forwarding to `@codemirror/view` and `@codemirror/language` | Confirms CodeMirror is split into `view` and `language` packages rather than one editor bundle. **Rejected** for a read-only Markdown source view: would add a full editor dependency (state, input handling, extensions) for presentation-only requirements. |
| [codemirror/view](https://github.com/codemirror/view) | `6.41.0` / `fbff59ba004d80d8c914f64c42586387b08706ac` | MIT | `src/gutter.ts` (gutter markers, gutters rendered horizontally before content, sticky gutter support), `src/extension.ts` (`lineWrapping`, `editable`), `src/editorview.ts` / `src/docview.ts` (viewport-based rendering) | Confirms established viewers keep line numbers in a gutter beside line content and only virtualize via explicit viewport machinery. **Adopted conceptual pattern:** one scroll owner with line rows and a sticky non-selectable number cell; **rejected** the editor implementation and its viewport machinery as unnecessary for the measured document sizes. |
| [codemirror/language](https://github.com/codemirror/language) | `6.12.3` / `8e9700018446d46f23267f6e31da56628d5117c0` | MIT | `src/fold.ts` (`foldGutter` using `gutter()` from `@codemirror/view`) | Confirms folding/gutter features are editor extensions, not required for read-only display. Rejected alongside CodeMirror. |
| [TanStack/virtual](https://github.com/TanStack/virtual) | `virtual-core` `3.22.3` / `8235608ec222a82bb2a990f6c56f0e7ffcc15a2d` | MIT | `packages/virtual-core/src/index.ts` (`Virtualizer`, `getVirtualItems`, `measureElement`, `overscan`) | Confirms virtualization requires scroll measurement, overscan, and index-range extraction. **Rejected** (Approach D) because actual Markdown documents are ~4,000 lines; tokenization measured at ~4.4 ms and a plain row list preserves native selection, find-in-page, accessibility, and complete DOM without a virtualizer dependency. |

Browser CSS behavior relied on established platform semantics: `overflow-x: auto` confines wide tables/code/source; `position: sticky; left: 0` keeps the line-number cell visible during horizontal source scroll; `minmax(0, 1fr)` prevents grid tracks from expanding to wide content; `white-space: nowrap` on targeted atomic table cells prevents status labels from wrapping.

## 5. Confirmed source line number root cause

**Root cause: viewer/CSS defect, not artifact corruption.**

1. `MarkdownSourceView` rendered two sibling block containers inside `.md-source__rows`:
   - `.md-source__numbers` with every line-number row, then
   - `.md-source__code` with every source row.
2. All `.md-source*` styles were removed from `design-result.css` in commit `2949e7b` and were never added to `markdown-document.css`. A repository-wide search before the fix found `.md-source` only in TypeScript class-name constants and component markup — zero CSS selectors.
3. Without `.md-source__rows { display: flex }`, both sibling `<div>`s used default block flow, so the browser stacked the entire numbers block vertically first, then the entire code block below it. For a 3,825-line document this rendered 3,825 line numbers before line 1 of source.

The original stored Markdown was not rewritten or malformed; line numbers were generated separately from the unchanged source string. No production artifact was regenerated or modified.

## 6. Confirmed excessive margin root cause

The width chain was:

```
.app-main (flex: 1, min-width: 0, --workspace-gutter 16/24/32px)
  → .app-content (horizontal padding = --workspace-gutter)
    → .workspace-page (max-width: 1280px, centered, min-width: 0)
      → .detail (grid, minmax(0, 1fr))
        → .design-result / .crawl-result (grid)
          → .document-surface (border + overflow hidden)
            → .document-surface__column
                max-width: 920px; margin-inline: auto; padding: 40px 32px
              → .markdown-document
                  p / ul / ol / blockquote: max-width: 72ch
```

- The nested centered `920px` column inside an already constrained workspace produced large equal left/right margins on desktop (for example, at a 1440px window with 256px sidebar, the surface inner width is ~1118px; a 920px centered column adds ~99px each side plus 32px internal padding → ~131px per side before any paragraph measure).
- The document body typography also capped every paragraph, list and blockquote at `72ch` (~600px), leaving most of the right side of the wide surface unused even when the column was wider.
- `40px` vertical / `32px` horizontal desktop padding compounded the unused space; mobile used `20px/16px`.
- `.design-result`, `.crawl-result` and `.crawl-blueprint` grids lacked explicit `grid-template-columns: minmax(0, 1fr)`, leaving wide content a theoretical track-expansion path (the FIX-06 `.detail` fix covered only the outer detail grid).

Correction: removed the centered `920px` cap and `margin-inline: auto` from `.document-surface__column`; reduced internal padding to `20px 16px` mobile, `24px` ≥640px, `32px` ≥1024px; kept a readable `72ch` measure on paragraphs/lists/blockquotes only, while tables, code blocks and the table/code wrappers use the full available width; added `minmax(0, 1fr)` to the result grids and `min-width: 0`/max-width containment to the viewer.

## 7. Previous document rendering architecture

- `DocumentSurface` already provided the shared toolbar (Rendered/Source segmented control on the left, Copy/Download plus optional extra action on the right) and hosted `MarkdownDocumentView` and `MarkdownSourceView` for both DESIGN.md and Blueprint.
- `MarkdownDocumentView` was a 381-line single file containing a custom block parser, inline parser, code block copy control and table renderer. It shifted heading levels (`#` → `<h2>`), had no H1, flattened nested lists, ignored table alignment, and had no task-list support.
- `MarkdownSourceView` rendered the two-column number/code structure described above and used `buildMarkdownSourceView` with default limits of `SCRAPE_SOURCE_PREVIEW_MAX_LINES = 3000` and `SCRAPE_SOURCE_PREVIEW_MAX_CHARS = 250000`, showing a truncation notice when exceeded. Copy and Download already used the complete original `markdown` string.
- `markdown-document.css` (351 lines) mixed Markdown typography, document-surface shell/toolbar styles, and responsive rules; source viewer styles were absent entirely.

## 8. Selected shared viewer architecture

The existing shared `DocumentSurface` was retained and completed rather than replaced:

```
DocumentSurface (shared)
├── Toolbar (Rendered/Source segmented tabs + Copy/Download + caller action)
├── DocumentRenderBoundary (render-error fallback, source remains accessible)
├── Rendered panel → MarkdownDocumentView (safe parser/renderer)
└── Source panel   → MarkdownSourceView (read-only complete line-numbered view)
```

- `DocumentSurface` owns content, Rendered/Source selection, shared toolbar alignment, rendered presentation, source presentation, responsive sizing, scroll ownership, lazy mounting of the source view on first Source activation, empty-document state, copy/download actions, and render-failure fallback.
- DESIGN.md and Blueprint supply only document-specific content and actions (`Use with AI agent` for DESIGN.md; blueprint filename/copy labels for Blueprint). Retrieval states remain with the callers that own retrieval: DESIGN.md missing document (`EmptyState`), Blueprint loading status, Blueprint load failure `Notice` + Retry, Blueprint no-completed-pages empty state.
- CSS was split into cohesive files without changing behavior: `markdown-document.css` (typography, code, tables), `document-surface.css` (surface shell/toolbar/responsive), `markdown-source.css` (source rows/gutter/tokens). `globals.css` imports both new files.
- No context provider, no new dependency, no editor library, and no document navigation sidebar were introduced.

## 9. Source rendering strategies evaluated

| Strategy | Summary | Decision |
| --- | --- | --- |
| A — Repair existing source renderer | Keep the existing dependency-free Markdown tokenizer; replace the two sibling block columns with one line row containing its own number and text; restore/relocate missing CSS; remove default truncation; add plain-text fallback | **Selected.** Smallest reliable fix; directly addresses the root cause; preserves selection, complete DOM, SSR compatibility, and existing restrained token colors. |
| B — Tokenized line renderer (Shiki) | Use Shiki line tokens and render line-by-line | **Rejected.** No Shiki installed; async highlighter/grammar/theme initialization and bundle weight are unnecessary for a read-only Markdown source whose existing tokenizer already produces line-level tokens. |
| C — Read-only CodeMirror viewer | Full editor configured read-only | **Rejected.** Adds an editor dependency and unnecessary machinery (editing internals, extensions) for a document viewer; no editing features are wanted. |
| D — Virtualized source renderer | TanStack Virtual or custom viewport rendering | **Rejected.** A 4,050-line document tokenizes in ~4.4 ms; complete row rendering is acceptable, while virtualization complicates selection, accessibility, find-in-page and export fidelity. Revisit only if measured document sizes grow by an order of magnitude. |

## 10. Selected source rendering implementation

- `markdown-source-highlight.ts`:
  - `buildMarkdownSourceView(content)` tokenizes **every** line (`content.split(/\r?\n/)`), returning `rows` with `lineNumber` and tokens plus `totalLines`. Default line/character caps and truncation flags were removed for Markdown source. (HTML source keeps its existing bounded `html-source.ts` limits for FIX-06 compatibility.)
  - `buildPlainMarkdownSourceView(content)` returns complete plain-text rows for the highlighting-failure fallback.
  - Tokenization covers headings, markers, fenced code, inline code, strong, links, URLs, quotes, rules and table pipes.
- `markdown-source-view.tsx`:
  - Each source line is one `.md-source__line` flex row containing `.md-source__number` and `.md-source__text`, so the number and text share the same row height by construction and cannot form separate vertical blocks.
  - Blank lines render `\u00a0` in the text cell with the same fixed `21px` row height; line numbers are `aria-hidden`, `user-select: none`, tabular numerals, and sticky to the left during horizontal scroll.
  - `resolveView` catches tokenizer failure and falls back to complete plain-text rows; a `DocumentRenderBoundary` in `DocumentSurface` covers unexpected render failures.
  - `useMemo` keyed by `markdown` avoids re-tokenizing on mode/toolbar state changes; the source view mounts only on first Source activation.
- `markdown-source.css`:
  - `.md-source__scroll` is the single horizontal scroll owner (`overflow-x: auto; overscroll-behavior-x: contain; max-width: 100%; tab-size: 2`); no independent gutter scroll, no vertical scroll trap.
  - `.md-source__line` fixed `21px` line height; `.md-source__number` compact sticky gutter with subtle background/border; `.md-source__text` `white-space: pre` preserving indentation/tabs; restrained token colors (`#9be2b8`, `#c9a6ee`, `#e3b4f4` plus neutral tokens), matching the previous approved palette.

## 11. Markdown typography and table improvements

- Parser split into `markdown-document-parse.ts` (pure, dependency-free) so `markdown-document-view.tsx` stays below the 400-line ceiling and remains readable.
- Headings now render at their actual levels H1–H6 (`#` → `<h1>`, `##` → `<h2>`, …). Hierarchy: H1 `30px` semibold, H2 `23px` semibold with hairline underline, H3 `19px` medium, H4 `16px` medium, H5 `14px`, H6 `13px`; heading margins are consistent and the first child has no top margin.
- Body: `14px`, line-height `1.7`; paragraphs/lists/blockquotes use a readable `72ch` measure; ordered/unordered/nested lists and task lists (`- [ ]` / `- [x]`, disabled read-only checkboxes with accessible labels) are supported; blockquotes, horizontal rules, inline code, fenced code blocks, links and strong/emphasis are supported.
- Fenced code blocks preserve whitespace/indentation/line breaks with `white-space: pre`, `tab-size: 2`, contained horizontal scrolling inside `pre`, restrained border/background, and the existing copy-code button. No fake language label is shown when unknown (`data-language` is omitted for unknown/empty languages).
- Tables:
  - Parser captures GFM delimiter alignment (`:---`, `---:`, `:---:`) and the renderer applies `textAlign` per column.
  - Short single-token atomic values (statuses like `completed`, counts, hex colors, compact identifiers; ≤40 chars, no whitespace) receive `.markdown-document__cell--nowrap` (`white-space: nowrap`), while descriptive cells and long URLs remain wrappable (`overflow-wrap: break-word`, links `overflow-wrap: anywhere`).
  - Table wrapper has `max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain`, so genuinely wide tables scroll inside the table region and never expand the workspace; no card-per-row rendering, no alternating backgrounds.
- Inline code uses the existing restrained surface background, monospace font and `12.5px` size with `overflow-wrap: anywhere` for long tokens.

## 12. Large document handling

- Removed the Markdown source 3,000-line / 250,000-character presentation truncation. Source view now renders the complete artifact; the `sourceTruncationNotice` copy and truncation UI branch were removed.
- The source view is lazy-mounted on first Source activation and memoized; rendered Markdown parsing is also memoized by `markdown`. No highlighter initialization exists to repeat; no artificial delays; no refetch on mode/sidebar/viewport changes.
- Actual measurement in this environment (Windows 11, `bunx --no-install tsx`, 4,050 lines / 210,412 characters): `buildMarkdownSourceView` completed in **4.41 ms** producing 4,050 rows. The jsdom component test rendered 4,101 rows (4,100 lines + trailing newline) in ~1.3–1.6 s including test harness overhead; this is not a browser paint benchmark.
- Plain-text fallback ensures a tokenizer failure still shows readable complete source.
- Server-side artifact size protections (`SCRAPE_ARTIFACT_LIMITS`, read/download limits) were not changed.

## 13. Copy and Download verification

- `DocumentSurface` Copy calls `copyText(markdown)` with the original prop string; Download calls `downloadTextFile(filename, markdown, "text/markdown;charset=utf-8")` with the same string. Neither uses rendered HTML, token spans, line numbers or truncation state.
- Unit tests verify:
  - DESIGN.md Copy receives the exact `DOCUMENT` fixture and Download `Blob` contains `[DOCUMENT]`.
  - Blueprint Copy receives generated Markdown containing `# Website Blueprint` and complete page content; Download Blob text equals the copied string.
  - A 4,100-line `DocumentSurface` fixture copies the exact original string and passes the exact original string to the Download Blob.
- Existing filenames (`DESIGN.md`, `website-blueprint.md`), artifact authorization, error handling, and document-specific actions were preserved. No new extraction job or credit consumption was introduced.

## 14. Markdown security considerations

- Raw HTML remains inert text: no `dangerouslySetInnerHTML`, no `rehype-raw`, no HTML parser, no `<script>`, `<img>`, `<svg>`, `<iframe>`, `<form>` creation. Existing security tests still pass and assert tag-like input stays text.
- Links pass through `safeHttpUrl`, accepting only absolute `http:`/`https:` URLs; rendered links use `target="_blank"` and `rel="noreferrer noopener"`. Unsafe schemes (`javascript:`, `data:`) and relative links render as plain label text.
- Images are not rendered from Markdown, so no uncontrolled external resource loading is introduced.
- Task-list checkboxes are disabled/read-only and cannot submit forms.
- Code blocks are displayed as text only; nothing in a document is executed.
- Artifact ownership/authorization handlers were not modified; no private storage URL is rendered.
- HTML preview isolation from FIX-06 (`sandbox=""`, `referrerPolicy="no-referrer"`, sanitized `preview_html`, owner-scoped endpoints) is untouched.

## 15. DESIGN.md integration

- DESIGN.md remains the default tab (`ResultTabs`, existing test) and rendered view remains the default inside `DocumentSurface`.
- Rendered/Source icon-only controls, Copy DESIGN.md, Download DESIGN.md, and `Use with AI agent` remain in one toolbar; the agent dialog consumes the complete `designMd` as before.
- Design Tokens tab, normalized `DesignTokenModel`, `resolveDesignModel`, enrichment notice, `Retry AI analysis`, and fallback document behavior are unchanged. Measurement Notes section was not removed; token measurement pipeline and AI prompts/validation were not modified.
- No DESIGN.md generator, synthesis prompt, stored content, or fallback text was modified.

## 16. Website Blueprint integration

- `CrawlBlueprintView` already rendered through `DocumentSurface`; it now inherits corrected typography, padding, tables, complete source rows and lazy source mounting.
- Sitemap and Pages tabs, crawl summary, graph/canvas, page drawer, crawl metadata, export actions and on-demand `loadCrawlExportPages` fetch behavior are preserved.
- Added focused test assertions that Blueprint rendered view is present, switching to Markdown source shows `# Website Blueprint` through the shared source view, and switching back restores the rendered view.
- Blueprint generation (`buildWebsiteBlueprint`), crawl discovery, page extraction and graph logic were not modified.

## 17. HTML source compatibility

- HTML result (`HtmlResultView` / `HtmlSourcePanel` / `useHtmlPreview`) was not modified. It continues to use `html-source.ts` with its own bounded preview constants and `.html-source-panel*` CSS, so FIX-06 behavior, Refresh, export semantics and isolated preview engine are preserved.
- `html-result-view.test.tsx` (11 tests) and `result-boundary.test.tsx` (5 tests) pass. No shared source utility was changed in a way that affects HTML source; Markdown source uses separate `markdown-source-*` files.

## 18. Removed obsolete code

- Removed the old two-column source markup (`.md-source__numbers` + `.md-source__code` sibling blocks) and replaced with one row per line.
- Removed default Markdown source truncation options/state (`maxLines`, `maxChars`, `truncatedLines`, `truncatedChars`, `shownLines`, `totalBytes` from the Markdown source model) and the truncation notice UI/copy key `designResult.sourceTruncationNotice`.
- Removed now-unused copy keys `designResult.viewModeLabel` and `designResult.sourceLanguage` (shared `documentViewer` keys replace them).
- Removed the `920px` centered column rule and old desktop `40px/32px` padding rule from `document-surface` styling; moved surface rules out of `markdown-document.css` into `document-surface.css` and added `markdown-source.css` so no file exceeds the 400-line ceiling.
- No duplicate Markdown/source viewer components existed to delete; `DocumentSurface` was already the single shared viewer and remains the only caller path for both DESIGN.md and Blueprint.
- No backup/temporary/debug files were created in tracked source. Scratch upstream clones remain outside the repository only.

## 19. Modified files and their purposes

| File | Lines | Purpose |
| --- | --- | --- |
| `src/features/scrape/components/shared/markdown-document-parse.ts` | 248 | New pure parser: H1–H6, paragraphs, blockquotes, fences, nested/task lists, aligned tables, rules, atomic-cell heuristic. |
| `src/features/scrape/components/shared/markdown-document-view.tsx` | 307 | Safe renderer using parser; actual heading levels, nested/task lists, aligned tables with nowrap atomic cells, code copy, existing security behavior. |
| `src/features/scrape/components/shared/markdown-source-highlight.ts` | 174 | Complete Markdown source tokenizer (no truncation) + plain-text fallback builder. |
| `src/features/scrape/components/shared/markdown-source-view.tsx` | 61 | Per-line read-only source rows with sticky gutter, lazy-mount friendly, fallback handling. |
| `src/features/scrape/components/shared/document-surface.tsx` | 272 | Shared viewer: lazy source mount, render error boundary, empty-document state, shared copy/download behavior, toolbar unchanged in layout. |
| `src/features/scrape/components/shared/document-surface.test.tsx` | 79 | Focused tests: lazy source mount, 4,100-line complete source/copy/download, empty document state. |
| `src/features/scrape/components/shared/markdown-document-view.test.tsx` | — | Updated heading expectations; added nested/task list and table alignment/nowrap assertions; retained security tests. |
| `src/features/scrape/components/shared/markdown-source-highlight.test.ts` | — | Complete multi-thousand-line, CRLF/LF/tabs/unicode/long-line/trailing-newline and fallback tests; removed truncation-bound assertions. |
| `src/features/scrape/components/results/crawl/crawl-result-view.test.tsx` | — | Added Blueprint shared viewer rendered/source switch assertions. |
| `src/config/copy.ts` | — | Added shared `documentViewer` copy keys; removed obsolete DESIGN.md source truncation/view-mode/language keys. |
| `src/styles/markdown-document.css` | 257 | New typography hierarchy, nested/task lists, table alignment/wrap/scroll, code containment, removed centered column. |
| `src/styles/document-surface.css` | 145 | Extracted shared document surface/toolbar/responsive styles with corrected padding and no 920px cap. |
| `src/styles/markdown-source.css` | 101 | New read-only source viewer styles: single scroll container, per-line flex rows, sticky gutter, restrained token colors. |
| `src/styles/design-result.css` | — | Added `grid-template-columns: minmax(0, 1fr)` to `.design-result`. |
| `src/styles/crawl-result.css` | — | Added `minmax(0, 1fr)` to `.crawl-result` and `.crawl-blueprint`. |
| `src/styles/globals.css` | — | Imports `document-surface.css` and `markdown-source.css`. |
| `docs/FIX-07-shared-document-viewer.md` | — | This completion report. |

## 20. Acceptance criteria matrix

Legend: PASS = implemented and verified by source/tests/static checks; NOT VERIFIED = requires manual visual/interactive browser verification not performed; PARTIAL = partially verified.

### Shared architecture
| Criterion | Status | Evidence |
| --- | --- | --- |
| Actual DESIGN.md rendering path identified | PASS | Section 3; `DesignResultView` → `DocumentSurface`. |
| Actual Blueprint rendering path identified | PASS | Section 3; `CrawlBlueprintView` → `DocumentSurface`. |
| Both documents use corrected shared viewer | PASS | Same `DocumentSurface`, `MarkdownDocumentView`, `MarkdownSourceView`; DESIGN and Blueprint tests pass. |
| Document-specific actions remain supported | PASS | `Use with AI agent` DESIGN test; Blueprint copy/download test; toolbar action slot preserved. |
| Obsolete duplicate rendering code removed | PASS | Old source column markup/truncation/copy keys/920px rule removed; no duplicate viewer components found via search. |

### Rendered document
| Criterion | Status | Evidence |
| --- | --- | --- |
| Excessive nested horizontal margins corrected | PASS (implementation; live visual NOT VERIFIED) | Removed `.document-surface__column` `max-width: 920px; margin-inline: auto`; padding 20/16, 24, 32; paragraph measure retained only at 72ch. |
| Document content uses available workspace appropriately | PASS (implementation; live visual NOT VERIFIED) | Full-width column; tables/code wrappers full width; grids `minmax(0, 1fr)`. |
| Typography hierarchy consistent | PASS | H1–H6 CSS + test assertions; body 14px/1.7; heading scale 30/23/19/16/14/13. |
| Paragraph spacing readable | PASS | Consistent 12px top margins and heading-adjacent spacing. |
| Lists and nested lists render correctly | PASS | `markdown-document-view.test.tsx` nested `ul > li ul > li ol > li` assertion. |
| Inline code renders correctly | PASS | Existing/updated renderer test; CSS background/mono/overflow handling. |
| Fenced code blocks render correctly | PASS | Existing copy-code test; `pre` horizontal scroll/whitespace CSS; plain monospace (no syntax coloring, see limitations). |
| Tables render correctly | PASS | Alignment and nowrap class test; wrapper scroll CSS. |
| Short status values do not wrap unnecessarily | PASS (implementation; live visual NOT VERIFIED) | `isAtomicTableCell` + `.markdown-document__cell--nowrap`; test on `completed`, `42`. |
| Wide technical content does not expand workspace | PASS (implementation; live visual NOT VERIFIED) | Table/pre/source `overflow-x: auto; max-width: 100%`; parent grids `minmax(0, 1fr)`; `.document-surface` overflow hidden. |

### Source viewer
| Criterion | Status | Evidence |
| --- | --- | --- |
| Root cause of line number defect identified | PASS | Section 5; missing `.md-source` CSS after `2949e7b` + block-flow sibling divs. |
| Each line number aligns with its source line | PASS (implementation; live visual NOT VERIFIED) | One `.md-source__line` row contains number + text; 4,101-row test checks row numbers/text; fixed 21px line height. |
| Blank lines are numbered correctly | PASS | Tokenizer/test blank line at row 8; source view renders `\u00a0` row with number; trailing newline test row 4,101. |
| Source is read-only | PASS | No contenteditable/input; text only; sticky numbers `aria-hidden`, `user-select: none`. |
| Syntax highlighting works or falls back safely | PASS | Token classes in CSS; `buildPlainMarkdownSourceView` fallback test; render boundary. |
| Long lines remain contained | PASS (implementation; live visual NOT VERIFIED) | `.md-source__scroll` single `overflow-x: auto` container; `.md-source__text` `white-space: pre`. |
| Large documents remain accessible | PASS | 4,050-line tokenizer test + 4,100-line component test; no truncation. |
| Source content is not silently truncated | PASS | Complete line rows by default; no limits/notice in Markdown source path. |
| Copy excludes line numbers and presentation markup | PASS | `DocumentSurface` copies `markdown` prop; exact-string assertions. |
| Download preserves complete original artifact | PASS | `downloadTextFile(filename, markdown, ...)`; Blob content assertions. |

### DESIGN.md integration
| Criterion | Status | Evidence |
| --- | --- | --- |
| DESIGN.md remains default document view | PASS | `design-result-view.test.tsx` DESIGN.md tab selected by default. |
| Rendered and Source controls work | PASS | Design test clicks source, finds shared source view; rendered default test. |
| Design Tokens remains available | PASS | Existing Design tokens test passes. |
| Existing AI analysis actions preserved | PASS | Retry AI analysis test passes; Use with AI agent test passes. |
| Existing document export actions preserved | PASS | Copy/Download DESIGN.md test passes with exact content. |
| Generated document content unchanged | PASS | No generator/prompt/token pipeline edits; only viewer/parser/CSS changed. |

### Blueprint integration
| Criterion | Status | Evidence |
| --- | --- | --- |
| Blueprint uses shared document viewer | PASS | `CrawlBlueprintView` imports `DocumentSurface`; rendered/source test. |
| Rendered and Source controls work | PASS | Added assertions in `crawl-result-view.test.tsx`. |
| Blueprint tables use consistent styling | PASS | Same `MarkdownDocumentView` table renderer/CSS; `completed`/`failed`/`skipped` nowrap via atomic heuristic. |
| Existing Sitemap functionality preserved | PASS | Crawl result test suite (14 tests) passes. |
| Existing Pages functionality preserved | PASS | Same crawl result test suite passes; no crawl files changed. |
| Blueprint export remains functional | PASS | Blueprint copy/download test asserts Blob equals copied Markdown. |

### Security and responsiveness
| Criterion | Status | Evidence |
| --- | --- | --- |
| Untrusted Markdown rendered safely | PASS | Existing raw HTML/script tests pass; no HTML injection path. |
| Unsafe links and raw HTML restricted | PASS | `safeHttpUrl` http(s) only test; `javascript:`/`data:`/relative labels rendered without links. |
| Artifact authorization remains intact | PASS | No artifact/read/preview handler changes. |
| Expanded sidebar layout supported | NOT VERIFIED | Fluid `minmax(0, 1fr)`/`min-width: 0` layout; no live browser measurement. |
| Collapsed sidebar layout supported | NOT VERIFIED | Same; no live browser measurement. |
| Mobile document layout remains usable | NOT VERIFIED | Responsive CSS 16px mobile padding + toolbar wrap + contained scroll; no live browser check. |
| Workspace-level horizontal overflow not introduced | NOT VERIFIED | CSS containment implemented; no browser `scrollWidth` measurement. |
| FIX-06 HTML behavior preserved | PASS | HTML result 11 tests + result boundary 5 tests pass; HTML files untouched. |

## 21. Verification commands and actual results

| Check | Result | Actual evidence |
| --- | --- | --- |
| `bun run typecheck` | PASS | Exit 0, `tsc --noEmit`. |
| `bunx --no-install biome check <16 touched files>` | PASS | Checked 16 files, 0 errors, 0 warnings. |
| `bunx --no-install vitest run src/features/scrape/components/shared/markdown-source-highlight.test.ts src/features/scrape/components/shared/markdown-document-view.test.tsx src/features/scrape/components/shared/document-surface.test.tsx src/features/scrape/components/results/design/design-result-view.test.tsx src/features/scrape/components/results/crawl/crawl-result-view.test.tsx src/features/scrape/components/results/html/html-result-view.test.tsx src/features/scrape/components/detail/result-boundary.test.tsx` | PASS | 7 files, 52 tests passed. |
| `bunx --no-install vitest run ...` (earlier 5-file document suite) | PASS | 5 files, 36 tests passed. |
| `bun run build` | PASS | `vite build` client + SSR server completed (~1.8s). |
| `bun run knip` (filtered for touched document files) | PASS | No findings for `markdown-document*`, `markdown-source*`, `document-surface*`, `copy.ts`, `crawl-blueprint`, `design-result`. Repo-wide pre-existing knip findings outside scope remain untouched. |
| `git diff --check` | PASS | No whitespace errors; CRLF line-ending notices only. |
| Large-document tokenization measurement | PASS | `buildMarkdownSourceView` on 4,050 lines / 210,412 chars: 4.41 ms, 4,050 rows (Windows 11, `bunx --no-install tsx`). |
| Live browser visual/interactive QA | NOT VERIFIED | Not performed per phase rules and `AGENTS.md` (no automated screenshot Browser QA). |
| Full repository test suite | NOT RUN | Focused affected suites run; pre-existing baseline failure in `html/handler-failures.integration.test.ts` remains from earlier phases and was not touched. |

## 22. Remaining manual verification

- Open a completed DESIGN.md result and a completed Crawl Blueprint in a real browser and visually confirm:
  - Rendered document uses the workspace width with no excessive side margins at expanded/collapsed sidebar, narrow desktop, tablet and mobile widths.
  - H1–H6 hierarchy, paragraph spacing, nested lists, task checkboxes, inline code, fenced code blocks and tables look correct.
  - Blueprint table statuses (`completed`, `failed`, `skipped`, `queued`) stay on one line while URLs/descriptions wrap or scroll inside the table region.
  - Source view shows line numbers beside each source line (not before), blank lines retain numbering, long lines scroll inside the source panel, and the end of a large document is reachable.
  - Sidebar toggle/viewport resize does not reset Rendered/Source selection or refetch artifacts.
  - Clipboard Copy and Download produce complete original content in a real browser.
- Visual verification of focus rings/tooltips/toolbar alignment at all breakpoints remains manual.

## 23. Known limitations and blockers

- **Fenced code blocks in rendered Markdown** use monospace typography without token color highlighting; no reliable existing fenced-code highlighter was present and Shiki/CodeMirror were intentionally not installed. Markdown source view does provide restrained token highlighting.
- **Production stored artifacts** were not opened directly (no production DB/storage access); investigation used the actual deterministic generators (`renderDesignMd`, `buildWebsiteBlueprint`), fixtures, source code, and commit history. The defects are proven presentation-layer issues independent of artifact content, and no artifact was modified.
- **Blueprint is generated in memory** per existing contract (not a persisted artifact); Copy/Download use that complete generated string, as before.
- **No live browser QA** was performed; all visual/responsive criteria requiring measurement are reported NOT VERIFIED.
- **Full suite / repo-wide lint** were not re-run; pre-existing unrelated baseline issues documented in FIX-05/06 remain outside scope.
- No blockers for the non-browser implementation scope.

## 24. Commit hashes

- `b8f9f7e` — `fix(document): repair shared Markdown viewer and source rendering` (implementation, tests, styles).
- This report is delivered in its own `docs(fix-07)` commit on `main` immediately after `b8f9f7e`.
- No push, no deploy, and FIX-08 was not started.

## 25. Handoff instructions for FIX-08

- Preserve `DocumentSurface` as the single shared document viewer for DESIGN.md and Blueprint. If FIX-08 adds longer/comprehensive DESIGN.md output, it flows through the existing `detail.document.designMd` string with no viewer content rewrite.
- Keep the parser/view split (`markdown-document-parse.ts` / `markdown-document-view.tsx`) and the 400-line ceiling; extend parsing only if FIX-08 documents require new Markdown constructs (e.g. footnotes/autolinks) with focused tests and security review.
- Do not reintroduce source truncation defaults; if a presentation limit ever becomes necessary, keep Copy/Download on the complete original artifact and make any limit transparent.
- Preserve `safeHttpUrl`, inert raw HTML behavior, disabled task checkboxes, no external image loading, and owner-scoped artifact routes.
- DESIGN.md synthesis quality, prompts, evidence validation, token normalization, and Measurement Notes removal belong to FIX-08 and were intentionally untouched here.
- Manual browser verification listed in Section 22 should be completed when visual QA is authorized.

## Explicit answers

- **Why were line numbers rendered before the source content?** `.md-source__numbers` and `.md-source__code` were sibling block `<div>`s inside `.md-source__rows`, and all `.md-source*` CSS had been deleted in commit `2949e7b` without migration, so default block flow stacked the entire numbers column before the source column.
- **Was the original Markdown artifact corrupted or was this a viewer defect?** Viewer defect. The source string was untouched; line numbers were generated separately and the same content renders correctly once the row layout/CSS is restored.
- **Why did DESIGN.md and Blueprint have excessive horizontal margins?** Both shared `.document-surface__column { max-width: 920px; margin-inline: auto; padding: 40px 32px; }` nested inside the already-constrained workspace, compounded by `72ch` limits on all body text; the centered 920px cap was removed and padding reduced while keeping paragraph measure and full-width technical content.
- **Do both documents now use the same viewer?** Yes — `DesignResultView` and `CrawlBlueprintView` both render `DocumentSurface` → `MarkdownDocumentView` / `MarkdownSourceView`.
- **Which upstream implementation patterns were adopted?** React Markdown's safe-by-default raw-HTML-as-text and URL allowlisting (existing stricter pattern confirmed); GFM table alignment/task-list/nested-list semantics; CodeMirror's conceptual gutter-beside-lines/one-scroll-owner layout. Shiki, CodeMirror, react-markdown/remark-gfm packages and TanStack Virtual were not installed.
- **Can documents containing thousands of lines be viewed reliably?** Yes — complete 4,050-line tokenization measured ~4.4 ms and the component test renders 4,101 rows; no truncation; source view mounts lazily and is memoized.
- **Is any source preview limit still present?** No Markdown source preview limit remains. HTML source intentionally keeps its existing bounded preview constants for FIX-06 compatibility.
- **Are Copy and Download guaranteed to use the complete original artifact by the implementation?** Yes — both read the original `markdown` prop directly, not rendered/tokenized/truncated state; tests assert exact strings and Blob contents.
- **Were any original document contents modified?** No — no generator, prompt, stored artifact, or fallback content was changed; only presentation/parser/CSS/tests were modified.
- **Are existing Markdown security protections preserved?** Yes — raw HTML stays text, only http(s) links render with `noopener noreferrer`, images are not loaded, checkboxes are disabled, no code executes, artifact authorization untouched, FIX-06 HTML isolation untouched.
- **Is the document viewer ready for the longer and more comprehensive DESIGN.md artifacts expected from FIX-08?** Yes for non-browser implementation scope: complete source access, shared typography/table layout, responsive containment and measured large-document performance are in place; visual verification in a real browser remains manual.
