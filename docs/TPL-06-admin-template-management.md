# TPL-06 — Admin Template Management

Dikerjakan 2027-01-02 pada repository, PostgreSQL test database lokal, dan filesystem artifact store sementara. Tidak ada push otomatis, tidak ada deploy, tidak ada Browser QA otomatis, tidak ada screenshot comparison, dan tidak ada panggilan ke layanan AI atau R2 production.

## 1. Executive summary

TPL-06 mengintegrasikan sistem manajemen template administrator secara penuh ke dalam admin console Crawlsel yang sudah ada (tanpa CMS kedua, tanpa auth kedua, dan tanpa storage provider kedua). Administrator kini dapat membuat, mengunggah, menginspeksi, mengedit, meninjau dokumentasi terstruktur DESIGN.md, mengunggah HTML self-contained maupun arsip ZIP multi-file yang tervalidasi aman di memori, memilih dokumen entry arsip, mengunggah screenshot/favicon, mem-preview draft memakai komponen TPL-04/TPL-05 yang asli, mempublikasikan, meng-unpublish, dan menghapus template `DESIGN.md` serta `HTML` langsung dari `/admin/templates`.

Di sisi arsitektur, TPL-06 membangun batas shared ingestion (`ingestTemplateResource` di `src/features/templates/services/ingestion.ts`) yang tidak bergantung pada objek browser `File`/`FormData`/`Request`, job ekstraksi, AI, ataupun kredit sehingga TPL-07 dapat langsung menggunakannya untuk artefak hasil ekstraksi terotorisasi.

## 2. Final phase status

**COMPLETE untuk implementasi dan verifikasi teknis TPL-06. Manual visual acceptance: PENDING.**

- Verifikasi teknis lokal (typecheck, lint file fase, isolasi client bundle, production build, 12 file / 83 test unit, jsdom UI, dan integrasi PostgreSQL) lulus seluruhnya.
- Tidak diverifikasi di fase ini: manual visual acceptance pada browser (bagian 35), uji live adapter Cloudflare R2 terhadap bucket production/staging (lihat catatan TPL-01/TPL-05), dan push ke `origin/main` (dilarang eksplisit oleh `docs/prompts/p4.md` bagian 54).

## 3. Initial repository state

| Item | Nilai |
| --- | --- |
| Branch / HEAD awal | `main` / `88f1c6b` (`docs(templates): document interactive HTML detail verification and handoff`), sinkron dengan `origin/main` |
| Perubahan user yang sudah ada | `docs/prompts/p1.md`–`p5.md` (tidak disentuh dan tidak di-commit) |
| Dependency baru | Tidak ada (`node:zlib` bawaan Node 24/Bun dipakai untuk inspeksi ZIP bounded) |
| Migration database baru | Tidak ada (memakai `templates` dan `template_artifacts` dari `0004_templates.sql`) |

## 4. Previous-phase prerequisite verification

Seluruh laporan dan source aktual TPL-01 s.d. TPL-05 diperiksa sebelum implementasi:

- **Admin shell & auth**: `src/routes/admin.tsx`, `src/features/admin/components/{admin-shell,admin-sidebar,admin-header,admin-page}.tsx`, `src/features/admin/services/admin-guard.ts`, `src/features/admin/auth.server.ts` (`ADMIN_EMAILS` + `isAdminIdentity`).
- **Schema & lifecycle (TPL-01)**: `src/db/schema/templates.ts`, `src/features/templates/services/{access,admin,artifacts,artifact-rules,lifecycle,publication,records,detail,http,admin-http}.ts`. Template published bersifat immutable (unpublish-before-edit) dan soft delete menyimpan slug tetap terpakai.
- **Public catalog & detail (TPL-02/04/05)**: `catalog.ts`, `detail.ts`, `design-projection.ts`, `design-ingestion.ts`, `design-validator.ts`, `html-preview.ts`, `html-preview-http.ts`, `TemplateDetailView`, `TemplateSourceViewer`, `HtmlTemplateDetail`, dan `TemplatePreviewFrame`.
- **Storage**: `ArtifactStore` (`src/lib/storage/artifact-store.ts`, `r2-store.ts`, `fs-store.ts`, `create-store.ts`) dengan private R2 SigV4.
- **Security & CSRF**: `src/lib/csrf-policy.ts` melindungi seluruh `POST /api/admin/*` dan server function; `src/lib/security-headers.ts` mengatur CSP route preview dan download.
- **Temuan prasyarat**: `PUBLICATION_VALIDATORS.design_md` dan `PUBLICATION_VALIDATORS.html` sudah aktif. `html_package` sebelumnya hanya melewati cek struktural tanpa ekstraksi/inspeksi; TPL-06 menambahkan inspeksi dan ekstraksi aman di memori (`html-archive-zip.ts` + `html-archive.ts`) serta ingestion `html_source`/`html_package` (`html-ingestion.ts`).

## 5. Administrator route architecture

Seluruh halaman berada langsung di bawah layout terproteksi `/admin` (diverifikasi oleh `src/features/admin/admin-routes.test.ts`):

