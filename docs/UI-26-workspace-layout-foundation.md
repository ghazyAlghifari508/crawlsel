# UI-26 — Workspace Layout Foundation, Sidebar Refinement & Loading Experience

Status implementasi: **COMPLETE (non-browser)** — seluruh perubahan kode dan verifikasi non-browser UI-26 sudah diterapkan dan lolos typecheck, build, lint terarah, serta test terarah (12 file, 67 test). Verifikasi visual/interaktif browser di-skip atas instruksi user dan tetap ditandai **NOT VERIFIED** pada matriks. Fase UI-27, FIX-06, FIX-07, FIX-08, dan UI-28 tidak disentuh.

## 1. Initial repository state

- Branch: `main`, HEAD `9318236 docs(audit): record FIX-05 implementation and security evidence`, remote `origin` ada.
- Working tree awal memiliki perubahan user-owned pada `docs/prompts/p1.md` dan `docs/prompts/p2.md`; keduanya dipertahankan dan tidak ikut di-commit.
- Aplikasi aktif memakai `_app.tsx` → `AppShell` → Knowns UI Sidebar (`SidebarProvider`, `Sidebar`, `SidebarInset`) → `AppHeader` → `main.app-content`.
- Route workspace aktif: `/scrape` (Extract), `/scrape/history`, `/scrape/$id` (detail/progress/error/result), `/account`. Inspiration berada di route publik `_public.inspiration.index.tsx`, bukan di dalam shell workspace terautentikasi.

## 2. Relevant findings from FIX-05

`docs/FIX-05-implementation-audit-and-security.md` mencatat empat temuan yang menjadi scope UI-26:

| Temuan | Status FIX-05 | Bukti utama |
| --- | --- | --- |
| #3 Recent deletion | NOT IMPLEMENTED | `AppRecent` hanya link; History sudah punya modal dan handler. |
| #4 Sidebar | PARTIAL | Knowns rail 56px, nav row 36px; padding/geometri brand, new button, header/footer, plan, dan account belum seragam. |
| #7 Workspace layout | FAIL | `DetailView` memakai `wide/full`, `detail` max 1080, header max 1040, wrapper max-width terpisah di history/composer/account. |
| #15 Loading | FAIL | `DetailPending` memakai `route-state` + `Notice` card di area atas; `AppShellPending` spinner + teks; `HistoryPending` skeleton terpisah. |

FIX-05 juga mencatat baseline verifikasi: full test suite memiliki satu failure pre-existing di `src/features/scrape/services/html/handler-failures.integration.test.ts` (ekspektasi content-capture vs browser-init), dan repo-wide lint gagal karena `.agents/skills` serta CRLF pada `src/features/landing/hooks/use-typewriter.ts`. UI-19/20/21/22 standalone report tidak ditemukan di `docs/` (yang ada hanya UI-23, UI-24, UI-25); UI-20 History dinyatakan PASS untuk fungsi deletion. `docs/FIX-04-better-auth-protected-routes.md` telah ditinjau: guard `_app.tsx` `beforeLoad`, redirect 307, dan ownership server sudah diverifikasi di FIX-04; UI-26 tidak mengubah arsitektur auth tersebut.

## 3. Upstream source research

