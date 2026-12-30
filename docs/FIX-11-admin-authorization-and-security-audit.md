# FIX-11 — Admin Authorization & Security Audit

Audit dilakukan 2026-12-30 pada repository lokal, database PostgreSQL lokal dan fixture terisolasi. Tidak ada pengujian terhadap layanan pihak ketiga atau production, tidak ada pembayaran nyata, tidak ada deploy. Commit di-push ke `main` setelah audit selesai atas permintaan pemilik.

**Ringkasan:** Admin Console **belum** terlindungi dengan benar sebelum audit. Dua temuan MEDIUM, enam LOW dan dua INFORMATIONAL terkonfirmasi lewat eksekusi, lalu diperbaiki. Tidak ada temuan CRITICAL atau HIGH.

## 1. Baseline repository

| Item | Nilai |
|---|---|
| Branch / HEAD awal | `main` / `8793cf1`, sinkron dengan `origin/main` |
| Perubahan milik user | `docs/prompts/p1.md`–`p5.md` belum di-commit; tidak disentuh dan tidak ikut commit |
| `tsc --noEmit` awal | PASS |
| `biome check` awal | FAIL, sudah ada: file skill vendored; pada scope source hanya 1 error format CRLF di `use-typewriter.ts` |
| `vitest run` awal | 713 lulus, 3 gagal (lihat bagian 22) |
| `vite build` awal | PASS |

## 2. Versi framework dan auth

Node 24.20.0, Bun 1.3.14, PostgreSQL 17.10, `better-auth` 1.7.31, `@tanstack/react-start` 1.170.1, `@tanstack/react-router` 1.171.0, `@tanstack/router-core` 1.172.0, `drizzle-orm` 0.45.4, `pg` 8.23.1, `zod` 4.6.7, `vite` 8.4.4, `vitest` 5.1.2. Tidak ada dependency baru.

## 3. Konteks keamanan sebelumnya

| Laporan | Relevansi |
|---|---|
| P08 | Session cache per request, `private, no-store` untuk response non-asset |
| P09 | Admin = `users.is_admin` **atau** email terverifikasi di `ADMIN_EMAILS`; setup menyarankan mengisi `is_admin` manual |
| P10 | `ADMIN_EMAILS` kosong saat itu, sehingga akses bergantung pada `is_admin` |
| FIX-04 | Matriks route/server function; admin memakai `requireRequestAdmin` / `requireAdminUser` |
| FIX-05 | Menambah CSRF middleware; path percent-encoded diuji, variasi huruf besar/kecil belum |
| UI-31 | Menghapus shortcut admin di Settings; menu akun tetap |

Source code dijadikan otoritas; setiap klaim di atas diperiksa ulang.

## 4. Inventaris permukaan admin

Cakupan pencarian: `requireAdminUser`, `requireRequestAdmin`, `isAdminIdentity`, `isAdmin`, `ADMIN_EMAILS` pada `src/`, `scripts/`, `migrations/`; serta seluruh isi `src/routes/admin*` dan `src/routes/api/admin/`. Tidak ditemukan entry point admin lain (worker tidak punya fungsi admin). Path relatif terhadap `src/`; "Cukup?" menilai kondisi **sebelum** audit.

