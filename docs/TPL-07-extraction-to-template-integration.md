# TPL-07 — Extraction-to-Template Integration

Dikerjakan 2027-01-02 pada repository lokal, PostgreSQL test database lokal, dan filesystem artifact store sementara. Tidak ada push otomatis, tidak ada deploy, tidak ada Browser QA otomatis, tidak ada screenshot comparison, dan tidak ada panggilan ke layanan AI atau R2 production.

## 1. Executive summary

TPL-07 mengintegrasikan engine ekstraksi Crawlsel yang sudah ada (**Generate DESIGN.md** dan **Scrape HTML**) dengan sistem administrasi Templates (TPL-06) melalui satu alur shared ingestion (`ingestTemplateResource`). Administrator kini dapat membuat draft template `DESIGN.md` dan `HTML` melalui tiga metode akuisisi dari satu tombol `New template`:

1. **Upload files** — mempertahankan penuh alur upload manual TPL-06 tanpa job ekstraksi, AI, atau kredit.
2. **From extraction** — memilih ekstraksi selesai milik administrator sendiri (terfilter server-side, terpaginasi, tervalidasi byte/hash), meninjau artefak yang tersedia, mengonfirmasi hak guna ulang, lalu menyalin artefak ke kepemilikan template baru tanpa menjalankan ulang engine ekstraksi ataupun memungut kredit.
3. **Extract from URL** — memulai job ekstraksi nyata melalui `submitScrapeJob` / `createScrapeJob`, durable queue PostgreSQL, worker existing, serta reservasi kredit existing, yang dikaitkan dengan record `template_creation_intents` tahan navigasi, refresh, restart worker, dan kegagalan penyimpanan.

Tidak ada hasil ekstraksi yang dipublikasikan otomatis; seluruh output masuk sebagai draft privat (`status: "draft"`, `redistribution: "unverified"`) dan dibuka pada editor bersama TPL-06.

## 2. Final phase status

**COMPLETE untuk implementasi dan verifikasi teknis TPL-07. Manual visual acceptance: PENDING.**

- Seluruh check teknis lokal lulus: `bun run typecheck` (`TSC_EXIT=0`), `bun run build` (`BUILD_EXIT=0`, 8.107 modules), isolasi client bundle (`CLIENT_BUNDLE_CLEAN`), Biome pada seluruh file TPL-07 (`BIOME_EXIT=0`, 0 error), dan Vitest **14/14 file, 89/89 tests lulus**.
- Belum diverifikasi di fase ini: manual visual acceptance pada browser (bagian 35), uji live adapter Cloudflare R2 dan Cloudflare Browser Rendering terhadap akun production/staging, uji live end-to-end dengan AI provider aktif, serta push ke `origin/main` (dilarang eksplisit oleh `docs/prompts/p5.md` bagian 52).

## 3. Initial repository state

| Item | Nilai |
| --- | --- |
| Branch / HEAD awal | `main` / `ad574cf` (`docs(templates): document admin management and TPL-07 ingestion contract`), sinkron dengan `origin/main` |
| Perubahan user yang sudah ada | `docs/prompts/p1.md`–`p5.md` (tidak disentuh dan tidak di-commit) |
| Dependency baru | Tidak ada |
| Migration database baru | `migrations/0006_template_creation_intents.sql` (tabel `template_creation_intents`) |

## 4. Previous-phase prerequisite verification

Source dan laporan aktual TPL-01 s.d. TPL-06 serta FIX-01/02/06/08/09/11/12/13 diperiksa sebelum implementasi:

- **TPL-06 ingestion & admin editor**: `src/features/templates/services/ingestion.ts` (`ingestTemplateResource`, `removeTemplateArtifact`), `admin.ts` (`createTemplateDraft` dengan `sourceScrapeId` opsional), `admin-workspace.ts`, `admin-http.ts`, `admin-server-fn.ts`, serta komponen editor bersama di `src/features/templates/components/admin/`.
- **Scrape HTML pipeline (FIX-01/06/09)**: `src/features/scrape/services/html/handler.ts` menyimpan `html` (source asli), `preview_html` (snapshot self-contained), dan `screenshot` (JPEG) ke `scrape_artifacts`.
- **DESIGN.md pipeline (FIX-02/08/11/12/13)**: `src/features/scrape/services/design/handler.ts` menghasilkan dokumen kanonik `modelVersion: 3` (`renderPublicDesignMd`) dan menyimpan `design_md` + `design_language` (`DesignLanguage` v1) di `scrape_documents`. **Temuan aktual**: handler `design` saat ini menangkap `designVisual` secara ephemeral di memori untuk AI vision dan **tidak** menyimpan artefak `screenshot` permanen di `scrape_artifacts`; karena itu import `DESIGN.md` jujur menampilkan ketiadaan screenshot tanpa membuat screenshot palsu atau menjalankan browser tambahan.
- **Job queue, worker & billing**: `src/features/scrape/services/workspace/submit.ts`, `jobs/create.ts`, `jobs/claim.ts`, `jobs/update.ts`, `jobs/retry.ts`, `jobs/lease.ts`, `src/worker/worker-loop.ts`, `src/worker/runtime.ts`, `src/features/billing/catalog.ts` (`estimateExtractionCredits`: HTML `2 credits`, DESIGN.md `5 credits`), dan `src/features/billing/services/ledger.ts`.
- **Adapter kanonik & HTML preview**: `ingestHtmlSource` sebelumnya selalu menyimpan `input.body` untuk kedua slot `html_source` dan `html_preview`; TPL-07 memperluasnya dengan `previewBody` opsional agar `preview_html` hasil Scrape HTML tetap utuh. `design-canonical-adapter.ts` sebelumnya melewatkan `layouts`, `motion`, `responsive`, `artDirection`/`media`, deskripsi `families`, `componentPatterns`, serta kategori token CSS; TPL-07 memperbaikinya melalui `design-canonical-sections.ts`.
- **Otorisasi & keamanan**: `src/features/admin/auth.server.ts` (`ADMIN_EMAILS` + `isAdminIdentity`), `src/features/templates/services/access.ts` (`requireTemplateAdmin`), `src/lib/csrf-policy.ts` (seluruh `POST /api/admin/*` dan server function wajib lolos CSRF).

