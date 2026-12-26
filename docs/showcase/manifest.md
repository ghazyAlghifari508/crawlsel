# UI-05 demonstration asset manifest

Extraction date: 2026-12-25. All landing assets are local; nothing is fetched or extracted when a visitor opens the landing page.

## Source website

- **Name:** Northlight — an original demonstration website authored for this showcase.
- **Source URL:** `https://northlight.press` is the presentation domain used in the sitemap. The actual extraction ran against the local static copy at `docs/showcase/northlight/` over `http://127.0.0.1:<port>/`.
- **Origin:** Original HTML, CSS and page structure written for Crawlsel. Northlight is not a live third-party website, does not endorse Crawlsel, and is not presented as a customer.
- **Why original:** suitable third-party websites with clear usage rights for screenshots, markup and photography were not available. The fallback allowed by the phase prompt — a properly designed original demonstration website with real extraction results — was used instead. Each feature uses a different page or section of the site so the demonstrations remain visually distinct.

## Asset origin and permissions

| Asset | Origin | Permission / attribution |
| --- | --- | --- |
| `docs/showcase/northlight/` | Original HTML/CSS authored for Crawlsel | Owned by the project |
| `docs/showcase/northlight/fonts/fraunces-latin.woff2` | Fraunces via Google Fonts (`fonts.gstatic.com`) | SIL Open Font License 1.1 |
| `docs/showcase/northlight/fonts/inter-latin.woff2` | Inter Variable from `@fontsource-variable/inter` | SIL Open Font License 1.1 |
| `docs/showcase/northlight/photos/highlands-light.jpg` | Unsplash `photo-1470071459604-3b5ec3a7fe05` | Unsplash License |
| `docs/showcase/northlight/photos/quiet-architecture.jpg` | Unsplash `photo-1487958449943-2429e8be8625` | Unsplash License |
| `docs/showcase/northlight/photos/north-atlantic.jpg` | Unsplash `photo-1518837695005-2083093ee35b` | Unsplash License |
| `docs/showcase/northlight/photos/desert-forms.jpg` | Unsplash `photo-1509316785289-025f5b846b35` | Unsplash License |
| `docs/showcase/northlight/photos/still-water.jpg` | Unsplash `photo-1501785888041-af3ef285b470` | Unsplash License |
| `docs/showcase/northlight/photos/long-road.jpg` | Unsplash `photo-1500530855697-b586d89ba3ee` | Unsplash License |
| `docs/showcase/northlight/photos/cabin-lake.jpg` | Unsplash `photo-1470770841072-f978cf4d019e` | Unsplash License |
| `public/showcase/northlight-hero.webp` | 1440×900 Playwright screenshot of the Northlight home page | Derived from the original demo site |
| `public/showcase/northlight-feature.webp` | 1440×900 Playwright screenshot of the Northlight featured story | Derived from the original demo site |
| `public/showcase/northlight-gallery.webp` | 1440×900 Playwright screenshot of the Northlight gallery | Derived from the original demo site |
| `public/showcase/photos/*.webp` | 640px WebP copies of six Northlight photographs | Derived from the Unsplash assets above |

Outstanding permission requirements: none blocking. Unsplash images are used under the Unsplash License (free commercial and non-commercial use, no attribution required; resale of unmodified copies is not permitted). Re-check the license before any future redistribution outside the landing showcase. The Northlight name and layout are original to this project.

## Feature-by-feature provenance

