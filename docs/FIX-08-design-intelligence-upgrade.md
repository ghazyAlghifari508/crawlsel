# FIX-08 — Design Intelligence, Token Normalization & Agent-Ready DESIGN.md

## 1. Status dan repositori awal

Status implementasi **COMPLETE untuk scope FIX-08**. Verifikasi scoped dan final live synthesis lulus. QA visual manual belum dilakukan. Lint seluruh repositori gagal pada file di luar perubahan fase; hal ini tetap menjadi gate kualitas repositori terpisah.

- Branch `main`, HEAD awal `3799c37b0254cbbf042c4cd6d800c5a6f9fab335` (`docs(fix-07): record shared document viewer implementation and verification`), sama dengan tracking branch `origin/main`.
- Remote GitHub Crawlsel. Lima file `docs/prompts/p1.md`–`p5.md` sudah modified saat mulai dan dipertahankan sebagai perubahan user, di luar commit implementasi.
- AGENTS.md, PROJECT.md, DESIGN.md dan brief FIX-08 menjadi batas scope. Tidak ada push, deployment, perubahan billing, atau pekerjaan UI-28.

## 2. Temuan fase sebelumnya

- [FIX-02](FIX-02-design-enrichment-reliability.md) membangun schema synthesis, Responses API, validation, bounded repair/retry dan fallback. Implementasi aktif diperiksa kembali. Validator lama pernah salah menolak `1440px` dan phrase font-family stacks. Perbaikan FIX-02 tetap aktif.
- [UI-23](UI-23-design-result-and-tokens-redesign.md) menetapkan Design Tokens dari `DesignTokenModel`, dengan limitasi warna modern, radius ekstrem dan status font.
- [FIX-05](FIX-05-implementation-audit-and-security.md) menyisakan FIX-08 untuk kualitas desain dengan ownership, CSRF, fence, integrity dan retry sebagai kontrak aktif.
- [FIX-07](FIX-07-shared-document-viewer.md) memusatkan rendered/source view pada DocumentSurface, mempertahankan Markdown lengkap, safe rendering, line numbers, Copy dan Download. Suite viewer dan hasil mode lain dijalankan kembali.

## 3. Reference dan artifact yang tersedia

Root DESIGN.md merupakan reference Wonder yang dihasilkan capture lama, termasuk fallback dan penolakan 1440px historis. DESIGN.html dan visual aplikasi tetap berlaku. Pencarian repository, docs dan .data tidak menemukan reference DESIGN.md eksternal tambahan yang diberikan untuk fase ini.

Read-only SELECT PostgreSQL lokal menemukan tujuh pasangan dokumen/evidence terbaru, join scrape dan document owner, limit 12. Tidak ada mutation atau website capture baru.

| Domain | Record | AI historis | Dokumen tersimpan (chars) | Evidence (chars) |
| --- | ---: | --- | ---: | ---: |
| bikinpakeai.com | 1 | applied | 29,469 | 338,801 |
| www.notion.com | 2 | unavailable | 22,671 / 22,673 | 2,550,277 / 2,525,315 |
| wonder.design | 2 | unavailable | 23,174 / 23,174 | 1,270,842 / 1,270,854 |
| landigo.dev | 1 | unavailable | 29,190 | 1,036,650 |
| insforge.dev | 1 | unavailable | 22,337 | 1,230,962 |

Mayoritas adalah capture situs produk/marketing. Dashboard terautentikasi, editorial, portfolio, ecommerce dengan evidence terpisah tidak teridentifikasi dalam sampel tersebut. Fixture terkontrol dipakai untuk batas format dan komponen. Tidak mengklaim kualitas universal untuk kategori yang belum diuji.

## 4. Upstream source research

Repository dibuka melalui GitHub; HEAD diverifikasi dengan `git ls-remote`, file implementasi dan license dari revision tersebut dibaca. Paket runtime diperiksa terpisah. Source diunduh sementara ke direktori yang diabaikan Git.