| Route | File | Fungsi |
| --- | --- | --- |
| `/admin/templates` | `src/routes/admin/templates.index.tsx` | Daftar template, filter, pencarian, pagination |
| `/admin/templates/new` | `src/routes/admin/templates.new.tsx` | Pembuatan draft baru (`?type=design_md\|html`) |
| `/admin/templates/$templateId/edit` | `src/routes/admin/templates.$templateId.edit.tsx` | Editor bersama, resource upload, diagnostik, publikasi |
| `/admin/templates/$templateId/review` | `src/routes/admin/templates.$templateId.review.tsx` | Review dokumentasi terstruktur DESIGN.md + source asli |
| `/admin/templates/$templateId/preview` | `src/routes/admin/templates.$templateId.preview.tsx` | Preview admin draft/unpublished memakai TPL-04/TPL-05 |

Endpoint HTTP admin (`src/routes/api/admin/templates/`):

| Method & path | Handler (`admin-http.ts`) | Fungsi |
| --- | --- | --- |
| `GET /api/admin/templates` | `handleAdminListRequest` | Daftar terpaginasi + search/filter |
| `POST /api/admin/templates` | `handleAdminCreateRequest` | Buat draft |
| `GET /api/admin/templates/$templateId` | `handleAdminGetRequest` | Detail editor + `publicationIssues` + `designReview` + `archiveInfo` |
| `POST /api/admin/templates/$templateId` | `handleAdminUpdateRequest` | Update metadata + `expectedUpdatedAt` |
| `POST /api/admin/templates/$templateId/status` | `handleAdminStatusRequest` | `publish`, `unpublish`, `delete` + `expectedUpdatedAt` |
| `POST /api/admin/templates/$templateId/artifacts` | `handleAdminUploadRequest` | Raw body upload (`design_md`, `html_source`, `html_package`, `thumbnail`, `favicon`, `asset`) |
| `POST /api/admin/templates/$templateId/artifacts/remove` | `handleAdminRemoveArtifactRequest` | Pensiunkan slot artifact (+ turunan terkait) |
| `POST /api/admin/templates/$templateId/design-review` | `handleAdminDesignReviewRequest` | Simpan override/resolusi konflik atau `reprocess` |
| `POST /api/admin/templates/$templateId/html-entry` | `handleAdminHtmlEntryRequest` | Ganti dokumen entry HTML dari arsip `html_package` |

## 6. Administrator authorization

- Tidak ada sistem identitas admin kedua. Seluruh page loader menggunakan `createServerFn` dengan `.middleware([adminOnly])` (`src/features/templates/services/admin-server-fn.ts`) dan layout guard `/admin` (`loadAdminGate`).
- Seluruh HTTP handler di `admin-http.ts` memanggil `asAdmin(...)` (`requireTemplateAdmin`) **sebelum** membaca query string atau body.
- Seluruh service (`admin.ts`, `admin-workspace.ts`, `artifacts.ts`, `design-ingestion.ts`, `html-ingestion.ts`, `ingestion.ts`, `lifecycle.ts`) juga memeriksa `requireTemplateAdmin(viewer)` secara internal.
- Role/email dari client tidak pernah dipercaya; `ADMIN_EMAILS` tetap ditegakkan melalui `isAdminIdentity` di database.
- Perlindungan CSRF tetap aktif untuk semua `POST /api/admin/*` dan server function melalui `src/lib/csrf-policy.ts`.

## 7. Management list implementation

- Diimplementasikan di `src/features/templates/components/admin/admin-templates-view.tsx`, `admin-templates-table.tsx`, `template-row-menu.tsx`, `template-type-dialog.tsx`, dan `template-lifecycle-dialogs.tsx`.
- Navigasi `Templates` ditambahkan ke `src/features/admin/components/admin-sidebar.tsx` dan breadcrumb ke `admin-header.tsx` tanpa membuat shell baru.
- Tidak ada kartu statistik/overview dekoratif di atas tabel.
- Baris menampilkan thumbnail rasio terjaga (atau ikon netral jika belum ada), nama, kategori, tipe (`DESIGN.md`/`HTML`), status teks teredam (`Draft`/`Published`/`Unpublished` tanpa dot dekoratif), timestamp UTC terakhir diperbarui, dan menu aksi kontekstual `⋯` berbasis Knowns `Menu`.
- Menu baris hanya menampilkan aksi relevan dengan state aktual: `Edit` dan `Preview` selalu tersedia; `View published` dan `Unpublish` hanya untuk `published`; `Publish` dan `Delete` hanya untuk `draft`/`unpublished`.
- `New template` membuka dialog ringkas `TemplateTypeDialog` (DESIGN.md / HTML) tanpa wizard, ilustrasi, atau pemilih sumber ekstraksi.

## 8. Search, filtering, and pagination

- `listTemplatesForAdmin` (`src/features/templates/services/admin.ts`) menjalankan query PostgreSQL server-side dengan:
  - Pencarian `name` dan `slug` via `ILIKE` dengan escaping literal wildcard (`\%_`).
  - Filter `type`, `status`, dan `category`.
  - Urutan stabil `updatedAt DESC, id DESC`.
  - Pagination terbatas default `pageSize = 10` (maks 50), selaras dengan `ADMIN_PAGE_SIZE`.
  - Flag `hasAny` untuk membedakan empty state "No templates yet" vs "No matching templates".
