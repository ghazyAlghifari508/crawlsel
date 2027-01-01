# TPL-03 — DESIGN.md Parsing & Design Intelligence

Dikerjakan 2027-01-01 pada repository, PostgreSQL lokal, dan filesystem artifact store lokal. Tidak ada push otomatis, tidak ada deploy, tidak ada Browser QA aplikasi, dan tidak ada panggilan ke layanan AI atau R2 production.

## 1. Executive summary

TPL-03 mengimplementasikan pipeline ingestion, validasi input, parsing AST Markdown deterministik, pengenalan section semantik tergeneralisasi, ekstraksi dan normalisasi design intelligence, parsing CSS/Tailwind `@theme` (CSSTree), parsing token JSON (DTCG-style), resolusi referensi token terbatas, deteksi konflik, adapter model kanonik FIX-12/13, kontrak review administratif untuk TPL-06, proyeksi presentasi publik untuk TPL-04, serta registrasi validator publikasi `PUBLICATION_VALIDATORS.design_md`.

Dokumen Markdown asli disimpan utuh byte-demi-byte di artifact `design_md` dengan hash SHA-256 sebagai sumber otoritatif. Data terstruktur disimpan terpisah pada artifact `design_data` (`schemaVersion: 2`, tetap backward-compatible dengan `schemaVersion: 1`) bersama metadata parsing internal, konflik, asosiasi sumber, dan review admin. Response `TemplateDetail` publik menghapus seluruh diagnostik internal, asosiasi sumber internal, dan metadata review admin, serta mengembalikan `presentation: TemplateDesignPresentation | null` yang siap dipakai TPL-04 tanpa parsing Markdown ulang.

## 2. Final phase status

**COMPLETE untuk scope TPL-03** dengan batas jujur yang tercatat di bagian 32 (tidak mengklaim kompatibilitas universal dengan setiap kemungkinan format Markdown, dan adapter R2 live belum diuji untuk artifact template).

- `PUBLICATION_VALIDATORS.design_md` kini **terdaftar dan aktif** (memvalidasi input Markdown, schema v2, kesegaran hash SHA-256 sumber, status validasi parse, konflik belum terselesaikan, dan referensi sirkular).
- `PUBLICATION_VALIDATORS.html` tetap **belum terdaftar** (fail closed `VALIDATOR_UNAVAILABLE` sampai TPL-05).
- Jalur upload admin aktual (`POST /api/admin/templates/$templateId/artifacts?kind=design_md`) kini langsung menjalankan `ingestDesignMarkdown`.

## 3. Initial repository state

| Item | Nilai |
| --- | --- |
| Branch / HEAD awal | `main` / `a48d5c0` (`docs(design): report FIX-13 quality evaluation and template handoff`), sinkron dengan `origin/main` |
| Perubahan user yang sudah ada | `docs/prompts/p1.md` dan `docs/prompts/p5.md` (tidak disentuh, tidak di-commit) |
| Package manager | Bun (`bun.lock`) |
| Dependency relevan awal | `colorjs.io@0.7.1`, `css-tree@3.2.1`, `@types/css-tree@^3.2.0`, `zod@4.6.7`, `drizzle-orm@0.45.4`, `tailwindcss@4.3.5`, `vitest@5.1.2`, `@biomejs/biome@2.6.11` |
| Dependency baru ditambahkan | `unified@11.0.6`, `remark-parse@11.0.0`, `remark-gfm@4.0.1`, `remark-frontmatter@5.0.0`, `unist-util-visit@5.2.0`, `@types/mdast@4.0.4` (dev) |
| Migration database baru | Tidak ada (memakai `template_artifacts` `design_md` dan `design_data` yang sudah ada) |

## 4. Previous phase prerequisite verification

Seluruh lima laporan prasyarat diperiksa terhadap source code aktual:

- **TPL-01 (`docs/TPL-01-templates-architecture-and-authorization.md`)**: `src/db/schema/templates.ts`, `services/artifacts.ts`, `services/artifact-rules.ts`, `services/publication.ts`, `services/access.ts`, `services/detail.ts`, `services/admin-http.ts`, dan `types/design-data.ts` diverifikasi ada. `PUBLICATION_VALIDATORS` sebelumnya kosong (fail closed).
- **TPL-02 (`docs/TPL-02-public-navigation-and-templates-catalog.md`)**: katalog publik, proyeksi eksplisit tanpa source/design data, serta route entry `/templates/$slug` diverifikasi ada dan tidak diubah.
- **FIX-11 (`docs/FIX-11-design-pipeline-root-cause-audit.md`)**: dikonfirmasi sebagai dasar pemisahan bukti mentah, model semantik, dan presentasi publik.
- **FIX-12 (`docs/FIX-12-semantic-visual-design-intelligence.md`)**: `src/features/scrape/types/design-language.ts` (`designLanguageSchema` v1) dan utilitas `color-parse.ts` (`normalizeColor`), `normalize-typography.ts` (`primaryFontFamily`, `parsePx`), `radius-geometry.ts` (`radiusShape`) diverifikasi dan dipakai ulang langsung.
- **FIX-13 (`docs/FIX-13-implementation-ready-design-md.md`)**: `src/features/scrape/utils/design/implementation-tokens.ts` (`buildDocumentTokenRegistries`, `semanticColorRole`, `typeRole`, `clampedShapeRadius`, `slug`) dan 4 dokumen evaluasi di `docs/evaluations/fix-13/` diverifikasi ada.