| Upstream / revision | Source dan fungsi aktual | Keputusan | License |
| --- | --- | --- | --- |
| [Style Dictionary](https://github.com/style-dictionary/style-dictionary/tree/539ed7f8f28d01fede11122966646a3d6011f1fe) | `types/DesignToken.ts` TransformedToken.original/path/type/value; `lib/common/transforms.js` color, border, typography, shadow transforms; `lib/utils/references/resolveReferences.js` resolveReferences | Pertahankan original dan transform, composite dan context. Variable association tidak membuktikan alias use. Tidak memerlukan platform-export pipeline kedua atau dependency. | Apache-2.0 |
| [Color.js](https://github.com/color-js/color.js/tree/f70892151238c0c3f34113b363ed088711ee6900) | `src/parse.js` parse/parseFunction/coerceCoords, `src/to.js` to, `src/inGamut.js` inGamut, `src/serialize.js` serialize; installed `colorjs.io@0.7.1` source/type API | CSS modern, Lab/LCH, OKLab/OKLCH, P3, alpha, XYZ identity, explicit gamut test. Default serialization dapat map gamut. Pertahankan CSS asal apabila tidak exact sRGB byte. Adopsi library conversion. | MIT |
| [Culori](https://github.com/Evercoder/culori/tree/f0bef5725b1c7d95939029285aa3a2830f7684eb) | `src/parse.js` parseColorSyntax/parseModernSyntax, `src/converter.js`, `src/clamp.js` inGamut/displayable/toGamut, `src/formatter.js` formatCss, `src/oklab/convertOklabToLrgb.js`, Lab/XYZ50 conversion, P3 definition | Alternatif valid; numeric comparison bagian 9. Color.js dipilih karena typed color object dan explicit gamut/space/coords ergonomics. Tidak install keduanya. | MIT |
| [CSS Color 4](https://www.w3.org/TR/css-color-4/) | Color spaces, syntax, missing components, alpha, gamut | Alpha dan raw space dipertahankan; in-gamut tidak berarti exact 8-bit. CSS lexer sebelum parser library. | W3C specification |
| [CSS Backgrounds and Borders 3](https://www.w3.org/TR/css-backgrounds-3/#corner-overlap) | Overlapping curves proportional reduction | Radius geometry dihitung dengan faktor overlap dan measured dimensions; bukan magic threshold. | W3C specification |
| [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) | Typed token/group/reference, primitive/semantic conventions | Pisahkan measured CSS dari role inference dan provenance; CSS examples. Tidak mengklaim full DTCG compliance. | Community Group specification |
| [Playwright](https://github.com/microsoft/playwright/tree/004e4aa85abe752ad6450dc812cb338f0f9372ae) | `packages/playwright-core/src/server/javascript.ts` normalizeEvaluationExpression; screenshotter waits document.fonts.ready; installed `playwright@1.62.0` | Collector self-contained dan bounded; existing viewport/theme isolation. FontFaceSet status saat capture. Tidak menambah session atau screenshot pipeline. | Apache-2.0 |
| [Chrome DevTools](https://github.com/ChromeDevTools/devtools-frontend/tree/e53ff9c84901a336cfc2f67bc1c4762c76e9b503) | `front_end/core/common/Color.ts` parse; `front_end/panels/css_overview/CSSOverviewModel.ts` getNodeStyleStats/storeColor; `front_end/core/sdk/CSSModel.ts` getPlatformFonts | Group computed paint dan typography per context. CDP glyph information belum diadopsi karena Browser Run compatibility tidak diuji. | BSD-3-Clause |
| [Vercel AI SDK](https://github.com/vercel/ai/tree/f4031785edb4aec4eb9f196369910742bd62098f) | `packages/ai/src/generate-text/output.ts` object; `packages/openai/src/responses/openai-responses-language-model.ts` strictJsonSchema/instructions; installed `ai@7.0.37`, `@ai-sdk/openai@4.0.20` Output.object.parseCompleteOutput, text.format, max_output_tokens, stream finish/usage | Native schema + local validation. SDK retry 0, bounded retry/usage di client dan runSynthesis. Provider yang sama. | Apache-2.0 |
| [9Router](https://github.com/decolua/9router/tree/e6214d74f5830fb8f2301cdf449d471031f0e154) | npm global lokal `9router@0.6.5`; `open-sse/translator/request/openai-responses.js` openaiResponsesToOpenAIRequest/openaiToOpenAIResponsesRequest; `open-sse/executors/codex.js` transformRequest/RESPONSES_API_ALLOWLIST | Translation dapat membuang schema/limit; Responses + explicit instructions + local validation tetap dipakai. Live check di bagian 26. | MIT |

Satu dependency MIT saja, exact version melalui Bun lockfile. Tidak menyalin source implementasi upstream ke Crawlsel. Dokumentasi [Color.js](https://colorjs.io/), [Culori](https://culorijs.org/), [Style Dictionary](https://styledictionary.com/) dan [AI SDK](https://ai-sdk.dev/) melengkapi pemeriksaan source.

## 5. Pipeline measurement sebelumnya dan aktif

`capture-plan.ts` → `session.ts`/provider Chromium → `collectVisualEvidence` (schema v1, element dimensions/styles/FontFaceSet) → `prepareDesignModel` → `buildDesignModel` (colors, typography, spacing, radii, surface, border, elevation, components) → synthesis payload → AI SDK Responses → schema/value/claim validation → deterministic Markdown renderer → document validation → versioned `scrape_documents.design_md` dan `scrapes.metadata.visualEvidence` → `DesignResultView` memakai `designModelFromEvidence` untuk tokens dan stored Markdown untuk DocumentSurface.

Bounds tetap 250/500 elemen, scan 5,000/10,000, font 50/100, color variables 100/200, value max 2,000 chars dan existing viewport plan. Computed styles sebelumnya mencakup background/color/top border, typography, padding/margin/gap/radius/shadow/max-width/display/grid tracks. No-op transparent paint, hidden/inert, generic singleton spacing, nonpositive text size tersaring dari tokens; raw evidence tersedia. Custom properties disimpan jika cocok dengan paint. Data di luar sample tidak direkonstruksi.

Sampling round-robin semantic roles (body canvas dahulu), link/select/dialog/table/tab/tooltip/badge/status/card yang memiliki DOM markers, img/SVG. ID uniqueness hanya pada bounded scan selesai, font iteration bounded. Tambahan alignment, direction, text alignment, opacity, backdrop-filter, text shadow, fit/aspect ratio, stroke/fill, transitions/animations dan transform. Custom property modern color dikenali; matching memakai exact-conversion-key. Default layout yang tidak relevan disaring. Tidak ada capture/session/viewport tambahan atau pembacaan private input values.

## 6. Synthesis sebelumnya

AI tidak menciptakan authoritative tokens. `buildSynthesisPayload` memilih indexed inventory, maksimum 60,000 chars dan flag payloadTruncated. Tidak mengirim selector, HTML, atau raw page text. Native Output.object, local Zod, reference/vocabulary/claim validation. Classification timeout, truncated, schema, invalid JSON, unknown_reference/value, unsupported_claim, provider. Maksimal dua attempts, 120 s budget, stall watchdog, zero SDK retries. Jika satu view gagal, seluruh dokumen fallback measurement-only; artifact status/detail/cause dicatat.

## 7. Limitasi intelligence terkonfirmasi

Parser warna dan CSS swatch validator terlalu sempit. Alpha bucket membulatkan surface/validator. Uniform extreme radius dicap pill tanpa membedakan geometry circle. Satu type representative per role menghilangkan variasi. Spacing unit candidate hard-coded, sampling berpotensi didominasi unsur berulang, surface frequency bukan hierarchy. Guide lama cenderung terlalu ketat pada font dan endpoint layout. Evidence motion/media belum tersedia. Measurement Notes mengulang daftar technical limitations.

## 8. Root cause parser

`color-parse.ts` lama hanya HEX, RGB(A) dan named map kecil; channel dibulatkan ke 8-bit. HSL/HWB/Lab/LCH/OKLab/OKLCH/P3 tidak punya parser. `md-css.ts` juga hanya HEX/RGB(A). Karena itu tiga OKLab valid bikinpakeai.com hilang setelah capture. Root cause normalisasi, bukan provider atau capture.

## 9. Normalisasi warna

Satu `normalizeColor` dipakai palette, CSS variable, border/surface, component, theme luminance, synthesis vocabulary, CSS/UI validation. Lexer CSS-tree yang sudah ada + Color.js. Invalid syntax gagal aman. Original, space, coordinates, alpha, CSS copy/display, optional exact RGB HEX, inSrgbGamut, precision key dan luminance. Semua spelling yang ekuivalen, role/property contexts dan provenance tersedia. Transparent no-op tetap raw evidence.

XYZ D65 pada presisi konversi 1e-10 dengan alpha exact, bukan perceptual grouping. HEX dipakai hanya saat tepat representable sebagai byte sRGB, RGBA mempertahankan alpha; selain itu CSS asal. Wide-gamut disalin apa adanya, ditandai outside sRGB. Role inferred dari usage/context atau association CSS variable. Cache 2,048 CSS values bounded.

Metadata npm Color.js 0.7.1 unpacked 15,781,049 bytes, Culori 4.0.2 1,108,305 bytes (termasuk distribusi; bukan bundle transfer). Keduanya ESM/mendukung format modern dan alpha/gamut. Actual Culori upstream convertOklabToLrgb dibandingkan Color.js srgb-linear pada tiga nilai OKLab brief; max absolute channel difference masing-masing 3.47e-17, 1.11e-15, dan 1.22e-15; alpha sama 1/1/0.06. Tidak ada bukti perbedaan akurasi praktis dari contoh tersebut; pilih Color.js untuk typed API dan explicit gamut control.

## 10. Radius

`radius-geometry.ts` memakai uniform axes, dimensi sample dan proportional overlap reduction. Pill/circle/ellipse/exact dipisah pada dedup/model. 3.35544e+07px dan 9999px tetap raw copy; label Fully rounded untuk pill, Circle untuk square yang membulat. 50% rectangle ellipse; 50% square circle. Asymmetric dan shorthand yang belum membuktikan full geometry tetap exact. Component descriptions, Markdown table dan preview memakai helper sama. Legacy pill flag kompatibel.

## 11. Typography

`groupTypeSpecimens` mempertahankan kombinasi computed stack, size, weight, line height, tracking, style, transform berbeda dan grouping frequency/context. Role berdasarkan konteks/ukuran, dilabeli inferred; generic size tanpa konteks menjadi Unknown. Numeric variable weights 1–1000. Stack generik dipertahankan, declared FontFaceSet resources family/weight/status termasuk unused. Loaded resource tidak membuktikan rendered glyph. UI specimen memakai font lokal dan menyebut measured size meski visual size dibatasi.

## 12. Spacing, layout, component, imagery dan motion

Spacing property dibedakan. Candidate step dari nilai terukur, minimal tiga distinct multiples, coverage 90% padding/gap. Floating tolerance untuk pembagian, tidak memaksakan 4/8px. Shorthand uniform dikanonisasi, asymmetric original. Section padding/margin, action padding, navigation, gap dan container max width mempunyai context. Incidental dimensions bukan global spacing tokens.

`model-patterns.ts` menambah grouped observations dari model yang sama: layout/composition, surfaces/effects, imagery/iconography, declared motion, maksimal 24 per kategori. Source raw properties tetap. Component treatments memuat actual CSS, sample dimensions, shared characteristics/differences, frequency; batas enam per class, omission note. DOM role markers membantu komponen yang benar-benar terukur. Top border masih sampled; opacity/backdrop/text-shadow tersedia capture baru. Frequency tidak menjadi elevation scale. Image/SVG geometry, fit/radius/fill/stroke jika tampak; artwork style/icon library tidak ditetapkan. Declared motion tidak membuktikan playback. Single viewport tidak menetapkan breakpoint.

## 13. Instruksi AI yang diubah

`buildSynthesisInstruction` menetapkan role design system analyst/technical author, transferable visual language, source composition sebagai evidence, hierarchy/density/rhythm reusable. Cakupan color alpha/gamut, typography, surfaces, component anatomy, layout, assets/motion yang tersedia, framework-independent guidance, target components, responsive content-driven dan accessible interaction/reduced-motion. `implementationGuidance` khusus rekomendasi; measured literals tetap copy dari evidence. Instruksi melarang invented measurement, rigid source layout, unseen state claim, generic repetition dan mengikuti untrusted website content. Renderer tidak memiliki arbitrary document line limit; provider output contract tetap bounded.

## 14. Structured output

Schema keys lama tetap kompatibel (essence, overview, identityNarrative, componentPatterns + indexed refs, layoutPrinciples, implementationGuidance, limitations). Observation, font resource evidence, color contexts/gamut, radius shape ditambah ke payload. Silent clipping overlong paragraph dan dropping excess reference dihapus; schema failure memicu bounded repair atau fallback. Native/local validation tetap. Raw evidence v1, model v2 additive dengan field baru optional. Tidak ada schema DB migration.

## 15. Evidence validation

Vocabulary color menggunakan identity yang sama dengan normalizer, bukan rounded HEX/alpha. Percent dalam color function divalidasi sebagai warna, bukan spacing. Descriptor vocabulary membedakan phrase font family stacks. Concrete unknown lengths, colors, fonts dan refs tetap ditolak. Overview/identity/essence juga diperiksa claim scope. Component binding tanpa counterpart ditolak pada factual claim; explicit target adaptation memakai measured literal sebagai starting point. Focus/hover/active/disabled/loading/pressed claims diperiksa. Rekomendasi imperative dalam field khusus dapat mengusulkan states baru, sedangkan klaim bahwa source mempunyai state tersebut tetap ditolak. Tests mencakup dua jenis statement dalam field guidance. Prose validator bersifat heuristic; deterministic tables tetap authoritative. Prompt injection protection tetap melalui trusted system instructions, minimal structured evidence tanpa raw HTML/site text/selectors, strict schema, safe viewer.

## 16. Struktur DESIGN.md

Canonical section order kompatibel dengan validator dan FIX-07. Overview/capture confidence, visual identity, implementation guide, foundations (color/gamut, computed type styles/stacks/resources, spacing/radius, surfaces/borders/elevation, composition, media, declarations), measured component specs + AI inferred patterns/layout principles, responsive/theme differences jika terbukti, Do/Don't, CSS reference sesuai setting, coverage/limitations. Tidak memaksa empty speculative sections. Multi-view memakai shared/specific partition termasuk observations dan font resources. Enrichment vs measurement-only terlihat jelas.

## 17. Transferable guidance

Pisahkan source observation dan target recommendation. Target dapat menggunakan sidebar, grid, table, navigation atau komponen baru sesuai tugasnya. Reuse hierarchy, color role, density, type contrast, spacing dan surface separation sebagai starting point. Breakpoint dipilih berdasarkan content. Accessible states dan reduced motion merupakan target decision bila belum terukur. Computed stack menjadi candidate font; load/glyph verification tetap diperlukan. Generic CSS dapat diterapkan di berbagai stack. Variants tidak dipaksa menjadi satu radius/shadow.

## 18. Measurement Notes

Dedicated details/summary Measurement notes di DesignTokensView dihapus, termasuk copy key, UI exclusive fields dan CSS. Footer provenance singkat tetap. Raw evidence, model.limitations, guidelines.limitations dan Coverage & Important Limitations di Markdown tetap. Tidak ada warning panel pengganti. Controlled UI test memverifikasi absence. Manual visual review belum dilakukan.

## 19. Historical artifacts

**7/7** stored documents version 2 masih resolvable via `designModelFromEvidence` setelah normalisasi baru. Stored Markdown tidak berubah; derived normalized evidence model dimemoisasi pada result view. Redundant second normalization di document matching dihapus. UI dapat menampilkan warna dari raw evidence yang sebelumnya diabaikan historical Markdown; tidak ada silent regeneration atau persistence. Missing/mismatched evidence tetap memakai unavailable state, historical document dan complete exports tetap tersedia. AI Markdown tidak diparse untuk membuat measured tokens.

## 20. Fallback dan retry

`generateDesignMdFromModel` fallback pada timeout/unconfigured/schema/validation/provider failures; status honest. Retry memakai stored evidence, tidak mengimpor capture; bounded attempts, owner/lease fencing, artifact valid tidak ditimpa pada failure. Enrichment metadata, credit semantics, billing dan settlement tidak diubah. Existing generation, handler/retry integration, dan fallback tests dijalankan. Live verification tidak melakukan DB mutation.

## 21. Performance dan cost observations

Baseline dan updated normalization + rendering + payload serialization pada pasangan evidence yang sama, Windows/Bun satu run per record. Baseline 9–55 ms versus updated snapshot 25–95 ms (fixture 3→4 ms). Warm/cold cache dan process variation memengaruhi angka; tidak mengklaim speedup. Payload distinct sites 17,908–24,115 chars menjadi 27,647–36,088, tetap di bawah 60,000. Capture baru menambah computed properties dalam traversal yang sama. DOM/font/viewport/concurrency bounds tidak berubah; controlled extraction tests lulus. Tidak ada apples-to-apples remote browser capture latency atau peak memory benchmark; source resource bounds diinspeksi. Output budget tetap berasal dari schema, cap response 120,000 chars, stored document 2,000,000 bytes. Live latency/usage di bagian 26. Build client/SSR lulus, warning asset lama provider-bottom-glow.svg unresolved tercatat.

## 22. Before–after pada evidence identik

Before di tabel adalah baseline deterministic render dari HEAD awal; historical documents asli juga direview. After adalah snapshot setelah normalization/spacing/font resource improvements sebelum refinement filter layout defaults. Semua 8 replay termasuk fixture lulus validateDesignMd.

| Domain | Colors | Radius treatments | Type styles | Payload chars | Deterministic doc chars |
| --- | --- | --- | --- | --- | --- |
| bikinpakeai.com | 9 → 12 | 10 → 12 | 7 → 19 | 17,891 → 27,647 | 23,321 → 31,431 |
| www.notion.com (2) | 9 → 9 | 8 → 10 | 4 → 7 | 20,639 → 28,258 | 22,575 → 29,168 |
| wonder.design (2) | 4 → 14 | 6 → 6 | 7 → 18 | 18,292 → 28,691/28,688 | 23,206 → 33,234/33,231 |
| landigo.dev | 22 → 31 | 14 → 16 | 6 → 17 | 24,115 → 36,088 | 29,110 → 39,930 |
| insforge.dev | 16 → 19 | 5 → 5 | 6 → 17 | 17,908 → 28,454 | 22,398 → 29,573 |
| controlled fixture | 5 → 5 | 3 → 3 | 2 → 5 | 4,977 → 7,133 | 11,114 → 13,145 |

- Tiga warna bikinpakeai yang dahulu tidak masuk palette sekarang ada: `oklab(0.282444 0.0192893 -0.0233315)` background 3 samples; `oklab(0.755256 0.1233 0.0960409)` text 4 samples, outside sRGB; `oklab(0.96695 -0.000229478 -0.00284159 / 0.06)` background 18 samples, alpha 0.06.
- Historical Buttons `3.35544e+07px` satu label pill, 8 samples. Sesudah 5 circle dan 3 pill. `9999px` satu sample circle; `12px 12px 0px 0px` verbatim. Generic extreme radius 33 observations menjadi 26 pill dan 7 circle. Geometry lebih penting daripada besar raw radius.
- Wonder 4 colors menjadi 14 termasuk Lab/OKLab/transparency; type combinations 7 menjadi 18 karena variasi berbeda tidak ditimpa representative role.
- Guide lama menetapkan endpoint values sebagai implementasi dan membatasi font family. Live guide baru menyarankan content-driven breakpoints, accessible states, measured spacing sebagai starting vocabulary, font verification dan reduced motion. Bikinpakeai live response menyarankan additional spacing tiers sesuai target content, section width sesuai ruang. Wonder live response memetakan tight gap ke control relationships dan larger gaps ke content grouping, memilih wrap/scroll/collapse menurut product needs.
- Kualitas dari coverage semula hilang, geometry distinction, retained measurements, explicit adaptation dan successful validation. Panjang saja tidak menjadi metric. Glyph, unknown response/interaction, unseen components dan art direction tetap unverified.

## 23. Modified / removed

Implementation commit mencakup 41 files. Daftar lengkap `git show --stat a9290c1`.

- package.json, bun.lock (colorjs.io@0.7.1).
- services/capture/evidence.ts, design-evidence.integration.test.ts.
- types/design-model.ts, services/design/model.ts, model-observation.ts, new model-patterns.ts, model-guidance.ts, capture-comparison.ts, shared-context.ts, model.test.ts.
- synthesis-contract.ts, synthesis-payload.ts, synthesis-values.ts, synthesis-claims.ts, synthesis.ts, synthesis.test.ts.
- utils/design/color-parse.ts, color-tokens.ts, normalize-color.ts, normalize-radius.ts, new radius-geometry.ts, normalize-shape.ts, normalize-surface.ts, normalize-typography.ts, normalize.test.ts, md-css.ts, md-inspector.ts, md-render-guide.ts, md-render-tokens.ts, md-render-components.ts, md-render-merged-components.ts.
- Design Tokens colors-section.tsx, spacing-radius-section.tsx, token-css.ts, token-data.ts, design-tokens-view.tsx, design-tokens-view.test.tsx; config/copy.ts, styles/design-tokens-layout.css.
- Removed obsolete handmade color parsing, HEX-only color validator, typography role-culling branch, duplicated radius inference, dedicated Measurement Notes rendering/CSS/copy, duplicate model build dan silent truncation. No unrelated production files deleted.

## 24. Acceptance criteria matrix

S = source verification, F = controlled fixture/existing integration, L = live stored-evidence synthesis, M = manual visual QA. PASS untuk kontrak yang dibuktikan, tanpa claim bahwa setiap website dan display telah diobservasi.

### Measurement & normalization

| Criterion | Status | Evidence |
| --- | --- | --- |
| Actual pipeline understood | PASS | S, bagian 5–6 dan historical replay. |
| Valid modern CSS colors supported | PASS | F, HEX/RGB/HSL/HWB/Lab/LCH/OKLab/OKLCH/P3. |
| Previously omitted OKLab handled | PASS | F + L, exact three values Bikinpakeai. |
| Alpha preserved | PASS | F, 0.06 OKLab, 0.6 P3, transparent/RGBA copy. |
| Wide gamut truthful | PASS | F + L, P3/OKLab original CSS, no mapped HEX. |
| Equivalent colors normalized | PASS | F, HEX/RGB%/HSL merge, shared identity. |
| Meaningful color distinctions preserved | PASS | F, alpha, P3 vs sRGB, context retained. |
| Extreme radius interpreted appropriately | PASS | F + historical, scientific px, pill/circle. |
| Asymmetric radii accurate | PASS | F, exact 12px 12px 0px 0px, ellipse. |
| Font measurement limitations truthful | PASS | F, stack/declared resources/glyph uncertainty. |
| Meaningful typography/spacing patterns | PASS | F + replay, distinct combinations/observed steps. |

### AI synthesis

| Criterion | Status | Evidence |
| --- | --- | --- |
| Reusable design guidance | PASS | L, variants, token mapping, target spacing tiers. |
| Source layout separated from instructions | PASS | S + L, interpretation vs adaptations and content-driven width. |
| Measured facts evidence-grounded | PASS | S + F, model, literal/reference rejection. |
| Inferred patterns represented | PASS | S + L, role confidence and AI inference. |
| Recommendations distinct | PASS | F + L, explicit guidance field/heading and target validation. |
| Unsupported values prevented | PASS | F + L, unknown color/length/font/ref rejection; prose heuristic limit documented. |
| Structured output validated | PASS | F + L, local Zod and document validation. |
| Evidence validation effective | PASS | F, schema/unknown_value/unsupported_claim/unknown_reference. |
| Completeness not arbitrarily shortened | PASS | S + L, no silent truncation; comprehensive deterministic tables. |
| Prompt injection protections intact | PASS | S + F, system instructions, minimal measured payload, schema and validation. |

### DESIGN.md quality

| Criterion | Status | Evidence |
| --- | --- | --- |
| Source visual language explained | PASS | L, neutral surface, foreground hierarchy, accents. |
| Color system useful | PASS | F + L, context, gamut/alpha and exact color CSS. |
| Typography useful | PASS | F + L, measured variants and resource uncertainty. |
| Spacing/layout useful | PASS | F + L, observed spacing step, layout, target content. |
| Observed components documented | PASS | F + L, measured treatments/ref citations. |
| Transferable guidance | PASS | L, target decisions/generic CSS. |
| Unknown interaction states not fabricated | PASS | F, unsupported claim rejection, recommendation distinction. |
| Unknown responsive behavior not fabricated | PASS | F + L, captured endpoints and no verified breakpoint claims. |
| Material limitations documented | PASS | S + F, coverage/scope and stored evidence. |
| Suitable for AI coding agent | PASS | L, actionable guidance and canonical CSS; cross-project adoption not empirically trialed. |

### Design Tokens UI

| Criterion | Status | Evidence |
| --- | --- | --- |
| Dedicated Measurement Notes removed | PASS | S + F, no details/copy/CSS; absence test. |
| Underlying evidence preserved | PASS | S, model/metadata limitations + Markdown coverage. |
| Modern swatches render appropriately | PARTIAL | S + F, CSS validation/copy and checkerboard; M actual gamut/pixel display NOT VERIFIED. |
| Copy accurate | PASS | F, exact RGBA/P3 and raw radius. |
| Radius presentation meaningful | PASS | S + F, geometry labels/original copy; M visual pending. |
| Typography truthful | PASS | F, measured size note, stack/resource/fallback label. |
| Uses normalized measurements | PASS | S + F, DesignTokenModel from evidence; no prose parse. |
| Historical tokens accessible | PASS | 7/7 matching stored records; missing evidence unavailable path tested. |

### Reliability

| Criterion | Status | Evidence |
| --- | --- | --- |
| Fallback functional | PASS | F + live rejection/fallback, deterministic documentation. |
| Bounded retry | PASS | S + F, two attempts and retry tests. |
| Retry doesn't recapture | PASS | S + F, stored evidence, no capture dependency. |
| Credit semantics unchanged | PASS | S, no billing/settlement edits; existing retry tests. |
| Failed synthesis doesn't overwrite valid artifact | PASS | S + F, fenced persistOutcome, retry/handler integration. |
| Complete export functional | PASS | F, exact Copy/Download and source viewer tests. |
| FIX-07 viewer compatible | PASS | F, rendered/source, line numbers/large doc suite. |
| Other modes unaffected | PASS | S + F, HTML/crawl result/ boundary; no other mode logic touched. Images live provider not exercised. |

## 25. Verification

| Command/check | Actual result |
| --- | --- |
| `bun run typecheck` | PASS, repeated after final code. |
| `bunx --no-install biome check <changed TS/TSX/CSS + package.json>` | PASS, 40 files, no diagnostics; subsequent claim fix checked as well. |
| `bun run lint` | FAIL, repo-wide 669 files, 122 errors, 263 warnings, 56 infos. JSON reporter cross-check identified zero diagnostics in changed paths; all 441 outside phase. No unrelated formatting churn. |
| `bun run build` | PASS, client and SSR, exit 0; existing unresolved SVG asset warning. |
| `bunx --no-install vitest run src/features/scrape/utils/design src/features/scrape/services/design src/features/scrape/components/results/design src/features/scrape/services/capture/design-evidence.integration.test.ts src/features/scrape/components/shared/markdown-source-highlight.test.ts src/features/scrape/components/shared/markdown-document-view.test.tsx src/features/scrape/components/shared/document-surface.test.tsx src/features/scrape/components/results/crawl/crawl-result-view.test.tsx src/features/scrape/components/results/html/html-result-view.test.tsx src/features/scrape/components/detail/result-boundary.test.tsx --maxWorkers=4` | PASS, 23 files / 159 tests (125.39 s), including browser capture fixture, existing design integration, result and viewer. |
| Post-refinement normalize.test, model.test, synthesis.test, design-evidence.integration.test, design-tokens-view.test | PASS, 5 files / 43 tests (23.61 s). |
| Claim recommendation regression `bunx --no-install vitest run src/features/scrape/services/design/synthesis.test.ts src/features/scrape/services/design/generate.test.ts` | PASS, 2 files / 31 tests (1.81 s). |
| Historical replay | PASS, 7 records + 1 fixture deterministic document validation; 7/7 historical model/evidence matching. |
| OKLab comparison | PASS, actual upstream function as section 9. |
| `git diff --check` | PASS. |
| Automated screenshot-based Browser QA / manual visual UI | NOT VERIFIED, excluded by brief/AGENTS; controlled browser extraction verification only. |
| Full unrelated repository test suite | NOT RUN, focused existing tests as requested. |

## 26. Live synthesis

Initial Wonder replay with stored evidence: configured `crawlsel` model on 9Router Responses, attempt 1, 30,467 ms, payload 28,115 chars, 9,008 input / 1,617 output tokens, finish stop, 8,398 response chars, **applied**, document 40,972 chars, zero validation issues. Second Bikinpakeai replay after spacing/font resource/schema updates: attempt 1, 29,486 ms, payload 27,647 chars, 9,077 input / 1,583 output tokens, finish stop, 8,498 response chars, **applied**, document 40,043 chars (40,103 bytes, 821 lines), zero validation issues.

After stricter state claim validation, a further Bikinpakeai live replay failed twice with `unsupported_claim` on loading/disabled states inside implementationGuidance. Attempt 1: 27,994 ms, input 9,098/output 1,509; repair 28,020 ms, input 10,671/output 1,507. Fallback returned 31,431 chars with zero document validation issues. This identified a true false positive for target-adaptation prose. Validator was corrected and tested so recommendation imperatives may propose states while source claims remain checked. Final rerun **PASS / applied**, attempt 1, 40,477 ms, payload 27,647 chars, input 9,098/output 2,181 tokens, finish stop, response 10,313 chars, document 41,788 chars, zero document validation issues.

All replays used generateDesignMdFromModel and actual provider return through native/local schema/evidence/document validation. No recapture or DB artifact rewrite; provider usage consumed as measured, no application credit operation.

## 27. Remaining limitations

- Actual glyph font needs platform-font observation verified on remote browser; declared status cannot prove glyph. Top border only, no all-side audit. Existing source capture is bounded; missing interaction/breakpoints and media/illustration direction stay unknown.
- CSS motion declarations and additional layout/media/effects depend on capture evidence, playback unverified. Observation list representative; generic component labels depend on DOM markers. Historical Markdown remains unchanged until explicit regeneration; improved UI tokens recover available evidence.
- Natural-language claim validation heuristic, deterministic measured token data authoritative. Provider verification specific to configured alias/backends actually exercised.
- Live gamut display and manual mobile/desktop UI verification NOT VERIFIED. No comparative remote capture/peak memory benchmark, no separate dashboard/editorial/portfolio/ecommerce artifacts confirmed. Full repo lint fails outside phase. No deployment changes.

## 28. Commits

- Implementation `a9290c157995a3de502488a16fcefb7c46f45672` (`feat(design): normalize measured tokens and generate transferable design guidance`).
- Validator follow-up `eb17b89e7e451de4b6c53cdfe2bf461786d8666e` (`fix(design): distinguish target state guidance from source claims`). Final typecheck, scoped lint, build and live synthesis passed after this fix.
- Report committed separately. Prompt modifications stay local. No push or deploy per explicit brief.

## 29. UI-28 handoff

Use updated normalized model, shared DocumentSurface and source/adaptation guidance. Pending manual review: P3/OKLab swatches, translucent backgrounds, circle/pill/asymmetric radius, font fallback labels, no Measurement Notes, rendered/source/complete Copy/Download on comprehensive documents at relevant screen sizes. UI-28 only on separate instruction. No claim of production-provider or deployment verification.
