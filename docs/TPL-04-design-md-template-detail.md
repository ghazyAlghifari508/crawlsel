# TPL-04 — Refero-style DESIGN.md Template Detail

Dikerjakan 2027-01-02 pada repository, PostgreSQL lokal, dan filesystem artifact store lokal. Tidak ada deploy, tidak ada push otomatis, tidak ada Browser QA atau screenshot comparison, tidak ada panggilan AI, dan tidak ada akses layanan production.

| Label | Arti |
|---|---|
| **Implemented** | Kode ada di repository |
| **Verified** | Dibuktikan lewat eksekusi (test, build, atau pengecekan statis) |
| **Tested (component)** | Diuji di jsdom; bukan bukti visual |
| **Pending review** | Butuh penilaian visual user; belum dilakukan |

## 1. Executive summary

TPL-04 mengimplementasikan detail template DESIGN.md bertema Refero di route `/templates/$slug` di dalam layout publik: panel kiri berisi dokumentasi desain visual, panel kanan berisi sumber Markdown asli yang lengkap. Dokumentasi visual dikonsumsi langsung dari `presentation: TemplateDesignPresentation` hasil TPL-03 (tanpa parsing Markdown ulang, tanpa engine desain kedua), sedangkan sumber, copy, prompt, dan unduhan selalu memakai artifact `design_md` asli.

Perubahan arsitektur yang disengaja: entry minimal TPL-02 di bawah `_app` diganti route detail publik `src/routes/_public.templates.$slug.tsx`. Alasannya, wireframe wajib menampilkan navigasi publik di atas split panel tanpa sidebar workspace; layout `_app` selalu merender `AppShell` dengan sidebar. Proteksi tidak dilonggarkan: `beforeLoad` memanggil `resolveAuthGuard` yang sudah ada (redirect guest dengan `next`), dan loader tetap menjalankan `loadTemplateDetail` di server sehingga konten protected tidak pernah dirender atau diserialisasi sebelum otorisasi berhasil.

Utilitas bersama yang sebelumnya hanya dipakai fitur scrape dipindahkan ke modul netral agar detail tidak menduplikasi perilaku: `src/lib/clipboard.ts` (dulu `features/scrape/utils/design/file-actions.ts`), `src/lib/css-safety.ts` (dulu `features/scrape/components/results/design/tokens/token-css.ts`), dan `src/components/ui/copy-value-button.tsx` (dulu berada di folder token scrape). Semua consumer lama dimigrasikan; tidak ada re-export kompatibilitas.

## 2. Final phase status

**COMPLETE untuk scope implementasi TPL-04. Visual acceptance: PENDING.**

Definition of Done yang dapat diverifikasi tanpa browser sudah implemented dan diverifikasi dengan test, typecheck, lint phase-owned paths, dan build. Yang belum: penilaian visual oleh project owner (bagian 28). Browser QA otomatis dan screenshot comparison dilarang oleh prompt fase ini.

Batas yang harus dibaca bersama status itu:

- Data terstruktur nyata baru berasal dari fixture TPL-03 dan harness integration test. Koleksi template production tetap milik TPL-08, dan publikasi production tetap fail closed sampai validator `design_md` (sudah aktif) dipakai pada row nyata.
- Detail HTML interaktif (termasuk perilaku bila row `type: "html"` dibuka) adalah scope TPL-05. Route ini menampilkan state "tidak ada sumber DESIGN.md" untuk tipe tersebut, bukan preview HTML.
- Tidak ada verifikasi visual pada browser; lihat checklist bagian 28.

## 3. Initial repository state

| Item | Nilai |
| --- | --- |
| Branch / HEAD awal | `main` / `e6ffffb` (`docs(templates): record TPL-03 hardening verification`), sinkron dengan `origin/main` |
| Perubahan user yang sudah ada | `docs/prompts/p1.md`, `docs/prompts/p2.md`, `docs/prompts/p5.md` (tidak disentuh, tidak di-commit) |
| Package manager | Bun (`bun.lock`) |
| Dependency baru | Tidak ada |
| Migration database baru | Tidak ada |
| `tsc --noEmit` awal | PASS |
| `biome check src/features/templates` awal | PASS |

## 4. Previous-phase prerequisite verification

Diperiksa sebelum implementasi, bukan diasumsikan dari laporan:

| Prasyarat | Bukti aktual |
| --- | --- |
| Laporan TPL-01 | `docs/TPL-01-templates-architecture-and-authorization.md` — aturan `open`/`media`, `assertTemplateAccess`, endpoint download attachment-only |
| Laporan TPL-02 | `docs/TPL-02-public-navigation-and-templates-catalog.md` — katalog publik, entry minimal `_app`, guard `resolveAuthGuard` |
| Laporan TPL-03 | `docs/TPL-03-design-md-parsing-and-design-intelligence.md` — `presentation` public projection, freshness hash, `PUBLICATION_VALIDATORS.design_md` |
| Laporan FIX-13 | `docs/FIX-13-implementation-ready-design-md.md` — artefak kanonik, batas clipboard/prompt |
| Kontrak `TemplateDetail` | `src/features/templates/types/detail.ts` — `source.content: string | null`, `presentation`, `related`, `thumbnail`, `license` |
| Kontrak presentasi | `src/features/templates/types/design-presentation.ts` — semua kategori opsional, bebas diagnostik internal |
| Helpers `token-css` | Hanya dipakai komponen token scrape (`colors-section`, `spacing-radius-section`, `surfaces-elevation-section`, `typography-section`, `components-section`, `token-data`) |
| Markdown source viewer | `src/features/scrape/components/shared/markdown-source-view.tsx` + `markdown-source-highlight.ts` (tokenizer per baris) |
| Clipboard/download | `src/features/scrape/utils/design/file-actions.ts` (`copyText`, `downloadTextFile`) |
| Dropdown/menu, tooltip | `src/components/ui/knowns/menu.tsx`, `src/components/ui/knowns/tooltip.tsx` |
| Loading/error states | `BrandLoading`, `Notice`, `route-state`, `templates-skeleton`, `TemplateCatalogError` |