- Filter dipertahankan di query parameter URL (`?type=&status=&category=&search=&page=`) dan halaman di-reset ke 1 saat filter berubah. Tidak ada filtering browser-only atau layanan search tambahan.

## 9. Shared template editor

- Satu komponen editor terpadu (`template-editor.tsx` + `use-template-editor.ts` + `template-editor-form.ts`) dipakai oleh `/admin/templates/new` dan `/admin/templates/$templateId/edit`.
- Komposisi desktop 2 kolom (~72% form kontinu dengan pembatas hairline, ~28% panel publikasi sticky) yang menumpuk rapi di tablet/mobile.
- Bagian bersama: `TemplateGeneralSection`, `TemplateTagsInput` (maks 10 tag, lowercase, dedup), `TemplateMediaSection`, `TemplateLicensingSection`, dan `TemplatePublicationPanel`.
- Slug otomatis dihasilkan dari nama saat pembuatan draft baru dan dapat diedit selama status `draft`; terkunci pada `unpublished`/`published` untuk menjaga stabilitas URL publik.

## 10. DESIGN.md resource ingestion

- `TemplateDesignResourceSection` mendukung drag-and-drop dan pemilih file browse (`TemplateUploadDropzone`), dengan state kosong, pending (saat belum disave di `/new`), processing/parsing jujur tanpa persentase palsu, dan selesai ter-parse dengan ringkasan jumlah komponen/warna/font aktual.
- Upload langsung menjalankan `ingestTemplateResource` → `ingestDesignMarkdown` (TPL-03 parser deterministik tanpa AI, tanpa browser, tanpa kredit).
- Tombol `View` membuka modal teks read-only dari endpoint terotorisasi; `Review design` menuju `/admin/templates/$templateId/review`; `Replace` mengganti dan mencegah data lama lewat pengecekan SHA-256; `Remove` memensiunkan `design_md` beserta `design_data`.
- Diagnostik parser (`Review required`) hanya ditampilkan untuk admin bila benar-benar terdapat data stale, parse gagal, konflik belum selesai, referensi sirkular/tidak teresolusi, atau peringatan parser. Tidak pernah menampilkan stack trace atau raw JSON dump, dan tidak pernah bocor ke respon publik.

## 11. Structured documentation review

- `/admin/templates/$templateId/review` (`admin-design-review-view.tsx`, `design-review-list.tsx`, `template-review-edit-dialog.tsx`, `review-edit-types.ts`) menyajikan split view 50:50:
  - Kiri: kategori terstruktur aktual (`Colors`, `Typography`, `Spacing`, `Shapes`, `Surfaces`, `Components`, serta `Conflicts` jika ada). Tab tanpa data disembunyikan.
  - Kanan: dokumen asli `DESIGN.md` read-only memakai ulang `TemplateSourceViewer` (TPL-04).
- Pengeditan kontekstual via dialog per entri mendukung koreksi nama/role/group/usage/description, resolusi konflik (memilih kandidat + catatan), validasi CSS aman (`isSafeColor`, `isSafeSpacingShorthand`, `isSafeRadius`, `isSafeBoxShadow`) agar nilai tidak valid tidak masuk specimen visual, serta tombol `Reset override`.
- Label teks `Overridden` dan `Needs review` tampil langsung pada entri terkait.

## 12. Original Markdown preservation

- Byte asli `design_md` disimpan utuh dan tidak pernah dimodifikasi oleh proses parsing, reprocessing, maupun penyimpanan override review.
- Override dan resolusi konflik disimpan terpisah di dalam `design_data.review.overrides` dengan `baseSourceSha256` sehingga hash SHA-256 sumber tetap identik (diverifikasi di `admin-ingestion.integration.test.ts`).

## 13. HTML resource ingestion

- `TemplateHtmlResourceSection` mendukung drag-and-drop dan browse untuk `.html`/`.htm` self-contained maupun `.zip` multi-file.
- `ingestHtmlSource` (`src/features/templates/services/html-ingestion.ts`): memvalidasi dokumen HTML UTF-8 lengkap dan menjalankan `prepareTemplatePreview` (bounded) sebelum menyimpan byte asli ke `html_source` dan `html_preview`. Tidak menjalankan extraction engine, tidak mengunduh aset eksternal, dan tidak memodifikasi byte asli.
- `ingestHtmlArchive`: memvalidasi arsip ZIP secara menyeluruh di memori, menyimpan ZIP asli utuh sebagai `html_package`, mengekstrak HTML entry terpilih sebagai `html_source` dan `html_preview`, serta menyimpan aset tervalidasi sebagai baris `asset` sehingga resolusi preview TPL-05 bekerja langsung.
- Mengganti `Entry document` melalui dropdown memanggil `selectHtmlArchiveEntry` untuk membangun ulang `html_source`/`html_preview` dari `html_package` yang sama tanpa mengubah file ZIP.

## 14. Supported upload formats

