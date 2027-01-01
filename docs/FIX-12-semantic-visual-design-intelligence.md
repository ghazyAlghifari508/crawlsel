# FIX-12 — Semantic & Visual Design Intelligence

## 1. Ringkasan eksekutif

FIX-12 memperbaiki jalur Generate DESIGN.md yang aktif dengan bukti DOM kontekstual, representasi visual kanonik bertipe, relasi token, anatomi komponen, klasifikasi peran, interpretasi AI tervalidasi, dan penyimpanan model bersama revisi dokumen. Pembaca Design Tokens menggunakan model tersimpan untuk hasil baru. Dokumen lama tetap dapat diakses.

## 2. Status fase

**PARTIAL.** Implementasi struktural dan integrasi penyimpanan telah dikerjakan. Transport visual multimodal aktual telah dibuktikan pada fixture orisinal. Sintesis semantik multimodal native juga lulus validator pada satu fixture aktual. Identitas upstream router, kualitas lintas jenis website, rekonstruksi/adaptasi independen yang menyeluruh, dan sebagian gate FIX-11 masih belum sepenuhnya terbukti. Renderer Markdown yang berlaku pada FIX-12 masih merupakan renderer versi sebelumnya. FIX-13 bertanggung jawab atas arsitektur dokumen adaptif dan ekspor token kanonik.

## 3. Kondisi awal repository

- Branch `main`, HEAD awal `9f9faed` (`docs(prompts): update FIX-11 design audit brief`).
- Remote `origin` menuju repository Crawlsel. `docs/prompts/p4.md` sudah dimodifikasi pengguna sebelum pekerjaan dan dipertahankan di luar commit fase.
- Versi terpasang diperiksa dari package metadata: Playwright 1.62.0, Color.js 0.7.1, AI SDK 7.0.37, OpenAI adapter 4.0.20, Zod 4.6.7, Drizzle 0.45.4. Tidak ada dependency baru.

## 4. Prasyarat FIX-11

Tiga dokumen audit, remediasi, dan acceptance criteria FIX-11 tersedia. Root cause dikonfirmasi terhadap `services/capture/evidence.ts`, `services/design/{model,model-observation,capture-comparison,synthesis-payload,synthesis-contract,synthesis,generate,handler,enrichment-retry}.ts`, `utils/design/{normalize-color,normalize-typography,normalize-radius,md-inspector,md-css,md-render}.ts`, schema dokumen serta UI Design Tokens. FIX-02 sudah menerapkan Responses, watchdog, retry dan validasi nilai; FIX-08 sudah memakai Color.js dan perhitungan geometri radius. Keduanya digunakan kembali. TPL-01/02 menyimpan dokumen dan data template secara terpisah dengan publikasi fail-closed.

## 5. Root cause terkonfirmasi dan respons

| Root cause | Perubahan aktual | Status |
|---|---|---|
| R1, R5 | Graph DOM sampled, relasi parent, geometri, semantik ARIA, anatomi | Implemented, bounded |
| R3, R4 | Primitive paint identities, semantic aliases, composite type styles, caption role | Implemented |
| R6, R8 | Layout kontekstual, per-side border evidence, responsive matched endpoints, canonical shape grouping | Implemented sebagian |
| R7, R9 | Contextual payload, typed semantic/family references, scope-specific value validation, text JSON fallback | Implemented sebagian |
| R11 | JSONB model dibatasi dan disimpan dalam row revisi dokumen; token adapter | Implemented |
| R2, R12, R14 | Screenshot viewport terbatas, attachment image file, region-linked art direction, probe router aktual | Implemented untuk provider yang diverifikasi; remote Browser Run dan acceptance visual kompleks masih partial |
| R13 | Resource readiness dibatasi, prioritas sampling, CSSOM dan pseudo-element | Implemented sebagian |
| R10 | Kontrak model bersih tersedia | Renderer publik baru berada dalam FIX-13 |

## 6. Arsitektur

`capturePage` → `collectVisualEvidence` → `prepareDesignModel`/`buildDesignModel` → `buildScopedLanguage`/`assembleLanguage` → `runSynthesis` → `generateDesignMdFromModel` → `saveScrapeDocument` → `readScrapeDetail` → `projectDesignLanguage`. Model desain baru merupakan bagian dari model pipeline yang ada. `DesignLanguage` adalah kontrak design-oriented, sedangkan `VisualEvidence` memuat observasi mentah. Renderer lama menggunakan model kompatibel selama transisi FIX-13.

## 7. Koleksi bukti