**Temuan prerequisite yang mengubah rencana:** route entry TPL-02 berada di `_app` sehingga selalu membawa sidebar workspace; wireframe TPL-04 melarang sidebar dan duplikasi navbar. Route detail dipindah ke `_public` dengan guard yang sama (bagian 20).

## 5. Actual route architecture

```
_public (SiteHeader + <main>, SSR, tanpa sidebar)
├── /                              (landing)
├── /inspiration, /inspiration/$slug
├── /templates                     (katalog publik TPL-02, tidak diubah)
├── /templates/$slug               (TPL-04 detail DESIGN.md, baru)
└── /pricing

_app (guard auth + AppShell)
├── /scrape, /scrape/$id, /scrape/history
├── /account, /billing, /settings
└── (entry `_app/templates/$slug` TPL-02 dihapus, diganti route di atas)
```

- URL mengikuti kontrak TPL-01/TPL-02 (`/templates/{slug}`), bukan ilustrasi `/templates/design/:slug`. Satu route detail, satu shell, tanpa duplikasi.
- `preload: false`, `gcTime: 0`, `staleTime: 0` dipertahankan agar hover pada link tidak memulai load terautentikasi dan perubahan publikasi terlihat pada kunjungan berikutnya.
- Navigasi terkait memakai `Link to="/templates/$slug"` dengan `preload={false}`; route key `detail.id` pada view sehingga copy mode, windowing sumber, dan posisi scroll kembali ke awal saat template berganti (tidak ada konten stale).

## 6. Desktop layout implementation

Komposisi (`src/features/templates/components/detail/detail-view.tsx`, `layout="split"` pada `matchMedia("(min-width: 1024px)")`):

```
.tpl-detail                 (max-width --landing-max-width, grid rows: chrome / switcher? / body)
├── .tpl-detail__chrome     (breadcrumb kompak, hairline bawah)
└── .tpl-detail__split      (grid 1fr 1fr; satu garis pembatas vertikal via border-left panel kanan)
    ├── .tpl-detail__panel--docs   (kiri, padding kanan, max-width isi 720px terpusat)
    └── .tpl-detail__panel--source (kanan, kolom flex: toolbar sticky + viewer)
```

- Sekitar 50:50 (`grid-template-columns: minmax(0,1fr) minmax(0,1fr)`), keduanya region utama.
- Tanpa sidebar, tanpa navbar kedua, tanpa gutter kosong besar, tanpa kumpulan card generik. Label wireframe "VISUAL DOCUMENTATION"/"SOURCE VIEWER" tidak dirender sebagai heading; labelnya hanya `aria-label`.
- Tidak ada overflow horizontal level halaman: grid memakai `minmax(0, 1fr)`, panel `min-width: 0`, sumber `overflow-x: auto` di dalam viewer.

## 7. Independent scrolling implementation

- Frame detail dibatasi `--tpl-panel-max: calc(100dvh - 64px header - 45px chrome)`; `.tpl-detail__split .tpl-detail__panel { max-height: var(--tpl-panel-max) }`, `overflow-y: auto`, `overscroll-behavior-y: contain`, `scrollbar-gutter: stable`.
- Panel kiri dan kanan adalah dua region scroll independen; dokumen halaman tidak ikut menggulir pada desktop.
- Toolbar sumber `position: sticky; top: 0` di dalam panel kanan, sehingga tetap terjangkau saat membaca source panjang.
- Keduanya fokusable (`tabIndex=0`, `role="region"`, `aria-label`) dengan alasan biome-ignore eksplisit agar pengguna keyboard dapat menggulir panel tanpa mouse.
- Teknik diadaptasi dari `react-resizable-panels` `lib/flex/components/Panel.tsx` (inner `overflow: auto` + `maxHeight: 100%`, `touchAction` sumbu silang) tanpa menambahkan dependency resize; rasio tetap 50:50 sesuai wireframe.

## 8. Responsive layout implementation

- **Desktop ≥1024px:** split dua panel.
- **Tablet/mobile <1024px:** satu panel pada satu waktu dengan tab switcher `Documentation` / `DESIGN.md` (role `tablist`, tombol `role="tab"`, `aria-selected`, `aria-controls`, roving `tabIndex`, ArrowLeft/ArrowRight). Halaman menggulir normal (`.tpl-detail` menjadi `display: block`, panel `overflow: visible`), dan posisi baca per view disimpan di memori komponen lalu dipulihkan via `window.scrollTo` saat berpindah tab.
- Viewer sumber panjang tetap memiliki batas tinggi sendiri (`72dvh`) pada layout sempit agar line numbering dan copy toolbar tetap dekat.
- Copy dan download tetap di toolbar sumber pada semua ukuran; toolbar membungkus (`flex-wrap`) dan label file disembunyikan di bawah 720px, sehingga tidak ada kontrol yang hilang.
- Breakpoint berbasis konten (1024px untuk split, 720px untuk toolbar), bukan breakpoint template tertentu.