## 5. Actual parsing architecture

```text
Raw DESIGN.md bytes (original, unmodified)
  -> validateMarkdownInput (content-type, size <= 1 MB, UTF-8 fatal, BOM, binary/NUL, line cap, SHA-256)
  -> parseMarkdownAst (unified + remark-parse + remark-gfm + remark-frontmatter + bounded traversal)
  -> classifySections (normalized headings + ancestor level>=3 context + content signals)
  -> parseCssBlocks (css-tree AST, :root / scoped / Tailwind @theme, unsafe CSS filter)
  -> parseJsonTokenBlocks (strict JSON, DTCG $value/$type/$ref + composites, prototype-pollution guard)
  -> resolveTokenReferences (CSS var() + fallback, DTCG {a.b}, JSON Pointer #/a/b, cycle/depth/conflict checks)
  -> extractColors / extractTypography / extractFoundations / extractComponents / extractGuidance
  -> detectConflicts (same-scope CSS, same-path JSON, same-tokenName colors; keeps distinct roles/variants)
  -> templateDesignDataV2Schema.parse (strict Zod validation)
  -> mergeReviewOnReprocess (preserves admin overrides; marks changed/missing targets needs_review)
  -> Private R2/FS persistence: `design_md` (original bytes) + `design_data` (v2 JSON)
       |
       +-> Public `TemplateDetail`: sanitized `designData` + `presentation: TemplateDesignPresentation`
       +-> Admin `getAdminDesignReview`: conflicts, warnings, unresolved/circular refs, sourceAssociations
```

Untuk dokumen hasil ekstraksi Crawlsel yang sudah memiliki `DesignLanguage` v1 tervalidasi, `ingestDesignMarkdown` menerima `canonicalLanguage` dan langsung memanggil `adaptCanonicalDesignLanguage` tanpa reparsing Markdown, tanpa AI, dan tanpa browser.

## 6. Markdown parsing implementation

- `src/features/templates/services/design-parser/validate-input.ts`: `validateMarkdownInput`, `MarkdownInputError`. Menolak file kosong/whitespace, >1 MB, >30.000 baris, content-type non-Markdown, UTF-16/UTF-32 BOM, signature biner (PNG/JPEG/GIF/PDF/ZIP/ELF/PE/WOFF/WOFF2), NUL byte, rasio control byte >5%, dan urutan UTF-8 tidak valid. Menghitung `sha256` dari byte asli.
- `src/features/templates/services/design-parser/ast-text.ts`: `phrasingText`, `nodePlainText`, `extractInlineCodes`, `parseFrontmatterHints`, `inspectTreeBounds` (iteratif dengan stack eksplisit, batas 25.000 node dan depth 32).
- `src/features/templates/services/design-parser/markdown-ast.ts`: `parseMarkdownAst`. Menggunakan `unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ["yaml", "toml"])`. Mempertahankan hierarki heading (level 1–6), paragraf, list terurut/tak terurut/bersarang (depth ≤8), tabel GFM, inline code, code block berpagar, blockquote, link (divalidasi `safeHttpUrl`), gambar (tanpa fetch), frontmatter mentah (tidak dieksekusi sebagai konfigurasi), dan menghitung/melewati node HTML mentah (`hadHtmlNodes`).

## 7. Semantic section recognition

`src/features/templates/services/design-parser/section-classifier.ts` (`classifySections`):

- Mencocokkan heading ternormalisasi (`normalizeHeading`) terhadap pola semantik multi-sinonim untuk: `overview`, `colors`, `typography`, `spacing`, `shapes`, `surfaces`, `layout`, `components`, `iconography`, `imagery`, `motion`, `responsive`, `guidelines`, `implementation`, `tokens`.
- Menggunakan sinyal konten dari struktur tabel, deklarasi CSS/`@theme`, JSON `$value`, dan pola list Do/Don't.
- Mewarisi kategori parent hanya untuk sub-section (`level >= 3`) sehingga judul H1 yang memuat kata umum (mis. "Color") tidak mencemari section H2 yang tidak terkait.
- Section yang tidak dikenali tetap berstatus `unclassified` dan dicatat pada `parsing.coverage.unclassifiedSections` tanpa dipaksa masuk kategori palsu.

## 8. Color extraction and normalization

`src/features/templates/services/design-parser/extract-colors.ts` (`extractColors`) & `table-utils.ts` (`parseDesignColor`, `extractEmbeddedColors`):

- Mengambil warna dari tabel Markdown (berbagai susunan kolom), list, paragraf pada section warna, deklarasi CSS custom property/`@theme`/warna, dan token JSON.
- Memakai ulang `normalizeColor` dari `src/features/scrape/utils/design/color-parse.ts` (Color.js + CSSTree lexer) untuk format hex, RGB/RGBA, HSL/HSLA, HWB, Lab, LCH, OKLab, OKLCH, dan `color(...)`.
- Menyimpan `authoredValue`, `normalizedValue`, `colorSpace`, `alpha`, `hasAlpha`, `inSrgbGamut`, serta `previewLimited` (`true` untuk warna wide-gamut di luar sRGB atau referensi belum teresolusi; tidak ada clipping opaque diam-diam).
- Mencegah penggabungan peran semantik berbeda yang kebetulan berbagi satu nilai warna.
- Menolak string hex non-warna (mis. `issue #123456`, `commit #abcdef`, `tag #00ff00`) di luar konteks warna.
- Mengelompokkan ke `colors.groups` hanya ketika label grup memang ada/terdukung.