## 5. Actual acquisition architecture

```text
New template (TemplateTypeDialog)
 ├── Upload files ───────► /admin/templates/new?type=design_md|html ───────────┐
 ├── From extraction ────► Picker ─► Preview & rights confirm ─► import API ───┤
 └── Extract from URL ───► submitScrapeJob ─► scrapes queue ─► worker ─────────┤
                                                                │               │
                                          onJobSettled + maintenance sweep      │
                                                                ▼               ▼
                                             ingestTemplateCreationIntent ─► ingestTemplateResource
                                                                                │
                                                                                ▼
                                                                 Private draft (templates/{id}/...)
                                                                                │
                                                                                ▼
                                                       Existing TPL-06 editor (/admin/templates/$id/edit)
                                                                                │
                                                                                ▼
                                                             Explicit review & publication
```

Tidak ada scraping engine kedua, tidak ada AI engine kedua, tidak ada queue/worker kedua, dan tidak ada duplikasi editor template.

## 6. Administrator authorization

- Seluruh route halaman berada langsung di bawah layout `/admin` (`src/routes/admin/templates.creating.$intentId.tsx` diverifikasi oleh `src/features/admin/admin-routes.test.ts`).
- Seluruh server function baru (`loadAdminActiveTemplateCreations`, `loadAdminTemplateCreationIntent`) menggunakan `.middleware([adminOnly])`.
- Seluruh 9 endpoint HTTP baru di `src/features/templates/services/creation-http.ts` menjalankan `requireTemplateAdmin(await deps.resolveViewer())` **sebelum** membaca query string atau body request.
- Seluruh operasi ekstraksi (`listEligibleExtractions`, `inspectOwnedExtractionBundle`, `createTemplateFromExtraction`, `startTemplateExtraction`, `retryTemplateIngestionIntent`, `retryTemplateExtractionIntent`, `getTemplateCreationIntentDetail`) membatasi data pada `createdBy === actor.userId` atau `scrapes.userId === actor.userId`. Status administrator **tidak** memberikan izin untuk melihat atau mendistribusikan ekstraksi privat milik user lain.
- Worker hook `processTemplateCreationForScrape` memverifikasi ulang `isAdminIdentity(deps.db, intent.createdBy, env)` sebelum membuat draft dari hasil ekstraksi.

## 7. Extraction eligibility rules

Diimplementasikan di `src/features/templates/services/extraction-eligibility.ts` dan `extraction-bundle.ts`:

- Kepemilikan: `scrapes.userId === actor.userId`.
- Mode: hanya `design` (`design_md`) dan `html` (`html`). `crawl` dan `images` dikecualikan.
- Status: hanya `status === "completed"` dan `deletedAt IS NULL`.
- HTML wajib: baris `scrape_artifacts` `kind = "html"` berstatus `active`, ukuran `<= 5 MB` (`TEMPLATE_ARTIFACT_RULES.html_source.maxBytes`), blob tersedia, SHA-256 dan `byteLength` cocok (`readArtifact`), UTF-8 valid, dan dokumen HTML lengkap (`<!doctype html`, `<html>`, atau `<body>`). Opsional: `preview_html` (`<= SCRAPE_ARTIFACT_LIMITS.preview_html`) dan `screenshot` raster valid (`<= 2 MB`, diverifikasi lewat `validateStoredImage`).
- DESIGN.md wajib: baris `scrape_documents` terbaru tersedia, validasi `validateMarkdownInput` lulus (`<= 1 MB`, UTF-8 tanpa NUL). Opsional: `designLanguage` lolos `designLanguageSchema` dan `screenshot` raster valid jika tersedia.
- Revalidasi penuh dilakukan di server saat listing, saat membuka preview konfirmasi (`GET /api/admin/templates/extractions/$scrapeId`), dan kembali saat proses ingestion dijalankan (`inspectOwnedExtractionBundle`).

## 8. Existing extraction import

`createTemplateFromExtraction` (`src/features/templates/services/extraction-ingestion.ts`):

1. Verifikasi admin dan `rightsConfirmed: true`.
2. Cek idempotency key (`(createdBy, idempotencyKey)`); replay untuk `scrapeId` yang sama mengembalikan intent/draft yang sama tanpa duplikasi.
3. Revalidasi kepemilikan dan integritas artefak melalui `inspectOwnedExtractionBundle`.
4. Insert intent `source: "import"`, `status: "ready_to_ingest"`.
5. Jalankan `ingestTemplateCreationIntent` untuk menyalin artefak ke storage template-owned dan membuat draft privat.
6. Navigasi langsung ke `/admin/templates/$templateId/edit` saat `completed`, atau ke halaman status `/admin/templates/creating/$intentId` jika gagal agar dapat di-retry.