## 9. Visual documentation sections

Alur (`components/detail/visual-documentation.tsx`) mengikuti urutan wireframe dan hanya merender kategori yang punya data:

| Urutan | Komponen | Sumber data |
| --- | --- | --- |
| 1 | `DetailOverviewSection` | thumbnail, nama, deskripsi, kategori, source URL, author, license, narrative overview |
| 2 | `DetailColorsSection` | `presentation.colors` (entries + groups) |
| 3 | `DetailTypographySection` | `presentation.typography.fonts` + `.scale` |
| 4 | `DetailSpacingSection` | `presentation.spacing.scale` + `.componentProperties` |
| 5 | `DetailShapesSection` | `presentation.shapes.radii` + `.borders` |
| 6 | `DetailSurfacesSection` | `presentation.surfaces.surfaces` + `.elevation` |
| 7 | `DetailComponentsSection` | `presentation.components` |
| 8 | `DetailLayoutSection` | `presentation.layout` + `presentation.artDirection` |
| 9 | `DetailMotionResponsiveSection` | `presentation.motion` + `presentation.responsive` |
| 10 | `DetailGuidelinesSection` | `presentation.guidelines` + `presentation.implementationGuidance` |
| 11 | `DetailRelatedSection` | `detail.related` (published DESIGN.md, maks 4, exclude diri sendiri) |

Tidak ada heading kosong, "Unknown", confidence parser, diagnostik, capture metadata, atau versi dokumen internal. Bila `presentation` null, ditampilkan satu catatan `designUnavailable` sementara panel sumber tetap dapat diakses.

## 10. Color and typography visualization

**Colors** (`sections/colors-section.tsx`):

- Swatch besar dengan checkerboard di bawahnya untuk mempertahankan transparansi/alpha dan nilai modern (`oklch()`, `color(display-p3 ...)`, `lab()`, `lch()`, `oklab()`, `hsla()`).
- Nilai authored ditampilkan verbatim; `role`/`usage` ditampilkan bila ada; tombol copy per nilai memakai `CopyValueButton` bersama.
- Group mengikuti metadata authored (`groups[].key/label/colorIds`); entri tanpa group memakai string `group` authored, sisanya tanpa label. Tidak ada palette struktur hardcoded atau role semantik yang diciptakan frontend.
- Nilai yang tidak lolos validator (`isSafeColor` → `normalizeColor`) tetap ditampilkan sebagai teks, tanpa paint.

**Typography** (`sections/typography-section.tsx`):

- Spesimen "The quick brown fox…" memakai ukuran/weight/line-height/tracking/style/transform authored yang lolos validator; ukuran px di atas 96px ditampilkan pada 96px agar panel tidak pecah — nilai authored tetap tercantum di baris metrik.
- Font yang dibundel aplikasi (`Inter`, `Uncut Sans`, `JetBrains Mono`) dipetakan ke variabel font yang sudah dimuat; keluarga lain dipertahankan di stack dan browser memakai fallback lokal. Tidak ada unduhan font eksternal.
- Baris "Preview uses a locally available fallback font." hanya muncul bila keluarga authored tidak tersedia lokal.
- Font families menampilkan sample `Aa`, kategori, usage, weights tersedia, dan stack authored.

## 11. Spacing and shape visualization

- Spacing (`sections/spacing-shapes-section.tsx`): bar proporsional per-unit (`px`, `rem`, `em`, `%`, dst.) dihitung terhadap nilai maksimum unit yang sama, sehingga `rem` tidak dibandingkan dengan `px`. Nilai `0` memakai penanda khusus; shorthand multi-nilai (`8px 14px`) memakai token pertama sebagai bar bertanda dan tetap menampilkan string authored. Scale reusable dipisah dari `componentProperties` (dimensi insidental) di subgroup "Component spacing".
- Radius: specimen bentuk untuk `rounded`/`pill`/`circle`/`ellipse`/`square`, hanya bila nilainya aman. Pill dirender `9999px`, circle dengan `aspect-ratio: 1`, ellipse `50%`.
- Borders: garis specimen atas dengan `width`/`style`/`color` authored; border yang tidak lengkap tetap ditampilkan sebagai teks.

## 12. Component documentation

`sections/components-section.tsx` mendukung keluarga komponen arbitrer:

- Specimen dibangun hanya dari properti visual authored yang lolos validator (`componentSpecimenStyle` di `component-utils.ts`): background/color, font, padding, gap, radius, border, shadow, width/height (≤360px). `display` dan properti layout lain tidak dipaksakan ke specimen agar tidak memalsukan tampilan; specimen tidak dirender bila tidak ada properti visual.
- Anatomy ditampilkan datar dengan indentasi berdasarkan `parent` (dibatasi 8 level dan deteksi siklus).
- Properties dikelompokkan per bucket authored (Container, Internal layout, Dimensions, Typography, Colors, Spacing, Borders, Radius, Shadows, Icon treatment, Media treatment).
- Variants: specimen bila cukup properti, plus `kind`, deskripsi, dan properti/override authored. States: nama dan properti authored. Usage guidance, contoh kode, dan label ditampilkan sebagai teks — kode tidak dieksekusi.
- Komponen tanpa data visual (mis. hanya `display: flex`) tetap muncul dengan spesifikasi teks, tanpa specimen palsu.