| Feature | Actual extracted data | Explanatory visualization |
| --- | --- | --- |
| Crawl Website | `crawlWebsite` from `src/features/scrape/services/crawl/engine.ts` ran against the local Northlight site with `maxPages: 10`, `maxDepth: 2`, `mainContentOnly: true`, `followSubdomains: false`, empty URL regex. The 10 pages, titles, depths and parent paths in `showcase-data.ts` (`CRAWL_SITE`) are that result. | The sitemap layout, curved edges and reveal timing are a client-side presentation of the crawl result. |
| DESIGN.md | Computed styles were read from the rendered hero with Playwright and `collectVisualEvidence` (`src/features/scrape/services/capture/evidence.ts`). Typography, palette, spacing and button values in `DESIGN_SHOWCASE` are those measurements. | The design-spec panel, probing outlines and active-block highlights are an explanatory visualization of the measured values, not a generated DESIGN.md document. |
| HTML | The rendered DOM of `#featured-story` on the home page was read with Playwright. Tag names, attributes and text in `HTML_EXCERPT` are unchanged; whitespace was normalized for readable line display. | Line numbers, line-range emphasis and element highlight rectangles (measured from the screenshot) are an explanatory visualization. |
| Images | `collectPageImages` (`src/features/scrape/services/capture/image-discovery.ts`) discovered the six gallery images with their source URLs, alt text and natural dimensions (`1400×834`, `1400×933`, etc.). The metadata shown in the collection is that data. | The source anchor boxes are measured rectangles from the gallery screenshot. The shared-element flight into the collection is an explanatory animation; the landing does not download or extract at runtime. |

## Extraction method

- A local static server served `docs/showcase/northlight/` at `http://127.0.0.1:<port>/`.
- Playwright 1.62 (local Chromium, headless) rendered the site at 1440×900.
- Screenshots were captured as PNG and converted to WebP (quality 80, libwebp) for the landing.
- `collectVisualEvidence` and `collectPageImages` ran on the rendered page; `crawlWebsite` ran with an injected local `load`/`robots` dependency against the same server.
- Gallery photos were resized to 640px wide WebP (quality 78) for the landing; the demo site keeps the 1400px JPEG originals.

## Landing asset list

- `public/showcase/northlight-hero.webp` (69 KB, 1440×900)
- `public/showcase/northlight-feature.webp` (54 KB, 1440×900)
- `public/showcase/northlight-gallery.webp` (104 KB, 1440×900)
- `public/showcase/photos/highlands-light.webp`
- `public/showcase/photos/quiet-architecture.webp`
- `public/showcase/photos/north-atlantic.webp`
- `public/showcase/photos/desert-forms.webp`
- `public/showcase/photos/still-water.webp`
- `public/showcase/photos/cabin-lake.webp`

Source code for the presentation data is `src/features/landing/components/showcase-data.ts`.

## UI-06 — Build Your Own asset manifest

Added 2026-12-25; revised 2026-12-25 (UI-06.1 composition refinement, UI-06.2 visual density and illustration simplification, and UI-06.3 design reconstruction motion). The Build Your Own section is a client-side presentation only; it never runs an extraction, browser session, AI request or code generation on the landing page.

### Reused and new assets

| Asset | Origin | Permission / attribution | Use in UI-06 |
| --- | --- | --- | --- |
| `public/showcase/northlight-feature.webp` | UI-05 Playwright screenshot of the Northlight featured story | Derived from the original demonstration site | UI-05 HTML inspection reference; retained in showcase data, no longer used by the UI-06 Column 01 reference article |
| `public/showcase/photos/quiet-architecture.webp` | Unsplash `photo-1487958449943-2429e8be8625`, 640px WebP | Unsplash License | Column 01 reference article and image transition; Column 03 Work project |
| `public/showcase/photos/still-water.webp` | Unsplash `photo-1501785888041-af3ef285b470`, 640px WebP | Unsplash License | Column 01 final component, Column 02 customized interface photograph, Column 03 Home and Journal |
| `public/showcase/photos/highlands-light.webp` | Unsplash `photo-1470071459604-3b5ec3a7fe05`, 640px WebP | Unsplash License | Column 02 original reference photograph; Column 03 Journal |
| `public/showcase/photos/desert-forms.webp`, `north-atlantic.webp`, `cabin-lake.webp` | Unsplash assets recorded above | Unsplash License | Column 03 Work, Journal and About page compositions |
| `public/showcase/fonts/fraunces-latin.woff2` | Copy of `docs/showcase/northlight/fonts/fraunces-latin.woff2` (Fraunces via Google Fonts) | SIL Open Font License 1.1 | Column 01 reference article headline and Column 02 reference interface; loaded with `@font-face` as `Build Fraunces` |

No new screenshots or external images were added. All image references are local; the section does not hotlink third-party assets or embed live iframes.

### Column provenance

