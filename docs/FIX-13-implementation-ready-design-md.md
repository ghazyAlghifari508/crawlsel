# FIX-13 — Implementation-ready DESIGN.md & Design System Quality

## 1. Ringkasan eksekutif

Jalur Generate DESIGN.md kini menyusun dokumen dari model kanonik FIX-12. Dokumen menghubungkan identitas visual, warna semantik, tipografi komposit, jarak, bentuk, layout, anatomi komponen, CSS, dan Tailwind CSS v4. Satu registry deterministik memasok ekspor dan proyeksi warna Design Tokens. Retry memakai generator yang sama dan menyimpan revisi dokumen bersama model.

Empat keluaran evaluasi berada di [docs/evaluations/fix-13](evaluations/fix-13/). Tiga berasal dari ekstraksi Chromium asli atas fixture editorial, aplikasi padat, dan marketing/media. Satu menggunakan sintesis multimodal aktual dari alias model terkonfigurasi, kemudian dirender ulang deterministik dari model tervalidasi setelah penamaan token disempurnakan. Semua keluaran dihasilkan melalui fungsi implementasi tanpa penyuntingan manual.

## 2. Status fase

**PARTIAL.** Renderer produksi baru, fallback, registry token, ekspor, persistence revisi modelVersion 3, Design Tokens, evaluasi dan handoff diterapkan. Fixture membuktikan peningkatan implementabilitas. Gate kualitas menyeluruh FIX-11 belum tuntas karena pengenalan composite kompleks dan pembedaan variant/state masih dibatasi model FIX-12, validasi semantik narasi belum membuktikan semua relasi desain, dan evaluasi adaptasi independen baru mencakup komponen/markup representatif, belum alur aplikasi lengkap oleh implementer independen (C5).

## 3. Repository awal

| Item | Kondisi |
|---|---|
| Branch | main |
| HEAD dan origin/main | b9168baf4f8117b17e66f72bc83035e040c2b802 |
| Perubahan pengguna yang sudah ada | docs/prompts/p5.md |
| Package manager | Bun, bun.lock |
| Dependency relevan | Playwright 1.62.0, Color.js 0.7.1, css-tree 3.2.1, AI SDK 7.0.37, OpenAI adapter 4.0.20, Zod 4.6.7, Drizzle 0.45.4, Tailwind 4.3.5, Vitest 5.1.2 |
| Dependency/migration baru | Tidak ada |

## 4. Prasyarat FIX-11 dan FIX-12

Audit root cause, remediation plan, quality acceptance criteria FIX-11, dan laporan FIX-12 diperiksa terhadap source. FIX-12 berstatus PARTIAL. `types/design-language.ts::designLanguageSchema` memvalidasi graph primitive paint, alias, typography, component family/variant/part, layout, media, motion dan responsive. `design-language.ts::buildScopedLanguage/assembleLanguage` membentuk model. Sebelumnya `generate.ts` meneruskan model lama ke `md-render.ts`, yang mewajibkan coverage, status analisis dan footer versi.

Prasyarat relevan diperbaiki terbatas. `model.ts::buildDesignModel` kini juga membentuk model kanonik dari evidence v1 tervalidasi, tanpa menebak parent atau geometry yang hilang. `buildScopedLanguage` memasukkan region dengan max-width agar editorial reading width terdokumentasi. `language-components.ts::buildComponents` mempertahankan SVG fill/stroke none untuk anatomi ikon. Keterbatasan FIX-12 lebih lanjut dicatat di bagian 36.

## 5. Arsitektur dokumen aktual

```text
capture / stored evidence
  -> prepareDesignModel / buildDesignModel
  -> bounded runSynthesis (optional)
  -> designLanguageSchema (validated interpretation)
  -> renderPublicDesignMd
     -> buildDocumentTokenRegistries
     -> foundationBlocks + componentSections + guide blocks
  -> validatePublicDesignMd (including expected canonical tokens)
  -> saveScrapeDocument / appendScrapeDocumentVersion
  -> readScrapeDetail
  -> DocumentSurface / agent prompt / projectDesignLanguage
```

`services/design/generate.ts::generateDesignMdFromModel` memakai `utils/design/public-document.ts` untuk hasil baru. Renderer dan validator historis v2 masih digunakan fixture kompatibilitas arsip. Mapper synthesis ke renderer lama telah dihapus dari production path.