| Kind | Format yang diterima | Batas ukuran aktual |
| --- | --- | --- |
| `design_md` | UTF-8 Markdown (`text/markdown`) | 1 MB (`1_000_000` bytes) |
| `design_data` | JSON v2 terstruktur (`application/json`) | 2 MB (`2_000_000` bytes) |
| `html_source` | UTF-8 HTML lengkap (`text/html`) | 5 MB (`5_000_000` bytes) |
| `html_preview` | UTF-8 HTML (`text/html`) | Mengikuti `SCRAPE_ARTIFACT_LIMITS.preview_html` |
| `html_package` | Single-disk ZIP (`application/zip`) | 25 MB (`25_000_000` bytes) |
| `asset` | PNG, JPEG, WebP, AVIF, GIF, SVG aman, ICO, CSS, WOFF, WOFF2 | 10 MB per file, maks 100 file |
| `thumbnail` | PNG, JPEG, WebP, AVIF (raster saja) | 2 MB (`2_000_000` bytes) |
| `favicon` | PNG, ICO, WebP | 256 KB (`262_144` bytes) |
| Total aktif per template | — | 100 MB (`100_000_000` bytes) |

## 15. Archive validation where applicable

Diimplementasikan di `src/features/templates/services/html-archive-zip.ts` dan `html-archive.ts` murni di memori menggunakan `node:zlib` (`inflateRawSync` dengan `maxOutputLength` dan `crc32` bawaan Node 24/Bun) tanpa dependency tambahan dan tanpa menulis file ke working directory:

- Menolak multi-disk, ZIP64, dan entry terenkripsi (GPBF bit `0x01` / `0x40`).
- Menolak symlink Unix (`(externalAttrs >>> 16) & 0o170000 === 0o120000`) dan special file.
- Menolak path traversal (`..`, `.`), path absolut (`/`), backslash (`\`), drive letter (`C:`), control char, UTF-8 invalid, dan segmen yang gagal `assertSafeArtifactKey`.
- Menolak duplikat case-insensitive serta konflik prefix file-vs-direktori.
- Menolak arsip bersarang (`.zip`, dll.), executable (`.js`, `.exe`, `.sh`, dll.), dan ekstensi di luar allowlist (`.html`, `.htm`, `.css`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.avif`, `.gif`, `.svg`, `.ico`, `.woff`, `.woff2`).
- Guard decompression bomb: maks 200 raw entry, 120 file (maks 20 HTML, 100 asset), 50 MB total uncompressed, rasio kompresi maks 100:1 untuk file >1 MB, verifikasi panjang uncompressed dan checksum CRC-32.
- Seluruh asset divalidasi ulang lewat `validateTemplateArtifact` (magic bytes, SVG XSS guard, font signature).
- Jika seluruh file berbagi satu wrapper directory (mis. `site/index.html`, `site/assets/style.css`), prefix tunggal tersebut dilepas hanya pada path manifest turunan; ZIP asli tetap utuh.
- Dialog inspeksi ringan `TemplateArchiveFilesDialog` menampilkan daftar file aktual dan ukuran dalam tabel scrollable terbatas.

## 16. Screenshot management

- `TemplateMediaSection` mendukung drag-and-drop dan pemilih file untuk Screenshot (wajib untuk publish) dan Favicon (opsional) di kedua tipe template.
- Menampilkan preview asli dengan rasio terjaga (`object-fit: contain`), nama/format, dimensi piksel aktual, ukuran byte, input Alt text, serta aksi `Replace` dan `Remove`. Tidak ada browser chrome dekoratif atau screenshot palsu.
- Draft screenshot tetap private (`private, no-store`, khusus admin); screenshot template published disajikan publik via `/api/templates/{slug}/thumbnail` dengan revalidasi `ETag`/`max-age=0`.

## 17. Licensing and attribution

- `TemplateLicensingSection` memuat field sesuai skema TPL-01: `originalUrl`, `authorName`, `authorUrl`, `licenseId` (input + datalist SPDX umum maupun `LicenseRef-`), `licenseNotes`, `redistribution` (`unverified`/`permitted`/`prohibited`), `redistributionNote` (bukti izin internal, tidak pernah diekspos ke katalog publik), dan checkbox konfirmasi eksplisit.
- Tidak menetapkan lisensi default (tidak otomatis `MIT`). Publikasi tetap gagal di server jika `licenseId`, `redistribution === "permitted"`, atau `redistributionNote` kosong.

## 18. Draft persistence

- Tombol eksplisit `Save draft` membuat/memperbarui row melalui API CSRF-protected.
- Saat membuat template baru di `/admin/templates/new`, file yang dipilih sebelum penyimpanan pertama ditahan di memori dengan label `Pending upload (saves with draft)` lalu diunggah setelah row draft berhasil dibuat; bila sebagian upload gagal, error sebenarnya ditampilkan.
- Tracking dirty state + `useBlocker` (TanStack Router) + `beforeunload` melindungi perubahan belum disimpan dengan dialog konfirmasi `Unsaved changes` (`Stay` / `Discard changes`). Tidak ada autosave liar.

## 19. Publication lifecycle

- Mengikuti state machine TPL-01 (`draft → published → unpublished → published`, `draft|unpublished → deleted`).
- Upload tidak pernah mempublikasikan template secara otomatis.
- Checklist 5 baris pada `TemplatePublicationPanel` (`General information`, resource utama, `Screenshot`, `Design review` / `Valid preview`, `License information`) dihitung murni dari hasil `evaluatePublication(...)` server-side — tidak pernah dari status field frontend saja.
- Tombol otoritatif `Publish` hanya berada di top action bar (tanpa tombol `Publish` duplikat di panel samping), disabled saat belum tersimpan, dirty, atau masih terdapat requirement.
- Konfirmasi `PublishTemplateDialog` menampilkan nama template aktual dan menampilkan daftar `issues` dari server bila `422 PUBLICATION_BLOCKED`.