| Column | Actual extracted data | Original explanatory content |
| --- | --- | --- |
| Recreate an interface | The reference article is rebuilt from the real Northlight `article.feature` markup, the extracted `quiet-architecture` photograph, the measured typography and palette, and the `#featured-story` HTML excerpt from UI-05. Element highlight rectangles are measured from the rendered DOM nodes (`article`, `img`, `h2`, `a`), so the selector label, website highlight and HTML line emphasis stay aligned. | The concise HTML excerpt and the `StoryCard` JSX example are explanatory developer code, not Crawlsel output. The final `StoryCard.tsx` card is the visitor's own implementation of the same content with an applied image and styling. |
| Make the design your own | `DESIGN_REFERENCE` reads the measured display family, palette and button radius from `DESIGN_SHOWCASE`; the original and customized photographs come from `IMAGES_SHOWCASE`. | The reference interface, its copy and the customized Tidewater composition are original demonstration content. The original Northlight composition is shown first, then its heading, photograph, CTA and palette separate and travel into a new text-led, dark/lime Tidewater layout. Fraunces renders the reference state; the customized state uses the project's Uncut Sans/Inter stack. |
| Build beyond a single page | `STRUCTURE_ROUTES` uses three representative relationships from the bounded Northlight crawl (`/collections`, `/stories`, `/about`). | The planned `tidewater.studio` site, its navigation, page paths and five sequentially presented page compositions are original demonstration content. The page compositions are static wireframes, not generated routes or production pages. |

### Accuracy and limitations

- Crawlsel extracts rendered HTML, design specifications, images and crawl inventories. It does not convert HTML to React, generate production components, edit designs or create routes/pages.
- No UI-06 element is interactive: there are no conversion buttons, editors, route builders or fake controls. The illustrations are `aria-hidden` and motion-only.
- The Build Your Own section reuses UI-05 data and assets but not its complete demonstrations. Column 01 presents one dominant stage at a time (reference → HTML/JSX code → own component); Column 02 runs a shared-element design reconstruction (original reference → separated heading, photograph, CTA and palette → recomposition → customized Tidewater interface); Column 03 shows three route relationships and then one planned page at a time.
- UI-06.2 removed the simultaneous four-panel code layout, the tall DESIGN.md sidebar, image metadata, the five-page miniature grid and the tiny uppercase status labels. UI-06.3 removes the remaining Column 02 sidebar and browser chrome, and moves typography, palette, CTA and photography into the shared animation stage.
- Visual readability and motion quality were not manually verified in a browser; only static checks and the production build were run. Remaining visual acceptance criteria require manual inspection.
- Outstanding permission requirements: none blocking. The Fraunces font is SIL OFL 1.1; the Unsplash photos remain under the Unsplash License. Re-check both licenses before redistribution outside this landing showcase.

## UI-08 — Website Inspiration Showcase asset manifest

Added 2026-12-25. The section is a client-side marketing presentation only; it never runs an extraction, browser session, AI request or credit charge on the landing page.

### Asset sources and capture method

- Twelve real websites were captured from their publicly accessible desktop homepages with Playwright 1.62 (local Chromium, headless), viewport 1440×900, deviceScaleFactor 2 (2880×1800 PNG).
- Cookie banners, region prompts and newsletter overlays were dismissed with the page's own controls before capture; no site protection, login or paywall was bypassed.
- `stripe.webp` keeps the top 1440×800 of the 1440×900 capture to exclude the site's floating chat widget.
- Captures were converted to 880 px wide WebP (quality 82, libwebp) with FFmpeg, which is 2× the widest rendered size (440 px). Total landing payload: 307 KB for all twelve files.
- No screenshot is hotlinked or fetched at runtime; every file lives in `public/showcase/inspiration/`.

### Manifest

The implementation manifest is `src/features/landing/components/inspiration-data.ts` (name, source URL, category, local asset path, intrinsic dimensions, capture date and viewport, attribution, permission note, alt text). Summary:

