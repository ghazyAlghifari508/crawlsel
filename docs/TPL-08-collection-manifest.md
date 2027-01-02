# TPL-08 — Initial Template Collection Manifest

Prepared 2026-01-02. This manifest lists the actual candidates prepared for the initial Crawlsel Templates collection. Every template below exists as a **draft** in the local PostgreSQL database, created through `createTemplateDraft` and `ingestTemplateResource` (no direct inserts, no production seeding). Nothing has been published.

Category vocabulary in the codebase (`TEMPLATE_CATEGORIES`) is `saas`, `portfolio`, `ecommerce`, `editorial`, `agency`. The phase prompt's suggested `product` category does not exist and was not invented; the distribution was adapted accordingly.

## Collection candidates

| Name | Type | Category | Source | License | Resources | Readiness | Publication |
| ---- | ---- | -------- | ------ | ------- | --------- | --------- | ----------- |
| Agency Bold Yellow | DESIGN.md | agency | `StartBootstrap/startbootstrap-agency` @ `b2d5d5c` (dist) | MIT | `design_md` 10.6 KB, `design_data` v2 valid, thumbnail 1440×900 | Ready for review | Draft; publication validator passes; **not published** (awaiting owner approval) |
| Freelancer Flat Teal | DESIGN.md | portfolio | `StartBootstrap/startbootstrap-freelancer` @ `5bc65b4` | MIT | `design_md` 9.8 KB, `design_data` v2 valid, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Grayscale Dark Teal | DESIGN.md | saas | `StartBootstrap/startbootstrap-grayscale` @ `d974402` | MIT | `design_md` 10.3 KB, `design_data` v2 valid, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Creative Coral Launch | DESIGN.md | agency | `StartBootstrap/startbootstrap-creative` @ `b1762d8` | MIT | `design_md` 9.8 KB, `design_data` v2 valid, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Northlight Editorial Journal | DESIGN.md | editorial | Project-owned `docs/showcase/northlight/` | LicenseRef-Crawlsel-Project-Owned (HTML/CSS); OFL 1.1 fonts; Unsplash License photos | `design_md` 10.4 KB, `design_data` v2 valid, thumbnail 1440×900 | Rights verification required | Draft; blocked by `REDISTRIBUTION_NOT_PERMITTED` (photo redistribution scope) |
| Kedai Lereng Coffee | DESIGN.md | ecommerce | Administrator-provided `kedai-lereng-specialty-coffee.zip` | LicenseRef-Admin-Provided (no license notice in archive) | `design_md` 10.7 KB, `design_data` v2 valid, thumbnail 1440×900 | Rights verification required | Draft; blocked by `REDISTRIBUTION_NOT_PERMITTED` |
| Agency Bold Yellow Site | HTML | agency | `StartBootstrap/startbootstrap-agency` @ `b2d5d5c` | MIT | ZIP 1.0 MB / 24 entries, entry `index.html`, 23 assets, preview OK, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Freelancer Teal Site | HTML | portfolio | `StartBootstrap/startbootstrap-freelancer` @ `5bc65b4` | MIT | ZIP 187 KB / 10 entries, entry `index.html`, 9 assets, preview OK, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Grayscale Launch Site | HTML | saas | `StartBootstrap/startbootstrap-grayscale` @ `d974402` | MIT | ZIP 1.1 MB / 8 entries, entry `index.html`, 7 assets, preview OK, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Creative Coral Site | HTML | agency | `StartBootstrap/startbootstrap-creative` @ `b1762d8` | MIT | ZIP 1.5 MB / 16 entries, entry `index.html`, 15 assets, preview OK, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |
| Shop Homepage Grid | HTML | ecommerce | `StartBootstrap/startbootstrap-shop-homepage` @ `fb3a490` | MIT | ZIP 34 KB / 3 entries, entry `index.html`, 2 assets, preview OK, thumbnail 1440×900 | Ready for review (with preview note) | Draft; validator passes; **not published**. Product imagery loads from remote placeholder URLs and does not appear in the isolated preview |
| Clean Blog Editorial | HTML | editorial | `StartBootstrap/startbootstrap-clean-blog` @ `1ebc4f8` | MIT | ZIP 5.9 MB / 11 entries, 4 HTML pages, entry `index.html`, 7 assets, preview OK, thumbnail 1440×900 | Ready for review | Draft; validator passes; **not published** |

## Notes per candidate group

### Start Bootstrap (MIT, verified)

- Repositories inspected at the revisions recorded above; each `LICENSE` file is MIT, and the compiled `styles.css` keeps the Start Bootstrap MIT header.
- Upstream states all free themes are released under MIT and may be used commercially. No separate per-asset license file exists for bundled demo photographs/illustrations; they ship in the MIT repository and are recorded as such in `licenseNotes`.
- Scripts (`js/scripts.js`), `README.md` and `LICENSE` are not included in the stored archives because the TPL-06 archive contract (`ALLOWED_EXTENSION_MIME`) accepts only HTML, CSS, images, icons and fonts. The isolated preview strips scripts by design (TPL-05), so interactive behaviours (navbar scroll states, portfolio modals, lightbox, contact forms) are inactive in the preview while static layout and styling render.
- Fonts and icons in the upstream HTML load from CDNs (Google Fonts, Font Awesome, Bootstrap CDN); the preview blocks external requests, so fallback system fonts apply in the preview. The stored CSS and image assets are local and intact.

### Northlight (project-owned)

- Original Crawlsel demonstration site (`docs/showcase/northlight/`), 10 HTML pages, local `site.css`, bundled Fraunces/Inter woff2 (SIL OFL 1.1) and seven Unsplash photographs.
- `docs/showcase/manifest.md` clears the Unsplash photos for the landing showcase and requires re-checking the license before redistribution outside it. Catalog redistribution of those photos has not been approved, so `redistribution` stays `unverified` and the draft remains unpublished.
- No HTML template was created from Northlight: the showcase site is already consumed by the landing page and its redistribution scope is the same open question.

### Kedai Lereng (administrator-provided)

- ZIP contains `01-beranda.html`, `02-menu.html`, `03-tentang.html` and `README.txt` (README states the pages were generated with ZonaLLM). No license or copyright notice is included.
- One documented repair was applied to `01-beranda.html`: the upstream file begins with a stray `X` followed by a duplicated `<!DOCTYPE html>`; the stored copy starts with a single `<!DOCTYPE html>`. All other bytes are unchanged.
- The three pages are fixed `1440px` desktop frames without `@media` rules; the DESIGN.md documents this and gives concrete responsive steps. The pages use no images or scripts.

## Resources not used

- Existing Crawlsel extractions owned by the administrator (`insforge.dev`, `faizintifada.com` HTML and DESIGN.md) are third-party sites without verified redistribution rights; they were left out of the collection and untouched.
- The HTML5 UP site was unreachable from this environment; no HTML5 UP template was acquired or assumed redistributable.
- No new extraction jobs were executed; no credits were consumed.