| Entry point | File | Tujuan | Authn | Admin | Ditegakkan di | Sensitif | Mutasi | Cukup? |
|---|---|---|---|---|---|---|---|---|
| `/admin` (layout) | `routes/admin.tsx` | Gate console | Ya | Ya | `beforeLoad` + `loadAdminGate` | Email admin | Tidak | Sebagian (ditolak berstatus 200) |
| `/admin/` | `routes/admin/index.tsx` | Overview + audit terbaru | Ya | Ya | loader + server function | Ya | Tidak | Tidak (F01) |
| `/admin/users` | `routes/admin/users.index.tsx` | Daftar user + saldo | Ya | Ya | loader + server function | Ya | Tidak | Tidak (F01) |
| `/admin/users/$userId` | `routes/admin/users.$userId.tsx` | Detail, saldo, ledger, order, form kredit | Ya | Ya | loader + server function | Ya | Lewat API kredit | Tidak (F01, F06, F07, F10) |
| `/admin/payments` | `routes/admin/payments.tsx` | Order + reconciliation | Ya | Ya | loader + server function | Ya | Lewat API reconcile | Tidak (F01, F06) |
| `/admin/jobs` | `routes/admin/jobs.tsx` | Metadata job | Ya | Ya | loader + server function | Ya | Tidak | Tidak (F01, F07) |
| `loadAdminAccess` | `features/admin/services/server-fn.ts` | Capability menu | Session | Tidak (mengembalikan status) | handler | Tidak | Tidak | Cukup |
| `loadAdminOverview` / `Users` / `UserDetail` / `Payments` / `Jobs` | sama | Data console | Ya | Ya | per fungsi | Ya | `UserDetail` menormalkan periode billing | Tidak (F01, F03) |
| `POST /api/admin/users/$userId/credits` | `routes/api/admin/users/$userId.credits.ts` | Penyesuaian kredit | Ya | Ya | handler + service | Ya | Ya | Tidak (F01, F02, F08) |
| `POST /api/admin/payments/$orderId/reconcile` | `routes/api/admin/payments/$orderId.reconcile.ts` | Verify provider / resolve review | Ya | Ya | handler | Ya | Ya | Tidak (F01, F02, F04, F05) |
| Query audit event | `features/admin/services/queries.ts` (`readAdminOverview`, `readAdminUserDetail`) | 10 / 20 event terbaru | Ya | Ya | server function pemanggil | Ya | Tidak | Tidak (F01) |
| Loader `_app` | `routes/_app.tsx` | Menentukan item "Admin console" | Session | Tidak | server | Tidak | Tidak | Cukup |
| Menu akun | `components/shell/account-menu.tsx` | Tautan presentasi | — | — | bukan boundary | Tidak | Tidak | Cukup |

Tidak ada halaman detail pembayaran atau halaman audit terpisah. Tidak ada mutasi subscription manual (tidak ada "mark as paid"); subscription hanya dibaca.

## 5. Riset upstream

| Repository | Versi / commit yang diperiksa | Lisensi |
|---|---|---|
| https://github.com/better-auth/better-auth | 1.7.31 / `4428f08025f4183537a6c29fc924d994a9f974a1` | MIT |
| https://github.com/TanStack/router (Start + Router) | `b8fbe03407df72f2c951a40b66255a47ff70635a` (rilis yang terpasang) | MIT |
| https://github.com/drizzle-team/drizzle-orm | 0.45.4 / `eab8bedbb65d5429c54e612ddbd88aa23091d398` | Apache-2.0 |
| https://cheatsheetseries.owasp.org (Authorization, Authentication, Session Management, Logging) | diakses 2026-12-30 | CC BY-SA 4.0 |

Dokumentasi tambahan lewat Context7: TanStack Start (`createCsrfMiddleware`, function middleware) dan Better Auth (`input: false`, cookie cache). Tidak ada kode upstream yang disalin; hanya pola, sehingga tidak ada kewajiban atribusi tambahan. Semua pola memakai API yang ada pada versi terpasang.

## 6. File dan fungsi upstream yang diperiksa