## 6. Integrasi representasi kanonik

`renderPublicDesignMd` membaca `DesignLanguage` tervalidasi. CSS berasal dari registry dan record canonical view. Source URL, timestamp, raw DOM samples, confidence, provider diagnostics, dan schema version tidak disalin dari extraction model. Setiap view memakai viewport dan appearance terkait bila perlu. Model tersimpan pada JSONB revisi yang sama dengan Markdown. Versi format dokumen internal baru 3, schema DesignLanguage tetap 1, model agregat legacy tetap 2.

## 7. Adaptive sections

`renderPublicDesignMd`, `foundationBlocks`, `componentSections` serta `public-markdown.ts::section/publicTable` menyusun bagian sesuai isi. Editorial menghilangkan Component Specifications, Iconography, Motion dan Responsive. Dense memuat component families, variants, Shapes & Borders, Responsive Design dan Design Guidelines. Marketing menambahkan Iconography dan Imagery & Art Direction. Identical sections antarkonteks digabung saat sama. Tidak ada template per-domain, palette tetap atau batas panjang arbitrer.

## 8. Visual identity

`identityBlocks` memakai narasi interpretasi tervalidasi. Fallback menjelaskan canvas, action emphasis, hubungan heading/body, dan unit spacing jika cukup bermakna. Editorial memperlihatkan canvas cream dan hierarchy 42px/17px. Marketing AI menjelaskan relasi charcoal, white text, translucent action dan aksen gradient. Narasi AI dibatasi melalui field public dan pemeriksaan per kalimat.

## 9. Semantic colors

`implementation-tokens.ts::buildImplementationTokens/semanticColorRole` membuat primitive dan alias berdasarkan role, mempertahankan alpha, modern CSS colors, serta semantic usage berbeda untuk nilai identik. Dense menunjukkan #24364a untuk text, border, action dengan primitive sama. Marketing mempertahankan rgba(255, 255, 255, 0.3). Test mencakup color(display-p3 1 0.2 0.1 / 0.6). `colorBlocks` menampilkan foreground dan surface layering yang kanonik. Interpretasi accent/surface mempertahankan source role dalam nama token agar action dan icon tidak menyatu.

## 10. Typography

`typographyBlocks` mempertahankan stack, size, line-height, weight, style, letter spacing, transform, feature/variation settings yang valid. Role tanpa kategori scale diberi nama kontekstual. Editorial mengandung Georgia 42px/46px dan 17px/26px serta Arial italic 13px/18px. Tidak dibentuk style baru dari observasi tak terkait. Resource verification tidak muncul pada Markdown.

## 11. Spacing dan layout

`foundationBlocks` memproyeksikan property/value/use, mixed padding, gap tak beraturan, max-width, flex/grid alignment dan urutan anak. Unit 1px yang terlalu umum tidak dijadikan panduan rhythm. Dense menunjukkan gap 7px, padding 14px dan 21px. Marketing mempertahankan 19px dan 38px, CTA 9px 19px. Editorial reading width 576px. Endpoint grid track tetap informasi responsive, tidak dijadikan fixed width universal.

## 12. Shapes dan surfaces

`foundationBlocks`, `clampedShapeRadius`, dan registry memproyeksikan shapes, borders, canvas, surfaces dan full shadow bila ada. Per-component radius tidak dipaksa menjadi satu radius global. Angka scientific notation clamp browser dihilangkan dari spesifikasi numerik saat bentuk fully-rounded didukung canonical shape dan guidance memakai proporsi. Tidak ada elevation scale palsu pada fixture flat.

## 13. Component anatomy

`public-components.ts::variantBlocks/describePart` menyusun part table berdasarkan parent graph. Container, label, heading, supporting text, media, leading/trailing icon, separator dan control ditampilkan sesuai data. Internal part ID diganti urutan nama yang dapat dimengerti. Posisi anak dan role graph tetap terdapat dalam kanonik. Detail susunan bergantung pada kualitas graph FIX-12.

## 14. Component specifications

`componentSections` mendokumentasikan shared root styles, part properties, paint/type links, constraints, CSS state declarations dan variant differences. `componentExample` menghasilkan contoh CSS root dan child untuk action, card dan input bila tersedia. Fixed sizing dari deklarasi CSS yang tersedia, ukuran ikon/media menjadi proporsi visual. Dense card menerapkan padding 14px dan radius 5px, CTA marketing padding 9px 19px, alpha fill, icon 20 × 20px dan label. Contoh styling pertama melengkapi tabel spesifikasi semua variant.