- `types/design-evidence.ts`: versi 1 historis dan versi 2, node ID unik per capture, parent sampled, tag, semantic role, posisi dokumen, state attributes, intrinsic image size, pseudo before/after dan CSS declarations. Graph v2 memvalidasi referensi parent yang benar dan tanpa siklus.
- `capture/evidence-page.ts`: round-robin peran dan variasi signature sebelum duplikasi, tanpa bergantung class library atau merek. Computed style mencakup sisi border, konteks layout, sizing constraints, font features, media, easing dan motion.
- `capture/evidence-declarations.ts`: maksimal 250 CSSOM rules, depth 3, 50 stylesheet, tenggat 350 ms, 24 declaration entries per node. Cross-origin CSSOM tidak diakses melalui bypass; matched rules dicatat sebagai deklarasi (termasuk selector state dan kondisi media).
- `capture/session.ts`, `visual-readiness.ts`: bounded visual resource settling juga digunakan untuk design; eager-load maksimal 100 resource images/stylesheet untuk design-only capture.

## 8. Bukti visual

`capture/design-visual.ts::captureDesignVisual` menangkap maksimal satu viewport (JPEG kualitas 60, scale CSS, batas 150 KB, timeout 5 detik) untuk media bermakna yang terlihat. Region terkait dengan `mediaIndex`, koordinat viewport dan scope capture. Screenshot bersifat ephemeral dan tidak disimpan ke artifact, evidence JSON, Markdown, atau payload client. Handler menggunakan visual pada focus complete ketika `SCRAPE_AI_VISION_ENABLED=true`. Default example false untuk provider yang belum diverifikasi. Flag lokal yang diabaikan Git diaktifkan setelah probe provider berhasil.

SDK `FilePart` image/jpeg melewati `completeAiChat`. Fixture geometris pertama menghasilkan 2.447 bytes dan inspeksi request menemukan `input_image`; model mengenali square biru dan circle oranye dari piksel. Probe berikutnya memakai collector dan client production dalam runtime `node --import tsx`, menghasilkan 2.261 bytes dan satu region, dengan pengenalan yang benar. Model kanonik juga menyimpan artDirection yang lolos validasi pada fixture media aktual. Visual interpretation harus merujuk region yang dikirim; jika gambar ditolak, percobaan yang tersisa menggunakan bukti struktural. Kualitas visual kompleks dan kompatibilitas remote Browser Run masih memerlukan evaluasi.

## 9. Warna

`color-parse.ts` (FIX-08) tetap menormalisasi format warna modern, alpha dan identitas XYZ tanpa gamut clipping otomatis. `design-language.ts::styleRegistries` menyimpan primitive per nilai ekuivalen dengan banyak semantic aliases. `paintRole` menghubungkan properti dengan konteks canvas, action fill, text, label, border, surface, elevation, fill/stroke icon. Alias `text`, `action-fill`, `border` dapat menunjuk primitive yang sama. AI hanya dapat membuat binding semantik yang kompatibel dengan alias tersebut. Tidak ada warna brand tetap. `paintRelationships` menyimpan foreground dan urutan ancestor-painted backgrounds hingga layer opaque ketika relasi dapat ditelusuri, tanpa menghilangkan transparency atau mengklaim gradient/opacity compositing yang belum terukur. Effective backdrop compositing penuh dan inferensi prominence masih terbatas. Alias role dasar tersedia meski AI gagal.

## 10. Tipografi

`normalize-typography.ts::classifyTypeRole` mengenali caption, code, tab, label dan kontrol sesuai konteks. `styleRegistries` memakai signature gabungan deklarasi lengkap (stack, size, weight, line-height, tracking, style, transform, feature dan variation settings), menghubungkan part ke type ID. Probe lokal CDP platform font mengembalikan satu font di h1; `capture/platform-fonts.ts::collectPlatformFonts` kini mengambil platform glyph family secara bounded dari maksimal empat declared stacks (deadline 1.500 ms, maksimum delapan glyph-family entries per node). Browser provider yang tidak mendukung CDP mempertahankan stack deklaratif. Raw custom/PostScript/glyph-count evidence tetap internal; canonical type-style menunjukkan renderedFamilies hanya saat terbukti. Alias nama bundled yang tidak dapat dikonfirmasi tidak ditebak.

## 11. Spacing dan layout

`buildScopedLanguage`, `language-styles.ts`: properti spacing, constraint, flex/grid, alignment, child geometry dan media relationships. Normalisasi yang ada memisahkan scalar spacing dan padding shorthand; base unit hanya jika evidence mendukung. Relative positions terhadap root dan ukuran observed tetap di anatomy, tidak digunakan sebagai fixed CSS width. Layout graph dibatasi 40 container dengan maksimal 24 anak. Density dan reading-width hierarchy belum menjadi sistem semantik lengkap.

## 12. Shape dan elevation

`radius-geometry.ts` tetap membedakan pill, circle, ellipse dan exact. Canonical shapes mereduksi pill/circle ekuivalen per konteks; raw radius tetap pada sumber dan part. `language-styles.ts` mempertahankan border keempat sisi, shadow composite dan clipping/opacity. Legacy border/token renderer masih berfokus pada top border. Surface elevation memberi role saat shadow mendukung; belum ada layer compositing lengkap.

