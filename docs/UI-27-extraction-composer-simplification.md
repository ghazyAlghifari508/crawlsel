# UI-27 — Extraction Composer Simplification & Visual Refinement

Status implementasi: **COMPLETE (non-browser)** — perubahan layout composer workspace, relokasi Options, credit estimate kompak, responsive alignment, cleanup CSS, dan test terkait sudah diterapkan serta lolos typecheck, targeted lint, targeted test, dan production build. Audit lanjutan menemukan dan memperbaiki satu risiko nyata: pada mode Crawl Website di desktop, credit estimate panjang sempat berpotensi mendorong tombol submit ke baris baru karena flex-basis max-content; `workspace-composer__actions` dan `.workspace-cost-line` kini memakai `flex: 1 1 0` sehingga teks credit yang wrap tetap berbagi baris dengan Options dan submit. Verifikasi visual/interaktif manual di browser tidak dilakukan dan tetap ditandai **NOT VERIFIED**. FIX-06 tidak dimulai.

## 1. Initial repository state

- Branch: `main`, HEAD `4f6db09 docs(ui-26): record full test suite result`, remote `origin` ada (`origin/main` di SHA yang sama).
- Working tree awal memiliki perubahan user-owned pada `docs/prompts/p1.md`, `docs/prompts/p2.md`, dan `docs/prompts/p3.md`. Ketiga file tersebut dipertahankan, tidak diubah, dan tidak ikut di-commit.
- Tidak ada perubahan user-owned lain di luar `docs/prompts/` pada saat inspeksi awal.

## 2. Existing composer architecture

- Route workspace aktif: `src/routes/_app.scrape.index.tsx` → `WorkspaceView` (`src/features/scrape/components/workspace/workspace-view.tsx`) → `ComposerTabs` + `WorkspaceForm`.
- `WorkspaceForm` (`src/features/scrape/components/workspace/workspace-form.tsx`) memegang URL input, state `settingsByMode`, disclosure `advancedOpen`, validasi, credit estimate, dan submission. `WorkspaceForm` hanya dipakai oleh `WorkspaceView` dan test terkait.
- `AdvancedPanel` (`src/features/scrape/components/workspace/advanced-panel.tsx`) sebelumnya merender trigger Options dan body settings dalam satu wrapper. Body memakai schema-driven `ParameterGroup` berdasarkan `ADVANCED_PARAMETER_GROUPS[mode]`.
- `WorkspaceCostEstimateLine` (`src/features/billing/components/workspace-credit-bar.tsx`) adalah satu-satunya konsumen tampilan credit estimate workspace dan memakai `estimateExtractionCredits` dari `src/features/billing/catalog.ts`.
- Landing page (`src/features/landing/components/extraction-composer.tsx`, dipakai oleh `landing-hero.tsx` dan `inspiration-extraction.tsx`) memakai implementasi terpisah. Landing hanya berbagi `ComposerTabs`, `useComposerFocusContour`, `composer-config.ts`, dan CSS global `.composer*` (`src/styles/composer.css`, `src/styles/composer-tabs.css`); landing tidak memakai `WorkspaceForm`, `AdvancedPanel`, atau `workspace-composer.css`.
- CSS khusus workspace berada di `src/styles/workspace-composer.css` dan diimpor setelah `composer.css` serta `composer-tabs.css`.

## 3. Identified causes of excessive visual layering

- `.workspace-composer__url` memiliki `border-bottom`, sehingga URL input terpisah dari area bawah.
- `AdvancedPanel` merender baris trigger Options sebagai layer tersendiri di antara URL input dan footer.
- `.workspace-composer__footer` memiliki `border-top` dan menjadi baris footer penuh berisi credit estimate (`flex: 1 1 260px`) dan tombol submit.
- `.advanced-panel__footer` di dalam body settings juga memiliki `border-top` tambahan.
- Hasilnya composer collapsed terdiri dari tiga layer bertumpuk dengan dua separator horizontal, ditambah footer yang terasa terpisah dari field URL.

