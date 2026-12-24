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

Added 2026-12-25. The Build Your Own section is a client-side presentation only; it never runs an extraction, browser session, AI request or code generation on the landing page.

### Reused and new assets

| Asset | Origin | Permission / attribution | Use in UI-06 |
| --- | --- | --- | --- |
| `public/showcase/northlight-feature.webp` | UI-05 Playwright screenshot of the Northlight featured story | Derived from the original demonstration site | Column 01 reference interface (cropped by CSS) |
| `public/showcase/photos/quiet-architecture.webp` | Unsplash `photo-1487958449943-2429e8be8625`, 640px WebP | Unsplash License | Column 01 reference and recreated component |
| `public/showcase/photos/still-water.webp` | Unsplash `photo-1501785888041-af3ef285b470`, 640px WebP | Unsplash License | Column 01 final component, Column 02 customized interface, Column 03 Home composition |
| `public/showcase/photos/highlands-light.webp` | Unsplash `photo-1470071459604-3b5ec3a7fe05`, 640px WebP | Unsplash License | Column 02 original interface and image asset |
| `public/showcase/photos/desert-forms.webp`, `north-atlantic.webp`, `cabin-lake.webp` | Unsplash assets recorded above | Unsplash License | Column 03 Work/About page compositions |
| `public/showcase/fonts/fraunces-latin.woff2` | Copy of `docs/showcase/northlight/fonts/fraunces-latin.woff2` (Fraunces via Google Fonts) | SIL Open Font License 1.1 | Column 02 reference interface only; loaded with `@font-face` as `Build Fraunces` |

No new screenshots or external images were added. All image references are local; the section does not hotlink third-party assets or embed live iframes.

### Column provenance

| Column | Actual extracted data | Original explanatory content |
| --- | --- | --- |
| Recreate an interface | `HTML_SHOWCASE.screenshot` and the condensed `#featured-story` markup derive from the UI-05 extraction of the Northlight home page. The HTML excerpt keeps the real element names, classes, text and image path; omitted attributes/content are marked with `…`. | The React example (`FeatureStory.tsx`) is an explanatory developer implementation, not Crawlsel output. The final `StoryCard.tsx` card, its copy and its purple customization belong to an original demonstration project. |
| Make the design your own | `DESIGN_REFERENCE` reads the measured display font, palette and button radius from `DESIGN_SHOWCASE`; the image tray and interface photographs come from `IMAGES_SHOWCASE`. | The paper interface composition, its copy and the customized dark/lime variation are original demonstration content. Fraunces is used only to render the reference state; the final interface uses the project's Uncut Sans/Inter stack. |
| Build beyond a single page | `STRUCTURE_SOURCE_ROWS` uses five real paths and titles from the bounded Northlight crawl (`CRAWL_SITE`). | The planned `tidewater.studio` site, its navigation, page paths and the five page compositions are original demonstration content. The page compositions are static wireframes, not generated routes or production pages. |

### Accuracy and limitations

- Crawlsel extracts rendered HTML, design specifications, images and crawl inventories. It does not convert HTML to React, generate production components, edit designs or create routes/pages.
- No UI-06 element is interactive: there are no conversion buttons, editors, route builders or fake controls. The illustrations are `aria-hidden` and motion-only.
- The Build Your Own section reuses UI-05 data and assets but not its complete demonstrations. Column 01 uses a new reference → markup → JSX → own-component composition; Column 02 applies measured properties and images to a new interface transformation; Column 03 maps discovered paths into an original planned site instead of repeating the UI-05 sitemap discovery.
- Outstanding permission requirements: none blocking. The Fraunces font is SIL OFL 1.1; the Unsplash photos remain under the Unsplash License. Re-check both licenses before redistribution outside this landing showcase.
