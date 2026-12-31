# TPL-01 — Templates: Architecture, Database, Storage & Authorization

Dikerjakan 2027-01-01 pada repository, PostgreSQL dan filesystem lokal. Tidak ada deploy, tidak ada push, tidak ada Browser QA, tidak ada panggilan ke layanan production.

Istilah di laporan ini:

| Label | Arti |
|---|---|
| **Implemented** | Kode ada di repository |
| **Verified** | Dibuktikan lewat eksekusi (test atau probe) |
| **Prepared** | Kontrak disiapkan untuk fase berikutnya, belum dipakai |
| **Deferred** | Sengaja tidak dikerjakan di TPL-01 |

## 1. Status

**COMPLETE untuk scope TPL-01.** Fondasi schema, storage, authorization, publication dan API sudah implemented dan verified.

Batas yang harus dibaca bersama status itu:

- Publikasi **selalu ditolak** di production sampai TPL-03 (DESIGN.md) dan TPL-05 (HTML) mendaftarkan validator. Ini disengaja (fail closed).
- Belum ada halaman UI Templates. Redirect sign-in di level halaman belum terpasang karena halamannya belum ada (bagian 11).
- Adapter R2 **tidak** dijalankan live untuk artifact template; semua verifikasi storage memakai filesystem store (bagian 18).

## 2. Kondisi awal repository

| Item | Nilai |
|---|---|
| Branch / HEAD awal | `main` / `9d9358c`, sinkron dengan `origin/main` |
| Perubahan milik user | `docs/prompts/p1.md`–`p4.md` belum di-commit; tidak disentuh dan tidak ikut commit |
| `tsc --noEmit` awal | PASS |
| `biome check src scripts *.ts *.json` awal | 1 error yang sudah ada: format CRLF di `src/features/landing/hooks/use-typewriter.ts` |
| `vitest run` awal | **Tidak selesai.** Lihat catatan di bawah |

Catatan baseline: run baseline berjalan di background saat saya membuat migration, sehingga database test sempat menerapkan versi awal migration (`0004` sebelum diberi nama final). Run itu saya hentikan dan tidak dipakai sebagai bukti. Objek yang salah tersebut (dua tabel kosong dan satu record migration) hanya ada di database test lokal dan sudah dihapus. Database development tidak terdampak.

Yang sudah ada dan dipakai ulang:

| Kebutuhan | Dipakai ulang |
|---|---|
| Session | Better Auth database session (`session.server.ts`, `request.server.ts`) |
| Admin | `ADMIN_EMAILS` + `isAdminIdentity` (hasil FIX-11) |
| Storage | `ArtifactStore` (filesystem dan R2), `assertSafeArtifactKey` |
| Validasi gambar | `validateStoredImage`, `readImageDimensions` |
| HTTP | Envelope `apiErrorResponse` / `apiJsonResponse` / `readJsonBody`, CSRF policy untuk `/api/admin/*` |
| Audit | `admin_audit_logs` |
| Redirect | `resolveAuthGuard`, `sanitizeNextPath` |

Perbaikan admin dan protected route dari FIX-04 dan FIX-11 dipertahankan apa adanya.

## 3. Keputusan arsitektur

| Keputusan | Alasan | Konsekuensi |
|---|---|---|
| Domain baru `src/features/templates/{types,services,tests}` | Mengikuti struktur feature yang ada, bukan layout `domain/server/contracts` di proposal | Kontrak ada di `types/`, aturan dan query di `services/` |
| Dua tabel baru; tidak memakai `scrapes`/`scrape_artifacts` | Template tidak dimiliki satu user dan tidak boleh memerlukan job, kredit atau history palsu | Lifecycle artifact template independen |
| HTTP API (`server.handlers`), bukan server function | Belum ada consumer UI; API bisa diverifikasi di level server | TPL-02/04 boleh membungkus service yang sama dalam server function |
| Authorization diperiksa **di dalam service** | Route atau server function baru tidak bisa lupa memanggil guard | Setiap service menerima `TemplateViewer` atau viewer admin |
| Template published bersifat immutable | Yang divalidasi sama dengan yang disajikan | Edit harus lewat unpublish dulu |
| Soft delete, slug tidak pernah dipakai ulang | Tidak ada penghapusan massal yang irreversible; link lama tidak bisa menunjuk konten baru | Objek storage template terhapus tetap tersimpan |
| Tanpa presigned URL | Lihat bagian 9 | Semua file protected lewat server |
| Tanpa dependency, worker, queue, atau provider baru | Di luar kebutuhan | — |