## 20. Published-template update strategy

Sesuai kontrak immutability TPL-01, TPL-06 memakai workflow eksplisit **unpublish-before-edit**:

- Ketika template berstatus `published`, seluruh input, tombol upload/replace/remove, dan `Save draft` dikunci; panel publikasi menjelaskan alasan lock serta menyediakan tautan `View published template ↗` dan aksi `Unpublish`.
- Perubahan/penggantian resource baru tidak pernah bisa bocor sebagian ke katalog publik atau pengunjung aktif. Tidak ada infrastruktur revisi ganda yang diperkenalkan tanpa kebutuhan.

## 21. Administrator preview

- `/admin/templates/$templateId/preview` (`admin-template-preview-view.tsx`) menampilkan banner tipis `← Back to editor` | `Administrator preview · {Status}` lalu merender langsung komponen asli `TemplateDetailView` (TPL-04) atau `HtmlTemplateDetail` (TPL-05).
- Preview inline HTML di dalam editor (`template-html-inline-preview.tsx`) juga memakai ulang `TemplatePreviewFrame` dengan `sandbox=""`, `referrerPolicy="no-referrer"`, serta kontrol Desktop/Tablet/Mobile.
- Akses draft preview dibatasi khusus admin di level server (`assertTemplateAccess(viewer, "open", template)`).

## 22. Unpublication behavior

- `UnpublishTemplateDialog` memanggil `POST /api/admin/templates/$id/status` dengan `{ action: "unpublish", expectedUpdatedAt }`.
- Efek instan diverifikasi oleh integration test: template hilang dari katalog publik, `getTemplateDetail` untuk member mengembalikan `404`, endpoint preview draft mengembalikan `404` untuk member, dan akses edit/preview admin tetap terjaga.

## 23. Delete behavior

- `DeleteTemplateDialog` memakai styling `.button-destructive` dan hanya ditampilkan untuk status `draft` atau `unpublished`.
- Menjalankan soft delete TPL-01 (`deletedAt`), mencatat `admin_audit_logs` (`template_delete`), dan mempertahankan slug tetap reserved agar link lama tidak pernah menunjuk konten baru.
- Tidak menghapus extraction artifact milik user maupun objek R2 di luar prefix `templates/{templateId}/`.

## 24. Storage architecture

- Memakai `ArtifactStore` private (Cloudflare R2 SigV4 di production, filesystem store untuk test lokal) dengan key server-generated `templates/{templateId}/{kind}/v{version}-{artifactId}.{ext}`.
- Object key tidak pernah dikirim ke client, tidak pernah diterima dari input client, dan seluruh bucket tetap private. Tidak ada presigned URL.

## 25. Resource replacement and cleanup

- Penggantian resource membuat versi baru dengan key unik dan memensiunkan versi lama menjadi `superseded` di bawah row lock (`lockTemplate`).
- `removeTemplateArtifact` memensiunkan artifact pasangan secara konsisten: menghapus `design_md` turut memensiunkan `design_data`; menghapus `html_package` turut memensiunkan `html_source`, `html_preview`, dan seluruh `asset` aktif.
- `discardPending` pada `src/features/templates/services/artifacts.ts` kini memverifikasi `isTemplateOwnedStorageKey(templateId, key)` dan memastikan tidak ada baris `template_artifacts` lain yang mereferensikan key tersebut sebelum memanggil `store.delete`.
- Objek `superseded` dan milik template soft-deleted tetap tersimpan sesuai kebijakan retensi TPL-01. **Catatan jujur:** tidak ada garbage collector terjadwal otomatis yang diimplementasikan di TPL-06.

## 26. Database and storage consistency

- Upload baru ditulis ke row `pending`, byte diunggah ke storage, lalu diaktifkan secara transaksional di bawah `SELECT ... FOR UPDATE`.
- Kegagalan di tengah pasangan penulisan (`design_md` + `design_data`, `html_source` + `html_preview`, atau `html_package` + entry + `asset` rows) memicu rollback kompensasi (`rollbackDesignMdActivation` / `restoreArtifactRow`) yang mengembalikan slot sebelumnya ke `active` dan menandai row baru `failed`.
- Optimistic concurrency (`expectedUpdatedAt` opsional pada update, upload, remove, html-entry, dan status) menolak submit stale dengan `409 INVALID_STATE`.

## 27. Security and resource limits

- Validasi byte aktual (magic bytes gambar, SVG XSS guard, WOFF/WOFF2 signature, UTF-8 fatal, complete HTML, parser AST bounded TPL-03, inspeksi ZIP bounded CRC-32 + `maxOutputLength`).
- Nol eksekusi HTML/JS/Markdown untrusted di server, nol fetch URL eksternal (tidak ada SSRF), preview tetap `sandbox=""` + CSP ketat bahkan untuk administrator.
- Nol pemanggilan extraction engine, AI, atau konsumsi kredit pada alur manual TPL-06 (diverifikasi oleh assertion 0 baris di `scrapes`, `credit_operations`, dan `billing_periods`).

## 28. Responsive administration layout