| Asset (`public/showcase/inspiration/`) | Website | Category | Source URL | Captured | Original viewport | Local size | Attribution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `linear.webp` | Linear | SaaS | https://linear.app/ | 2026-12-25 | 1440×900 | 880×550 | Linear (linear.app) |
| `kinfolk.webp` | Kinfolk | Editorial | https://www.kinfolk.com/ | 2026-12-25 | 1440×900 | 880×550 | Kinfolk (kinfolk.com) |
| `aesop.webp` | Aesop | E-commerce | https://www.aesop.com/ | 2026-12-25 | 1440×900 | 880×550 | Aesop (aesop.com) |
| `instrument.webp` | Instrument | Portfolio | https://www.instrument.com/ | 2026-12-25 | 1440×900 | 880×550 | Instrument (instrument.com) |
| `bellroy.webp` | Bellroy | E-commerce | https://bellroy.com/ | 2026-12-25 | 1440×900 | 880×550 | Bellroy (bellroy.com) |
| `monocle.webp` | Monocle | Editorial | https://monocle.com/ | 2026-12-25 | 1440×900 | 880×550 | Monocle (monocle.com) |
| `resend.webp` | Resend | SaaS | https://resend.com/ | 2026-12-25 | 1440×900 | 880×550 | Resend (resend.com) |
| `gentlewoman.webp` | The Gentlewoman | Editorial | https://thegentlewoman.co.uk/ | 2026-12-25 | 1440×900 | 880×550 | The Gentlewoman (thegentlewoman.co.uk) |
| `our-legacy.webp` | Our Legacy | E-commerce | https://www.ourlegacy.com/ | 2026-12-25 | 1440×900 | 880×550 | Our Legacy (ourlegacy.com) |
| `pentagram.webp` | Pentagram | Portfolio | https://www.pentagram.com/ | 2026-12-25 | 1440×900 | 880×550 | Pentagram (pentagram.com) |
| `stripe.webp` | Stripe | SaaS | https://stripe.com/ | 2026-12-25 | 1440×900, top 1440×800 kept | 880×488 | Stripe (stripe.com) |
| `basic-dept.webp` | BASIC/DEPT | Portfolio | https://basicagency.com/ | 2026-12-25 | 1440×900 | 880×550 | BASIC/DEPT (basicagency.com) |

Display boxes: every reference renders in the same 16:10 box (desktop 420 px, tablet 340 px, mobile 280 px wide) with the screenshot cropped from the top (`object-fit: cover; object-position: center top`); the intrinsic asset ratio is kept only for the `width`/`height` attributes that reserve the box before load.

### Attribution and permission status

No written reproduction licence was obtained from any of the twelve sites. Each image is a screenshot of a publicly accessible marketing page, shown as an editorial design reference with attribution. Trademarks and design rights remain with the site owners; nothing implies a partnership, customer relationship, endorsement or that the site was generated or cloned by Crawlsel. Confirm trademark and copyright clearance before commercial publication, or replace an entry with a licensed asset.

### Reference study

Landing pages studied before implementation: Mobbin, Godly, Framer, Wonder Design, Apify and Firecrawl. Findings that shaped the section:

- Mobbin and Godly lead with the real interface at large scale; curation carries the message and metadata stays out of the visual field.
- Framer and Apify alternate compact, technical sections with generous negative space and a single wide showcase band.
- Wonder Design sets the typography (Uncut Sans display, Inter body), dark canvas and hairline restraint; no reference design system was imported.
- The section therefore uses two continuous, opposing rows of large real screenshots with a subtle edge mask, no cards, no labels, no browser chrome and no CTA.

## UI-17 — Public Inspiration gallery asset manifest

Added 2026-12-26. The catalogue lives in `src/features/inspiration/catalog.ts`; the landing marquee (UI-08) now reads the same entries, so one manifest and one set of files serve both surfaces.

### Sources and capture method

- 20 real websites captured from their publicly accessible desktop homepages with Playwright 1.62 (local Chromium, headless) at viewport 1440×900, device scale factor 2 (2880×1800 PNG), light color scheme.
- Consenting or closing each site's own cookie/newsletter overlays with its visible controls (`Accept all`, `Opt out`, the dialog's close button) was the only interaction; no protection, login or paywall was bypassed.
- Two further candidates were dropped: `bruno-simon.com` never left its WebGL loading state in headless Chromium, and `emilkowalski.com` refused the connection.
- Screenshots converted with Pillow to 880×550 WebP (quality 80) thumbnails in `public/showcase/inspiration/` and 1760×1100 WebP (quality 78) detail previews in `public/inspiration/preview/`. Total: 0.48 MB thumbnails plus 1.20 MB previews.
- Nothing is hotlinked or fetched at runtime; the gallery never runs an extraction.