- **Knowns UI Sidebar** (terpasang di `src/components/ui/knowns/blocks/sidebar/`, registry free/MIT; tidak di-reinstall): `SidebarProvider` menyimpan state collapsed di `${storageKey}:collapsed`, mendukung Cmd/Ctrl+B, mobile sheet di bawah `mobileBelow`, keyboard tree navigation, dan tooltip rail. `Sidebar` merender rail 56px (`width={56}` saat collapsed) dan expanded 256px; `SidebarContent`/`SidebarFooter` memakai `p-2`; `ROW` memakai `h-8`, `px-3`, `gap-2.5`, `rounded-[9px]`, `w-full`. `SidebarHeader` memakai `flex-col p-2`. Rail hanya menampilkan ikon; recent entries memang sebaiknya tidak menjadi kumpulan ikon tanpa label.
- **TanStack Router** (`@tanstack/react-router` 1.171.0, MIT): `pendingComponent` route dirender oleh match pending di dalam parent layout yang sudah match; `Match.js` memakai `route.options.pendingComponent ?? router.options.defaultPendingComponent`. `beforeLoad` guard `_app` tetap dijalankan sebelum layout. Router saat ini memakai `defaultPreload: "intent"` tanpa konfigurasi delay buatan; default terpasang (`router-core` 1.171.0) adalah `defaultPendingMs: 1000` dan `defaultPendingMinMs: 500`, sehingga navigasi cepat tidak menampilkan flash loading.
- **shadcn/ui AlertDialog** (referensi pola aksesibilitas dialog): pola modal, labelled title/description, busy state, Escape/outside cancel, focus restore. Crawlsel sudah memiliki `DeleteDialog` yang memenuhi pola tersebut, sehingga dialog itu yang dipertahankan dan digunakan ulang sesuai instruksi.
- **Ikon**: `@phosphor-icons/react` 2.1.10 (MIT) untuk `TrashIcon` di recent list dan ikon result; `lucide-react` 1.96.0 (ISC) tetap untuk navigasi shell. Tidak ada dependency baru.

## 4. Root causes of inconsistent layout

- Setiap halaman mendefinisikan padding/lebar sendiri: `.detail` (1080), `.detail__top` (1040), `.detail--wide`/`.detail--full`, `.workspace__inner` (800), `.history-page` dan `.account-page` masing-masing punya max-width/margin, sementara `.app-content` punya padding breakpoint sendiri.
- Result HTML dan Images merender header duplikat di bawah `ResultHeader` (judul `HTML result`/`Image gallery` dan link domain kedua di Images).
- Sidebar mencampur beberapa grid: header `p-2`, content `p-2`, footer `p-2`, brand/new/plan/account memakai lebar dan margin berbeda; rail memakai aturan width 36px/40px terpisah dan `margin-inline: auto` yang tidak seragam.
- Loading fallback tersebar di beberapa route (`AppShellPending`, `DetailPending`, `AccountPending`, `HistoryPending`) dengan tiga tampilan berbeda; belum ada komponen loading bermerek bersama.

## 5. Previous and updated workspace layout architecture

**Sebelumnya:** `_app.tsx` → `AppShell` → `SidebarInset.app-main` → `AppHeader` + `main.app-content`; setiap halaman menambahkan wrapper lebar/padding sendiri sehingga boundary luar berbeda.

**Sekarang:**

```
_app.tsx (beforeLoad auth guard + loader billing/recent)
└── AppShell (SidebarProvider storageKey="app-sidebar", mobileBelow=1024)
    ├── AppSidebar (Knowns Sidebar)
    └── SidebarInset.app-main  (flex:1, min-width:0, --workspace-gutter)
        ├── AppHeader          (sticky, padding 0 var(--workspace-gutter))
        └── main.app-content   (flex column, min-width:0, padding block/horizontal)
            └── Outlet
                └── .workspace-page (width:100%, max-width:var(--page-max-width), margin-inline:auto, min-width:0)
```

- `.app-main` mendefinisikan `--workspace-gutter`: 16px mobile, 24px ≥768px, 32px ≥1024px; `--workspace-block-gutter`: 20/24/32px.
- `.workspace-page` menjadi boundary luar bersama untuk Extract (`workspace-view.tsx`), History/HistoryError, Account (`account-view.tsx`), dan DetailView (termasuk state unauthenticated/notFound/failed). Komposisi internal tiap halaman tidak disamakan paksa: composer tetap punya `workspace__inner`, document/toolbar tetap memakai surface internal masing-masing.
- `.detail` tidak lagi mengatur max-width/padding horizontal; hanya grid gap dan padding bawah. `.detail__top` memakai lebar penuh boundary. `.detail--wide`/`.detail--full` dihapus.
- `min-width: 0` diterapkan pada `.app-main`, `.app-content`, `.workspace-page`, `.detail__top`, `.workspace__inner`, dan container hasil yang relevan; tidak memakai `overflow-x: hidden` global.
- Hasil HTML dan Images kini hanya memakai `ResultHeader` bersama (ikon globe, satu judul, satu link source URL); heading dan link domain duplikat dihapus.

## 6. Expanded sidebar changes