## 4. Updated composer layout

Struktur internal `WorkspaceForm` sekarang:

```
form.composer__body.workspace-composer
├── fieldset.workspace-composer__fieldset
│   ├── div.composer__url.workspace-composer__url      (URL icon, protocol, input)
│   ├── notice (sessionExpired / unavailable bila ada)
│   └── AdvancedPanelBody (hanya dirender saat advancedOpen)
└── div.workspace-composer__footer                     (bottom action row)
    ├── AdvancedPanelTrigger (kiri, hanya bila groups.length > 0)
    └── div.workspace-composer__actions                (kanan)
        ├── WorkspaceCostEstimateLine
        └── button.button-primary.workspace-composer__submit
```

- `workspace-composer__url` sekarang `padding: 20px 22px 0` tanpa `border-bottom`.
- `workspace-composer__footer` sekarang `display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 22px 18px` tanpa `border-top`.
- `workspace-composer__actions` mengelompokkan credit estimate dan submit button dengan `gap: 12px`, `margin-left: auto`, `min-width: 0`, `max-width: 100%`, dan `flex-wrap: wrap`.
- Spacing mengikuti skala yang ada: padding horizontal 22px (20px di mobile), padding atas URL 20px, gap antar baris 12px, padding bawah 18px, tinggi tombol existing 36px.
- URL input, protocol treatment, placeholder, ikon, dan perilaku input tidak diubah.

## 5. Options disclosure changes

- `AdvancedPanel` dipecah menjadi dua komponen presentasional di file yang sama:
  - `AdvancedPanelTrigger`: tombol nyata di dalam `<h2 className="advanced-panel__heading">`, mempertahankan `aria-expanded`, `aria-controls`, ikon slider, label `Options`, chevron rotasi, dan kelas existing. Trigger sekarang berada di kiri bottom action row dan menerima `disabled` saat `pending || !available` (mempertahankan perilaku fieldset disabled sebelumnya).
  - `AdvancedPanelBody`: merender `ParameterGroup`, URL filter bila group `scope` ada, dan tombol reset. Body hanya di-mount saat `advancedOpen === true`, dengan `id` dari `useId()` di `WorkspaceForm`.
- Body settings ditempatkan di antara URL input dan bottom action row di dalam composer, dengan margin `12px 22px 0` (mobile `12px 16px 0`), padding 16px, border/background existing. Tidak ada wrapper `.advanced-panel` kosong saat collapsed.
- State `advancedOpen`, `settingsByMode`, `fieldIssues`, dan reset saat mode berubah tetap di `WorkspaceForm`; menutup disclosure tidak mereset nilai opsi. Mode switch tetap menutup disclosure dan membersihkan field issues seperti sebelumnya.
- Tidak ada modal, drawer, halaman settings baru, atau opsi baru.

## 6. Credit estimate placement

- `WorkspaceCostEstimateLine` dirender langsung di kiri tombol submit di dalam `.workspace-composer__actions`, bukan footer full-width.
- Label fixed-cost diturunkan dari `estimateExtractionCredits(...)` / `EXTRACTION_CREDIT_COSTS` di catalog:
  - HTML: `2 credits` (catalog `html.credits = 2`).
  - DESIGN.md: `5 credits` (catalog `design.credits = 5`).
  - Images: `3 credits` (catalog `images.credits = 3`).
- Crawl Website tetap memakai estimasi dinamis berdasarkan `maxPages` dan `reservedCredits` dari catalog; teks reservasi memakai `EXTRACTION_CREDIT_COSTS.crawl.creditsPerPage` (1 credit per completed page; unused credits returned).
- Link `Exceeds ... cap` dan `Need ... credits` tetap dirender seperti sebelumnya.
- Informasi AI enrichment untuk DESIGN.md tetap tersedia sebagai `title` pada label kompak.
- Tidak ada perubahan pada credit cost, reservation, settlement, refund, insufficient-credit handling, maupun subscription limits.

