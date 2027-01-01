# TPL-02 — Public Navigation, Inspiration & Templates Catalog

Dikerjakan 2027-01-01 pada repository, PostgreSQL dan filesystem lokal. Tidak ada deploy, tidak ada push, tidak ada Browser QA, screenshot, atau panggilan ke layanan production.

| Label | Arti |
|---|---|
| **Implemented** | Kode ada di repository |
| **Verified** | Dibuktikan lewat eksekusi (test, probe, atau build) |
| **Tested (component)** | Diuji di jsdom; bukan bukti visual |
| **Pending review** | Butuh penilaian visual user; belum dilakukan |

## 1. Status

**COMPLETE untuk scope implementasi TPL-02. Visual acceptance: PENDING.**

Semua item Definition of Done yang bisa diverifikasi tanpa browser sudah implemented dan verified. Yang belum: penilaian visual oleh user (bagian 19). Browser QA otomatis dilarang oleh prompt fase ini dan AGENTS.md.

Batas yang harus dibaca bersama status itu:

- Halaman `/templates/$slug` adalah **entry minimal** yang membuktikan alur terautentikasi. Detail DESIGN.md (TPL-04) dan detail HTML (TPL-05) **belum** ada; tidak ada copy, download, atau preview.
- Publikasi template di production masih **fail closed** sampai validator `design_md` (TPL-03) dan `html` (TPL-05) didaftarkan. Katalog production nyata akan kosong sampai koleksi TPL-08 tersedia.
- Probe memakai fixture SQL sementara (dibersihkan setelah run), sama seperti pendekatan probe TPL-01.

## 2. Kondisi awal repository

| Item | Nilai |
|---|---|
| Branch / HEAD awal | `main` / `1d386e2`, sinkron dengan `origin/main` |
| Perubahan milik user | `docs/prompts/p1.md`–`p4.md` sudah berubah di working tree; tidak disentuh dan tidak di-commit |
| `tsc --noEmit` | PASS |
| `biome check src` | 1 error pre-existing: format CRLF di `src/features/landing/hooks/use-typewriter.ts` |
| `biome check .` | Error pre-existing di luar file fase ini (termasuk `.agents/skills/**`); tidak diperbaiki karena di luar scope |

Tidak ada dependency baru, perubahan `package.json`, migration, atau perubahan schema.

## 3. Verifikasi dependency TPL-01

HEAD awal memuat commit TPL-01 (`41c4ced`, `b6af1bc`, `b2b3f9c`, `1d386e2`) dan laporan TPL-01 menyatakan status COMPLETE.

Yang diverifikasi ada dan dipakai:

- `listCatalog(db, query)` di `src/features/templates/services/catalog.ts`: published-only, proyeksi eksplisit `CatalogTemplate`, urutan `published_at DESC, id DESC`, pencarian `ILIKE` atas nama/deskripsi singkat/tags dengan wildcard di-escape, `pageSize` default 24 (maks 48).
- `getTemplateEntry` belum ada (memang scope TPL-02); `assertTemplateAccess`, `resolveTemplateViewer`, `templateNotFound` dari TPL-01 dipakai.
- Endpoint media `GET /api/templates/{slug}/thumbnail` dan header cache-nya sudah ada.
- `resolveAuthGuard`, `buildSignInSearch`, `sanitizeNextPath` sudah ada.

**Satu celah integrasi kecil yang ditemukan dan diperbaiki:** `parseCatalogQuery` hanya menerima `URLSearchParams`, sedangkan server function menerima objek biasa. Validasi tidak diduplikasi: `parseCatalogQueryObject` ditambahkan di `types/catalog.ts` dengan schema Zod yang sama, dan `parseCatalogQuery` mendelegasikan ke sana.

`PUBLICATION_VALIDATORS` masih kosong, sehingga publish lewat API ditolak `422 VALIDATOR_UNAVAILABLE`. Probe TPL-02 karena itu menyisipkan row `published` lewat SQL setelah row dan artifact thumbnail valid dibuat; integration test memakai `template-harness` TPL-01 (validator pengganti). Ini **bukan** bukti validasi konten.

## 4. Referensi upstream

Tidak ada kode atau aset proprietary yang disalin. Untuk package, source dibaca dari `node_modules` versi terpasang.

