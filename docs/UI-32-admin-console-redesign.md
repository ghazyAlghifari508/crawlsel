# UI-32 — Complete Admin Console Redesign

Tanggal: 2026-12-30.

**Implementation status:** **COMPLETE** (source, server-side pagination, tests, lint terarah, typecheck, production build).
**Manual visual acceptance:** **PENDING / NOT VERIFIED** (sesuai batas verifikasi fase UI-32 yang melarang automated screenshot Browser QA; pemilik perlu meninjau aplikasi yang berjalan).

---

## 1. Initial repository baseline

- Branch: `main`, HEAD awal `d0e4a76` (`docs(fix-11): record that the commits were pushed`), sinkron dengan `origin/main` (`https://github.com/ghazyAlghifari508/crawlsel.git`).
- Perubahan user-owned yang sudah ada: `M docs/prompts/p2.md` — dipertahankan utuh dan tidak ikut di-stage maupun di-commit.
- Stack terpasang dari `package.json`: React `19.3.1`, `@tanstack/react-router` `1.171.0`, `@tanstack/react-start` `1.170.1`, `drizzle-orm` `0.45.4`, `better-auth` `1.7.31`, `lucide-react` `1.96.0`, `@phosphor-icons/react` `2.1.10`, `tailwindcss` `4.3.5`, `typescript` `7.1.2`, `vite` `8.4.4`, `vitest` `5.1.2`, `@biomejs/biome` `2.6.11`. Tidak ada dependency baru.
- `FIX-11` (`docs/FIX-11-admin-authorization-and-security-audit.md`) sudah selesai dengan 0 temuan CRITICAL/HIGH.

## 2. FIX-11 dependency status

- **Status:** PASS / Unblocked.
- FIX-11 melaporkan 0 CRITICAL, 0 HIGH, 2 MEDIUM (diperbaiki), 6 LOW (diperbaiki), dan 2 INFORMATIONAL (ditangani).
- Seluruh boundary FIX-11 dipertahankan tanpa modifikasi:
  - `src/features/admin/auth.server.ts` (`ADMIN_EMAILS` exact match + `emailVerified = true`, fail closed).
  - `src/features/admin/services/admin-guard.ts` (`adminOnly` middleware sebelum `.validator(...)`).
  - `src/features/admin/services/redaction.ts` (`toAdminPaymentOrder` & `redactSourceUrl`).
  - `src/routes/api/admin/users/$userId.credits.ts` dan `src/routes/api/admin/payments/$orderId.reconcile.ts`.
  - `src/lib/csrf-policy.ts` dan `src/start.ts`.
  - `src/features/billing/services/admin-adjustments.ts`.

## 3. Existing administrative route inventory

Seluruh route admin aktif berada langsung di bawah `/admin` (`src/routes/admin.tsx`), terverifikasi lewat `src/routeTree.gen.ts` dan `src/features/admin/admin-routes.test.ts`:

| URL | File route | Peran |
| --- | --- | --- |
| `/admin` (layout) | `src/routes/admin.tsx` | Guard autentikasi + `loadAdminGate()` (307 guest, 403 non-admin) |
| `/admin` | `src/routes/admin/index.tsx` | Overview operasional + aktivitas audit terbaru |
| `/admin/users` | `src/routes/admin/users.index.tsx` | Daftar pengguna + pencarian, filter plan, pagination |
| `/admin/users/$userId` | `src/routes/admin/users.$userId.tsx` | Detail akun, saldo, penyesuaian kredit, ledger, order, audit |
| `/admin/payments` | `src/routes/admin/payments.tsx` | Daftar order pembayaran, inspeksi detail, reconciliation |
| `/admin/jobs` | `src/routes/admin/jobs.tsx` | Metadata operasional extraction jobs (read-only) |
| `POST /api/admin/users/$userId/credits` | `src/routes/api/admin/users/$userId.credits.ts` | Mutasi kredit admin (tidak diubah) |
| `POST /api/admin/payments/$orderId/reconcile` | `src/routes/api/admin/payments/$orderId.reconcile.ts` | Reconciliation pembayaran (tidak diubah) |

Tidak ada route detail pembayaran terpisah atau route audit log terpisah; tidak ada route duplikat atau navigasi fiktif yang ditambahkan.

## 4. Initial visual and layout findings

- `src/routes/admin.tsx` merender `<SiteHeader session={session} />` (navbar marketing publik dengan link `Inspiration`, `Pricing`, dan tombol `Workspace`).
- `src/features/admin/components/admin-shell.tsx` memakai `.billing-page`, `.billing-hero`, `.billing-summary-bar`, dan tautan teks bergaris bawah (`.inline-link`) sebagai navigasi admin.
- `.admin-hero__meta`, `.billing-summary-bar__meta`, `.billing-table th`, `.status-pill`, dan `.account-details__label` memakai `font-family: var(--font-mono)` dan uppercase berlebihan.
- Filter toolbar pada Users/Payments/Jobs memakai kontainer `.billing-summary-bar` besar dengan tombol `Apply filter` terpisah di ujung kanan.
- Paket pada tabel Users memakai `.status-pill--positive` (badge emerald hijau).
- `listAdminUsers` mengembalikan `total: rows.length` (bukan total SQL sebenarnya); `listAdminPayments` dan `listAdminJobs` belum memiliki server-side pagination maupun `total`.
- Filter status pada `/admin/jobs` hanya menampilkan 4 dari 7 status valid (`SCRAPE_STATUSES`).
- `AdminUserDetailView` belum menampilkan `auditLogs` meski `readAdminUserDetail` sudah mengambilnya, dan tidak memiliki dialog konfirmasi sebelum memutasi saldo.
- `/admin/jobs` menampilkan banner permanen `Notice` untuk keterangan metadata read-only.