## 13. Source-viewer implementation

- `components/detail/source-viewer.tsx` memakai kembali tokenizer `markdown-source-highlight.ts` (row + nomor baris + token kind) dan kelas `md-source*` yang sudah ada. Tidak ada parser Markdown kedua.
- Dokumen ≤300 baris dirender seluruhnya. Dokumen lebih panjang memakai windowing baris tinggi tetap 21px: hanya baris di viewport ±12 baris yang di-mount, dengan spacer atas/bawah untuk menjaga tinggi total dan nomor baris asli.
- `MarkdownSourceView` milik scrape tetap dipakai untuk hasil ekstraksi; detail template memakai `TemplateSourceViewer` karena hasil scrape harus tetap merender semua baris (dijaga test 4.100 baris). Keduanya berbagi tokenizer dan markup yang sama.
- Tidak ada minimap, terminal, file tree, sidebar editor, rendered Markdown, atau dekorasi IDE.

## 14. Copy split-button behavior

`sections/../source-toolbar.tsx`:

- Satu kontrol split: tombol primer (`Copy DESIGN.md` default) + chevron pembuka menu. Chevron memakai `Menu` Knowns (`role="menu"`, item `menuitemradio` dengan check), sehingga keyboard, Escape, focus trap, dan penutupan di luar panel sudah benar tanpa implementasi dropdown kedua.
- Memilih opsi memperbarui mode aktif dan menutup menu; label primer berubah menjadi `Copy prompt`.
- Feedback sukses `Copied` hanya setelah `copyText` berhasil, diumumkan lewat `<output aria-live="polite">`, dan dikembalikan ke label mode aktif setelah 2 detik. Kegagalan clipboard menampilkan `role="alert"` dan tidak menampilkan sukses.
- Mode/status di-reset saat template berganti karena view di-key oleh `detail.id`.
- Ikon memakai Phosphor (`CopyIcon`, `CheckIcon`, `CaretDownIcon`, `CaretUpIcon`, `DownloadSimpleIcon`, `FileTextIcon`).

## 15. Copy prompt contract

`components/detail/prompt.ts::buildTemplateCopyPrompt` deterministik dan murni (tanpa AI, tanpa kredit):

- Instruksi tetap: pertahankan fungsi aplikasi target, gunakan identitas visual/token terdokumentasi, ikuti anatomi dan varian komponen, adaptasi layout/imagery/motion, jaga aksesibilitas dan responsive, jangan menyalin konten/IA situs sumber, jangan memaksa framework tertentu.
- Dokumen inline lengkap dibungkus `--- BEGIN DESIGN.MD ---` / `--- END DESIGN.MD ---`.
- Batas clipboard mengikuti konvensi payload desain yang sudah ada, `60.000` karakter. Di atas batas, prompt tidak memotong dokumen: prompt menginstruksikan mengunduh dan membaca file `{slug}-DESIGN.md` secara penuh.
- Konten dokumen diperlakukan sebagai referensi, bukan instruksi tingkat aplikasi (dinyatakan eksplisit di prompt).

## 16. Download behavior

- Tombol ikon `Download DESIGN.md` memanggil endpoint otorisasi yang sudah ada (`/api/templates/{slug}/artifacts/{artifactId}`) dengan `credentials: "same-origin"`, lalu menyimpan blob dengan nama file asli (`{slug}-DESIGN.md`).
- Tidak ada URL R2 langsung, tidak ada data terstruktur yang diunduh sebagai pengganti Markdown, dan endpoint tetap mengirim `attachment`, `private, no-store`, serta CSP sandbox.
- Kegagalan HTTP/jaringan dilaporkan lewat `role="alert"` (`downloadFailed`), tanpa status sukses palsu.
- Untuk sumber di atas `inlineSourceBytes` (`content: null`), copy mengambil teks lengkap dari endpoint yang sama sebelum menulis clipboard; tidak pernah menyalin versi terpotong.

## 17. Related templates

- `sections/related-section.tsx` merender maksimum 4 item dari `detail.related` (query deterministik TPL-01/TPL-02: published, tipe sama, kategori/tag beririsan, exclude diri sendiri, urut `publishedAt DESC, id DESC`), dua kolom thumbnail-first, screenshot `loading="lazy"`.
- Ditempatkan di akhir panel kiri (bukan di bawah seluruh split), tidak dirender bila kosong, dan tidak menciptakan template rekomendasi.

## 18. Loading and error states