## 7. Preserved functionality for all four modes

- `COMPOSER_MODE_ORDER`, `COMPOSER_TAB_LABELS`, `COMPOSER_ACTION_LABELS`, dan `ComposerTabs` tidak diubah.
- Label submit tetap mengikuti konfigurasi existing: `Scrape HTML`, `Generate DESIGN.md`, `Scrape images`, `Start crawling`.
- Semua `ADVANCED_PARAMETER_GROUPS[mode]`, default settings, validasi parameter, payload submission, dan `ParameterGroup` tidak diubah.
- URL normalization (`splitUrlInput`/`joinUrlInput`), `required`, `maxLength`, `aria-invalid`, disabled state, pending state, duplicate-submit guard, `requestKey`, navigasi sukses, expired-session handling, dan insufficient-credit handling tidak diubah.
- Satu submit handler tetap di `WorkspaceForm`; tidak ada handler kedua.
- Test existing yang relevan (`workspace-auth.test.tsx`, `pricing-workspace.test.tsx`, `catalog.test.ts`) tetap lolos. Assertion credit estimate di `pricing-workspace.test.tsx` diperbarui dari teks lama `Estimated cost: 5 credits` ke label kompak baru `5 credits` sesuai kontrak UI-27; perilaku submission/402 tidak dilemahkan.

## 8. Responsive behavior

- Desktop: URL input memenuhi baris pertama; footer menempatkan Options di kiri dan grup credit + submit di kanan; tidak ada baris ketiga permanen. `.workspace-composer__actions` memakai `flex: 1 1 0` dan `.workspace-cost-line` memakai `flex: 1 1 0`, sehingga teks Crawl yang panjang menyusut dan wrap di dalam ruang tersisa tanpa memindahkan tombol submit ke baris baru.
- Workspace sempit / sidebar expanded: footer dan `.workspace-composer__actions` memakai `flex-wrap`, `min-width: 0`, `max-width: 100%`; teks crawl dapat wrap (`overflow-wrap: anywhere`); tombol memakai `min-width: min(140px, 100%)` dan `max-width: 100%` sehingga label mode panjang tetap terkandung.
- Mobile `max-width: 599px`: padding URL `16px 16px 0`, padding footer `12px 16px 16px`, body settings margin inline 16px, `.workspace-composer__actions` menjadi baris penuh `flex: 1 1 100%` dengan credit di kiri dan submit di kanan; wrap alami tetap aktif untuk layar sangat sempit.
- Credit estimate selalu dirender dan tidak disembunyikan pada breakpoint.

## 9. Landing page compatibility

- Landing dan `/scrape` tidak memakai komponen yang sama; landing memakai `ExtractionComposer`, workspace memakai `WorkspaceView` + `WorkspaceForm`.
- Tidak ada perubahan pada `ExtractionComposer`, `ComposerAction`, `ComposerModeOptions`, `landing-hero.tsx`, `composer.css`, `composer-tabs.css`, atau CSS landing lain.
- Perubahan CSS hanya pada selector workspace-specific di `workspace-composer.css` dan `WorkspaceCostEstimateLine` yang hanya dipakai workspace. Landing page tidak terpengaruh.
- Tidak ada duplikasi composer baru yang dibuat.

## 10. Modified and removed code

**Diubah**

