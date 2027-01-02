# TPL-05 — Interactive HTML Template Detail Experience

## 1. Executive summary dan status fase

Crawlsel membuka template HTML sebagai website asli yang terisolasi, melalui route detail Templates yang sudah ada. Preview mendominasi halaman, mendukung tiga CSS viewport riil, source HTML read-only, aksi Copy HTML / Copy prompt, unduhan asli, expand, preview tab baru, dan related templates dari katalog published.

**COMPLETE untuk implementasi dan verifikasi teknis TPL-05.** Manual visual acceptance **PENDING**, sesuai batas TPL-05. Implementasi memakai fixture original, PostgreSQL test database dan filesystem artifact store. Pengujian Chromium terbatas pada kontrak dokumen fixture tanpa menjalankan aplikasi, akses website eksternal, atau screenshot comparison.

## 2. Initial repository state dan prerequisite verification

- Branch awal `main`, HEAD `f79745cc856f4546bf7047aee89748c74fd94c3d`, awalnya 0 ahead / 0 behind terhadap tracking ref `origin/main`.
- `docs/prompts/p1.md`, `p2.md`, `p3.md`, dan `p5.md` sudah memiliki perubahan lokal milik user. Tidak dimasukkan ke commit fase.
- Bun 1.3.14, React 19.3.1, TanStack Router 1.171.0, TanStack Start 1.170.1, Playwright 1.62.0, css-tree 3.2.1, js-beautify 2.0.3, Drizzle 0.45.4, Zod 4.6.7, Vitest 5.1.2, Biome 2.6.11. `package.json` dan lockfile diperiksa. Tidak ada dependency atau migration baru.

Laporan dan implementasi yang diperiksa:

| Prasyarat | Source aktual dan hasil audit |
| --- | --- |
| TPL-01 | `src/db/schema/templates.ts`, `services/access.ts`, `artifacts.ts`, `artifact-rules.ts`, `lifecycle.ts`, `detail.ts`, `http.ts`. Artifact terpisah, versi active, hash SHA-256, private storage, aturan open untuk member-published/admin, publikasi gagal tertutup bila validator absen. HTML preview delivery dan validator HTML merupakan integrasi yang perlu diselesaikan di TPL-05. |
| TPL-02 | `_public.tsx`, `_public.templates.index.tsx`, `catalog.ts`, `catalog-item.tsx`, `catalog-search.ts`. Katalog publik sudah menautkan slug dan menyimpan tipe lewat query. |
| TPL-03 | `publication.ts`, `design-validator.ts`, `design-projection.ts`, ingestion dan parser Markdown. Validator DESIGN.md terdaftar; kontrak presentasi DESIGN.md tetap dipakai. |
| TPL-04 | `_public.templates.$slug.tsx`, `detail-view.tsx`, `source-toolbar.tsx`, `source-viewer.tsx`, `lib/clipboard.ts`. Guard dan loader server tersedia, copy split-button tersedia, HTML sebelumnya jatuh ke tampilan dokumentasi DESIGN.md. |
| FIX-01 | `scrape/services/html/preview-document.ts`, `preview-assets.ts`, `preview.ts`, `preview-policy.ts`, `css-rewrite.ts`. Pipeline self-contained, sanitasi, inlining dan CSP yang dipakai kembali. |
| FIX-06 | `HtmlPreviewFrame`, `preview-http.ts`, `use-html-preview.ts`. Ukuran iframe dan skala presentasi terpisah. Preview scrape tetap owner-scoped. |
| FIX-09 | `HtmlSourcePanel`, `HtmlSourceViewport`, `useFormattedHtmlSource`, `html-source-lines.ts`, `html-source-scan.ts`. Viewer read-only, display-only formatting, line index, virtualization dan sumber asli. |

Laporan `docs/TPL-01-templates-architecture-and-authorization.md` sampai `docs/TPL-04-design-md-template-detail.md` serta tiga laporan FIX di atas dibaca bersama source. Status laporan lama tidak dijadikan bukti implementasi baru.

## 3. Route architecture, authenticated loading dan navigation

