# FIX-05 — Implementation Audit, Security Hardening & Regression Inventory

29 Desember 2026 (WIB).

## 1. Baseline repository dan runtime

**PARTIAL**. Perubahan keamanan dan lifecycle HTTP telah diterapkan dan diuji. Batas verifikasi, regresi yang dijadwalkan untuk fase selanjutnya, serta sisa logging dependency dijelaskan dalam laporan ini.

- Checkout `C:\Coding\Web Development\saas\crawlsel`, branch main, baseline HEAD `6fcb72972c5e83f2bade53b92cb24c68bcd40c49`, tracking origin/main. Remote [Crawlsel](https://github.com/ghazyAlghifari508/crawlsel). Perubahan user pada docs/prompts/p1.md dipertahankan.
- AGENTS, PROJECT, DESIGN dan laporan FIX-01/02/03/04, UI-23/24/25 diperiksa. Prompt FIX-04, UI-23, FIX-03, UI-24, UI-25 tersimpan pada 6fcb729:docs/prompts/p1.md–p5.md. Pencarian docs, PROJECT, AGENTS, daftar file dan history prompt 6fcb729, cdf75fe, 5c4f00b, bd08147 tidak menemukan brief/laporan tersendiri UI-19/20/21/22. Matriks memakai implementasi aktual, scope PROJECT, referensi FIX-01/UI-23, commit dan temuan FIX-05. Kriteria lama yang tidak tersedia berstatus NOT VERIFIED.
- History relevan: acb1b7f, 8ba3a66, dc9ff2b (shell); 637c237, 1895f65, 81d0d1c (history); 96b117d, ab39a28 (progress); d44ef3a–628beff (HTML); 58f93c4, 9c6e7bc, 83fb6a6 (AI); 1bc616f–644a41b (auth); 02378be–c4bf6e9 (design); 0dce411–6fad5da (capture/images); 5808cab–e431d08 (error); 2949e7b–0b343f4 (crawl). UI-25 report sudah mencatat kegagalan assertion HTML browser-init vs content-capture.
- Entrypoint web src/server.ts, start instance src/start.ts, router src/router.tsx, routeTree.gen.ts, root __root.tsx. Vite config port 3001 strict. package.json dan bun.lock diperiksa. `bun run dev` → Vite; `dev:worker`/worker → Node+tsx src/worker/scrape-worker.ts → runtime/worker-loop; dev:all → scripts/dev-all.mjs; build → dist/client dan dist/server; start → srvx Node adapter.
- Baseline port 3001 aktif (Node Vite PID 38420), PostgreSQL lokal 5432 aktif. Dist historis ada. GET modul development /src/features/scrape/services/server/mutations.ts mengembalikan RPC aktual. Vite command lock menolak listener kedua; probe terisolasi memakai 3011 dengan --bypass-lock dan env fixture. HMR merekam reload src/start.ts dan src/server.ts, respons lintas origin berubah 200→403. Server pengguna dipertahankan. Browser yang sudah terbuka tidak diperiksa.
- Env schema aktual: main/test PostgreSQL lokal berbeda, browser Cloudflare, storage R2, Google dan Midtrans terkonfigurasi. Probe development menggunakan database test, tidak menulis job; probe production membuat DB fixture unik, memigrasi, memakai filesystem/local browser, secret fixture dan menonaktifkan provider eksternal; DB dan artefak fixture dibersihkan. Tidak ada secret, cookie, private artifact URL atau data historis pengguna dicatat.

## 2. Installed dependencies

Node 24.20.0, Bun 1.3.14. Versi dari package terinstal, termasuk transitive core.

| Package | Version | License |
| --- | --- | --- |
| @tanstack/react-start | 1.170.1 | MIT |
| @tanstack/react-router | 1.171.0 | MIT |
| @tanstack/start-client-core | 1.170.40 | MIT |
| @tanstack/start-server-core | 1.169.46 | MIT |
| @tanstack/start-plugin-core | 1.173.1 | MIT |
| @tanstack/router-core | 1.172.0 | MIT |
| better-auth, @better-auth/core | 1.7.31 | MIT |
| Vite | 8.4.4 | MIT |
| srvx | 1.0.11 | MIT |
| React | 19.3.1 | MIT |
| Drizzle ORM | 0.45.4 | Apache-2.0 |
| Playwright | 1.62.0 | Apache-2.0 |
| ai, @ai-sdk/openai | 7.0.37, 4.0.20 | Apache-2.0 |

TypeScript 7.1.2, Vitest 5.1.2, Biome 2.6.11 sesuai package manifest.

## 3. Riset upstream

Versi pada tabel merujuk source executable yang benar-benar terpasang. Context7 mengembalikan dokumentasi TanStack router-core 1.171.39 dan Better Auth v1.7.15 (versi terdekat yang tersedia); keputusan implementasi memakai source exact installed. Tidak ada upgrade dependency.

| Repo, version/license, source path/function | Temuan dan penerapan |
| --- | --- |
| [TanStack Router](https://github.com/TanStack/router), MIT, start-client-core 1.170.40, src/createCsrfMiddleware.ts (createCsrfMiddleware, validateCsrfRequest) | Fetch Metadata same-origin, fallback Origin/Referer, jika semua absen default menolak 403. csrfSymbol untuk deteksi dev. Registrasi official middleware pada start instance. |
| Repo sama, start-server-core 1.169.46, src/createStartHandler.ts (defaultCsrfMiddleware, warning, request middleware pipeline), src/server-functions-handler.ts (handler, serializeResult), src/internal-request-response.ts (createServerEntry, withStartRequest, resolveErrorStatus) | Custom start instance menggantikan default CSRF. Middleware sebelum handler; signal membatasi pending response/stream dan cleanup. Default server entry sendiri menangkap dan log error sebelum custom catch. Parser RPC juga punya log internal. Gunakan createStartHandler(defaultStreamHandler) dalam createServerEntry dan ajukan opsi request; tangani exact abort reason. |
| Repo sama, react-start 1.170.1 src/default-entry/server.ts; start-client-core src/client-rpc/createClientRpc.ts dan serverFnFetcher.ts; Router auth guide | Default export membungkus fetch, client Seroval RPC meneruskan AbortSignal. Parent beforeLoad menjaga UI; operation harus memvalidasi session/owner sendiri. Verified RPC dev dan build manifest. [Start overview](https://tanstack.com/start/latest/docs/framework/react/overview), [authenticated routes](https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes). |
| [Better Auth](https://github.com/better-auth/better-auth), MIT 1.7.31, dist/api/index.mjs, api/middlewares/origin-check.mjs (originCheckMiddleware, validateOrigin, validateFormCsrf), api/routes/session.mjs (getSession, middleware), cookies/index.mjs, api/routes/callback.mjs (parseState), integrations/tanstack-start.mjs | Auth router origin/state validation, signed cookie dan DB session expiry/revocation; callback URL divalidasi; plugin propagasi cookie. Crawlsel benar memasang auth.handler, trustedOrigins fixed dan cookie options. Pertahankan auth boundary. [Integrasi](https://better-auth.com/docs/integrations/tanstack). |
| [Node.js](https://github.com/nodejs/node), v24.20.0, MIT + bundled licenses, lib/_http_server.js (socketOnClose, abortIncoming, abortOutgoing) | Source native versi runtime dibaca via process.binding('natives')._http_server; socketOnClose memanggil abortIncoming yang destroy outstanding request dengan ConnResetException('aborted'). [HTTP docs](https://nodejs.org/api/http.html). Reproduksi raw HTTP cocok. |
| [Vite](https://github.com/vitejs/vite), MIT 8.4.4, dist/node/chunks/node.js (createServer, call/finalhandler), TanStack start-plugin-core 1.173.1 src/vite/dev-server-plugin/plugin.ts | Plugin membentuk srvx NodeRequest dari IncomingMessage, memanggil entry SSR dan sendNodeResponse, menangkap/log exception, reload dari module runner. HMR terbukti bekerja; tidak ada bukti HMR penyebab historis reset. |
| [srvx](https://github.com/h3js/srvx), MIT 1.0.11, dist/adapters/node.mjs (NodeRequest, _abortController, isClientGone, sendNodeResponse, handleSendError) | Close socket/request memicu AbortController, req.errored dipakai jika ada; stream send cleanup terpisah. Adapter nyata dev dan production. Request.signal adalah konteks koneksi masuk untuk cancellation. |

## 4. CSRF warning dan perubahan

Root cause terkonfirmasi: src/start.ts membuat custom instance dengan securityHeadersMiddleware saja. CSP/cache headers tidak memeriksa origin. Better Auth menjaga endpoint auth saja. Dua mutating server functions adalah deleteScrapeItem dan deleteScrapeItems. GET RPC mencakup session, account, workspace modes, history/detail/selection, billing/pricing dan admin. Tidak ada kebutuhan cross-origin RPC yang ditemukan pada caller.

Official createCsrfMiddleware sekarang melindungi semua handlerType serverFn dan POST cookie-authenticated /api/scrape, /api/payments, /api/admin. REST mutasi juga sebelumnya tanpa origin control setara (SameSite=Lax masih memungkinkan same-site cross-origin). Better Auth callback dan endpoint webhook Midtrans (termasuk trailing slash) memiliki validasi independen. Security headers tetap mengelilingi middleware. Tidak ada perubahan trustedOrigins, session/cookie, atau flag warning.

Bukti runtime:

- Sebelum: dev same-origin, cross-site dan tanpa metadata RPC POST valid semuanya 200 dengan hasil unauthenticated. Setelah: same-origin 200/unauthenticated, cross-site dan tanpa metadata 403.
- Tujuh POST application (submit, retry, enrich, checkout, sync, credit, reconcile) guest same-origin 401/cross-site 403. Encoded path %61pi, %73crape, %70ayments, %72etry tetap dilindungi. Webhook malformed 400 dari handler meski cross-site. Warning CSRF tidak lagi muncul dalam capture reload fixture.
- Production fixture dengan session asli Better Auth: RPC cross-site dan tanpa metadata 403, foreign same-origin RPC 200 tanpa menghapus row target. Sign-out dengan cookie cross-site 403, same-origin 200, get-session berikutnya null dan workspace 307.

## 5. ECONNRESET dan cancellation

Log lama .data/p10/web.err (21 Des, 16:11:51 WIB last modified) berasal dari bun run start/srvx dan berisi exact stack abortIncoming/socketOnClose. Tidak ada timestamp per request atau endpoint; log baru user juga tidak menyediakan identitas request. Penyebab setiap error historis tidak dapat ditentukan.

Reproduksi 29 Des ~17:05 WIB: fixture Vite menerima POST RPC, Better Auth sign-in/social, webhook dengan Content-Length lebih besar daripada body yang dikirim, socket sengaja ditutup 500ms setelah request. Stack ECONNRESET muncul identik; health 200 sesudahnya. Tidak membutuhkan provider eksternal. Mekanisme yang terbukti adalah incomplete incoming request pada socket yang ditutup, kemudian framework error handling mencatat stack. Provider failure/resource leak bukan temuan dari fixture.

- src/server.ts sekarang membungkus raw createStartHandler(defaultStreamHandler) dalam createServerEntry resmi, meneruskan request options. Catch mengenali **hanya** signal.aborted dan error === signal.reason; log debug method tanpa path/token dan empty 499 untuk koneksi putus. Error lainnya diteruskan. Start mengurus cleanup SSR dan late stream. Catch di sekitar default export sebelumnya tidak melihat exception karena wrapper internal menangkap lebih dahulu.
- Pada built srvx, 17:14:38 WIB raw POST disconnect menghasilkan satu stack parser internal dan structured HTTP client disconnected; health 200 berikutnya. Tiga dev disconnect masih menghasilkan log dari parser RPC dan Better Auth (termasuk SERVER_ERROR); trace boundary berkurang. Sisa logging dependency belum selesai; tidak diatasi dengan global suppression atau parser buffering baru.
- useScrapeStatus sekarang membatalkan GET yang superseded/unmount dan mengabaikan aborted/stale response. HTML source/preview sebelumnya sudah memiliki AbortController pada unmount/refresh. Blueprint menjaga stale response dengan flag active; request list belum abortable. Tidak ada bukti Blueprint, navigasi/refresh, HMR, session fetch atau artifact request penyebab log historis.
- Preview/artifact sebelumnya mengambil seluruh R2 arrayBuffer/FS readFile lalu mengirim Uint8Array. Tidak ada live R2 proxy stream. Signal request kini mengalir ke readArtifact/readOwnedArtifact dan storage FS/signed R2 GET, failed response body R2 dibatalkan. Ownership dan hash/size integrity tetap berlaku. Provider failure tetap HTTP 500 sesuai kontrak; cancellation tidak dipakai untuk menelan error provider.
- Polling read-only, worker signal/lease terpisah. Submit/retry durable, idempotency key, reservation & settlement atas transaksi milik user; disconnect tidak memutus job yang sudah committed. Enrichment retry memang request-scoped dengan claim fence dan cancellation outcome. Worker fixture mulai dan tetap hidup sesudah probe. Long-running/live worker dan real UI navigation NOT VERIFIED.

## 6. Better Auth dan protected routes

| Endpoint / criterion | Bukti | Status |
| --- | --- | --- |
| Root/route guards | __root.tsx → getAuthSession → request.server.ts/session.server.ts. _app.tsx beforeLoad dan loader guard, stale/gc 0. /scrape, /scrape/history, detail, /account, /admin guest 307; fixture signed-in /scrape 200. | PASS |
| Public routes | _public.tsx, pricing/inspiration/sign-in terpisah; loadWorkspaceModes dan loadPricingPageData public projections. | PASS |
| Auth/session/OAuth | auth.server.ts, client.ts, api/auth/$.ts; Better Auth signed cookie DB lookup, fixed trustedOrigins, HttpOnly/Lax/Secure berdasarkan HTTPS; OAuth state dan callbacks. OAuth test exchange double; interactive Google belum diuji. | PARTIAL |
| Server operations | server/loaders.ts dan mutations.ts, scrape API requireRequestUser, validated input dan session userId; guest 401/typed unauthenticated. | PASS |
| Detail, preview, artifact, pages | readScrapeDetail, read-http, readOwnedArtifact/readArtifact scoped owner; fixture owner 200, foreign detail sama body 400 dengan missing, foreign preview/artifact 404; integrity/MIME/sandbox. | PASS |
| Delete/history | owner-scoped history-delete, outbox dan transaction; foreign delete RPC tidak mengubah record. | PASS |
| Credits/admin/billing | billing server-fn, checkout/order sync, requireAdminUser mengecek DB role/verified allowlist. Midtrans signature dan dedupe di payments/services/events.ts; HTTP cross-site rejected. Real provider belum diuji. | PASS |
| Sign-out/next | guards.ts safe local return path; use-sign-out-action delegates Better Auth, clear cache, invalidate. Fixture signed cookie logout/revocation/redirect diverifikasi. | PASS |

Better Auth tetap otoritas. Cookie/session fixture valid dengan row DB test yang dibuat sendiri, bukan OAuth exchange langsung. Tidak ada JWT/localStorage auth baru atau login redesign.

## 7. Matriks implementasi fase terdahulu

PASS mengacu kepada kriteria dan bukti yang disebut pada baris tersebut. Bukti static tidak membuktikan tampilan visual. Route aktual untuk seluruh detail termasuk historical result adalah _app.scrape.$id.tsx → DetailView → ResultBoundary.

| Phase / Finding | Acceptance criterion | Actual implementation | Source evidence | Status | Assigned remediation |
| --- | --- | --- | --- | --- | --- |
| UI-19 | Shared authenticated Knowns sidebar, recent, mobile/rail | Aktif AppShell SidebarProvider/Inset; recent owner scoped; alignment belum seragam | _app.tsx, app-shell.tsx, app-sidebar.tsx, app-recent.tsx, app-sidebar.css, acb1b7f | PARTIAL | UI-26 |
| UI-19 | Full original criteria/visual | Brief/laporan tersendiri tidak ditemukan; rail pixel alignment belum diukur | docs/git search, shell source | NOT VERIFIED | UI-26 |
| UI-20 | History filter, selection, empty state, deletion | HistoryView/Table, modal, single/bulk mutations + invalidation aktif | _app.scrape.history.tsx, history-view.tsx, history-row.tsx, delete-dialog.tsx, history.ts, mutations.ts | PASS | UI-26 |
| UI-20 | Original complete visual criteria | Brief/laporan tersendiri tidak ditemukan; visual responsive pending | docs/git search | NOT VERIFIED | UI-26 |
| UI-21 | Shared identity and actual progress | DetailView polls; buildProgressView derives stage/summary from persisted status; ResultHeader; redundant summary/stage icons | detail-view.tsx, progress.ts, progress-view.tsx, stage-list.tsx, result-header.tsx | PARTIAL | UI-28 |
| FIX-01 | Sanitized rendered HTML, capture dimensions, refresh artifact | Stores html/preview_html/screenshot; owner preview, sandbox srcDoc, scaling; retry-only refresh; overflow reported | html/handler.ts, preview-document.ts, preview-http.ts, use-html-preview.ts, html-preview-frame.tsx; FIX-01 report | PARTIAL | FIX-06 |
| FIX-01 | Fidelity across actual websites | Fixture safe preview verified via HTTP; browser fidelity/overflow pending | preview-fidelity integration/source | NOT VERIFIED | FIX-06 |
| UI-22 | Preview/source + Refresh/Download images/Copy/Download HTML; no DOM/Screenshot | Original UI-22 commit/report tidak ditemukan. Toolbar Visual dan screenshot-download, DOM/Screenshot selector masih aktif, no normal Refresh/images export | html-result-view.tsx, html-preview-panel.tsx, copy.ts, git file history | FAIL | FIX-06 |
| FIX-02 | Structured grounded synthesis, deterministic fallback, retry | Native structured output and evidence validation; deterministic Markdown, retry owner/lease and persistence | design/generate.ts, synthesis-run.ts, synthesis.ts, enrichment-retry.ts, documents.ts | PASS | FIX-08 quality |
| FIX-02 | Live provider quality and every result | Satu reported applied attempt; record spesifik dan provider baru tak diuji | user log/FIX-02 report | NOT VERIFIED | FIX-08 |
| FIX-04 | Better Auth authority, guest denied, owned operations, sign-out safety | Fixture HTTP auth/CSRF/owner verification; controls tetap aktif | section 6 | PASS | FIX-05 |
| FIX-04 | Interactive Google flow | Existing exchange double, live interactive pending | oauth-flow.integration.test.ts | NOT VERIFIED | Manual auth |
| UI-23 | DESIGN.md + token tabs, agent prompt, copy/download, rendered/source | Active DesignResultView/DesignTokensView/agent dialog, shared DocumentSurface; gutter CSS hilang pada 2949e7b | design-result-view.tsx, design-tokens-view.tsx, document-surface.tsx, markdown-source-view.tsx, markdown-document.css | PARTIAL | FIX-07/08 |
| FIX-03 | Bounded discovery, retrieval, dedupe/validation, partial failure and cleanup | Images handler, candidate queue, capture lifecycle, validation and partial rows aktif; prior HTML capture diagnostic expectation mismatch | images/handler.ts, prepare-candidates.ts, retrieval.ts, process-queue.ts, validate-image.ts, persistence.ts, capture/session.ts | PARTIAL | UI-28 / test contract follow-up |
| FIX-03 | Real Cloudflare and live target | Fixture external provider disabled | FIX-03 report, worker config | NOT VERIFIED | Live provider gate |
| UI-24 | Error panel, failed stage, retry sanitized diagnostics | DetailView renders ErrorCard; error mapping, retry owner API | progress/error-card.tsx, error-card.test.tsx, DetailView | PASS | Preserve UI-28 |
| UI-24 | Visual parity | Belum visual QA | CSS/source/test only | NOT VERIFIED | Manual UI |
| UI-25 | Sitemap/Pages/Blueprint, contextual drawer, persisted graph | CrawlResultView, sitemap graph/edges/nodes, table, drawer, deterministic blueprint; shared document defect | results/crawl/*, utils/crawl, DocumentSurface, UI-25 report | PARTIAL | FIX-07/UI-28 |
| UI-25 | Real crawl graph/interaction | Graph tests; record real dan browser belum diuji | crawl-sitemap-graph.test.tsx, crawl-result-view.test.tsx | NOT VERIFIED | Manual review |

## 8. Matriks 15 temuan baru

| Phase / Finding | Acceptance criterion | Actual implementation | Source evidence | Status | Assigned remediation |
| --- | --- | --- | --- | --- | --- |
| 1 Composer | Two rows with integrated mode/options | URL, options, footer estimate + submit terpisah, border separator | workspace/workspace-form.tsx:227–307, workspace-view.tsx, composer.css, workspace styles | FAIL | UI-27 |
| 2 Runtime | CSRF + disconnect safety | Middleware aktif, 403 verified; exact disconnect ditangani; parser trace masih muncul | start.ts, server.ts, sections 4–5 | PARTIAL | FIX-05/upstream follow-up |
| 3 Recent deletion | Trash + shared confirm/delete/invalidation | AppRecent hanya link; History memiliki modal dan handler | app-recent.tsx, app-sidebar.tsx, history-view.tsx, delete-dialog.tsx | NOT IMPLEMENTED | UI-26 |
| 4 Sidebar | Rail centered, uniform expanded spacing | Knowns rail 56px, content p-2, override padding header/footer, nav row 36px centered; brand/new/footer geometry berbeda. Kandidat CSS teridentifikasi; off-center pixel belum diukur | knowns/blocks/sidebar/sidebar.tsx, app-sidebar.tsx, app-sidebar.css:278+, app-sidebar-plan.css | PARTIAL | UI-26 |
| 5 HTML overflow | Preview fits and no obsolete selector | Capture-size iframe, ResizeObserver scale, initial width=viewport; content-box width 100% + border; unscaled intrinsic width/grid min-content kandidat. Outer min-width:0 ada. DOM/Screenshot selector muncul bila dua artefak ready. Scroll ancestor perlu ukur | html-preview-frame.tsx, html-preview-panel.tsx, html-result.css:103–184, result-shell.css, app-shell.css | FAIL | FIX-06 |
| 6 Measurement Notes | Remove verbose UI, retain evidence | DesignTokensView details maps scoped.limitations; font glyph/load and sampling genuine coverage limits; lab/oklab parser gap; radius conflicts actual different observations, huge radii raw computed/pill normalization presentation gap | design-tokens-view.tsx:110+, capture/evidence.ts, color-parse.ts, model.ts, model-observation.ts, model-guidance.ts | FAIL | FIX-08 |
| 7 Workspace layout | Common padding/width/header | DetailView wide/full design/crawl; detail max 1080, wide page token, header max 1040, document column 920; own history/composer/image wrappers | detail-view.tsx, result-shell.css, app-shell.css, history.css, design-result.css, crawl-result.css | FAIL | UI-26 |
| 8 Rendered DESIGN.md | Appropriate width/document style | Shared rendered column 920 + horizontal padding 24/32, paragraphs/lists/quotes 72ch inside wide detail | document-surface.tsx, markdown-document-view.tsx, markdown-document.css:64–85,304–347 | FAIL | FIX-07 |
| 9 Markdown source | Gutter beside actual source | Separate number/code divs; 2949e7b removed all md-source styling, parent previously display:flex. Default block flow explains hundreds of gutter rows first; no virtualization | markdown-source-view.tsx:39–55, markdown-source-highlight.ts, git show 2949e7b^:src/styles/design-result.css; rg md-source src/styles zero matches | FAIL | FIX-07 |
| 10 DESIGN.md quality | Comprehensive transferable evidence-based guidance | Deterministic model/synthesis; raw observations and guidance may overconstrain exact components or fonts; modern color parser gaps. Supplied reference DESIGN.md includes detailed raw observations; exact user artifact not inspected | generate.ts, model-guidance.ts, synthesis-contract.ts, utils/design | PARTIAL | FIX-08 |
| 11 Missing HTML | Visible Refresh, no DOM/Screenshot | No normal toolbar Refresh; error retry only; fieldset DOM/Screenshot active. No separate newer renderer found | html-result-view.tsx:175–271, html-preview-panel.tsx:70–150, copy.ts, file history | FAIL | FIX-06 |
| 12 Blueprint | Shared good document presentation | Same DocumentSurface and MarkdownDocumentView; 920/72ch whitespace and missing source CSS shared | crawl-blueprint-view.tsx, document-surface.tsx, markdown-document.css, 2949e7b | FAIL | FIX-07 |
| 13 Images | Remove repeated domain/gallery | Shared ResultHeader plus ImagesResultView header Image gallery + host | detail-view.tsx, result-header.tsx, images-result-view.tsx:155–172 | FAIL | UI-28 |
| 14 Progress | One active spinner, completed check, pending outline, backend state | Summary clock/non-spinning CircleNotch/CheckCircle; active stage spin, done check, pending circle; backend-derived state remains | progress-view.tsx:14–19, stage-list.tsx, progress.css, types/progress.ts | PARTIAL | UI-28 |
| 15 Loading | Centered logo, accessible status | DetailPending route-state/Notice upper-area card; AppShellPending spinner+text; HistoryPending separate. role/status aria-live exist. Concrete card candidate DetailPending; visual attribution pending | _app.scrape.$id.tsx:59+, app-shell.tsx:90+, notice.tsx, result-shell.css:128+, app-shell.css:43+ | FAIL | UI-26 |

## 9. HTML result regression

Historical dan new completed HTML memakai route yang sama. Pencarian HtmlResultView dan preview renderers di src/route tree hanya menemukan jalur ResultBoundary. Tidak ada feature flag, alternate implementation atau revert UI-22 yang ditemukan. Commit ad72fc5 di FIX-01 menambah capture viewport scale dan artifact-only error refresh; tidak ada commit UI-22 tersendiri pada file history. UI-22 missing implementation, bukan bukti stale Vite. Selector muncul saat domReady dan screenshot tersedia.

| Phase / Finding | Acceptance criterion | Actual implementation | Source evidence | Status | Assigned remediation |
| --- | --- | --- | --- | --- | --- |
| UI-22 preview | Preview tab | Label Visual, tab aktif | copy.ts:160, html-result-view.tsx:190+ | PARTIAL | FIX-06 |
| UI-22 source | HTML Source | Fetch stored html lazily, keyboard tabs | html-result-view.tsx, html-source-panel.tsx | PASS | FIX-06 |
| UI-22 refresh | Toolbar Refresh | refresh hook increments revision/fetch artifact; button hanya retry saat error | use-html-preview.ts, html-preview-panel.tsx; FIX-01 table Refresh | FAIL | FIX-06 |
| UI-22 images | Download images | ImageIcon link merupakan screenshot download, tidak ada images export | html-result-view.tsx:217–228 | NOT IMPLEMENTED | FIX-06 |
| UI-22 copy | Copy HTML | handleCopy source cache, clipboard, feedback | html-result-view.tsx:68–140 | PASS | FIX-06 |
| UI-22 download | Download HTML | owner artifact URL download source | html-result-view.tsx:230+, artifact-http.ts | PASS | FIX-06 |
| UI-22 obsolete modes | DOM/Screenshot removed | visualMode state dom, fieldset, screenshot fallback and download tetap | html-result-view.tsx, html-preview-panel.tsx, html-result.css | FAIL | FIX-06 |
| FIX-01 preview artifact | Safe stored preview | GET preview verifies owner, preview_html MIME/hash, CSP, iframe sandbox; fixture foreign rejected, own returns controlled HTML | preview-http.ts, artifacts/service.ts, html-preview-frame.tsx | PASS | Preserve FIX-06 |
| UI-22 overflow | No page scroll | Transform scale, content-box/borders and intrinsic iframe sizing kandidat; exact scroll ancestor belum terukur | html-result.css, result-shell.css, app-shell.css | NOT VERIFIED | FIX-06 |

Presentasi eksklusif HTML: HtmlVisualMode, visualMode state, DOM/Screenshot selector, screenshot-only fallback/note, screenshot export/extensionFor dan CSS selector. Infrastruktur tersimpan/shared: artifact kinds, read/download, integrity, browser lifecycle, capture/session.ts:captureScreenshot dan HTML handler sebagai satu-satunya screenshot:true caller (hasil search src). Mode lain berbagi browser capture/artifact pipeline, tidak berbagi HTML selector. Historical screenshots tetap terbaca. Tidak ada penghapusan screenshot/capture selama FIX-05.

## 10. DESIGN.md enrichment dan viewers

- design/handler.ts capture viewport evidence, parse schema, deterministic model dan fenced saveScrapeDocument. generate.ts render lengkap dari model dan fallback deterministic jika AI tidak tersedia/invalid. synthesis-run.ts native OpenAI Responses json_schema, bounded attempts/repair; synthesis.ts schema + grounded unsupported claims, synthesis-contract.ts dan synthesis-claims.ts. Log user menunjukkan satu synthesis attempt classified applied setelah validasi; tidak ada unique record ID, jadi persistensi record spesifik, kualitas keseluruhan dan live provider tidak terbukti.
- enrichment-retry.ts owner/claim/max attempts/fence, release atau unavailable bila gagal, document lama tetap tersedia. readScrapeDetail mengambil versi terbaru scrapeDocuments.designMd; DesignResultView memakai string tersebut langsung dan token dari validated evidence/model atau archived Markdown parse fallback. DocumentSurface pass string untuk rendered/source/copy/download; source highlight membuat bounded rows/tokens/truncation note, tidak virtualisasi. Blueprint membentuk Markdown dari persisted crawl pages lalu memakai DocumentSurface yang sama.
- Sample reference DESIGN.md yang tersedia di proyek memiliki headings/tables/fenced CSS/measurements/limitations. Hilangnya CSS gutter berlaku independen terhadap isi input Markdown. Tidak ada bukti artefak recent user rusak; actual specific artifact/line count NOT VERIFIED. Shared source regression terbukti oleh penghapusan design-result.css md-source rules pada 2949e7b.
- Genuine limits: sampled DOM, font/glyph unverified, viewport/theme/interaction coverage (capture/evidence.ts, model-guidance.ts). Capability gap: modern color spaces di color-parse.ts/model.ts tidak dinormalisasi ke sRGB; raw evidence tetap tersedia. Distinct radius observations perlu dipertahankan, giant computed lengths perlu canonical pill presentation. FIX-08 perlu memperbaiki transferability dan normalization dengan evidence, bukan memangkas dokumen. Tidak ada perubahan prompt, length, schema, renderer atau token system.

## 11. Modified files

| File | Purpose |
| --- | --- |
| src/start.ts | Official CSRF RPC + authenticated browser POST, auth/webhook independen |
| src/server.ts | Official raw Start handler, exact request abort debug dan 499 |
| src/features/scrape/hooks/use-scrape-status.ts, services/http/client.ts | Cancel superseded/unmounted read-only polling, stale guard |
| src/features/scrape/services/artifacts/service.ts, services/read/artifact.ts, services/read/artifact-http.ts, services/html/preview-http.ts, src/routes/api/scrape/$id.preview.ts | Signal propagated melalui owner-scoped read |
| src/lib/storage/artifact-store.ts, fs-store.ts, r2-store.ts | Optional read signal, filesystem/R2 cooperative abort dan failed body disposal |
| src/lib/storage/artifact-store.test.ts | Focused regression signal pada signed GET |
| docs/FIX-05-implementation-audit-and-security.md | Baseline, matrix, evidence, handoff |

Keempat mode, artifacts/history, durable queue/credits, Cloudflare/R2/AI/OAuth/Midtrans config, pricing, landing, Knowns UI, login/error UI tetap menggunakan arsitektur yang ada.

## 12. Handoff UI-26 dan follow-up

Mulai UI-26 dari _app.tsx/AppShell/Knowns Sidebar yang aktif. Reuse History DeleteDialog/handler dan ownership, shared invalidation dan navigasi saat current detail dihapus; sidebar recent perlu trash tanpa memicu navigasi row. Audit 56px rail/36px nav, padding/gutter/header/brand/new/footer/mobile. Samakan workspace layout dengan mempertimbangkan detail--wide/full dan result-shell, history/composer constraints. AppShellPending, DetailPending dan HistoryPending perlu centered logo dengan accessible live announcement.

UI-27 composer; FIX-06 toolbar/selector/overflow dan historical artifact fallback; FIX-07 restore shared Markdown gutter CSS dan width/style DESIGN.md + Blueprint; FIX-08 evidence/token/transferable guidance; UI-28 image header dan progress icon. Pertahankan backend persisted state. Jangan memulai UI-26 sebelum handoff diterima.

## 13. Known limitations dan blockers

Parser internal TanStack/Better Auth masih dapat mencatat expected incomplete-body disconnect; root historical endpoint tidak terbukti. Full live interactive Google, Cloudflare Browser Run, R2, 9Router, Midtrans valid provider notification dan pembayaran, browser visual/manual; real historical artifact fidelity, HMR under browser navigation serta long-running worker NOT VERIFIED. Tidak ada real payment, production mutation, screenshot Browser QA atau broad new tests. Controlled HTTP dan existing tests tidak membuktikan seluruh live integration.

## 14. Explicit answers

- CSRF warning muncul karena custom start instance tidak memasang official middleware. Sekarang aktif dan teruji HTTP; same-origin mencapai authorization, cross-site/missing metadata ditolak.
- ECONNRESET direproduksi dari socket close sebelum complete body; exact historical endpoint unavailable. Boundary mengurangi log expected cancellation, library parser trace tersisa.
- Better Auth melindungi workspace dan operasi owner pada fixture. Interactive OAuth belum verified.
- Previous completion reports parsial: core shell/history/progress ada, UI-22 kriteria belum masuk source aktif, UI-23 source CSS regresi dari sharing UI-25. FIX-01 report sudah mencatat refresh hanya error retry. Kriteria lengkap lama UI-19/20/21/22 tidak dapat diverifikasi.
- DOM/Screenshot terlihat karena fieldset aktif saat dua artifact ready. Refresh tidak ada karena toolbar hanya punya screenshot download/copy/download HTML; hook refresh dipakai retry error.
- Runtime route source dan HMR terverifikasi di fixture, server 3001 melayani module transformed source; tidak ada competing renderer terbukti. Browser user belum diinspeksi.
- Requirements belum selesai di matriks di atas; next UI-26 perlu memakai shell/recent/delete/layout/pending yang aktif dan menjaga ownership serta accessible state.

## 15. Delivery

Atomic local commits, user prompt edit dipertahankan dan dikecualikan dari commit. Instruksi FIX-05 melarang automatic push dan deploy. Tidak melanjutkan fase berikutnya.

## 16. Verification results

| Check | Result | Actual evidence |
| --- | --- | --- |
| bun run typecheck | PASS | Exit 0 setelah perubahan final, TypeScript noEmit |
| bun run build | PASS | Exit 0, Vite client dan server dist berhasil; build ulang final setelah perubahan polling |
| bunx --no-install biome check (13 modified source/test files) | PASS | 13 files, exit 0 |
| bun run lint -- --max-diagnostics=1 | FAIL | Exit 1, 658 files, 122 errors, 263 warnings, 56 infos. Mayoritas diagnostik berasal dari .agents/skills/security-audit yang sudah ada. |
| bunx --no-install biome check src --max-diagnostics=1 | FAIL | 601 files, satu error format CRLF pada src/features/landing/hooks/use-typewriter.ts (file pre-existing untouched). |
| bun run test | PARTIAL | 116 passed / 1 failed files; 637 passed / 1 failed tests, 638 total. Runtime 549.51s. Integration memakai DATABASE_URL_TEST yang terpisah; tidak ada skip yang dilaporkan. |
| bunx --no-install vitest run src/lib/storage/artifact-store.test.ts src/lib/security-headers.test.ts src/features/auth/guards.test.ts src/features/auth/session.test.ts src/features/scrape/components/results/html/html-result-view.test.tsx src/features/scrape/components/shared/markdown-document-view.test.tsx src/features/scrape/components/shared/markdown-source-highlight.test.ts | PASS | 7 files, 36 tests termasuk signed R2 cancel regression; exit 0. |
| Controlled Vite localhost HTTP on port 3011 | PASS | Actual dev startup, warning before, correct CSRF after, unauthorized route redirects, guest/cross-site POST distinction, encoded paths, health after disconnect. |
| Controlled srvx production HTTP on port 3012 | PASS | Fresh migrated DB; real owner/foreign Better Auth sessions, correct preview bytes plus own download, foreign/missing detail indistinguishable, owner-scoped mutation, reject cross-origin/no origin, webhook reaches own validation, sign-out session invalidation, health after disconnect. |
| Worker standalone | PASS | Actual node --import tsx src/worker/scrape-worker.ts on fresh fixture DB logged extraction worker starting (local/fs concurrency 1) and stayed alive while web checks completed. Worker job/credit tests also ran in full suite; no production job queued. |
| Log cancellation | PARTIAL | Matching Node error reproduced; exact request signal abort captured into structured debug; internal parser log still occurs, no blanket suppression. |
| Live integrations/manual UI | NOT VERIFIED | No external provider calls, payment, interactive OAuth or browser UI verification. |
| git diff --check | PASS | No whitespace errors. |

Full suite failure is the same baseline identified by UI-25 report: src/features/scrape/services/html/handler-failures.integration.test.ts:131 expects failureReason content-capture despite injected acquisition failure explicitly browser-init; actual is browser-init with errorDetail CAPTURE_FAILED and errorSource capture. The more specific production classification was introduced in FIX-03. No test weakened, removed or changed to hide the failure. Keep this known contract discrepancy visible; resolve in focused follow-up.

Repository lint failures predate this scoped change. Landing CRLF and skill code were neither edited nor excluded from the repository-wide command. Logs available locally in ignored .data/fix05-tests.log, .data/fix05-build-final.log, .data/fix05-lint-final.log, .data/fix05-lint-src.log.

## 17. Final implementation status

**PARTIAL**. All 15 findings and 11 phases have source-based audit entries and owners for later remediation. CSRF implementation and revalidation are complete for controlled local web runtime. Application-level cancellation improvements are verified, with remaining internal parser traces, existing full-test/lint failures, missing original historical acceptance lists and interactive/live verification limitations. UI-26 has an actionable baseline; the outstanding full-suite and upstream logging limitations should remain visible during its handoff.

Local implementation commits:

- `7a35ab9` fix(security): enforce same-origin application requests
- `dd70943` fix(runtime): propagate HTTP read cancellation and handle disconnects
- Report is delivered in its own docs commit. No automatic push, no deployment. Baseline remote tracking ref remains 6fcb729; user-owned docs/prompts/p1.md stays modified.
- Fixture servers/worker stopped and DB/temporary artifact resources cleaned. User Vite PID 38420 remained on port 3001. Production fixture used actual built server, not browser screenshot QA.