- CSS di `src/styles/admin-templates.css` dan `src/styles/admin-template-editor.css` mengikuti token dan breakpoint admin existing (`<=1023px` editor menumpuk panel publikasi di atas form dan split review menjadi satu kolom; `<=639px` form dua kolom menjadi satu kolom; tabel memiliki scroll horizontal lokal di `.admin-table-scroll`).

## 29. Existing components reused

- Admin shell & layout: `AdminShell`, `AdminSidebar`, `AdminHeader`, `AdminPage`, `AdminPageHeader`, `AdminFilterToolbar`, `AdminTableSurface`, `AdminEmptyState`, `AdminTableSkeleton`, `AdminPagination`, `AdminDialog`.
- Primitives: Knowns `Menu`, `Tooltip`, `Notice`, tombol `.button-primary` / `.button-secondary` / `.button-destructive` / `.button-ghost`, kelas form `.field` / `.field-group` / `.toggle-field`.
- Template domain: `TemplateDetailView` (TPL-04), `TemplateSourceViewer` (TPL-04), `HtmlTemplateDetail` (TPL-05), `TemplatePreviewFrame` (TPL-05), `TYPE_LABELS`, `templateCategoryLabel`, `isSafeColor`/`isSafeRadius`/`isSafeSpacingShorthand`/`isSafeBoxShadow`.

## 30. Upstream repositories and actual source files studied

Revisi di-pin langsung melalui GitHub API / raw source pada 2027-01-02 (dan `node_modules` lokal untuk package terpasang):