### Catalogue

| Slug (`public/showcase/inspiration/<slug>.webp`) | Website | Category | Source URL | Captured |
| --- | --- | --- | --- | --- |
| `linear` | Linear | SaaS | https://linear.app/ | 2026-12-26 |
| `resend` | Resend | SaaS | https://resend.com/ | 2026-12-26 |
| `stripe` | Stripe | SaaS | https://stripe.com/ | 2026-12-26 |
| `vercel` | Vercel | SaaS | https://vercel.com/ | 2026-12-26 |
| `raycast` | Raycast | SaaS | https://www.raycast.com/ | 2026-12-26 |
| `rauno` | Rauno Freiberg | Portfolio | https://rauno.me/ | 2026-12-26 |
| `paco` | Paco Coursey | Portfolio | https://paco.me/ | 2026-12-26 |
| `lynn-fisher` | Lynn Fisher | Portfolio | https://lynnandtonic.com/ | 2026-12-26 |
| `maggie-appleton` | Maggie Appleton | Portfolio | https://maggieappleton.com/ | 2026-12-26 |
| `aesop` | Aesop | E-commerce | https://www.aesop.com/ | 2026-12-26 |
| `bellroy` | Bellroy | E-commerce | https://bellroy.com/ | 2026-12-26 |
| `our-legacy` | Our Legacy | E-commerce | https://www.ourlegacy.com/ | 2026-12-26 |
| `studio-nicholson` | Studio Nicholson | E-commerce | https://www.studionicholson.com/ | 2026-12-26 |
| `kinfolk` | Kinfolk | Editorial | https://www.kinfolk.com/ | 2026-12-26 |
| `monocle` | Monocle | Editorial | https://monocle.com/ | 2026-12-26 |
| `the-gentlewoman` | The Gentlewoman | Editorial | https://thegentlewoman.co.uk/ | 2026-12-26 |
| `cereal` | Cereal | Editorial | https://www.readcereal.com/ | 2026-12-26 |
| `instrument` | Instrument | Agency | https://www.instrument.com/ | 2026-12-26 |
| `pentagram` | Pentagram | Agency | https://www.pentagram.com/ | 2026-12-26 |
| `basic-dept` | BASIC/DEPT | Agency | https://www.basicagency.com/ | 2026-12-26 |
| `studio-freight` | Studio Freight | Agency | https://studiofreight.com/ | 2026-12-26 |

Every asset renders in a fixed 16:10 box (880×550 intrinsic) with the screenshot cropped from the top; the detail page uses the 1760×1100 preview at the wide content width.

### Attribution and permission status

No written reproduction licence was obtained for any of the 21 sites. Each file is a screenshot of a publicly accessible marketing page, shown as an editorial design reference with attribution; trademarks and design rights remain with the site owners, and nothing implies a partnership, endorsement or that the site was generated or cloned by Crawlsel. Confirm trademark and copyright clearance before commercial publication, or replace an entry with a licensed asset.

### Reference study

Godly, Land-book, Mobbin, Siteinspire, Awwwards and Wonder Design were inspected as live pages at 1440×900, not from marketing copy. What shaped this page:

- Godly, Siteinspire and Land-book keep the screenshot as the only visual weight: no card frames, 2–4 px rounding, metadata outside the image, and a single quiet underline or text signal for the selected filter.
- Mobbin's grid is dense but everything else on the page is muted; Land-book's category row sits directly above the grid and wraps on narrow widths.
- Awwwards dims metadata and uses very small type for secondary labels, which reads as clutter at gallery scale; those labels were dropped rather than copied.
- Wonder Design sets the dark canvas, Uncut Sans display, Inter body and hairline borders already used by Crawlsel, so the new page inherits the existing tokens rather than importing a look.