Route aktual `/templates/$slug` dipertahankan agar link katalog, direct navigation, refresh, history dan related templates memiliki kontrak yang konsisten. `TemplateDetailPage` memilih `HtmlTemplateDetail` ketika detail terverifikasi bertipe `html`; DESIGN.md tetap memakai `TemplateDetailView`. Route HTML dikunci dengan identitas dan revisi detail sehingga navigasi template atau revisi menginisialisasi ulang device, preview, copy mode, source dan scroll state.

`beforeLoad` memakai `resolveAuthGuard` dengan lokasi lengkap sebagai safe return destination. `loadTemplateDetail` kembali menentukan viewer melalui session server. Public layout hanya menampilkan `SiteHeader` biasa pada katalog dan detail DESIGN.md. HTML detail memiliki satu header ringkas dengan `BrandLogo`, tautan Templates kembali ke `?type=html`, serta nama aktual. Tidak ada sidebar workspace.

`GET /api/templates/$slug/preview` di `src/routes/api/templates/$slug.preview.ts` menangani dua representasi:
- Default: hasil sanitasi sebagai `text/plain; charset=utf-8` untuk di-fetch ke iframe `srcDoc`.
- `?standalone=1`: shell HTML tepercaya yang hanya memiliki iframe ber-sandbox dan ukuran viewport alami.

## 4. Preview-first composition dan host responsiveness

`html-detail.tsx` / `templates-html-detail.css` menggunakan grid desktop `minmax(0, 78fr) minmax(248px, 22fr)`, dengan gap mengikuti ukuran host. Preview memiliki tinggi berdasarkan viewport host; panel kanan hanya title, category, description, aksi resource, metadata yang tersedia dan catatan kemampuan preview. Tidak ada fake browser chrome, device bezel, hero, badge dekoratif atau Open preview di panel kanan.

Pada host <=1040 px, grid menjadi satu kolom, preview di atas panel informasi. Pada <=420 px toolbar tetap memiliki target sentuh 44 px tinggi; ukuran iframe dipengaruhi preset dan ruang host, bukan manipulasi isi template. Related templates berada setelah komposisi utama. Theme memakai token permukaan, border, typography, focus ring dan primary purple Crawlsel. Canvas dan kontrol memiliki motion singkat dan menghormati prefers-reduced-motion.

Loading preview mempertahankan ruang utama, memakai satu status nyata. Preview unavailable menampilkan state ringkas dan Retry jika artifact preview tercatat. Source/copy/download yang tersedia tetap dapat digunakan. Retry hanya mengulang request stored resource. Optional metadata dihilangkan bila tidak ada.

## 5. HTML artifact integration dan secure preview architecture

`handleTemplatePreviewRequest`:
1. Resolve viewer dari session, temukan template dari slug, terapkan `assertTemplateAccess(viewer, "open", template)` dan pastikan tipe HTML.
2. Ambil artifact active milik template. Baca `html_preview` dan supporting asset yang dapat ditampung dalam batas 10 MB melalui `readTemplateArtifact`, yang memverifikasi ukuran dan SHA-256.
3. `prepareTemplatePreview` memakai sanitizer existing. Resolve path hanya terhadap manifest active asset dari template yang sama. CSS link dan @import di-inline, media/layer/supports memakai `wrapCssImport` yang juga dipakai extraction, font/image/srcset menjadi data URL. Siklus import dan penggunaan byte dibatasi. Asset yang hilang dilewati. URL luar tidak di-fetch; tidak ada re-scrape.
4. CSP disisipkan sebelum dokumen untrusted, `sandbox=""`, `referrerPolicy="no-referrer"` dipasang oleh host. `templateRouteSecurityPolicies` memasang CSP host default none, X-Frame-Options DENY, COOP same-origin dan no-referrer. Response protected private/no-store serta nosniff.

`sanitizePreviewHtml` membuang script, handler, remote stylesheet/image, meta refresh, active embed, base, form action dan navigation target yang tidak aman. Link eksternal inert, fragment lokal dipertahankan. Preview tidak dapat membaca cookies/local storage parent, melakukan network request, membuka popup, submit form, navigasi top-level, atau menjalankan script. SVG sebagai data image dan CSS hanya menggunakan konteks yang diizinkan. Sandbox dan CSP berlaku bersama.