| Path (pada commit di atas) | Fungsi / bagian | Perilaku yang diamati | Kompatibilitas dan pola yang dipakai |
|---|---|---|---|
| `better-auth`: `packages/better-auth/src/api/routes/session.ts`, `session-api.test.ts` | `getSession` | Session kedaluwarsa dihapus dan menghasilkan `null`; cookie cache hanya aktif bila dikonfigurasi | Crawlsel tidak memakai cookie cache, jadi revoke berlaku seketika |
| `better-auth`: `packages/better-auth/src/db/schema.ts`, `api/routes/update-user.ts` + test | `parseUserInput`, `updateUser` | Field di luar `additionalFields` diabaikan; `email` tidak bisa diubah | `emailVerified`/`email` tidak bisa di-self-grant; dikunci dengan test |
| `better-auth`: `packages/core/src/social-providers/google.ts` | pemetaan profil | `emailVerified` berasal dari klaim `email_verified` Google | Verifikasi email tetap diwajibkan |
| `better-auth`: `packages/better-auth/src/plugins/admin/routes.ts` | `adminMiddleware`, `hasPermission` | Plugin memakai role tersimpan dan session otoritatif | **Tidak diadopsi**: menambah sistem role; allowlist sudah memenuhi kebutuhan |
| `router`: `packages/start-client-core/src/createServerFn.ts` | `executeMiddleware` | Middleware berjalan sebelum `.validator`; error menjadi `{ error }` | Guard dipasang sebagai function middleware |
| `router`: `packages/start-client-core/src/createCsrfMiddleware.ts`, `packages/start-server-core/tests/createCsrfMiddleware.test.ts` | `createCsrfMiddleware` | Validasi `Sec-Fetch-Site`/`Origin`/`Referer`; cakupan ditentukan `filter` aplikasi | Middleware dipertahankan, hanya filter diperbaiki |
| `router`: `packages/router-core/src/new-process-route-tree.ts`, `router.ts` + test | route matching | Case-insensitive secara default (`caseSensitive: false`) | Akar F02 |
| `router`: `client-rpc/serverFnFetcher.ts`, `internal-request-response.ts` | fetcher, `setResponseStatus` | Response ter-serialisasi diproses berapa pun statusnya | Aman memberi status 401/403 |
| `router`: `docs/router/guide/authenticated-routes.md` | `beforeLoad` | Parent berjalan sebelum child; route guard bukan boundary data | Setiap server function dan API memeriksa sendiri |
| `drizzle-orm`: `drizzle-orm/src/node-postgres/session.ts` | `transaction` | `begin`/`commit`/`rollback` pada satu client pool; nested memakai savepoint | Audit ditulis dengan executor transaksi yang sama |
| `drizzle-orm`: `drizzle-orm/src/sql/sql.ts` | `buildQueryFromSourceParams` | Nilai dikirim sebagai parameter `$n` | Pencarian admin tetap terparameterisasi; fragmen `sql` baru hanya berisi kolom dan literal statis |
| OWASP cheat sheets | — | Deny by default, cek di server pada setiap request, error tanpa detail, log kegagalan otorisasi, jangan log secret | Fail closed, pesan generik, `admin.access_denied` hanya memuat user id |

## 7. Siklus hidup `ADMIN_EMAILS`

| Tahap | Perilaku |
|---|---|
| Definisi | Environment server (`.env` / platform); contoh kosong di `.env.example` |
| Parsing env | `z.string()`, di-trim; tidak diisi menjadi `""` |
| Cache | `getServerEnv()` di-cache sekali per proses; keputusan otorisasi **tidak** di-cache (baris user dibaca tiap request) |
| Penggunaan | Hanya `features/admin/auth.server.ts` |
| Normalisasi | Dipisah koma, di-trim, lowercase; entri tanpa `@` dibuang |
| Keputusan | Keanggotaan **persis** + `emailVerified = true`, dibaca dari baris `users` milik session |
| Kosong / hilang / malformed | Tidak ada admin (fail closed); tidak ada wildcard atau domain match |
| Multi admin | Didukung |
| Kapan perubahan berlaku | Setelah proses server di-restart / redeploy. Pencabutan session berlaku seketika |
| Eksposur | Tidak ada di client bundle, response API, maupun log |

Nilai environment milik owner tidak diubah. Admin lokal yang sudah dikonfigurasi (terverifikasi) tetap memiliki akses; database dev berisi 0 akun `is_admin = true`.

## 8. Arsitektur authentication / authorization

```text
Request
 -> CSRF middleware (server function + mutasi HTTP ber-cookie)
 -> Better Auth session (database, tanpa cookie cache)
 -> features/admin/auth.server.ts
      baca users(email, email_verified) -> allowlist ADMIN_EMAILS
 -> 401 (tanpa session) | 403 (bukan admin) | lanjut
 -> validasi input -> query / mutasi -> projection tanpa data sensitif
```

Sudah aman sebelum audit dan tetap demikian: redirect guest, pemeriksaan admin di setiap server function dan API, tanpa cookie cache, session kedaluwarsa/dicabut ditolak, `email` tidak bisa diubah user, hanya Google OAuth (email/password nonaktif), allowlist tidak ada di client, admin tidak punya jalan ke artifact user lain, dan tidak ada aksi "mark as paid".