| Sumber | Yang diperiksa | Yang diadopsi |
|---|---|---|
| [Refero](https://refero.design/) | Halaman yang tersedia (llms.txt, styles) | Hirarki thumbnail-first, kepadatan katalog, filter sebagai bagian dari satu toolbar |
| [Motionsites](https://motionsites.ai/) | Homepage | Resource visual sebagai unit utama, bukan baris tabel |
| [Mobbin](https://mobbin.com/) | Markdown homepage | Penempatan search dan filter kategori di atas grid, caption minimal |
| [Wonder.design](https://wonder.design/) | Design system Crawlsel yang sudah ada di `src/styles/tokens.css` | Token warna, tipografi, radius, spacing; tidak ada tema baru |
| [Knowns UI Sidebar](https://knowns-ui.com/docs/sidebar) + `src/components/ui/knowns/blocks/sidebar/` | Implementasi lokal | Provider, collapsed rail, tooltip, mobile drawer dipertahankan tanpa diubah |
| [TanStack Router](https://github.com/TanStack/router) (`@tanstack/react-router@1.171.0`) | Docs search params, source `Match.js` (pending view), `serverFnFetcher` | Validasi + kanonikalisasi search lewat `validateSearch`/`beforeLoad`, `pendingComponent`, `preload: false` untuk route protected, server function sebagai transport data |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | Source `tabs.tsx`, `pagination.tsx` dari GitHub | Semantik tab (link + `aria-current`, tanpa role tab ARIA palsu untuk navigasi URL), struktur landmark pagination. Komponen tidak di-install; markup memakai token Crawlsel yang ada |

Keterbatasan: Refero, Motionsites, dan Mobbin adalah aplikasi JavaScript berat; yang bisa dibaca hanya HTML server-rendered / markdown / llms.txt yang tersedia. Tidak ada screenshot, aset, atau konten template komersial yang diambil.

## 5. Perubahan public navigation

`src/components/shell/site-header.tsx` sudah memiliki Inspiration dan Pricing di HEAD. Perubahan:

- Tambah link **Templates** di antara Inspiration dan Pricing, memakai `Link` TanStack dan label `copy.navigation.templates`.
- Active state halus: `data-status="active"` dari TanStack Link diberi hairline 1px di bawah teks (`site-header.css`); hover fill lama dipertahankan.
- Sign in mempertahankan path + search saat ini lewat `buildSignInSearch`; sesi aktif menampilkan tombol primary **Workspace** ke `/scrape`. Tidak ada link Workspace di navigasi tengah.
- Mobile: layout grid dua baris yang sudah ada tidak diubah; keempat tujuan tetap terjangkau. Tidak ada ikon dekoratif di link navigasi.
- `LandingFooter` (dipakai halaman publik) menambah **Templates** di kolom Product dan `navigate` case untuk SPA transition.
- `src/config/copy-auth.ts` menambah key `templates`.

**Tested (component):** `site-header.test.tsx` (3 test): guest melihat ketiga link + Sign in dengan `next`; sesi menampilkan Workspace dan bukan Sign in; hanya tujuan aktif yang punya `aria-current="page"` + `data-status="active"`.

## 6. Inspiration layout migration

Pada HEAD, route Inspiration sudah berada di layout `_public` dan memakai navbar publik + `LandingFooter` (bukan sidebar workspace). Yang masih workspace-specific adalah tautan kembali ke workspace:

- `src/routes/_public.inspiration.index.tsx`: hapus link "Back to workspace" yang hanya dirender saat ada session, beserta `Route.useRouteContext()` yang tidak lagi dibutuhkan.
- `src/features/inspiration/components/inspiration-detail-header.tsx`: hapus prop `showWorkspaceBack`; tombol kembali selalu ke `/inspiration` dengan label `back`.
- `src/routes/_public.inspiration.$slug.tsx`: berhenti mengirim `showWorkspaceBack`.
- `src/config/copy-inspiration.ts`: hapus `backToWorkspace`; `src/styles/inspiration.css`: hapus `.inspiration-page__back`.

Yang dipertahankan: data dan filter kategori, grid dan metadata referensi, `LandingFooter`, serta entry point ekstraksi (`InspirationExtraction` dengan `authenticated={session !== null}`) yang tetap memakai alur auth dan kredit yang ada. Tidak ada data extraction milik user yang diekspos.

**Verified (probe):** `/inspiration` 200, tidak mengandung "New extraction", tidak mengandung "Back to extraction", masih memuat heading referensi.

## 7. Workspace sidebar integration

`src/components/shell/app-sidebar.tsx` memakai Knowns UI sidebar yang sudah ada:

- `NAV_ITEMS` bertambah `{ id: "templates", href: "/templates", icon: <LayoutTemplate size={18} strokeWidth={1.8} /> }` di bawah Inspiration, sesuai `SIDEBAR_ICON_SIZE` yang dipakai ikon lain (Lucide).
- `isNavHref` memasukkan `/templates`, sehingga item memakai `Link` router (navigasi internal biasa, bukan tab baru, keluar dari layout workspace ke halaman publik).
- `resolveActiveNav` memetakan `/templates` dan `/templates/...` ke row `templates`, sehingga entry protected di dalam workspace tetap menyalakan row itu; `/inspiration` juga tetap menyalakan row `inspiration`.
- Provider, collapsed rail, tooltip, dan mobile drawer tidak diubah.

**Tested (component):** `app-sidebar.test.tsx` diperluas: href, `resolveActiveNav` untuk `/templates` dan `/templates/{slug}`, dan label aksesibel pada mode rail.

## 8. Arsitektur route final

```
_public (SiteHeader + layout publik, SSR, tanpa sidebar)
├── /                      (landing)
├── /inspiration           (katalog referensi)
├── /inspiration/$slug     (detail referensi)
├── /templates             (katalog template, baru)
└── /pricing

_app (guard auth + workspace shell)
└── /templates/$slug       (entry template protected, baru; TPL-04/05 mengganti isinya)

API TPL-01 (tidak diubah): /api/templates, /api/templates/$slug,
  /api/templates/$slug/thumbnail|favicon|artifacts/$artifactId, /api/admin/templates/*
```

Struktur `/templates/{slug}` mengikuti kontrak URL TPL-01 (bukan ilustrasi `/templates/design/{slug}`), sehingga tidak ada dua konvensi bersaing. `routeTree.gen.ts` diregenerasi saat build.

## 9. Struktur layout dan komponen katalog

`src/features/templates/components/`:

| File | Baris | Peran |
|---|---|---|
| `catalog-view.tsx` | 38 | Komposisi halaman: intro, toolbar, grid atau empty state, pager, `LandingFooter` |
| `catalog-intro.tsx` | 13 | Judul `<h1>` Templates + lead; dipakai ulang di pending state |
| `catalog-toolbar.tsx` | 124 | Tab tipe, select kategori, input search + tombol clear dalam satu `<search>` |
| `catalog-grid.tsx` | 13 | Grid responsif; 3 item pertama `eager` |
| `catalog-item.tsx` | 68 | Satu link per item: frame 16:10 + caption nama dan kategori; fallback thumbnail |
| `catalog-pagination.tsx` | 89 | Pager link Previous/Next + nomor; null bila `pageCount <= 1` |
| `catalog-pending.tsx` | 54 | Skeleton route: intro, toolbar, 6 kartu dengan geometri grid final |
| `catalog-states.tsx` | 74 | Empty state (dua varian) dan error state + Retry |
| `labels.ts` | 41 | Label tipe/kategori dan urutan opsi yang dipakai bersama |
| `entry-view.tsx` | 45 | Entry protected minimal: nama, tipe, kategori, deskripsi, notice jujur |

CSS: `src/styles/templates.css` (369), `templates-states.css` (88), `templates-entry.css` (70), semuanya di-`@import` dari `globals.css` di dalam `@layer components`. Container memakai `PageContainer width="wide"` (batas `--landing-max-width: 1360px`) yang sama dengan navbar dan landing, gutter `--spacing-24`/`--spacing-16` dari komponen tersebut. Grid 3 kolom ≥1100px, 2 kolom ≤1099px, 1 kolom ≤719px; frame `aspect-ratio: 16 / 10` dengan `object-position: center top`; hover hanya meredupkan gambar ke `opacity: 0.82` (tanpa scale/shadow); caption: nama (body-sm medium, truncate) + kategori (caption tertiary) dalam satu baris. Tidak ada badge, ikon lock, tombol per item, atau hero dekoratif.

## 10. Search, filter, dan pagination

- **Kontrak URL** (`types/catalog-search.ts`): `type` (`design_md` default | `html`), `category` (5 kategori template), `q` (≤80 karakter, di-trim), `page` (1–1000). `pageSize` tetap 24, tidak diekspos di URL.
- **Parsing**: nilai tidak dikenal/tidak valid jatuh ke default (tidak pernah error route); `toTemplateCatalogParams` menghilangkan default; `toTemplateCatalogQuery` menghasilkan query yang lolos `parseCatalogQueryObject` service.
- **Kanonikalisasi**: `validateSearch` di depan; `beforeLoad` me-redirect dengan `replace` bila parameter yang dikenal datang dalam bentuk non-kanonik (`type=design_md`, `page=1`, padding, kategori/tipe salah). Parameter asing (mis. `utm_source`) tidak memicu redirect.
- **Tab tipe**: `Link` ke `/templates` dengan search tervalidasi, mereset `page`, mempertahankan `category`/`q`, `aria-current="page"` pada tipe terpilih.
- **Kategori**: `<select>` dengan label visually-hidden; `onChange` menavigasi ke search tervalidasi dan mereset `page`.
- **Search**: input `type="search"` dengan debounce 300ms lewat hook bersama baru `src/components/ui/use-search-draft.ts` (dipindah/digeneralisasi dari hook history); commit juga mereset `page`; query tidak berubah tidak memicu navigasi; tombol clear (`aria-label`) mengosongkan draft dan query. Nilai draft disinkronkan ulang dari URL.
- **Pagination**: halaman adalah URL nyata; link pager mempertahankan filter. Loader me-redirect `page > pageCount` ke halaman nyata terakhir (atau 1 untuk katalog kosong) dengan `replace`. Helper `buildPaginationItems` dipindah ke `src/lib/pagination.ts` dan dipakai bersama oleh pager admin dan billing (tanpa perubahan perilaku).
- **Loading state**: `pendingComponent` skeleton + teks status visually-hidden, satu indikator.

**Verified (probe, bundle production):** filter tipe, kombinasi tipe+search, kategori, search, halaman 1 berisi 24 dari 25 row, halaman 2 berisi 1 row, pager menandai halaman aktif dan mempertahankan query di href, redirect untuk `page` invalid/past-end, kategori invalid, tipe invalid. **Tested (unit):** `catalog-search.test.ts` (5 test) untuk parsing, kanonikalisasi, dan kompatibilitas query dengan service; `catalog-ui.test.tsx` untuk grid, states, pagination, toolbar.

## 11. Integrasi data publik

- Route `/templates` memanggil server function `loadTemplateCatalog` (`GET`, validator `parseCatalogQueryObject`) → `listCatalog(getDb(), data)` → `CatalogPage` (`items`, `total`, `page`, `pageSize`, `pageCount`). Tidak ada array hardcoded, mock, atau repository kedua. Satu-satunya sumber adalah `listCatalog` TPL-01.
- Respons hanya memuat `CatalogTemplate`: `id`, `slug`, `type`, `name`, `shortDescription`, `category`, `tags`, `thumbnail` (`url`, `width`, `height`, `alt`), `favicon`. Proyeksi eksplisit TPL-01; tidak ada source, design data, `storageKey`, status draft, atau metadata admin.
- Hanya template published yang lolos `isPublished()`; draft, unpublished, dan soft-deleted dites tersingkir di integration test TPL-01 dan dicek ulang di probe.
- Kesegaran data: route publik memakai `preload: false`, `gcTime: 0`, `staleTime: 0` (kebijakan sama dengan `/pricing`), sehingga setiap kunjungan memuat data server terbaru dan hover link tidak menjalankan query; thumbnail memakai `cache-control: public, max-age=0, must-revalidate` + ETag. Unpublish langsung menutup katalog pada request berikutnya; tidak ada cache publik yang menyajikan resource unpublished tanpa revalidasi.
- Fixture development: tidak ada fixture baru yang ditambahkan ke katalog production. Fixture probe dibuat via SQL sementara dan dihapus di blok `finally`; test memakai `template-harness` + `LicenseRef-Test-Fixture` TPL-01.

## 12. Authentication dan navigasi protected

- Setiap item katalog adalah satu `Link` ke `/templates/$slug` dengan `preload={false}`, sehingga hover tidak memicu loader protected.
- `/templates/$slug` berada di bawah layout `_app` (guard `resolveAuthGuard` yang sudah ada): guest di-redirect ke `/sign-in?next=%2Ftemplates%2F{slug}`; `next` dibersihkan oleh alur auth yang ada.
- Loader juga memanggil `loadTemplateEntry` yang menjalankan `resolveTemplateViewer` + `getTemplateEntry` di server. Hasil adalah discriminated union `TemplateEntryLoad`: `ready` | `missing` | `unauthenticated`. `unauthenticated` → redirect sign-in; `missing` → `notFound()` (404). Route memakai `preload: false`, `gcTime: 0`, `staleTime: 0`.
- `getTemplateEntry` memanggil `assertTemplateAccess(viewer, "open", row)`: guest selalu `AuthenticationError` tanpa membocorkan keberadaan slug; member melihat published; draft/unpublished/deleted/unknown → `NOT_FOUND`; admin boleh membuka draft. Payload hanya 5 field identitas (`slug`, `type`, `name`, `category`, `shortDescription`) — tanpa source atau design data.
- Halaman entry menampilkan nama, tipe, kategori, deskripsi singkat, dan notice bahwa detail/copy/download belum tersedia. Tidak ada tombol yang tidak berfungsi.
- Guard halaman hanya UX lapisan kedua; authorization tetap di service TPL-01.

**Verified (probe):** guest `/templates/{slug}` → 307 ke `/sign-in?next=...`; member membuka published entry 200 dengan shell workspace dan sidebar row Templates aktif; member pada draft 404; slug tak dikenal 404; HTML entry tidak memuat source DESIGN.md. **Verified (integration test):** `entry.integration.test.ts` (4 test) untuk kelima field payload, guest ditolak sama rata untuk published/draft/unknown, draft/unpublished/deleted/unknown tersembunyi dari member, admin bisa membuka draft.

## 13. Loading, empty, dan error state

| Kondisi | Implementasi |
|---|---|
| Loading | `pendingComponent: TemplateCatalogPending`: intro final, skeleton toolbar dan 6 kartu dengan geometri grid final, `role="status"` visually-hidden "Loading templates", shimmer memakai keyframe `kn-shimmer` yang sudah ada; animasi berhenti pada `prefers-reduced-motion`. Satu indikator, bukan spinner ganda. |
| Empty (belum ada template) | `TemplateCatalogEmpty` tanpa filter: judul "No templates yet", deskripsi "Templates will appear here when they are published.", tanpa aksi. Tidak memalsukan konten. |
| Empty (hasil filter kosong) | Judul "No matching templates", deskripsi "Try a different search or change your filters.", aksi **Clear filters** yang mempertahankan tab tipe dan mereset kategori/search/page. Varian dipilih dari ada/tidaknya `category` atau `q`. |
| Error | `errorComponent`: `Notice tone="error"` "Could not load templates" + tombol **Retry** yang memanggil `reset()` dan `router.invalidate()`. Error tidak disamarkan sebagai katalog kosong. |
| Thumbnail gagal/null | `onError` mengganti gambar dengan frame netral berisi `FileTextIcon` (aria-hidden); tidak ada broken image atau screenshot palsu. |
| Template protected tidak ditemukan | 404 via `notFound()` dari route. |

**Verified:** empty-filter (probe: teks "No matching templates" dan "Clear filters" dirender); loading/error/empty variant dan fallback thumbnail **Tested (component)**. Error state tidak diuji dengan memutus database secara nyata.

## 14. Implementasi responsive

Murni CSS dengan token yang ada; tanpa JavaScript viewport detection dan tanpa pohon komponen desktop/mobile terpisah.

- ≥1100px: grid 3 kolom (gap 32px/22px); toolbar satu baris (tab di kiri, filter di kanan).
- ≤1099px: grid 2 kolom, gap 26px/20px, padding atas halaman `--spacing-48`.
- ≤719px: grid 1 kolom, padding atas `--spacing-40`; toolbar wrap; baris filter `nowrap` dengan search di kiri (`order: -1`, fleksibel) dan select kategori di kanan (maks 150px); pager padding bawah `--spacing-64`.
- Skeleton mengikuti breakpoint yang sama.
- Kontrol mengikuti tinggi field 36px; target tombol clear 24px di dalam input setinggi 36px. Navbar mobile tetap memakai layout dua baris lama (lihat bagian 5).
- Public page memakai container publik; tidak mewarisi constraint layout workspace.

**Belum diverifikasi secara visual.** Perilaku di breakpoint di atas hanya diverifikasi sebagai CSS statis + class markup di test; tidak ada browser atau screenshot (bagian 19).

## 15. Aksesibilitas dan interaksi

- Landmark: `<header>` situs + `<nav aria-label>`; `<search aria-label>` untuk toolbar; `<nav aria-label>` untuk pager; `<footer>` landing.
- Tab tipe adalah link nyata dengan `aria-current="page"` (bukan `role="tab"` palsu tanpa `tabpanel`), sehingga keyboard, middle-click, dan screen reader bekerja sebagai navigasi.
- Label aksesibel: select kategori dan input search punya `<label class="visually-hidden">`; tombol clear, pager Previous/Next, dan nomor halaman punya `aria-label`; link item bernama dari nama template + kategori di caption; tidak ada nested interactive element (satu `<Link>` per kartu).
- Fokus terlihat: outline `2px solid var(--color-accent)` (`:focus-visible`) pada tab, input/clear, kartu (outline frame), pager, tautan kembali, dan tombol; nav-link publik memakai fokus/ hover fill yang sudah ada.
- Gambar: `alt` berasal dari `thumbnail_alt` yang tersimpan di database (bukan teks karangan); dekorasi diberi `aria-hidden`.
- Loading: teks status `role="status"` untuk screen reader; skeleton `aria-hidden`.
- Reduced motion: transisi gambar dan animasi shimmer dimatikan.
- Semantik `aria-current="page"` pada item sidebar memakai mekanisme Knowns yang sudah ada.
- Kontras memakai token warna design system yang sudah disetujui; tidak ada warna baru.

## 16. File yang berubah

Commit `d71f361` — `refactor(shared): share debounced search draft and pagination items`:

- `src/components/ui/use-search-draft.ts` (baru; menggantikan `src/features/scrape/hooks/use-selection-draft.ts` yang dihapus)
- `src/lib/pagination.ts` (baru), `src/features/admin/components/admin-page.tsx`, `src/features/billing/components/billing-pagination.tsx`, `src/features/scrape/components/history/history-filters.tsx`, `src/features/admin/components/admin-shell-ui.test.tsx`

Commit `d3ce866` — `feat(templates): implement public navigation and searchable catalog`:

- Shell/nav: `src/components/shell/site-header.tsx`, `site-header.test.tsx` (baru), `src/components/shell/app-sidebar.tsx`, `app-sidebar.test.tsx`, `src/config/copy-auth.ts`, `src/styles/site-header.css`, `src/features/landing/components/landing-footer.tsx`
- Config/tipe: `src/config/copy-templates.ts` (baru), `src/features/templates/types/catalog-search.ts` + test (baru), `types/catalog.ts`
- Service: `src/features/templates/services/server-fn.ts` (baru), `services/entry.ts` (baru), `services/entry.integration.test.ts` (baru)
- UI: `src/features/templates/components/{catalog-view,catalog-intro,catalog-toolbar,catalog-grid,catalog-item,catalog-pagination,catalog-pending,catalog-states,labels,entry-view}.tsx` (baru), `catalog-ui.test.tsx` (baru)
- Route: `src/routes/_public.templates.index.tsx` (baru), `src/routes/_app.templates.$slug.tsx` (baru), `src/routeTree.gen.ts` (generated)
- Gaya: `src/styles/templates.css`, `templates-states.css`, `templates-entry.css` (baru), `src/styles/globals.css`

Commit `231ea6e` — `feat(inspiration): migrate discovery to public layout`:

- `src/routes/_public.inspiration.index.tsx`, `src/routes/_public.inspiration.$slug.tsx`, `src/features/inspiration/components/inspiration-detail-header.tsx`, `src/config/copy-inspiration.ts`, `src/styles/inspiration.css`

Laporan ini (`docs/TPL-02-public-navigation-and-templates-catalog.md`) di-commit terpisah.

Tidak diubah: `docs/prompts/*`, migration, schema, dependency, halaman landing/pricing/auth.

## 17. Verifikasi

Dijalankan 2027-01-01 di lokal (Windows 11, Bun, Node, PostgreSQL lokal, filesystem artifact store). Urutan penting: edit kode terakhir adalah opsi cache route `/templates`; semua pemeriksaan di bawah "setelah edit terakhir" dijalankan setelahnya.

| Perintah | Hasil |
|---|---|
| `bunx --no-install tsc --noEmit` | PASS (exit 0), setelah edit terakhir |
| `bun run build` | PASS (exit 0), setelah edit terakhir |
| `bunx --no-install biome check` pada seluruh path berubah (43 path) | PASS: 42 file diperiksa, no fixes applied |
| `bunx --no-install vitest run src/features/templates/components/catalog-ui.test.tsx src/features/templates/types/catalog-search.test.ts src/components/shell/site-header.test.tsx src/components/shell/app-sidebar.test.tsx` | PASS: 4 file, 27 test (setelah edit terakhir) |
| Probe server-level `.data/tpl02-probe.mjs` (tidak di-commit) terhadap `dist/server/server.js` | PASS: **51/51 cek** |
| `bunx --no-install vitest run src/features/templates src/components/shell/site-header.test.tsx app-sidebar.test.tsx account-menu.test.tsx src/features/auth/components/auth-ui.test.tsx` (sebelum edit opsi cache terakhir) | PASS: 16 file, 104 test |
| `bunx --no-install vitest run src/features/scrape/components/history/history-ui.test.tsx src/features/admin/components/admin-shell-ui.test.tsx src/features/billing/components/account-billing.test.tsx src/features/auth/guards.test.ts src/features/scrape/components/workspace/workspace-auth.test.tsx` (sebelum edit opsi cache terakhir) | PASS: 5 file, 31 test |
| `bunx --no-install biome check src` | 1 error pre-existing (`src/features/landing/hooks/use-typewriter.ts`, CRLF) |

Catatan: edit terakhir hanya menambah opsi `preload`/`gcTime`/`staleTime` pada route `/templates`; build, tsc, biome, probe, dan run vitest 4 file dijalankan setelahnya. Dua run yang lebih besar dijalankan sebelum edit itu dan file yang dicakupnya tidak berubah oleh edit tersebut.

Probe membuat row template/artifact/user/session sementara di database test lokal, memakai filesystem store sementara, mengimpor bundle server production, mengirim `Request` nyata sebagai guest dan member (cookie session ditandatangani dengan secret test), lalu menghapus semua data dan direktori sementara di `finally`. Cek yang lulus (51):

- Katalog: `/templates` 200; heading, intro, dua tab tipe, link Templates di navbar; default view DESIGN.md memuat template DESIGN.md dan menyembunyikan HTML; URL thumbnail mengarah ke `/api/templates/{slug}/thumbnail?v=...`; tanpa sidebar workspace; tanpa source content; tipe HTML memilih HTML dan menyembunyikan DESIGN.md; `aria-current` pada tab terpilih.
- Search/filter/pagination: search mempertahankan yang cocok dan menyingkirkan yang tidak; search berjalan di dalam tipe terpilih; filter kategori bekerja dan menyingkirkan kategori lain; no-results state + Clear filters; halaman 1 memuat 24 dari 25 row; halaman 2 memuat 1 row; pager menandai halaman 2 dan menyediakan tautan halaman 1; halaman terakhir punya Previous tanpa Next; link pager membawa query.
- Validasi URL: `page=4` (past-end) → redirect ke halaman nyata terakhir; `page=0`, `type=bogus`, `category=newspaper` → redirect kanonik; `page=99` → redirect.
- Keamanan & auth: guest ke `/templates/{slug}` → 307 ke `/sign-in?next=...`; draft ada di database, tersingkir dari katalog (slug dan nama); member pada draft → 404; member pada slug tak dikenal → 404; member membuka entry published → 200, nama nyata tampil, notice ketersediaan jujur, source DESIGN.md tidak dikirim, halaman di shell workspace, row sidebar Templates aktif; HTML publik tidak memuat storage key atau string `storageKey`.
- Media & halaman lama: thumbnail published 200 dan `cache-control: public, max-age=0, must-revalidate`; `/inspiration` 200 memakai layout publik tanpa "New extraction" dan tanpa "Back to extraction"; `/` 200; `/pricing` 200.

**Tidak dijalankan** (sesuai instruksi fase atau butuh credential): Browser QA otomatis, screenshot comparison, live browser testing, R2 live, OAuth live, deploy. Jalur RPC server function dari browser sungguhan (klik UI) juga tidak dijalankan; data katalog diverifikasi lewat SSR bundle production dan komponen diuji di jsdom.

## 18. Keterbatasan dan deferred

- **Detail penuh TPL-04/TPL-05 belum ada.** `/templates/$slug` hanya entry minimal; copy, download, preview, copy prompt di luar scope. Tidak ada klaim fitur itu selesai.
- **Publikasi production fail closed.** Belum ada validator `design_md`/`html`; koleksi nyata adalah TPL-08. Katalog production akan kosong dan menampilkan "No templates yet" sampai koleksi tersedia.
- **Verifikasi visual belum dilakukan.** Lihat bagian 19.
- Search memakai `ILIKE` tanpa index trigram (warisan TPL-01), cukup untuk koleksi kurasi.
- Belum ada rate limit pada server function katalog (kebijakan rate limit TPL-01 juga belum ada).
- Route `/templates` selalu memuat data segar per kunjungan (by design, tanpa cache publik) sehingga setiap navigasi mengeluarkan satu query database.
- Elemen `<search>` membutuhkan browser modern (Chrome 118+, Safari 17+, Firefox 128+); di browser lebih lama landmark tidak dikenali, tetapi kontrol di dalamnya tetap berupa nav/label/input biasa dan berfungsi.
- Error state katalog diuji di komponen, bukan dengan kegagalan database nyata.
- Temuan pre-existing di luar scope, tidak diubah: error format CRLF `use-typewriter.ts` dan error Biome lain di `.agents/skills/**`; `docs/prompts/*` tetap berubah di working tree milik user.
- Tidak ada push (dilarang oleh instruksi TPL-02 bagian 30) dan tidak ada deploy.

## 19. Manual acceptance checklist

Belum ada item yang dicentang; semua menunggu review user di browser. Peluncuran browser untuk QA visual tidak dilakukan karena dilarang fase ini dan AGENTS.md.

- [ ] Navbar publik: urutan Crawlsel · Inspiration · Templates · Pricing · Sign in/Workspace, posisi dan lebar konsisten dengan landing.
- [ ] Active state link Templates/Inspiration/Pricing hanya underline halus, tanpa pill.
- [ ] Mobile ≤719px: keempat tujuan navigasi terlihat dan bisa diklik tanpa terpotong; tombol Workspace/Sign in terjangkau.
- [ ] `/inspiration` dan `/inspiration/{slug}` tampil dengan navbar + footer publik, tanpa link kembali ke workspace.
- [ ] `/templates` di 1440px, 1100px, 1024px, 768px, 390px: grid 3/2/1 kolom, tanpa overflow horizontal, thumbnail tidak terkompresi.
- [ ] Toolbar: tab DESIGN.md/HTML, select kategori, dan search tetap bisa digunakan di semua breakpoint; di mobile search di kiri dan select di kanan.
- [ ] Fokus keyboard terlihat di tab, search, clear, kartu, pager, link kembali.
- [ ] Tab aktif dan nomor halaman aktif terbaca jelas; pager tidak muncul saat hanya 1 halaman.
- [ ] Thumbnail asli tampil; thumbnail gagal menampilkan frame netral, bukan broken image.
- [ ] Empty state (katalog kosong) dan no-results (search tanpa hasil) tampil sesuai teks dan aksi Clear filters.
- [ ] Loading state tidak melompatkan layout dan hanya menampilkan satu indikator.
- [ ] Error state: Retry memuat ulang dan tidak tampil sebagai katalog kosong.
- [ ] Alur guest → klik template → Sign in → kembali ke `/templates/{slug}` dengan `next` aman.
- [ ] Entry member menampilkan shell workspace, sidebar row Templates aktif, notice ketersediaan.
- [ ] Sidebar workspace collapsed: tooltip Templates muncul; mobile drawer memuat Templates dan menavigasi ke halaman publik.
- [ ] Semua item checklist ini dicentang oleh user sebelum visual acceptance dinyatakan lulus.

## 20. Commit atomik

| Commit | Pesan |
|---|---|
| `d71f361` | `refactor(shared): share debounced search draft and pagination items` |
| `d3ce866` | `feat(templates): implement public navigation and searchable catalog` |
| `231ea6e` | `feat(inspiration): migrate discovery to public layout` |
| commit dokumen ini | `docs(templates): document TPL-02 implementation` |

Status remote: commit belum di-push, sesuai instruksi TPL-02 ("Do not push automatically"). Working tree yang tersisa hanya perubahan milik user di `docs/prompts/p1.md`–`p4.md`.
