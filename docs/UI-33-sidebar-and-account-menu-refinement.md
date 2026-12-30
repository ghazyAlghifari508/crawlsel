# UI-33 — Workspace Sidebar & Account Menu Refinement

Tanggal: 2026-12-30.

**Implementation status:** **COMPLETE** (source consolidation, layout root-cause fix, rail link accessibility fix, History dropdown removal, neutral Sign out, focused tests, typecheck, Biome terarah, production build, static CSS & secret checks).
**Manual visual acceptance:** **PENDING / NOT VERIFIED** (sesuai batas verifikasi fase UI-33 yang melarang automated screenshot Browser QA; pemilik perlu memeriksa aplikasi yang berjalan).

---

## 1. Initial repository baseline

- Branch: `main`, HEAD awal `476d876` (`docs(ui-32): record admin console redesign report`), sinkron dengan `origin/main` (`https://github.com/ghazyAlghifari508/crawlsel.git`).
- Perubahan user-owned yang sudah ada: `M docs/prompts/p2.md` dan `M docs/prompts/p3.md` — dipertahankan utuh, tidak disentuh, dan tidak di-stage maupun di-commit.
- Dependency terpasang yang relevan (`package.json`): React `19.3.1`, `@tanstack/react-router` `1.171.0`, `@tanstack/react-start` `1.170.1`, `lucide-react` `1.96.0`, `@phosphor-icons/react` `2.1.10`, `tailwindcss` `4.3.5`, `typescript` `7.1.2`, `vite` `8.4.4`, `vitest` `5.1.2`, `@biomejs/biome` `2.6.11`. Tidak ada dependency baru.

## 2. Relevant previous implementation context

- **UI-19 — Workspace Sidebar:** laporan mandiri tidak ditemukan di `docs/` (terkonfirmasi pada UI-26 dan UI-31; riwayat git mencatat `5d2b187`, `acb1b7f`, `8ba3a66`, `dc9ff2b`). Source aktif dijadikan acuan otoritatif.
- **UI-26 — Workspace Layout Foundation (`docs/UI-26-workspace-layout-foundation.md`):** memperkenalkan alur penghapusan recent (`AppRecent` + `useDeleteFlow` + `DeleteDialog`), grid sidebar lama `8px` outer + `12px` inner, `width={256}` / rail `56px`, dan `.workspace-page`.
- **UI-31 — Settings and Billing Separation (`docs/UI-31-settings-billing-and-pricing-refinement.md`):** memisahkan `/settings` dan `/billing`, memindahkan link akun ke `/settings` dan `/billing`, serta menjaga alur authorization admin di `_app.tsx`.
- **FIX-11 — Admin Authorization and Security Audit (`docs/FIX-11-admin-authorization-and-security-audit.md`):** menetapkan `ADMIN_EMAILS` exact match + `emailVerified = true` sebagai satu-satunya aturan admin (`src/features/admin/auth.server.ts`).
- **UI-32 — Admin Console Redesign (`docs/UI-32-admin-console-redesign.md`):** membangun `AdminSidebar` terpisah (`248px` expanded, `64px` collapsed via prop `collapsedWidth`, `12px` inset, `40px` nav rows, `18px` icons, `12px` gap) dan menyembunyikan `[data-kn-sidebar-fade]` di rail admin.

## 3. Existing sidebar component hierarchy

```text
_app.tsx (beforeLoad auth guard; loader billing, recent, isAdmin via loadAdminAccess)
└── AppShell (SidebarProvider storageKey="app-sidebar", mobileBelow=1024)
    ├── AppSidebar
    │   ├── Sidebar (Knowns UI, label="Application sidebar", width=248, collapsedWidth=64)
    │   │   ├── SidebarHeader (.app-sidebar__header)
    │   │   │   └── Link (/scrape, .app-sidebar__brand) -> BrandLogo
    │   │   ├── SidebarContent (.app-sidebar__content, kn-scroll-auto)
    │   │   │   ├── Tooltip -> button.button-primary.app-sidebar__new ("New extraction")
    │   │   │   ├── SidebarNav (.app-sidebar__nav: Extract, History, Inspiration)
    │   │   │   ├── AppRecent (hidden in rail; up to 5 items + Delete button)
    │   │   │   └── deletion error alert (conditional)
    │   │   └── SidebarFooter (.app-sidebar__footer)
    │   │       ├── SidebarPlan (expanded summary / collapsed Coins Popover)
    │   │       └── AccountMenu (.account-menu -> Tooltip -> Knowns Menu portal)
    │   └── DeleteDialog (shared confirmation dialog outside Sidebar)
    └── SidebarInset (.app-main)
        ├── AppHeader (sticky 56px, SidebarTrigger)
        └── main#main-content.app-content -> Outlet
```

Hierarki admin (`admin.tsx` → `AdminShell` → `AdminSidebar`) memakai `SidebarProvider` (`storageKey="admin-sidebar"`, `mobileBelow=1024`) dan fondasi Knowns `Sidebar` yang sama dengan konfigurasi navigasi terpisah (`Overview`, `Users`, `Payments`, `Extraction jobs`, `Back to workspace`, `AdminAccountFooter`).

## 4. Upstream component research