Identitas: akun yang dihapus kehilangan session lewat cascade dan tidak lolos pemeriksaan; aplikasi tidak punya fitur disable/ban akun.

Server function memakai middleware `adminOnly` (`services/admin-guard.ts`); API route memakai `requireRequestUser` + `requireAdminUser`. Keduanya berakhir pada satu aturan: `adminAllowlistMatcher`.

## 9. Temuan dan severity

Semua temuan di bawah direproduksi pada kode sebelum perbaikan (probe pada production build atau test integrasi), lalu diverifikasi ulang sesudahnya.

### F01 — MEDIUM — `users.is_admin` memberi akses di luar `ADMIN_EMAILS`
- **Komponen:** `features/admin/auth.server.ts`.
- **Akar masalah:** flag database diperiksa sebelum allowlist dan verifikasi email.
- **Boundary:** otorisasi admin.
- **Dampak:** akun berflag (termasuk email belum terverifikasi) mendapat akses penuh baca dan mutasi; konfigurasi kosong tidak fail closed; menghapus email dari allowlist tidak mencabut akses.
- **Remediasi:** allowlist menjadi satu-satunya sumber; label "(Admin)" memakai aturan yang sama; deklarasi field Better Auth yang menjadi mati dihapus. Kolom database dipertahankan.
- **Verifikasi:** akun berflag ditolak 403 di halaman, server function dan API.
- **Batasan:** pengguna biasa tidak dapat menyetel flag sendiri; eksploitasi membutuhkan akses tulis database atau flag yang sudah ada.

### F02 — MEDIUM — Pemeriksaan CSRF terlewati pada variasi huruf path
- **Komponen:** filter CSRF di `src/start.ts`.
- **Akar masalah:** filter membandingkan path secara case-sensitive, sedangkan router mencocokkan case-insensitive.
- **Boundary:** integritas request untuk mutasi ber-cookie (kredit admin, reconciliation, checkout, pembuatan scrape).
- **Dampak:** halaman di origin lain yang masih same-site dapat memicu mutasi memakai session korban.
- **Remediasi:** kebijakan dipindah ke `lib/csrf-policy.ts` dan menormalkan huruf; webhook dan Better Auth tetap dikecualikan.
- **Verifikasi:** semua variasi yang diuji ditolak 403 tanpa perubahan saldo.
- **Batasan:** cookie `SameSite=Lax` sudah menahan POST cross-site di browser; skenario membutuhkan pijakan same-site.

### F03 — LOW — Penanganan error server function admin
- **Akar masalah:** tidak ada penanganan terpusat; validator berjalan sebelum otorisasi.
- **Dampak:** penolakan berstatus 200 dengan error tersembunyi; pemanggil anonim menerima detail skema validasi; kegagalan query mengirim teks SQL beserta parameter ke client; halaman "403" berstatus 200.
- **Remediasi:** middleware `adminOnly` (authz lebih dulu, status 400/401/403/500, pesan generik, log aman) dan `loadAdminGate` untuk status halaman.
- **Verifikasi:** 401/403 pada RPC, halaman non-admin 403, kegagalan query menghasilkan 500 generik.

### F04 — LOW — Audit reconciliation tidak atomik
- **Akar masalah:** `sync_provider` meng-commit perubahan order, lalu menulis audit di statement terpisah.
- **Dampak:** bila penulisan audit gagal, order menjadi `paid` dan subscription aktif tanpa jejak; nilai sebelum perubahan tidak dicatat.
- **Remediasi:** payment engine menerima `record` yang dijalankan di transaksi yang sama; audit mencatat status sebelum dan sesudah. Jalur webhook dan worker tidak berubah.
- **Verifikasi:** test memaksa audit gagal; order tetap `pending`.
- **Batasan:** kegagalan penulisan audit tidak dapat dipicu penyerang.

### F05 — LOW — `resolve_review` tanpa guard status
- **Dampak:** order yang tidak menunggu review bisa "diselesaikan" berulang, menimpa `reconciliationNote` sebelumnya dan menambah audit semu.
- **Remediasi:** hanya `pending_review` (dicek di bawah row lock); note lama disimpan di metadata audit.