- Grid bersama: outer gutter 8px (`--spacing-8`) + row inset 12px (`--spacing-12`). Header `padding: 10px 8px`, content `padding: 12px 8px` gap 20px, footer `padding: 12px 8px` gap 12px.
- Brand logo/wordmark: `padding-inline: 12px` sehingga logo mulai sejajar dengan ikon/teks row (20px dari tepi sidebar). Ukuran logo, wordmark, dan aksen ungu tidak diubah.
- New extraction button: lebar penuh boundary, tinggi 36px, `justify-content: flex-start`, gap 10px, padding 12px; kelas rail-only yang tidak terpakai dihapus.
- Nav rows: tinggi 36px, radius 8px, padding horizontal 12px, gap 10px, ikon 16px konsisten.
- Recent section: label dan entry memakai inset 12px yang sama; entry menyediakan ruang kanan 36px untuk aksi trash sehingga judul tidak bergeser saat tombol muncul.
- Plan/credit: padding 12px, tombol rail 100% lebar dan tinggi 36px; account trigger padding 12px gap 10px.
- Knowns UI Sidebar tetap dipakai; brand logo, warna aksen, dan arah visual tidak diganti.

## 7. Collapsed sidebar changes

- Rail tetap 56px dari Knowns Sidebar. Outer gutter rail 8px menghasilkan kolom dalam 40px dengan pusat x = 28px.
- Semua kontrol rail memakai lebar 100% kolom dalam dan `justify-content/place-items: center` tanpa margin/transform kompensasi:
  - Logo: brand 100%, padding 0, `justify-content: center`, logo 20px → pusat 28px.
  - New extraction: 40×36px, ikon 16px terpusat.
  - Nav rows: lebar 40px, padding 12px, ikon 16px → pusat 28px; `hidden={rail}` mempertahankan recent tersembunyi di rail.
  - Plan control: `.app-plan__rail-trigger` 100% lebar, tinggi 36px, `place-items: center`.
  - Account avatar: trigger 100% lebar, tinggi 36px, `justify-content: center`, email/caret disembunyikan.
- Coarse pointer menaikkan tinggi target rail menjadi 40px tanpa mengubah pusat horizontal.
- State persistence, shortcut, tooltip, keyboard navigation, dan mobile sheet berasal dari Knowns Sidebar yang tidak dimodifikasi; `storageKey="app-sidebar"` dan `sidebarBootScript` tetap dipakai.

## 8. Recent extraction deletion implementation

- `AppRecent` merender tombol trash (`TrashIcon`, 14px, Phosphor) sebagai sibling `Link` di dalam `.app-recent__row`; `preventDefault`/`stopPropagation` mencegah navigasi row.
- Tombol tersembunyi secara visual (`opacity: 0`, `pointer-events: none`) tetapi muncul saat row hover, `focus-within`, dan selalu terlihat pada `(hover: none), (pointer: coarse)`.
- Pada mobile, sheet sidebar adalah native `<dialog>` di top layer; saat trash di sheet ditekan, `AppSidebar` menutup sheet (`setMobileOpen(false)`) sebelum membuka `DeleteDialog` agar dialog konfirmasi tidak tertutup sheet dan bisa menerima fokus.
- `useDeleteFlow` diekstrak sebagai abstraksi terkecil yang dipakai History dan sidebar: menyimpan `request`, `deleting`, `error`, busy ref untuk mencegah double submit, memanggil `deleteScrapeItem`/`deleteScrapeItems`, menangani `unauthenticated`, dan mengekspos error `copy.history.deleteFailed`.
- Semantik deletion yang dipertahankan dari server existing (`history.ts`/`history-delete.ts`): soft-delete `deletedAt` dalam transaksi owner-scoped untuk status apa pun (queued/running/completed/failed), queue artifact ke deletion outbox, drain outbox best-effort (`cleanupPending`), dan rekonsiliasi credit existing; worker lease/write gagal setelah `deletedAt`; foreign/missing id no-op tanpa disclosure. Tidak ada job cancellation, refund, atau kebijakan deletion baru.
- Sidebar memakai `DeleteDialog` yang sama. Sukses menghapus: `router.invalidate()` menyegarkan loader `_app` (recent) dan halaman aktif. Jika extraction yang sedang dibuka dihapus, sidebar bernavigasi ke `/scrape/history` lalu menginvalidate cache. Jika outcome `deleted: false`, pesan `deleteOutcomeMissing` ditampilkan inline sebagai error dan tidak ada penghapusan palsu di client.
- History juga diubah agar setelah delete (single/bulk, termasuk saat pindah halaman) selalu melakukan `router.invalidate()` setelah navigasi, sehingga recent sidebar ikut tersinkron.
- Semua ownership/authorization tetap di server mutation yang sudah ada; tidak ada API deletion baru, refund, atau perubahan kebijakan job/artifact.