## 13. Component recognition

`evidence-page.ts::roleOf`, `language-components.ts::buildComponents`: urutan ARIA mendahului tag native, semantic selection/navigation/tab/dialog/menu/list/table/media dan kartu generik dengan boundary, internal content serta padding. Generic flex/grid mendapatkan role layout. Tidak mengasumsikan framework. Taxonomy heuristik belum dapat mengidentifikasi semua composite atau membedakan seluruh link-action visual; evaluasi fixture meliputi tab, card, input, table, icon action.

## 14. Anatomy

`DesignPart` dan `buildComponents` menyusun root, label, leading/trailing icon, media, heading, supporting text, nested container/control, separator. Parent ID lokal dalam variant, measured dimensions, posisi relatif root, styles, paint/type refs dan optional shape/pseudo/declarations. Sampled parent terdekat menjaga graph meski wrapper di luar sampel. Depth maksimal 4, maksimal 24 parts per variant. Root styles bersama disimpan sekali dan variant menyediakan properti yang berbeda.

## 15. Variant dan state

Signature mencakup hierarchy, part roles, style, paint, type, shape serta ukuran icon/media. Pill dan circle dinormalisasi untuk pengelompokan. Maksimal 12 variants/family. Shared root properties dikeluarkan dari setiap variant untuk mengurangi duplikasi. State attribute terukur disimpan terpisah dari `declarations` hover/focus/active/disabled dan media. Tidak dilakukan klik, submit, pembelian atau interaksi mutatif. Observed hover/focus/active flags dicatat pada elemen interaktif ketika sedang dirender. Fixture lokal hover memverifikasi pointer event dan penerapan CSS paint. Chromium headless mengembalikan `matches(":hover")` false walaupun paint berubah, sehingga flag tidak diklaim ketika browser tidak mengonfirmasinya; tidak ada exploration state mutatif pada website eksternal. Fokus/transition playback komprehensif masih belum diuji.

## 16. Responsive dan appearance

`capture-comparison.ts::compareCaptures` memperluas property list, memasukkan contextual layout dan matching ID unik ketika tersedia. Hasil responsive menunjukkan nilai pada endpoint viewport yang benar-benar ditangkap. Tidak menghasilkan breakpoint baru dari endpoint. `inferObservedAppearance` memperhitungkan canvas, opaque rendered surfaces dan cakupan viewport, dengan kemungkinan mixed; requested color scheme tersimpan terpisah. Hidden/moved nodes tanpa stable ID dan real theme toggle yang tidak berasal dari media query belum sepenuhnya tersedia.

## 17. Iconography dan imagery

Media/figure/SVG mempunyai role, ukuran, object fit/position, stroke width/cap/join, fill, gradient dan context parent. Screenshot viewport yang meaningful menyediakan bukti visual untuk artDirection yang terkait media scope. Leading icon dan label mempunyai part terpisah dalam action. Tidak menebak library, lisensi atau authorship. Visual interpretation artDirection yang terkait region tersedia bila image capability aktif dan output lolos validasi. Probe vision membuktikan pengenalan bentuk/warna konkret; cakupan fotografi/ilustrasi/art direction kompleks belum dievaluasi independen.

## 18. Motion

`language-styles.ts`, `buildScopedLanguage`: durasi, property, easing, delay, iteration, transform dan animation name yang dideklarasikan dikaitkan dengan role. CSS declarations bukan bukti trigger/playback. Tidak mengklaim observasi state animasi dan menyisakan reduced-motion guidance sebagai rekomendasi.

## 19. Prompt dan schema AI

`buildSynthesisPayload`: menggabungkan inventory terukur dengan contextual paint/type/alias/family/variant/part/layout/media/motion, dibatasi 60.000 karakter dan menandai truncation. Source URL, raw page copy dan selectors tidak diteruskan. `designSynthesisSchema` mendukung semanticBindings dan family interpretations; prose tetap dibatasi dan input website dianggap untrusted. `generateDesignMdFromModel` menyimpan interpretasi yang lolos pada view kanonik, sehingga hasil AI tidak hanya menjadi prose renderer. Legacy fields dipertahankan untuk kompatibilitas.

## 20. Provider