## 5. Root cause of public layout inheritance

`src/routes/admin.tsx` secara langsung merender `<SiteHeader session={session} />` diikuti `<main id="main-content" tabIndex={-1}>` tanpa shell aplikasi khusus (`SidebarProvider` / `Sidebar` / `SidebarInset`). Selain itu, `admin-shell.tsx` dan seluruh view admin menggunakan ulang kelas stylesheet milik halaman billing/pricing (`.billing-page`, `.billing-hero`, `.billing-summary-bar`, `.billing-card`, `.billing-table-wrap`, `.billing-table`, `.status-pill`).

## 6. Root cause of the unexplained bottom border

Audit menyeluruh terhadap `src/routes/admin.tsx`, `src/styles/globals.css`, `src/styles/billing.css`, `src/styles/admin.css`, `src/styles/site-header.css`, `src/styles/landing-footer-wordmark.css`, `src/styles/app-shell.css`, file CSS unlayered (`image-card.css`, `images-result.css`, `images-unavailable.css`, `knowns.css`, `micro-slats.css`, `tokens.css`), dan `routeTree.gen.ts` menemukan:

1. **Tidak ada** footer publik (`footer-wordmark`) maupun background animasi (`aurora`, `dither-field`, `rain-field`, `micro-slats`) yang dirender di bawah `/admin`.
2. **Akar utama garis horizontal ungu:** `src/styles/globals.css` baris 138 menerapkan secara global:
   ```css
   :focus-visible {
     outline: 2px solid var(--color-accent);
     outline-offset: 2px;
   }
   ```
   Di `src/routes/admin.tsx` lama, `<main id="main-content" tabIndex={-1}>` membungkus `<section className="billing-page">` (`padding-block: 40px 80px`) tanpa `min-height: 100dvh`. Ketika `<main>` menerima fokus (skip link atau fokus keyboard), browser menggambar outline solid ungu `#bc49e9` 2px mengelilingi seluruh `<main>`, sehingga tepi bawahnya tampak melayang sebagai garis horizontal ungu tepat di bawah konten pada halaman pendek.
3. **Border transparan tambahan:** `.billing-summary-bar`, `.billing-card`, dan `.billing-table-wrap` di `src/styles/billing.css` memakai `border: 1px solid var(--color-border-subtle)` (`rgba(255, 255, 255, 0.07)`).

**Remediasi akar masalah:**
- `<SiteHeader>` dan seluruh kelas `.billing-*` / `.status-pill` dihapus dari seluruh halaman admin.
- `AdminShell` menempati viewport penuh (`min-height: 100dvh`) dengan `.admin-main` flex column dan `.admin-content` `flex: 1 1 auto`.
- Pada `.admin-content:focus-visible` dipasang kontur fokus netral inset (`outline: 1.5px solid var(--ring); outline-offset: -2px;`) dan `.admin-content:focus:not(:focus-visible) { outline: none; }`, sehingga tidak pernah muncul kotak/garis ungu 2px mengelilingi `<main>` sambil tetap mempertahankan aksesibilitas fokus skip-link.
- Konfirmasi visual di browser tetap dicatat sebagai **NOT VERIFIED** hingga pemilik meninjau aplikasi berjalan.

## 7. Upstream source research