## 9. Reused History components and operations

- `DeleteDialog` (`src/features/scrape/components/history/delete-dialog.tsx`) — dialog konfirmasi, focus restore, Escape/outside cancel, busy state. Hanya tipe `DeleteRequest` yang dipindahkan ke `src/features/scrape/types/history.ts` agar bisa dipakai bersama.
- `deleteScrapeItem` dan `deleteScrapeItems` dari `src/features/scrape/services/server/mutations.ts` — owner-scoped, tetap satu-satunya operasi deletion.
- `resolvePageAfterDelete`, `resolvePageAfterBulkDelete`, `historyFilterKey`, `toScrapeHistorySearchParams` tetap dipakai History.
- `useDeleteFlow` adalah ekstraksi bersama dari logic History; History mempertahankan pesan sukses/cleanup/missing, selection cleanup, dan pagination behavior.

## 10. Loading fallback root cause

Jalur loading aktif yang ditemukan sebelum perubahan:

- `_app.tsx` → `pendingComponent: AppShellPending` (initial authenticated layout load): spinner `LoaderCircle` + teks `Loading workspace…` di `.app-pending`.
- `_app.scrape.$id.tsx` → `DetailPending`: `.route-state` + `Notice` (card abu-abu dengan ikon/warning-like) berisi `Loading extraction…`, muncul di area konten atas; ini kandidat terkuat keluhan setelah navigasi langsung ke detail.
- `_app.account.tsx` → `AccountPending`: `.route-state` + `Notice`.
- `_app.scrape.history.tsx` → `HistoryPending`: heading + skeleton search/table.
- `_app.scrape.index.tsx` tidak memiliki pending component eksplisit.

Semua jalur di atas diganti dengan komponen bermerek bersama; `ProgressView`/`ErrorCard` untuk status extraction nyata tidak diubah.

## 11. Branded loading implementation

- Komponen baru `src/components/brand/brand-loading.tsx`: `role="status"`, `aria-live="polite"`, `BrandLogo size={40}` (existing approved logo, reuse), `label=""` agar mark dekoratif, dan label status `visually-hidden` (tidak ada teks terlihat, tidak ada spinner, tidak ada card).
- CSS `.workspace-loading`: grid `place-items: center`, `flex: 1 1 auto`, `width: 100%`, `min-width: 0`; di dalam `.app-content` (flex column) mengisi area konten yang tersedia. `.app-pending` untuk initial layout load memusatkan penuh di viewport.
- Animasi `crawlsel-brand-pulse` 1.8s: opacity 0.45 ↔ 1 pada logo; tidak ada bounce/rotate/scale/progress palsu. `prefers-reduced-motion: reduce` menonaktifkan animasi dan mempertahankan opacity 1.
- `AppShellPending`, `DetailPending`, `WorkspacePending`, `HistoryPending`, `AccountPending` semuanya memakai `BrandLoading` dengan label aksesibel masing-masing (`copy.shell.loading`, `copy.detail.loading`, `copy.history.loading`, `copy.auth.account.loading`).
- `HistoryTableSkeleton`, `SKELETON_ROW_IDS`, dan CSS skeleton terkait dihapus karena sudah tidak dipakai; test `history-ui.test.tsx` diperbarui untuk menguji kontrak `BrandLoading` (status label, logo, tanpa heading/empty state).

## 12. Authentication boundary verification