- GET `/v1/models` pada router yang dikonfigurasi memberi HTTP 200. Alias `crawlsel` tersedia dan metadata mengiklankan vision; identity upstream dan batas aktual belum diketahui.
- Permintaan nyata Responses native JSON Schema untuk fixture terbatas ditolak dengan `unsupported-output` HTTP 400 (1.502 ms). Contract kemudian disesuaikan agar array terstruktur eksplisit dan nullable variant. Hasil verifikasi ulang tercatat pada probe berikutnya.
- Percobaan JSON text dengan provider yang sama selesai dengan finish `stop` dalam 28.626 ms. Input 9.397 chars, respons 3.285 chars, usage input/output/reasoning 3.542/744/63. Local validation menolak `unsupported_claim`. Transport berhasil pada probe awal, sementara validasi semantik ditolak.
- `runSynthesis` sekarang mengubah satu permintaan yang ditolak native schema menjadi JSON text; maksimal percobaan tetap dua. Visual input yang ditolak dapat diturunkan ke JSON/text struktural. Validasi lokal tetap wajib. Tidak ada pergantian model, provider atau infrastruktur.
- Probe vision SDK aktual: 2.447 byte JPEG, `input_image` benar-benar ada pada bentuk request, finish `stop`, 2.221 ms, input/output 2.572/21 tokens, pengenalan bentuk/warna sesuai fixture.
- Probe client production `FilePart` melalui `node --import tsx`: lima observasi DOM, hover stylesheet declaration ada, JPEG 2.261 bytes, satu region, finish `stop`, 1.421 ms, input/output 134/21, pengenalan bentuk/warna sesuai fixture. Probe sebelumnya mengungkap helper `__name` yang tidak tersedia di browser akibat transpiler tsx; browser evaluator dan readiness direfaktor menjadi method literals mandiri dan probe diulang berhasil.
- Sintesis multimodal aktual pada fixture media memakai model kanonik dan screenshot 9.045 bytes. Native JSON Schema sudah diterima provider setelah penyesuaian schema, finish `stop`, 25.624 ms, usage input/output 5.367/1.357. Validator menolak satu semantic binding dengan role tidak kompatibel. Percobaan repair mencapai shared deadline 45 s; fallback deterministic tetap menghasilkan satu canonical view.
- Prompt dijelaskan dengan mapping role yang eksplisit. `retainSupportedInterpretations` dapat membuang hanya item optional yang gagal dan memvalidasi ulang seluruh hasil. Probe akhir menggunakan schema dan client aktual yang sama dengan fixture media: finish `stop`, 22.163 ms, usage input/output 5.401/1.159, strict validation `applied`, tiga semantic binding, satu artDirection, nol family interpretations. Replay respons aktual melalui `generateDesignMdFromModel` memberi status `applied` dan satu artDirection dalam model kanonik. Payload provider tidak disimpan. Ini satu fixture yang berhasil, belum bukti kualitas umum model atau alternative-upstream parity.

## 21. Validasi dan fallback

`designLanguageSchema.superRefine` memvalidasi ID primitive/type/family/variant/part, parent graph, paint alias dan responsive view references. `synthesis-contextual.ts::validateContextualSynthesis` membatasi semantic binding ke role kompatibel, family/variant yang dikirim, dan vocabulary per family/part. Global legacy validator masih memeriksa prose untuk unsupported values dan claims. Model tidak mengizinkan AI mengganti nilai deterministic. Partial scope yang lolos tersedia di model saat scope lain gagal, sedangkan renderer lama menjaga status measurement-only. Retry artifact hanya memublikasikan revisi valid dan previous row tetap tersedia. Optional interpretation yang ditolak dibuang hanya jika semua issue merujuk item optional yang independen dan keseluruhan hasil lolos validasi ulang. Local prose heuristics belum membuktikan seluruh hubungan visual dan semantic claims.

## 22. Representasi kanonik

`src/features/scrape/types/design-language.ts`: schema `DesignLanguage` v1, 1–4 `ScopedDesignLanguage` entries, responsive observations. Setiap scope memiliki viewport, optional appearance/base unit, primitive paints, aliases, foreground/background-layer relationships, composite typography, spacing, shapes, borders, shadows, components/variants/parts/sharedRootStyles, layouts, media, motion, optional interpretation termasuk `artDirection` yang terkait media index. Palette aliases dan part references hanya one-hop menuju primitive atau type ID, sehingga tidak membentuk siklus. Raw evidence/provenance berada dalam VisualEvidence v2. Sampling stats, provider details, capture time dan raw node IDs tidak menjadi bagian dari `DesignLanguage`.

## 23. Persistence dan kompatibilitas

Migration `0005_design_language.sql` menambahkan nullable JSONB `scrape_documents.design_language` (additive, historical rows null). `appendScrapeDocumentVersion` memvalidasi model dan batas 2 MB; row yang sama menyimpan Markdown/model version/model kanonik. `handler.ts` dan `enrichment-retry.ts` melewatkan model aktual ke write owner-scoped/fenced. Kegagalan retry tidak mengubah versi model metadata bila dokumen tidak diganti. Reader memvalidasi model dengan Zod, mengirim capture context minimal dan menyembunyikan evidence mentah v2 dari payload hasil maupun proses aktif. Fencing write juga memastikan claim scrape ID sama dengan target document. Dokumen v2 dan evidence v1 masih memakai legacy inspector; tidak ada rewrite historis.

## 24. Integrasi Design Tokens