### F06 — LOW — Token checkout user lain ada di response admin
- **Dampak:** `snapToken` dan `redirectUrl` order pending dikirim ke console, padahal tidak dipakai UI.
- **Remediasi:** tipe `AdminPaymentOrder` tanpa `snapToken`, `redirectUrl`, `canReopen` pada daftar, detail dan hasil reconciliation.

### F07 — LOW — URL sumber lengkap pada metadata job
- **Dampak:** query string/fragment (bisa berisi token) terlihat dan bisa dicari.
- **Remediasi:** hanya origin + path yang dikirim; pencarian mengabaikan query/fragment.
- **Batasan:** rahasia yang berada di segmen path tidak dapat dikenali secara andal.

### F08 — LOW — Penanganan replay penyesuaian kredit
- **Dampak:** idempotency key dipakai ulang untuk jumlah/target berbeda dijawab "sudah diterapkan"; duplikat serentak berakhir 500; target tidak ada berakhir 500. Tidak pernah terjadi penyesuaian ganda.
- **Remediasi:** akun target dikunci lebih dulu, pemakaian ulang yang berbeda ditolak 400, target tidak ada 400.

### F09 — INFORMATIONAL — `isAdmin` internal ikut di `get-session`
Dihilangkan bersama F01.

### F10 — INFORMATIONAL (cacat fungsional) — Halaman "Manage credits" tidak pernah tampil
`/admin/users/$userId` bersarang di route daftar yang tidak punya `<Outlet />`, sehingga URL detail menampilkan daftar. `users.tsx` diganti nama menjadi `users.index.tsx`. Bukan celah keamanan; diperbaiki karena admin harus tetap punya fungsi kredit.

## 10. Boundary terpusat

`features/admin/auth.server.ts`: ambil session tervalidasi, baca identitas tersimpan, cocokkan allowlist, lalu kembalikan identitas atau lempar `ForbiddenError` (dengan log `admin.access_denied`). Tidak ada parsing allowlist di tempat lain. Nilai dari client tidak pernah menjadi dasar keputusan.

## 11. Proteksi route

Semua halaman admin berada di bawah layout `/admin`, dan `beforeLoad` selesai sebelum apa pun dirender sehingga console tidak pernah tampil sekilas (dikunci test `admin-routes.test.ts`). Guest mendapat 307 ke `/sign-in?next=…` (`next` disanitasi). Non-admin mendapat 403 dan view terlarang tanpa data admin. Loader anak tidak memanggil server function bila status bukan `allowed`, sehingga SSR tidak men-serialisasi data admin.

## 12. Proteksi server function

Kelima server function data memakai `.middleware([adminOnly])`, independen dari context route. Pemanggilan RPC langsung oleh guest/non-admin menghasilkan 401/403, termasuk dengan input tidak valid.

## 13. Keamanan kredit

Hanya admin; delta integer bukan nol maksimal ±100.000; alasan 4–240 karakter; saldo tidak boleh turun di bawah reservasi + pemakaian; satu transaksi berisi update periode, ledger `admin_adjustment` dan audit; idempoten termasuk saat serentak. Saldo user nyata tidak diubah; hanya fixture.

## 14. Keamanan subscription / pembayaran

Pemberian kredit manual tercatat sebagai `admin_adjustment` di ledger, terpisah dari alokasi hasil pembayaran terverifikasi; tidak ada record pembayaran dibuat untuk grant manual. Harga server, verifikasi signature webhook, pengecekan gross amount/currency, state machine dan alokasi kredit tidak diubah (helper parsing hanya dipindah ke `provider-status.ts`). Reconciliation hanya admin. Tidak ada entitlement dari data client, tidak ada record pembayaran palsu di data nyata, tidak ada panggilan Midtrans (test memakai `fetch` tiruan).

## 15. Privasi job

Admin melihat id, pemilik, domain, mode, status, kode kegagalan, waktu, dan URL tanpa query. Tidak ada HTML, DESIGN.md, gambar, artifact, atau kredensial. Akses admin ke extraction milik user lain lewat API scrape tetap ditolak (400/404) — diuji.