- `src/features/scrape/components/workspace/workspace-form.tsx` — memindahkan trigger Options ke bottom row, merender body settings secara kondisional di antara URL dan footer, menambahkan wrapper `.workspace-composer__actions`.
- `src/features/scrape/components/workspace/advanced-panel.tsx` — memecah `AdvancedPanel` menjadi `AdvancedPanelTrigger` dan `AdvancedPanelBody`; menghapus wrapper `.advanced-panel`.
- `src/features/billing/components/workspace-credit-bar.tsx` — label credit fixed kompak dan teks crawl dinamis dari catalog.
- `src/styles/workspace-composer.css` — menghapus separator, merapikan padding/gap, menambah layout footer/actions responsif, `flex: 1 1 0` untuk actions/cost line agar crawl desktop tetap satu baris, cleanup reduced-motion chevron.
- `src/features/scrape/components/workspace/workspace-auth.test.tsx` — menambah test terarah untuk empat mode (label submit, credit estimate, Options expand/collapse, dan nilai opsi tetap tersimpan saat disclosure ditutup-buka).
- `src/features/billing/components/pricing-workspace.test.tsx` — menyesuaikan assertion label credit kompak.
- `docs/UI-27-extraction-composer-simplification.md` — laporan ini.

**Dihapus/disederhanakan**

- Class wrapper `.advanced-panel` dan CSS `.advanced-panel { padding: 4px 22px 12px; }`.
- `border-bottom` pada `.workspace-composer__url`.
- `border-top` pada `.workspace-composer__footer`.
- Rule lama `.workspace-composer__footer .workspace-cost-line { flex: 1 1 260px; justify-content: flex-start; }`.
- `border-top` dan `padding-top` pada `.advanced-panel__footer`.
- Mobile rule lama `.workspace-composer__submit { width: 100%; }` diganti layout actions responsif.

## 11. Acceptance criteria matrix

Keterangan: **PASS** = terimplementasi dan didukung bukti kode/CSS/test/check statis; **NOT VERIFIED** = membutuhkan pengukuran/interaksi manual browser yang belum dilakukan; **PARTIAL** = sebagian terverifikasi; **FAIL** = tidak terpenuhi.

### Visual composition

| Kriteria | Status | Bukti |
| --- | --- | --- |
| Composer uses one cohesive surface | PASS | Satu `form.composer__body.workspace-composer`; separator internal dihapus di `workspace-composer.css`; manual visual NOT VERIFIED. |
| Collapsed composer contains two primary rows on desktop | PASS | DOM collapsed hanya `workspace-composer__url` + `workspace-composer__footer`; `AdvancedPanelBody` conditional `advancedOpen`; CSS flex column. |
| Standalone Options row is removed | PASS | Wrapper `.advanced-panel` dihapus; trigger dirender di `.workspace-composer__footer`; grep `.advanced-panel` wrapper tidak ada. |
| Unnecessary internal horizontal separators are removed | PASS | Diff menghapus `border-bottom` URL, `border-top` footer, dan `border-top` advanced-panel footer; tersisa hanya border container body settings saat expanded. |
| URL input remains visually prominent | PASS | Input existing tetap `flex: 1; min-width: 0`, URL row padding `20px 22px 0`; desain input tidak diubah. |
| Options trigger appears at the bottom-left | PASS | `AdvancedPanelTrigger` adalah child pertama `.workspace-composer__footer`; actions di kanan dengan `margin-left: auto`. |
| Credit estimate appears immediately beside the submit action | PASS | `WorkspaceCostEstimateLine` dan tombol submit berada dalam `.workspace-composer__actions` dengan `gap: 12px`. |
| Existing integrated mode tabs remain intact | PASS | `composer-tabs.tsx`, `composer-tabs.css`, dan `composer-config.ts` tidak diubah. |
| Existing purple primary action styling is preserved | PASS | Tombol tetap `button-primary workspace-composer__submit`; `buttons.css` tidak diubah. |
| Composer remains appropriately compact | PASS | Struktur collapsed dua baris; padding/gap sesuai guidance (22px horizontal, 20px atas, 12px gap, 18px bawah); pengukuran visual manual NOT VERIFIED. |

### Functional behavior