| Sumber | Versi / referensi yang diperiksa | File / API relevan | Perilaku yang diamati & pola yang diadaptasi | Kompatibilitas & lisensi |
| --- | --- | --- | --- | --- |
| Knowns UI Sidebar (terpasang lokal; `https://knowns-ui.com/docs/sidebar`) | `src/components/ui/knowns/blocks/sidebar/` (MIT, Copyright (c) 2026 Knowns Lab) + `src/styles/knowns.css` | `sidebar.tsx` (`SidebarProvider`, `Sidebar`, `SidebarSheet`, `SidebarHeader`, `SidebarContent`, `SidebarFooter`, `SidebarInset`, `SidebarTrigger`, `SidebarGroup`, `SidebarNav`, `SidebarItem`, `ItemRow`, `Fade`), `sidebar-utils.ts` (`sidebarBootScript`, `isToggleKey`, `loadJSON`/`saveJSON`) | `SidebarContent` menerapkan `.kn-scroll-auto` (`scrollbar-gutter: stable` pada mode expanded). `ItemRow` memakai `px-3`, `h-8`, `gap-2.5`, `rounded-[9px]`, dan hanya menyetel `aria-label` pada cabang `<button>`, bukan cabang `<LinkAs>`. `<Fade>` hanya memakai `opacity-0` + `-translate-x-2.5` tanpa `display: none`. Diperbaiki secara minimal pada `LinkAs` untuk aksesibilitas rail; tidak di-reinstall atau diduplikasi. | React 19 & Tailwind v4; MIT. |
| Knowns UI Menu (terpasang lokal) | `src/components/ui/knowns/menu.tsx`, `use-floating.ts` | `Menu`, `MenuPanel`, `GlideHighlight`, `useFloating`, `FLOAT_SURFACE` | Portal ke `document.body` atau `<dialog open>` (mobile sheet), flip & clamp dengan margin `8px`, `aria-activedescendant`, Escape focus restore, typeahead, pemisahan separator hanya saat `s > 0`. `danger: true` mewarnai item merah (`text-red-600 dark:text-red-400`). Default item padding `px-2.5` (`10px`), `gap-2.5` (`10px`), group `p-1` (`4px`). | React 19 & Tailwind v4; MIT. |
| [shadcn/ui](https://github.com/shadcn-ui/ui) (`sidebar`, `dropdown-menu`) | Commit `00d00f6a6c64c5854dcfa5be1351d9f00c57383c` (`sidebar.tsx` blob `caf389104e2d6e36b8a4cc72844718a3eb933b9e`, `dropdown-menu.tsx` blob `4e7077741fb5bd5118251d1b0c8e3770054a3792`) | `apps/v4/registry/bases/radix/ui/sidebar.tsx` (`SidebarMenu`, `SidebarMenuItem`, `SidebarMenuButton`), `apps/v4/examples/radix/sidebar-demo.tsx`, `apps/v4/content/docs/components/base/sidebar.mdx`, `apps/v4/registry/bases/radix/ui/dropdown-menu.tsx` (`DropdownMenuContent`, `DropdownMenuGroup`, `DropdownMenuItem`, `DropdownMenuSeparator`) | `SidebarMenuButton` memakai `w-full`, tinggi seragam, ukuran ikon tetap, tooltip saat collapsed, dan ukuran kotak ikon yang konsisten tanpa lebar teks tersembunyi. `DropdownMenu` mengelompokkan item dalam `Group` dengan `Separator` kondisional dan varian `default` vs `destructive` eksplisit per item. | Pola struktur saja; tidak menginstal Radix/shadcn baru. MIT. |
| [Radix UI Primitives](https://github.com/radix-ui/primitives) (`dropdown-menu`, `popper`, `focus-scope`) | Commit `c86dc05ec93f24ef1a1475d551124abd7335365a` (`packages/react/dropdown-menu/src/dropdown-menu.tsx`, MIT License) | `packages/react/dropdown-menu/src/dropdown-menu.tsx`, `packages/react/popper/src/popper.tsx`, `packages/react/focus-scope/src/focus-scope.tsx` | Positioning portal dengan `sideOffset`, `collisionPadding`, strategi `flip`/`shift`, batas tinggi viewport, focus restore saat close, Escape/arrow/typeahead. Seluruh pola tersebut sudah dipenuhi oleh Knowns `Menu` + `useFloating` yang terpasang. | Pola perilaku saja; zero dependency baru. MIT. |

Tidak ada kode upstream yang disalin mentah; tidak ada dependency baru.

## 5. Confirmed alignment root cause

Tiga akar masalah struktural terkonfirmasi dari pembacaan source aktif:

1. **Akar utama — `scrollbar-gutter: stable` asimetris di `SidebarContent`:**
   - `src/styles/knowns.css:96-99` mendefinisikan `.kn-scroll-auto { scrollbar-gutter: stable; }` dengan lebar scrollbar kustom `10px` (`::-webkit-scrollbar { width: 10px }`).
   - `src/components/ui/knowns/blocks/sidebar/sidebar.tsx:366` memasang `.kn-scroll-auto` pada `SidebarContent` dan hanya mereset `scrollbarGutter: "auto"` ketika `rail === true`.
   - Pada state **expanded** di browser dengan non-overlay scrollbar (Windows/Chromium/Firefox), `scrollbar-gutter: stable` **selalu memesan 10px kosong di sisi kanan saja** bahkan saat konten tidak overflow.
   - Dengan `width: 256px` dan padding luar `8px`, `New extraction`, `Extract`, `History`, `Inspiration`, dan `Recent` memiliki jarak visual **8px di kiri vs 18px di kanan** (ditambah `1px` inset border), sehingga seluruh kontainer item tampak **bergeser 5px ke kiri dari pusat** dan tidak sejajar dengan `SidebarHeader` maupun `SidebarFooter` (`8px / 8px`).
2. **Akar sekunder — dimensi & inset berlapis yang tidak konsisten:**
   - Tiga definisi lebar berbeda hidup bersamaan: `tokens.css` `--app-sidebar-width: 252px`, `AppSidebar` `width={256}` / default rail `56px`, dan `AdminSidebar` `width={248}` / rail `64px`.
   - `app-sidebar.css` menumpuk inset luar `8px` dengan padding anak `12px`, baris nav `36px`, ikon `16px`, gap `10px`, serta tidak memiliki aturan boot pre-hydration untuk `app-sidebar` (berbeda dari `admin-sidebar`).
3. **Cacat collapsed rail — label `<Fade>` masih memakan ruang flex & aksesibilitas link:**
   - Berbeda dari `admin-shell.css`, `app-sidebar.css` tidak menyembunyikan `[data-kn-sidebar-fade]` dengan `display: none` di mode rail, sehingga `<Fade>` tetap memicu `gap` dan ruang layout tersembunyi di samping ikon.
   - `ItemRow` di Knowns `sidebar.tsx` hanya meneruskan `aria-label={rail ? label : undefined}` ke `<button>`, bukan `<LinkAs>`, sehingga menyembunyikan `<Fade>` dengan `display: none` akan mengosongkan nama aksesibel link navigasi di mode rail (baik di workspace maupun admin).

## 6. Previous horizontal inset behavior

| Area (sebelum UI-33) | Padding luar | Padding dalam kontrol | Jarak efektif ke konten | Masalah |
| --- | --- | --- | --- | --- |
| Workspace `SidebarHeader` | `8px` kiri / `8px` kanan | Brand `12px` | `20px` kiri | Tidak sinkron dengan `SidebarContent` |
| Workspace `SidebarContent` | `8px` kiri / `8px + 10px gutter = 18px` kanan | `New`, nav, recent `12px` | `20px` kiri / `30px` kanan | Asimetris `10px` akibat `scrollbar-gutter: stable` |
| Workspace `SidebarFooter` | `8px` kiri / `8px` kanan | Plan & Account `12px` | `20px` kiri / `20px` kanan | Tidak sinkron dengan `SidebarContent` |
| Workspace rail (`56px`) | `8px` / `8px` | `12px` + `<Fade>` tidak `display: none` | `40px` kolom nominal terganggu `gap` | Risiko pergeseran ikon; `New` memakai `padding-inline: 12px` & `inline-flex` |
| Admin `SidebarContent` | `12px` kiri / `12px + 10px gutter = 22px` kanan | Brand `8px`, nav/back `10px`, account `8px` | Tidak seragam (`20px`/`22px`/`24px`) | Mewarisi `scrollbar-gutter: stable` dari `.kn-scroll-auto` |

## 7. New shared horizontal inset implementation

Satu sistem token dan stylesheet bersama (`src/styles/tokens.css`, `src/components/shell/sidebar-layout.ts`, dan `src/styles/sidebar-shared.css`) kini mengatur kedua sidebar (workspace dan admin) tanpa `margin` negatif, tanpa `translateX`, tanpa lebar item hardcoded `224px`, dan tanpa fork komponen Knowns:

- Token di `src/styles/tokens.css`:
  - `--app-sidebar-width: 248px`
  - `--app-sidebar-collapsed-width: 64px`
  - `--app-sidebar-inset: 12px`
  - `--app-sidebar-item-height: 40px`
  - `--app-sidebar-item-padding: 12px`
  - `--app-sidebar-item-gap: 12px`
  - `--app-sidebar-icon-size: 18px`
  - `--app-sidebar-item-radius: var(--radius-buttons)` (`8px`)
- Konstanta bersama di `src/components/shell/sidebar-layout.ts`: `SIDEBAR_WIDTH = 248`, `SIDEBAR_COLLAPSED_WIDTH = 64`, `SIDEBAR_ICON_SIZE = 18`.
- `src/styles/sidebar-shared.css` (unlayered agar mengesampingkan utility Tailwind Knowns tanpa mengedit utility internal):
  - Aturan pre-hydration boot CSS untuk **keduanya**: `[data-kn-sidebar-boot~=app-sidebar]` dan `[data-kn-sidebar-boot~=admin-sidebar]` menyetel `--kn-sb-collapsed: var(--app-sidebar-collapsed-width)`.
  - Hairline pemisah memakai `border-right: 0; box-shadow: inset -1px 0 0 var(--color-border-subtle);` sehingga frame tetap tepat `248px` / `64px` tanpa terpotong `1px`.
  - `SidebarHeader`, `SidebarContent`, dan `SidebarFooter` memakai satu `padding-inline: var(--app-sidebar-inset)` (`12px`).
  - `SidebarContent` menetapkan `scrollbar-gutter: auto;` sehingga ruang gutter kanan tidak pernah dipesan secara permanen saat tidak overflow; jika konten benar-benar overflow, scrollbar tipis `6px` (`border: 1px solid transparent`) dan `scrollbar-width: thin` dipakai.
  - Seluruh baris nav dan `[data-slot="sidebar-pill"]` memakai tinggi `40px`, radius `8px`, padding horizontal `12px`, gap `12px`, jarak antar-item `4px`, ikon `18px`, font `14px`.
  - Pada mode `[data-rail]`, `[data-kn-sidebar-fade]` diberi `display: none;`, padding horizontal kontrol di-nol-kan, dan `justify-content: center` diterapkan pada kolom `40px` (sumbu pusat `x = 32px`).

## 8. Actual implemented sidebar dimensions (source-derived)

Seluruh angka di bawah diturunkan dari CSS/source aktual (bukan klaim pengukuran pixel browser):

| Properti | Target UI-33 | Implementasi aktual (source-derived) | Status pengukuran browser |
| --- | --- | --- | --- |
| Expanded sidebar width | 248px | `248px` (`SIDEBAR_WIDTH` / `--app-sidebar-width`) | NOT VERIFIED (pending manual) |
| Shared horizontal inset | 12px | `12px` kiri & kanan (`--app-sidebar-inset`) | NOT VERIFIED |
| Available content width (tanpa overflow) | 224px | `width: 100%` di dalam `248px - 2×12px = 224px` | NOT VERIFIED |
| New extraction width / height | 100% / seragam | `width: 100%`, `height: 40px`, `padding-inline: 12px`, `gap: 12px` | NOT VERIFIED |
| Main navigation item width / height | 100% / 40px | `width: 100%`, `height: 40px` | NOT VERIFIED |
| Navigation icon size | 18px | `18px` (`SIDEBAR_ICON_SIZE` / `--app-sidebar-icon-size`) | NOT VERIFIED |
| Icon-to-label gap | 12px | `12px` (`--app-sidebar-item-gap`) | NOT VERIFIED |
| Navigation item radius | 6–8px | `8px` (`--radius-buttons`, termasuk `sidebar-pill`) | NOT VERIFIED |
| Navigation item internal horizontal padding | ~12px | `12px` (`--app-sidebar-item-padding`) | NOT VERIFIED |
| Gap between navigation items | ~4px | `4px` (`--spacing-4`) | NOT VERIFIED |
| Gap between New extraction & nav | 20–24px | `20px` (`--spacing-20`) | NOT VERIFIED |
| Collapsed sidebar width | 64px | `64px` (`SIDEBAR_COLLAPSED_WIDTH` / `--app-sidebar-collapsed-width`) | NOT VERIFIED |
| Collapsed interactive item area | 40×40px | `width: 100%` (`64px - 2×12px = 40px`), `height: 40px` | NOT VERIFIED |
| Collapsed icon size | 18px | `18px` (`BrandLogo` mark tetap `20px` untuk keterbacaan optik) | NOT VERIFIED |
| Main nav / dropdown labels | 14px | `14px` (`--text-body-sm`) | NOT VERIFIED |
| Recent title / secondary label | 13–14px / 12px | `13px` title / `12px` secondary (`--text-caption`) | NOT VERIFIED |
| Section labels | 12px | `12px` (`--text-caption`) | NOT VERIFIED |
| Account trigger height / horizontal pad | Lebar footer penuh | `min-height: 44px` expanded (`40px` rail), `padding: 6px 12px` (`0` rail) | NOT VERIFIED |
| Account dropdown width | 240–280px | `248px` (`max-width: calc(100vw - 16px)`) | NOT VERIFIED |
| Dropdown item height / pad / gap / radius | 36–40px / 10–12px / 10–12px / 8–10px | `min-height: 36px`, `padding: 6px 10px`, `gap: 10px`, outer `10px`, header `12px`, group `4px` | NOT VERIFIED |

## 9. New extraction alignment

- Tombol ungu `.button-primary.app-sidebar__new` dipertahankan identitas visualnya.
- Wrapper `Tooltip` kini konsisten `className="flex w-full"` di mode expanded maupun collapsed (sebelumnya `inline-flex` di rail).
- Expanded: `width: 100%`, `height: 40px`, `padding-inline: 12px`, `gap: 12px`, ikon `Plus` `18px` (`x = 24..42px`), label `14px` (`x = 54px`), sejajar optik penuh dengan item navigasi utama.
- Collapsed: `40×40px`, `padding-inline: 0`, `justify-content: center`, ikon `18px` terpusat pada `x = 32px`, `aria-label` + `Tooltip` dipertahankan.
- Perilaku tombol (`startNewExtraction`: reset composer & navigasi `/scrape`, tanpa membuat job atau mereservasi kredit) tidak diubah.

## 10. Main navigation alignment

- Item utama dipertahankan: `Extract` (`/scrape`), `History` (`/scrape/history`), `Inspiration` (`/inspiration`). `Settings` dan `Billing` tidak dipindahkan ke navigasi utama.
- Expanded: `width: 100%`, `height: 40px`, `padding-inline: 12px`, `gap: 12px`, ikon `18px` (`x = 24..42px`), label rata kiri (`x = 54px`), radius `8px`, active surface netral (`[data-slot="sidebar-pill"]` ikut `8px`).
- Hover/focus/active tidak mengubah lebar atau posisi (ring fokus `inset`, background tanpa border).
- Collapsed: `40×40px` terpusat pada `x = 32px`, `[data-kn-sidebar-fade]` disembunyikan (`display: none`), dan `aria-label={rail ? label : undefined}` diteruskan ke `<LinkAs>` sehingga screen reader membaca label tepat satu kali dan tooltip tetap aktif.

## 11. Recent extraction alignment

- Label bagian `Recent` diselaraskan ke `padding: 0 12px` (`x = 24px`) dan `font-size: 12px`.
- Setiap baris memakai `gap: 12px`, `padding: 7px 36px 7px 12px`, radius `8px`, dan kolom ikon `.app-recent__icon` lebar `18px` (ikon mode `16px` terpusat di dalam kolom `18px` tersebut), sehingga judul (`13px`) dan label mode sekunder (`12px`) tepat sejajar pada `x = 54px`.
- Ruang kanan `36px` tetap dipesan untuk tombol hapus (`24×24px` di `right: 6px`), sehingga kemunculan tombol saat hover/focus tidak pernah menggeser lebar atau teks baris.
- Data aktual, urutan, batas `RECENT_LIMIT = 5`, navigasi, dialog konfirmasi `DeleteDialog`, cache invalidation, dan penutupan otomatis mobile sheet dipertahankan utuh.

## 12. Sidebar header and footer alignment

- **Header:** tinggi minimum `56px` (`padding-block: 8px` + brand `40px` = `56px`), sejajar dengan `AppHeader`/`AdminHeader`. Brand menggunakan `BrandLogo` asli tanpa card tambahan: expanded `padding-inline: 12px` (logo mulai di `x = 24px`), collapsed `40×40px` terpusat dengan mark kompak `20px` (rasio aspek terjaga).
- **Footer:** `padding-inline: 12px` sama dengan header & content. `.app-plan` dan `.app-plan__unavailable` memakai `padding-inline: 12px` (`x = 24px`). Rail popover trigger `.app-plan__rail-trigger` berukuran `100% × 40px` dengan ikon `Coins` `18px` terpusat di `x = 32px`. Data billing/entitlement aktual dan semantik akuntansi kredit tidak diubah.

## 13. Expanded state behavior

Seluruh bagian (`Header`, `New extraction`, `Extract`, `History`, `Inspiration`, `Recent`, `Plan/Credits`, `Account trigger`) berbagi outer inset `12px` kiri/kanan dengan kotak konten nominal `224px` tanpa `scrollbar-gutter: stable`. Sumbu ikon/mark/avatar berada pada `x = 24px` dan sumbu label berada pada `x = 54px`.

## 14. Collapsed state behavior

Rail desktop berukuran `64px` (pre-hydration boot CSS mencegah flash `56px`). Dengan inset `12px`, seluruh elemen interaktif menempati kotak `40×40px` dengan pusat horizontal `x = 32px`:
- `BrandLogo` (`20px` mark)
- `New extraction` (`18px` `Plus`)
- `Extract`, `History`, `Inspiration` (`18px` icons; label tersembunyi `display: none` + `aria-label` aktif)
- `SidebarPlan` (`18px` `Coins` + popover)
- `AccountMenu` (`28px` initials avatar + dropdown)
`AppRecent` tetap disembunyikan di mode rail. `SidebarProvider` persistence (`app-sidebar:collapsed`), `Cmd/Ctrl+B`, dan `SidebarTrigger` dipertahankan penuh.

## 15. Account trigger refinement

- Expanded: avatar inisial `28px` (terpusat vertikal) + `session.email` (truncation `text-overflow: ellipsis; white-space: nowrap`) + `ChevronDown` (`flex: none`), lebar penuh footer, `padding: 6px 12px`, radius `8px`, `min-height: 44px`. Hover/open tidak mengubah geometri (caret berputar `180deg`).
- Collapsed: `100% × 40px`, avatar terpusat horizontal & vertikal, email/caret `display: none`, `aria-label` + `Tooltip` aktif. Atribut `title` duplikat pada trigger rail dihapus agar tidak menumpuk di atas `Tooltip` kustom.
- `SessionIdentity` tidak diperluas secara global (sesuai kontrak `readAccountSummary` pada UI-31).

## 16. History dropdown removal

Dihapus dari `src/components/shell/account-menu.tsx`:
- Import `History as HistoryIcon` dari `lucide-react`.
- Entry menu `{ id: "history", ... }`.
- Cabang `if (item.id === "history")` pada `onSelect`.

Tidak disentuh: route `/scrape/history`, halaman History, navigasi utama `History` di `AppSidebar`, `copy.navigation.history`, server functions, dan data history.

Struktur dropdown aktual setelah UI-33:
- **Authorized administrator (`isAdmin === true`):** header `Signed in as` + email | Group 1: `Settings`, `Billing` | Separator | Group 2: `Admin console` | Separator | Group 3: `Sign out` (3 group, 2 separator).
- **Ordinary user (`isAdmin === false`):** header `Signed in as` + email | Group 1: `Settings`, `Billing` | Separator | Group 2: `Sign out` (2 group, 1 separator).
Tidak ada badge admin, label role, group kosong, atau separator berurutan. Email panjang dibungkus dengan `overflow-wrap: anywhere` dan dilengkapi `title={session.email}`.

## 17. Sign out styling

- `danger: true` dihapus dari item `Sign out` di `src/components/shell/account-menu.tsx` dan diselaraskan pada `src/features/admin/components/admin-sidebar.tsx`.
- Tampilan teks & ikon `Sign out` kini netral identik dengan item menu lain (`text-popover-foreground`, ikon `text-muted-foreground`, highlight hover netral).
- `onSelect` di `AccountMenu` memeriksa `if (item.id === "signout")` secara eksplisit.
- Pending spinner, duplicate-submit guard (`signingOutRef`), error footer (`role="alert"`), cache clearing, dan navigasi pasca-logout dipertahankan penuh.
- Styling destruktif global (`.button-destructive`, `.app-recent__delete:hover`, `DeleteDialog`) tidak diubah.

## 18. Administrator menu authorization

- `src/features/admin/auth.server.ts`, `src/features/admin/services/server-fn.ts`, `src/routes/_app.tsx`, dan konfigurasi `ADMIN_EMAILS` tidak disentuh.
- Item `Admin console` tetap hanya dirender ketika loader server `loadAdminAccess()` mengembalikan `status === "allowed"`. Untuk user biasa, tidak ada item, group kosong, maupun separator tambahan.
- Pemindaian client bundle (`dist/client/assets/*.js`) mengonfirmasi `NO_ADMIN_SECRET_LEAK` (`ADMIN_EMAILS`, `adminAllowlistMatcher`, `isAdminIdentity` tidak ada di bundle client).

## 19. Administrative sidebar regression considerations

- `AdminSidebar` kini berbagi `SIDEBAR_WIDTH`, `SIDEBAR_COLLAPSED_WIDTH`, `SIDEBAR_ICON_SIZE`, token `--app-sidebar-*`, dan stylesheet `src/styles/sidebar-shared.css` (sekaligus memperbaiki `scrollbar-gutter: stable` yang sebelumnya ikut aktif di `AdminSidebar` dan menyelaraskan brand/group/nav/back/account ke inset `12px` + `12px` yang seragam).
- Konfigurasi navigasi admin tetap terpisah sepenuhnya (`Overview`, `Users`, `Payments`, `Extraction jobs`, `Back to workspace`, `AdminAvatar`), dan public marketing navbar tidak disentuh.
- `AdminAccountFooter` memakai panel `.sidebar-account-menu__panel` dan class trigger bersama `.sidebar-account-trigger` / `.sidebar-account-trigger__caret` di `src/styles/sidebar-shared.css` (lebar `248px`, `Sign out` netral, `title={admin.email}` pada identitas header, tanpa duplikasi CSS trigger di `account-menu.css` maupun `admin-sidebar-account.css`).
- `admin-shell-ui.test.tsx` (7/7) dan `admin-routes.test.ts` (5/5) lolos tanpa regresi.

## 20. Responsive behavior

- **Desktop (≥1024px):** expanded `248px`, collapsed `64px`, konten utama `SidebarInset` menyesuaikan secara fleksibel (`min-width: 0; flex: 1 1 auto`).
- **Tablet/Mobile (<1024px):** `SidebarSheet` native `<dialog>` tetap memakai lebar adaptif `w-[min(18rem,calc(100dvw-3rem))]` dengan inset kiri/kanan `12px` yang sama; header diberi batas `max-w-[calc(100%-3rem)]` agar tidak bertabrakan dengan tombol tutup `44×44px`.
- Dropdown `.sidebar-account-menu__panel` diberi `max-width: calc(100vw - 16px)` dan portal `useFloating` dengan margin viewport `8px` sehingga aman di dekat tepi layar.

## 21. Accessibility considerations

- Perbaikan bug aksesibilitas di `src/components/ui/knowns/blocks/sidebar/sidebar.tsx`: cabang `<LinkAs>` pada `ItemRow` kini menerima `aria-label={rail ? label : undefined}` sehingga seluruh link rail (`Extract`, `History`, `Inspiration`, `Overview`, `Users`, `Payments`, `Extraction jobs`) tetap memiliki nama aksesibel meski `<Fade>` memakai `display: none` (tanpa pengumuman ganda).
- `SidebarGroup` admin mempertahankan `aria-labelledby` ke `<span id="{id}-l">` yang tetap ada di DOM.
- Fokus keyboard (`Escape` menutup menu dan mengembalikan fokus ke trigger), navigasi panah/typeahead, `aria-current="page"`, tooltip rail, dan `prefers-reduced-motion` dipertahankan penuh.

## 22. Modified files

**Baru:**
- `src/components/shell/sidebar-layout.ts` (4 baris) — konstanta dimensi sidebar bersama.
- `src/styles/sidebar-shared.css` (186 baris) — aturan bersama frame, pre-hydration boot, inset, `scrollbar-gutter: auto`, nav geometry, rail centering, dan panel dropdown akun.
- `src/styles/account-menu.css` (120 baris) — ekstraksi style trigger/identitas `AccountMenu` (menurunkan `app-sidebar.css` dari 410 baris menjadi 234 baris).
- `docs/UI-33-sidebar-and-account-menu-refinement.md` — laporan ini.

**Diubah:**
- `src/components/ui/knowns/blocks/sidebar/sidebar.tsx` — `aria-label` opsional pada `LinkComponent` dan `<LinkAs>` saat mode rail.
- `src/styles/tokens.css` — `--app-sidebar-width: 248px` dan token `--app-sidebar-*`.
- `src/styles/globals.css` — import `./sidebar-shared.css` dan `./account-menu.css`.
- `src/styles/app-sidebar.css` — ritme vertikal, `New extraction` `40px`, tipografi `Recent` `12px`, kolom ikon `18px`, gap `12px`.
- `src/styles/app-sidebar-plan.css` — padding `12px`, rail trigger `40px`, radius `8px`.
- `src/styles/admin-shell.css` & `src/styles/admin-sidebar-account.css` — memakai token & `sidebar-shared.css`, menghapus token `--admin-sidebar-*`/`--admin-nav-*` duplikat, padding `12px` seragam.
- `src/components/shell/app-sidebar.tsx`, `app-sidebar-plan.tsx`, `app-recent.tsx` — konstanta bersama, ikon `18px` (`16px` pada recent), wrapper tooltip `New extraction` `flex w-full`, `"aria-label"` pada `SidebarRouterLinkProps`.
- `src/components/shell/account-menu.tsx` — hapus `History`, hapus `danger: true` pada `Sign out`, `if (item.id === "signout")`, `width={SIDEBAR_WIDTH}`, `sidebar-account-menu__panel`, `title={session.email}`.
- `src/features/admin/components/admin-sidebar.tsx` — konstanta bersama, `aria-label` pada `AdminSidebarLinkProps`, hapus `danger: true` pada `Sign out`, `width={SIDEBAR_WIDTH}`, `sidebar-account-menu__panel`, `title={admin.email}`.
- `src/components/shell/app-sidebar.test.tsx`, `src/features/auth/components/auth-ui.test.tsx`, `src/features/admin/components/admin-shell-ui.test.tsx` — test regresi geometri `248px`/`64px`, label rail, `Ctrl+B` persistence, ketiadaan `History` di dropdown, jumlah group/separator, dan styling netral `Sign out`.

## 23. Technical verification results

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| `bunx --no-install tsc --noEmit` | **PASS** | Exit `0` (awal dan rerun setelah perapihan Biome) |
| `bunx --no-install biome check <17 touched/new files>` | **PASS** | Run awal 2 error format + 1 warning `noDescendingSpecificity`; setelah diperbaiki, `biome check src/styles/sidebar-shared.css src/components/shell/app-sidebar.test.tsx` Exit `0` (0 error, 0 warning; `knowns` dikecualikan oleh `biome.json`) |
| `bunx --no-install vitest run` (6 file: `app-sidebar`, `auth-ui`, `admin-shell-ui`, `admin-routes`, `guards`, `design-tokens`) | **PASS** | 6 file, 37 test passed (`127.28s`); rerun `app-sidebar.test.tsx` pasca-format: 7/7 passed (`18.77s`). Peringatan jsdom `HTMLCanvasElement.getContext` / `scrollTo` bersifat pre-existing pada lingkungan test |
| `bun run build` | **PASS** | Exit `0` (`1.15s` client+SSR); warning pre-existing `/images/agents/provider-bottom-glow.svg` tidak berubah |
| Verifikasi CSS terkompilasi (`dist/client/assets/globals-*.css`) | **PASS** | `--app-sidebar-width:248px`, `--app-sidebar-collapsed-width:64px`, `--app-sidebar-inset:12px`, `scrollbar-gutter:auto`, `sidebar-account-menu__panel`, `.admin-sidebar-sheet .admin-sidebar__nav`, `.app-recent__meta` (`var(--text-caption)`), `.app-sidebar__new`, serta `[data-kn-sidebar-boot~=app-sidebar]` dan `[data-kn-sidebar-boot~=admin-sidebar]` ter-emit |
| Regex secret scan (`dist/client/assets/*.js`) | **PASS** | `NO_ADMIN_SECRET_LEAK` |
| Batas ukuran file (≤400 baris) | **PASS** | Semua 17 file yang diubah/ditambahkan berada di rentang 4–359 baris |
| Automated screenshot Browser QA | **NOT VERIFIED** | Sengaja tidak dijalankan sesuai aturan fase UI-33 |
| Repo-wide `bun run lint` | **NOT VERIFIED** | Tidak dijalankan karena error pre-existing di `.agents/skills` & `use-typewriter.ts` (sesuai FIX-11/UI-32) |

## 24. Deviations from the visual specification

| Aspek | Target UI-33 | Aktual | Alasan |
| --- | --- | --- | --- |
| Compact brand mark saat collapsed | `18px` ikon | `20px` mark | Mempertahankan geometri optik `BrandLogo` (UI-14) dan konsistensi dengan UI-32. |
| `.app-plan__action` hover pill | Rata footer | `margin-left: -8px; padding: 0 8px` dipertahankan | Teks tetap mulai tepat di `x = 24px` (sejajar dengan konten footer); bukan offset untuk menyembunyikan cacat layout, dan mempertahankan desain link yang sudah ada (§11). |
| `Sign out` di `AdminSidebar` | Scope utama workspace | Ikut dinetralkan | `Sign out` adalah aksi sesi, bukan penghapusan data destruktif; menjaga konsistensi antar kedua shell (§16 & §18). |
| `scrollbar-gutter` saat benar-benar overflow | Tidak bergeser | `scrollbar-gutter: auto` + scrollbar `6px` | Menghilangkan pergeseran permanen `10px` saat tidak overflow (kasus normal) sambil menjaga lebar penuh `224px` sejajar header/footer; pada viewport sangat pendek scrollbar tipis muncul hanya saat dibutuhkan. |

## 25. Pending manual visual acceptance

Pemilik perlu memverifikasi langsung di aplikasi yang berjalan:

- **Expanded sidebar:** `New extraction`, `Extract`, `History`, dan `Inspiration` memiliki jarak kiri/kanan simetris (`12px` / `12px`), lebar & tinggi sama (`40px`), ikon sejajar satu kolom, label sejajar satu kolom, baris `Recent` & footer rata (termasuk saat tombol trash muncul di hover/focus), tidak ada pergeseran horizontal yang tidak dijelaskan.
- **Collapsed sidebar (`64px`):** ikon `New extraction`, `Extract`, `History`, `Inspiration`, `Coins`, avatar akun, dan active state semuanya terpusat pada satu sumbu; tooltip terbaca; tidak ada teks tersembunyi/ganda atau flash `56px` saat reload.
- **Account dropdown:** `History` absen; `Settings` dan `Billing` berfungsi; `Admin console` hanya tampil untuk admin sah dan user biasa tidak memiliki separator/group kosong; `Sign out` netral (tidak merah); email panjang tidak merusak menu; posisi portal di dekat tepi viewport benar.
- **Regression:** sidebar admin UI-32 tetap rapi & selaras, area konten workspace tidak berubah, drawer mobile dapat digunakan tanpa overflow horizontal dokumen, dan aksi destruktif (`Delete extraction`, `DeleteDialog`, `.button-destructive`) tetap memakai styling merah semantik.

## 26. Remaining limitations

- Penerimaan visual & interaksi browser manual (termasuk pengukuran pixel aktual dan uji overflow saat tinggi viewport sangat pendek) masih berstatus **NOT VERIFIED**.
- Live Google OAuth & `ADMIN_EMAILS` produksi tidak diuji dalam fase ini.
- Warning build pre-existing `/images/agents/provider-bottom-glow.svg` dan lint repo-wide di luar scope tidak diubah.
- Jika daftar `Recent` atau grup masa depan membuat `SidebarContent` melampaui tinggi viewport pada browser dengan scrollbar non-overlay, scrollbar tipis `6px` tetap mengambil `6px` di sisi kanan hanya selama overflow terjadi.

## 27. Commit hashes

- `ceaf3b7` — `fix(sidebar): keep accessible link names in collapsed rail`
- `f603809` — `refactor(sidebar): unify workspace and admin sidebar layout system`
- `4049c05` — `fix(account-menu): remove History item and neutralize Sign out`
- `5757f5b` — `test(sidebar): cover 248/64px geometry, rail labels, and account menu`
- `c4ec069` — `docs(ui-33): record sidebar and account menu refinement report`
- **Addendum penutupan audit (`770b91e`):**
  - Menyatukan CSS trigger akun bersama (`.sidebar-account-trigger` dan `.sidebar-account-trigger__caret`) di `src/styles/sidebar-shared.css` (dipakai `AccountMenu` dan `AdminAccountFooter`, dengan selector rail `:is(.account-menu, .admin-account)[data-rail="true"] .sidebar-account-trigger`).
  - Menambahkan `src/components/shell/account-menu.test.tsx` (4/4 PASS): `resolveActiveNav`, `SidebarPlan` expanded & rail `Coins` popover, `AccountMenu` mode `rail={true}` dengan email panjang + sukses Sign out, serta mobile sidebar drawer (`SidebarSheet` open + `Close`).
  - Melengkapi commit SHA terpin upstream `shadcn/ui` (`00d00f6a6c64c5854dcfa5be1351d9f00c57383c`) dan `Radix UI Primitives` (`c86dc05ec93f24ef1a1475d551124abd7335365a`).
  - Mencatat bahwa `title={summary}` dipertahankan secara sengaja pada tombol rail `Coins` (`app-sidebar-plan.tsx`) karena memakai `Popover`, bukan `Tooltip`; serta hasil `bun run knip` (exit 1 hanya dari temuan pre-existing; `resolveActiveNav` kini dipakai langsung oleh test).
- **Status remote:** tidak di-push (`main` berada di depan `origin/main` sesuai instruksi §28 `docs/prompts/p3.md`: *"Do not automatically push."*). Perubahan `docs/prompts/p2.md`, `p3.md`, dan `p4.md` milik user tetap tidak di-commit.

## 28. Overall implementation status

- **Implementasi UI-33:** **COMPLETE**
- **Verifikasi teknis (typecheck, Biome terarah, unit/regression test, production build, CSS & secret checks):** **PASS**
- **Acceptance visual manual di browser:** **PENDING / NOT VERIFIED**
- **Lanjut ke UI-34?** Tidak dilakukan otomatis sesuai §22 & §28.