## 15. Variants dan states

Family shared style dipakai bersama dan variant merinci perbedaan properti serta struktur. State attributes seperti selected muncul saat tersedia. `stateRows` memetakan deklarasi hover/focus/active/disabled terkait part dan media condition bila valid. Variants masih bernama numerik bila tujuan semantik tidak terbukti. Pembedaan ukuran, emphasis, state, dan incidental style untuk seluruh composite belum lengkap.

## 16. Iconography dan art direction

SVG, media proportions, stroke/fill, object-fit, gradient dan positioning diproyeksikan ketika valid. SVG none dipertahankan dalam part. Art direction dari `interpretation.artDirection` dengan region link tervalidasi. Provider aktual mengenali gradient warm-to-cool pada fixture marketing dan satu artDirection diterima. Tidak menebak library ikon, authorship atau lisensi.

## 17. Motion dan responsive

`foundationBlocks` menautkan declaration timing/easing/property/transform dengan role, menghilangkan motion section jika kosong, memberi guidance reduced motion bila relevan. Test memverifikasi duration 120ms dan easing ease-in-out. `renderPublicDesignMd` menjelaskan endpoint responsive dari actual view references, termasuk grid dua-ke-satu dan flex row-ke-column. Tidak menghasilkan breakpoint buatan. Evaluasi playback/focus dan moved/hidden elements kompleks masih terbatas.

## 18. Design guidelines

`designGuidelines` menggabungkan pola action fill/label, distinct radius context, gap/padding dan surface boundaries dengan AI principles/recommendations tervalidasi. Prose berisi diagnostics disisihkan. Guidance target memakai nilai yang didukung dan membiarkan kebutuhan fungsional menentukan keputusan baru yang belum ditetapkan sumber.

## 19. AI agent implementation guide

`guideBlocks` mengarahkan faithful reproduction, reuse token, anatomy, adaptation dan new component construction. Agent export `buildDesignAgentPrompt` membungkus dokumen lengkap yang sama dengan instruksi menjaga fungsi dan accessibility proyek target, memperluas component family dan memverifikasi hasil.

## 20. CSS dan Tailwind

`buildDocumentTokenRegistries` memakai satu registry, reuse identical declarations dan suffix konteks jika nilai/referensi berbeda. `serializeImplementationTokens` menghasilkan :root dan @theme static dengan namespace font, text, font-weight, leading, tracking, color, spacing, radius, shadow, container dan easing. Border, motion duration, dan type properties di luar namespace theme berada di :root. Alias memakai var() ke primitive tersedia. Tailwind compiler 4.3.5 mengompilasi tiga fixture; css-only/tailwind-only/both diuji. Composite padding tetap di component spec. Animation names tanpa keyframes tidak menjadi animation utilities.

## 21. Cross-section consistency

`validatePublicDesignMd` memeriksa fence CSS, CSS parse, definition names, duplicate declarations, contradicting values, unresolved var references, heading hierarchy, table arity, expected names/values dari kanonik dan exact deterministic recomposition. Persistence v3 memeriksa ulang model berpasangan serta expected export tokens sebelum INSERT. Test mutasi definisi warna dan unresolved alias gagal terkontrol. `synthesis-contextual.ts`, `synthesis-values.ts`, dan `synthesis-claims.ts` tetap menjaga typed role/ref/value checks. Validasi seluruh hubungan semantik narasi masih heuristic.

## 22. Public document cleanliness

`public-markdown.ts::publicProse/publicTable` memisahkan dan escape prose/data. Field limitations, IDs, provider diagnostics, timestamp, config, confidence dan raw evidence tidak dimasukkan. Pemeriksaan per kalimat menyisihkan narasi analisis, dilengkapi validator actual artifact terhadap metadata, markup, komentar dan code fences. Dua probe AI awal masih mengandung frase analisis sehingga filter diperkuat. Probe final serta rerender kanonik bersih terhadap istilah itu saat diperiksa. Test mencoba hidden metadata, token mismatch dan source-like IDs. Semua possible diagnostic paraphrases belum terbukti tertangkap.

## 23. Fallback