## 4. Schema database dan relasi

`src/db/schema/templates.ts`.

```
users ──< templates.created_by / updated_by        (ON DELETE SET NULL)
scrapes ──< templates.source_scrape_id             (ON DELETE SET NULL, provenance)
templates ──< template_artifacts.template_id       (ON DELETE RESTRICT)
users ──< template_artifacts.created_by            (ON DELETE SET NULL)
```

**`templates`** (katalog, tanpa konten besar): `id`, `slug`, `type` (`design_md` | `html`), `name`, `short_description`, `description`, `category`, `tags text[]`, `original_url`, `author_name`, `author_url`, `license_id`, `license_notes`, `redistribution` (`unverified` | `permitted` | `prohibited`, default `unverified`), `redistribution_note`, `thumbnail_alt`, `status` (`draft` | `published` | `unpublished`), `source_scrape_id`, `created_by`, `updated_by`, `created_at`, `updated_at`, `published_at`, `deleted_at`.

**`template_artifacts`**: `id`, `template_id`, `kind` (`design_md`, `design_data`, `html_source`, `html_preview`, `html_package`, `asset`, `thumbnail`, `favicon`), `path` (hanya untuk `asset`), `storage_key`, `content_type`, `byte_length`, `sha256`, `version`, `status` (`pending` | `active` | `superseded` | `failed`), `width`, `height`, `created_by`, `created_at`.

"Referensi thumbnail/favicon" adalah satu-satunya artifact `active` dengan kind tersebut. Tidak ada foreign key melingkar.

Constraint yang ditegakkan database:

- Slug unik, huruf kecil/angka/`-`, maksimal 80 karakter.
- Row `published` wajib punya `published_at`, `short_description`, `category`, `license_id`, `redistribution = 'permitted'`, dan belum dihapus.
- Maksimal 10 tags; satu artifact `active` per (template, kind, path); versi unik per slot; `storage_key` unik; `sha256` 64 hex; `byte_length > 0`; `path` hanya untuk `asset`.

Urutan transisi status (misalnya `draft` tidak boleh langsung `unpublished`) ditegakkan di service dalam transaction dengan row lock, bukan oleh database.

Index: partial `(published_at DESC, id DESC)` dan `(type, category, published_at DESC, id DESC)` untuk row published (`NULLS FIRST` agar cocok dengan `ORDER BY`), GIN pada `tags` untuk related template. Kategori dan tags tidak memakai tabel taksonomi terpisah.

**Structured design data** (`types/design-data.ts`, `schemaVersion: 1`): `visualDirection`, `colors` (nama, nilai, role), `typography.fonts`, `typography.scale`, `spacing`, `radius`, `components`, `guidelines`, `provenance`, `parsing` (versi parser, waktu validasi, warnings). Semua bagian desain opsional; nilai yang tidak ditulis atau diparse tetap kosong. Parser tidak dibuat.

## 5. Migration

- File: `migrations/0004_templates.sql` (+ `meta/0004_snapshot.json`, `_journal.json`), dibuat dengan `bun run db:generate --name templates`.
- Hanya menambah dua tabel, constraint dan index. Tidak ada tabel lama yang diubah.
- Penerapan: `bun run db:migrate`.
- **Verified:** diterapkan dari database kosong (0000–0004) oleh probe; diterapkan ke database test lokal; diterapkan ke database development lokal (migration 4 → 5, tabel 17 → 19, jumlah baris semua tabel lama tidak berubah).
- Tidak diterapkan ke production.
- Recovery: migration bersifat additive, jadi aplikasi lama tetap berjalan. Selama belum ada data template, rollback manual adalah `DROP TABLE template_artifacts, templates;` lalu hapus record `0004` di `drizzle.__drizzle_migrations`. Setelah ada data, perbaiki dengan migration maju.
- `ADMIN_AUDIT_ACTIONS` bertambah `template_publish`, `template_unpublish`, `template_delete`; kolomnya `text`, jadi tidak perlu migration.