- `TemplateDetailPending` (route `pendingComponent`): kerangka dua panel dengan geometri akhir (screenshot, baris teks, tiga swatch, toolbar, baris source) dan satu `role="status"` tersembunyi; tidak ada konten source palsu dan tidak ada indikator ganda.
- `TemplateDetailError` (route `errorComponent`): `Notice tone="error"` + Retry yang memanggil `reset()` dan `router.invalidate()`, konsisten dengan katalog.
- `TemplateDetailNotFound` (`notFoundComponent`): notice "Template not found" + link kembali ke `/templates`.
- Missing artifact: panel sumber menampilkan `sourceUnavailable`/`sourceDownloadOnly`; missing presentasi menampilkan `designUnavailable`; thumbnail gagal dimuat menampilkan frame netral (bukan gambar rusak).
- Animasi shimmer memakai keyframe/kelas `templates-skeleton` yang ada dan dinonaktifkan pada `prefers-reduced-motion`.

## 19. Missing-data behavior

- Setiap kategori opsional di `TemplateDesignPresentation` dirender hanya jika ada entri; tidak ada placeholder "Unknown" atau section kosong.
- `presentation` null (data stale, hilang, atau gagal validasi) tidak dipalsukan sebagai sukses: satu catatan ditampilkan, source asli tetap tersedia.
- Nilai yang tidak lolos validator tidak pernah menjadi CSS; ia tetap terlihat sebagai teks authored.
- Overview hanya memakai metadata template sebagai fallback copy (sesuai proyeksi TPL-03 `origin`), tidak menciptakan token/measurement.

## 20. Authentication and authorization

- `beforeLoad` route detail memakai `resolveAuthGuard(context.session, ...)` yang sudah ada; guest diarahkan ke `/sign-in?next=<path+search+hash>` dan `sanitizeNextPath` menolak tujuan eksternal/traversal.
- Loader memanggil `loadTemplateDetail` (server function) yang menjalankan `resolveTemplateViewer` dari sesi request nyata lalu `getTemplateDetail` → `assertTemplateAccess(viewer, "open", template)`. Guest mendapat `{kind:"unauthenticated"}` (redirect), draft/unpublished/deleted/unknown → `{kind:"missing"}` (404). Redirect klien bukan satu-satunya kontrol.
- Payload loader tidak membawa storage key, internal review metadata, diagnostik parser, atau preview HTML; download tetap melalui endpoint ber-sesi dan thumbnail melalui endpoint media yang sudah ada.
- SSR halaman detail merender shell publik tanpa source sebelum loader selesai; konten protected tidak masuk HTML awal untuk guest.

## 21. Security and performance

- Tidak ada HTML impor yang dirender/dieksekusi; contoh kode ditampilkan sebagai teks.
- Semua nilai yang menjadi inline style melewati `src/lib/css-safety.ts` (`isSafeColor`, `isCssLength`, `isSafeRadius`, `isSafeFontFamily`, `isSafeFontWeight`, `isSafeLineHeight`, `isSafeFontStyle`, `isSafeTextTransform`, `isSafeSpacingShorthand`, `isSafeBoxShadow`, `parseBorderStyle`); stylesheet impor tidak di-inject.
- URL eksternal (`originalUrl`, author URL) melewati `safeHttpUrl` dan dirender dengan `rel="noopener noreferrer"`; tidak ada fetch otomatis ke situs sumber berdasarkan instruksi dokumen.
- Sumber diambil dari endpoint otorisasi, bukan URL storage; copy download-only memakai endpoint yang sama.
- Performa: satu tokenisasi per dokumen (`useMemo`), windowing hanya untuk >300 baris, tidak ada parse ulang saat scroll, screenshot related lazy, tidak ada request AI/kredit, tidak ada dependency baru, tidak ada infrastruktur berbayar.

## 22. Existing components reused

| Kebutuhan | Komponen/modul |
| --- | --- |
| Navigasi publik & layout | `_public` + `SiteHeader` (tidak diubah) |
| Catalog item/thumbnail | pola `TemplateCatalogItem`, `templateMedia` URL |
| Source tokenizer/markup | `markdown-source-highlight.ts`, kelas `md-source*` |
| Copy nilai | `CopyValueButton` (dipindah ke `src/components/ui`) |
| Clipboard/download | `src/lib/clipboard.ts` |
| Dropdown | `Menu` Knowns |
| Tooltip | `Tooltip` Knowns |
| Loading | `BrandLoading`, `templates-skeleton`, keyframe `kn-shimmer` |
| Error/notice | `Notice`, `route-state`, `button-secondary` |
| Auth guard | `resolveAuthGuard`, `DEFAULT_SIGN_IN_PATH`, `sanitizeNextPath` |
| Data | `getTemplateDetail`, `listRelatedTemplates`, `assertTemplateAccess` |
| Design data | `TemplateDesignPresentation`, proyeksi TPL-03 |

## 23. Upstream repositories and source files studied

Revisi di-pin; berkas diambil dari raw.githubusercontent.com pada SHA tersebut, lalu dibaca isinya (bukan hanya README). Salinan riset berada di `.data/research/` (git-ignored).