## 16. Audit logging

| Operasi | `action` | Isi tambahan |
|---|---|---|
| Penyesuaian kredit | `credit_adjustment` | delta, saldo sebelum/sesudah, periode, idempotency key |
| Verify provider | `payment_reconcile` | order id, status dan review sebelum/sesudah |
| Resolve review | `reconciliation_resolve` | order id, status review dan note sebelumnya |

Semua berisi actor (dari session server), target, alasan dan waktu, di transaksi yang sama dengan mutasinya. Order id, periode dan idempotency key menjadi korelasi (tidak ada infrastruktur request id). Tidak ada UI hapus/ubah dan tidak terlihat oleh user biasa.

## 17. Temuan CSRF

Middleware resmi TanStack Start tetap dipakai dan terdaftar. Semua server function divalidasi (cross-site 403). Mutasi HTTP `/api/scrape`, `/api/admin`, `/api/payments` divalidasi tanpa memandang huruf. Webhook Midtrans dikecualikan dan tetap memverifikasi signature; Better Auth memakai origin check sendiri. Cookie `HttpOnly`, `SameSite=Lax`, `Secure` pada HTTPS. Tidak ada `PUT/PATCH/DELETE` di API aplikasi.

## 18. Data leakage dan isolasi cache

- Response non-asset `private, no-store`; route admin `preload: false`, `staleTime`/`gcTime` 0.
- Sign-out menjalankan `router.clearCache()` lalu `invalidate()`.
- Client bundle hasil build: nilai `ADMIN_EMAILS` dan secret server tidak ditemukan; modul otorisasi tidak ikut.
- Error tidak memuat SQL, stack, atau allowlist.

## 19. Otorisasi menu akun

"Admin console" hanya tampil bila loader server menyatakan `allowed` (diuji lewat SSR: member `false`, admin `true`). Menu hanya presentasi; tampilannya tidak diubah.

## 20. Matriks verifikasi terkontrol

Production build dijalankan terhadap database sementara yang dibuat dari migrasi dan dihapus setelahnya, dengan session bertanda tangan untuk setiap identitas.

### Per identitas

| Identitas | Halaman admin | Server functions | API kredit & reconcile | Data bocor / mutasi |
|---|---|---|---|---|
| Guest | 307 sign-in | 401 | 401 | Tidak ada |
| Session expired / revoked / cookie dipalsukan | 307 sign-in | 401 | 401 | Tidak ada |
| User biasa | 403 | 403 | 403 | Tidak ada |
| Allowlisted tapi belum terverifikasi | 403 | 403 | 403 | Tidak ada |
| `is_admin = true` (terverifikasi / tidak) | 403 | 403 | 403 | Tidak ada |
| Email sedomain dengan entri wildcard | 403 | 403 | 403 | Tidak ada |
| Admin allowlisted (dua akun) | 200 | 200 | 200 | Sesuai minimisasi |

### Per kemampuan

| Kemampuan | Guest ditolak | User biasa ditolak | Admin berfungsi |
|---|---|---|---|
| Overview | PASS | PASS | PASS |
| Daftar user | PASS | PASS | PASS |
| Detail user | PASS | PASS | PASS |
| Saldo kredit | PASS | PASS | PASS |
| Ledger kredit | PASS | PASS | PASS |
| Penyesuaian kredit | PASS | PASS | PASS |
| Administrasi subscription | Tidak ada entry point | Tidak ada entry point | Tidak ada entry point |
| Daftar pembayaran | PASS | PASS | PASS |
| Detail pembayaran (di daftar dan detail user) | PASS | PASS | PASS |
| Reconciliation: resolve review | PASS | PASS | PASS |
| Reconciliation: verify provider | PASS | PASS | PASS (provider tiruan di test integrasi) |
| Metadata job | PASS | PASS | PASS |
| Audit event | PASS | PASS | PASS |

Saldo, order dan jumlah audit/ledger identik sebelum dan sesudah seluruh percobaan tidak sah. `update-user`, `change-email` dan sign-up email tidak dapat menghasilkan identitas admin.

