# UI-31 — Settings, Billing & Pricing Refinement

Tanggal: 2026-12-30. Scope: `docs/prompts/p5.md`.

## 1. Baseline repository

- Branch `main`, HEAD awal `b5760b5` (`test(sitemap): verify zoom preservation across result tabs`), tracking `origin/main` (`https://github.com/ghazyAlghifari508/crawlsel.git`).
- `docs/prompts/p1.md` sampai `p5.md` sudah dimodifikasi pemilik sebelum pekerjaan dimulai. Seluruh perubahan itu dipertahankan dan dikecualikan dari staging.
- Runtime/dependensi terpasang dari `package.json` dan lockfile: Bun, React 19.3.1, TanStack Router 1.171.0, Start 1.170.1, Drizzle ORM 0.45.4, Better Auth 1.7.31, TypeScript 7.1.2, Vitest 5.1.2, Biome 2.6.11. Tidak ada TanStack Query atau Table pada dependency aplikasi. Tidak ada dependency baru.
- AGENTS.md, PROJECT.md, DESIGN.md dan brief lengkap dibaca. Aturan delivery khusus brief mengesampingkan push otomatis.

## 2. Konteks implementasi sebelumnya

| Referensi | Konteks yang diperiksa |
| --- | --- |
| `docs/P08-auth-account-history.md` | Better Auth, data profil owner-scoped, Google OAuth, sign-out dan history. |
| `docs/P09-monetization-billing-admin.md` | Kontrak katalog, periode bulanan berbasis anniversary UTC, allocation/settlement, Midtrans dan admin. |
| `docs/P10-product-hardening.md` | Verifikasi lokal dan keterbatasan interaktif OAuth/Snap/webhook. |
| UI-15 / UI-16 | Laporan mandiri tidak ditemukan dalam daftar `docs`; source dan commit `2f839af`, `951a515`, `6813378`, `9977e03`, `16355e8`, `e317e14` menunjukkan annual preview, unified panel, MicroSlats, FAQ dan footer aktif. |
| UI-19 | Laporan mandiri tidak ditemukan berdasarkan daftar docs/history yang diperiksa. Commit `5d2b187`, `acb1b7f`, `8ba3a66`, serta UI-26 menunjukkan jalur sidebar akun. |
| `docs/FIX-04-better-auth-protected-routes.md` | Auth guard `_app`, return path aman, pemeriksaan sesi di server. |
| `docs/UI-26-workspace-layout-foundation.md` | Workspace shell, sidebar Knowns, loading layout. |
| `docs/UI-29-interface-polish-and-information-hierarchy.md` | Metadata netral, informasi ringkas, konfirmasi destructive bersama. |
| `docs/UI-30-sitemap-canvas-and-edge-refinement.md` | Fase sebelumnya, batas 50 halaman dan canvas; di luar perubahan UI-31. |

## 3. Arsitektur route awal

| Route | Implementasi sebelum UI-31 |
| --- | --- |
| `/account` | `_app.account.tsx` menjalankan `loadAccountSummary` dan `loadAccountBillingData` secara paralel, lalu `AccountView` menggabungkan profil, session, plan, ledger, payment history dan shortcut admin. |
| `/account#billing`, `/account?order=...` | Menu/sidebar menuju anchor; callback checkout Midtrans dan pricing pending order menuju route yang sama. |
| `/pricing` | `_public.pricing.tsx` memakai `loadPricingPageData`, `PricingSection`, `UnifiedPricingPanel`, `PricingPlanColumn`, FAQ/footer. |
| `/api/payments/checkout` | Auth server, schema, idempotency, katalog/purchase eligibility dan Midtrans. |
| `/api/payments/orders/$orderId/sync`, `/api/payments/midtrans/webhook` | Verifikasi owner, status provider dan settlement; signature webhook dan idempotency. |
| `/admin`, `/admin/users`, `/admin/payments`, `/admin/jobs` | Layout admin menjalankan `loadAdminAccess`; query/mutation admin memakai `requireRequestAdmin`/`requireAdminUser`. |
| `/_app` | Workspace parent route `beforeLoad` menggunakan sesi Better Auth, loader snapshot credit dan history recent. |

## 4. Temuan awal terkonfirmasi