Import tidak menjalankan ulang browser, tidak memanggil AI, dan tidak memungut kredit (`credit_operations` tetap tidak berubah — diverifikasi di `extraction-import.integration.test.ts`).

## 9. Extract from URL implementation

`startTemplateExtraction` (`src/features/templates/services/extraction-ingestion.ts`) & `ExtractFromUrlView` (`src/features/templates/components/admin/extract-from-url-view.tsx`):

- Hanya mengizinkan `design_md` (`design`) dan `html` (`html`). Tidak menampilkan `Crawl Website` maupun `Scrape Images`.
- Validasi URL memakai `normalizeScrapeInput` / `parseScrapeRequest` (SSRF protection penuh).
- Opsi mode-specific menggunakan ulang `ParameterGroup` dan `createAdvancedParameterGroups` dari `src/features/scrape/types/parameter-spec.ts` dalam disclosure `Options` yang tertutup secara default.
- Menampilkan biaya kredit aktual dan saldo akun dari `GET /api/admin/templates/creation/meta` (`getTemplateCreationMeta`).
- Memerlukan konfirmasi checkbox hak ekstraksi & redistribusi (`rightsConfirmed: true`) dan membawa `idempotencyKey` klien untuk mencegah duplicate submission.

## 10. Existing engine integration

- `startTemplateExtraction` memanggil langsung `submitScrapeJob` dengan `createProductionHandlerRegistry()`.
- `retryTemplateExtractionIntent` memanggil langsung `retryScrapeJob`.
- Tidak ada panggilan Playwright, `fetch`, ataupun AI SDK baru yang ditambahkan di fitur Templates.

## 11. Queue and worker integration

- `src/worker/worker-loop.ts`: menambah callback opsional `onJobSettled(jobId, status)` yang dipanggil setelah job mencapai state terminal (`completed` atau `failed`), dibungkus `.catch` agar kegagalan hook tidak mengganggu worker loop.
- `src/worker/runtime.ts`:
  - `onJobSettled` memanggil `processTemplateCreationForScrape(templateDeps, jobId, adminEnv)` agar draft segera disiapkan begitu job terkait selesai.
  - `onMaintenanceTick` memanggil `reconcileTemplateCreationIntents(templateDeps, adminEnv)` untuk memulihkan intent `awaiting_extraction` yang job-nya sudah selesai/gagal (termasuk kasus attempt habis / worker restart), `ready_to_ingest`, maupun lease `ingesting` yang kedaluwarsa.

## 12. Template creation intent contract

Tabel `template_creation_intents` (`src/db/schema/templates.ts`, `migrations/0006_template_creation_intents.sql`):

| Kolom | Fungsi |
| --- | --- |
| `id`, `created_by` | Identifier intent dan admin pemulai (`ON DELETE SET NULL`) |
| `source` | `'import'` atau `'extract'` |
| `template_type` | `'design_md'` atau `'html'` |
| `source_url`, `source_hostname` | URL tervalidasi dan hostname untuk daftar aktif & progress |
| `scrape_id`, `template_id` | Relasi ke job ekstraksi dan draft hasil (`ON DELETE SET NULL`) |
| `status` | `awaiting_extraction`, `ready_to_ingest`, `ingesting`, `completed`, `extraction_failed`, `ingestion_failed` |
| `rights_confirmed`, `rights_confirmed_at` | Bukti konfirmasi awal hak ekstraksi/redistribusi |
| `idempotency_key` | Unique per `(created_by, idempotency_key)` (16–100 karakter) |
| `ingestion_token`, `ingestion_lease_expires_at`, `ingestion_attempts` | Fencing token dan lease 2 menit untuk pemrosesan penyelesaian idempoten |
| `failure_code`, `failure_message` | Alasan kegagalan ringkas aman untuk UI (tanpa stack trace/credential) |
| `created_at`, `updated_at`, `completed_at` | Timestamp lifecycle |

Constraint penting: unique index `(created_by, idempotency_key)` dan partial unique index `scrape_id WHERE scrape_id IS NOT NULL AND source = 'extract'`. Import eksplisit baru dari ekstraksi yang sama tetap diperbolehkan dengan `idempotency_key` baru.

## 13. Progress and recovery architecture

- Route `/admin/templates/creating/$intentId` (`src/routes/admin/templates.creating.$intentId.tsx`) + `TemplateCreationProgressView`.
- Memakai ulang `buildProgressView` (`src/features/scrape/types/progress.ts`) dan `StageList` (`src/features/scrape/components/progress/stage-list.tsx`), lalu menambahkan satu tahap `Preparing template draft` yang terpisah jelas dari tahap ekstraksi.
- Polling `GET /api/admin/templates/creation/intents/$intentId` setiap 2,5 detik hanya selama status aktif (`awaiting_extraction`, `ready_to_ingest`, `ingesting`) dan berhenti otomatis pada state terminal atau unmount.
- Menutup dialog atau meninggalkan halaman tidak membatalkan ekstraksi. Karena engine saat ini belum memiliki endpoint cancel user-initiated, tidak ada tombol `Cancel extraction` palsu.
- Operasi non-completed ditampilkan kembali di section `Active creation` (`active-creations-section.tsx`) pada `/admin/templates` hanya ketika ada operasi aktif/gagal.

## 14. HTML artifact mapping