## 9. Typography extraction

`src/features/templates/services/design-parser/extract-typography.ts` (`extractTypography`):

- Memisahkan `typography.fonts` (`id`, `family`, `authoredStack`, `category`, `weights`, `fallbacks`, `usage`) dari `typography.scale` (`id`, `name`, `role`, `fontFamily`, `fontFamilyRef`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, `fontStyle`, `textTransform`, `fontFeatureSettings`, `usage`).
- Mendukung tabel dengan kolom tunggal maupun kolom pasangan (`Size / Line height`, `Weight / Style`, `Tracking / Transform`), list/prose pada section tipografi, deklarasi CSS `--font-*`/`font-family`, dan token komposit JSON `typography`.
- Mempertahankan satuan asli (`rem`, `em`, `px`, `pt`, dll.), tidak mengunduh font, tidak mengklaim font terpasang/termuat, dan tidak menyimpulkan lisensi font.

## 10. Spacing and shape extraction

`src/features/templates/services/design-parser/extract-foundations.ts` (`extractFoundations`) & `extract-foundation-tokens.ts` (`appendFoundationCodeTokens`, `classifyRadiusShape`):

- **Spacing**: memisahkan `spacing.scale` (token skala yang dapat dipakai ulang / custom properties) dari `spacing.componentProperties` (padding/gap/margin spesifik komponen atau selector CSS ter-scope). `baseUnit` hanya dicatat jika tertulis eksplisit (`Base unit 4px`). Tidak memaksa sistem grid 4/8 tetap.
- **Shapes & Borders**: mengekstrak `shapes.radii` dan `shapes.borders` (`width`, `style`, `color`, `authoredValue`, `componentScope`). Memakai ulang `radiusShape` dari `src/features/scrape/utils/design/radius-geometry.ts` saat dimensi (`WxH`) tersedia eksplisit pada baris tabel.

## 11. Surface and elevation extraction

Masih di `extract-foundations.ts` dan `extract-foundation-tokens.ts`:

- `surfaces.surfaces`: mengekstrak peran `canvas`, `surface`, `nested`, `elevated`, `overlay`, `boundary` dari tabel surface.
- `surfaces.elevation`: menyimpan nilai CSS `box-shadow` komposit secara utuh (multi-layer shadow tidak dipecah menjadi token terpisah), baik dari tabel, CSS, maupun token komposit JSON `shadow`. Nilai `none` dilewati.

## 12. Layout information extraction

Masih di `extract-foundations.ts` dan `extract-foundation-tokens.ts`:

- Mengekstrak `layout[]` dengan jenis `container`, `grid`, `alignment`, `rhythm`, `navigation`, `rule`.
- Membedakan `scope: "reusable"` dari `scope: "example"` (contoh spesifik halaman seperti homepage/landing page/demo) agar lebar satu halaman tidak diperlakukan sebagai token global.

## 13. Component specification extraction

`src/features/templates/services/design-parser/extract-components.ts` (`extractComponents`):

- Mengenali komponen dari heading khusus di dalam section `components` (melewati heading payung `## Components`).
- Memetakan properti ke bucket terstruktur: `containerProperties`, `internalLayout`, `dimensions`, `typography`, `colors`, `spacing`, `borders`, `radius`, `shadows`, `iconTreatment`, `mediaTreatment`.
- Menyimpan `examples[]` (potongan kode HTML/CSS/dll.) mentah sebagai string tidak tepercaya tanpa eksekusi.

## 14. Variant and anatomy representation

Masih di `extract-components.ts`:

- `anatomy[]` menyimpan bagian `container`, `label`, `leading-content`, `trailing-content`, `icon`, `media`, `supporting-text`, `nested-surface`, `separator`, `heading`, `control` dengan relasi `parent` ke ID bagian induk.
- `variants[]` menempelkan sub-section `Variants`/`Sizes`/level≥4 ke komponen induk dengan klasifikasi `base`, `variant`, `size`, `state`, `context` serta `overrides` terpisah.
- `states[]` menangkap tabel state/interaksi (`hover`, `disabled`, dll.) tanpa mengarang state yang tidak tertulis.

## 15. Motion and responsive information

`src/features/templates/services/design-parser/extract-guidance.ts` (`extractGuidance`):

- `motion`: token dari tabel section motion (`isRecommendation: true`) dan deklarasi CSS motion (`isRecommendation: false`), mencakup `duration`, `easing`, `property`, `animation`, `transition`, serta `guidance[]`.
- `responsive`: `breakpoints[]` dari tabel breakpoint dan CSS `--breakpoint-*`, plus `guidance[]` terkategori (`container`, `grid`, `navigation`, `typography`, `spacing`, `component`, `general`, `isRecommendation: true`). Tidak mengarang breakpoint buatan.

## 16. Design guidelines extraction

Masih di `extract-guidance.ts` (`classifyGuidelineKind`, `extractGuidance`):

- Mengekstrak `guidelines[]` dengan klasifikasi `do`, `dont`, `note`, `principle`, `accessibility`, `constraint`.
- Prioritas klasifikasi memeriksa prefix eksplisit (`don't`, `do not`, `do:`) lalu sinyal aksesibilitas (`wcag`, `contrast`, `aria`, `keyboard`, `a11y`, `accessibility`, `reduced-motion`) sebelum kata umum (`ensure`/`prefer`/`always`).
- `artDirection`: mengekstrak `iconography[]`, `imagery[]`, dan `decorative[]` tanpa mengunduh gambar atau menebak lisensi.
- `implementationGuidance`: mengekstrak panduan AI/agent/design-to-code/CSS/Tailwind/framework-neutral; instruksi mirip prompt injection dicatat ke `parsing.warnings` dan tetap diperlakukan murni sebagai teks dokumen.