- `_app.tsx` `beforeLoad` tetap memakai `resolveAuthGuard`; redirect ke sign-in untuk guest. Loader juga tetap me-redirect jika `loadRecentExtractions()` mengembalikan `unauthenticated`.
- `AppShellPending` dirender di luar `AppShell` (belum ada sidebar/topbar) dan hanya berisi logo + status tersembunyi; tidak ada recent, email, credit, atau data privat.
- Pending route anak (`DetailPending`, `HistoryPending`, `WorkspacePending`, `AccountPending`) hanya dirender setelah `_app` match/loader lolos auth, di dalam `main.app-content`, sehingga sidebar/topbar tetap stabil dan data privat hanya berasal dari loader terautentikasi.
- Server-side route protection dan ownership query/mutation tidak diubah. Tidak ada delay buatan; konfigurasi pending router tidak diubah.

## 13. Modified files and their purposes

**Baru**

- `src/components/brand/brand-loading.tsx` — status loading bermerek bersama.
- `src/features/scrape/components/history/use-delete-flow.ts` — alur konfirmasi/mutasi deletion bersama History + sidebar.
- `src/features/scrape/components/history/use-delete-flow.test.tsx` — test terarah deletion flow (single/bulk, cancel, duplicate guard, unauthenticated, error, missing outcome).
- `src/components/shell/app-sidebar.test.tsx` — test terarah `resolveDetailId`, tombol trash tanpa navigasi, navigasi row normal, dan recent tersembunyi di rail.

**Diubah**

- Layout: `src/styles/app-shell.css`, `src/styles/result-shell.css`, `src/styles/workspace-composer.css`, `src/styles/account.css`, `src/features/auth/components/account-view.tsx`, `src/features/scrape/components/workspace/workspace-view.tsx`, `src/features/scrape/components/detail/detail-view.tsx`, `src/features/scrape/components/history/history-error.tsx`, `src/features/scrape/components/results/html/html-result-view.tsx`, `src/features/scrape/components/results/images/images-result-view.tsx`, `src/styles/images-result.css`.
- Sidebar + deletion: `src/components/shell/app-sidebar.tsx`, `src/components/shell/app-recent.tsx`, `src/styles/app-sidebar.css`, `src/styles/app-sidebar-plan.css`, `src/config/copy.ts`, `src/features/scrape/types/history.ts`, `src/features/scrape/components/history/delete-dialog.tsx`, `src/features/scrape/components/history/history-list.tsx`, `src/features/scrape/components/history/history-view.tsx`.
- Loading + cleanup: `src/components/shell/app-shell.tsx`, `src/routes/_app.scrape.$id.tsx`, `src/routes/_app.scrape.index.tsx`, `src/routes/_app.account.tsx`, `src/features/scrape/components/history/history-pending.tsx`, `src/features/scrape/components/history/history-table.tsx`, `src/features/scrape/components/history/history-ui.test.tsx`, `src/styles/history.css`, `src/styles/history-table.css`.
- Report: `docs/UI-26-workspace-layout-foundation.md`.

## 14. Removed obsolete components and styles

- `HistoryTableSkeleton`, `SKELETON_ROW_IDS`, dan seluruh CSS `.history-skeleton*`, `.history-table--skeleton` (di `history.css` dan `history-table.css`) karena loading History sekarang memakai `BrandLoading`.
- Duplikat heading `HTML result` dan `Image gallery` serta link domain kedua di result HTML/Images; CSS `.images-result__head`, `.images-result__source` dihapus.
- Aturan layout lama: `.detail--wide`, `.detail--full`, max-width/padding per halaman di `.detail`, `.detail__top`, `.history-page`, `.account-page`, `.workspace` mobile padding berlebih; class rail-only `app-sidebar__new--rail` yang tidak terpakai.
- Satu rule skeleton CSS di `history.css` dan import/komentar yang tidak relevan dibersihkan; tidak ada file backup/debug.

## 15. Acceptance criteria matrix

Keterangan: **PASS** = terimplementasi dan didukung bukti kode/test/check statis; **NOT VERIFIED** = membutuhkan pengukuran visual/interaksi manual di browser yang belum dilakukan (implementasi tersedia); **PARTIAL** = sebagian terverifikasi; **FAIL** = tidak terpenuhi.

### Shared workspace layout