| Repository | Revisi | Path / fungsi yang diperiksa |
| --- | --- | --- |
| [directus/directus](https://github.com/directus/directus) | `7ef25318fc81c6d713b03e8ba2cc78ee1989facf` | `api/src/services/items.ts` (`createOne`, `readByQuery`, `updateOne`, `deleteOne`), `api/src/services/files.ts` (`uploadOne`, `sanitizeFilepath`, `assertValidStoragePath`) |
| [payloadcms/payload](https://github.com/payloadcms/payload) | `e2ef403795f40adaa150f53263b49c0adc86c5cf` | `packages/payload/src/collections/operations/updateByID.ts` (`updateByIDOperation`, pemisahan flag `draft` & akses operasi) |
| [strapi/strapi](https://github.com/strapi/strapi) | `34eb4370b8ca2eabd707bc86f076c7dd3397a937` | `packages/core/content-manager/server/src/services/document-manager.ts` (`publish`, `publishMany`, `unpublish`, `unpublishMany`, `delete`, `discardDraft`) |
| [101arrowz/fflate](https://github.com/101arrowz/fflate) | `cdd3dcc97a2441145b8195fdf11119e9275e95c4` | `src/index.ts` (`unzipSync`, `Object.create(null)`, batas rasio kompresi) |
| [thejoshwolfe/yauzl](https://github.com/thejoshwolfe/yauzl) | `f5798e15204ffbb9a428b00217e4659684a41b0f` | `index.js` (`generalPurposeBitFlag`, `externalFileAttributes`, `isEncrypted`, `AssertByteCountStream`) |
| [sindresorhus/file-type](https://github.com/sindresorhus/file-type) | `5c400da13d4c03aefa9604f6fccefbd1da6dc689` | Keberadaan struktur `source/index.js` (dievaluasi; tetap memakai validator signature lokal `validateStoredImage` yang sudah ada) |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | `9e3d25c63d68a5ea920675164d574a1a7b495029` | `apps/v4/registry/new-york-v4/ui/alert-dialog.tsx` |
| [radix-ui/primitives](https://github.com/radix-ui/primitives) | `c86dc05ec93f24ef1a1475d551124abd7335365a` | Referensi dialog/menu/tabs (dibaca ulang bersama catatan TPL-04/05) |
| Installed packages | `better-auth@1.7.31`, `@tanstack/react-router@1.171.0`, `@tanstack/react-start@1.170.1`, `drizzle-orm@0.45.4` | `useBlocker.d.ts` lokal, middleware `adminOnly`, transaksi Drizzle |

## 31. Adapted implementation techniques

- **Directus**: sanitasi dan validasi lokasi storage server-side (`assertSafeArtifactKey`, `isTemplateOwnedStorageKey`) serta penanganan penggantian slot secara eksplisit di dalam transaksi.
- **Payload CMS**: pemisahan operasi penyimpanan draft dari publikasi serta penegakan access control di setiap service.
- **Strapi**: pemisahan aksi `publish`/`unpublish`/`delete` dari update metadata biasa di dalam transaksi DB.
- **fflate / yauzl**: penolakan ZIP terenkripsi, validasi symlink dari `externalFileAttributes`, batas rasio kompresi, dan verifikasi panjang byte serta CRC-32 — diimplementasikan langsung dengan `node:zlib` (`inflateRawSync` + `crc32`) tanpa menambah dependency baru.
- Tidak ada kode proprietary atau aset pihak ketiga yang disalin.

## 32. Comparison against mandatory visual blueprints

| Blueprint | Implementasi | Status |
| --- | --- | --- |
| Navigasi `Templates` di admin shell existing | `admin-sidebar.tsx` + `admin-header.tsx` | Implemented |
| List tanpa stat cards, tabs tipe, search/filter, thumbnail row, menu `⋯`, pagination | `admin-templates-view.tsx`, `admin-templates-table.tsx`, `template-row-menu.tsx` | Implemented |
| Modal `New template` ringkas (DESIGN.md / HTML) | `template-type-dialog.tsx` | Implemented |
| Editor bersama 70–75% / 25–30%, form kontinu, checklist server-driven | `template-editor.tsx`, `template-publication-panel.tsx` | Implemented |
| Upload DESIGN.md (empty/parsing/parsed/review/diagnostics) | `template-design-resource-section.tsx` | Implemented |
| Review split 50:50 + dialog edit kontekstual + original source | `admin-design-review-view.tsx`, `design-review-list.tsx`, `template-review-edit-dialog.tsx` | Implemented |
| Upload HTML self-contained & ZIP multi-file + entry selector + `Template files` modal | `template-html-resource-section.tsx`, `template-archive-files-dialog.tsx` | Implemented |
| Preview inline terisolasi & halaman preview admin TPL-04/TPL-05 | `template-html-inline-preview.tsx`, `admin-template-preview-view.tsx` | Implemented |
| Screenshot & Alt text & Favicon | `template-media-section.tsx` | Implemented |
| Licensing & redistribution confirmation | `template-licensing-section.tsx` | Implemented |
| Dialog konfirmasi Publish / Unpublish / Delete | `template-lifecycle-dialogs.tsx` | Implemented |

## 33. Changed files

- **Ingestion & archive services**: `src/features/templates/services/{html-archive-zip,html-archive,html-archive.test,html-ingestion,ingestion,artifacts,records}.ts`
- **Admin services, types, API routes**: `src/features/templates/types/admin.ts`, `src/features/templates/services/{admin,lifecycle,admin-workspace,admin-http,admin-server-fn,admin-ingestion.integration.test}.ts`, `src/routes/api/admin/templates/{$templateId,$templateId.artifacts.remove,$templateId.design-review,$templateId.html-entry}.ts`
- **Admin navigation & page routes**: `src/features/admin/components/{admin-sidebar,admin-header,admin-shell-ui.test}.tsx`, `src/features/admin/admin-routes.test.ts`, `src/routes/admin/{templates.index,templates.new,templates.$templateId.edit,templates.$templateId.review,templates.$templateId.preview}.tsx`, `src/routeTree.gen.ts`
- **Admin template UI & styles**: `src/features/templates/components/admin/` (25 komponen/util/hook + `admin-templates-ui.test.tsx`), `src/styles/{admin-templates,admin-template-editor,globals}.css`
- **Completion report**: `docs/TPL-06-admin-template-management.md`

Seluruh file sumber baru dijaga di bawah batas 400 baris (`admin-templates-view.tsx` 326 baris, `use-template-editor.ts` 347 baris).

## 34. Actual verification commands and results

| Command | Hasil aktual |
| --- | --- |
| `bunx --no-install biome check --write <TPL-06 files>` + re-check file yang diperbaiki | **PASS** (0 error; 4 info fragment ringan di test helper) |
| `bun run typecheck` (`tsc --noEmit`) | **PASS** (`TSC_EXIT=0`, 0 error) |
| `bun run build` (`vite build`) | **PASS** (`BUILD_EXIT=0`, 8098 modules; warning lama `provider-bottom-glow.svg` tidak berubah) |
| Client bundle isolation check (`dist/client/*.js`) | **PASS** (`CLIENT_BUNDLE_CLEAN`) |
| `vitest run` suite TPL-06 + regresi (9 file pada run utama + 3 file pada run ulang setelah perbaikan test) | **PASS 12/12 file, 83/83 tests** (rincian di bawah) |

Rincian 83 test lulus (tanpa double-counting):
- `admin-ingestion.integration.test.ts` (5/5): auth 401/403 semua endpoint baru, filter/search server-side + literal escaping, `expectedUpdatedAt` 409, ingestion HTML + ZIP + ganti entry + publish + preview admin/member + unpublish + remove turunan, ingestion DESIGN.md + review override tanpa mutasi source + 0 kredit/billing/scrapes.
- `html-archive.test.ts` (6/6): `DEV_HTML_ZIP`, ZIP terkompresi + wrapper strip, traversal/absolut/backslash/drive/symlink, duplikat/executable/nested zip/enkripsi/CRC, tanpa HTML/konflik dir, bom rasio kompresi.
- `admin-templates-ui.test.tsx` (5/5): helpers & validasi, mapping checklist server-side, empty state + dialog `New template`, menu aksi kontekstual `draft` vs `published`, lock state editor `published`.
- `design-ingestion.integration.test.ts` (6/6), `delivery.integration.test.ts` (10/10), `lifecycle.integration.test.ts` (11/11), `catalog.integration.test.ts` (6/6), `admin-http.integration.test.ts` (4/4), `publication.test.ts` (8/8), `artifact-rules.test.ts` (5/5), `admin-shell-ui.test.tsx` (7/7), `admin-routes.test.ts` (10/10).

Tidak dijalankan: Browser QA otomatis, screenshot comparison, live Cloudflare R2, push otomatis, dan deploy.

## 35. Manual visual acceptance checklist

**Status: PENDING** (belum diverifikasi secara visual pada browser oleh pemilik project).

- [ ] `Templates` tampil di navigasi admin existing tanpa shell terpisah.
- [ ] Tabel kompak dan terbaca; filter tipe, search, status, kategori, dan pagination mudah diakses; tanpa stat cards dekoratif.
- [ ] Thumbnail, nama, kategori, tipe, status, dan tanggal updated tampil akurat; menu baris `⋯` sesuai state.
- [ ] `New template` membuka dialog pemilihan tipe yang ringkas.
- [ ] Editor bersama menampilkan bagian metadata, resource, review/preview, licensing, dan panel publikasi secara proporsional.
- [ ] Upload DESIGN.md menampilkan state kosong, processing jujur, hasil parse, dan diagnostik hanya saat relevan.
- [ ] Review split DESIGN.md menampilkan dokumentasi terstruktur dan source asli berdampingan; dialog edit kontekstual rapi.
- [ ] Upload HTML dan ZIP menampilkan state aktual, entry selector, modal `Template files`, dan preview terisolasi dengan kontrol viewport.
- [ ] Draft tetap tersembunyi; published terkunci; konfirmasi Publish/Unpublish/Delete jelas.
- [ ] Responsif tablet/mobile menumpuk rapi tanpa overflow horizontal level halaman.

## 36. Remaining limitations

- Adapter R2 live belum diuji untuk artefak template; seluruh test integrasi memakai filesystem store sementara.
- Belum ada garbage collector terjadwal untuk objek `superseded` / `failed` / template soft-deleted.
- Pembaruan template `published` memakai alur eksplisit `unpublish → edit → publish` (belum mendukung dual draft revision paralel).
- Pencarian admin memakai `ILIKE` tanpa index trigram (memadai untuk katalog kurasi).
- Pengelolaan supporting `asset` individual dari UI belum dibuat sebagai tabel upload terpisah (mendukung seluruh aset yang dibundel di dalam arsip ZIP `html_package` maupun endpoint `POST /artifacts?kind=asset&path=...`).
- Manual visual acceptance berstatus `PENDING`.

## 37. TPL-07 integration contract

TPL-07 dapat langsung membuat draft dari ekstraksi selesai milik admin dan memasukkan artefaknya tanpa menduplikasi UI, validasi, atau storage logic TPL-06:

- **Entrypoint**: `ingestTemplateResource(deps, viewer, templateId, input)` di `src/features/templates/services/ingestion.ts` (dan `createTemplateDraft` dengan `sourceScrapeId` di `src/features/templates/services/admin.ts`).
- **Tipe input (`TemplateResourceInput`)**: `design_md` (opsional `canonicalLanguage`, `origin: "extraction"`, `sourceUrl`, `capturedAt`), `html_source`, `html_package` (opsional `entryPath`), `thumbnail` (opsional `alt`), `favicon`, `asset` (`path`). Tidak memerlukan objek browser `File` atau `FormData`.
- **Otorisasi**: `viewer` harus admin terverifikasi (`requireTemplateAdmin`); `sourceScrapeId` hanya menerima ekstraksi `completed` milik admin tersebut (provenance saja, tidak mengambil alih kepemilikan objek extraction).
- **Kepemilikan & penyalinan**: TPL-07 wajib **menyalin byte** dari artifact ekstraksi lalu memberikannya ke `ingestTemplateResource`, sehingga key storage template baru (`templates/{templateId}/...`) sepenuhnya terpisah dari storage extraction user.
- **DESIGN.md**: bila model kanonik `DesignLanguage` v1 sudah tersedia dari hasil ekstraksi, kirimkan lewat `canonicalLanguage` agar `adaptCanonicalDesignLanguage` berjalan langsung tanpa reparsing Markdown.
- **HTML & screenshot**: byte HTML asli dikirim sebagai `html_source` (otomatis divalidasi & dibuat `html_preview`), atau ZIP sebagai `html_package`; screenshot raster dikirim sebagai `thumbnail`.
- **Draft & publikasi**: draft tidak pernah dipublikasikan otomatis. Admin tetap meninjau metadata, lisensi, `redistributionNote`, dan hasil validasi di `/admin/templates/$templateId/edit` sebelum menekan `Publish`.
- **Idempotensi & cleanup**: `ingestDesignMarkdown` dan `ingestHtmlSource` aman dipanggil ulang untuk byte identik; kegagalan mid-write memicu rollback kompensasi. TPL-07 tidak boleh menghapus objek extraction asli milik user saat mengganti atau menghapus template.

## 38. Atomic commit hashes

| Commit | Pesan |
| --- | --- |
| `3ac7bfb` | `feat(templates): add shared resource ingestion and archive validation` |
| `7a8b4b6` | `feat(templates): extend admin queries, concurrency checks, and API routes` |
| `a860628` | `feat(admin): integrate template management navigation and routes` |
| `f4f0fb5` | `feat(templates): implement admin list, shared editor, review, and preview UI` |
| *(commit laporan ini)* | `docs(templates): document admin management and TPL-07 ingestion contract` |

Status remote: belum di-push sesuai instruksi `docs/prompts/p4.md` bagian 54 ("Do not push automatically. Do not deploy."). Perubahan lokal milik user pada `docs/prompts/p1.md`–`p5.md` tetap terjaga tanpa disentuh.