| Kriteria | Status | Bukti |
| --- | --- | --- |
| All four extraction modes remain available | PASS | `COMPOSER_MODE_ORDER` (`html`, `design`, `images`, `crawl`) dan `ComposerTabs` tidak diubah; route meneruskan `ADVANCED_PARAMETER_GROUPS[mode]`; test `keeps mode-specific labels, credit estimates, and option values across all four modes` merender keempat mode dan PASS. |
| Existing mode switching behavior is preserved | PASS | `ComposerTabs`/`useTabIndicator` tidak diubah; logika reset disclosure di `WorkspaceForm` dipertahankan. |
| Existing extraction options remain functional | PASS | `AdvancedPanelBody` merender `ParameterGroup` dan URL filter yang sama; `workspace-auth.test.tsx` membuka Options dan memeriksa `aria-expanded="true"`. |
| Expanded settings are integrated into the composer | PASS | `AdvancedPanelBody` dirender di dalam `fieldset` antara URL dan footer dengan margin 12px 22px 0. |
| Collapsed settings do not occupy unnecessary space | PASS | Body hanya di-mount saat `advancedOpen`; tidak ada wrapper kosong atau divider saat collapsed. |
| Existing credit estimation logic is preserved | PASS | `estimateExtractionCredits` tetap dipakai; `catalog.test.ts` 4 tests PASS; `pricing-workspace.test.tsx` PASS untuk 5 credits dan 402 handling. |
| Existing URL validation is preserved | PASS | `splitUrlInput`, `joinUrlInput`, validasi, `required`, dan `aria-invalid` tidak diubah; test workspace-auth PASS. |
| Existing submission behavior is preserved | PASS | Satu `submit` handler, `submitScrape`, `requestKey`, dan navigasi sukses tidak diubah; test workspace-auth PASS. |
| Authentication and credit restrictions remain intact | PASS | `onUnauthenticated`/session-expired notice dan 402 insufficient-credit path tetap; test workspace-auth dan pricing-workspace PASS. |

### Responsive and code quality

| Kriteria | Status | Bukti |
| --- | --- | --- |
| Composer adapts to expanded and collapsed sidebar widths | PASS | Tidak ada lebar fixed; footer/actions memakai `flex-wrap`, `flex: 1 1 0`, `min-width: 0`, `max-width: 100%`, `margin-left: auto`; teks Crawl dapat wrap tanpa memindahkan submit ke baris baru; pengukuran visual dengan sidebar NOT VERIFIED. |
| Composer does not introduce horizontal overflow | NOT VERIFIED | Mitigasi statis: `min-width: 0`, `max-width: 100%`, `flex-wrap: wrap`, `overflow-wrap: anywhere`, `min-width: min(140px, 100%)`; pengukuran `scrollWidth` browser belum dilakukan. |
| Mobile controls remain usable | PASS | Media query 599px menata ulang actions menjadi baris penuh dengan wrap alami; credit dan tombol tetap dirender; interaksi mobile manual NOT VERIFIED. |
| Accessible keyboard focus remains available | PASS | `useComposerFocusContour` tetap; input mempertahankan fokus keyboard contour; trigger tetap button dengan `aria-expanded`/`aria-controls`; tombol mempertahankan focus-visible existing. |
| Reduced-motion preferences are respected | PASS | `@media (prefers-reduced-motion: reduce)` menonaktifkan animasi body dan transisi chevron; animasi tab existing tidak diubah. |
| Obsolete layout code is removed | PASS | Rule wrapper `.advanced-panel`, separator, dan rule footer lama dihapus; grep selector lama tidak menemukan wrapper/rule usang. |
| Landing page design is not unintentionally changed | PASS | Tidak ada perubahan file landing atau `composer.css`/`composer-tabs.css`; landing memakai `ExtractionComposer` terpisah. |
| No unrelated functionality is modified | PASS | Diff commit hanya menyentuh 5 file composer/test terkait; sidebar, auth, extraction engine, result views, DB, billing logic, dan deployment tidak disentuh. |
| Manual visual/interactive verification in browser | NOT VERIFIED | Di-skip sesuai instruksi UI-27; tidak ada automated screenshot Browser QA dan tidak ada live extraction credits yang dikonsumsi. |