| Kriteria | Status | Bukti |
| --- | --- | --- |
| Active workspace routes use consistent outer layout boundaries | PASS | Extract/History/Detail/Account memakai `.workspace-page`; error/notFound detail juga; `app-shell.css:49`. Build/typecheck lolos. |
| Horizontal gutters are consistent across result pages | PASS | Satu sumber `--workspace-gutter` di `.app-main`/`.app-content` (16/24/32px); page-specific horizontal padding/max-width dihapus. Pengukuran visual tetap NOT VERIFIED. |
| Website result headers share consistent alignment | PASS | Hanya `ResultHeader` yang dirender; duplikat header HTML/Images dihapus; `result-header.test.tsx` lolos (3 tests). |
| Shared layout constraints correctly account for sidebar width | PASS | `SidebarInset.app-main` flex `1 1 auto` + `min-width:0`; tidak ada width calc tetap; `.workspace-page` max-width di dalam inset. |
| No unnecessary duplicated layout wrappers remain | PASS | Grep `detail--wide|detail--full|images-result__head|images-result__source` tanpa hasil; max-width per halaman dihapus. |
| Shared shell sizing does not introduce horizontal overflow | NOT VERIFIED | `min-width:0` diterapkan di shell/content/page; belum ada pengukuran browser/scrollWidth manual. |

### Expanded sidebar

| Kriteria | Status | Bukti |
| --- | --- | --- |
| Left and right padding are visually symmetric | NOT VERIFIED | Grid 8px outer + 12px inset diterapkan konsisten di CSS; simetri pixel belum diukur manual. |
| Navigation rows share consistent alignment | PASS | Knowns `ROW` + override tinggi 36px/radius 8px; padding 12px, gap 10px, ikon 16px untuk semua nav item. |
| Header, navigation, recent entries, and footer follow a coherent layout grid | PASS | Header/content/footer memakai outer 8px; brand/new/nav/recent/plan/account memakai inset 12px (kecuali rail yang dipusatkan). |
| Existing Knowns UI Sidebar remains in use | PASS | Import `Sidebar`, `SidebarProvider`, `SidebarHeader`, `SidebarContent`, `SidebarFooter`, `SidebarNav`, `SidebarInset`, `useSidebar` tidak diganti; file Knowns tidak dimodifikasi. |

### Collapsed sidebar

| Kriteria | Status | Bukti |
| --- | --- | --- |
| All visible controls share a single center axis | NOT VERIFIED | Perhitungan CSS: rail 56px, padding 8px, kolom 40px, semua kontrol 100% + center → pusat 28px; belum diukur manual. |
| Logo is centered | NOT VERIFIED | `.app-sidebar-panel[data-rail] .app-sidebar__brand` 100%, padding 0, justify center, logo 20px. |
| New extraction button is centered | NOT VERIFIED | `.app-sidebar__new` 100% lebar, `justify-content:center` di rail, ikon 16px. |
| Navigation icons are centered | NOT VERIFIED | Row 40px, padding 12px, ikon 16px → pusat 28px; tooltip/aria tetap dari Knowns. |
| Plan control and account avatar are centered | NOT VERIFIED | `.app-plan__rail-trigger` dan `.account-menu[data-rail] .account-menu__trigger` 100% lebar, center, tinggi 36px. |
| Existing collapse persistence and accessibility remain functional | NOT VERIFIED | Kode Knowns (storageKey `${key}:collapsed`, hotkey Cmd/Ctrl+B, tooltip, keyboard tree, mobile sheet) tidak diubah; `SidebarProvider storageKey="app-sidebar"` tetap; test auth-ui lolos. Perilaku interaktif (collapse/expand, shortcut, fokus) belum diverifikasi manual. |

### Recent extraction deletion

