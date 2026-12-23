# UI-02 - Landing Page Redesign & Product Storytelling

## A. Final status

Complete. Manual visual acceptance remains with the user; no automated browser QA was performed.

## B. Reference research

Public pages were fetched directly (web search itself was unavailable in this environment).

- **Wonder** (complete local `DESIGN.html` snapshot): the visual foundation. Editorial spacing, Uncut Sans headings, Inter body, JetBrains Mono metadata, hairline separators, a dark canvas with warm accents, and a purple accent used sparingly. Product interfaces are shown inside the page rather than described.
- **Firecrawl**: leads with concrete endpoints and an input-centric framing. No abstract slogan stands in for the capability. Pricing and free allowance are stated plainly.
- **Linear**: positioning first, then a structured product narrative; real interface imagery; social proof. Crawlsel has no customers or testimonials, so no social proof was invented.
- **Raycast**: the product itself is the centerpiece, with an interactive demo and a rich extension ecosystem. This informed the interactive composer and the mode explorer.
- **Browserbase**: one-sentence positioning followed by capability blocks tied to real product functions and honest platform numbers. Crawlsel states only numbers that exist in its catalog.
- **Apify**: marketplace framing with real API paths and a developer-first tone.
- **Tavily**: "connect your agents to the web" positioning, product endpoints, and trust sections.
- **Cloudflare**: platform breadth and developer documentation.

The resulting rule set: specific headline, one interactive product entry point, capability explanations grounded in implemented viewers, real pricing from the canonical catalog, and no borrowed company logos, testimonials or statistics.

## C. Product positioning

Crawlsel is a website extraction workspace for developers and designers: one public URL becomes an inspectable artifact - HTML source with a safe preview, a measured DESIGN.md, an image set, or a bounded crawl with sitemap and blueprint. It is not positioned as enterprise scraping infrastructure, and no API, SDK, MCP integration, team collaboration or cloning capability is claimed.

## D. Final content architecture

1. **Hero** - purpose: state the product and let the visitor start. It carries the headline "Extract what a website is actually made of.", a supporting sentence naming all four artifacts, the functional composer, and a network-policy note. The composer is the visual centerpiece, so no decoration is needed. It deserves to exist because a visitor must be able to act immediately.
2. **Mode index** - purpose: explain the four modes without repeating the hero. Each entry states the artifact, the real credit cost, and three implemented viewer capabilities. Composition: a two-column hairline grid, not cards.
3. **Result showcase** - purpose: prove the result experience. It renders the real `DesignMarkdownView` and `HtmlSourcePanel` over clearly labelled example documents, with working copy and download actions. It avoids faking live extraction.
4. **FAQ** - purpose: answer auth, credit, scope and network questions that the rest of the page does not. Native disclosures only.
5. **Pricing** - purpose: communicate plans and credit costs. A comparison table from the canonical catalog, plus extraction costs and a link to the full pricing page.
6. **Footer** - purpose: close with real destinations only (workspace, pricing, history/account or sign-in).

## E. Removed generic patterns

The previous hero (eyebrow label, topographic background, lime radial gradient, Fraunces italic emphasis, single generic CTA) and the "Turn websites into inspectable artifacts" slogan pattern were removed. No generic feature grid, three-step workflow, audience cards, fake terminal, floating cards, testimonial, logo wall or oversized final CTA was added.

## F. Visual assets

- `src/components/brand/brand-mark.tsx`: original Crawlsel mark (SVG, inline). It reads as a bounded capture with an extracted core.
- Reused product UI: `DesignMarkdownView` and `HtmlSourcePanel` inside the result showcase.
- Fonts: Inter Variable, JetBrains Mono Variable and Uncut Sans, self-hosted through Fontsource.
- No photography or illustration was produced: with no real extraction imagery available, interface compositions communicate more honestly than decorative artwork.

## G. Motion implementation

- Composer mode change: the options panel re-enters with a 200ms opacity/translate reveal (`landing-panel-in`), and the selected tab underline transitions its background color.
- Result showcase tab change: the active panel crossfades with the same reveal; tab backgrounds transition.
- Hover transitions on mode actions and footer links.
- FAQ uses the native disclosure behavior.
- All durations come from `--duration-*`; under `prefers-reduced-motion` the durations collapse and the reveal animations are disabled.

## H. Hero functionality

- Four mode tabs (Scrape HTML, Generate DESIGN.md, Scrape Images, Crawl Website) with roving tabindex and Arrow/Home/End keyboard support from the shared `nextTabTarget`.
- URL entry splits a pasted `http(s)://` scheme into the protocol segment exactly like the workspace (`splitUrlInput` / `joinUrlInput`).
- Mode-aware options: viewport and theme for DESIGN.md, maximum pages for Crawl Website, a capability hint for HTML and Images. Options come from `ADVANCED_PARAMETER_GROUPS`, so ranges and labels match the server schemas.
- Credit line from `estimateExtractionCredits` (2 / 3 / 5 fixed; crawl reserves one per page).
- Continuing: signed-in visitors navigate to `/scrape?mode=...&url=...&maxPages=...&viewport=...&theme=...`; signed-out visitors go to `/sign-in?next=<that path>`. The workspace search contract was extended and `WorkspaceForm` prefills the URL and only the settings the mode accepts.
- No extraction engine, auth check, credit check or URL validation was bypassed or duplicated.

## I. Pricing implementation

Values were verified against `PRICING_CATALOG`: Free Rp0 / 50 credits / 1 job / 10 pages; Pro Rp49,000 / 1,000 / 2 / 30; Max Rp129,000 / 3,000 / 4 / 50. Extraction costs are read from `EXTRACTION_CREDIT_COSTS`: HTML 2, Images 3, DESIGN.md 5, Crawl 1 per completed page. The landing table derives every value from the catalog. No annual billing, discount, trial or popularity label was introduced, and no payment or subscription logic changed. Manual renewal wording matches the catalog policy.

## J. Technical verification

- `tsc --noEmit`: pass.
- `biome check src`: pass.
- `vite build`: pass.
- `knip`: pass.
- SSR route check on the dev server: `/`, `/scrape`, `/scrape/history`, `/pricing` and `/sign-in` returned 200; `/account` and `/admin` returned the expected 307 redirect when signed out; an unknown route returned 404.
- Workspace state preservation checked in the SSR output: `/scrape?mode=crawl&url=https%3A%2F%2Fexample.com&maxPages=20` rendered the URL value and "Reserves 20 credits".
- UI component tests: 45 passed across 10 files, including workspace, pricing, billing, auth, result viewers and the design token contract.

## K. Remaining limitations

- No browser-based visual verification was performed, per the phase rules. Responsive behavior and hover states are implemented but not visually confirmed.
- Live `wonder.design` was not re-fetched; the provided complete `DESIGN.html` snapshot was used instead. Web search was unavailable, but every other reference page was fetched directly.
- The DESIGN.md and HTML showcases are explicitly labelled example documents, not live extraction output. No real image or crawl artifacts were available for a visual demo, so those modes are explained through their implemented capabilities instead.
- Pricing checkout, payment flow and authenticated states were verified statically and in component tests, not by running a real payment.

## L. Repository status

Commit `6579cb4 feat(ui): redesign Crawlsel landing page with Wonder design system`, followed by a small CTA refinement for signed-out pricing actions. Unrelated user-owned changes (DESIGN.md, prompt files, DESIGN.html) were preserved and not committed.