| Sumber (`scrape_artifacts`) | Tujuan (`template_artifacts`) | Catatan |
| --- | --- | --- |
| `html` | `html_source` | Byte asli disimpan utuh tanpa modifikasi; wajib `<= 5 MB` |
| `preview_html` | `html_preview` | Preview snapshot self-contained diteruskan lewat `previewBody` opsional pada `ingestHtmlSource`, tetap divalidasi `prepareTemplatePreview` |
| `screenshot` | `thumbnail` | Disalin sebagai raster template-owned jika tersedia dan valid (`<= 2 MB`) |

Jika `preview_html` tidak tersedia, `ingestHtmlSource` menyiapkan preview dari `html_source` tanpa menjalankan ulang browser atau AI.

## 15. DESIGN.md artifact mapping

| Sumber (`scrape_documents` / `scrape_artifacts`) | Tujuan (`template_artifacts`) | Catatan |
| --- | --- | --- |
| `design_md` (versi terbaru) | `design_md` | Byte UTF-8 asli disimpan utuh tanpa modifikasi |
| `design_language` (`DesignLanguage` v1) | `design_data` (v2) | Diadaptasi deterministik lewat `adaptCanonicalDesignLanguage` tanpa reparsing atau AI ulang |
| `screenshot` (jika tersedia) | `thumbnail` | Opsional; jika belum ada, admin mengunggah manual sebelum publish |

## 16. Canonical design data compatibility

`src/features/templates/services/design-canonical-adapter.ts` dan `design-canonical-sections.ts` kini mempertahankan data FIX-12/13 secara utuh:

- `overview`: `summary` (`essence`), `visualIdentity` (`identity`), `philosophy` (`overview`), `appearance`.
- `colors`: alias semantik, referensi primitif, color space, alpha, flag gamut, pengelompokan.
- `typography`: font family, stack, fallback, weight, dan skala tipografi lengkap.
- `spacing`, `shapes` (termasuk `clampedShapeRadius`), `borders`, `surfaces`, `elevation`.
- `layout`: region, `display`/properti style, dan daftar role anak (`mapCanonicalLayouts`).
- `components`: anatomi part, shared root styles, variant, dan deskripsi family dari `interpretation.families` (`mapCanonicalComponents`).
- `motion`: durasi/easing/animasi/transisi (`mapCanonicalMotion`).
- `responsive`: panduan perbandingan antar viewport (`mapCanonicalResponsive`).
- `artDirection`: `iconography` (SVG) dan `imagery` (media + `interpretation.artDirection`, `mapCanonicalArtDirection`).
- `guidelines`: `principles`, `recommendations`, dan `componentPatterns`.
- `tokenDefinitions`: klasifikasi kategori (`color`, `typography`, `spacing`, `radius`, `border`, `shadow`, `motion`, `layout`, `other`).
- Diagnostik internal (`source`, `parsing`, `review`) tetap dihapus oleh `toPublicDesignData`.

## 17. Screenshot reuse

Screenshot dari `scrape_artifacts` (`kind = "screenshot"`) hanya digunakan ulang jika: milik ekstraksi terotorisasi, berformat raster yang didukung (`png`, `jpeg`, `webp`, `avif`), ukuran `<= 2 MB`, lolos verifikasi SHA-256/`byteLength`, serta lolos `validateStoredImage`. Byte disalin menjadi objek `thumbnail` milik template sehingga tidak bergantung pada URL sementara. Bila tidak ada screenshot (seperti pada ekstraksi `DESIGN.md` saat ini), UI memakai placeholder ikon netral dan draft tetap dapat dibuat; publikasi tetap terblokir sampai admin mengunggah screenshot.

## 18. Artifact ownership strategy

TPL-07 memakai strategi **physical copy to template-owned prefix**: seluruh byte artefak ekstraksi dibaca dari `scrape_artifacts` / `scrape_documents`, divalidasi ulang, lalu ditulis lewat `ingestTemplateResource` ke key unik `templates/{templateId}/{kind}/v{version}-{artifactId}.{ext}`.

- Menghapus ekstraksi asli (`deleteScrapeHistoryEntry`) tidak merusak template, thumbnail, source, maupun preview HTML (diverifikasi di `extraction-import.integration.test.ts`).
- Menghapus/mengganti artefak template tidak pernah menyentuh objek ekstraksi milik user.
- Tidak ada artefak privat user yang berubah menjadi objek publik.

## 19. Storage and database consistency

- `ingestTemplateCreationIntent` meng-claim intent (`status = "ingesting"`, `ingestion_token`, `ingestion_lease_expires_at` +2 menit).
- Jika percobaan sebelumnya sempat membuat baris `templates` lalu gagal saat copy artefak, percobaan retry memakai ulang `intent.templateId` yang sama sehingga tidak meninggalkan draft duplikat.
- Kegagalan copy resource utama menandai intent `ingestion_failed` dengan `failure_code` dan `failure_message` ringkas sambil mempertahankan ekstraksi selesai.
- Kegagalan copy screenshot opsional dicatat di log tanpa menggagalkan draft yang resource utamanya sudah valid.
- Intent hanya ditandai `completed` setelah `ingestTemplateResource` selesai dan difence oleh `ingestion_token`.

## 20. Idempotency and duplicate prevention