`utils/design/language-tokens.ts::projectDesignLanguage` memproyeksikan alias role, complete type, spacing, radii, shadow/border/surface dan part properties ke interface yang sudah ada. Model baru memakai structured data persisted; pembaca lama memakai `designModelFromEvidence`. Sample counts tidak dibuat-buat untuk projection (0 dipakai sebagai tidak tersedia dan label count disembunyikan). Existing viewport/theme controls membaca observed scope serta requested capture context. Tab tokens diinisialisasi pada kunjungan pertama agar document default dan retry tidak membangun hidden token panel yang mahal, sambil mempertahankan state tab sesudahnya. CSS/Tailwind renderer tetap kompatibilitas lama hingga FIX-13; equality kanonik lintas ekspor belum menjadi gate yang lulus.

## 25. Templates

`templateDesignDataSchema` v1 dan `template_artifacts.design_md/design_data` di TPL-01/02 tetap memiliki lifecycle, original bytes, ownership/publication gate sendiri. TPL-03/07 dapat mengadaptasi satu selected scoped view: aliases → `colors`, composite properties → `typography.scale` dan distinct stacks → `fonts`, spacing/radius → token entries, family root/supported parts → components, validated recommendations → guidelines dengan `provenance.origin=extraction`. Nilai yang melampaui batas schema atau kehilangan multi-scope context harus divalidasi/ditangani eksplisit dengan kontrak versi berikutnya, tidak dibuang diam-diam. Parser import Markdown dan publication tidak diperluas pada fase ini.

## 26. Security

Existing guarded BrowserContext, SSRF policy, navigation restrictions, fences, anti-injection instructions, authorization dan private artifact handling tetap menjadi jalur aktif. CSSOM read bounded, URL-bearing style strings dikeluarkan dari canonical style projection. Tidak ada arbitrary JS source execution, external tool calls oleh model, atau media asset publik baru. Evidence capture dan model yang tersimpan diakses melalui owner-scoped service. Source text mentah tidak masuk token/AI contextual payload. Analisis keamanan menyeluruh dan live R2/Browser Run belum dilakukan pada fase ini.

## 27. Performance dan resource

Baseline FIX-11 desktop payload chars E/D/M = 5.155 / 8.826 / 8.430. Probe final sebelum penambahan platform-font-per-node memberi payload 6.718 / 39.376 / 17.430 chars, canonical 1.550 / 30.098 / 9.457 chars; evidence bytes 12.994 / 38.873 / 23.878. Tidak ada klaim latency improvement; konteks yang lebih informatif meningkatkan payload dense. Capture durations pada probe tersebut 68/113/110 ms (media termasuk JPEG), tidak termasuk browser launch. Screenshot JPEG lama 13.048 bytes, collector produksi yang dibatasi pada fixture yang sama menghasilkan 11.856 bytes. Sampel tetap 250/500 dan scan 5.000/10.000, maksimal 4 captures, 60k chars input, 2 AI attempts per capture, existing 120 s total watchdog. JSONB canonical maksimum 2 MB. Screenshot maksimum 150 KB, maksimal satu screenshot diteruskan pada satu job dan tidak menambah jumlah permintaan AI. Kandidat viewport tetap dibatasi capture plan. Worst-case canonical size, worker RSS, remote Browser Run latency dan total biaya multimodal belum diukur.

## 28. Before/after

| Dimensi | FIX-11 | FIX-12 bukti fixture |
|---|---|---|
| Source fidelity | Flat values | v2 parent/geometry/state/derived scoped graph |
| Semantic color | Ink/action/outline collapsed | Dense primitive memiliki aliases text/action-fill/border |
| Typography | Caption Unknown | Arial italic 13/18 caption |
| Recognition | Tab sebagai CTA, generic tile hilang | Tab dengan selected state serta card family |
| Anatomy | SVG terlepas dari action | Icon 20px + label part dengan type ref |
| Variants | Raw radius duplicates | Shape equivalence pada canonical, shared styling |
| Layout/responsive | Dense grid hilang | Grid columns 2→1 dan media flex row→column matched |
| Art direction | Teknik media terbatas | Media/gradient structural context, linked JPEG, actual provider mengenali bentuk/warna fixture; art-direction coverage lebih luas pending |
| Consistency | Model unchanged setelah mock AI | Canonical memuat validated interpretation |
| Generalization | 3 fixture | 3 fixture, 5 endpoints, uses generic signals; broader site acceptance pending |
| Implementation readiness | Flat recipes | Reusable root/part/variant contract; independent reconstruction/adaptation not completed |

### FIX-11 acceptance gates yang dievaluasi