`measurementOnly` dan `deterministicDocument` memakai composer publik sama. Partial view yang lolos tetap berada pada model, enrichment cause/status berada di metadata aplikasi. Unsupported claims, invalid output, timeout, provider failures dan cancellation mengikuti test serta kebijakan retry existing. `retryDesignSynthesis` memublikasikan revisi berpasangan saat kondisi berhasil dan lease sah. Failed retry mempertahankan revisi lama.

## 24. Render, source, copy, download

`DesignResultView` meneruskan `detail.document.designMd` langsung ke `DocumentSurface` dan agent dialog. Test jsdom v3 merender Color System, membuka source, dan memverifikasi clipboard serta Blob menerima string persis sama. Existing DocumentSurface test mencakup 4.100 baris. Safe Markdown parser tidak menjalankan raw HTML. Browser UI QA aplikasi tidak dijalankan.

## 25. Design Tokens

`projectDesignLanguage` membaca structured data dari revisi sama, memakai registry untuk alias warna serta direct canonical type/spacing/shape/border/shadow/component properties. Nama CSS tampil pada specimen warna tanpa reparsing Markdown. Tampilan canonical menghilangkan label inferensi komponen serta diagnosis font legacy dan menyembunyikan angka radius clamped. Context controls tetap memakai viewport/appearance. Test projection mencocokkan color tokens dengan registry.

## 26. Historical compatibility

Dokumen lama tetap menyimpan byte asli dan modelVersion sebelumnya. `md-inspector` dan renderer v2 untuk fixture historis dipertahankan. Evidence v1 yang tersedia dapat dipakai untuk retry canonical partial tanpa fabrikasi parent. Tidak ada mass regeneration atau schema rewrite. Test legacy view, mismatched document, missing evidence, failed retry, immutable previous revision dan owner/fence lulus. `readScrapeDetail` memakai paired model ketika tersedia.

## 27. Templates compatibility

TPL-01 `templateDesignDataSchema` v1, artifact rules, authorization dan publication validation serta TPL-02 public catalog dan entry telah diperiksa. Template v1 belum memuat full canonical paint aliases, typography composite, variant graph, layout, media dan motion. Adapter/version baru diperlukan pada TPL-03. TPL-04 visual docs, TPL-06 admin lifecycle dan TPL-07 authorized import tetap menggunakan batas artifact asli dan data ternormalisasi. Tidak ada parser atau publishing baru.

## 28. Security

Source evidence dan AI output tetap untrusted. Schema validation, bounded retries/deadline, CSS value safety, Markdown escaping dan owner/claim fence dipertahankan. Canonical v3 wajib memiliki model dan matching expected declarations sebelum persistence. Invalid artifact tidak memublikasikan revisi. SSRF, browser guards, private storage, R2 access, auth dan credit policies tidak diubah. Test memakai database terisolasi dan local Chromium.

## 29. Performance measurements

Run aktual FIX13_WRITE_ARTIFACTS=1 pada 21:12, generation mencakup model + compose + validation, bukan benchmark p95.

| Fixture | Generate (ms) | Validasi ulang (ms) | Markdown bytes | Canonical JSON bytes | Process heap snapshot bytes |
|---|---:|---:|---:|---:|---:|
| Editorial | 30 | 8 | 4660 | 2432 | 81219992 |
| Dense (2 view) | 180 | 76 | 22272 | 61262 | 83632584 |
| Marketing (2 view) | 52 | 23 | 10288 | 19618 | 123097880 |

Tiga probe aktual memakai alias `crawlsel` yang sudah dikonfigurasi, satu request per probe tanpa provider switch. Dua probe awal menyelesaikan synthesis namun review menunjukkan frase analysis-oriented sehingga public prose filter diperkuat. Ketiganya finish stop/status applied. Probe final 32.436 ms end-to-end, capture 98 ms, 7.406 input, 1.703 output dan 74 reasoning tokens, response 7.853 chars, canonical 15.113 bytes, dokumen awal 12.605 bytes, heap snapshot 113.460.648 bytes. Satu artDirection diterima. Rerender dari model kanonik sama setelah semantic token naming menghasilkan 12.767 bytes, validator PASS tanpa request tambahan.

Batas persistence Markdown dan JSON tetap 2 MB masing-masing. Composer tidak memanggil AI. Standard/detailed, jumlah view, budget, credit tetap. Heap snapshot mencakup test/SDK process dan belum mengukur peak worker atau remote browser. Latency fixture local/worker integration tidak mewakili beban production concurrency.