Standalone host `standalonePreviewDocument` meng-escape seluruh HTML sebagai nilai atribut srcdoc; shell tidak mempunyai navbar, panel, toolbar, branding, related content atau script. Link toolbar memiliki `target="_blank"` dan `rel="noopener noreferrer"`. Guest mendapat 401, member untuk draft/unpublished/wrong type 404, admin mengikuti aturan open yang sudah ada. UI detail guest kembali melalui sign-in guard. Tidak ada URL R2 terbuka.

`PUBLICATION_VALIDATORS.html` kini memvalidasi dokumen source dan preview lengkap serta persiapan preview bounded. Existing lifecycle tetap memeriksa required artifact, metadata, license dan redistribusi, seluruh hash, lalu recheck revision dalam transaksi. ZIP optional divalidasi struktur central directory, local header, end record dan batas compressed data saat upload serta publication. File tetap opaque download tanpa unzip. Source dan preview tetap berbeda artifact; transformasi preview tidak menimpa source.

## 6. Desktop, tablet, mobile dan viewport scaling

`template-preview-frame.tsx` / `calculateTemplateViewport`:

| Preset | CSS width |
| --- | ---: |
| Desktop (default) | 1440 px |
| Tablet | 768 px |
| Mobile | 390 px |

`ResizeObserver` mengukur stage yang sudah dikurangi toolbar inset. Algorithm `scale = min(1, max(1, availableWidth) / viewportWidth)`, `viewportHeight = ceil(availableHeight / scale)`. Wrapper mendapat lebar dan tinggi yang sudah dikalikan skala; iframe absolute mendapatkan CSS width/height asli dan transform scale, origin kiri atas. Canvas terpusat, tidak mengubah layout parent; scroll document tetap di iframe. Resize host, preset, expand dan kembali dari code mode diukur ulang. Width transition hanya pada canvas dan dihentikan untuk reduced motion.

Device selection memperbarui width iframe yang sama, sehingga media queries mengevaluasi CSS viewport baru dan iframe tidak di-remount. Dokumen nonresponsive menampilkan layout aktualnya. Kontrol tidak menyatakan semua template responsive.

## 7. Floating toolbar, code mode dan expanded preview

Toolbar di dalam region preview, terpusat di safe inset bawah. Urutan Desktop, Tablet, Mobile, separator, Code, Expand/Exit, Open preview. Semua memakai Phosphor icon, accessible name, Tooltip existing, selected state dan focus visible. Toolbar berada di luar srcdoc dan tidak tertutup website scroll.

Code toggle menampilkan `HtmlSourcePanel` yang sama dengan FIX-09; panel informasi tetap tersedia pada detail normal. Device diingat saat Code aktif dan memilih device langsung kembali ke preview. Source panel dipertahankan setelah pertama dibuka, termasuk scroll state jika memungkinkan, serta Original/Formatted display-only dan aligned line number. Format dilakukan worker dengan timeout; jika worker tidak tersedia, dokumen besar memakai Original, menjaga UI responsif. Scan line state kini membatasi pencarian pada baris yang sedang diindeks. Untuk HTML template dengan jumlah baris melebihi batas tinggi DOM, kontrol Previous/Next lines membuka semua segmen dengan nomor baris asli. Source lengkap dapat disalin dan diunduh pada setiap kasus.

Expand memakai native in-app modal dialog ketika tersedia dengan fallback fixed expanded view. Iframe dan state device/code tetap dalam DOM. Surrounding content disembunyikan, toolbar tetap ada, Exit dan Escape memulihkan layout dan fokus, scroll lock dilepas saat keluar/unmount. Standalone tab adalah aksi terpisah.

## 8. Template information, copy split-button, prompt dan download

`InfoPanel` memakai nama, category, short description, source, author dan license riil ketika tersedia. Actual format HTML atau HTML + ZIP sesuai artifact. Untuk asset terpisah tanpa ZIP, tautan unduhan authorized per manifest path tersedia. Catatan copy menjelaskan primary HTML saja saat ada supporting files.