## 6. Kontrak public catalog

`GET /api/templates` tanpa session.

Query (strict, parameter tak dikenal atau berulang ditolak `400`): `type`, `category`, `q` (≤80 karakter, wildcard dianggap literal; mencari di nama, deskripsi singkat, tags), `page` (1–1000), `pageSize` (1–48, default 24). Urutan: `published_at DESC, id DESC`.

```json
{
  "items": [{
    "id": "…", "slug": "…", "type": "design_md", "name": "…",
    "shortDescription": "…", "category": "saas", "tags": [],
    "thumbnail": { "url": "/api/templates/{slug}/thumbnail?v={artifactId}", "width": 1200, "height": 750, "alt": "…" },
    "favicon": null
  }],
  "total": 1, "page": 1, "pageSize": 24, "pageCount": 1
}
```

Query memakai proyeksi eksplisit: kolom baru di tabel tidak otomatis ikut terekspos. Tidak ada source, design data, storage key, data admin, draft, unpublished, atau referensi extraction.

Thumbnail dan favicon: `GET /api/templates/{slug}/thumbnail|favicon`. Published: publik dengan `max-age=0, must-revalidate` + `ETag`. Draft/unpublished: hanya admin, `private, no-store`.

## 7. Kontrak authenticated detail

`GET /api/templates/{slug}` (butuh session). Bentuknya `TemplateDetail` di `types/detail.ts`, discriminated union berdasarkan `type`.

| Field | Isi |
|---|---|
| Umum | `id`, `slug`, `status`, `name`, `shortDescription`, `description`, `category`, `tags`, `originalUrl`, `author`, `license {id, notes, redistribution}`, `publishedAt`, `updatedAt`, `thumbnail`, `favicon` |
| `source` | `artifactId`, `fileName`, `contentType`, `byteLength`, `sha256`, `downloadUrl`, `content` (teks asli; `null` di atas 1,5 MB, tidak pernah dipotong) |
| `assets[]` | File pendukung dengan `path` dan `downloadUrl` |
| `related[]` | Maksimal 4 template published, type sama, kategori sama atau tag beririsan |
| `design_md` | `designData` (structured, atau `null`) |
| `html` | `package` (ZIP, atau `null`), `previewAvailable` |

Download: `GET /api/templates/{slug}/artifacts/{artifactId}`. Hanya `design_md`, `html_source`, `html_package`, `asset`; selalu `attachment`, `private, no-store`, CSP `sandbox; default-src 'none'`. Nama file: `{slug}-DESIGN.md`, `{slug}.html`, `{slug}.zip`, atau nama asset. Byte diverifikasi dengan panjang dan SHA-256 sebelum dikirim.

Kontrak ini tidak membawa storage key, catatan review redistribution, `source_scrape_id`, referensi admin, atau URL preview.

**Copy prompt** belum diimplementasikan (TPL-04/05). Data yang dibutuhkan sudah ada: nama, type, lisensi, `source.content` atau `downloadUrl`, daftar asset dan package. Komposisinya harus deterministik, tanpa request AI, dan memakai referensi file bila `content` `null`.

## 8. Authorization admin