| Gate | Status | Bukti / gap |
|---|---|---|
| S1 | PASS fixture | Graph, parent, geometry, ARIA, CSSOM dan bounded sampling diuji dalam actual Chromium/tsx. |
| S2 | PASS fixture | Color.js normalization, alpha/gamut, primitive?alias dan layered background dari fixtures/normalization. |
| S3 | PARTIAL | Role paint contextual, alias yang sama nilainya dan unsupported binding diuji. Prominence/feedback taxonomy masih terbatas. |
| S4 | PASS fixture | Complete type style, caption, computed stack dan bounded actual platform glyph. Alias bundled kompleks belum dievaluasi. |
| S5 | PARTIAL | Contextual spacing, shape-equivalence dan irregular scale tersedia; broader precision/spacing evaluation pending. |
| S6 | PARTIAL | Per-side paint, container constraints dan nesting; full effective backdrop/elevation layering belum lengkap. |
| S7 | PARTIAL | Actual visual request dan artDirection native tervalidasi pada fixture; art style interpretation kompleks belum independen. |
| S8 | PARTIAL | Selected ARIA, declared hover, actual pointer event dan hover paint dari original fixture; focus/animation tidak dieksplorasi menyeluruh. |
| S9 | PARTIAL | Dense two-column?one-column dan flex row?column matched; hidden/moved nodes tanpa stable ID belum seluruhnya dapat dipadankan. |
| C1 | PASS fixture | Card generic, tab semantic, action, input, table, media dan controls dikenali pada original fixtures. |
| C2 | PARTIAL | Oracle root/card padding/border/radius dan action-icon-label diperiksa, composite kompleks lebih luas belum diverifikasi. |
| C3 | PARTIAL | Structural variants, equivalent rounded geometry, state declarations, common root properties; variasi konteks luas pending. |
| C4 | PARTIAL | Projection root/parts diuji terhadap source known properties. Independent implementation dari public DESIGN.md belum dilakukan, terkait FIX-13. |
| C5 | PENDING | Review original target workflow dengan design language yang sama belum dilakukan. |
| A1 | PARTIAL | Actual native structured output setelah perbaikan lulus pada fixture; upstream identity dan output limits router belum terbukti. |
| A2 | PASS fixture | Actual image bytes, provider request part, shape/color oracle, region-linked artDirection, structural fallback ketika unsupported image. |
| A3 | PASS contract | Typed optional bindings/families/artDirection, complete deterministic components/type styles dan validation tests. |
| A4 | PARTIAL | Scope-specific typed refs dan rejected unsupported role/value. Legacy prose validator belum memvalidasi seluruh semantic relationships. |
| A5 | PARTIAL | Bounded untrusted input, source URL/page copy/selector dikeluarkan, output schema/Markdown safeguards; adversarial corpus luas belum diuji. |
| A6 | PASS fixture | Bounded fallback/repair/cancel serta DB retry/fences dan model/document revision preservation. |
| A7 | PARTIAL | Actual provider probes serta original fixtures; tidak mengklaim perbandingan model karena variabel prompt/contract berubah dan upstream tidak teridentifikasi. |
| T1?T6 | FIX-13 | Canonical model persisten siap dipakai. Renderer/CSS/Tailwind/design-first document dan cross-output consistency menyeluruh merupakan scope FIX-13. |
| T7 | PASS fixture | Legacy document/evidence dan new canonical result/owner reads diuji, original template schema tetap tersedia. |

## 29. Upstream yang diperiksa

Revisi referensi FIX-11 dan actual source diperiksa kembali. Tidak ada code atau asset yang di-vendor.

| Repository / revision | Implementasi yang dibaca | Adaptasi |
|---|---|---|
| https://github.com/microsoft/playwright/tree/caf60ae7e953a04aca123fe2a356d2b2d7a81c00 | `packages/playwright-core/src/client/page.ts` — `evaluate`, `screenshot` | Serialisasi browser evaluator mandiri, bounded viewport screenshot fixture |
| https://github.com/ChromeDevTools/devtools-frontend/tree/c289ff278c7137da4184579f6111cf3867c10b0a | `front_end/core/sdk/CSSModel.ts` — `getPlatformFonts`, CSS inspection | Probe platform font lokal, CSSOM collector portable. CDP remote belum diverifikasi |
| https://github.com/design-tokens/community-group/tree/3fffac13bbd23ea9ee6b549448158edaee90cbc7 | `technical-reports/format/aliases.md` — aliases/references | Primitive identity, distinct semantic references, one-hop resolution |
| https://github.com/style-dictionary/style-dictionary/tree/539ed7f8f28d01fede11122966646a3d6011f1fe | `lib/utils/references/resolveReferences.js` — `resolveReferences`, recursive resolution | Canonical references divalidasi dengan ID scope-local; UI projection deterministic |
| https://github.com/color-js/color.js/tree/f70892151238c0c3f34113b363ed088711ee6900 | `src/to.js` conversion | Reuse current alpha/gamut preserving Color.js pipeline |
| https://github.com/storybookjs/storybook/tree/53a15bc3d2792e0ced8871629c2adb2b05dfd924 | `code/renderers/react/src/types.ts` — renderer component representation, args | Variant/state sebagai kontrak terpisah, tanpa install runtime |
| https://github.com/radix-ui/primitives/tree/c86dc05ec93f24ef1a1475d551124abd7335365a | `packages/react/tabs/src/tabs.tsx` — tab trigger dan aria-selected | Semantic role precedence, state attrs |
| https://github.com/shadcn-ui/ui/tree/00d00f6a6c64c5854dcfa5be1351d9f00c57383c | `apps/v4/registry/new-york-v4/ui/card.tsx` — `CardHeader` dan part composition | Part anatomy dan reusable family; tidak bergantung class/slot library |
| https://github.com/adobe/react-spectrum/tree/5b5b089cd856dbf76a2b893fb75a588fb381838c | `packages/react-aria-components/src/Tabs.tsx` — `useTabList`, `useTabListState`, semantic state | Roles, state context dan komposisi terpisah |
| https://github.com/google-labs-code/stitch-skills/tree/5f0a59a4b58fd4e1eac60b95447bfb8005412902 | `plugins/stitch-design/skills/extract-design-md/scripts/extract-live-url.mjs` — `extractInPage`, screenshot | Bukti visual yang terkait DOM, tanpa proprietary internal algorithms |
| https://github.com/vercel/ai/tree/a616b90fccd42b421ddc0c9cc6a33dca9e320912 | `packages/ai/src/generate-text/output.ts` — `parseCompleteOutput` | Native structured output + local schema validation dan bounded alternate output strategy |