## 17. CSS token parsing

`src/features/templates/services/design-parser/css-tokens.ts` (`parseCssBlocks`):

- Menggunakan AST `css-tree` (`parse`, `walk`, `generate`) dengan posisi baris dan toleransi error lokal pada potongan CSS parsial.
- Mendukung `:root`, `html`, `:host`, selector ter-scope/komponen, serta Tailwind v4 `@theme` / `@theme static` / `@theme inline` / `@theme reference`.
- Membedakan `isCustomProperty` (`--*`) dari deklarasi properti biasa serta mengekstrak referensi `var(--name, fallback)` dari AST nilai.
- Mengabaikan `@import` (tidak pernah fetch stylesheet), memblokir nilai berbahaya (`expression()`, `behavior:`, `-moz-binding`, `javascript:`, `vbscript:`, `data:text/html`), dan mencatat `url(http...)` sebagai peringatan tanpa melakukan request keluar.
- Batas: 100 KB per blok CSS dan 1.000 deklarasi CSS total.

## 18. Token-reference resolution

`src/features/templates/services/design-parser/resolve-references.ts` (`resolveTokenReferences`):

- Mendukung sintaks CSS `var(--name)` / `var(--name, fallback)`, alias DTCG `{group.token}`, dan JSON Pointer lokal `#/group/token` (RFC 6901, opsional akhiran `/$value`).
- Mendeteksi secara eksplisit: `missing`, `circular` (dengan rantai `chain` lengkap), `conflict` (lebih dari satu definisi berbeda untuk nama target), `invalid` (skema eksternal atau segmen prototype-pollution), dan `max_depth` (>12 hop).
- Mempertahankan `authoredValue` asli; hasil resolusi disimpan terpisah pada `resolvedValue` dan `resolutionStatus`.

`src/features/templates/services/design-parser/json-tokens.ts` (`parseJsonTokenBlocks`):

- Hanya membaca blok `json` ketat (melewati `json5`/literal JS). Menolak kunci `__proto__`, `constructor`, `prototype` secara rekursif sebelum pemrosesan (mencegah prototype pollution).
- Mendukung token DTCG (`$value`, `$type` terwaris, `$description`, `$ref`), objek dimensi (`{ value, unit }`), objek warna (`{ colorSpace, components, alpha, hex }`), dan token komposit (`typography`, `shadow`, `border`, `transition`), sambil mengabaikan JSON arbitrer yang bukan token desain.

## 19. Conflict handling

- `src/features/templates/services/design-parser/conflicts.ts` (`detectConflicts`): mendeteksi konflik sejati pada deklarasi CSS (scope & nama sama), token JSON (path sama), warna (`tokenName` sama + `conflicting_reference`), `typography` (style name sama), `spacing`, `radius`, `border` (ter-scope `componentScope`), `shadow`, dan properti dasar komponen ganda (`component_property`), sambil tetap membiarkan peran semantik berbeda dengan nilai warna identik dan varian komponen berbeda (`Primary`/`Secondary`, `Small`/`Large`) tidak dianggap konflik.

## 20. Source preservation

- Artifact `design_md` di storage private selalu menyimpan byte asli tanpa rewrite dan tanpa penghapusan section yang tidak sesuai format Crawlsel.
- `design_data` v2 menyimpan `source: { sha256, byteLength, encoding: "utf-8", lineCount, sectionCount, hadFrontmatter?, hadHtmlNodes? }`.
- `getTemplateDetail` memeriksa `data.source.sha256 === source.sha256`; jika tidak cocok (sumber berubah), `designData` dan `presentation` dikembalikan `null` sehingga data lama tidak pernah diam-diam ditampilkan untuk sumber baru.
- `validateDesignMdTemplate` menolak publikasi dengan `DESIGN_DATA_STALE` jika hash `design_md` dan `design_data.source.sha256` berbeda.

## 21. Canonical design contract integration

`src/features/templates/services/design-canonical-adapter.ts` (`adaptCanonicalDesignLanguage`):

- Mengadaptasi `DesignLanguage` v1 FIX-12/13 langsung ke `TemplateDesignDataV2` dengan `provenance.origin = "extraction"` dan `parserVersion = "1.0.0+canonical"`.
- Memakai ulang `buildDocumentTokenRegistries`, `semanticColorRole`, `typeRole`, `clampedShapeRadius`, `normalizeColor`, dan `primaryFontFamily` sehingga nama token selaras dengan keluaran FIX-13 tanpa reparsing, tanpa AI, dan tanpa browser.
- Membedakan asal data secara eksplisit lewat `provenance.origin` (`authored` | `parsed` | `extraction`).

## 22. Administrative review contract

- Kontrak: `src/features/templates/types/design-review.ts` (`designReviewOverridesSchema`, `designAdminReviewSchema`, `AdminDesignReviewSummary`).
- Service terotorisasi admin (`src/features/templates/services/design-ingestion.ts` & `design-review-summary.ts`):
  - `getAdminDesignReview(deps, viewer, templateId)`
  - `saveTemplateDesignReview(deps, viewer, templateId, rawInput)` (menyimpan override + resolusi konflik dalam versi baru `design_data` tanpa menyentuh `design_md` atau nilai hasil parse asli)
  - `reprocessTemplateDesign(deps, viewer, templateId, options)`
  - `mergeReviewOnReprocess(previousReview, nextData)` (mempertahankan override lintas reprocessing/upgrade parser dan menandai override menjadi `needs_review` saat sumber berubah atau target hilang).
