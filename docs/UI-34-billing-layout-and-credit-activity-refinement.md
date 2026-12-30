# UI-34 — Billing Layout & Credit Activity Refinement

Tanggal: 2026-12-30.

**Implementation status:** **COMPLETE** (layout Billing dua kolom berbasis `@container`, presentasi entitlement/interval jujur, proyeksi aktivitas kredit logis berbasis `credit_operation_id`, detail transaksi expandable, server-side pagination + filter kategori, redesign Payment History, test unit/UI/integrasi PostgreSQL, typecheck, Biome terarah, production build, secret scan).
**Manual visual acceptance:** **PENDING / NOT VERIFIED** (automated screenshot Browser QA sengaja tidak dijalankan sesuai instruksi fase UI-34; pemilik perlu memeriksa aplikasi yang berjalan).

---

## 1. Initial repository baseline

- Branch: `main`, HEAD awal `c4ec069` (`docs(ui-33): record sidebar and account menu refinement report`), sinkron dengan `origin/main` (`https://github.com/ghazyAlghifari508/crawlsel.git`).
- Perubahan user-owned yang sudah ada: `M docs/prompts/p2.md`, `M docs/prompts/p3.md`, `M docs/prompts/p4.md` — seluruhnya dipertahankan utuh dan tidak di-stage maupun di-commit.
- Toolchain terpasang (`package.json` & runtime lokal): React `19.3.1`, `@tanstack/react-router` `1.171.0`, `@tanstack/react-start` `1.170.1`, `drizzle-orm` `0.45.4`, PostgreSQL `17.10`, `zod` `4.6.7`, `lucide-react` `1.96.0`, `@phosphor-icons/react` `2.1.10`, `tailwindcss` `4.3.5`, `typescript` `7.1.2`, `vite` `8.4.4`, `vitest` `5.1.2`, `@biomejs/biome` `2.6.11`. Tidak ada dependency baru.

## 2. Relevant previous implementation context

- **P09 (`docs/P09-monetization-billing-admin.md`):** menetapkan katalog bulanan (`Free` 50 / `Pro` 1.000 / `Max` 3.000 kredit), `billing_periods`, `credit_operations`, `credit_ledger_entries`, `payment_orders`, `payment_events`, dan alur checkout Midtrans Snap.
- **UI-15 / UI-16:** laporan mandiri tidak ditemukan di `docs/`; diinspeksi melalui riwayat source UI-31 dan file aktif (`pricing-preview.ts`, `pricing-plan-column.tsx`, `pricing-section.tsx`). Tidak diubah.
- **UI-26 (`docs/UI-26-workspace-layout-foundation.md`):** menyediakan `AppShell`, `.app-content`, dan `.workspace-page`.
- **UI-29 (`docs/UI-29-interface-polish-and-information-hierarchy.md`):** menstandarkan copy netral, ikon mode, dan aksi destruktif.
- **UI-31 (`docs/UI-31-settings-billing-and-pricing-refinement.md`):** memisahkan `/settings` (`_app.settings.tsx`) dan `/billing` (`_app.billing.tsx`), mempertahankan `/account` kompatibilitas, serta memperkenalkan `readCreditActivityPage` & `readPaymentHistoryPage`.
- **FIX-11 (`docs/FIX-11-admin-authorization-and-security-audit.md`):** menetapkan allowlist `ADMIN_EMAILS` exact match + `emailVerified = true` dan guard `adminOnly`. Tidak diubah.
- **UI-32 (`docs/UI-32-admin-console-redesign.md`):** shell admin khusus dengan tabel kredit raw berbasis `readCreditActivityPage`. Tidak diubah.
- **UI-33 (`docs/UI-33-sidebar-and-account-menu-refinement.md`):** sidebar `248px` expanded / `64px` collapsed dan dropdown akun tanpa `History`. Tidak diubah.

## 3. Existing Billing architecture

Alur data aktual terverifikasi dari source:

```text
Authenticated user (session cookie via Better Auth)
→ _app.tsx (beforeLoad guard; loader loadWorkspaceBillingSnapshot, loadRecentExtractions, loadAdminAccess)
→ _app.billing.tsx (validateSearch order; loader loadAccountBillingData)
  → getRequestSession() (server-derived userId)
  → readBillingAccountSummary(db, session.id) [billing_periods + active scrapes count + pending payment_orders]
  → readCreditActivityProjectionPage(db, session.id, { page: 1, pageSize: 10, filter: "all" }) [BARU di UI-34]
  → readPaymentHistoryPage(db, session.id, { page: 1, pageSize: 10 })
  → readOwnedPaymentOrder(db, session.id, orderId) (jika order return / pending checkout ada)
→ BillingView
  ├── Current plan panel + Credit usage panel
  ├── CreditActivity (expandable details + server filter + server pagination via loadCreditActivityPage)
  └── PaymentHistory (server pagination via loadPaymentHistoryPage + sync/resume pending order)
```

Sidebar (`AppSidebar` → `SidebarPlan`) tetap memakai `loadWorkspaceBillingSnapshot` yang memanggil `readBillingAccountSummary` dan `effectiveCreditAllocation` yang sama.

## 4. Existing entitlement architecture

- `src/features/billing/catalog.ts` hanya memiliki satu interval: `billingInterval: "monthly"`.
- `src/db/schema/billing.ts` (`billing_periods`) **tidak memiliki kolom `billing_interval`**.
- `allocatedCredits`, `creditsAdjusted`, `creditsUsed`, `creditsReserved` disimpan per periode dengan constraint SQL `billing_periods_balances_check`: `credits_used >= 0 AND credits_reserved >= 0 AND (allocated_credits + credits_adjusted - credits_used - credits_reserved) >= 0`.
- `paymentOrderId` bersifat nullable (`null` untuk Free period dan manual/custom grants yang tidak berasal dari `payment_orders`).
- `subscriptions.ts` hanya membuat periode berdurasi 1 bulan kalender UTC (`addCalendarMonthsUtc(..., 1)` dengan anchor day terjaga). Tidak ada auto-charge / auto-renewal.