## 30. Before-after quality dan acceptance

| Dimensi | Baseline FIX-11/12 | Bukti FIX-13 | Status |
|---|---|---|---|
| Visual identity | Narasi bercampur capture overview | Editorial hierarchy dan marketing AI | PASS terbatas |
| Semantic colors | Alias renderer lama terpisah dari canon | Registry shared, dense text/border/action shared primitive, P3/alpha | PASS fixture |
| Typography | Specimen legacy, raw resource notes | Composite table, CSS deterministic, editorial 3 styles | PASS fixture |
| Spacing | Inventory dan inferred scale | Context 7/14/21 dan 19/38, mixed padding | PASS fixture |
| Shapes | Radius raw termasuk unusual clamp | Shape semantic dan per-family radius | PASS fixture |
| Layout | Source constraints terbatas | Reading width, flex/grid relationship dan endpoint table | PARTIAL proporsi |
| Component recognition | Heuristics FIX-12 | Card, tab, input, action, table, media | PARTIAL composite arbitrary |
| Anatomy | Part graph belum diproyeksikan publik | Parent/child table, icon/label/media, CSS children | PASS representative |
| Specifications | Legacy characteristics list | Shared root + variant parts + sample CSS | PASS representative |
| Variants | Heuristic grouping | Distinct shape/state/style dan shared base | PARTIAL semantic naming |
| Art direction | One limited vision probe | Real final image-linked gradient interpretation | PASS fixture sederhana |
| Motion | Internal declarations | Role-linked timing/easing, reduced motion | PARTIAL actual playback |
| Responsive | Capture labels/limitations | Endpoint behavior table & guidance | PASS fixture, PARTIAL moved/hidden |
| Implementation tokens | Legacy CSS registry | Deterministic canonical registry, compile Tailwind | PASS fixture |
| AI agent usability | Read limitations | Component guidance, adaptation, exact artifact | PASS representative |
| Cleanliness | Public coverage/version/footer | Clean v3, exclusion validation | PASS final artifacts |
| Reusability/generalization | Inspection-oriented | Three distinct fixtures, independent markup | PARTIAL C5 |

Acceptance FIX-11 berdasarkan ID.

| IDs | Hasil | Bukti atau sisa |
|---|---|---|
| S1-S4 | PASS representative | Collector graph v2, paint/type registry, local CDP, alpha/gamut and role tests. Effective surface compositing penuh masih partial. |
| S5-S6 | PASS representative / PARTIAL | 7/19 gap, mixed shorthand, shapes, card border dan layout. Nested layout/depth kompleks terbatas. |
| S7 | PASS one media fixture | Real vision probe, linked artDirection dan final validated document. |
| S8-S9 | PARTIAL | Local hover, selected state, state declaration dan endpoints diuji; focus/expanded/loading playback dan moved/hidden nodes belum menyeluruh. |
| C1-C3 | PARTIAL | Dense/marketing graph/table/card/CTA/tab dan variant differences. Unknown composite roles dan incidental grouping belum exhaustively evaluated. |
| C4 | PASS representative | CSS output pada independent markup; editorial typography, dense card, marketing CTA diverifikasi computed style. |
| C5 | PARTIAL | Adaptation component-level dengan markup berbeda. Independent full target workflow dan human/controlled-agent visual review belum dilakukan. |
| A1-A3 | PASS configured alias / PARTIAL broader capability | Three actual applied multimodal requests dan Zod contract. Upstream identity dan remote parity belum diketahui. |
| A4-A5 | PARTIAL | Scope refs, supported values, spoofed references dan metadata rejection; heuristic prose consistency belum general proof. |
| A6 | PASS regression | Mock failure/timeout/repair, lease/retry/old revision, mismatched persistence rejection. |
| A7 | NOT RUN | Tidak ada alternative model atau comparative benchmark baru. |
| T1-T2 | PASS representative | Registry/projection/export, Tailwind compile, color, motion dan shape tests. |
| T3-T4 | PASS final artifacts / PARTIAL generalized detection | Adaptive contexts, sparse editorial, metadata rejection. All possible diagnostic paraphrases not proven. |
| T5 | PARTIAL full adaptation | Representative component styling verified; independent full target app review outstanding. |
| T6-T7 | PASS regression | Same bytes in detail, source, clipboard, download and agent prompt, paired persisted model, archive compatibility. |