| Kriteria | Status | Bukti |
| --- | --- | --- |
| Recent entries expose a trash action | PASS | `AppRecent` merender `.app-recent__delete`; `app-sidebar.test.tsx` memverifikasi tombol berlabel; CSS hover/focus-within/coarse pointer; ruang kanan 36px disediakan. Tampilan visual browser NOT VERIFIED (di-skip). |
| Delete action does not trigger row navigation | PASS | Button sibling `Link`; `preventDefault` + `stopPropagation`; test `app-sidebar.test.tsx` memastikan path tetap `/scrape` dan `onNavigate` tidak dipanggil. |
| Clicking the extraction row still navigates normally | PASS | Test `app-sidebar.test.tsx` memastikan klik link berpindah ke `/scrape/s-1` dan memanggil `onNavigate`. |
| Recent entries remain hidden in collapsed rail | PASS | `hidden={rail}`; test `app-sidebar.test.tsx` memastikan tidak ada link/button/heading saat hidden. |
| Existing History confirmation dialog is reused | PASS | `AppSidebar` merender `DeleteDialog` yang sama; tipe `DeleteRequest` dibagi di `types/history.ts`. |
| Existing deletion operation is reused | PASS | `useDeleteFlow` memanggil `deleteScrapeItem`/`deleteScrapeItems` existing; test `use-delete-flow.test.tsx` memverifikasi payload single dan bulk. |
| Cancel does not delete | PASS | `onCancel` hanya menutup request; test `use-delete-flow.test.tsx` memastikan cancel tidak memanggil mutation; `DeleteDialog` existing diuji di `workspace-auth.test.tsx`. |
| Repeated confirmation does not duplicate operations | PASS | Busy ref + disabled dialog; test `use-delete-flow.test.tsx` memastikan dua klik confirm hanya memanggil mutation sekali. |
| Successful deletion synchronizes History and Recent | PASS | Sidebar: `router.invalidate()` (dan navigate + invalidate jika detail aktif dihapus); History: `refreshAfterDelete` selalu navigate (jika perlu) lalu invalidate. Test `use-delete-flow.test.tsx` memverifikasi callback `onDeleted`; verifikasi browser NOT VERIFIED (di-skip). |
| Failed deletion is handled correctly | PASS | Test `use-delete-flow.test.tsx` memverifikasi error `copy.history.deleteFailed`, `onError`, `onDeleted` tidak dipanggil, state request bersih; outcome missing memunculkan `deleteOutcomeMissing`. |
| Existing authorization and ownership checks remain intact | PASS | Mutation server existing tetap owner-scoped; `onUnauthenticated` clear cache + invalidate diuji; tidak ada perubahan schema/policy. |

### Workspace loading

| Kriteria | Status | Bukti |
| --- | --- | --- |
| Actual obsolete loading component has been identified | PASS | `DetailPending` (`_app.scrape.$id.tsx` lama) `.route-state` + `Notice` card; `AppShellPending` spinner+teks; `AccountPending` card; `HistoryPending` skeleton. |
| Generic loading card is removed from the targeted workspace loading path | PASS | Semua pending component route memakai `BrandLoading`; tidak ada `Notice`/spinner/skeleton di jalur pending. |
| Existing Crawlsel logo is used | PASS | `BrandLoading` memakai `BrandLogo` existing (bukan logo baru). |
| Loading indicator is centered in the available content area | PASS | `.workspace-loading` grid center + flex fill di `.app-content`; `.app-pending` center viewport; posisi visual manual NOT VERIFIED. |
| No redundant spinner or visible loading copy remains | PASS | `BrandLoading` hanya logo + `.visually-hidden` label; test history-ui memastikan status/logo tanpa heading/empty; tidak ada teks terlihat. |
| Reduced-motion behavior is respected | PASS | `@media (prefers-reduced-motion: reduce)` menonaktifkan `crawlsel-brand-pulse` dan mempertahankan opacity 1. |
| Protected workspace content is not exposed before authentication | PASS | `_app` guard + loader redirect; `AppShellPending` di luar shell tanpa data privat; pending anak hanya setelah auth lolos. |
| Actual extraction progress remains unaffected | PASS | `ProgressView`, `ErrorCard`, polling status tidak diubah; hanya wrapper `.workspace-page` dan pending route yang berubah. |

## 16. Verification commands and results