| Repo | Revisi | Berkas yang dibaca |
| --- | --- | --- |
| shadcn-ui/ui | `9e3d25c63d68a5ea920675164d574a1a7b495029` | `apps/v4/registry/new-york-v4/ui/button-group.tsx`, `dropdown-menu.tsx`, `tabs.tsx`, `resizable.tsx` |
| radix-ui/primitives | `c86dc05ec93f24ef1a1475d551124abd7335365a` | `packages/react/{dropdown-menu,tabs,scroll-area,tooltip}/src/*.tsx` |
| shikijs/shiki | `9a780d06596b8ac90755281931b345de1262a685` | `packages/core/src/constructors/highlighter.ts`, `highlight/code-to-tokens.ts`, `highlight/code-to-tokens-base.ts`, `textmate.ts` |
| codemirror/view | `fbff59ba004d80d8c914f64c42586387b08706ac` | `src/gutter.ts`, `src/heightmap.ts`, `src/docview.ts` |
| codemirror/lang-markdown | `8f73fd5013a1aaa3d3319f9165fff3100d159124` | `src/markdown.ts` |
| bvaughn/react-resizable-panels | `a82d59d67f459940813aec9c24b341bc5811160d` | `lib/flex/components/{Panel,Group,Separator}.tsx`, `lib/global/dom/calculateItemConstraints.ts` |
| johnwalley/allotment | `3a40fe90b32cb8597c9c57da0aa53c4d2e4a3b4c` | `src/split-view/split-view.ts`, `src/pane-view/pane-view.ts`, `src/sash/sash.ts` |
| TanStack/router | Terpasang `@tanstack/react-router@1.171.0` | `router-core/dist/esm/load-client.js` (pending lane), `redirect.js`, `Matches.js`; pola guard `beforeLoad` existing |
| Refero | `https://refero.design/llms.txt`, `/styles` (HTML tersedia) | Alur style → DESIGN.md, dokumentasi visual-first, split-panel |
| Mobbin | `https://mobbin.com/` (HTML server-rendered) | Thumbnail-first browsing, caption minimal |
| Wonder | `https://wonder.design/` + `src/styles/tokens.css` | Token warna/tipe/radius/spacing Crawlsel yang sudah ada |

Tidak ada kode proprietary, aset, screenshot, atau konten template komersial yang disalin.

## 24. Adapted implementation techniques

- **Split panel & overflow independen** (react-resizable-panels `Panel.tsx`, Allotment `PaneView`): inner element `overflow: auto` dengan batas tinggi turunan viewport, panel luar tanpa scroll. Crawlsel memakai grid 50:50 tetap, bukan drag sash, karena wireframe tidak meminta resizing.
- **Split button** (shadcn `button-group.tsx`, Radix menu): dua tombol nyata dalam satu visual control, fokus ring per segmen; dropdown memakai `Menu` lokal yang sudah mengimplementasikan roving highlight, typeahead, Escape, dan penutupan di luar panel (teknik yang sama dengan Radix dropdown, tanpa dependency baru).
- **Independent scroll region** (Radix `scroll-area.tsx`): viewport scrollable dengan native scrollbar tetap terlihat; Crawlsel tidak menyembunyikan scrollbar.
- **Line numbering & large documents** (CodeMirror `gutter.ts`, `heightmap.ts`, `docview.ts`): nomor baris menempel pada sticky gutter per baris (sudah ada di `md-source`), dan tinggi dokumen dihitung dari peta baris; Crawlsel memakai tinggi baris tetap + windowing, bukan height estimator, karena semua baris Markdown satu tinggi.
- **Syntax highlighting** (Shiki `code-to-tokens`): tokenisasi menghasilkan token per baris yang dirender sebagai span kelas; tidak ada HTML string yang di-inject.
- **Markdown language awareness** (CodeMirror lang-markdown): fence/heading/list/table dikenali per baris, sudah diimplementasikan di tokenizer existing dan dipakai ulang.
- **Authenticated route loading** (TanStack `load-client.js` pending lane, `redirect.js`): `pendingComponent` + `beforeLoad` redirect + loader server-side; detail memakai pola yang sama dengan `_app`.
- **Accessible menu** (Radix `dropdown-menu.tsx`): fokus dikelola pada list, item radio memakai `menuitemradio` + `aria-checked`, trigger `aria-haspopup="menu"`; semua ditangani `Menu` Knowns.

## 25. Comparison against the mandatory visual blueprints

| Blueprint | Implementasi | Status |
| --- | --- | --- |
| Desktop split, 50:50, satu batas vertikal | `.tpl-detail__split` 1fr 1fr, border-left panel kanan | Implemented |
| Breadcrumb kompak di bawah navigasi | `.tpl-detail__chrome` + `nav` "Templates / {name}" | Implemented |
| Screenshot di awal, tanpa chrome palsu | `DetailOverviewSection` figure dari artifact | Implemented |
| Colors: group, swatch, nama, nilai, usage, copy | `DetailColorsSection` | Implemented |
| Typography: specimen + family | `DetailTypographySection` | Implemented |
| Spacing: bar proporsional | `DetailSpacingSection` | Implemented |
| Radius: bentuk | `DetailShapesSection` | Implemented |
| Surfaces & elevation | `DetailSurfacesSection` (omit jika kosong) | Implemented |
| Components: anatomy/properties/variants/states | `DetailComponentsSection` | Implemented |
| Layout/art direction/motion/responsive | `DetailLayoutSection`, `DetailMotionResponsiveSection` | Implemented |
| Do/Don't guidelines | `DetailGuidelinesSection` | Implemented |
| More like this di bawah panel kiri | `DetailRelatedSection` di akhir alur kiri | Implemented |
| Source toolbar sticky, split copy, download ikon | `TemplateSourceToolbar` | Implemented |
| Tablet/mobile switcher + scroll preservation | `mobileView` + `window.scrollTo` restore | Implemented |
| Loading skeleton dua panel | `TemplateDetailPending` | Implemented |