## 31. Implementation-readiness evaluation

`tests/fix13-evaluation.ts::evaluatePublicArtifact` memanggil validator, compiles Tailwind reference, dan menjalankan CSS dokumen pada markup target baru dengan Chromium lokal. Editorial memakai token font-size, family, leading dan color di heading independen. Dense menerapkan CSS class card pada article dengan konten berbeda dan memeriksa padding 14px/radius 5px. Marketing CTA memakai label baru dan memeriksa padding 9px 19px, radius 0px serta alpha fill melalui computed styles. Target tidak menggunakan DOM sumber dan tidak mengadakan screenshot diff. Komponen representatif dapat direproduksi dalam struktur baru. Kualitas full-page adaptation, semua interactions dan media authoring belum terbukti melalui gate independen yang menyeluruh.

## 32. Upstream source implementation

Revisions diperoleh dari GitHub API dan file aktual diakses via raw source. Official pages juga dibuka. Stitch app dan Material official specs memerlukan JS, Spectrum official page tidak dapat diakses via web tool, tetapi repo source dapat dibaca. Tidak ada klaim akses algoritma proprietary.

- Google Stitch `5f0a59a4b58fd4e1eac60b95447bfb8005412902`. Design-md skill, analysis/synthesis instructions, identity, atmosphere, palette, geometry, depth dan output structure; extract-design-md plain-css references. [Stitch](https://stitch.withgoogle.com/) · [design-md SKILL.md](https://github.com/google-labs-code/stitch-skills/blob/5f0a59a4b58fd4e1eac60b95447bfb8005412902/plugins/stitch-utilities/skills/design-md/SKILL.md) · [plain-css reference](https://github.com/google-labs-code/stitch-skills/blob/5f0a59a4b58fd4e1eac60b95447bfb8005412902/plugins/stitch-design/skills/extract-design-md/references/plain-css.md)
- Material Web `86a9ab8b346eb38c333f1fa81d870ef52587fc12`. Button documentation Types, Usage, Icon, Accessibility, per-variant specification dan sys-color entry. [Material button specs](https://m3.material.io/components/buttons/specs) · [button.md](https://github.com/material-components/material-web/blob/86a9ab8b346eb38c333f1fa81d870ef52587fc12/docs/components/button.md) · [system color token entry](https://github.com/material-components/material-web/blob/86a9ab8b346eb38c333f1fa81d870ef52587fc12/tokens/v0_192/_md-sys-color.scss)
- Carbon `8d12690183204c70a3dbcad291e1871f3fe7bb37`. Theme generator `generateTheme`, role mapping, `ButtonKinds`, `ButtonSizes`, `isIconOnlyButton` dan component usage. [Carbon Button guidelines](https://carbondesignsystem.com/components/button/usage/) · [generate-theme](https://github.com/carbon-design-system/carbon/blob/8d12690183204c70a3dbcad291e1871f3fe7bb37/packages/themes/src/theme-generator/generate-theme.ts) · [Button.tsx](https://github.com/carbon-design-system/carbon/blob/8d12690183204c70a3dbcad291e1871f3fe7bb37/packages/react/src/components/Button/Button.tsx)
- Adobe Spectrum CSS `70d3660a992a98837d8177d8c25dc5a282e8f361`. Button sizing, edge-to-text/icon, font-size, base rules dan per-theme state properties. [Spectrum](https://spectrum.adobe.com/) · [button index.css](https://github.com/adobe/spectrum-css/blob/70d3660a992a98837d8177d8c25dc5a282e8f361/components/button/index.css) · [theme override](https://github.com/adobe/spectrum-css/blob/70d3660a992a98837d8177d8c25dc5a282e8f361/components/button/themes/express.css)
- Storybook `2b9821c7a536efa8af86dfa84a6903378942b15f`. Autodocs configuration, custom templates, component documentation dan doc blocks. [Autodocs](https://storybook.js.org/docs/writing-docs/autodocs) · [Doc blocks](https://storybook.js.org/docs/writing-docs/doc-blocks) · [autodocs.mdx](https://github.com/storybookjs/storybook/blob/2b9821c7a536efa8af86dfa84a6903378942b15f/docs/writing-docs/autodocs.mdx)
- DTCG `3fffac13bbd23ea9ee6b549448158edaee90cbc7`. Resolution, references, cycle handling, composite typography, border, shadow, transition. [2025.10 format](https://www.designtokens.org/tr/2025.10/format/) · [aliases.md](https://github.com/design-tokens/community-group/blob/3fffac13bbd23ea9ee6b549448158edaee90cbc7/technical-reports/format/aliases.md) · [composite-types.md](https://github.com/design-tokens/community-group/blob/3fffac13bbd23ea9ee6b549448158edaee90cbc7/technical-reports/format/composite-types.md)
- Style Dictionary `539ed7f8f28d01fede11122966646a3d6011f1fe`. `transformToken`, transform ordering dan `resolveReferences/_resolveReferences`. [Transforms](https://styledictionary.com/reference/hooks/transforms/) · [token transform](https://github.com/style-dictionary/style-dictionary/blob/539ed7f8f28d01fede11122966646a3d6011f1fe/lib/transform/token.js) · [resolveReferences](https://github.com/style-dictionary/style-dictionary/blob/539ed7f8f28d01fede11122966646a3d6011f1fe/lib/utils/references/resolveReferences.js)
- Tailwind `4a74dde2ee972de7f58548ac6f8b626ffc19f002`. `ThemeOptions`, `Theme`, namespace conventions. Installed compiler 4.3.5 dipakai menguji output. [Theme docs](https://tailwindcss.com/docs/theme) · [theme.ts](https://github.com/tailwindlabs/tailwindcss/blob/4a74dde2ee972de7f58548ac6f8b626ffc19f002/packages/tailwindcss/src/theme.ts) · [theme.css](https://github.com/tailwindlabs/tailwindcss/blob/4a74dde2ee972de7f58548ac6f8b626ffc19f002/packages/tailwindcss/theme.css)
- remark `8f5915285177d74d592d420eb8230675f7b63b35`. `remarkStringify` dan serializer configuration. mdast `c034ec9ddb8ca2ab16de90d668433624bdd92179` Heading, Code, Table nodes. remark-gfm `109972e8a773bf5dac1d6d2da0776557f36971aa` `remarkGfm` extension registrations. Existing helper cukup untuk bounded generator sehingga tidak ditambah dependency. [remark-stringify](https://github.com/remarkjs/remark/blob/8f5915285177d74d592d420eb8230675f7b63b35/packages/remark-stringify/lib/index.js) · [mdast spec](https://github.com/syntax-tree/mdast/blob/c034ec9ddb8ca2ab16de90d668433624bdd92179/readme.md) · [remark-gfm](https://github.com/remarkjs/remark-gfm/blob/109972e8a773bf5dac1d6d2da0776557f36971aa/lib/index.js)

## 33. Adapted approaches

Stitch menginspirasi identitas visual dan implementation guidance. Material/Carbon/Spectrum memberi pola family, anatomy, state/variant dan role-based properties untuk `componentSections` dan registry. Storybook mendasari structure with examples. DTCG dan Style Dictionary mendasari semantic aliases, resolution dan transform deterministik dari satu canonical representation. Tailwind menyediakan namespace yang diverifikasi compiler. Markdown references mendasari structured section dan escaping dengan helper existing. Tidak ada warna, kode implementation, typography default, branding atau visual assets upstream yang disalin ke production rules.

## 34. Changed files

- `src/features/scrape/utils/design/` public-document, public-foundations, public-components, public-markdown, implementation-tokens, language-tokens, historical md-render comment, public-document.test.
- `src/features/scrape/services/design/` generate, model, design-language, language-components, synthesis-contract, synthesis, handler, enrichment-retry dan fixture, generation/synthesis/handler/worker/audit tests.
- `src/features/scrape/services/documents.ts` dan `services/jobs/documents.integration.test.ts` persistence boundary serta mismatch test.
- `src/features/scrape/components/results/design/` result, token display, agent prompt serta related tests.
- `src/features/scrape/tests/fix13-evaluation.ts` bounded artifact evaluation & independent markup.
- `docs/evaluations/fix-13/*.DESIGN.md` original controlled outputs, dan laporan ini.

## 35. Verification commands dan actual results

| Check | Hasil |
|---|---|
| bun run typecheck | PASS final source dan tests |
| bunx --no-install biome check pada 34 touched source/test files | PASS no fixes required |
| bunx --no-install biome check src | FAIL baseline satu formatter CRLF di src/features/landing/hooks/use-typewriter.ts, file tidak diubah |
| bun run lint | FAIL baseline repository-wide, 127 errors/263 warnings/61 infos initial full lint run termasuk .agents/skills; scoped check final PASS |
| bun run build | PASS client/server, warning existing provider-bottom-glow.svg tidak resolve saat build |
| Relevant serial suite services/design, utils/design, results/design, document-surface, templates/types, jobs/documents | PASS final 23 files / 140 tests (129.93 detik, maxWorkers=1) |
| Post-refinement generation/synthesis/fixture/result/contract | PASS 6 files / 49 tests |
| Canonical motion/shape and persistence rejection | PASS 2 files / 6 tests termasuk existing |
| Canonical render/source/copy/download | PASS 1 file / 9 tests |
| Local Chromium fixture extraction, responsive, independent markup, Tailwind compile | PASS tiga fixture |
| Live model crawlsel, same configured provider | PASS final validated synthesis, actual artDirection, deterministic rerender |
| Migration verification | N/A no schema/migration change; isolated DB tests exercise paired JSONB/doc insert |
| Remote Browser Run / upstream comparison | Not run; conditional capability gaps recorded |
| Automated Crawlsel app Browser QA | Not run per prompt |

## 36. Remaining limitations

- FIX-12 composite detection, variant grouping, nested layout/geometry, actual state exploration, broad media types dan responsive moved/hidden matching belum lengkap. Fixture scope terbatas dan tidak dianggap bukti universal.
- Cross-section token consistency deterministik verified, tetapi semantics/narrative contradiction checks masih heuristic. Public prose structural separation dan filtering belum membuktikan semua possible diagnostics paraphrases.
- C5 independent full target workflow dengan human atau controlled-agent visual review belum terpenuhi. Sample components tidak membuktikan pixel-perfect fidelity.
- Token UI canonical memakai transitional view model. Advanced typography feature/variation, full variant graph, layout dan motion belum semuanya mempunyai visual specimen tersendiri.
- Actual upstream identity di balik alias router, remote browser/provider parity, comparative benchmark, peak worker memory dan production concurrency belum diverifikasi.
- Repository-wide lint baseline dan build asset warning di luar scope.

## 37. TPL-03 handoff

Gunakan `DesignLanguage` v1 dari `types/design-language.ts` sebagai extraction-specific source. Scoped view berisi viewport/appearance, primitive paint/aliases, ordered background layers, complete type properties/reference, component family/sharedRootStyles/variants/parts parent references, optional shape/state/declarations, layout, media, motion dan interpretation. `responsive` memakai view index 1-based. Internal IDs dan evidence tidak perlu ditampilkan publik.

`buildDocumentTokenRegistries`, `serializeImplementationTokens`, `renderPublicDesignMd`, `validatePublicDesignMd` menyediakan kontrak generasi. Token CSS names memakai role slug dan suffix untuk konflik scope, semantic color aliases menunjuk primitive, typography memakai property namespace yang tepat. Sections optional. Public Markdown format 3 tersimpan pada revision row berpasangan dengan canonical data tanpa metadata version/footer.

TPL-03 menerima arbitrary imported Markdown sebagai original artifact. Parser mengenali headings, tables, code fences, CSS declarations dan authored narrative secara fleksibel, memvalidasi property/value, resolve refs yang diketahui dan mendeteksi cycle/dangling refs. Jangan mengandalkan heading FIX-13 atau mengharuskan CSS/token table. Missing fields tetap absent. Buat normalized shared subset dengan adapter versioned ke `templateDesignDataSchema` atau kontrak baru yang lebih kaya. Simpan parser version, diagnostics dan provenance di internal structured artifact, bukan original Markdown. TPL-04 membaca structured visual docs serta original Markdown untuk source/copy/download, TPL-06/TPL-07 memakai explicit authorization, redistribution/license check, immutable revision dan fail-closed publication. Existing legacy extraction docs tetap dapat diakses dan importer tidak memerlukan Crawlsel canonical model untuk menyimpan original imported bytes.

## 38. Atomic commits

- `53e4027` — feat(design): compose implementation-ready canonical design documents.
- `06a89e2` — fix(design): align token inspector and agent export with canonical document.
- Dokumentasi dan artifact evaluasi disimpan pada commit dokumentasi tersendiri.

Brief melarang push otomatis dan deploy. Perubahan pengguna pada docs/prompts/p5.md dipertahankan di working tree.