## 21. Verifikasi konfigurasi

Setiap baris adalah proses server baru (mensimulasikan restart).

| `ADMIN_EMAILS` | Hasil |
|---|---|
| Valid, beberapa entri, spasi/huruf besar | Admin terdaftar diterima |
| Kosong | Semua ditolak |
| Tidak diset | Semua ditolak |
| Satu admin dihapus | Yang dihapus ditolak, lainnya tetap |
| Hanya entri malformed | Semua ditolak |

## 22. Regresi

| Perintah | Hasil |
|---|---|
| `bunx --no-install tsc --noEmit` | PASS |
| `bunx --no-install biome check src scripts *.ts *.json` | 1 error yang sudah ada (CRLF `use-typewriter.ts`) |
| `bun run lint` (seluruh repo) | FAIL, sudah ada sebelum audit (file skill vendored) |
| `bun run test` | 754 lulus, 1 gagal dari 755 (awal: 713 lulus, 3 gagal dari 716) |
| `bun run build` | PASS |
| Probe end-to-end pada production build | Sesuai bagian 20–21 |
| Per commit: `tsc --noEmit` + test `features/{admin,billing,payments}` dan `lib` | PASS pada kedelapan commit |

Kegagalan dari baseline:
- `admin-ui.test.tsx` mencari tautan "Back to Account" yang sudah menjadi "Back to Settings" sejak `ee49fb6`; assertion diselaraskan.
- `handler-failures.integration.test.ts` (klasifikasi timeout HTML) tetap gagal; di luar scope, tidak disentuh.
- `history-lifecycle.integration.test.ts` (`cleanupPending`) flaky: gagal pada awal dan satu run sesudahnya, lulus pada run terakhir. Tidak disentuh.

Kegagalan sesaat yang ditemui selama verifikasi:
- `html-format.test.ts` (fixture ~500 KB) timeout 5 detik sekali saat mesin terbebani; lulus sendiri (5/5) dan pada run terakhir.
- Satu test di `admin.integration.test.ts` ("denies non-admin users…") gagal sekali pada run tidak standar (`node --env-file=.env`). Penyebabnya tidak tertangkap; tidak terulang dalam 6 run admin berturut-turut maupun run sesudahnya termasuk full run terakhir.

Test baru: otorisasi admin, operasi admin, hierarki route, kebijakan CSRF, penanganan error guard, integritas penyesuaian kredit. Test yang sebelumnya menegaskan akses lewat `is_admin` kini menegaskan penolakan, karena requirement berubah.

## 23. File yang diubah

- Otorisasi: `features/admin/auth.server.ts`, `services/{server-fn,admin-guard,guard-failure,queries,operations,redaction}.ts`, `types.ts`, `lib/auth.server.ts`, `db/schema/auth.ts` (komentar), `routes/admin.tsx`.
- Route: `routes/admin/users.tsx` → `users.index.tsx`, `routeTree.gen.ts`.
- CSRF: `lib/csrf-policy.ts`, `start.ts`.
- Pembayaran/kredit: `features/payments/services/{events,reconcile,provider-status}.ts`, `features/billing/services/admin-adjustments.ts`.
- Test dan fixture terkait.
- Dokumentasi: `.env.example`, `docs/P09-monetization-billing-admin.md`, laporan ini.

## 24. Matriks acceptance criteria

| Kriteria | Status |
|---|---|
| Semua entry point diinventaris | PASS |
| `ADMIN_EMAILS` hanya dari konfigurasi server tepercaya | PASS |
| Identitas admin dari session tervalidasi | PASS |
| Verifikasi email ditegakkan | PASS |
| Konfigurasi kosong/hilang fail closed | PASS |
| Otorisasi terpusat dan konsisten | PASS |
| Semua route admin dan turunannya terlindungi | PASS |
| Loader menegakkan otorisasi | PASS |
| Server function menegakkan secara independen | PASS |
| User biasa tidak bisa mengambil informasi admin | PASS |
| User biasa tidak bisa melakukan mutasi | PASS |
| Integritas akuntansi kredit | PASS |
| Keamanan verifikasi dan reconciliation pembayaran terjaga | PASS |
| Inspeksi job menjaga batas artifact | PASS |
| Audit event akurat | PASS |
| CSRF utuh | PASS |
| Konfigurasi dan data sensitif tidak terekspos | PASS |
| Menu akun mencerminkan otorisasi tepercaya | PASS |
| Admin tetap punya fungsinya (SSR, RPC, API) | PASS |
| Fungsi user biasa tidak terdampak | PASS |
| Kelemahan terkonfirmasi diperbaiki | PASS |
| Verifikasi terdokumentasi | PASS |
| Alur admin lewat klik di browser | NOT VERIFIED |
| Login Google nyata | NOT VERIFIED |
| Midtrans sandbox / live | NOT VERIFIED |