## 5. Existing credit ledger architecture

- `credit_operations` menyimpan siklus kredit satu ekstraksi (`id`, `userId`, `billingPeriodId`, `scrapeId` nullable `ON DELETE SET NULL`, `scrapeReference`, `mode`, `status: reserved|settled|released`, `reservedCredits`, `settledCredits`, `measuredUnits`, `settlementReason`, `reservedAt`, `settledAt`, `releasedAt`).
- `credit_ledger_entries` menyimpan event akuntansi immutable (`id`, `operationKey` unique, `userId`, `billingPeriodId`, `creditOperationId` nullable FK ke `credit_operations.id` `ON DELETE SET NULL`, `paymentOrderId` nullable, `adminAuditId` nullable, `entryType: allocation|reservation|consumption|release|admin_adjustment`, `amount`, `availableDelta`, `reservedDelta`, `consumedDelta`, `reason`, `createdAt`).
- Tidak ada `entryType: "expiration"` di schema saat ini; kredit yang tidak terpakai kedaluwarsa secara implisit saat periode berubah ke `expired`.
- Indeks existing: `credit_ledger_entries_op_key_unique(operation_key)`, `credit_ledger_entries_user_created_idx(user_id, created_at)`, `credit_ledger_entries_period_idx(billing_period_id, created_at)`. Tidak ada migrasi yang ditambahkan.

## 6. Confirmed visual layout problems

Audit langsung `src/features/billing/components/billing-view.tsx`, `credit-activity.tsx`, `payment-history.tsx`, dan `src/styles/account.css` sebelum UI-34 mengonfirmasi:

- Seluruh empat section (`Current plan`, `Credits and usage`, `Credit activity`, `Payment history`) ditumpuk satu kolom vertikal di dalam `.account-sections`.
- `.account-page.workspace-page` membatasi lebar Billing ke `max-width: 900px` (diwarisi dari halaman form Settings).
- `Current plan` dan `Credits and usage` dipisahkan oleh divider vertikal dengan informasi berulang dan tidak memanfaatkan lebar desktop.
- `billing-view.tsx` selalu mencetak `"Monthly subscription · manual renewal"` untuk semua plan selain Free, tanpa memeriksa `paymentOrderId` maupun durasi periode.
- Tabel `Credit activity` merender setiap baris raw `credit_ledger_entries` secara terpisah (`reservation`, `consumption`, `release`) dengan istilah akuntansi mentah (`credits reserved`, `used from reservation`, `unused credits returned`) dan memaginasi baris raw.
- `payment-history.tsx` baris 154 memiliki typo pemisah `?` alih-alih `·` pada banner `Pending payment`.
- `billing-pagination.tsx` memakai tombol teks besar `"Previous"`/`"Next"` tanpa ringkasan satuan logis (`activities`/`payments`).

## 7. Root cause of cramped page composition

1. `BillingView` memakai ulang kelas layout Settings (`.account-page`, `.account-sections`, `.settings-section`, `.settings-list`) sehingga mewarisi `max-width: 900px`, pemisah horizontal per baris (`border-bottom`/`border-top`), dan komposisi tumpuk vertikal satu kolom.
2. Tidak ada container grid dua kolom untuk pasangan panel `Current plan` dan `Credit usage`, serta tidak ada `@container` query yang membaca lebar konten aktual di sebelah sidebar (`248px` expanded / `64px` collapsed).
3. Tidak ada stylesheet khusus Billing (`.billing-console`), sehingga mengubah `account.css` berisiko memengaruhi halaman Settings yang di luar scope.

## 8. Upstream source research

Seluruh referensi berikut diinspeksi langsung dari source/dokumen resmi pada commit SHA terpin (bukan hanya README):