## 12. Verification commands and actual results

| Command | Result | Evidence |
| --- | --- | --- |
| `bun run typecheck` | PASS | Exit 0, `tsc --noEmit`. |
| `bunx --no-install biome check src/features/scrape/components/workspace/workspace-form.tsx src/features/scrape/components/workspace/advanced-panel.tsx src/features/billing/components/workspace-credit-bar.tsx src/features/billing/components/pricing-workspace.test.tsx src/styles/workspace-composer.css` | PASS | Checked 5 files, no fixes/errors/warnings. |
| `bunx --no-install vitest run src/features/scrape/components/workspace/workspace-auth.test.tsx src/features/billing/components/pricing-workspace.test.tsx` | PASS | 2 files, 10 tests passed (workspace form options/submit/session-expired, empat mode labels/credit/option value preservation, pricing/credit 402 path). |
| `bunx --no-install vitest run src/features/billing/catalog.test.ts` | PASS | 1 file, 4 tests passed (fixed/per-page credit estimates). |
| `bun run build` | PASS | Exit 0 setelah fix CSS follow-up; Vite client dan SSR server berhasil (`dist/client`, `dist/server`). Warning chunk >500kB dan unresolved image path pre-existing muncul, bukan error build. |
| `bun run lint` | FAIL (pre-existing) | Exit 1; 662 files, 122 errors, 263 warnings, 56 infos. Diagnostik berasal dari `.agents/skills` dan file pre-existing lain; file UI-27 yang diperiksa terarah bersih. |
| `git diff --check` | PASS | Exit 0; hanya warning line-ending CRLF Git, tidak ada whitespace error. |
| Browser visual/interactive QA | SKIPPED / NOT VERIFIED | Di-skip sesuai instruksi UI-27; tidak ada screenshot otomatis atau live extraction. |

## 13. Remaining limitations

- Verifikasi visual dan interaktif manual di browser tetap NOT VERIFIED: proporsi dua baris collapsed, alignment trigger/credit/submit, perilaku wrap di workspace sempit/mobile, fokus keyboard, animasi disclosure, reduced-motion, serta tampilan landing.
- Pengukuran `scrollWidth` untuk memastikan tidak ada horizontal overflow pada semua lebar sidebar belum dilakukan di browser.
- `bun run lint` repo-wide masih gagal karena isu pre-existing (`.agents/skills`, file pre-existing lain); tidak diperbaiki dalam phase ini karena di luar scope.
- Full test suite tidak dijalankan ulang; verifikasi test difokuskan pada test terkait composer/billing/workspace. Baseline UI-26 mencatat satu failure pre-existing di `src/features/scrape/services/html/handler-failures.integration.test.ts`.
- Tidak ada live extraction yang dijalankan untuk menghindari konsumsi kredit; perilaku submission tetap mengandalkan test existing dan kode yang tidak berubah.

## 14. Commit hashes

- `c58d980` — `feat(composer): simplify workspace extraction composer layout` (implementasi composer, CSS, dan penyesuaian test terkait).
- `586deaa` — `fix(composer): keep desktop action row on one line and verify all modes` (fix flex desktop Crawl Website dan test terarah empat mode).
- Commit laporan ini dibuat terpisah sebagai commit `docs(ui-27)` pada branch `main` yang sama. Tidak ada push otomatis sesuai instruksi UI-27.

## 15. Readiness for FIX-06

- Implementasi non-browser UI-27 selesai: seluruh requirement layout, Options disclosure, credit estimate, preserved functionality, responsive CSS, cleanup, dan landing compatibility terpenuhi dengan bukti kode/CSS/test/check statis.
- Belum ada perubahan pada FIX-06 atau phase lain.
- FIX-06 dapat dimulai setelah verifikasi visual/manual browser atas composer dilakukan bila diinginkan; status visual/interaktif tetap NOT VERIFIED pada handoff ini.