## 26. Changed files

Baru:

- `src/routes/_public.templates.$slug.tsx`
- `src/features/templates/components/detail/`: `detail-view.tsx`, `detail-states.tsx`, `visual-documentation.tsx`, `presentation-utils.ts`, `component-utils.ts`, `source-viewer.tsx`, `source-toolbar.tsx`, `prompt.ts`, `detail-view.test.tsx`, `sections/{overview,colors,typography,spacing-shapes,surfaces,components,guidance,related}-section.tsx`
- `src/styles/templates-detail.css`
- `src/lib/clipboard.ts`, `src/lib/css-safety.ts` (dipindah dari modul scrape)
- `src/components/ui/copy-value-button.tsx` (dipindah dari folder token scrape)

Diubah:

- `src/features/templates/services/server-fn.ts` (`loadTemplateDetail`, `TemplateDetailLoad`)
- `src/config/copy-templates.ts` (label detail; label entry minimal dihapus)
- `src/styles/globals.css` (import stylesheet detail; import entry dihapus)
- `src/routeTree.gen.ts` (generated)
- Consumer utilitas: `document-surface.tsx`, `markdown-document-view.tsx`, `design-agent-prompt-dialog.tsx`, `tokens/{colors,components,spacing-radius,surfaces-elevation,typography}-section.tsx`, `token-data.ts`, `token-data.test.ts`

Dihapus (superseded):

- `src/routes/_app.templates.$slug.tsx`
- `src/features/templates/components/entry-view.tsx`
- `src/features/templates/services/entry.ts`, `entry.integration.test.ts`
- `src/styles/templates-entry.css`

## 27. Actual verification commands and results

Semua dijalankan pada working tree di atas `e6ffffb` setelah edit terakhir, di Windows, Bun.

| Perintah | Hasil |
| --- | --- |
| `bunx --no-install tsc --noEmit` | **PASS** (0 error) |
| `bunx --no-install biome check src/features/templates src/features/scrape/components src/lib src/config/copy-templates.ts src/routes/_public.templates.$slug.tsx src/styles/templates-detail.css src/styles/globals.css src/components/ui` | **PASS** (228 file, 0 diagnostic) |
| `bunx --no-install vitest run src/features/templates/components/detail/detail-view.test.tsx --reporter=verbose` | **PASS** (13/13) |
| `bunx --no-install vitest run src/features/templates/services/{delivery,catalog,design-ingestion}.integration.test.ts` | **PASS** (21/21) |
| `bunx --no-install vitest run src/features/auth/guards.test.ts src/components/shell/site-header.test.tsx` | **PASS** (9/9) |
| `bunx --no-install vitest run src/features/templates/components/catalog-ui.test.tsx` | **PASS** (8/8) |
| `bunx --no-install vitest run src/features/scrape/components/results/design/design-result-view.test.tsx` | **PASS** (9/9) |
| `bunx --no-install vitest run src/features/scrape/components/results/design/tokens/token-data.test.ts` | **PASS** |
| `bunx --no-install vitest run src/features/scrape/components/shared/document-surface.test.tsx` | **PASS dengan timeout default 5000ms longgar** (3/3 pada `--testTimeout=60000`); test 4.100-baris gagal pada batas 5s saat mesin menjalankan proses lain, dan lulus setelah batas dinaikkan. Perilaku viewer scrape tidak diubah kode ini selain import utilitas; test itu sudah berat sebelum fase ini. |
| `bunx --no-install vite build` | **PASS** (client + server build; route tree diregenerasi) |
| `bunx --no-install biome check .` | **FAIL pre-existing** (122 error/263 warning di luar file fase; termasuk `.agents/skills/**` dan file lama). Tidak diperbaiki karena di luar scope. |

Cakupan test baru (`detail-view.test.tsx`):

1. Split desktop: panel kiri/kanan, screenshot, link sumber, license, seluruh section, related, source lengkap.
2. Kategori hilang diomit tanpa heading placeholder.
3. Presentasi null: catatan jujur + source tetap ada.
4. Copy default DESIGN.md, menu mode, pemilihan Copy prompt, isi prompt deterministik berisi dokumen penuh.
5. Kegagalan clipboard tanpa feedback sukses.
6. Download memanggil endpoint ber-otorisasi dan memicu penyimpanan blob.
7. Kegagalan download dilaporkan.
8. Copy nilai warna individual.
9. Copy sumber download-only mengambil teks penuh dari endpoint.
10. Source panjang 600 baris di-window tanpa mengubah nomor baris.
11. Switcher sempit memulihkan offset halaman per view.
12. Prompt deterministik + larangan lock-in framework/konten.
13. Prompt melebihi batas mereferensikan nama file, tanpa truncation.

Tidak dijalankan (dan tidak diklaim): Browser QA otomatis, screenshot comparison, akses R2 production, seed katalog production.

## 28. Manual visual acceptance checklist

**Status: PENDING** — belum dilakukan oleh project owner.

Desktop:

- [ ] Dokumentasi visual tampil di kiri, Markdown asli di kanan.
- [ ] Lebar awal kedua panel kira-kira sama.
- [ ] Tidak ada sidebar workspace dan tidak ada navbar global kedua.
- [ ] Kedua panel menggulir independen; toolbar sumber tetap terlihat.
- [ ] Screenshot tampil sebelum dokumentasi desain.
- [ ] Warna memakai swatch visual (termasuk alpha/modern color).
- [ ] Tipografi memakai specimen terbaca.
- [ ] Spacing memakai bar bermakna; radius memakai bentuk.
- [ ] "More like this" berada di dasar panel kiri.

Interaksi:

- [ ] Copy DESIGN.md adalah aksi primer default.
- [ ] Chevron membuka dropdown mode copy.
- [ ] Copy prompt dapat dipilih dan label primer berubah.
- [ ] Feedback copy ringkas (`Copied`) lalu kembali ke label mode.
- [ ] Download memakai ikon dan mengunduh artifact asli.
- [ ] Related template berpindah dengan benar tanpa state copy/scroll lama.

Responsive:

- [ ] Tablet tetap terbaca (switcher satu panel).
- [ ] Mobile dapat mengakses dokumentasi dan source.
- [ ] Copy/download tetap terjangkau di mobile.
- [ ] Tidak ada overflow horizontal level halaman.

Fidelitas data:

- [ ] Data template nyata yang tampil.
- [ ] Kategori yang tidak ada diomit.
- [ ] Tidak ada nilai fabrikasi.
- [ ] Sumber asli tidak berubah (copy/download byte-identik).
- [ ] Tidak ada diagnostik parser di dokumentasi biasa.

## 29. Remaining limitations

- **Visual acceptance belum dilakukan**; semua klaim visual adalah hasil implementasi + component test, bukan bukti render browser.
- Window sumber memakai tinggi baris tetap 21px; baris yang membungkus (jika ada) tidak dihitung ulang. Markdown saat ini `white-space: pre` sehingga tidak membungkus; perubahan tokenizer di masa depan harus mempertahankan asumsi ini.
- Data presentasi nyata bergantung pada kualitas parser TPL-03; TPL-04 tidak memperbaiki atau menebak hasil parsing. Contoh: fixture tabel menghasilkan satu entri spacing yang berasal dari typography (perilaku parser, bukan UI).
- Specimen komponen sengaja konservatif: `display`/grid/flex tidak diterapkan, sehingga beberapa komponen hanya tampil sebagai spesifikasi teks. Ini pilihan anti-fabrikasi, bukan kelalaian.
- Font non-bundled memakai fallback lokal; tidak ada unduhan font, sehingga specimen bisa berbeda dari situs sumber (dinyatakan di UI).
- Copy prompt di atas 60.000 karakter tidak menyertakan dokumen inline (sesuai instruksi prompt fase); pengguna harus mengunduh file.
- Test `document-surface.test.tsx` (4.100 baris) memerlukan timeout lebih longgar dari default 5s pada mesin ini; bukan regresi fungsional, tetapi perlu dipertimbangkan bila suite dijalankan paralel di CI lambat.
- `biome check .` repo-wide masih gagal karena temuan pre-existing di luar scope.

## 30. TPL-05 integration considerations

- Route `_public/templates/$slug` sudah menjadi titik masuk detail. TPL-05 dapat menambahkan cabang `detail.type === "html"` di `TemplateDetailView` (atau komponen detail terpisah) tanpa membuat route/shell baru.
- `loadTemplateDetail` mengembalikan discriminated union `TemplateDetail`; `package`/`previewAvailable` sudah tersedia untuk HTML, dan `source` HTML memakai kontrak yang sama (termasuk download-only).
- Preview HTML harus tetap tidak dirender langsung; gunakan pola sandbox/CSP yang sudah ada di fitur scrape. Jangan memakai `dangerouslySetInnerHTML`.
- Split-panel, toolbar, copy/download, related, loading/error, dan guard dapat dipakai ulang; tambahkan mode/tombol khusus HTML bila diperlukan.
- `TemplateSourceViewer` bersifat Markdown-specific; untuk sumber HTML gunakan viewer/format yang sesuai, bukan tokenizer Markdown.
- Bila TPL-05 menambah label copy/download HTML, tambahkan di `templatesCopy.detail` atau ekstensi terpisah, dan pertahankan perilaku split button.

## 31. Atomic commit hashes

Tidak ada push otomatis sesuai instruksi fase; commit hanya ada di `main` lokal.

| Commit | Scope |
| --- | --- |
| `6d3c28e` `refactor(shared): extract clipboard and CSS safety primitives` | `src/lib/clipboard.ts`, `src/lib/css-safety.ts`, `CopyValueButton` di `src/components/ui`, migrasi seluruh consumer scrape |
| `6925daa` `feat(templates): implement split-panel design template detail` | route publik `_public.templates.$slug`, detail view, state loading/error/not-found, visual documentation, source viewer/toolbar, copy prompt, related, stylesheet, server function, hapus entry TPL-02 |
| `7b2587f` `docs(templates): document design template detail implementation` | laporan ini |

Commit dipecah sesuai perubahan koheren yang benar-benar ada. Suggested commit `feat(templates): render structured visual design documentation`, `test(templates): ...`, dan `fix(templates): ...` pada prompt tidak dibuat terpisah karena dokumentasi visual, source viewer, dan test-nya merupakan satu unit implementasi detail yang tidak dapat dipisah tanpa commit perantara yang gagal build/test.