## 25. Verifikasi manual yang tertunda

1. Login Google nyata dengan akun admin; pastikan "Admin console" muncul.
2. Users → Manage credits → terapkan penyesuaian pada akun uji (halaman ini sebelumnya tidak pernah tampil di browser).
3. "Verify provider" terhadap Midtrans sandbox.
4. **Sebelum deploy:** pastikan `ADMIN_EMAILS` terisi di setiap environment, dan periksa `select count(*) from users where is_admin;` — akun yang hanya mengandalkan flag akan kehilangan akses.

## 26. Risiko tersisa dan temuan di luar scope

- Database dan konfigurasi production tidak diperiksa.
- Proteksi tiap server function (`adminOnly` terpasang pada kelima fungsi data) diverifikasi dengan probe sementara pada production build. Test yang di-commit mencakup aturan allowlist, pemetaan error guard dan hierarki route, tetapi tidak memanggil server function lewat runtime Start, sehingga guard yang terlepas tidak terdeteksi otomatis. Periksa ini saat menambah fungsi admin baru.
- Perubahan `ADMIN_EMAILS` butuh restart proses.
- Audit log bersifat append-only hanya di level aplikasi (tanpa trigger database).
- Tidak ada re-authentication maupun rate limit khusus untuk mutasi admin.
- **Di luar scope, belum diperbaiki (INFORMATIONAL):** `lib/security-headers.ts` juga mencocokkan path secara case-sensitive, sehingga route preview/artifact dengan variasi huruf menerima CSP umum, bukan CSP `sandbox`. Praktis sulit dieksploitasi (butuh id acak milik korban; preview punya meta CSP; SVG divalidasi saat disimpan; HTML dikirim sebagai attachment). Perbaikan yang disarankan: normalkan huruf path sebelum dicocokkan.
- Test extraction yang gagal atau flaky sejak baseline, dan satu kegagalan sesaat pada test admin yang belum diketahui sebabnya (bagian 22).
- **Di luar scope (INFORMATIONAL):** satu test byte cap di `lib/fetch-html.test.ts` gagal bila Vitest dijalankan dengan runtime Bun, lulus dengan Node. Script `start`, `worker` dan `bun run test` memakai Node, sehingga runtime yang didukung tidak terdampak.

## 27. Commit

| Commit | Pesan | Temuan |
|---|---|---|
| `c63fda5` | `test(admin): follow the settings link on the forbidden view` | assertion usang |
| `086f676` | `fix(security): validate CSRF on every spelling of a mutation path` | F02 |
| `d4a0345` | `fix(admin): render the user detail page outside the user list` | F10 |
| `50421b4` | `fix(admin): grant administrator access only through ADMIN_EMAILS` | F01, F09 |
| `055d8e3` | `fix(admin): authorize server functions before input validation` | F03 |
| `beaad72` | `fix(admin): keep checkout tokens and URL queries out of admin responses` | F06, F07 |
| `49a9c53` | `fix(admin): commit reconciliation audits with the payment change` | F04, F05 |
| `94dbe73` | `fix(billing): reject mismatched credit adjustment replays` | F08 |

Laporan ini di-commit terpisah setelahnya (`docs(fix-11): …`).

## 28. Status akhir

**COMPLETE** — implementasi dan verifikasi teknis selesai; acceptance manual di bagian 25 masih tertunda. Sesuai instruksi FIX-11 tidak di-deploy; push ke `main` dilakukan kemudian atas permintaan pemilik.