- UI admin penuh tidak diimplementasikan (scope TPL-06).

## 23. Artifact storage

- Menggunakan `template_artifacts` (`design_md`, `design_data`) dan `ArtifactStore` private (R2/FS) yang sudah ada tanpa migration database.
- Batas ukuran `design_md` tetap 1.000.000 bytes (1 MB).
- Batas ukuran `design_data` dinaikkan dari 512.000 bytes menjadi 2.000.000 bytes (2 MB) di `src/features/templates/services/artifact-rules.ts` untuk menyamai batas `scrape_documents.design_language` bagi design system komprehensif.
- Tidak ada storage key private atau lokasi R2 yang diekspos ke payload publik.

## 24. Reprocessing and idempotency

- `ingestDesignMarkdown` bersifat idempoten: jika `design_md` aktif memiliki `sha256` identik dan `design_data` v2 aktif cocok `source.sha256` serta `parserVersion` (dan `!forceReprocess`), artifact aktif yang ada dipakai ulang tanpa menulis versi duplikat.
- `ingestDesignMarkdown` menjalankan validasi & parsing sebelum menulis artifact apa pun, dan bila penulisan `design_data` gagal setelah `design_md` baru diaktifkan, `rollbackDesignMdActivation` (`design-artifact-io.ts`) mengembalikan baris `design_md` sebelumnya ke `active` di bawah `lockTemplate` sehingga pasangan artifact aktif tidak pernah tidak sinkron.
- `designReviewOverridesSchema` mencakup `overview`, `colorOverrides`, `typographyOverrides`, `componentOverrides`, `spacingOverrides`, `shapeOverrides`, `surfaceOverrides`, `elevationOverrides`, `conflictResolutions` (nilai pemenang konflik diterapkan pada proyeksi tanpa mengubah Markdown/parse asli), `resolvedConflictIds`, dan `hiddenSectionKeys`.
- `reprocessTemplateDesign` membaca ulang byte asli `design_md` tanpa mengubahnya, memproses ulang dengan versi parser terkini, dan menggabungkan override review yang masih berlaku.

## 25. Authorization and security

- Semua fungsi `ingestDesignMarkdown`, `reprocessTemplateDesign`, `getAdminDesignReview`, dan `saveTemplateDesignReview` memanggil `requireTemplateAdmin(viewer)` di dalam service (guest → 401 `AuthenticationError`, member → 403 `ForbiddenError`).
- `handleAdminUploadRequest` menolak parameter `path` pada `kind=design_md` dan mengarahkan upload langsung ke `ingestDesignMarkdown`.
- `toPublicDesignData` dan `projectTemplateDesignPresentation` menghapus `source`, `parsing` (termasuk `warnings`, `conflicts`, `unresolvedReferences`, `circularReferences`, `sourceAssociations`), serta `review` (termasuk `reviewedBy`, `notes`).
- Proteksi input tak tepercaya: tidak ada `eval`, tidak ada eksekusi HTML/JS/CSS, tidak ada fetch URL/font/gambar/stylesheet eksternal, proteksi prototype pollution (`__proto__`, `constructor`, `prototype`), sanitasi URL (`safeHttpUrl`), deteksi prompt injection sebagai peringatan teks.
- Terbukti tidak masuk bundle client (`dist/client` bersih dari `remark-*`, `design-parser`, `ingestDesignMarkdown`, `DESIGN_DATA_STALE`).

## 26. Performance and resource limits

| Batas | Nilai |
| --- | --- |
| `maxBytes` (`design_md`) | 1.000.000 bytes (1 MB) |
| `design_data` max bytes | 2.000.000 bytes (2 MB) |
| `maxLines` | 30.000 |
| `maxAstNodes` | 25.000 |
| `maxAstDepth` | 32 |
| `maxSections` | 200 |
| `maxTables` / `maxTableRows` | 200 / 2.000 |
| `maxCodeBlocks` | 200 |
| `maxCssBytesPerBlock` / `maxCssDeclarations` | 100.000 bytes / 1.000 |
| `maxJsonBytesPerBlock` / `maxJsonDepth` | 100.000 bytes / 12 |
| `maxTokens` / `maxColors` | 600 / 400 |
| `maxReferenceDepth` | 12 |
| `maxProcessingMs` | 5.000 ms (`createParseBudget` + `isWithinBudget` di `parse-design-md.ts`) |

Nol request AI, nol browser session, nol konsumsi kredit, dan nol queue baru.

## 27. Generalized evaluation results

Fixture orisinal terkontrol di `src/features/templates/tests/design-parser-fixtures.ts` dan `design-parser-edge-fixtures.ts` (tidak pernah di-seed ke katalog):