| Command | Result | Evidence |
| --- | --- | --- |
| `bun run typecheck` | PASS | Exit 0, `tsc --noEmit`. |
| `bunx --no-install biome check <31 modified TS/TSX/CSS files>` | PASS | Checked 31 files, no fixes/errors/warnings. |
| `bun run lint` | FAIL (pre-existing) | Exit 1, 660 files, 122 errors, 263 warnings, 56 infos; diagnostik berasal dari `.agents/skills/security-audit` dan file pre-existing lain, bukan file UI-26. |
| `bunx --no-install vitest run <10 targeted files>` | PASS | 10 files, 57 tests passed: `auth-ui`, `account-billing`, `history-ui`, `result-header`, `html-result-view`, `images-result-view`, `workspace-auth`, `progress-view`, `design-tokens`, `pricing-workspace`. |
| `bunx --no-install vitest run src/features/scrape/components/history/use-delete-flow.test.tsx src/components/shell/app-sidebar.test.tsx` | PASS | 2 files, 10 tests passed (delete flow single/bulk/error/unauthenticated/duplicate guard; recent trash/navigation/hidden rail; `resolveDetailId`). |
| `bunx --no-install vitest run src/features/auth/components/auth-ui.test.tsx src/features/scrape/components/history/history-ui.test.tsx` | PASS | Re-run setelah fix mobile sheet: 2 files, 15 tests passed. |
| `bun run build` | PASS | Exit 0; Vite client dan SSR server berhasil (`dist/client`, `dist/server`); build final dijalankan ulang setelah fix mobile sheet. |
| `bunx --no-install biome check src --max-diagnostics=10` | FAIL (pre-existing) | 605 files, 1 error format CRLF pada `src/features/landing/hooks/use-typewriter.ts` (pre-existing, tidak disentuh). |
| `git diff --check` | PASS | Tidak ada whitespace error (hanya warning line-ending CRLF Git). |
| Full `bun run test` | PARTIAL (pre-existing baseline) | 119 files: 118 passed, 1 failed; 648 tests: 647 passed, 1 failed (448.11s). Satu-satunya failure adalah baseline FIX-05 di `src/features/scrape/services/html/handler-failures.integration.test.ts:131` (`failureReason` diharapkan `content-capture`, aktual `browser-init`); tidak ada regresi dari UI-26. |
| Browser visual/interactive QA | SKIPPED / NOT VERIFIED | Di-skip atas instruksi user; tidak ada automated screenshot Browser QA. |

## 17. Remaining blockers

- Verifikasi visual/manual di browser di-skip atas instruksi user dan tetap NOT VERIFIED: simetri padding expanded sidebar, center axis rail 56px, hover/focus/touch trash button, dialog deletion di browser (termasuk penutupan mobile sheet), transisi collapse/expand, reduced-motion, dan posisi loading di berbagai viewport.
- Verifikasi interaktif collapse/expand, shortcut Cmd/Ctrl+B, tooltip, keyboard navigation, dan mobile drawer belum dijalankan; kode Knowns tidak diubah dan test unit terarah lolos.
- `bun run lint` repo-wide masih gagal karena isu pre-existing (`.agents/skills`, CRLF landing hook); tidak diperbaiki dalam phase ini karena di luar scope.
- Full test suite sudah dijalankan ulang: 118/119 file dan 647/648 test PASS; satu failure pre-existing `handler-failures.integration.test.ts` (kontrak content-capture vs browser-init) tetap ada dan tidak diubah/dilemahkan karena di luar scope UI-26.
- Live integration (OAuth interaktif, Browser Run/R2/AI/payment) tidak diverifikasi dalam phase UI-26 dan bukan bagian perubahan ini.

## 18. Handoff instructions for UI-27

- UI-27 (Extraction composer simplification) dapat dimulai dari `src/features/scrape/components/workspace/workspace-view.tsx` dan `workspace-form.tsx`, dengan mempertahankan `.workspace-page`/`.workspace__inner` sebagai boundary bersama dan gutter dari `.app-main`.
- Jangan mengubah kembali `BrandLoading`, `.workspace-page`, grid sidebar, atau alur `useDeleteFlow`/`DeleteDialog` saat merapikan composer; UI-27 hanya menyederhanakan layer/separator composer.
- Jika UI-27 mengubah layout composer, verifikasi ulang `min-width: 0` dan lebar maksimum internal tanpa menambah wrapper max-width baru di luar `.workspace-page`.
- Fase FIX-06/FIX-07/FIX-08/UI-28 tetap terpisah; jangan mencampur perbaikan HTML preview, Markdown viewer, DESIGN.md, images gallery, atau progress indicator ke UI-27.
- Sebelum handoff UI-27, lakukan verifikasi manual visual yang masih NOT VERIFIED pada matriks UI-26 bila diminta.