- Repeated submission import / URL extract dicegah oleh unique constraint `(created_by, idempotency_key)` + idempotency key turunan `tpl_intent:${idempotencyKey}` pada `createScrapeJob`.
- Duplicate draft dari completion event bersamaan dicegah oleh partial unique index `template_creation_intents_extract_scrape_unique`, lease `ingestion_token`, dan pemeriksaan awal `status === "completed"`. Diverifikasi lewat eksekusi paralel `Promise.all([processTemplateCreationForScrape, reconcileTemplateCreationIntents])`.
- Import eksplisit kedua dari ekstraksi yang sama oleh admin menggunakan `idempotency_key` baru sehingga sengaja menghasilkan draft baru yang terpisah.

## 21. Credit and quota policy

- **Manual upload**: 0 kredit, 0 job ekstraksi.
- **Import from existing extraction**: 0 kredit, 0 job ekstraksi baru, 0 panggilan AI.
- **Extract from URL**: mengikuti penuh kebijakan accounting existing (`createScrapeJob` / `reserveScrapeCreditsInTx` / `retryScrapeJob`) — `2 credits` untuk HTML dan `5 credits` untuk DESIGN.md, termasuk batas `concurrentJobsLimit` dan `rate_limits`. Tidak ada bypass ekstraksi gratis untuk administrator dan tidak ada perubahan harga publik.

## 22. Metadata prefill

`createOrReuseDraft` hanya mengisi metadata yang dapat diturunkan faktual dari ekstraksi:

- `name`: `scrape.title` (dipangkas `<= 120` char) atau fallback `displaySiteName(domain)`.
- `slug`: diturunkan dari `slugifyTemplateName` (`src/features/templates/types/slug.ts`), dengan suffix pendek hanya jika bentrok slug.
- `originalUrl`: `metadata.finalUrl` jika HTTP(S) aman, selain itu `scrape.sourceUrl`.
- `sourceScrapeId`: ID ekstraksi (provenance).
- `redistribution`: selalu `"unverified"`.
- `licenseId`, `category`, `shortDescription`, `description`, `authorName`, `authorUrl`: `null`; `tags`: `[]`. Tidak pernah diarang dan tidak memanggil AI.

## 23. Draft creation

Draft dibuat sebagai baris privat (`status: "draft"`, `redistribution: "unverified"`) di tabel `templates` dengan resource milik template sendiri di `template_artifacts`. Draft tidak pernah muncul di katalog publik, endpoint detail publik, maupun preview member.

## 24. Existing editor integration

- Import berhasil mengarah langsung ke `/admin/templates/$templateId/edit` (komponen `TemplateEditor` TPL-06 yang sama).
- Saat `template.sourceScrapeId` terisi dan `status === "draft"`, editor menampilkan satu notice ringkas bahwa draft berasal dari ekstraksi terotorisasi dan perlu ditinjau metadata/lisensinya sebelum dipublikasikan.
- Seluruh alur edit, ganti resource, review DESIGN.md, preview HTML/DESIGN.md, checklist publikasi server-side, dan publish/unpublish/delete tetap memakai TPL-06 tanpa duplikasi.

## 25. Extraction failure handling

Ketika job ekstraksi gagal (`status: "extraction_failed"`), halaman progress menampilkan pesan sanitized dari `presentScrapeError`, biaya kredit untuk retry (`retryCreditCost`), status kelayakan dari `resolveScrapeRetryDecision` (`retryHint`), serta tombol `Retry extraction` hanya saat retry diizinkan dan saldo cukup. Tidak ada stack trace atau respons provider mentah yang ditampilkan.

## 26. Ingestion failure handling

Ketika ekstraksi berhasil tetapi pembuatan draft gagal (`status: "ingestion_failed"`), halaman progress membedakan state tersebut dengan menampilkan `Extraction completed`, diikuti pesan kegagalan ringkas dan tombol `Retry draft creation`. Ekstraksi yang sudah selesai tetap utuh.

## 27. Retry behavior

- `Retry extraction` (`POST /api/admin/templates/creation/intents/$intentId/retry-extraction`) memanggil `retryScrapeJob` (cooldown, batas concurrency, reservasi kredit baru).
- `Retry draft creation` (`POST /api/admin/templates/creation/intents/$intentId/retry-ingestion`) memanggil ulang `ingestTemplateCreationIntent` pada intent dan ekstraksi yang sama tanpa menjalankan browser, AI, ataupun kredit baru.

## 28. Security and resource limits

- Otorisasi admin terpusat (`requireTemplateAdmin`) + ownership check ekstraksi (`userId === actor.userId`).
- CSRF validation otomatis untuk semua `POST /api/admin/*` dan server function (`src/lib/csrf-policy.ts`).
- Validasi URL & SSRF blocking penuh di `normalizeScrapeInput` / `parseScrapeRequest` (IP privat, loopback, metadata cloud, scheme non-HTTP(S), URL ber-credential).
- HTML preview tetap terisolasi (`sandbox=""`, `referrerPolicy="no-referrer"`, CSP ketat).
- Seluruh batas ukuran dan concurrency worker existing dipertahankan (tidak diperbesar untuk admin).
- Screenshot URL untuk ekstraksi milik admin memakai endpoint existing owner-scoped `/api/scrape/$id/artifact/$artifactId` (`private, no-store`, `nosniff`).
- Isolasi client bundle diverifikasi bebas dari `drizzle-orm`, `node:crypto`, `node:fs`, `playwright`, `ADMIN_EMAILS`, `templateCreationIntents`, `scrapeArtifactDeletions`, dan `creditOperations`.

## 29. Existing components reused