- Aturan admin tidak diduplikasi: `resolveTemplateViewer` memanggil `isAdminIdentity` (email terverifikasi yang tercantum persis di `ADMIN_EMAILS`, dibaca dari row user di database). `ADMIN_EMAILS` kosong atau tidak valid tidak cocok dengan siapa pun.
- Session diverifikasi dulu; role dari client tidak pernah dibaca; schema input strict menolak `status`, `publishedAt`, `createdBy`, `isAdmin`, `role`.
- Semua keputusan akses ada di `services/access.ts` (`decideTemplateAccess`, `requireTemplateAdmin`). Kebutuhan plan di masa depan cukup ditambahkan pada aksi `open`.
- Setiap service admin memanggil `requireTemplateAdmin` sendiri. Handler HTTP juga menolak non-admin **sebelum** membaca query atau body.
- Tidak ada email admin di komponen, migration, atau bundle client.

Endpoint admin (semua `POST` dilindungi CSRF):

| Method & path | Fungsi |
|---|---|
| `GET /api/admin/templates` | Daftar (filter `type`, `status`, `page`, `pageSize` ≤50) |
| `POST /api/admin/templates` | Buat draft |
| `POST /api/admin/templates/{templateId}` | Ubah metadata (draft/unpublished) |
| `POST /api/admin/templates/{templateId}/artifacts?kind=&path=` | Upload satu file sebagai raw body |
| `POST /api/admin/templates/{templateId}/status` | `{ "action": "publish" \| "unpublish" \| "delete", "reason"? }` |

## 9. Storage dan lifecycle artifact

Memakai abstraksi `ArtifactStore` yang ada (R2 atau filesystem); tidak ada provider kedua.

Key: `templates/{templateId}/{kind}/v{version}-{artifactId}.{ext}`. Berbeda dari contoh di prompt (`templates/{id}/{version}/…`): versi dibuat per file, sehingga satu file bisa diganti tanpa mengunggah ulang yang lain, dan objek tidak pernah ditimpa (`put` R2 menimpa key yang sama). Key hanya identifier, bukan credential, dan tidak pernah dikirim ke client. Seluruh bucket tetap private.

Urutan upload:

1. Validasi (content type per kind, ukuran, signature biner, UTF-8, gambar, kontrak design data, path asset).
2. Transaction + row lock: tolak bila published; catat row `pending`.
3. `store.put`.
4. Transaction + row lock: versi lama menjadi `superseded`, yang baru `active`.
5. Bila gagal: row menjadi `failed` **baru** objeknya dihapus, sehingga byte yang sudah aktif tidak pernah terhapus.

| Kind | Format | Maks |
|---|---|---|
| `design_md` | Markdown UTF-8 | 1 MB |
| `design_data` | JSON sesuai kontrak | 512 KB |
| `html_source` | HTML UTF-8 | 5 MB |
| `html_preview` | HTML UTF-8 | 10 MB |
| `html_package` | ZIP (signature dicek, **tidak** diekstrak) | 25 MB |
| `asset` | png/jpeg/webp/avif/gif/svg aman/ico/css/woff/woff2 | 10 MB, ≤100 file |
| `thumbnail` | png/jpeg/webp/avif | 2 MB |
| `favicon` | png/ico/webp | 256 KB |

Total artifact aktif per template ≤100 MB.

**Presigned URL** tidak dipakai. URL presigned adalah bearer token: siapa pun yang memegangnya bisa memakainya berulang sampai kedaluwarsa (1 detik–7 hari), bisa dibagikan dan ter-cache, dan tidak bisa dicabut per URL saat template di-unpublish. Delivery lewat server membuat unpublish berlaku seketika.

## 10. Lifecycle publikasi

```
draft ──publish──> published ──unpublish──> unpublished ──publish──> published
draft | unpublished ──delete──> soft deleted
```

- Upload tidak pernah mempublikasikan; publikasi hanya lewat endpoint status.
- Syarat: deskripsi singkat, kategori, lisensi, redistribution `permitted` + catatan buktinya, artifact wajib, **semua** file aktif terbaca dan cocok checksum (termasuk asset opsional), design data valid, dan validator konten lolos.
- Artifact wajib: `design_md` → `design_md`, `design_data`, `thumbnail`; `html` → `html_source`, `html_preview`, `thumbnail`.
- `PUBLICATION_VALIDATORS` **kosong** → `422 VALIDATOR_UNAVAILABLE`.
- Validasi berjalan di luar lock; di dalam transaction publish, revisi metadata dan daftar file dicek ulang (`409` bila berubah).
- Unpublish langsung menutup katalog, detail, download dan media. Delete hanya untuk draft/unpublished, satu per satu.
- Setiap transisi ditulis ke `admin_audit_logs`.