Reuse `TemplateSourceToolbar`, `Menu`, `Tooltip`, `copyText`, `downloadBlobFile`. Default Copy HTML, chevron memilih Copy prompt dan menutup menu, primary mengeksekusi mode aktif, success hanya setelah clipboard berhasil, feedback sementara dan failure terkontrol. Reset saat template berganti. `useTemplateDocument` cache dan deduplicate source/preview, membaca source di atas inline limit tanpa truncation menggunakan TextDecoder UTF-8 termasuk BOM. Abort request saat unmount.

`buildHtmlCopyPrompt` deterministik. Isi memuat fungsi target, HTML/CSS, visual hierarchy, typography, colors/spacing, components, responsivitas, adaptasi arsitektur proyek, authorized assets dan accessibility. HTML lengkap diapit marker jika muat 60.000 karakter dan single-file. Untuk file besar atau bundled, prompt menyebut filename source/package dan path aktual dari asset manifest. Tidak ada generasi AI, framework lock-in, credit atau internal storage key.

Download HTML memakai `html_source`, Download ZIP memakai `html_package` tersedia dan tervalidasi. Attachment endpoint memeriksa viewer, template ID/slug serta active artifact, SHA-256 dan content type. Original bytes dikirim dengan meaningful slug filename dan CSP attachment. Download tidak membuat archive baru. File ZIP fixture yang valid diverifikasi byte-demi-byte setelah publikasi.

## 9. Related templates dan reuse

`listRelatedTemplates` existing membatasi empat row published jenis template sama, kategori atau tag beririsan, exclude current, order publishedAt dan ID deterministik. `HtmlTemplateDetail` memfilter jenis HTML/current ID sebagai pertahanan rendering. `TemplateCatalogItem` dan grid existing menampilkan thumbnail lazy, link ke detail terautentikasi, category aktual. Section dihilangkan jika kosong. Tidak ada rekomendasi AI.

Komponen/infrastruktur yang dipakai kembali: BrandLogo, Menu, Tooltip (portal dialog-aware), TemplateCatalogItem, TemplateSourceToolbar, clipboard/download helper, HtmlSourcePanel/Viewport, source format worker/index, sanitizer/CSS rewrite, artifact store/access/lifecycle/catalog/guard/server-fn dan security headers middleware.

## 10. Mandatory research dan adaptasi