- Admin shell & layout: `AdminDialog` (`wide`), `AdminPage`, `AdminEmptyState`, `Notice`, `AdminHeader` (breadcrumb), `AdminTemplatesView`.
- Extraction composer & progress: `ParameterGroup`, `createAdvancedParameterGroups`, `designViewIssue`, `validateParameterGroup`, `StageList`, `buildProgressView`, `presentScrapeError`, `resolveScrapeRetryDecision`.
- Templates domain: `TemplateEditor`, `TYPE_LABELS`, `formatByteSize`, `slugifyTemplateName` (diekstrak ke `src/features/templates/types/slug.ts` untuk reuse client/server).
- Ikon: `lucide-react` yang sudah terpasang.

## 30. Upstream repositories and actual source files studied

Diperiksa langsung dari source pinned GitHub API dan package lokal pada 2027-01-02 (tanpa menyalin kode berlisensi incompatible ataupun memasang dependency baru):

| Repository | Revisi | Path / fungsi yang diperiksa |
| --- | --- | --- |
| [firecrawl/firecrawl](https://github.com/firecrawl/firecrawl) | `0597caabf5f14b254dbda78fa0e089fc93a4ff12` | `apps/api/src/controllers/v2/scrape.ts` (`scrapeController`), `apps/api/src/services/queue-jobs.ts` (`backlogTimeoutMs`, `isCrawlOrBatchScrape`) |
| [apify/crawlee](https://github.com/apify/crawlee) | `214173a453f915f2aca7ccc722f13c3f5256ae91` | `packages/basic-crawler/src/internals/basic-crawler.ts` (`maxRequestRetries`, retry count gating) |
| [gildas-lormeau/SingleFile](https://github.com/gildas-lormeau/SingleFile) | `bcfcfd3cf8280c5304d4b3554ae7f707e3ad44a1` | `package.json` (verifikasi lisensi `AGPL-3.0-or-later`) |
| [gildas-lormeau/single-file-core](https://github.com/gildas-lormeau/single-file-core) | `1a63887117a429e4e5efc5fe04e95bd5d6608054` | `single-file.js` (`getPageData`), `core/helper.js` |
| [directus/directus](https://github.com/directus/directus) | `7ef25318fc81c6d713b03e8ba2cc78ee1989facf` | `api/src/services/files.ts` (`FilesService.uploadOne`, temp write & cleanup) |
| [payloadcms/payload](https://github.com/payloadcms/payload) | `e2ef403795f40adaa150f53263b49c0adc86c5cf` | `packages/payload/src/collections/operations/updateByID.ts` (`updateByIDOperation`, file operation scopes) |
| [triggerdotdev/trigger.dev](https://github.com/triggerdotdev/trigger.dev) | `33ff850594f22d5bb0303c45cc9a5be500c6e039` | `packages/trigger-sdk/src/v3/tasks.ts`, `packages/trigger-sdk/src/v3/shared.ts` (`trigger`, `flattenIdempotencyKey`, `makeIdempotencyKey`) |
| [drizzle-team/drizzle-orm](https://github.com/drizzle-team/drizzle-orm) | `3bcb6a27ec1f4f1602aeeb0af2f5aec61010d72d` | `drizzle-orm/src/node-postgres/session.ts` (`transaction` commit/rollback/savepoint; terpasang `0.45.4`) |
| [TanStack/router](https://github.com/TanStack/router) | `7d0c668aa25625fa5e4a7c66cbe9e941bc9c624e` | Verifikasi versi lokal `@tanstack/react-router@1.171.0` |
| [better-auth/better-auth](https://github.com/better-auth/better-auth) | `498825473a8b1482ed39ac1a1e897db96a9214c3` | Verifikasi versi lokal `better-auth@1.7.31` |
| [Cloudflare Browser Rendering & R2 Docs](https://developers.cloudflare.com/browser-rendering/) | Dokumentasi publik 2027 | Batas timeout/rate Browser Rendering REST API, privasi default R2, autentikasi SigV4 S3-compatible |

## 31. Adapted implementation techniques

- **Firecrawl**: validasi request dan reservasi billing dilakukan sebelum penjadwalan job; batas timeout dan concurrency dipertahankan.
- **Crawlee**: retry eksplisit dibatasi policy existing (`maxAttempts` / `retry-policy.ts`) tanpa loop tanpa batas.
- **SingleFile / single-file-core**: mengonfirmasi strategi self-contained HTML existing (FIX-01 `preview_html`); tidak menyalin kode AGPL.
- **Directus & Payload CMS**: pemisahan pembuatan draft dari publikasi, validasi kepemilikan/storage key sebelum penulisan, dan cleanup/rollback saat penulisan gagal.
- **Trigger.dev**: pola idempotency key per operasi untuk mencegah duplicate run dan duplicate draft (tetap memakai queue PostgreSQL Crawlsel).
- **Drizzle / TanStack / Better Auth**: transaksi atomik PostgreSQL, route loader terproteksi `.middleware([adminOnly])`, dan CSRF protection terpusat.

## 32. Comparison against mandatory visual blueprints

| Blueprint (`p5.md`) | Implementasi | Status |
| --- | --- | --- |
| Bagian 6: Dialog `New template` (3 metode) | `template-type-dialog.tsx` | Implemented |
| Bagian 7: `Upload files` → pilih tipe → editor TPL-06 | `template-type-dialog.tsx` → `/admin/templates/new` | Implemented |
| Bagian 9 & 41: `From extraction` picker, filter, search, radio, pager, empty/loading states | `extraction-picker-view.tsx` | Implemented |
| Bagian 12: Import preview & konfirmasi hak + resource checklist | `extraction-import-confirm-view.tsx` | Implemented |
| Bagian 13 & 14: `Extract from URL` (DESIGN.md/HTML, URL, collapsed Options, rights, cost) | `extract-from-url-view.tsx` | Implemented |
| Bagian 19 & 20: Progress terintegrasi dengan `StageList` + `Preparing template draft` | `template-creation-progress-view.tsx` | Implemented |
| Bagian 21: `Active creation` hanya saat operasi ada | `active-creations-section.tsx` di `admin-templates-view.tsx` | Implemented |
| Bagian 31: Success state (`Template draft created`, `Review template →`) | `template-creation-progress-view.tsx` | Implemented |
| Bagian 32: Integrasi editor bersama + provenance notice | `template-editor.tsx` | Implemented |
| Bagian 33: Extraction failure state + retry cost | `template-creation-progress-view.tsx` | Implemented |
| Bagian 34: Ingestion failure state (`Extraction completed` + `Retry draft creation`) | `template-creation-progress-view.tsx` | Implemented |

## 33. Changed files

- **Schema & migration**: `src/features/templates/types/{template,creation,slug}.ts`, `src/db/schema/{templates,index}.ts`, `migrations/0006_template_creation_intents.sql`, `migrations/meta/{0006_snapshot,_journal}.json`
- **Canonical & HTML ingestion**: `src/features/templates/services/{design-canonical-sections,design-canonical-adapter,html-ingestion,ingestion}.ts`
- **Backend & worker**: `src/features/templates/services/{extraction-bundle,extraction-eligibility,creation-intent-ingest,extraction-ingestion,creation-worker,creation-queries,creation-http,admin-server-fn}.ts`, `src/worker/{worker-loop,runtime}.ts`
- **API & page routes**: `src/routes/api/admin/templates/{extractions,extractions.$scrapeId}.ts`, `src/routes/api/admin/templates/creation/{meta,import,extract,intents,intents.$intentId,intents.$intentId.retry-ingestion,intents.$intentId.retry-extraction}.ts`, `src/routes/admin/{templates.index,templates.creating.$intentId}.tsx`, `src/features/admin/components/admin-header.tsx`, `src/routeTree.gen.ts`
- **Admin UI & styles**: `src/features/templates/components/admin/{admin-creation-api,active-creations-section,extraction-picker-view,extraction-import-confirm-view,extract-from-url-view,template-creation-progress-view,template-type-dialog,admin-templates-view,admin-template-utils,template-editor}.tsx` (`.ts`), `src/styles/{admin-template-creation,globals}.css`
- **Tests**: `src/features/templates/tests/extraction-fixtures.ts`, `src/features/templates/services/{extraction-import.integration.test,extraction-url-flow.integration.test}.ts`, `src/features/templates/components/admin/{admin-creation-ui.test,admin-templates-ui.test}.tsx`, `src/features/admin/admin-routes.test.ts`
- **Completion report**: `docs/TPL-07-extraction-to-template-integration.md`

Seluruh file sumber dijaga di bawah batas 400 baris (`extraction-bundle.ts` 372, `admin-templates-view.tsx` 371, `design-canonical-adapter.ts` 355, `extract-from-url-view.tsx` 347, `template-creation-progress-view.tsx` 323).

## 34. Actual verification commands and results

| Command | Hasil aktual |
| --- | --- |
| `bunx drizzle-kit generate --name template_creation_intents` | **PASS** (`migrations/0006_template_creation_intents.sql`) |
| `bunx --no-install biome check` (file TPL-07 + perbaikan a11y radio semantik `<input type="radio">`) | **PASS** (`BIOME_EXIT=0`, 0 error) |
| `bun run typecheck` (`tsc --noEmit`) | **PASS** (`TSC_EXIT=0`) |
| `bun run build` (`vite build`) | **PASS** (`BUILD_EXIT=0`, 8.107 modules; warning lama `provider-bottom-glow.svg`) |
| Client bundle isolation check (`dist/client/assets/*.js`) | **PASS** (`CLIENT_BUNDLE_CLEAN`) |
| Vitest 14 file (`extraction-import` re-run setelah perbaikan fixture kanonik FIX-13 + 13 file regresi) | **PASS 14/14 file, 89/89 tests** |

Rincian 89 test lulus (tanpa double-counting):
- `extraction-import.integration.test.ts` (4/4): auth 401/403 di 9 endpoint HTTP TPL-07, isolasi ekstraksi privat user lain & filter mode/status/missing artifact, import HTML independen + 0 kredit + idempotency + draft terisolasi + survival pasca hapus scrape sumber, import DESIGN.md kanonik penuh (`renderPublicDesignMd` → `saveScrapeDocument` → `adaptCanonicalDesignLanguage`).
- `extraction-url-flow.integration.test.ts` (2/2): blokir SSRF (`400`), reservasi kredit HTML (`2`), idempotency job, penyelesaian konkuren (`Promise.all` worker hook + maintenance sweep) menghasilkan tepat 1 draft, pemulihan `ingestion_failed` tanpa ulang ekstraksi/kredit.
- `admin-creation-ui.test.tsx` (3/3): hanya `DESIGN.md`/`HTML` & biaya aktual di `Extract from URL`, `ActiveCreationsSection` kondisional, seluruh state progress/success/extraction failure/ingestion failure.
- `admin-templates-ui.test.tsx` (5/5), `admin-ingestion.integration.test.ts` (5/5), `design-ingestion.integration.test.ts` (6/6), `lifecycle.integration.test.ts` (11/11), `delivery.integration.test.ts` (10/10), `catalog.integration.test.ts` (6/6), `admin-http.integration.test.ts` (4/4), `admin-routes.test.ts` (11/11), `admin-shell-ui.test.tsx` (7/7), `worker-loop.integration.test.ts` (8/8), `templates-schema.integration.test.ts` (7/7).

Tidak dijalankan: Browser QA otomatis, screenshot comparison, live Cloudflare Browser Rendering / R2 / AI synthesis, push otomatis, dan deploy.

## 35. Manual visual acceptance checklist

**Status: PENDING** (belum diverifikasi secara visual pada browser).

- [ ] `New template` menampilkan ketiga metode akuisisi (`Upload files`, `From extraction`, `Extract from URL`) tanpa tombol duplikat.
- [ ] `Upload files` tetap masuk ke editor manual TPL-06.
- [ ] `From extraction` menampilkan ekstraksi selesai milik admin, filter, pencarian, radio selection, thumbnail/placeholder netral, pagination, dan empty/loading states.
- [ ] Konfirmasi import menampilkan preview resource aktual dan checkbox hak guna ulang; selesai membuka editor TPL-06.
- [ ] `Extract from URL` hanya menampilkan `DESIGN.md` dan `HTML`, URL input, disclosure `Options`, konfirmasi hak, serta biaya kredit & saldo aktual.
- [ ] Progress memakai ulang desain `StageList`, menampilkan tahap `Preparing template draft`, serta dapat ditinggalkan & dipulihkan lewat `Active creation`.
- [ ] State sukses, gagal ekstraksi, dan gagal ingestion tampil jelas dan terpisah.
- [ ] Editor TPL-06 menampilkan resource terimpor, preview terisolasi, source viewer, metadata editable, dan enforcement lisensi tanpa publikasi otomatis.
- [ ] Responsif desktop/tablet/mobile tanpa overflow horizontal halaman.

## 36. Remaining limitations

- Handler `design` saat ini belum menyimpan artefak `screenshot` permanen di `scrape_artifacts` (hanya `designVisual` ephemeral); draft hasil import `DESIGN.md` memerlukan upload screenshot manual di editor sebelum publikasi.
- Adapter Cloudflare R2, Cloudflare Browser Rendering, dan AI provider live belum diuji end-to-end dalam fase ini (seluruh test integrasi memakai PostgreSQL lokal + filesystem store sementara + fixture kanonik).
- Belum ada garbage collector terjadwal untuk objek template `superseded`/`failed`.
- Manual visual acceptance berstatus `PENDING`.

## 37. TPL-08 collection preparation requirements

Untuk menyiapkan koleksi template awal (TPL-08) tanpa melanggar hak cipta atau kontrak sistem:

- **Metode yang didukung**: `Upload files` (manual, 0 kredit), `From extraction` (ekstraksi selesai milik admin sendiri, 0 kredit), atau `Extract from URL` (`DESIGN.md` `5 credits`, `HTML` `2 credits`).
- **Tipe & artefak wajib**:
  - `DESIGN.md`: file UTF-8 Markdown (`<= 1 MB`), `design_data` v2 (otomatis di-parse/diadaptasi), `thumbnail` raster (`PNG`/`JPEG`/`WebP`/`AVIF`, `<= 2 MB`).
  - `HTML`: file HTML UTF-8 lengkap (`<= 5 MB`) atau arsip `.zip` (`<= 25 MB`, allowlist ekstensi, maks 100 aset), `html_preview` valid, `thumbnail` raster (`<= 2 MB`).
- **Kepemilikan & retensi**: artefak yang diimpor disalin ke `templates/{templateId}/...` sehingga independen dari penghapusan ekstraksi sumber.
- **Hak & lisensi wajib sebelum publish**: `shortDescription`, `category`, `licenseId` (SPDX atau `LicenseRef-`), `redistribution: "permitted"`, dan `redistributionNote` (bukti izin internal — tidak pernah diekspos ke publik). Website publik tidak otomatis berlisensi untuk redistribusi.
- **Review & publikasi**: setiap draft tetap privat hingga admin memeriksa preview terisolasi, source, dan checklist server-side lalu menekan `Publish` secara eksplisit.
- **Catatan koleksi**: tidak ada template koleksi produksi yang diimpor atau dipublikasikan selama TPL-07.

## 38. Atomic commit hashes

| Commit | Pesan |
| --- | --- |
| `f0da1d4` | `feat(templates): persist durable template creation intents` |
| `742a3fd` | `feat(templates): preserve canonical design sections and extraction preview HTML` |
| `380ba60` | `feat(templates): implement extraction eligibility, import, and worker ingestion` |
| `4bb1549` | `feat(templates): add acquisition dialog, extraction import, URL extract, and progress UI` |
| `8f4982e` | `test(templates): add TPL-07 extraction import, worker recovery, and UI tests` |
| *(commit laporan ini)* | `docs(templates): document extraction-to-template integration` |

Status remote: **belum di-push** sesuai instruksi eksplisit `docs/prompts/p5.md` bagian 52 ("Do not push automatically. Do not deploy."). Perubahan lokal milik user pada `docs/prompts/p1.md`–`p5.md` tetap terjaga tanpa disentuh.