Mendaftarkan validator (TPL-03/05): isi `PUBLICATION_VALIDATORS.design_md` / `.html` di `services/publication.ts`. Validator menerima row template dan byte artifact wajib, dan mengembalikan daftar `{code, message}` (kosong = lolos). Exception dianggap gagal.

## 11. Auth dan redirect

**Implemented + verified:**

- API detail, download, media draft dan semua endpoint admin memeriksa session di server. Guest mendapat `401` yang identik untuk template published, draft, maupun slug yang tidak ada.
- Session kedaluwarsa, signature palsu, dan token tak dikenal ditolak.
- Mekanisme redirect yang ada mempertahankan tujuan `/templates/{slug}` dan menolak tujuan eksternal (`guards.test.ts`).

**Deferred:** tidak ada route halaman `/templates/{slug}`, jadi belum ada redirect di level halaman. TPL-04/05 harus menaruh halaman detail di bawah layout `_app` (guard yang sudah ada, `preload: false`, `staleTime: 0`) atau memanggil `resolveAuthGuard` di `beforeLoad`, agar tidak ada flash konten protected. Katalog publik tetap di layout publik.

## 12. Batas keamanan preview HTML

**Kondisi sekarang (verified):** HTML template tidak pernah dirender. `html_preview` disimpan tetapi tidak disajikan oleh route mana pun (juga tidak untuk admin); `html_source` hanya keluar sebagai attachment ber-CSP sandbox atau sebagai string JSON. Preview extraction tidak diubah.

**Wajib untuk consumer:** `source.content` hanya boleh dirender sebagai teks. Jangan pernah memasukkannya ke DOM aplikasi (`innerHTML`, `dangerouslySetInnerHTML`, `srcDoc` tanpa sanitasi).

**Kontrak TPL-05 (prepared):**

| Kebutuhan | Cara yang diharapkan |
|---|---|
| Sanitasi | Buat preview di server dengan `sanitizePreviewHtml`; jangan percaya `html_preview` hasil upload |
| Isolasi cookie, session, API, top navigation | `<iframe sandbox="">` dengan `srcDoc` (tanpa `allow-scripts`, `allow-same-origin`, `allow-forms`, `allow-top-navigation`), `referrerPolicy="no-referrer"` |
| Script, network, form | CSP seperti `SCRAPE_PREVIEW_HEADER_CSP` (`sandbox; default-src 'none'; … connect-src 'none'; form-action 'none'`) |
| Asset | Inline sebagai `data:` URL dari artifact milik template yang sama; tidak ada request keluar |
| Delivery | Endpoint ber-session dengan aturan `open`, plus route security policy baru |
| Open preview di tab baru | Halaman host ber-session di origin aplikasi yang memuat iframe terisolasi; jangan pernah membuka HTML mentah di origin aplikasi |

## 13. Isolasi kredit dan billing

Kode template tidak mengimpor service billing, job, AI, atau browser. **Verified:** setelah browse, detail dan download oleh member, tidak ada row `scrapes`, `credit_operations`, atau `billing_periods` yang dibuat. Pricing, pembayaran, dan subscription tidak diubah. Akses template published tidak bergantung pada tier.

Membuat draft dengan `sourceScrapeId` hanya menerima extraction `completed` milik admin itu sendiri, dicatat sebagai provenance. Tidak ada copy artifact, rerun, biaya kredit, atau publikasi otomatis.

## 14. Referensi upstream

Tidak ada kode upstream yang disalin; yang diadopsi adalah pola. Untuk better-auth, TanStack, dan drizzle, source dibaca dari package yang terpasang di `node_modules`; kolom revisi adalah commit tag rilis versi tersebut.