## 30. Algoritme/pattern yang diadaptasi

Capture-local graph IDs, balanced representative signatures, semantic aliases menuju primitive, type-style composite, slot-like component part relationships, shared style/variant overrides, explicit observed/declared state, scoped evidence references dan single-row revision publication. DTCG/Style Dictionary tidak menjadi runtime dependency; Playwright dan Color.js existing dipertahankan. Tidak ada class-name maupun site-specific palette mapping.

## 31. File perubahan

- Capture: `services/capture/{evidence,evidence-page,evidence-declarations,design-visual,platform-fonts,session,visual-readiness,design-evidence.integration.test}.ts`, `types/{design-evidence,design-visual}.ts`.
- Canonical/normalisasi: `types/{design-language,design-model}.ts`, `services/design/{design-language,language-components,language-styles,capture-comparison,model,model-observation}.ts`, `utils/design/normalize-typography.ts`.
- Synthesis: `services/design/{synthesis-contract,synthesis-payload,synthesis-contextual,synthesis-values,synthesis,synthesis-run,generate,generate.test,synthesis.test}.ts`.
- Routing dan vision: `lib/ai/{client,client.test,config,config.test}.ts`, `config/env.server.ts`, `.env.example`.
- Storage: `db/schema/{scrape,scrape-records}.ts`, `migrations/0005_design_language.sql` dan metadata Drizzle, `services/{documents,read/detail}.ts`, `services/design/{handler,enrichment-retry}.ts`, `types/detail.ts`.
- UI: `utils/design/language-tokens.ts`, `components/results/design/design-result-view.tsx`, `tokens/{components-section,spacing-radius-section,surfaces-elevation-section}.tsx`.
- Acceptance: `services/design/{fix11-audit,extraction.integration,enrichment-retry.integration}.test.ts`, `services/design/enrichment-retry-fixture.ts`, `tests/design-intelligence-fixtures.ts`, `components/results/design/design-result-view.test.tsx`, report ini.

## 32. Verifikasi aktual

| Pemeriksaan | Hasil aktual |
|---|---|
| `bun run typecheck` | PASS pada source fase final. |
| `bunx --no-install biome check <changed src files>` | PASS untuk seluruh source/test yang berubah. |
| `bunx --no-install vitest run src/features/scrape/services/design src/features/scrape/services/capture/design-evidence.integration.test.ts src/features/scrape/utils/design src/features/scrape/components/results/design src/lib/ai/client.test.ts src/lib/ai/config.test.ts src/config/env.server.test.ts src/db/tests/extraction-schema.test.ts src/features/templates/types/design-data.test.ts src/features/templates/services/artifact-rules.test.ts --hookTimeout 30000 --reporter=dot` | PASS 153/153 tests, 24/24 files, 166,38 s. Termasuk local Chromium/actual tsx serialization, normalization, actual pointer hover pada original fixture, representative capture bounds, scoped synthesis/visual input mocks, persisted canonical revision, fenced retries, ownership, artifact integrity, legacy dan template contracts. |
| `bun run build` | PASS client dan SSR. Warning existing missing `provider-bottom-glow.svg` dan chunk-size threshold tetap terlihat. |
| `bun run db:generate --name design_language` | PASS, menghasilkan `0005_design_language.sql` dan metadata Drizzle. Migration dieksekusi oleh PostgreSQL integration tests pada database test yang terisolasi. Tidak menjalankan migration ke database development/production. |
| `bun run lint` | FAIL repository-wide: 122 errors, 263 warnings, 56 infos (826 checked files). Counts identik dengan baseline FIX-11 (812 checked files); scoped lint 51 source/test files PASS. |
| `git diff --check` | PASS untuk perubahan implementasi/migration. |
| Local actual worker/vision probes | PASS capture/stylesheet extraction di `node --import tsx`, image file attachment dan shape/color oracle. |
| Actual configured AI | PASS strict native structured response pada satu fixture setelah remediation; tiga semantic bindings, satu artDirection. Probe sebelumnya mengalami native rejection, invalid binding, dan timeout. Detail di bagian 20. |
| App automated Browser QA/deploy/live R2/remote Browser Run | Tidak dijalankan. Browser tests hanya extraction pada fixture terkontrol dan komponen jsdom. |