| Sumber | Commit / versi yang diperiksa | File / bagian yang diperiksa | Pola yang diadaptasi | Kompatibilitas & lisensi |
| --- | --- | --- | --- | --- |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | `00d00f6a6c64c5854dcfa5be1351d9f00c57383c` | `apps/v4/registry/bases/radix/ui/{table,progress,collapsible,pagination}.tsx`, `apps/v4/app/(app)/examples/tasks/components/data-table-pagination.tsx`, `apps/v4/content/docs/components/radix/data-table.mdx` ([docs](https://ui.shadcn.com/docs/components/data-table)) | Struktur semantik `<table>`, progress bar bounded dengan indicator terpisah, disclosure control `aria-expanded` / `aria-controls`, pagination `nav` + `aria-current="page"` + ellipsis, serta pola `DataTablePagination`. Tidak mengimpor tema default shadcn atau Radix baru. | Pola saja; React 19 & Tailwind v4. MIT. |
| [TanStack Table](https://github.com/TanStack/table) | `fd32d8eaf8140fc2c1eba45fa923d50c171a0cf4` | `examples/react/expanding/src/main.tsx`, `docs/framework/react/guide/pagination.md`, `docs/framework/react/guide/column-filtering.md` | Pola server-side pagination (`manualPagination`, `rowCount`/`pageCount`), manual server-side filtering (`manualFiltering`), row identity stabil (`id`), pemisahan expansion state dari dataset, dan controlled page/filter state. Tidak menginstal `@tanstack/react-table` karena tabel expandable sederhana sudah terpenuhi tanpa dependency baru. | Pola saja; zero dependency baru. MIT. |
| [Drizzle ORM](https://github.com/drizzle-team/drizzle-orm) | `3bcb6a27ec1f4f1602aeeb0af2f5aec61010d72d` (terpasang `0.45.4`) | `drizzle-orm/src/pg-core/query-builders/select.ts`, `pg-core/session.ts` | `leftJoin`, `inArray`, `or`, `orderBy`, `limit`/`offset`, serta `db.transaction(..., { isolationLevel: "repeatable read", accessMode: "read only" })` untuk konsistensi count + keys + detail rows dalam satu snapshot. | Kompatibel penuh dengan `0.45.4`. Apache-2.0. |
| [PostgreSQL 17 Documentation](https://www.postgresql.org/docs/17/) | Lokal `PostgreSQL 17.10` | [queries-with.html](https://www.postgresql.org/docs/17/queries-with.html), [queries-order.html](https://www.postgresql.org/docs/17/queries-order.html), [queries-limit.html](https://www.postgresql.org/docs/17/queries-limit.html), [functions-aggregate.html](https://www.postgresql.org/docs/17/functions-aggregate.html), [transaction-iso.html](https://www.postgresql.org/docs/17/transaction-iso.html) | Agregasi berbasis `activity_key` dilakukan di CTE sebelum `COUNT(*)` dan `LIMIT`/`OFFSET` dengan secondary key `activity_key DESC` di dalam transaksi `REPEATABLE READ READ ONLY`. | Terverifikasi pada PostgreSQL `17.10` lokal. |

Tidak ada kode upstream yang disalin mentah dan tidak ada dependency baru.

## 9. New Billing layout architecture

Stylesheet baru terisolasi di bawah `.billing-console` (tidak menyentuh `account.css` maupun halaman Settings):

- `src/styles/billing-page.css` (321 baris) — container, `@container billing`, grid dua kolom `Current plan` + `Credit usage`, meter ungu, filter `<select>`.
- `src/styles/billing-tables.css` (293 baris) — `.billing-data-surface`, scroll lokal, baris 62px, alignment numerik kanan, state empty/loading/error.
- `src/styles/billing-activity-details.css` (113 baris) — panel `Transaction details` expandable di bawah baris.
- `src/styles/billing-pagination.css` (95 baris) — pager kompak `34px`.

Komposisi:

```text
BillingView (.billing-console.workspace-page, container-name: billing, max-width: 1120px)
├── Header: h1 "Billing"
└── Sections (gap: 40px)
    ├── Section "Your subscription" (gap: 16px)
    │   └── Grid (@container billing >= 700px: minmax(0, 0.95fr) minmax(0, 1.55fr), gap: 16px)
    │       ├── Current plan panel (min-height: 260px, padding: 24px, flex-col, footer pinned bottom)
    │       └── Credit usage panel (min-height: 260px, padding: 24px, flex-col, limits pinned bottom)
    ├── CreditActivity (header + compact filter select + expandable table + BillingPagination)
    └── PaymentHistory (header + compact table + 160px empty state + BillingPagination)
```

## 10. Actual implemented visual dimensions (source-derived)

Seluruh angka berikut diturunkan dari CSS aktual di repository (pengukuran pixel di browser masih **NOT VERIFIED**):

| Elemen | Target UI-34 | Implementasi aktual (source-derived) |
| --- | --- | --- |
| Max content width | `1120px` | `max-width: 1120px` (terpusat di dalam `.app-content`) |
| Desktop horizontal padding | `32–40px` | `32px` dari `.app-main` (`>=1024px`); `24px` tablet; `16px` mobile |
| Top / bottom padding | `~32px` / `>=48px` | `32px` top (`.app-content`), `56px` bottom (`40px` `.app-content` + `16px` `.billing-console`) |
| Page heading | `30–32px`, `600` | `clamp(26px, 3vw, 32px)`, weight `600`, `line-height: 1.2`, tracking `-0.025em` |
| Section heading | `~18px`, `500–600` | `var(--text-subheading)` (`18px`), weight `500`, `line-height: 25.2px` |
| Header → first section gap | `~32px` | `margin-bottom: var(--spacing-32)` (`32px`) |
| Major section gap | `~40px` | `gap: var(--spacing-40)` (`40px`) |
| Section heading → content | `~16px` | `gap: var(--spacing-16)` (`16px`) |
| Subscription grid | `~38% / ~62%`, gap `16px` | `minmax(0, 0.95fr) minmax(0, 1.55fr)` (~38% / ~62%) saat `@container billing (min-width: 700px)`, gap `16px` |
| Panel min-height / padding / radius | `~260px` / `24px` / `10–12px` | `min-height: 260px` (`0` mobile), `padding: 24px` (`20px` mobile), `border-radius: 10px` (`--radius-cards`) |
| Current plan label / name | `13px` / `32–36px` `600` | `13px` / `clamp(32px, 3vw, 36px)` (`30px` mobile), weight `600` |
| Available credits / suffix | `36–40px` `600` / `16–18px` | `clamp(36px, 3.2vw, 40px)` (`32px` mobile), weight `600` / `17px` |
| Progress bar height | `~6px` | `6px`, fill `var(--color-accent)` |
| Limits values | `20–24px` | `22px`, weight `600`, `tabular-nums` |
| Table header / row height | `~44px` / `60–64px` | `44px` header / `62px` row, radius `8px`, cell pad `0 18px` / `10px 18px` (`14px` mobile) |
| Disclosure icon / pager button | `16px` / `32–36px` | `16px` `ChevronDown` dalam tombol `32×32px` / pager `34px` |
| Payment empty height | `140–180px` | `min-height: 160px` |

## 11. Current Plan panel implementation

- Label `Current plan` (`13px`), nama plan besar tanpa badge warna/emerald pill, teks sekunder `Access until <date> (UTC)` (untuk Free: `Credit period ends <date> (UTC)`).
- Catatan opsional `previousPaidPeriod`, `scheduledPeriod`, dan `pendingCheckoutOrderId` ditampilkan sebagai teks sekunder bersih tanpa nested card.
- Footer disejajarkan ke bagian bawah panel (`margin-top: auto`) dengan satu divider halus, daftar fakta (`Renewal` selalu jujur; `Billing: Monthly` hanya bila terbukti payment-backed 1 bulan kalender), dan tombol sekunder penuh lebar `Manage plan` (`Compare plans` untuk Free) menuju `/pricing` (tanpa loop `/billing -> /billing`).

## 12. Credit Usage panel implementation

- Label `Available credits`, angka besar `available` + sufiks `/ total` (`effectiveCreditAllocation`), progress bar ungu `6px` dengan `role="progressbar"`, `aria-valuemin={0}`, `aria-valuemax={total}`, `aria-valuenow={available}`, `aria-valuetext`.
- Guard progress bar: **hanya** dirender ketika `total > 0 && available <= total`. Untuk `total === 0` bar disembunyikan (menghindari pembagian nol dan denominator fiktif); untuk `available > total` bar disembunyikan dan catatan jujur `"Available balance exceeds the current base allocation."` ditampilkan.
- Baris split `X used` dan `Y reserved` selalu tampil terpisah dengan `tabular-nums`.
- Baris periode `Credit period: <start> – <end> (UTC) · Unused credits expire at period end.` mempertahankan syarat kedaluwarsa material, diikuti catatan `Includes ±N credit adjustments.` hanya bila `adjustedCredits !== 0`.
- `Concurrent jobs` (`activeJobsCount / concurrentJobsLimit`) dan `Pages per crawl` (`maxPagesPerCrawl`) berada di dalam panel yang sama di bawah satu divider (tanpa kartu tambahan).

## 13. Entitlement interval investigation

- Pencarian literal `36000` / `36,000` / `36_000` pada `src/`, `scripts/`, dan `migrations/` tidak menemukan konfigurasi plan tahunan atau kuota 36.000.
- Seluruh alur checkout/aktivasi (`PRICING_CATALOG`, `checkout.ts`, `subscriptions.ts`, `periods.ts`) hanya membuat periode 1 bulan kalender UTC (`addCalendarMonthsUtc(..., 1)`) dengan `Max = 3.000` kredit.
- Schema `billing_periods` tidak menyimpan kolom `billing_interval`.
- **Verifikasi read-only pada database lokal `DATABASE_URL` (`localhost`, non-PII, tanpa mutasi):**
  - Record aktif aktual: `plan: "max"`, `status: "active"`, `period_start: "2026-12-28T21:03:33.311Z"`, `period_end: "2027-12-28T21:03:33.311Z"`, `allocated_credits: 36000`, `credits_adjusted: 0`, `credits_used: 40`, `credits_reserved: 0`, `price_idr_snapshot: 129000`, **`has_payment_order: false`**.
  - Ringkasan `credit_ledger_entries`: `2` `allocation` (`sum: 36,050`, `with_order_id: 0`), `23` `reservation` (`sum: 100`, `with_op_id: 23`), `19` `consumption` (`sum: 88`, `with_op_id: 19`), `4` `release` (`sum: 12`, `with_op_id: 4`). Total **48 baris raw** terproyeksi bersih menjadi **`23 + 2 = 25` aktivitas logis** dengan konservasi eksak (`88 + 12 = 100`).
  - Jadi record tersebut **terbukti merupakan manual/non-payment-backed Max entitlement**, bukan langganan tahunan atau bulanan yang dibayar.
- `toBillingPeriodSummary` kini mengekspos flag aman `isPaymentBacked: row.paymentOrderId !== null`. Helper `describeSubscriptionMetadata` + `isSingleCalendarMonthPeriod` hanya menampilkan `Billing: Monthly` apabila `isPaymentBacked === true` **dan** rentang `periodStart`→`periodEnd` tepat 1 bulan kalender UTC (termasuk month-end anchor). Semua kasus lain (Free, manual grant, legacy, rentang custom 1 tahun) tidak menampilkan label `"Monthly subscription"` atau `"Yearly subscription"`.

## 14. Manual entitlement presentation

- Plan `Max` non-payment-backed (`isPaymentBacked: false`) berperiode 1 tahun ditampilkan secara netral:
  - `Current plan` → `Max`
  - `Access until Dec 28, 2027 (UTC)`
  - `Renewal` → `Manual` (tanpa label `"Monthly subscription"` maupun `"Yearly subscription"`).
- Alokasi `allocation` tanpa `paymentOrderId` pada plan non-free ditampilkan sebagai `Manual credit allocation` (`+36,000`), bukan pembayaran, dengan detail `"Manual grant — not associated with a payment order."`.
- Tidak ada entitlement atau saldo akun yang dimodifikasi.

## 15. Credit summary consistency

- Baik `AppSidebar` (`loadWorkspaceBillingSnapshot`) maupun `BillingView` (`loadAccountBillingData`) menggunakan `readBillingAccountSummary` dan `effectiveCreditAllocation` yang sama dari `src/features/billing/credit-balance.ts`.
- Sidebar `UI-33` tidak diubah.
- Sinkronisasi pembayaran yang terverifikasi tetap memanggil `router.invalidate()` sehingga snapshot sidebar dan Billing diperbarui bersamaan tanpa polling baru.

## 16. Ledger correlation investigation

Audit `src/db/schema/billing.ts` dan `src/features/billing/services/ledger.ts` mengonfirmasi adanya relasi foreign key otoritatif yang **sudah ada**:

- `credit_ledger_entries.credit_operation_id` → `credit_operations.id` (`ON DELETE SET NULL`).
- Setiap reservasi (`reserve:${op.id}`), konsumsi (`consume:${op.id}`), dan pelepasan sisa (`release:${op.id}`) menulis `creditOperationId: operation.id`.
- Ketika ekstraksi dihapus (`scrapes` row), `credit_operations.scrape_id` di-set `NULL`, tetapi `credit_operations.id`, `scrape_reference`, dan `mode` tetap utuh — korelasi akuntansi tetap terjaga.
- Entri tanpa `credit_operation_id` (`allocation`, `admin_adjustment`, atau record historis yang FK-nya `NULL`) tidak memiliki korelasi operasi ekstraksi dan **tidak pernah** digabung secara heuristik.

## 17. Logical activity projection architecture

- File murni: `src/features/billing/services/activity-projection.ts` (`projectCreditActivities`).
- File query DB: `src/features/billing/services/activity-queries.ts` (`readCreditActivityProjectionPage`).
- Seluruh ledger historis dan tabel `credit_operations` tetap read-only dan tidak berubah.
- `CreditActivityItem` membedakan secara tegas: `correlated`, `kind` (`extraction | allocation | adjustment`), `state` (`pending | settled | partially_returned | returned | allocated | adjusted | legacy_consumed | legacy_released`), `reservedCredits`, `consumedCredits`, `returnedCredits`, `openReservedCredits`, `netAvailableDelta`, `finalCreditCost`, `returnedToClosedPeriod`, serta daftar kronologis `entries`.

## 18. Supported correlation identifiers

- **Satu-satunya** identifier korelasi yang dipakai: pasangan `credit_ledger_entries.credit_operation_id IS NOT NULL` + `credit_operations.id` yang terverifikasi `credit_operations.user_id = $userId` → kunci stabil `op:<creditOperationId>`.
- Heuristik yang **dilarang dan tidak digunakan**: pencocokan domain, mode, timestamp berdekatan, nominal kredit sama, kesamaan teks reason, atau posisi baris bersebelahan.

## 19. Legacy uncorrelated event handling

- Setiap baris dengan `credit_operation_id IS NULL` atau tanpa baris `credit_operations` owner-scoped diberi kunci unik `entry:<ledgerEntryId>` dan diproyeksikan sendiri-sendiri.
- `consumption` legacy ditampilkan sebagai `Credit consumption` / `Legacy record` dengan catatan `Legacy entry`.
- `release` legacy ditampilkan sebagai `Credits returned` / `+N` (`Returned`), tanpa mengarang biaya final `0`.
- `reservation` legacy ditampilkan sebagai `N reserved` (`Pending`).

## 20. Accounting projection examples (terverifikasi PostgreSQL)

| Skenario | Event ledger asli | Korelasi | Proyeksi logis | Kolom Credits | Final cost | Hasil verifikasi |
| --- | --- | --- | --- | --- | ---: | --- |
| A. Completed HTML (2 job identik domain/timestamp sama) | 2 reserved (`-2`), 2 consumed (`avail 0, used +2`) × 2 op | `op:<opHtmlA>`, `op:<opHtmlB>` | 2 aktivitas terpisah | `−2` dan `−2` (bukan `−4`) | `2` masing-masing | PASS (PostgreSQL) |
| B. Completed Images | 3 reserved, 3 consumed | `op:<opImg>` | 1 aktivitas `Image extraction` | `−3` | `3` | PASS (PostgreSQL) |
| C. Partially consumed crawl (reservasi melewati batas halaman raw) | 50 reserved (20 Des), 32 consumed + 18 released (29 Des) | `op:<opPartial>` | 1 aktivitas `Website crawl` (3 entries) | `−32` | `32` | PASS (PostgreSQL) |
| D. Fully returned reservation (closed period) | 5 reserved, 5 released (`closed billing period`) | `op:<opReleased>` | 1 aktivitas `returned` (`returnedToClosedPeriod: true`) | `0` + `Returned (closed period)` | `0` | PASS (PostgreSQL) |
| E. Pending extraction | 50 reserved, belum settle | `op:<opPending>` | 1 aktivitas `pending` | `50 reserved` | `null` (`Pending settlement`) | PASS (PostgreSQL) |
| F. Manual Max allocation | `allocation` +36.000 (`paymentOrderId: null`, Max) | `entry:<id>` | `Manual credit allocation`, `billingPeriodPaymentBacked: false` | `+36,000` | `null` | PASS (unit + display) |
| G. Legacy uncorrelated (domain/waktu/nominal/reason identik) | 1 `consumption` + 1 `reservation` tanpa `creditOperationId` | `entry:<id1>`, `entry:<id2>` | 2 aktivitas terpisah (tidak pernah digabung) | `−2` (`Legacy entry`) dan `2 reserved` | `2` / `null` | PASS (PostgreSQL) |

## 21. Expandable transaction details

- `src/features/billing/components/credit-activity-details.tsx` dirender di `<tr className="billing-activity-detail-row"><td colSpan={4}>` tepat di bawah baris induk tanpa nested card.
- Menampilkan `Transaction details`, status, rincian `Reserved credits`, `Consumed credits`, `Returned credits`, divider, `Final credit cost`, catatan khusus (closed period / manual grant / legacy), `Extraction ID` (`scrapeReference`), serta daftar kronologis event akuntansi (UTC).
- Tombol chevron `16px` memiliki `aria-expanded`, `aria-controls`, `aria-label`, dan transisi rotasi yang menghormati `prefers-reduced-motion`. Membuka detail tidak pernah memicu mutasi kredit, job, atau pembayaran.

## 22. Server-side pagination implementation

- Berlangsung di dalam satu transaksi PostgreSQL `isolationLevel: "repeatable read", accessMode: "read only"`:
  1. CTE `base` → `grouped` (by `activity_key`) → `filtered`.
  2. `SELECT COUNT(*)::int AS total FROM filtered` (menghitung **aktivitas logis**, bukan baris ledger mentah).
  3. `SELECT activity_key, activity_kind, occurred_at FROM filtered ORDER BY occurred_at DESC, activity_key DESC LIMIT $pageSize OFFSET $offset`.
  4. Query detail Drizzle `inArray` terbatas pada `opIds` / `entryIds` halaman aktif (default 10, maksimum 50), seluruh join owner-scoped.
- Terbukti di `activity-projection.integration.test.ts`: 16 baris raw ledger menghasilkan 10 aktivitas logis; pagination `pageSize: 4` menghasilkan halaman 4, 4, 2 tanpa duplikasi dan tanpa memecah `opPartial` (yang reservasinya bertanggal 9 hari lebih lama).
- `BillingPagination` menampilkan `1–10 of N activities` (atau `payments`), ikon `‹` / `›`, ellipsis halaman, `aria-current="page"`, dan state disabled saat pending.

## 23. Activity filtering implementation

- Filter kategori diimplementasikan penuh di server (`creditActivityFilterSchema`: `all | extractions | allocations | adjustments`) melalui `<select>` native kompak bergaya Billing (`All activity`, `Extractions`, `Credit allocations`, `Credit adjustments`).
- Perubahan filter mereset `page` ke `1`, menutup detail yang sedang terbuka, memperbarui total logis di SQL, dan menampilkan empty state terpisah `"No matching activity"` dengan tombol `"Clear filter"`.
- Filter tanggal/pencarian tidak ditambahkan karena tidak diperlukan oleh scope.

## 24. Payment History redesign

- Menggunakan `.billing-data-surface` yang sama dengan jarak section `40px`.
- Kolom default: `Date (UTC)`, `Plan`, `Amount` (rata kanan, `tabular-nums`, `formatIdr`), `Status`; kolom `Actions` hanya tampil ketika ada order `pending` / `canReopen` pada halaman aktif.
- Empty state kompak (`min-height: 160px`) dengan header tabel tetap terlihat, ikon netral `Receipt` dalam bingkai `36×36px`, judul `No payments yet`, deskripsi `Your payment history will appear here.`, tanpa CTA pembelian atau resi fiktif.
- Typo `?` pada banner `Pending payment` diperbaiki menjadi `·`. Alur `Resume checkout`, `Check status`, dan auto-sync `returnedOrderId` dipertahankan utuh.

## 25. Empty, loading, and error states

- `CreditActivity`: header tabel dan kontrol filter tetap terlihat pada empty pertama (`No credit activity yet` / `Your credit usage and allocations will appear here.`), filtered empty (`No matching activity` + `Clear filter`), loading skeleton (5 baris saat retry dari error, dimming `opacity: 0.65` + `aria-busy` saat berpindah halaman), dan error (`role="alert"` + `Retry`, tanpa stack trace/DB error dan tanpa empty palsu).
- `PaymentHistory`: empty kompak `160px`, error `role="alert"` + `Retry`, state pending terisolasi per section.

## 26. Responsive behavior

- Menggunakan `@container billing (min-width: 700px)` sehingga keputusan 2 kolom vs 1 kolom didasarkan pada **lebar konten aktual** di sebelah sidebar (tetap 2 kolom di desktop biasa termasuk 1024px dengan sidebar expanded `712px >= 700px`, dan stack rapi di tablet sempit/mobile).
- Mobile (`<640px`): padding panel `20px`, tipografi diskalakan (`clamp`), scroll horizontal lokal di `.billing-data-scroll`, pager bertumpuk vertikal rapi tanpa overflow level dokumen.

## 27. Accessibility

- Hierarki heading semantik (`h1` Billing → `h2` section → `h3` Transaction details).
- `<caption>` visually hidden, `<th scope="col">`, `<time dateTime={...}>` dengan tooltip UTC lengkap, progress bar ARIA lengkap, `aria-expanded` / `aria-controls` pada setiap disclosure control, `aria-label` eksplisit pada filter dan pagination, `aria-current="page"`, `role="alert"` pada error, `role="status"` pada ringkasan pagination, indikator fokus `:focus-visible` netral, dan `prefers-reduced-motion: reduce`.
- Status kredit tidak dikomunikasikan melalui warna saja.

## 28. Account-scoped authorization

- `loadAccountBillingData`, `loadCreditActivityPage`, dan `loadPaymentHistoryPage` mengambil `userId` eksklusif dari `getRequestSession()`.
- Setiap `WHERE` dan `LEFT JOIN` di `readCreditActivityProjectionPage` (`credit_ledger_entries`, `credit_operations`, `scrapes`, `billing_periods`) di-scope eksplisit ke `userId` sesi.
- `activity-projection.integration.test.ts` memverifikasi user lain hanya melihat aktivitas miliknya sendiri.
- Tidak ada perubahan pada boundary `FIX-04`, `FIX-11`, Midtrans webhook, maupun CSRF.

## 29. Accounting integrity preservation

- Tidak ada perubahan pada `src/features/billing/services/ledger.ts`, `subscriptions.ts`, `admin-adjustments.ts`, katalog harga, maupun `src/features/payments/`.
- Tidak ada perubahan saldo, penghapusan histori, atau mutasi DB di luar fixture test terisolasi.
- Proyeksi berjalan strictly dalam transaksi `READ ONLY`.

## 30. Administrative ledger preservation

- `src/features/billing/services/ledger-queries.ts` (`listUserCreditLedger` & `readCreditActivityPage`), `src/features/admin/services/queries.ts`, `src/features/admin/services/server-fn.ts`, dan seluruh UI Admin Console tidak diubah.
- `activity-projection.integration.test.ts` mengonfirmasi `readCreditActivityPage` tetap mengembalikan seluruh **16 baris raw ledger** sementara proyeksi user mengembalikan **10 aktivitas logis**.

## 31. Modified and created files

**Baru:**
- `src/features/billing/services/activity-projection.ts` (249 baris)
- `src/features/billing/services/activity-queries.ts` (191 baris)
- `src/features/billing/services/activity-projection.integration.test.ts` (370 baris)
- `src/features/billing/components/credit-activity-details.tsx` (129 baris)
- `src/features/billing/components/billing-display.test.ts` (246 baris)
- `src/styles/billing-page.css` (321 baris)
- `src/styles/billing-tables.css` (293 baris)
- `src/styles/billing-activity-details.css` (113 baris)
- `src/styles/billing-pagination.css` (95 baris)
- `docs/UI-34-billing-layout-and-credit-activity-refinement.md` (laporan ini)

**Diubah:**
- `src/features/billing/types.ts` (198 baris) — `isPaymentBacked?`, `CreditActivity*`, `AccountBillingData.activity`
- `src/features/billing/pagination.ts` (51 baris) — `CREDIT_ACTIVITY_FILTERS`, `creditActivityPageRequestSchema`
- `src/features/billing/services/periods.ts` (386 baris) — `isPaymentBacked: row.paymentOrderId !== null`
- `src/features/billing/services/server-fn.ts` (114 baris) — wiring `readCreditActivityProjectionPage`
- `src/features/billing/components/billing-display.ts` (243 baris) — `isSingleCalendarMonthPeriod`, `describeSubscriptionMetadata`, `formatSignedCredits`, `describeCreditActivityItem`
- `src/features/billing/components/use-billing-page.ts` (52 baris) — generic cast-free `buildRequest`
- `src/features/billing/components/billing-pagination.tsx` (95 baris) — pager ikon + ellipsis + label satuan
- `src/features/billing/components/credit-activity.tsx` (292 baris) — filter + expandable rows + empty/skeleton/error
- `src/features/billing/components/payment-history.tsx` (300 baris) — tabel kompak, empty `160px`, fix typo `·`
- `src/features/billing/components/billing-view.tsx` (173 baris) — layout dua kolom subscription + usage
- `src/features/billing/components/account-billing.test.tsx` (378 baris) — test RTL BillingView
- `src/styles/globals.css` (261 baris) — import 4 stylesheet Billing baru

Seluruh 21 file source/test/style berada di bawah batas keras 400 baris (`51`–`386` baris) dan bebas shortcut `as any` / `@ts-ignore`.

## 32. Technical verification results

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| `bun run typecheck` | **PASS** | Exit `0` (awal dan akhir pasca-split) |
| `bunx --no-install biome check` (seluruh 21 file baru/diubah) | **PASS** | Exit `0` (0 error, 0 warning pasca-format) |
| `bun run build` | **PASS** | Exit `0` (client `3.54s` / SSR `1.92s` dan rebuild final `1.70s`; warning pre-existing `/images/agents/provider-bottom-glow.svg` tidak berubah) |
| Verifikasi CSS terkompilasi (`dist/client/assets/globals-*.css`) | **PASS** | `@container billing (width>=700px){.billing-subscription-grid{grid-template-columns:minmax(0,.95fr) minmax(0,1.55fr)}}`, `.billing-console`, `.billing-usage-panel__meter`, `.billing-detail-panel`, `.billing-pager` ter-emit |
| Vitest batch 1 (9 file: `admin.integration`, `payments.integration`, `account-billing`, `activity-projection.integration`, `periods-ledger.integration`, `subscriptions.integration`, `admin-ui`, `app-sidebar`, `history-pagination.integration`) | **PASS** | 9 passed (9), **32 tests passed** (`46.70s`, PostgreSQL 17.10 terisolasi) |
| Vitest batch 2 (6 file: `admin-authorization.integration`, `auth-ui`, `pricing-workspace`, `account-billing`, `activity-projection.integration`, `catalog`) | **PASS** | 6 passed (6), **30 tests passed** (`38.22s`) |
| Vitest batch 3 pasca-split (2 file: `account-billing`, `billing-display`) | **PASS** | 2 passed (2), **7 tests passed** (`14.46s`) |
| Secret scan `rg -n -g '*.js'` pada `dist/client/assets` | **PASS** | Exit `1` (0 kecocokan secret maupun server query `readCreditActivityProjectionPage`) |
| `git diff --cached --check` | **PASS** | Bersih pada ketiga commit kode/test |
| Automated screenshot Browser QA | **NOT VERIFIED** | Sengaja tidak dijalankan sesuai aturan fase UI-34 |
| Live Midtrans / OAuth / data produksi | **NOT VERIFIED** | Di luar scope; tidak ada pembayaran atau mutasi data nyata |
| Repo-wide `bun run lint` | **NOT VERIFIED** | Tidak dijalankan karena error pre-existing di luar scope (`.agents/skills` & `use-typewriter.ts`, sesuai UI-31/32/33) |

*(Catatan: warning jsdom `scrollTo()` / `HTMLCanvasElement.getContext()` berasal dari lingkungan jsdom existing dan bukan kegagalan test.)*

## 33. Deviations from visual specifications

| Aspek | Spesifikasi UI-34 | Aktual | Alasan |
| --- | --- | --- | --- |
| Breakpoint grid 2 kolom | Media query atau container width | `@container billing (min-width: 700px)` | Mengukur lebar konten aktual di sebelah sidebar expanded/collapsed sesuai §23. |
| Label interval untuk paid 1-bulan | Tampilkan hanya bila otoritatif | Baris `Billing: Monthly` hanya saat `isPaymentBacked && isSingleCalendarMonthPeriod`; manual/custom dihilangkan | Mematuhi §5 dan menghindari klaim interval palsu pada record manual/1-tahun. |
| Kolom `Actions` di Payment History | Kondisional bila ada aksi | Ditampilkan hanya saat ada order `pending` atau `canReopen` di halaman | Menjaga empty state dan riwayat selesai tetap bersih 4 kolom (`Date`, `Plan`, `Amount`, `Status`). |
| Tombol `Manage plan` | Varian existing di bawah panel | `button-secondary` lebar penuh `38px` | Menjaga aksen ungu terfokus pada progress bar kredit dan mempertahankan ketenangan surface gelap Wonder.design. |
| Tipe transaksi `Credit expiration` | Sebut bila didukung schema | Tidak dibuat tipe sintetis baru | `CREDIT_LEDGER_ENTRY_TYPES` saat ini tidak mencatat baris ledger saat kredit kedaluwarsa. |

## 34. Pending manual visual acceptance

Pemilik perlu memeriksa aplikasi yang berjalan pada:
- **Desktop (expanded & collapsed sidebar, wide & narrow):** konten terpusat `max-width: 1120px`, `Current plan` dan `Credit usage` berdampingan ~38%/62% sama tinggi, jarak antar section ~40px, tidak ada nested card atau border berlebih.
- **Current plan:** nama plan menonjol tanpa badge emerald, label `Access until` & `Renewal` akurat, tidak ada label bulanan/tahunan palsu, `Manage plan` menuju `/pricing`.
- **Credit usage:** angka kredit utama menonjol, sufiks total jelas, progress bar ungu akurat (termasuk 0 kredit / 0 alokasi), `used`/`reserved` terbaca, `Concurrent jobs` dan `Pages per crawl` rapi di bawah satu divider.
- **Credit activity:** ekstraksi terkorelasi tampil 1 baris, tidak ada double-count, reservasi pending tampil `N reserved`, chevron details membuka/menutup mulus (termasuk keyboard), filter mengubah kategori dan reset ke halaman 1, pagination `1–10 of N activities`.
- **Payment history:** empty state kompak `160px`, order nyata dan tombol pending tetap berfungsi, manual grant tidak muncul sebagai pembayaran.
- **Responsive:** mobile (`<640px`) padding `20px`, stack 1 kolom, scroll lokal tabel, domain panjang & angka besar tidak menyebabkan overflow dokumen.

## 35. Remaining limitations

- **Schema `billing_periods`:** belum memiliki kolom `billing_interval` eksplisit; bila checkout tahunan disetujui di masa depan, kolom tersebut dan kebijakan kredit tahunan perlu ditambahkan secara resmi.
- **Schema `credit_ledger_entries`:** belum memiliki `entryType: "expiration"` dan belum memiliki indeks khusus pada `(user_id, credit_operation_id)` (opsional untuk skala sangat besar; tidak ditambahkan karena tidak ada migrasi pada fase ini).
- **Offset pagination:** penambahan aktivitas baru secara konkuren antar request dapat menggeser batas offset antar halaman (perilaku yang sama dengan UI-31).
- **Manual visual acceptance & live payment/OAuth:** tetap **NOT VERIFIED**.
- **Warning build pre-existing:** `/images/agents/provider-bottom-glow.svg` tidak diubah.

## 36. Commit hashes

- `27b191d` — `feat(billing): add logical credit activity projection and payment-backed flag`
- `1f9519f` — `feat(billing): redesign billing layout, expandable activity table, and payment history`
- `b999fd4` — `test(billing): cover logical activity projection, pagination, filtering, and billing UI`
- Commit laporan ini: `docs(ui-34): record billing layout and credit activity refinement report` (lihat `git log -1` saat handoff).
- **Addendum penutupan audit (`feebb6d`):**
  - Memperbaiki bug desync `filter` dan `expandedId` di `CreditActivity` saat `initial` berubah akibat `router.invalidate()`.
  - Memperjelas `aria-label` tombol disclosure menjadi `"Show/Hide details for <title>, <domain>"` bila tersedia.
  - Menghapus 75 baris dead CSS `.billing-*` lama dari `src/styles/account.css` (terverifikasi tidak muncul di bundle `globals-DCgGriuZ.css`; CSS Settings utuh).
  - Menjadikan `CREDIT_ACTIVITY_FILTERS` dan `creditActivityFilterSchema` module-private di `src/features/billing/pagination.ts` (bersih dari temuan `knip` baru).
  - Menambahkan `src/features/billing/components/billing-states.test.tsx` (3/3 PASS: Free, Pro payment-backed + `paid` order tanpa kolom `Actions`, legacy `available > total` tanpa progress bar, `No credit activity yet`, `Clear filter`, reset filter/collapse saat `router.invalidate()`, dan konsistensi `SidebarPlan` vs `BillingView`).
  - Menambahkan `src/features/billing/services/activity-projection-isolation.integration.test.ts` (1/1 PASS: guard defensif cross-tenant `credit_operation_id`).
  - Menjalankan **controlled SSR smoke test** pada `dist/server/server.js` dengan `DATABASE_URL_TEST` terisolasi (12/12 PASS: guest `307 /sign-in?next=%2Fbilling`, authenticated Max manual `200 private, no-store`, `35,960 / 36,000`, `40 used`, `0 reserved`, `Manual`, `Manual credit allocation`, tanpa `Monthly subscription` / `Yearly subscription`, `No payments yet`, `billing-subscription-grid`, dan ledger tetap `1 -> 1`).
  - Menjalankan `bun run knip` (exit 1 hanya dari temuan pre-existing di Knowns/landing/etc.; nol unused export baru dari UI-34).
- **Status remote:** **tidak di-push** (sesuai §35 `docs/prompts/p4.md`: *"Do not automatically push."*). Perubahan user-owned `docs/prompts/p2.md`, `p3.md`, `p4.md` tetap tidak di-commit.

## 37. Overall implementation status

- **Implementasi UI-34:** **COMPLETE**
- **Verifikasi teknis (typecheck, Biome terarah, unit/UI/PostgreSQL integration tests, production build, compiled CSS & secret scan):** **PASS**
- **Manual visual acceptance di browser:** **PENDING / NOT VERIFIED**
- **Lanjut ke QA-02?** Tidak dilakukan otomatis sesuai §28 & §35.