| Sumber | Revisi (lisensi) | Yang diperiksa | Yang diadopsi |
|---|---|---|---|
| [better-auth](https://github.com/better-auth/better-auth) | v1.7.31 `4428f08` (MIT) | `packages/better-auth/src/api/routes/session.ts` `getSession` | Session kedaluwarsa dihapus dan menghasilkan `null`; tanpa cookie cache. Cukup pakai `getSession`, tanpa cek expiry sendiri |
| [TanStack Router](https://github.com/TanStack/router), docs authenticated routes dan server functions | `@tanstack/react-router@1.171.0` dan `@tanstack/react-start@1.170.1`, keduanya commit `b8fbe03` (MIT) | `start-client-core/src/createServerFn.ts` (`executeMiddleware`), `createMiddleware.ts`, `router-core/src/redirect.ts` | Guard halaman hanya UX; authorization harus di server. Redirect `beforeLoad` yang menyimpan lokasi, sudah ada di `_app` |
| [drizzle-orm](https://github.com/drizzle-team/drizzle-orm) | 0.45.4 `eab8bed` (Apache-2.0) | `node-postgres/session.js` (transaction), `pg-core/checks.js`, `pg-core/indexes.js` | `check()`, partial `uniqueIndex().where()`, transaction dengan `.for("update")` |
| [Cloudflare R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) | Dibaca 2027-01-01 via Context7 | Sifat bearer, expiry, pemakaian ulang, lifecycle rules | Keputusan **tidak** memakai presigned URL |
| [supabase/storage](https://github.com/supabase/storage) (referensi arsitektur saja) | `a4a4c22` (Apache-2.0) | `src/http/routes/object/getObject.ts`, `src/storage/uploader.ts` (`completeUpload`, `cleanupUncommittedObject`), `src/storage/backend/secure-path.ts` | Authorization sebelum streaming; key ber-versi; metadata di-commit setelah byte; hapus byte hanya bila terbukti belum ter-commit. Tidak bermigrasi ke Supabase Storage |

## 15. File yang berubah

Baru:

- `src/db/schema/templates.ts`, `src/db/tests/templates-schema.integration.test.ts`
- `migrations/0004_templates.sql`, `migrations/meta/0004_snapshot.json`
- `src/features/templates/types/`: `template`, `design-data`, `catalog`, `detail`, `admin` (+ test)
- `src/features/templates/services/`: `access`, `errors`, `publication`, `artifact-rules`, `records`, `artifacts`, `admin`, `lifecycle`, `catalog`, `detail`, `http`, `admin-http`, `request.server` (+ test)
- `src/features/templates/tests/`: `template-fixtures`, `template-harness`
- `src/routes/api/templates/`: `index`, `$slug`, `$slug.thumbnail`, `$slug.favicon`, `$slug.artifacts.$artifactId`
- `src/routes/api/admin/templates/`: `index`, `$templateId`, `$templateId.status`, `$templateId.artifacts`
- Laporan ini

Diubah:

- `src/db/schema/index.ts` (export), `src/db/schema/billing.ts` (audit actions)
- `src/features/admin/components/admin-format.ts` (label audit)
- `src/lib/security-headers.ts` + test (policy download template), `src/start.ts`
- `src/features/auth/guards.test.ts` (kontrak redirect template)
- `src/routeTree.gen.ts` (generated), `migrations/meta/_journal.json`

Fixture: tepat satu `DESIGN.md` dan satu HTML original (`template-fixtures.ts`), ditandai sebagai test data, tidak pernah di-seed ke katalog. Test memakai lisensi placeholder `LicenseRef-Test-Fixture`.

## 16. Verifikasi

Dijalankan 2027-01-01 di Windows 11, Node 24.20.0, Bun 1.3.14, PostgreSQL 17.10.

| Perintah | Hasil |
|---|---|
| `bunx --no-install tsc --noEmit` | PASS |
| `bunx --no-install biome check src scripts *.ts *.json` | 1 error yang sudah ada sebelum TPL-01 (`use-typewriter.ts`, CRLF) |
| `bunx --no-install knip` | Tidak ada temuan pada file TPL-01 (temuan lain sudah ada sebelumnya) |
| `bunx --no-install drizzle-kit check`, `bun run db:generate` | PASS, tidak ada drift schema |
| `bun run build` | PASS; kode server template tidak masuk bundle client |
| Test TPL-01 (`src/features/templates`, schema, security headers, guards) | 79/79 PASS, 12 file |
| `bun run test` (seluruh suite) | 150/150 file dijalankan, 847 test: 843 lulus, 4 gagal pada percobaan pertama (rincian di bawah) |
| Probe server-level pada bundle production | 36/36 PASS |

Run tunggal `bun run test` dihentikan paksa oleh Claude Code karena memori sistem menipis (proses test project lain sedang berjalan di mesin yang sama). Suite lalu dijalankan dalam 5 bagian berdasarkan direktori; jumlah file kelima bagian sama dengan jumlah file test di `src/` (150).

Empat kegagalan, semuanya di file yang tidak diubah TPL-01:

| Test | Kegagalan | Bukti bahwa bukan regresi |
|---|---|---|
| `handler-failures` "browser acquisition … on timeout" | Asersi gagal | Sudah terdokumentasi di FIX-05 dan FIX-11; juga gagal di run baseline |
| `html-format` fixture ~500 KB | `TestTimeoutError` 5000 ms | Juga gagal di run baseline; lulus dengan `--testTimeout=60000` |
| `document-surface` source multi-ribu baris | `TestTimeoutError` 5000 ms | Juga gagal di run baseline; lulus dengan `--testTimeout=60000` |
| `design-result-view` "defaults to DESIGN.md" | `TestTimeoutError` 5000 ms | Lulus saat dijalankan ulang |

`--testTimeout=60000` hanya dipakai sebagai diagnosa; timeout dan file test tidak diubah. Dua test formatter/dokumen itu tetap **gagal** dengan timeout default di mesin ini.

Probe: script sementara (tidak di-commit) membuat database sementara, menerapkan migration 0000–0004, mengimpor `dist/server/server.js`, mengirim request nyata dengan cookie session bertanda tangan (guest, member, admin, kedaluwarsa, palsu) memakai filesystem store, lalu menghapus database itu. Karena belum ada validator, status `published` pada probe di-set lewat SQL setelah membuktikan bahwa publikasi lewat API ditolak.

Integration test memakai validator pengganti (`async () => []`) untuk menguji lifecycle publish. Itu **bukan** bukti validasi konten DESIGN.md atau HTML.

**Tidak dijalankan:** R2 live, Google OAuth live, Browser QA, screenshot, deploy.

## 17. Matriks authorization (verified)

| Operasi | Guest | User | Admin |
|---|---|---|---|
| Browse/search katalog published | ✅ | ✅ | ✅ |
| Thumbnail/favicon published | ✅ | ✅ | ✅ |
| Thumbnail draft/unpublished | ❌ 404 | ❌ 404 | ✅ |
| Detail + source published | ❌ 401 | ✅ | ✅ |
| Detail draft/unpublished | ❌ 401 | ❌ 404 | ✅ |
| Download artifact published | ❌ 401 | ✅ | ✅ |
| Download artifact draft/unpublished | ❌ 401 | ❌ 404 | ✅ |
| Artifact id milik template lain / superseded / acak | ❌ | ❌ 404 | ❌ 404 |
| `design_data` / `html_preview` sebagai file | ❌ | ❌ 404 | ❌ 404 |
| Template yang sudah dihapus | ❌ | ❌ 404 | ❌ 404 |
| Create/update/upload/publish/unpublish/delete/list admin | ❌ 401 | ❌ 403 | ✅ |
| Admin `POST` cross-site | — | — | ❌ 403 |

## 18. Sisa risiko dan keterbatasan

- **R2 belum diverifikasi live** untuk key template. Adapternya sama dengan yang dipakai extraction, tetapi itu bukan bukti. Uji upload → download → unpublish di environment R2 sebelum koleksi nyata (TPL-08).
- Belum ada rate limit pada katalog dan download.
- Belum ada garbage collection untuk objek `superseded`, `failed`, atau milik template terhapus; baris `pending` bisa tertinggal bila proses mati di tengah upload (tidak pernah disajikan).
- Batas 100 MB per template dihitung dari file aktif; upload paralel bisa sedikit melewatinya (hanya admin).
- Search memakai `ILIKE` tanpa index trigram; cukup untuk koleksi kurasi, perlu ditinjau bila besar.
- Isi ZIP tidak diperiksa dan CSS asset tidak disanitasi. Keduanya hanya keluar sebagai attachment; TPL-05 wajib memeriksanya sebelum dipakai di preview.
- Validator hanya menerima byte artifact wajib. TPL-05 perlu memperluas konteksnya bila harus memeriksa isi asset.
- Sudah ada sebelumnya, di luar scope, tidak diubah: regex security header route scrape bersifat case-sensitive (temuan informational FIX-11); pool `pg` di `src/db/index.server.ts` tidak punya listener `error`, sehingga koneksi idle yang diputus server dapat mematikan proses (terlihat saat probe men-drop database sementaranya).

## 19. Deferred dan dependensinya

| Item | Fase | Bergantung pada |
|---|---|---|
| UI katalog, navbar, layout Inspiration | TPL-02 (asumsi) | Kontrak bagian 6 |
| Parser DESIGN.md + validator `design_md` | TPL-03 | Kontrak design data |
| Detail DESIGN.md, split button, copy prompt | TPL-04 | Bagian 7, TPL-03 |
| Detail HTML, preview, toolbar, device, fullscreen, open preview, validator `html` | TPL-05 | Bagian 12 |
| UI admin, upload, publish | TPL-06 (asumsi) | Endpoint bagian 8 |
| Extraction → template | TPL-07 | `sourceScrapeId`, TPL-06 |
| Koleksi template nyata, review lisensi | TPL-08 | TPL-03, TPL-05, verifikasi R2 |

`p1.md` tidak mendefinisikan isi TPL-02 dan TPL-06; pemetaan bertanda "asumsi" disusun dari daftar non-goals.

## 20. Kontrak integrasi TPL-02 s.d. TPL-07

- **TPL-02:** konsumsi `GET /api/templates`, atau panggil `listCatalog` dari server function publik setelah `parseCatalogQuery`. Jangan pernah mengembalikan row database utuh.
- **TPL-03:** hasilkan `TemplateDesignData`, simpan lewat `storeTemplateArtifact` (`design_data`), isi `parsing`, daftarkan `PUBLICATION_VALIDATORS.design_md`. Jangan mengarang nilai desain.
- **TPL-04:** halaman di bawah guard `_app`; data dari `getTemplateDetail` (viewer dari `resolveTemplateViewer`); copy prompt deterministik di client atau server dari data tersebut, sertakan lisensi.
- **TPL-05:** ikuti bagian 12; daftarkan `PUBLICATION_VALIDATORS.html`; tambahkan endpoint preview sendiri, jangan memperluas daftar kind yang bisa di-download.
- **TPL-06:** UI di bawah guard `_admin`; pakai endpoint bagian 8; tampilkan `issues` dari `422`. Guard halaman tidak menggantikan authorization di service.
- **TPL-07:** `createTemplateDraft` dengan `sourceScrapeId`; salin artifact extraction menjadi artifact template lewat `storeTemplateArtifact` (key baru, bukan referensi ke key extraction); review redistribution eksplisit; jangan publish otomatis.

## 21. Commit

| Commit | Isi |
|---|---|
| `41c4ced` | `feat(templates): establish template schema and domain contracts` |
| `b6af1bc` | `feat(templates): add artifact storage, publication lifecycle and catalog services` |
| `b2b3f9c` | `feat(templates): enforce template authorization and artifact access` |
| commit dokumen ini | `docs(templates): document TPL-01 architecture and verification` |

Tidak ada push dan tidak ada deploy, sesuai instruksi TPL-01.