| Sumber | Versi / sumber yang diperiksa | Path / bagian relevan | Pola yang diadaptasi | Kompatibilitas & lisensi |
| --- | --- | --- | --- | --- |
| Knowns UI Sidebar (terpasang lokal) | `src/components/ui/knowns/blocks/sidebar/` (MIT, Copyright (c) 2026 Knowns Lab, `src/styles/knowns.css`) | `sidebar.tsx` (`SidebarProvider`, `Sidebar`, `SidebarHeader`, `SidebarContent`, `SidebarGroup`, `SidebarNav`, `SidebarFooter`, `SidebarInset`, `SidebarTrigger`, `useSidebar`), `sidebar-utils.ts` (`sidebarBootScript`, `isToggleKey`, `loadJSON`/`saveJSON`) | Reuse penuh fondasi sidebar, shortcut `Cmd/Ctrl+B`, tooltip rail, mobile native `<dialog>` `Sheet`, boot script anti-FOUC. Menambah prop opsional `collapsedWidth = 56` agar admin memakai rail `64px` tanpa mengubah workspace (`56px`). | Kompatibel penuh dengan React 19 & Tailwind v4; tidak menduplikasi komponen. Lisensi MIT. |
| [shadcn/ui](https://github.com/shadcn-ui/ui) (`data-table`, `pagination`, `dropdown-menu`, `alert-dialog`, `popover`) | Diperiksa via Context7 (`/shadcn-ui/ui`, `/websites/ui_shadcn`, branch `main` — commit SHA spesifik tidak dikembalikan Context7) | `apps/v4/content/docs/components/aria/data-table.mdx`, `apps/v4/content/docs/components/radix/data-table.mdx`, `apps/v4/examples/radix/data-table-demo.tsx` | Komposisi toolbar filter + tabel terbungkus border + empty state di dalam body tabel + pagination di bawah tabel + dropdown menu & dialog konfirmasi aksesibel. | Hanya pola struktur; menggunakan primitif Knowns lokal (`Menu`, `Popover`, `Tooltip`, `Avatar`) dan tombol/CSS Crawlsel. Tidak menginstal Radix baru. Lisensi MIT. |
| [TanStack Table](https://github.com/TanStack/table) | Diperiksa via Context7 (`/tanstack/table`, branch `main` — commit SHA spesifik tidak dikembalikan Context7) | `docs/framework/react/guide/pagination.md`, `packages/table-core/skills/table-features/references/client-vs-server.md` | Pola server-side pagination (`manualPagination`, `manualFiltering`, `rowCount` -> `pageCount`, controlled query state di URL). | Tidak menginstal `@tanstack/react-table` karena kontrak tabel admin sudah terpenuhi dengan SQL pagination Drizzle + `billingPageBounds` yang ada. Lisensi MIT. |
| [Lucide](https://github.com/lucide-icons/lucide) (`lucide-react`) | Terpasang lokal `1.96.0` (`node_modules/lucide-react/package.json`, `LICENSE`) | Icon `LayoutDashboard`, `Users`, `CreditCard`, `Activity`, `ArrowLeft`, `ArrowRight`, `ChevronLeft`, `ChevronRight`, `ChevronDown`, `MoreHorizontal`, `Search`, `Info`, `Check`, `Clock`, `Minus`, `AlertTriangle`, `AlertCircle`, `XCircle`, `LoaderCircle`, `LogOut`, `X` | Ikon stroke konsisten (`strokeWidth={1.75}` / `2` untuk check/spinner), `18px` di sidebar nav, `15–16px` di tabel/kontrol. | Sudah terpasang; zero dependency baru. Lisensi ISC (dan MIT untuk turunan Feather). |

Tidak ada kode upstream yang disalin mentah.

## 8. Dedicated administrative shell architecture

```text
Root (__root.tsx — sidebarBootScript([WORKSPACE_SIDEBAR_STORAGE_KEY, ADMIN_SIDEBAR_STORAGE_KEY]))
├── Public layout (_public.tsx -> SiteHeader)
├── Auth layout (sign-in.tsx)
├── Authenticated user workspace (_app.tsx -> AppShell)
└── Protected admin workspace (admin.tsx — beforeLoad + loadAdminGate)
    ├── Non-admin (403) -> AdminForbiddenView (standalone, tanpa SiteHeader & tanpa AdminSidebar)
    └── Admin (allowed) -> AdminShell (SidebarProvider storageKey="admin-sidebar" mobileBelow=1024)
        ├── AdminSidebar (248px expanded / 64px rail / native dialog sheet <1024px)
        └── SidebarInset.admin-main (min-height: 100dvh)
            ├── AdminHeader (56px sticky, SidebarTrigger + Breadcrumb)
            └── main#main-content.admin-content (flex: 1 1 auto)
                └── Outlet -> AdminPage (max-width: 1440px, gap: 32px)
```

## 9. Sidebar implementation

- File: `src/features/admin/components/admin-sidebar.tsx` + `src/features/admin/components/admin-shell-context.ts`.
- Storage key terpisah: `ADMIN_SIDEBAR_STORAGE_KEY = "admin-sidebar"` (terdaftar di `sidebarBootScript` pada `src/routes/__root.tsx`).
- Top: `BrandLogo` (wordmark saat expanded, mark `20px` saat rail) menuju `/admin`.
- Group: `Administration` (sentence case) berisi 4 item saja:
  - `Overview` (`/admin`)
  - `Users` (`/admin/users`, tetap aktif untuk `/admin/users/$userId`)
  - `Payments` (`/admin/payments`)
  - `Extraction jobs` (`/admin/jobs`)
- Footer: `Back to workspace` (`/scrape`, tidak menandatangani admin keluar) + identitas admin aktual (`name`, `email`, sanitized Google `image` via `AdminAvatar`) dengan menu `Sign out`.
- Pengecualian terverifikasi: tidak menampilkan `New extraction`, `Recent`, credit meter user, `Manage plan`, `Inspiration`, `Pricing`, maupun `History` biasa.
- Geometri: `width={248}`, `collapsedWidth={64}`, horizontal inset `12px` kiri/kanan (`224px` area konten expanded, `40px` kolom terpusat saat collapsed di sumbu `x = 32px`), tinggi baris `40px`, ikon `18px`, gap ikon-label `12px`.

## 10. Shared header implementation

- File: `src/features/admin/components/admin-header.tsx`.
- Tinggi `56px`, sticky top, 1 border bawah halus (`--color-border-subtle`).
- Hanya memuat `SidebarTrigger` (`Cmd/Ctrl+B`) dan breadcrumb dinamis (`Admin / Overview`, `Admin / Users`, `Admin / Users / Account details`, `Admin / Payments`, `Admin / Extraction jobs`).
- Tidak ada search palsu, lonceng notifikasi, theme toggle, badge admin, atau heading `Admin console` berulang.

## 11. Shared page layout implementation

- File: `src/features/admin/components/admin-page.tsx`.
- Komponen bersama: `AdminPage`, `AdminPageHeader`, `AdminFilterToolbar` (`<search>`), `AdminTableSurface` (radius `8px` + `.admin-table-scroll`), `AdminPagination`, `AdminEmptyState`, `AdminErrorState`, `AdminTableSkeleton`, `ReceiptEmptyIllustration`, `AdminDialog` (focus restore, Escape, click outside).
- Tambahan bersama: `AdminAvatar` (`admin-avatar.tsx`) dan helper formatting (`admin-format.ts`).

## 12. Actual implemented visual dimensions

| Properti | Target UI-32 | Implementasi aktual | Sumber |
| --- | --- | --- | --- |
| Expanded sidebar width | 248px | `248px` | `admin-sidebar.tsx` (`width={248}`) |
| Collapsed sidebar width | 64px | `64px` | `admin-sidebar.tsx` (`collapsedWidth={64}`), `admin-shell.css` |
| Sidebar horizontal inset | 12px | `12px` (`--admin-sidebar-inset`) | `admin-shell.css` |
| Navigation item height | 40px | `40px` (`--admin-nav-height`) | `admin-shell.css` |
| Navigation icon size | 18px | `18px` (`--admin-nav-icon`) | `admin-shell.css`, `admin-sidebar.tsx` |
| Icon-to-label gap | 12px | `12px` (`--admin-nav-gap`) | `admin-shell.css` |
| Top header height | 56px | `56px` (`--admin-header-height`) | `admin-shell.css` |
| Main content horizontal padding | 32px desktop | `32px` (≥1024px), `24px` (≥768px), `16px` (<768px) | `admin-shell.css` |
| Main content top padding | 32px desktop | `32px` (≥1024px), `24px` (≥768px), `20px` (<768px) | `admin-shell.css` |
| Main content max width | 1440px | `1440px` (`--admin-max-width`) | `admin-shell.css`, `admin.css` |
| Main section spacing | 32px | `32px` (`--admin-section-gap`) | `admin-shell.css`, `admin.css` |
| Page heading | 28–30px, 600 | `28px` (desktop/tablet), `26px` (<640px), weight `600` | `admin.css` |
| Section heading | 16–18px, 500–600 | `17px` section / `16px` panel, weight `500` | `admin.css` |
| Body / secondary text | 14px / 12–13px | `14px` body & tabel / `12–13px` secondary | `admin.css`, `admin-tables.css` |
| Metric values | 32–36px | `34px` desktop, `28px` (<640px), tabular-nums | `admin.css` |
| Control height | 36–40px | `36px` (`--admin-control-height`) | `admin-shell.css`, `admin.css` |
| Table header height | ~44px | `44px` | `admin-tables.css` |
| Table row height | 56–64px | `60px` | `admin-tables.css` |
| Table outer radius | 8px | `8px` | `admin-tables.css` |
| Summary panel radius / padding | 8–12px / 24px | `10px` / `24px` (mobile `20px 16px`) | `admin.css` |

## 13. Overview redesign

- File: `src/features/admin/components/admin-overview-view.tsx`.
- Komposisi: heading `Overview` → unified 4-column metrics strip (`Total users`, `Paid-plan users`, `Active jobs`, `Failed 24h` tanpa fake analytics/persentase) → 2 kolom (`Subscription breakdown` dengan bar distribusi ungu & denominator aman terhadap 0 pengguna, dan `Payment review` dengan tautan berfilter `Pending checkouts` -> `?status=pending` & `Needs reconciliation` -> `?reconciliation=pending_review` serta `View payments →`) → `Recent admin activity` (tabel audit dengan `targetEmail` hasil left-join atau empty state compact `No administrative activity yet.`).
- Label `Paid-plan users` dipakai secara jujur karena tabel `billing_periods` merepresentasikan entitlement plan aktif, bukan selalu pembayaran terverifikasi.

## 14. Users redesign

- File: `src/features/admin/components/admin-users-view.tsx`.
- Toolbar horizontal: pencarian debounced 300ms (`Search by name or email...`) + filter plan compact (`All plans`, `Free`, `Pro`, `Max`) tanpa kontainer besar dan tanpa tombol `Apply filter` terpisah.
- Tabel menampilkan avatar (`AdminAvatar` dengan fallback inisial), nama & email (truncation + `title`), plan sebagai teks biasa netral (bukan badge hijau), kredit tersedia, used/reserved (kolom opsional di mobile), period end UTC (opsional di mobile), dan row menu `MoreHorizontal` berisi `Manage credits` saja (tanpa ban/impersonate/delete/reset/change role).
- Pagination server-side default 10 baris/halaman. Empty state dibedakan antara `No users yet` dan `No matching results` + `Clear filters`.

## 15. Manage Credits redesign

- File: `src/features/admin/components/admin-user-detail-view.tsx`, `admin-user-detail-panels.tsx`, `admin-user-detail-tables.tsx`, `admin-credit-dialog.tsx`.
- Mewarisi `AdminShell` yang sama dengan breadcrumb `Admin / Users / Account details` dan tautan `Back to users`.
- Header identitas menampilkan avatar, nama, email, status verifikasi email, dan tanggal bergabung.
- `AdminEntitlementPanel` menampilkan plan teks biasa, metrik Available/Used/Reserved/Total allocation (`effectiveCreditAllocation`), meter dua segmen jujur (`Used` ungu, `Reserved` netral) hanya bila `effectiveTotal > 0`, rentang periode UTC aktual, catatan penyesuaian manual, dan jadwal periode berikutnya bila ada.
- Form penyesuaian kredit: `Adjustment type` (`Add credits` / `Deduct credits`), `Amount` (1–100.000 integer), `Audit reason` (min 4 karakter), lalu wajib melewati `AdminCreditDialog` yang menampilkan akun target, tipe, delta, proyeksi saldo (`50 → 75`), dan alasan sebelum memanggil `POST /api/admin/users/$userId/credits` dengan `idempotencyKey`.
- Tabel `Credit ledger` (event, delta available, delta reserved/used, reason, waktu UTC) dan `Payment orders` (ter-redaksi `toAdminPaymentOrder`) keduanya memakai pagination server-side 10 baris/halaman dengan error/retry per bagian.
- `Administrative history` menampilkan `data.auditLogs` aktual untuk akun tersebut.

## 16. Payments redesign

- File: `src/features/admin/components/admin-payments-view.tsx`, `admin-payments-dialog.tsx`.
- Toolbar horizontal: pencarian order/email (debounced 300ms), filter semua 8 status (`creating_payment` hingga `chargeback`), filter review (`pending_review`, `resolved`, `not_required`).
- Tabel menampilkan Order ID mono + plan/kind, Customer email, Amount IDR tabular-nums, Status dengan ikon netral/semantik (merah hanya pada failed/chargeback, warning pada refunded/pending_review), Review, Date UTC, dan tombol `Inspect` yang membuka `AdminPaymentDialog`.
- First-time empty state menampilkan `ReceiptEmptyIllustration` (SVG orisinal 64×64) + `No payments yet` + `Payment orders will appear here.` di dalam area body tabel dengan header tetap terlihat.
- Dialog inspeksi menampilkan metadata ter-redaksi (tanpa `snapToken`, `redirectUrl`, `canReopen`), alasan audit wajib min 4 karakter (validasi tidak lagi diam-diam mengganti input pendek dengan default), tombol `Verify provider` hanya bila `midtransConfigured`, dan `Resolve review` hanya bila `pending_review`. Tidak ada aksi `Mark as paid`.

## 17. Extraction Jobs redesign

- File: `src/features/admin/components/admin-jobs-view.tsx`, `admin-job-detail-dialog.tsx`.
- Banner permanen `Notice` diganti kontrol ikon `Info` compact + `Popover` aksesibel: `"Administrative job inspection provides operational metadata without exposing private extracted content."`.
- Toolbar horizontal: pencarian domain/URL terlihat/email (debounced 300ms; tetap mengabaikan query string/fragment sesuai FIX-11 F07), filter mode (`HTML`, `DESIGN.md`, `Images`, `Crawl`), filter seluruh 7 status valid (`queued` hingga `failed`).
- Tabel menampilkan Website + owner, Mode dengan `ModeIcon` & `scrapeModeCompactLabel`, Status (check netral untuk `Completed`, merah semantik + kode failure mono untuk `Failed`, spinner untuk aktif, clock untuk queued), Updated UTC, dan tombol view chevron yang membuka `AdminJobDetailDialog` read-only.
- Tidak ada akses artifact privat, download hasil, retry, cancel, maupun delete.

## 18. Nested administrative route redesign

Satu-satunya nested route aktif di `/admin` adalah `/admin/users/$userId` (`src/routes/admin/users.$userId.tsx`). Route tersebut kini sepenuhnya berada di bawah `AdminShell` baru (bukan layout publik lama), termasuk state account-not-found (`AdminPage` + `AdminEmptyState`). Nested payment inspection dan job inspection ditangani sebagai dialog aksesibel di bawah shell yang sama.

## 19. Shared table implementation

- Satu sistem tabel di `src/styles/admin-tables.css` dan `AdminTableSurface` dipakai bersama pada: Overview recent activity, Users, Payments, Extraction jobs, User detail Credit ledger, User detail Payment orders, dan User detail Administrative history.
- Header `44px` sentence-case sans-serif (`12px`), row `60px`, outer radius `8px`, hover netral halus, garis pemisah horizontal tipis, numeric tabular-nums rata kanan, truncation + `title`, scroll horizontal lokal (`.admin-table-scroll`) tanpa overflow dokumen.

## 20. Filtering and pagination implementation

- **Genuine server-side pagination** memakai `billingPageBounds` / `billingPageRequestSchema` (reuse `src/features/billing/pagination.ts`), default `ADMIN_PAGE_SIZE = 10`, transaksi PostgreSQL `{ isolationLevel: "repeatable read", accessMode: "read only" }`, ordering deterministik `(createdAt DESC, id DESC)`:
  - `readAdminUsersPage` (`src/features/admin/services/queries.ts`) — sekaligus memperbaiki bug `total: rows.length` pada `listAdminUsers`.
  - `readAdminPaymentsPage` (`src/features/admin/services/operations.ts`).
  - `readAdminJobsPage` (`src/features/admin/services/operations.ts`).
  - `readAdminUserPaymentsPage` (`src/features/admin/services/queries.ts`).
  - `loadAdminUserCreditLedgerPage` memakai ulang `readCreditActivityPage` (`src/features/billing/services/ledger-queries.ts`).
- Setiap query mengembalikan `hasAny` (count tanpa filter) agar empty database tidak pernah tertukar dengan hasil filter kosong.
- URL search parameter (`search`, `plan`, `status`, `reconciliation`, `mode`, `page`) menjaga state filter saat berpindah halaman dan mereset ke halaman 1 setiap filter berubah.
- `AdminPagination` menampilkan rentang akurat (`1–10 of 48 ...`) serta tombol `‹ 1 2 3 … 5 ›` dengan elipsis.

## 21. Empty, loading, and error states

- First-time empty vs filtered empty dibedakan lewat `data.hasAny` di Users, Payments, dan Extraction jobs dengan header tabel tetap terlihat dan `min-height: 220px` (compact `96px` di Overview/sub-tabel user detail).
- Skeleton loading (`AdminTableSkeleton`) mempertahankan heading, toolbar, dan header tabel saat transisi route pending (`useRouterState`) maupun saat pagination ledger/order di user detail.
- Loading awal layout `/admin` memakai `AdminShellPending` (`BrandLoading` tanpa data sensitif).
- Error boundary shell memakai `AdminShellError` dengan tombol `Retry`; error pagination sub-tabel memakai `AdminErrorState` per bagian tanpa mengekspos SQL/stack trace.

## 22. Responsive behavior

- Desktop (`≥1024px`): sidebar expanded `248px` (collapsed `64px`), gutter `32px`, toolbar horizontal, metrik 4 kolom, grid overview 2 kolom, kolom opsional tampil.
- Tablet (`<1024px`): sidebar berubah menjadi native `<dialog>` drawer via Knowns `Sidebar` (`mobileBelow={1024}`), gutter `24px`, metrik 2×2, grid overview 1 kolom.
- Mobile (`<640px`): gutter `16px`, search memenuhi lebar penuh dan select membungkus 2 kolom, form penyesuaian kredit & detail list menumpuk 1 kolom, tabel scroll secara lokal (`.admin-table-scroll`), pagination rata rapi.

## 23. Preserved security boundaries

- `admin.tsx` tetap memiliki `preload: false, gcTime: 0, staleTime: 0`, `beforeLoad` (`resolveAuthGuard` + `loadAdminGate()`).
- Semua loader anak memeriksa `context.adminAccess.status !== "allowed"` sebelum memanggil server function.
- `loadAdminUserCreditLedgerPage` dan `loadAdminUserPaymentsPage` (server function baru) keduanya memakai `.middleware([adminOnly])` sebelum `.validator(...)`.
- `loadAdminGate` hanya mengembalikan `{ name, image }` ketika `isAdminIdentity` mengembalikan `true`; `image` disanitasi dengan `sanitizeGoogleAvatarUrl` (`https://lh3.googleusercontent.com/`).
- Hasil scan regex pada `dist/client/assets/*.js`: `NO_ADMIN_SECRET_LEAK` (`ADMIN_EMAILS`, `adminAllowlistMatcher`, `isAdminIdentity` tidak muncul di bundle client).
- Redaksi checkout token/redirect URL dan URL query/fragment extraction job tetap utuh.

## 24. Functional regression results

- Overview metrics, breakdown zero-safe, filter link payment review, recent audit list: **PASS** (unit + integration).
- Users search, plan filter, neutral plan text, row menu `Manage credits`, server pagination, `total` & `hasAny`: **PASS**.
- User detail identity, credit summary/meter, adjustment validation + confirmation dialog + cancel + double-submit guard + ledger/orders pagination + audit history: **PASS**.
- Payments search, status/review filter, empty vs filtered states, inspection dialog, short-reason validation, reconciliation without `Mark as paid`: **PASS**.
- Extraction jobs search (redacted URL), mode/status filters (semua 7 status), metadata popover, read-only detail dialog tanpa artifact/download/retry/cancel/delete: **PASS**.
- Route hierarchy `/admin`, `/admin/users`, `/admin/users/$userId`, `/admin/payments`, `/admin/jobs`: **PASS** (`admin-routes.test.ts`).

## 25. Modified files

- **Shared / sidebar / root:** `src/lib/avatar.ts` (baru), `src/features/auth/session.server.ts`, `src/components/ui/knowns/blocks/sidebar/sidebar.tsx`, `src/routes/__root.tsx`.
- **Admin backend & contracts:** `src/features/admin/types.ts`, `src/features/admin/services/queries.ts`, `src/features/admin/services/operations.ts`, `src/features/admin/services/server-fn.ts`, `src/features/admin/components/admin-shell-context.ts` (baru).
- **Admin routes:** `src/routes/admin.tsx`, `src/routes/admin/index.tsx`, `src/routes/admin/users.index.tsx`, `src/routes/admin/users.$userId.tsx`, `src/routes/admin/payments.tsx`, `src/routes/admin/jobs.tsx`.
- **Admin UI components:** `admin-avatar.tsx`, `admin-credit-dialog.tsx`, `admin-format.ts`, `admin-header.tsx`, `admin-job-detail-dialog.tsx`, `admin-jobs-view.tsx`, `admin-overview-view.tsx`, `admin-page.tsx`, `admin-payments-dialog.tsx`, `admin-payments-view.tsx`, `admin-shell.tsx`, `admin-sidebar.tsx`, `admin-user-detail-panels.tsx`, `admin-user-detail-tables.tsx`, `admin-user-detail-view.tsx`, `admin-users-view.tsx`.
- **Dihapus:** `src/features/admin/components/admin-views.tsx` (0 referensi tersisa).
- **Stylesheets:** `src/styles/globals.css`, `src/styles/admin-shell.css`, `src/styles/admin-sidebar-account.css`, `src/styles/admin.css`, `src/styles/admin-tables.css`, `src/styles/admin-detail.css`.
- **Tests:** `src/features/admin/admin-operations.integration.test.ts`, `src/features/admin/components/admin-shell-ui.test.tsx` (baru), `src/features/admin/components/admin-ui.test.tsx`.
- **Report:** `docs/UI-32-admin-console-redesign.md`.

Seluruh file source dan stylesheet admin berada di bawah batas 400 baris.

## 26. Deviations from visual specifications and reasons

| Aspek | Target | Aktual | Alasan |
| --- | --- | --- | --- |
| Default page heading | 28–30px | `28px` (desktop/tablet), `26px` (<640px) | Menjaga keterbacaan pada layar sempit sambil tetap tepat di rentang 28–30px desktop. |
| Toolbar Clear filters | Opsional | Ditampilkan di samping filter saat ada hasil, dan hanya di dalam empty state saat hasil kosong | Mencegah dua tombol `Clear filters` kembar bertumpuk di layar. |
| `admin-sidebar` `collapsedWidth` | 64px via CSS | Prop opsional `collapsedWidth = 56` di Knowns `Sidebar` + override boot CSS | Menghindari `!important` dan menjaga workspace sidebar (`56px`) tidak berubah. |
| Overview `Paid users` label | `Paid users` / `Paid-plan users` | `Paid-plan users` | Mengikuti aturan jujur §11 karena entitlement plan aktif tidak selalu berasal dari pembayaran terverifikasi. |
| HTML5 `<search>` di `AdminFilterToolbar` | Semantic landmark | `<search>` | Diwajibkan Biome `useSemanticElements`; menimbulkan peringatan ringan di jsdom React 19 tanpa dampak di browser modern. |

## 27. Technical verification results

| Pemeriksaan | Hasil | Bukti |
| --- | --- | --- |
| `bunx --no-install tsc --noEmit` | **PASS** | Exit `0` |
| `bunx --no-install biome check <48 touched files>` | **PASS** | 48 file, 0 error, 0 warning (Exit `0`) |
| `bun run build` | **PASS** | Exit `0` (1.30s; warning pre-existing `/images/agents/provider-bottom-glow.svg` tidak berubah) |
| Bundle CSS token check (`dist/client/assets/globals-*.css`) | **PASS** | Semua selector (`admin-shell`, `admin-sidebar-panel`, `admin-metrics-strip`, `admin-table`, `admin-pagination`, `admin-empty`, `admin-dialog`, `admin-info-popover`) ter-emit |
| Regex secret scan (`dist/client/assets/*.js`) | **PASS** | `NO_ADMIN_SECRET_LEAK` |
| Legacy reference check (`src/routes/admin*`, `src/features/admin`) | **PASS** | 0 referensi `SiteHeader`, `billing-page`, `billing-table`, `billing-summary-bar`, `status-pill`, `admin-views`, `admin-hero`, `admin-nav` |
| `admin.integration.test.ts` (3 tests) | **PASS** | Task-256 (isolated test DB) |
| `admin-authorization.integration.test.ts` (7 tests) | **PASS** | Task-256 (isolated test DB) |
| `admin-adjustments.integration.test.ts` (3 tests) | **PASS** | Task-256 (isolated test DB) |
| `history-pagination.integration.test.ts` (1 test) | **PASS** | Task-256 (isolated test DB) |
| `auth-ui.test.tsx` (9 tests), `app-sidebar.test.tsx` (4 tests), `guard-failure.test.ts` (3 tests) | **PASS** | Task-256 |
| `admin-operations.integration.test.ts` (7 tests) | **PASS** | Task-279 (termasuk test pagination server-side baru) |
| `admin-shell-ui.test.tsx` (6 tests), `admin-routes.test.ts` (5 tests) | **PASS** | Task-279 |
| `admin-ui.test.tsx` (5 tests) | **PASS** | Task-286 (rerun setelah merapikan assert tabel Users) |
| Automated screenshot Browser QA | **NOT VERIFIED** | Dilarang oleh aturan fase UI-32; harus ditinjau manual oleh pemilik |
| Repo-wide `bun run lint` | **NOT VERIFIED** | Tidak dijalankan penuh karena error pre-existing di `.agents/skills` & `use-typewriter.ts` (sesuai baseline FIX-11) |
| Live Midtrans sandbox / Google OAuth | **NOT VERIFIED** | Di luar scope fase desain ulang UI ini |

## 28. Pending manual visual acceptance checklist

Pemilik perlu memeriksa secara langsung di aplikasi yang berjalan:

- **Admin shell:** tidak ada public navbar/footer, tidak ada garis ungu/transparan di bawah halaman (baik saat halaman dimuat maupun setelah menekan skip link), sidebar khusus admin terpisah dari workspace, header 56px rapi, active state akurat, inset kiri/kanan sidebar 12px seimbang, ikon rail 64px sejajar tengah, tidak ada horizontal document overflow.
- **Overview:** metrics strip 4 kolom menyatu, nilai aktual, tanpa analitik palsu, keseimbangan panel Breakdown & Payment review, jarak antar bagian 32px, empty state recent activity ringkas.
- **Users:** filter toolbar horizontal, tabel rapi, identitas terbaca (avatar + nama + email), plan teks netral tanpa badge hijau, dropdown row action `Manage credits`, pagination bekerja.
- **Manage Credits:** shell admin sama, header identitas rapi, summary panel & meter dua segmen terbaca, form horizontal rapi, dialog konfirmasi muncul sebelum mutasi, credit ledger & payment orders terpaginasi, tidak ada aksi tidak relevan.
- **Payments:** filter toolbar horizontal, empty state ilustrasi struk di dalam tabel dengan header terlihat, dialog detail & reconciliation berfungsi tanpa `Mark as paid`.
- **Extraction jobs:** filter toolbar horizontal, kontrol popover `Info` menggantikan banner permanen, label mode (`HTML`, `DESIGN.md`, `Images`, `Crawl`) & ikon konsisten, status completed netral & failed semantik merah, owner & failure code terbaca, dialog detail read-only tanpa akses artifact privat.
- **Responsif & edge cases:** desktop (≥1280px), tablet (768–1023px drawer), mobile (<640px), sidebar expanded/collapsed (reload persistence & `Cmd/Ctrl+B`), email panjang, URL panjang, dataset kosong, hasil filter kosong, dan dataset >10 baris.

## 29. Remaining limitations

- Visual acceptance browser manual dan verifikasi live Midtrans/Google OAuth belum dilakukan.
- Offset pagination dapat bergeser bila baris baru disisipkan di antara permintaan halaman (konsisten dengan perilaku `billing/pagination.ts` di UI-31).
- Tidak mengubah workspace sidebar/account dropdown (UI-33) maupun Billing/Pricing user biasa (UI-34).
- Peringatan ringan `<search>` di jsdom muncul saat test unit dijalankan karena dukungan jsdom; tidak memengaruhi browser modern.
- Warning pre-existing build `/images/agents/provider-bottom-glow.svg` tidak diubah karena di luar scope.

## 30. Commit hashes

- `983ec5a` — `feat(admin): add server-side pagination and avatar helper`
- `b9a2399` — `feat(sidebar): support configurable collapsed rail width`
- `063eedd` — `feat(admin): redesign shell, views, and shared table primitives`
- `0a9e1db` — `test(admin): cover dedicated shell, dialogs, and server pagination`
- Commit laporan ini: `docs(ui-32): record admin console redesign report` (lihat `git log -1` saat handoff).
- **Status remote:** tidak di-push (`main` berada di depan `origin/main` sesuai instruksi §28 `docs/prompts/p2.md`: *"Do not automatically push."*). Perubahan `docs/prompts/p2.md` milik user tetap tidak di-commit.

## 31. Overall implementation status

- **Implementasi UI-32:** **COMPLETE**
- **Verifikasi teknis (typecheck, lint terarah, test admin/auth/billing/sidebar, build, audit keamanan statis):** **PASS**
- **Acceptance visual manual di browser:** **PENDING / NOT VERIFIED**
- **Lanjut ke UI-33?** Tidak dilakukan otomatis sesuai batasan scope §22 & §28.