| Fixture / Sumber | Hasil verifikasi aktual |
| --- | --- |
| `FIXTURE_TABLE_ORIENTED` | `valid`; warna & grup, `Inter` + pasangan `2.25rem / 1.15`, `baseUnit: 4px`, component padding terpisah, radius `pill`, border, shadow komposit utuh, guideline `do`/`dont`/`accessibility` |
| `FIXTURE_PROSE_ORIENTED` | `valid`; `appearance: "light"`, philosophy, principles, warna dari list, `Newsreader` & `Source Sans 3`, layout `example` vs `reusable` |
| `FIXTURE_CSS_TOKEN_ORIENTED` | `@theme static` terpisah dari `:root`, `var(--palette-slate-50)` → `#f9fafb`, `.card-panel` spacing ter-scope, `--duration-fast`, `--breakpoint-tablet` |
| `FIXTURE_MIXED_CODE` | Token DTCG `{color.base.ink}` & `#/color/base/surface` teresolusi, komposit `typography`/`shadow`, JSON API arbitrer (`user.*`) diabaikan |
| `FIXTURE_PARTIAL_INCOMPLETE` | `valid`; komponen/motion tidak dikarang (`undefined`), `#123456` dan `#abcdef` tidak dianggap warna |
| `FIXTURE_MODERN_COLORS` | Hex, `rgba` alpha 0.16, `hsla`, `lab`, `lch`, `oklab`, `oklch`, `color(display-p3 1 0.2 0.1 / 0.6)` (`inSrgbGamut: false`, `previewLimited: true`), `#00ff00` ditolak |
| `FIXTURE_CONFLICTING_DEFS` | `partial`; 3 peran berbeda dengan `#1e293b` tetap utuh; konflik `--accent` & `:root --space-unit` terdeteksi tanpa penimpaan diam-diam |
| `FIXTURE_SEMANTIC_REFS` | `--alias-c` → `#10b981`, `--missing-ref` berstatus `missing`, siklus `--loop-a`/`--loop-b` terdeteksi, `--d14` berstatus `max_depth` |
| `FIXTURE_COMPOSITE_COMPONENTS` | Anatomi `container`/`leading-content`/`label` berelasi `parent`, varian `size`, state `hover`, iconography, artDirection, decorative, motion, responsive, agent guide, `unclassifiedSections` |
| `FIXTURE_UNSAFE_MALFORMED` | `hadFrontmatter`, `hadHtmlNodes`, peringatan HTML/`@import`/unsafe CSS/prototype pollution/prompt injection; `Object.prototype.polluted` tetap `false`; `status`/`isAdmin` frontmatter tidak masuk data |
| Determinisme | Parse ulang byte identik menghasilkan objek yang identik (`toEqual`) |
| 4 dokumen FIX-13 (`docs/evaluations/fix-13/*.DESIGN.md`) | Keempatnya (`editorial`, `dense`, `marketing`, `marketing-ai`) menghasilkan warna & tipografi >0, status bukan `failed`, nol referensi sirkular |

## 28. Upstream implementations studied

Seluruh revisi HEAD dan file sumber aktual diperiksa langsung melalui GitHub API / raw source dan `node_modules` lokal pada 2027-01-01:

| Repository | Revisi (Lisensi) | Path / fungsi yang diperiksa |
| --- | --- | --- |
| [remarkjs/remark](https://github.com/remarkjs/remark) | `8f5915285177d74d592d420eb8230675f7b63b35` (MIT) | `packages/remark-parse/lib/index.js` (`remarkParse` → `fromMarkdown`) |
| [syntax-tree/mdast](https://github.com/syntax-tree/mdast) | `c034ec9ddb8ca2ab16de90d668433624bdd92179` (MIT spec/docs) | `readme.md` (hierarki node Heading, Table, List, Code, InlineCode, Link, Image, Html, Blockquote) |
| [remarkjs/remark-gfm](https://github.com/remarkjs/remark-gfm) | `109972e8a773bf5dac1d6d2da0776557f36971aa` (MIT) | `lib/index.js` (`remarkGfm` registrasi `gfm`, `gfmFromMarkdown`) |
| [remarkjs/remark-frontmatter](https://github.com/remarkjs/remark-frontmatter) | `1125009e530386bc8c2ba497087f7f2a3ae99ddf` (MIT) | `lib/index.js` (`remarkFrontmatter` tanpa parsing YAML tepercaya) |
| [syntax-tree/unist-util-visit](https://github.com/syntax-tree/unist-util-visit) | `2792aa8277199768662990a471ef409e337cad1f` (MIT) | `lib/index.js` (tipe `Visitor`, `BuildVisitor`) |
| [csstree/csstree](https://github.com/csstree/csstree) | `f8980154f79110833bf56c391cd45fe5f9205752` (MIT); terpasang `3.2.1` | `lib/parser/create.js`, lokal `node_modules/css-tree/lib/parser/create.js` |
| [postcss/postcss](https://github.com/postcss/postcss) | `093d066c27b8a7affe407c69aed0d5fd77d83fcd` (MIT); transitif `8.5.35` | `lib/parser.js` (`Parser.atrule`) — dievaluasi dan **tidak** ditambahkan ke `dependencies` karena CSSTree sudah memadai |
| [color-js/color.js](https://github.com/color-js/color.js) | `f70892151238c0c3f34113b363ed088711ee6900` (MIT); terpasang `0.7.1` | Lokal `node_modules/colorjs.io/src/parse.js` (`parse` untuk `color()` & ruang warna modern) |
| [design-tokens/community-group](https://github.com/design-tokens/community-group) | `3fffac13bbd23ea9ee6b549448158edaee90cbc7` (W3C Software & Document) | `technical-reports/format/aliases.md`, `composite-types.md` (alias `{}`, `$ref`, composite tokens) |
| [style-dictionary/style-dictionary](https://github.com/style-dictionary/style-dictionary) | `539ed7f8f28d01fede11122966646a3d6011f1fe` (Apache-2.0) | `lib/utils/references/resolveReferences.js` (`resolveReferences`, `_resolveReferences` cycle stack) |
| [google-labs-code/stitch-skills](https://github.com/google-labs-code/stitch-skills) | `5f0a59a4b58fd4e1eac60b95447bfb8005412902` (Apache-2.0) | `plugins/stitch-utilities/skills/design-md/SKILL.md` (struktur semantik eksternal) |
| [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss) | `4a74dde2ee972de7f58548ac6f8b626ffc19f002` (MIT); terpasang `4.3.5` | `packages/tailwindcss/src/theme.ts` (`ThemeOptions`, namespace), lokal `node_modules/tailwindcss/theme.css` |

## 29. Adapted algorithms and approaches

- AST Markdown melalui `unified`/`remark-parse`/`remark-gfm`/`remark-frontmatter` dengan traversal stack iteratif terbatas (`inspectTreeBounds`) untuk mencegah rekursi tak terbatas.
- Parsing CSS `@theme` & `:root`/scoped rules dengan CSSTree AST (tanpa menambah PostCSS).
- Normalisasi warna wide-gamut & alpha via reuse `normalizeColor` (Color.js + CSSTree lexer) dari FIX-12.
- Deteksi siklus berbasis stack pada `resolveTokenReferences` diadaptasi dari pola `_resolveReferences` Style Dictionary, serta dukungan sintaks `{alias}` dan RFC 6901 `$ref` dari DTCG 2025.10.
- Tidak ada kode upstream proprietary yang disalin; tidak ada nilai warna/font/nama domain hardcoded.

## 30. Changed files

- **Kontrak (`src/features/templates/types/`)**: `design-data-tokens.ts` (baru), `design-data-v2.ts` (baru), `design-review.ts` (baru), `design-presentation.ts` (baru), `design-data.ts` (diperluas union v1|v2), `detail.ts` (tambah `presentation`, sanitasi `designData`).
- **Parser (`src/features/templates/services/design-parser/`)**: `constants.ts`, `validate-input.ts`, `ast-text.ts`, `markdown-ast.ts`, `section-classifier.ts`, `table-utils.ts`, `css-tokens.ts`, `json-tokens.ts`, `resolve-references.ts`, `extract-colors.ts`, `extract-typography.ts`, `extract-foundation-tokens.ts`, `extract-foundations.ts`, `extract-components.ts`, `extract-guidance.ts`, `conflicts.ts`, `parse-design-md.ts`, `parser.test.ts` (semua baru).
- **Layanan & integrasi (`src/features/templates/services/`)**: `design-canonical-adapter.ts` (baru), `design-projection.ts` (baru), `design-review-summary.ts` (baru), `design-validator.ts` (baru), `design-ingestion.ts` (baru), `design-ingestion.integration.test.ts` (baru), `artifact-rules.ts`, `publication.ts`, `detail.ts`, `admin-http.ts`, `publication.test.ts`, `lifecycle.integration.test.ts`, `admin-http.integration.test.ts`.
- **Fixture (`src/features/templates/tests/`)**: `design-parser-fixtures.ts` (baru), `design-parser-edge-fixtures.ts` (baru).
- **Manifest**: `package.json`, `bun.lock`.
- **Laporan**: `docs/TPL-03-design-md-parsing-and-design-intelligence.md` (baru).

## 31. Actual verification commands and results

Dijalankan 2027-01-01 pada Windows 11, Bun 1.3.14, PostgreSQL lokal, dan filesystem store sementara (setelah seluruh hardening selesai):

| Perintah | Hasil aktual |
| --- | --- |
| `bunx --no-install biome check src/features/templates` | **PASS** (`BIOME_EXIT=0`, 79 file diperiksa, 0 error, 0 warning) |
| `bunx --no-install tsc --noEmit` | **PASS** (`TSC_EXIT=0`) |
| `bun run build` | **PASS** (`BUILD_EXIT=0`, 8042 modules; warning lama `provider-bottom-glow.svg` tidak berubah) |
| Pemeriksaan isolasi `dist/client/*.js` (`remark-frontmatter\|remark-gfm\|design-parser\|ingestDesignMarkdown\|DESIGN_DATA_STALE`) | **PASS** (`CLIENT_BUNDLE_CLEAN`) |
| `bun run knip` (filter `src/features/templates`) | **PASS** (0 temuan di seluruh file TPL-03; hanya 2 export lama TPL-02 `isTemplateType`/`isTemplateCategory` di `catalog-search.ts`) |
| `bunx --no-install vitest run src/features/templates/services/design-parser/parser-limits.test.ts --reporter=verbose` | **PASS** (7/7 test lulus: `TOO_MANY_LINES`, AST depth >32, AST node >25k, expired time budget, CSS >100 KB, JSON depth >12, cross-source refs, bullet foundations, CSS typography scale, component CSS states, dan semua kategori konflik tanpa false-positive varian) |
| `bunx --no-install vitest run src/features/templates/services/design-parser/parser.test.ts design-ingestion.integration.test.ts publication.test.ts lifecycle.integration.test.ts admin-http.integration.test.ts delivery.integration.test.ts types/design-data.test.ts artifact-rules.test.ts --reporter=dot` | **PASS** (8/8 file, 60/60 test lulus termasuk mid-write rollback dan `conflictResolutions`) |
| 6 file test TPL-01/02 lain yang tidak diubah dalam run `src/features/templates` sebelumnya | **PASS** (40/40 test lulus; total seluruh `src/features/templates`: **15/15 file, 107/107 test**) |
| Live R2 / Browser QA aplikasi / Deploy / Push | Tidak dijalankan (di luar scope / dilarang instruksi TPL-03) |

Catatan: tidak ada test yang dilemahkan; 3 test lama (`publication.test.ts`, `lifecycle.integration.test.ts`, `admin-http.integration.test.ts`) diperbarui agar mencerminkan bahwa `PUBLICATION_VALIDATORS.design_md` kini aktif (`DESIGN_DATA_UNPARSED` untuk JSON v1 belum ter-parse), sambil tetap menguji bahwa `{}` dan `PUBLICATION_VALIDATORS.html` fail closed dengan `VALIDATOR_UNAVAILABLE`.

## 32. Remaining limitations

- Di luar scope TPL-03 (sengaja tidak diimplementasikan atau butuh infrastruktur eksternal): adapter R2 live untuk artifact template, push ke `origin/main` (dilarang `p1.md` Bagian 52), deploy, Browser QA aplikasi, UI visual TPL-04, HTML TPL-05, UI & HTTP admin review TPL-06, workflow extraction-to-template TPL-07, dan koleksi template nyata TPL-08.
- Tidak diklaim kompatibel universal dengan seluruh format Markdown bebas di luar struktur GFM/CommonMark/CSS/DTCG yang didukung; ekstraksi prose naratif tetap berbasis heuristik deterministik (tanpa pipeline AI opsional).
- Pengukuran memori peak worker/p95 berskala produksi dan uji korpus dokumen eksternal dari beragam penulis/tool di luar 10 fixture orisinal + 4 dokumen FIX-13 belum dilakukan.
- Error Biome pre-existing di luar `src/features/templates` (mis. `.agents/skills/**`, `use-typewriter.ts`) dan 2 export lama TPL-02 (`catalog-search.ts`) tidak disentuh.

## 33. TPL-04 integration requirements

TPL-04 **tidak perlu** membangun parser Markdown atau merekonstruksi nilai desain dari teks mentah.

- **Data sumber**: `getTemplateDetail` (`src/features/templates/services/detail.ts`) mengembalikan `TemplateDetail` untuk `type === "design_md"`:
  - `presentation: TemplateDesignPresentation | null` (`src/features/templates/types/design-presentation.ts`) — sudah menerapkan override admin dan bebas diagnostik internal.
  - `designData: PublicTemplateDesignData | null` — versi sanitasi (tanpa `source`, `parsing` diagnostik, atau `review`).
  - `source: { artifactId, fileName, contentType, byteLength, sha256, downloadUrl, content }` — teks Markdown asli utuh (`null` di atas 1.5 MB).
- **Bagian opsional**: `overview`, `colors` (`entries` + `groups`, perhatikan `previewLimited` untuk warna wide-gamut / non-sRGB dan `hasAlpha`/`alpha`), `typography` (`fonts` + `scale` terpisah, jangan mengklaim font terpasang), `spacing` (`baseUnit`, `scale`, `componentProperties`), `shapes` (`radii`, `borders`), `surfaces` (`surfaces`, `elevation`), `layout` (`scope`: `reusable` vs `example`), `components` (`anatomy`, `variants`, `states`, `examples`), `motion`, `responsive`, `artDirection`, `guidelines`, `implementationGuidance`, `tokenDefinitions` (`css`, `tailwindTheme`, `json`). Jika field tidak ada, sembunyikan section tersebut tanpa placeholder.
- **Asal overview**: gunakan `presentation.overview.origin` (`"document" | "template_metadata" | "mixed"`) untuk membedakan copy dokumen vs fallback metadata template.
- **Copy / Download / Source**: panel kanan menggunakan `source.content` (atau `source.downloadUrl` bila `content === null`) sebagai teks murni; **jangan** pernah merender `source.content` atau `examples[].code` sebagai HTML/CSS aktif.
- **Otorisasi**: tetap di bawah route terautentikasi `_app` (guard TPL-01/02) tanpa mengekspos source/presentation ke katalog publik.
- **Server functions & adapters**: gunakan `getTemplateDetail`, `getTemplateDownload`, `projectTemplateDesignPresentation`, `toPublicDesignData`, dan `ingestDesignMarkdown`/`getAdminDesignReview`/`saveTemplateDesignReview`/`reprocessTemplateDesign` (TPL-06).

## 34. Atomic commit hashes

| Commit | Pesan |
| --- | --- |
| `b9e3fdf` | `feat(templates): establish design document ingestion contracts` |
| `821aa4d` | `feat(templates): implement structured markdown and token parser` |
| `3a1e7f3` | `feat(templates): integrate ingestion, canonical adapter, and validator` |
| `80159e9` | `docs(templates): document TPL-03 design intelligence parsing` |
| `f87a7a5` | `feat(templates): harden parser bounds, cross-source refs, and conflict checks` |
| `48038db` | `feat(templates): add mid-write rollback and full admin override coverage` |
| *(commit update laporan ini)* | `docs(templates): record TPL-03 hardening verification` |

Status remote: commit belum di-push sesuai instruksi `p1.md` Bagian 52 ("Do not push automatically. Do not deploy."). Perubahan milik user pada `docs/prompts/p1.md` dan `docs/prompts/p5.md` tetap terjaga di working tree.