Referensi visual publik dibaca melalui halaman [MotionSites](https://motionsites.ai/), detail [Skarvo](https://motionsites.ai/design/board-ride-portfolio) dan [Coffee Spiral](https://motionsites.ai/design/coffee-spiral-scroll), [Wonder](https://wonder.design/) dan [Mobbin](https://mobbin.com/). Halaman detail MotionSites memperlihatkan informasi template, copy prompt, code, dan related references. Mobbin memperlihatkan browsing berbasis thumbnail. Wonder digunakan bersama DESIGN.md lokal dan token aplikasi untuk visual identity. Web extraction tidak memperlihatkan geometri/animasi semua kontrol, sehingga blueprint eksplisit p3.md menjadi acuan komposisi. Tidak ditemukan file screenshot referensi dengan nama template/Motion/reference pada pencarian path repository. Tidak ada asset atau kode proprietary yang diambil.

Source upstream dibaca dari GitHub tree dan raw source pada revision yang tercatat. Teknik diadaptasi ke source existing Crawlsel tanpa memasang package baru atau mengimpor kode proprietary.

| Repository dan revision | Path / fungsi yang diperiksa | Teknik yang diadaptasi atau dievaluasi |
| --- | --- | --- |
| [SingleFile](https://github.com/gildas-lormeau/SingleFile) `bcfcfd3cf8280c5304d4b3554ae7f707e3ad44a1` | `src/core/bg/business.js` `saveUrls`, `saveTabsInArchive`; `lib/single-file-archive.js` | Portable archive dan pemisahan capture dari file delivery. Crawlsel memakai artifact yang sudah tersedia. |
| [single-file-core](https://github.com/gildas-lormeau/single-file-core) `1a63887117a429e4e5efc5fe04e95bd5d6608054` | `core/helper.js` `getStylesheetsInCascadeOrder`; `core/lib/processor-helper-common.js`; `core/lib/processor-helper-inline.js` `resolveStylesheets`, `resolveImportURLs`, `processAttribute`, `processImageSrcset` | Resolve CSS relatif ke asal stylesheet, recursively inline import dengan cycle guard, embed image/font dan pertahankan srcset descriptor. Crawlsel hanya resolve manifest yang sudah authorized. |
| [GrapesJS](https://github.com/GrapesJS/grapesjs) `01b5e5495cd5f68fbe861343f1340b79a6a8617c` | `packages/core/src/canvas/view/FrameView.ts` frame rectangle dengan viewport delta dan zoom multiplier; `CanvasView.ts` viewport/scroll; `device_manager/index.ts` DeviceManager | Dimensi virtual frame dibedakan dari dimensi visual dan device preset. Tidak menggunakan editor atau akses DOM frame. |
| [Storybook](https://github.com/storybookjs/storybook) `a1617d02954bf317f698838ce85a074c2610a45f` | `code/core/src/viewport/components/Tool.tsx` ViewportTool, `useViewport.ts` resolveViewport dan update, `constants.ts` | Preset state, selected treatment dan responsive width aktual, disimpan lokal per template. |
| [ReplayWeb.page](https://github.com/webrecorder/replayweb.page) `4f8ac5462efde2e642d385d9234e0198a508c306` | `src/embed.ts` render iframe, sandbox dan handleMessage | Pemisahan host/iframe dievaluasi. ReplayWeb mengizinkan skrip/origin untuk archive replay; Crawlsel mempertahankan sandbox kosong tanpa postMessage atau WARC. |
| [Shiki](https://github.com/shikijs/shiki) `9a780d06596b8ac90755281931b345de1262a685` | `packages/core/src/constructors/highlighter.ts` `createHighlighterCore`, `packages/core/src/highlight/code-to-tokens.ts` `codeToTokens` | Evaluasi pemisahan source dari token berwarna. Viewer Crawlsel sudah mempunyai tokenizer lokal dan virtualized row. |
| [CodeMirror view](https://github.com/codemirror/view) `fbff59ba004d80d8c914f64c42586387b08706ac` | `src/editorview.ts` viewport/scroll snapshot dan `src/viewstate.ts` updateForViewport/computeVisibleRanges | Windowing baris dan scroll ownership, reuse viewport existing. |
| [CodeMirror HTML](https://github.com/codemirror/lang-html) `06eec80142b8d13f33f938cbd0c7f329e7ee69af` | `src/html.ts` HTML language dan embedded CSS parsing | Existing tokenizer yang memahami embedded CSS/script tetap digunakan. |
| [Radix](https://github.com/radix-ui/primitives) `c86dc05ec93f24ef1a1475d551124abd7335365a` | `packages/react/dropdown-menu/src/dropdown-menu.tsx` onCloseAutoFocus, `tooltip/src/tooltip.tsx` onFocus, `dialog/src/dialog.tsx` FocusScope/scroll lock | Trigger focus kembali, tooltip keyboard, dialog modal. Existing knowns Menu/Tooltip dan native dialog dipakai. |
| [shadcn/ui](https://github.com/shadcn-ui/ui) `9e3d25c63d68a5ea920675164d574a1a7b495029` | `apps/v4/registry/new-york-v4/ui/dropdown-menu.tsx` DropdownMenuRadioGroup, DropdownMenuRadioItem dan Portal | Copy mode berupa radio menu pada split action existing. |
| [TanStack Router](https://github.com/TanStack/router) `7d0c668aa25625fa5e4a7c66cbe9e941bc9c624e`; installed 1.171.0 | `packages/router-core/src/route.ts` BeforeLoadContextParameter, `router.ts` route loading dan scroll; installed `node_modules/@tanstack/router-core/src/load-client.ts`, `load-server.ts` beforeLoad | Reuse existing beforeLoad redirect dan server viewer authorization; type-safe Link, existing slug route. |

Platform reference dibaca dari MDN [iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe), [ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver), [Fullscreen API](https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API), [CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP). Native browser fullscreen bukan dependency; modal in-app tetap dapat digunakan.

## 11. Technical verification dan acceptance

| Command/check | Hasil aktual |
| --- | --- |
| `bun run typecheck` | PASS, exit 0 pada verifikasi akhir, lalu client/server build. |
| `bunx --no-install biome check @files` dengan daftar tracked changed/untracked source fase TPL-05 (kecuali routeTree generated) | PASS, 34 file, no fixes applied. Biome juga lulus pada perubahan komentar route sesudah run. |
| `bun run build` | PASS, client dan server selesai. Vite memberi warning unresolved `/images/agents/provider-bottom-glow.svg`; build exit 0. |
| Focused Vitest (command di bawah) | **PASS 17/17 file, 108/108 tes**, 266,97 s. |
| `bunx --no-install vitest run src/features/templates/services/design-ingestion.integration.test.ts` | **PASS 1/1 file, 6/6 tes**, 16,73 s. |
| `git diff --cached --check` | PASS pada tiga commit implementasi. |

Total final: **114 tes pada 18 file**, tanpa double counting. Test integrasi memakai isolated database yang divalidasi oleh `getTestDatabaseUrl` dan temporary filesystem store dari harness. Tidak ada deployment environment atau credential production yang dipakai.

Command focused suite:

```powershell
bunx --no-install vitest run src/features/templates/components/detail/html-detail.test.tsx src/features/templates/components/detail/detail-view.test.tsx src/features/templates/components/catalog-ui.test.tsx src/features/templates/services/html-preview.test.ts src/features/templates/services/html-preview-runtime.integration.test.ts src/features/templates/services/artifact-rules.test.ts src/features/templates/services/publication.test.ts src/features/templates/services/delivery.integration.test.ts src/features/templates/services/catalog.integration.test.ts src/features/templates/services/lifecycle.integration.test.ts src/features/scrape/services/html/preview.test.ts src/features/scrape/services/html/preview-document.test.ts src/features/scrape/components/results/html/html-source-panel.test.tsx src/features/scrape/components/results/html/html-preview-frame.test.tsx src/features/scrape/utils/html-source-lines.test.ts src/features/auth/guards.test.ts src/lib/security-headers.test.ts
```

`html-preview-runtime.integration.test.ts` membuka hanya shell fixture terisolasi melalui route interception Chromium. Ia membuktikan actual CSS viewport pada 1440/768/390, perubahan media-query color, nonresponsive 1440px element, stylesheet import dan embedded image, document scroll, opaque origin, no script execution/external request, dan desktop frame ber-CSS 1440px yang tampil 720px melalui transform. Tidak ada pemeriksaan visual aplikasi melalui browser.

`html-detail.test.tsx` menguji initial direct route melalui memory router, iframe identity, device state dan ukuran, sandbox attribute, code toggle, expanded/Escape dan opener attribute, Copy HTML sukses, large source UTF-8/BOM utuh diambil satu kali untuk copy/code, Copy prompt file-reference, retry dan missing metadata/preview. Source viewer test mencapai baris terakhir setelah melewati cap tinggi DOM.

`delivery.integration.test.ts` menguji guest/member/admin, published/draft/unpublished dan wrong/foreign/internal artifact, original HTML/ZIP integrity, standalone host auth, cache controls, missing preview object dan source masih dapat diunduh. Test catalog/lifecycle memverifikasi related published data, publication dan ownership/scope; guards menguji safe redirect. Existing DESIGN.md, HTML preview, image/CSS reconstruction, source dan CSP tests lulus.

Run awal menemukan timeout pada dokumen HTML besar karena pencarian line state melewati batas baris dan synchronous formatter fallback ketika worker tidak tersedia. Keduanya diperbaiki pada production code, kemudian fixture besar dan seluruh suite lulus. Tidak ada assertions yang dihapus atau dilemahkan. jsdom mengeluarkan notice Window.scrollTo tidak diimplementasikan, tetapi test selesai lulus.

### Definition of done matrix

| Kebutuhan p3.md | Status dan bukti |
| --- | --- |
| Detail route, compact header, preview-first 78:22, responsive host | Implemented; markup, CSS, route tree, component tests dan build; visual review pending. |
| Stored HTML preview, actual presets, scaling, scrolling, floating toolbar | Implemented; fixture Chromium, calculation dan component tests. |
| Source code utuh, Copy HTML/prompt/ZIP/HTML, original fidelity | Implemented; source segment test, copy BOM/large fixture, deterministic prompt dan byte integrity integration. |
| Expand, exit, standalone tab/authorization | Implemented; component state, endpoint integration, opener attributes, fixture host isolation. |
| Published related actual data, metadata missing, route identity, loading/retry | Implemented; catalog query, component state, authorization/storage error integration. |
| Security, resource limits, no new extraction/AI request | Implemented; sanitizer, CSP, sandbox tests, storage/delivery/lifecycle tests; no live provider required. |
| Report, technical verification, manual checklist, TPL-06 handoff | Complete untuk scope implementasi; manual checklist tetap PENDING. |

Scope verification memakai source/fixture terkendali. Tidak ada screenshot comparison atau automated browser QA pada aplikasi. Isolated browser-document runtime test membuktikan media queries, CSS viewport dan sandbox pada original fixture. Visual acceptance manual tetap terpisah.

### Checklist manual visual (semua PENDING)

Desktop:
- [ ] Preview dominan, panel informasi sekitar 20–25%, website sebenarnya tampil.
- [ ] Satu header Crawlsel, no workspace sidebar, toolbar terpusat dalam preview, related di bawah.

Device:
- [ ] Desktop/Tablet/Mobile width benar dan real media queries.
- [ ] Website scrollable, toolbar terjangkau, tanpa hardware frame atau horizontal page overflow.

Source dan aksi resource:
- [ ] Code menampilkan HTML asli, line numbers sejajar, Original/Formatted mudah dibaca.
- [ ] Copy HTML default, Copy prompt melalui dropdown, icon dan feedback sesuai.
- [ ] Download HTML/ZIP sesuai artifact asli, assets terpisah mudah diakses.

Expanded:
- [ ] Expand menyembunyikan sekitar preview, toolbar berfungsi, Exit/Escape dan focus kembali.
- [ ] Device tetap dipilih setelah keluar, termasuk jika Code mode aktif.

Standalone:
- [ ] Tab baru hanya berisi website, natural viewport, tidak ada navbar/sidebar/toolbar/branding.
- [ ] Security restrictions tetap berlaku.

Host responsive:
- [ ] Tablet stack jika split terlalu sempit, mobile preview dapat digunakan, Copy/Download terjangkau.
- [ ] Toolbar touch target dan related grid beradaptasi, tidak ada horizontal overflow.

## 12. Limitations dan handoff TPL-06

- Preview static safe: JavaScript/arbitrary external network, form, popup dan navigation aktif diblokir. Website bergantung script mungkin berbeda dari file asli; trusted execution policy terpisah diperlukan bila kelak disetujui.
- Browser visual acceptance manual belum dijalankan. Katalog production dan koleksi TPL-08 bukan scope fase ini. Akses storage production/R2 tidak diuji live.
- Preview mendukung embedded CSS/image/font/media dan manifest asset CSS, image dan font yang sudah tervalidasi. Missing/oversized assets dan external URL tidak di-resolve. Archive tidak dibaca untuk preview; file terkait perlu active asset manifest atau di-inline dalam html_preview.
- ZIP ordinary single-disk diterima dengan verifikasi struktur container tanpa decompress/CRC payload, ZIP64/multi-volume dan ingestion archive otomatis belum didukung. Admin perlu memastikan file source, preview dan archive merepresentasikan template yang sama. Path aktual dalam archive tanpa manifest tidak diinventarisasi.
- Source viewer memakai bounded worker formatter dan line windowing. Jika formatting tidak aman atau tidak tersedia, Original tetap dapat dibaca; sangat banyak baris tersedia dalam beberapa segmen. Copy dan download selalu utuh.

Kontrak administrator TPL-06:
- `html_source` UTF-8 text/html hingga 5 MB; primary document utuh, hash dan nama unduhan slug, source tidak boleh disanitasi in place.
- `html_preview` UTF-8 text/html hingga 10 MB, representasi website yang sama, portable dan aman untuk preflight sanitizer.
- Optional `html_package` ZIP hingga 25 MB. Original byte integrity dan valid container wajib. Tidak otomatis mengekstrak ZIP.
- Optional `asset` max 10 MB per file: PNG/JPEG/WebP/AVIF/GIF/SVG/ICO, CSS, WOFF/WOFF2. Safe relative path, max 100 supporting assets, active total 100 MB. CSS link/import atau image/font/srcset mengacu tepat ke path manifest. Tidak menyediakan endpoint resource proxy.
- Required raster thumbnail PNG/JPEG/WebP/AVIF hingga 2 MB, dimensi aktual; optional favicon PNG/ICO/WebP hingga 256 KiB. Screenshot harus mewakili template aktual dan berizin.
- Metadata slug/name/short description/category, tags optional, original URL dan author optional jika diketahui. License ID dan bukti izin redistribusi required untuk publish; attribution mengikuti lisensi. Tidak membuat badge atau compatibility claim tanpa metadata terverifikasi.
- Publikasi memerlukan source, preview, thumbnail active dan hash terverifikasi, metadata, redistribution permitted dengan bukti, validator HTML. Admin preview draft melalui aturan open existing; gunakan shell/iframe yang sama, tidak render raw upload.
- Download dari authenticated attachment endpoint per active artifact, preview dari endpoint khusus, admin harus memastikan source/package/manifest/preview konsisten sebelum publish. TPL-06 dapat membangun form upload/review dan preflight atas kontrak ini.

## 13. Changed files, commit dan delivery

Server commit `283e540`: sanitizer/CSS helpers, artifact rules dan ZIP validation, publication, detail contract, HTML preview service/HTTP route, security headers, route tree, fixtures dan integration tests.
Shared source commit `93942a8`: bounded line scanner, worker fallback, full-source segment navigation, source styles dan tests.

UI commit `ee1e88e`: HTML detail route dispatch/navigation, preview frame/toolbar, copy split-button, prompt, resource cache, responsive layout dan component/runtime tests.

Files changed:
```text
src/features/scrape/components/results/html/html-source-panel.test.tsx
src/features/scrape/components/results/html/html-source-panel.tsx
src/features/scrape/components/results/html/html-source-viewport.tsx
src/features/scrape/hooks/use-formatted-html.ts
src/features/scrape/services/html/preview-document.ts
src/features/scrape/services/html/preview-policy.ts
src/features/scrape/services/html/preview.ts
src/features/scrape/utils/html-source-scan.ts
src/features/templates/components/detail/html-detail.test.tsx
src/features/templates/components/detail/html-detail.tsx
src/features/templates/components/detail/html-prompt.ts
src/features/templates/components/detail/source-toolbar.tsx
src/features/templates/components/detail/template-preview-frame.tsx
src/features/templates/components/detail/use-template-document.ts
src/features/templates/services/artifact-rules.test.ts
src/features/templates/services/artifact-rules.ts
src/features/templates/services/delivery.integration.test.ts
src/features/templates/services/design-ingestion.integration.test.ts
src/features/templates/services/detail.ts
src/features/templates/services/html-preview-http.ts
src/features/templates/services/html-preview-runtime.integration.test.ts
src/features/templates/services/html-preview.test.ts
src/features/templates/services/html-preview.ts
src/features/templates/services/publication.test.ts
src/features/templates/services/publication.ts
src/features/templates/tests/template-fixtures.ts
src/features/templates/types/detail.ts
src/lib/security-headers.ts
src/routeTree.gen.ts
src/routes/_public.templates.$slug.tsx
src/routes/_public.tsx
src/routes/api/templates/$slug.preview.ts
src/styles/globals.css
src/styles/html-source.css
src/styles/templates-html-detail.css
```

Daftar file rinci tersedia dalam `git show --stat` per atomic commit. Tidak ada dependency baru, schema migration, layanan AI, job extraction, pricing change, atau new infrastructure.

Branch lokal `main`. Brief TPL-05 melarang push otomatis dan deploy. Empat prompt user yang sudah modified dipertahankan. Remote HEAD diverifikasi melalui `git ls-remote origin refs/heads/main`: `f79745cc856f4546bf7047aee89748c74fd94c3d`.