- `AccountBillingSection` mencampur empat metrik, status pill emerald `Plan active`, jadwal, pembayaran dan ledger dalam satu section Settings. Menu Billing hanya anchor, dan shortcut admin bergantung pada `billingData.isAdmin` di profil.
- `listUserCreditLedger` sudah melakukan `limit`, `offset`, `count`, dan secondary ordering `id`. Loader membatasi ke 25 baris dan membuang `total`. Seluruh history sebenarnya tidak tersedia lewat UI; jumlah record tampil tetap terlalu besar tanpa pagination. Payment history serupa mengambil 20 terbaru.
- Sidebar memakai `allocatedCredits` mentah, sedangkan Account Billing menghitung `allocatedCredits + adjustedCredits`. Dua kemungkinan denominator berbeda saat adjustment terjadi. Pricing katalog tetap bulanan.
- Tampilan current plan pada Pricing memakai label khusus di kepala kolom di samping CTA, dan annual preview menyatakan `billed yearly` meski belum bisa dibeli.

## 5–6. Riset source upstream dan pola yang digunakan

Actual source diperoleh dengan GitHub tree API, raw files pada SHA terpilih, dan partial clone sementara Cal.com di luar repository. Penghapusan direktori temporary tersebut ditolak oleh policy tool (`blocked by policy`) pada dua percobaan dengan target yang diverifikasi; clone masih berada di `%TEMP%/crawlsel-cal-research-7ebc51f5767443f38e5fa6d34e5e1078`. Tidak ada upstream code yang disalin, dependency/asset baru atau reference folder dalam workspace. SHA merupakan revision yang benar-benar diperiksa. Context7 juga memberikan dokumentasi Router 1.171.39 terdekat, Drizzle 0.45.4, Better Auth 1.7.15 terdekat; pemilihan API diverifikasi terhadap source/API yang sudah dipakai pada versi lokal.