Run gabungan sebelumnya gagal pada timeout jsdom/DB cleanup serta assertion yang masih menyatakan glyph font tidak tersedia. Lazy token panel memperbaiki startup dan retry UI tanpa mengubah assertions; cleanup hooks dijalankan dengan budget 30 s yang juga digunakan pada FIX-11. Assertion font disesuaikan terhadap fakta baru yang benar-benar terukur. Browser headless pada fixture hover melaporkan `matches(":hover")` false walaupun pointer event dan computed CSS paint teramati; test memverifikasi event serta nilai paint tersebut. Rerun akhir 153 tests berhasil. Tidak menjalankan suite repository-wide penuh yang tidak relevan dengan fase ini.

## 33. Limitasi yang tersisa

- Provider native schema pernah ditolak; real visual file input telah terbukti pada fixture sederhana. Actual upstream identity, remote CDP/Browser Run dan reliable full canonical synthesis untuk variasi website masih membutuhkan acceptance lebih lanjut. Satu full native response pada fixture sudah lulus strict validation.
- Art-direction kompleks, complete state exploration, platform-font coverage beyond bounded representative stacks, effective alpha backdrop composition, hidden-element responsive matching dan pengenalan composite yang lebih luas masih membutuhkan verifikasi/penyempurnaan.
- Independent component reproduction/adaptation review, all FIX-11 acceptance cases, full performance profiling dan worst-case storage quality masih pending.
- Legacy Markdown renderer/CSS/Tailwind export belum memproyeksikan seluruh canonical representation; peran FIX-13.

## 34. Handoff FIX-13

Entry point `DesignLanguage`/`designLanguageSchema` di `src/features/scrape/types/design-language.ts`. Gunakan `scrape_documents.design_language` dari revision owner-scoped dan `generateDesignMdFromModel(...).model.language`. View adalah scope viewport yang terukur; appearance optional. Primitive paint `id` + `value` dan `alpha`; aliases resolve ke primitive. `paintRelationships` menyimpan foreground dan ordered ancestor-painted background references. Type-style IDs menghubungkan full CSS properties. Components memiliki family role, sharedRootStyles, variants, parts dengan parent dan per-property paint/type ref, geometry dan declaration/state data. Layout entries preserve child relative position. Motion/declarations menandai CSS facts, interpretation memuat narrative, principles, recommendations serta linked semantic/family interpretations dan artDirection yang terkait media index. Responsive observations refer ke view index 1-based. Jika canonical absent, pertahankan arsip Markdown v2 dan legacy inspector. Evidence v1/v2, internal diagnostics dan provider status tidak perlu dibaca oleh public renderer; gunakan metadata untuk aplikasi status. FIX-13 harus meresolve semantic alias/part refs, mengomposisi optional sections, menghasilkan CSS dan Tailwind dari registry yang sama, menjaga artifact bytes untuk source/copy/download/agent prompt, dan mengganti mandatory report sections/metadata footer pada `md-render*`/`md-validate`. Pertahankan safe markdown helpers, file actions, result notices dan owner-scope persistence. Tidak perlu membangun kembali hierarchy komponen dari raw observations untuk hasil baru, tetapi unsupported/partial coverage diminta tetap ditangani secara jujur.

## 35. Atomic commits

- `4864406` ? `refactor(design): collect contextual structural evidence`
- `2bc4440` ? `feat(design): establish semantic design language and validated synthesis`
- `54adffb` ? `feat(design): persist canonical revisions and project structured tokens`
- `49cd54e` ? `fix(design): preserve worker runtime evidence and platform font observations`
- `942de16` ? `feat(design): integrate bounded multimodal and contextual design interpretation`

Tidak ada push dan tidak ada deployment atas batasan explicit FIX-12. Perubahan prompt pengguna tetap lokal. `.env` lokal tetap diabaikan Git; satu flag `SCRAPE_AI_VISION_ENABLED=true` ditambahkan setelah actual capability probe berhasil, tanpa perubahan credential. `.env.example` default false untuk provider yang belum diverifikasi.