| Repo & SHA | File/fungsi yang diperiksa | Observasi dan adaptasi | Lisensi/kompatibilitas |
| --- | --- | --- | --- |
| [Cal.com](https://github.com/calcom/cal.com) `f54cedca20f59de526c432f06d26e26ecd71b9ee` | `apps/web/app/(use-page-wrapper)/settings/(settings-layout)/SettingsLayoutAppDirClient.tsx`, `layout.tsx`, `my-account/profile/page.tsx`; `apps/web/modules/settings/my-account/profile-view.tsx` (`ProfileView`, `updateProfileMutation`); `packages/app-store/stripepayment/lib/services/user/UserBillingPortalService.ts` (`processBillingPortal`), `organization/OrganizationBillingPortalService.ts`, `factory/BillingPortalServiceFactory.ts` | Navigasi setting membedakan profil, admin dan billing berdasarkan permission; profil dipasok user dan mutation nyata. Service portal user mencari customer dan mengembalikan redirect; org service pada revision ini menolak permission dan mengembalikan null. Pencarian lengkap nama file tree upstream untuk billing/subscription setting tidak menemukan view billing terpisah; tidak diasumsikan ada. Adaptasi pemisahan tanggung jawab dan pilihan tindakan yang benar-benar didukung. | MIT root pada revision ini; pola saja, tidak menyalin portal Stripe/Next atau account mutation. |
| [Dub](https://github.com/dubinc/dub) `583cebf4b435774dbf3bcd74c8eecf489a479820` | `apps/web/app/app.dub.co/(dashboard)/account/settings/page.tsx` (`SettingsPage`), `[slug]/(ee)/settings/page.tsx` (`WorkspaceSettings`), `[slug]/(ee)/settings/billing/page.tsx` (`WorkspaceBilling`), `plan-usage.tsx` (`PlanUsage`), `apps/web/app/api/workspaces/[idOrSlug]/billing/invoices/route.ts` (`GET` via `withWorkspace`), `packages/ui/src/table/use-table-pagination.tsx` | Account preference terpisah dari workspace billing, usage menggunakan plan/cycle/limit, invoice query dibungkus scope workspace, table pagination memiliki state sendiri. Adaptasi hierarchy dan scope owner, bukan invoice/Stripe/SWR. | `LICENSE.md`: AGPLv3 dengan pengecualian enterprise/third-party. Tidak mengambil source atau UI proprietary. |
| [OpenPanel](https://github.com/Openpanel-dev/openpanel) `a8ac25a95beb2a8deab1e5c083ab0a081329d8df` | `apps/start/src/routes/_app.$organizationId.billing.tsx` (`beforeLoad`), `...account._tabs.tsx`, `...account._tabs.index.tsx`; `components/sidebar-organization-menu.tsx` (`SidebarOrganizationMenu`), `organization/billing.tsx` (`Billing`), `billing-usage.tsx` (`BillingUsage`), `components/pagination.tsx` (`usePagination`, `Pagination`) | Route billing dan account berbeda, navigation jelas, usage memakai query aktual dan error state, mutation invalidate subscription/organization. Adaptasi pembagian domain, pagination dan error section; tidak mengambil chart/organisasi. | AGPLv3; hanya observasi perilaku. |
| [shadcn/ui](https://github.com/shadcn-ui/ui) `00d00f6a6c64c5854dcfa5be1351d9f00c57383c` | `apps/v4/registry/bases/radix/ui/pagination.tsx`, `dropdown-menu.tsx`, `apps/v4/app/(app)/examples/tasks/components/data-table-pagination.tsx` (`DataTablePagination`); [pagination](https://ui.shadcn.com/docs/components/pagination), [data table](https://ui.shadcn.com/docs/components/data-table), [dropdown menu](https://ui.shadcn.com/docs/components/dropdown-menu) | Navigasi dengan label previous/next, `aria-current`, batas halaman dan komposisi control/table. Adaptasi semantic nav, button variant lokal dan native table, menu Knowns yang sudah mendukung keyboard. | MIT; tidak menginstal Radix/shadcn baru. |
| [TanStack Table](https://github.com/TanStack/table) `fd32d8eaf8140fc2c1eba45fa923d50c171a0cf4` | `examples/react/pagination/src/main.tsx`, `docs/framework/react/guide/pagination.md` ([guide](https://tanstack.com/table/latest/docs/guide/pagination)) | Manual pagination berarti data sudah dipaginasi server; `rowCount` -> pageCount, kontrol boundary, query state memuat page dan size. Adaptasi kontrak sederhana sendiri; tidak perlu table engine. | MIT; Table tidak terpasang. |
| [TanStack Router](https://github.com/TanStack/router) `04f39de77f783e1c5194701ecfcc12c6ab7c42d7` | `packages/router-core/src/router.ts` (`matchRoutes`, loaderDeps hash), `docs/router/guide/authenticated-routes.md`; Context7 `router.invalidate`, loaderDeps/search validation | Parent `beforeLoad` lebih dahulu dari child dan server authorization tetap wajib. LoaderDeps untuk `order` return, route cache zero, invalidate after settlement/sign-out. | MIT; existing 1.171.0/Start 1.170.1 digunakan. |
| [TanStack Query](https://github.com/TanStack/query) `341cab7ecab115ee9c19c707336f8906b2ad1af3` | `packages/query-core/src/queryObserver.ts` (`placeholderData`, `isPlaceholderData`), `queryClient.ts` (`invalidateQueries`), `docs/framework/react/guides/paginated-queries.md` | Previous-page data dan pending state berbeda, key per page, invalidation mutation. Adaptasi local request hook dengan fencing dan key owner, router invalidation. | MIT; Query tidak terpasang, tidak diintroduksi. |
| [Drizzle ORM](https://github.com/drizzle-team/drizzle-orm) `3bcb6a27ec1f4f1602aeeb0af2f5aec61010d72d` | `drizzle-orm/src/pg-core/query-builders/select.ts` (`orderBy`, `limit`, `offset`), `pg-core/session.ts` (`isolationLevel`); Context7 count aggregate helper untuk 0.45.4 | Typed count dan page dengan dua kolom order; snapshot read-only repeatable read. Gunakan indeks yang sudah ada, tanpa migration. | Apache 2.0; API kompatibel Drizzle 0.45.4. |
| [Better Auth](https://github.com/better-auth/better-auth) `498825473a8b1482ed39ac1a1e897db96a9214c3` | `packages/better-auth/src/api/routes/session.ts` (`getSession`, `sessionMiddleware`), `account.ts` (`listUserAccounts`, `unlinkAccount`), `update-user.ts` (`updateUser`); installed `dist/cookies/index.mjs` | Session server terverifikasi, akun terhubung harus berasal dari provider records dan action mutation memerlukan API. Crawlsel sudah memiliki proyeksi owner-scoped; tambah nama dan avatar provider, tidak membuka edit/unlink/delete baru. | MIT, versi lokal 1.7.31 tetap otoritatif. |

## 7. Arsitektur route baru

`/_app` protected parent -> `/settings` (`_app.settings.tsx`), `/billing` (`_app.billing.tsx`), extraction routes. `/account` tetap route kompatibilitas: default Settings; order query atau fragment billing menuju Billing, termasuk fragment yang hanya tersedia pada client/hydration. Redirect login mempertahankan query/return destination yang disanitasi. Pricing tetap public dengan data subscription opsional dari session server. `routeTree.gen.ts` dihasilkan ulang oleh router generator.

## 8. Settings

Heading `Settings`, workspace container maksimum 900px, section dividers dan metadata netral. Profil menggunakan `users.name`, `email`, `createdAt` dan URL gambar Google yang dibatasi `https://lh3.googleusercontent.com/`, Avatar Knowns dengan initials fallback. `accounts.providerId=google` owner-scoped menghasilkan connected state dan icon Google yang sudah ada. Data read-only, karena alur edit/unlink/delete belum menjadi kontrak produk. Tautan history/workspace dan sign-out dengan pending/error dan duplicate-submit guard dipertahankan. Tidak ada billing, ledger, preferences fiktif atau shortcut admin di Settings.

## 9. Billing

`BillingView`: Current plan (nama, interval, period end, scheduled period, pending payment dan previous expired paid period jika relevan); Credits and usage (saldo tersedia, meter ungu, consumed/reserved otoritatif, adjustment, window dan capacities); Credit activity; Payment history. Layout section tunggal, neutral metadata, no badge `Max active`, tabel compact, pagination terpisah. Loading route menggunakan BrandLoading, error data bagian ditangani independen dengan retry. Warna error meaningful hanya pada status pembayaran failure/chargeback. Page memuat summary nyata; tidak memakai Free/zero placeholder.

## 10. Account dropdown

`AccountMenu` memakai menu Knowns yang sudah digunakan: Settings `/settings`, Billing `/billing`, History dan Sign out. Menu admin menjadi group tersendiri apabila `loadAdminAccess` mengembalikan `allowed`. Tombol sidebar Max mengarah ke Billing, plan change yang locked juga mengarah ke Manage plan. Menu dan sign-out menggunakan navigation/cache lifecycle existing.

## 11. Admin authorization

`loadAdminAccess` memakai `isAdminIdentity` existing (DB `isAdmin`, atau email verified dan allowlist server). Flag visibilitas berasal dari response server, tidak memberi privilege. Route admin dan semua server functions tetap menjalankan pemeriksaan yang sama. Shortcut Settings dihapus; route admin dan link balik Settings mempertahankan fungsi. Controlled SSR member denied dan admin allowed lulus; test integrasi admin dengan verified/unverified allowlist lulus.

## 12. Entitlement model

`catalog.ts` -> `createPlanCheckout` server price + `creditsSnapshot` + kapasitas -> `activatePaidOrderPeriodInTx` setelah payment verified -> `insertBillingPeriodInTx` -> `grantPeriodAllocationInTx` -> `reserveScrapeCreditsInTx` -> `settleScrapeCreditsInTx` -> `availableCreditsOf` -> `reconcileUserBillingPeriodsInTx`.

| Plan | Harga bulanan | Alokasi standar | Concurrent jobs | Pages/crawl |
| --- | ---: | ---: | ---: | ---: |
| Free | Rp0 | 50 | 1 | 10 |
| Pro | Rp49.000 | 1.000 | 2 | 30 |
| Max | Rp129.000 | 3.000 | 4 | 50 |

Free periode baru saat dibutuhkan. UTC anniversary bulanan (clamp month end), bukan reset pada tanggal 1 universal. Aktivasi paid dari Free atau upgrade Pro->Max langsung mengganti period; renewal plan sama dan downgrade Max->Pro dibeli manual untuk periode berikutnya. Scheduled period diaktifkan sesuai waktunya. Jika paid habis tanpa scheduled period, backend meng-expire period dan membuka Free period. Tidak ada rollover atau auto-charge. Pending checkout/scheduled change mengunci purchase baru sesuai eligibility. Historical snapshot dan reserve pada superseded period tetap berlaku.

## 13–14. Monthly/annual & denominator 36.000

`billingInterval` hanya `monthly` pada katalog/API subscription. `ANNUAL_PRICING_PREVIEW` adalah preview 20% dengan 12 bulan, bukan entitlement. Pro estimasi Rp470.400/tahun (Rp39.200 equivalent/bulan), Max Rp1.238.400/tahun (Rp103.200 equivalent/bulan). Backend tidak mengalikan kredit dengan 12.

Pencarian literal `36,000`, `36000`, `36_000` pada source/docs relevan tidak menemukan konfigurasi plan 36.000; `3.000 * 12` memang 36.000 secara aritmetika, tetapi tidak ada jalur annual allocation di checkout/period. Sebelum UI-31, denominator sidebar berasal dari kolom `billingPeriods.allocatedCredits` persisted snapshot; Account Billing menjumlahkan adjustment. Jadi jika angka screenshot benar, sumber yang harus diperiksa adalah allocation snapshot atau adjustment dari record yang sedang ditampilkan (tergantung lokasi screenshot). Asal spesifik record screenshot **NOT VERIFIED** karena screenshot dan data akun aktual tidak diberikan dan produksi tidak diakses. Controlled fixture `allocated=3000`, `adjusted=33000` menunjukkan kedua tampilan menghasilkan `36,000 / 36,000` dari data server; bukan bukti penyebab screenshot. Tidak ada perubahan alokasi/price policy atau balance koreksi.

## 15. Credit presentation contract

`effectiveCreditAllocation = max(0, allocatedCredits + adjustedCredits)`; available dibaca dari `availableCreditsOf` (`max(0, allocated + adjustment - used - reserved)`); used/reserved masing-masing memakai field otoritatif. Workspace snapshot mempertahankan raw allocation dan menambahkan effective allocation/availability plan change. Sidebar/Billing berbagi denominator dan percentage clamp 0..100, aria-valuetext yang benar, tanpa division-by-zero. Net negative adjustment di-clamp untuk meter; jumlah adjustment nyata tetap ditampilkan. Tidak menyimpulkan consumed dari selisih balance.

## 16–18. Audit ledger, pagination, indexing

Ledger lama: query bounded 25 dengan count tetapi count dibuang. Tidak ada filter pada UI aktif. `readCreditActivityPage` dan `readPaymentHistoryPage` menerima Zod request integer page >=1 dan pageSize 1..50 (default 10). Query server session->userId, tidak menerima ID pengguna dari browser. Owner `WHERE` pada count dan page; ledger joins juga owner-scoped. `createdAt DESC, id DESC`, `LIMIT/OFFSET`, count dan page di transaksi repeatable-read read-only sehingga konsisten dalam satu request. Out-of-range page di-clamp berdasarkan total, `pageCount=0` dan `page=1` bila kosong. Indeks existing `credit_ledger_entries_user_created_idx` dan `payment_orders_user_created_idx` pada `(user_id, created_at)` mendukung filter/time; tie-break id memakai deterministic order. Tidak ada migration/index baru; query plan pada dataset production belum diukur.

Offset dipilih karena numbered pagination dan ukuran ledger per-account. Cursor lebih stabil terhadap append antarpages tetapi tidak langsung mendukung count/numbering tanpa kompleksitas tambahan. Tiap klik membaca snapshot baru, count diperbarui, page clamp menangani perubahan jumlah. Concurrent insertion antar request dapat menggeser batas offset (perilaku yang didokumentasikan). Frontend previous-page data tetap terlihat saat request, tombol disabled saat pending, request fencing mencegah stale overwrite. Retry terisolasi per section. Tidak memperkenalkan filter kategori karena tidak ada filter lama dan brief membatasi filter pada kebutuhan konkret.

## 19. Credit activity semantics

| `entryType` aktual | User-facing semantics |
| --- | --- |
| allocation | Credit allocation +available, reason asli periode |
| reservation | Workflow actual (HTML, Image, DESIGN.md, Website crawl) dengan credits reserved, delta available negatif |
| consumption | Workflow credits used, amount digunakan dari reservasi; availableDelta tetap 0 |
| release | Unused credits returned, delta available positif; reason closed-period tetap ditampilkan |
| admin_adjustment | Credit adjustment, delta available bertanda positif/negatif dan reason |

Riwayat tetap mencatat masing-masing raw event yang akurat. Accounting operation memiliki relation nullable/historical, event settlement/release dapat terjadi pada waktu/period berbeda dan refund ke closed period tidak menambah active period. Menggabungkan event akan mengaburkan perubahan availability pada saat kejadian; pengelompokan tidak diperlukan untuk menjaga trace audit. Consumption ditandai explicitly `used from reservation` agar tidak double-count. Count dan page berdasarkan raw record; extraction domain dan reason berasal dari query, tidak ada transaksi rekaan atau rewrite ledger.

## 20. Payment history

Page terpisah di Billing, owner-scoped count/page, plan, kind, UTC date, amount, actual status dan reconciliation warning. `BillingPaymentOrder` menghapus provider transaction id/type dari projection history, mempertahankan orderId dan resume token/redirect hanya untuk order pending valid. Tidak ada receipt/invoice fiktif. Order callback lama/baru owner scoped, termasuk pending order di luar page terbaru. `Resume checkout`, `Check status`, dan auto-verification pada return order eksplisit tetap menggunakan existing client & server reconciliation. Ordinary page load tidak menginisiasi pembayaran, tidak membuat order baru. Payment query failure terpisah dari empty `No payments yet`.

## 21–23. Pricing, actions dan annual guard

Pertahankan centered heading, 3 plan unified surface, MicroSlats, monthly/yearly selector, FAQ/footer, metrics dan features. Hapus header current-plan label terpisah dan decorative featured gradient line; CTA neutral pada unavailable/current plan, renewal yang valid tetap callable dari eligibility, upgrade/downgrade sesuai purchaseKind. Savings ordinary neutral, annual wording `yearly estimate` dan disclosure bahwa checkout dan allocation tahunan belum tersedia. Price preview values tetap 20%. `handlePlanCheckout` hanya monthly; yearly CTA disabled dan current monthly plan ditandai melalui action. Schema checkout strict menolak field periode/harga tidak dikenal, sehingga request yearly eksplisit tidak diproses sebagai monthly. Backend selalu mengambil harga dan credits snapshot dari katalog.

## 24. Payment security boundaries

Existing webhook SHA-512 signature, order ownership, provider settlement, idempotency keys, conflict rules dan atomic period grant tetap utuh; CSP Snap dibatasi ke `/pricing` dan `/billing`, dari sebelumnya `/pricing` dan `/account`. URL avatar Google provider merupakan origin image-specific yang eksplisit; tidak memperluas script/connect/frame CSP, scrape artifact CSP tetap identik. Server function owner session check; default response private/no-store. Router invalidate setelah verified payment status; create extraction dan terminal/status/retry/deletion flow existing tetap invalidate workspace snapshot (`workspace-form`, `_app.scrape.$id`, `history-view`). Sign-out existing clears router cache. Section state di Billing keyed by session, tanpa shared client query cache antar akun dan tanpa polling baru.

## 25. Backward compatibility

Schema, migration dan data historical tidak diubah. Tidak ada reset/migration account/plan/balance. Legacy `/account`, order return path dan hash route compatibility ditangani. Existing monthly checkout API valid (`targetPlan`, optional idempotency key), callback checkout baru `/billing?order=...`. Existing admin query APIs dan extraction engine dipertahankan. Current summary tetap memiliki reconciler yang memang dapat menginisialisasi atau membuka period jatuh tempo sesuai policy existing; bukan efek baru pagination. Read-only activity/payment page tidak menyebabkan ledger entry, dan SSR active period fixture membuktikan history identik sebelum dan sesudah rendering.

## 26. Modified / removed files

- Routes: `_app.tsx`, `_app.account.tsx`, baru `_app.settings.tsx`, `_app.billing.tsx`, `sign-in.tsx`, generated `routeTree.gen.ts`.
- Shell: `account-menu.tsx`, `app-shell.tsx`, `app-sidebar.tsx`, `app-sidebar-plan.tsx`, `config/copy-auth.ts`; admin `components/admin-shell.tsx`.
- Auth: `types.ts`, `session.server.ts`, `components/account-view.tsx`, `components/auth-ui.test.tsx`.
- Billing: `types.ts`, `pricing-plan-action.ts`, `pagination.ts`, `credit-balance.ts`, `services/{server-fn,ledger-queries,subscriptions,history-pagination.integration.test}.ts`, `components/{billing-view,credit-activity,payment-history,billing-pagination,use-billing-page,billing-display,account-billing.test,pricing-plan-column,pricing-section,unified-pricing-panel,pricing-workspace.test}.*`.
- Payments: `client.ts`, `types.ts`, `services/checkout.ts`, baru `services/history.ts`; `lib/security-headers.ts` dan testnya.
- Style: `styles/account.css`, `styles/pricing-cards.css`. Hapus stats grid, redundant headings/current label dan featured decorative rule lama. `components/account-billing-section.tsx` dihapus karena digantikan oleh komponen Billing dedicated; admin shared table styling tetap memiliki consumer.
- Report ini. Tidak ada perubahan di `src/features/scrape/`, storage, 9Router, deployment, worker, engine, schema/migrations, pricing catalog, atau lockfile.

## 27. Verifikasi commands dan hasil aktual

| Check | Hasil aktual |
| --- | --- |
| `bun run typecheck` | PASS setelah perubahan akhir (exit 0). |
| `bun run build` | PASS setelah strict schema, pagination dan CSS final (exit 0, client/SSR). Warning pre-existing `/images/agents/provider-bottom-glow.svg` unresolved. |
| `bun run lint` | FAIL repo-wide, exit 1 (704 files; 123 errors, 263 warnings, 56 infos). Contoh diagnostics dari `.agents/skills/security-audit` dan source/format di luar scope yang sudah tercatat pada FIX-05. |
| `bunx --no-install biome check <42 changed existing source/test/style paths>` | PASS final (42 files, zero fixes); generated route tree dikecualikan. |
| `bunx --no-install vitest run src/features/auth/components/auth-ui.test.tsx src/features/auth/guards.test.ts src/features/billing/components/account-billing.test.tsx src/features/billing/components/pricing-workspace.test.tsx src/features/billing/catalog.test.ts src/lib/security-headers.test.ts src/components/shell/app-sidebar.test.tsx` | PASS 7 files, 33 tests (478.77s). jsdom missing canvas/scrollTo warnings existing in rendering environment; tests pass. |
| `bunx --no-install vitest run src/features/billing/services/history-pagination.integration.test.ts src/features/billing/services/periods-ledger.integration.test.ts src/features/billing/services/subscriptions.integration.test.ts src/features/admin/admin.integration.test.ts src/features/payments/payments.integration.test.ts src/features/auth/oauth-flow.integration.test.ts` | PASS 6 files, 15 tests (117.07s), isolated database. OAuth/payment verification using controlled provider doubles; live not claimed. |
| Rerun `account-billing.test.tsx`, `history-pagination.integration.test.ts`, `security-headers.test.ts` | PASS 3 files, 10 tests (27.78s) setelah projection/encoding changes. |
| Rerun `account-billing.test.tsx` setelah pagination interaction test | PASS 1 file, 5 tests (37.02s); mock only server page request, separate SQL integration confirms actual data. |
| Final rerun `account-billing.test.tsx`, `history-pagination.integration.test.ts`, `payments.integration.test.ts` | PASS 3 files, 10 tests (33.60s). Includes explicit yearly/client-price schema rejection, purchase action, pagination previous data/retry and settlement semantics. |
| `git diff --cached --check` | PASS pada commit code. |
| `git ls-remote origin refs/heads/main` | PASS read-only, remote `b5760b53d53e7341c2e90f0f9ed1f131434be698`. |
| Controlled SSR routes in production bundle | PASS as detailed below; no browser screenshots. |
| Checkout API request boundary | PASS production SSR handler dengan fixture authorized: request yearly/price injection HTTP 400, monthly gateway disabled HTTP 503, zero payment orders tercipta. |

Run test terarah mencakup file yang overlap karena rerun setelah perubahan; angka tidak dijumlahkan sebagai test unik. Full suite extraction tidak dijalankan karena di luar scope focused verification.

Controlled SSR menggunakan production bundle `dist/server/server.js` melalui `fetch(Request)`, Better Auth signed cookies dari library installed, fixture users/sessions/periods/payment orders pada `getTestDatabaseUrl()` yang terisolasi. Provider keys kosong, cleanup fixture di finally. Guest settings/billing/billing order/account order/admin HTTP 307 dengan return path akurat. Actual Settings SSR 200, profile benar, Billing section absen. Free/Pro/Max active SSR 200 dengan saldo dan period benar, private/no-store, ledger tidak berubah; expired paid -> Free, admin member forbidden dan admin authorized, legacy redirect, payment history projection/cross-owner, adjusted denominator, scheduled/pending masing-masing PASS. Percobaan pertama menggunakan substring pada HTML React yang mengandung hydration comment dan gagal saat expiry assertion; pengujian ulang menghapus komentar SSR saja dan lulus semua assert. Tidak menjalankan screenshot Browser QA atau pembayaran nyata.

## 28. Acceptance matrix

| Acceptance criterion | Status / evidence |
| --- | --- |
| Settings dan Billing distinct protected routes, safe login return | PASS — route tree + SSR guests/owners/legacy |
| Settings legitimate account data, no subscription/ledger/admin | PASS — SSR dan auth UI tests |
| Billing structured 4 sections, neutral plan, no emerald subscription badge | PASS — code/SSR/render tests |
| Account menu links, sign-out, admin location/role server | PASS — auth UI role/menu tests dan SSR admin + integration |
| Server-side bounded credit activity pagination, total, deterministic ordering | PASS — controlled PostgreSQL fixture 0, 5, 10, 21, 22 records, page 1/2/3, last partial, tied timestamp, invalid/oversized, additional row, other account |
| Filter across complete authorized dataset where implemented | PASS — tidak ada existing filter; tidak menambah filter spekulatif |
| Meaningful ledger descriptions dan accounting delta/grouping | PASS — raw rows terlabel, reservation and consumption distinct, closed period reason, test mapping |
| Actual payment history, ownership and bounded retrieval | PASS — integration fixture 11 records, 2 pages, cross-account; SSR projection tanpa provider ID |
| Pricing retains hierarchy, prices, preview, CTA state | PASS — unit/UI tests dan existing architecture; visual review pending |
| Annual backend guard & monthly entitlement agreement | PASS — preview only, monthly CTA/backend validation, catalog unchanged |
| Sidebar + Billing authoritative available and effective allocated | PASS — controlled SSR Free/Pro/Max + adjusted 36k fixture |
| No historical accounting mutation by ordinary rendering or pagination | PASS — active-period SSR ledger before/after, read-only SQL transactions, payment/period integration. Existing due-period reconciliation masih berlaku. |
| Existing payment security, ownership, settlement and idempotency | PASS — payment/admin integration, CSP test, checkout schema; live provider not verified |
| Extraction behavior unchanged | PASS — source diff tidak menyentuh extraction; existing terminal invalidation dipakai |
| Obsolete UI removed | PASS — deleted old component/style and links; existing consumers admin preserved |
| Responsive visual, keyboard/touch real browser, external avatar | NOT VERIFIED — manual acceptance required, no screenshot QA per brief |
| Repo-wide lint | FAIL — unrelated pre-existing findings in `.agents/skills/security-audit` and other untouched files; changed files pass focused Biome |
| Live merchant payment, real renewal, Google OAuth | NOT VERIFIED — explicitly excluded real payments and no interactive browser QA |
| Specific source of reported screenshot denominator | NOT VERIFIED — screenshot/live record unavailable; actual code pathways verified |

## 29. Pending manual acceptance

Check responsive desktop/mobile Settings/Billing/Pricing, data table horizontal scroll and pager, account menu keyboard/touch and focus, paid pending/renewal flows with authorized sandbox only, Google avatar in real browser, Billing order-return and legacy hash bookmark via actual browser. Confirm screenshot record (active period allocatedCredits, creditsAdjusted, availableCredits) using authorized read-only evidence if needed. No visual acceptances claimed from jsdom or SSR.

## 30. Unresolved business policy

No new policy decision needed for supported monthly model. Annual charging/allocation/reset policy is not implemented or authorized, so preview remains disabled for checkout. Proven catalogue/record semantics do not establish provenance of 36.000 in screenshot. Do not normalize or rewrite historical records to force standard values.

## 31. Remaining limitations

Full repository Biome still reports unrelated diagnostics. Production build has existing unresolved `provider-bottom-glow.svg` asset warning; build succeeds. Offset pagination can shift pages when history changes between requests. Manual visual/browser and live provider validation pending. Existing lazy period reconciliation legitimately updates due periods on summary reads; normal active-period and pagination rendering are verified read-only with excluded boundary case. Independent sidebar and billing summary queries may represent different instants during concurrent settlement but use identical server entitlement fields and invalidation. No production records touched, no payment initiated, no deploy, no auto-push.

## 32. Git delivery

- `f2f81ae` refactor(pricing): clarify plan actions and yearly preview
- `ee49fb6` feat(billing): separate protected settings and paginate billing history
- `471ca0a` fix(billing): validate checkout requests and verify pagination transitions
- Completion report committed separately. A report cannot contain its own final SHA before commit; report commit is identified by `git log --oneline` at handoff. `origin/main` remains at baseline; local commits intentionally unpushed per brief. User-owned p1–p5 changes preserved unstaged.

## 33. Final implementation status

**COMPLETE (implementation)**, dengan verifikasi keseluruhan **PARTIAL** untuk lint di luar scope, provenance screenshot, dan acceptance visual/live yang belum dilakukan. Seluruh mandatory code requirements yang dapat dipenuhi dari source dan kontrak aktif diimplementasikan, verification non-browser terarah dicatat berdasarkan hasil nyata. Tidak melanjutkan fase berikutnya.
