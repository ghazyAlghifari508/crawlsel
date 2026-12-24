/**
 * Presentation data for the landing feature showcase.
 *
 * Every value here was produced by running Crawlsel's own extraction services
 * against the original Northlight demonstration site on 2026-12-25. Source
 * provenance, permissions and the exact capture commands are recorded in
 * docs/showcase/manifest.md. Nothing in this module is fetched at runtime.
 */

export type ShowcaseFeatureId = "crawl" | "design" | "html" | "images";

export interface ShowcaseFeature {
  id: ShowcaseFeatureId;
  title: string;
  description: string;
}

export const SHOWCASE_FEATURES: readonly ShowcaseFeature[] = [
  {
    id: "crawl",
    title: "Crawl a website",
    description: "Discover linked pages and understand how an entire website is organized.",
  },
  {
    id: "design",
    title: "Extract design systems",
    description: "Capture fonts, colors, spacing and component styles in DESIGN.md.",
  },
  {
    id: "html",
    title: "Inspect rendered HTML",
    description: "Get the rendered markup of a page, including content loaded by JavaScript.",
  },
  {
    id: "images",
    title: "Collect website images",
    description: "Discover images on a page, inspect their sources and download available assets.",
  },
] as const;

/** Normalized rectangle inside a 1440×900 screenshot, in percent. */
export interface ShowcaseBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CrawlPageAsset {
  path: string;
  title: string;
  documentTitle: string;
  depth: 0 | 1 | 2;
  parentPath: string | null;
}

/** Bounded crawl result from `crawlWebsite` (maxPages 10, maxDepth 2). */
export const CRAWL_SITE = {
  domain: "northlight.press",
  pages: [
    {
      path: "/",
      title: "Northlight",
      documentTitle: "Northlight — Light, land, and the space between",
      depth: 0,
      parentPath: null,
    },
    {
      path: "/stories",
      title: "Stories",
      documentTitle: "Stories — Northlight",
      depth: 1,
      parentPath: "/",
    },
    {
      path: "/collections",
      title: "Collections",
      documentTitle: "Collections — Northlight",
      depth: 1,
      parentPath: "/",
    },
    {
      path: "/field-notes",
      title: "Field Notes",
      documentTitle: "Field Notes — Northlight",
      depth: 1,
      parentPath: "/",
    },
    {
      path: "/about",
      title: "About",
      documentTitle: "About — Northlight",
      depth: 1,
      parentPath: "/",
    },
    {
      path: "/stories/quiet-architecture",
      title: "Quiet Architecture",
      documentTitle: "Quiet Architecture — Northlight",
      depth: 1,
      parentPath: "/",
    },
    {
      path: "/stories/coastal-light",
      title: "Coastal Light",
      documentTitle: "Coastal Light — Northlight",
      depth: 2,
      parentPath: "/stories",
    },
    {
      path: "/collections/north-atlantic",
      title: "North Atlantic",
      documentTitle: "North Atlantic — Northlight",
      depth: 2,
      parentPath: "/collections",
    },
    {
      path: "/collections/desert-forms",
      title: "Desert Forms",
      documentTitle: "Desert Forms — Northlight",
      depth: 2,
      parentPath: "/collections",
    },
    {
      path: "/field-notes/on-printing",
      title: "On Printing",
      documentTitle: "On Printing — Northlight",
      depth: 2,
      parentPath: "/field-notes",
    },
  ] satisfies readonly CrawlPageAsset[],
} as const;

export interface DesignTypographySpec {
  role: string;
  family: string;
  size: string;
  lineHeight: string;
  weight: string;
  tracking?: string;
}

export interface DesignColorSpec {
  name: string;
  hex: string;
  role: string;
}

export const DESIGN_SHOWCASE = {
  sourceLabel: "northlight.press",
  screenshot: {
    src: "/showcase/northlight-hero.webp",
    width: 1440,
    height: 900,
    alt: "Northlight home page with a Fraunces headline, terracotta button and highland photograph",
  },
  /** Measured element rectangles over the hero screenshot. */
  probes: {
    heading: { x: 8.9, y: 26.4, w: 32.9, h: 22.4 },
    surface: { x: 8.9, y: 22.4, w: 32.9, h: 44.1 },
    lede: { x: 8.9, y: 51.5, w: 32.9, h: 6.4 },
    accent: { x: 8.9, y: 61.4, w: 15.2, h: 5.1 },
  },
  /** Computed styles read from the rendered hero. */
  typography: [
    {
      role: "Display",
      family: "Fraunces",
      size: "64px",
      lineHeight: "67.2px",
      weight: "500",
      tracking: "-1.2px",
    },
    {
      role: "Lede",
      family: "Inter",
      size: "18px",
      lineHeight: "28.8px",
      weight: "400",
    },
    {
      role: "Body",
      family: "Inter",
      size: "16px",
      lineHeight: "26.4px",
      weight: "400",
    },
  ] satisfies readonly DesignTypographySpec[],
  palette: [
    { name: "Paper", hex: "#F4EFE7", role: "Page surface" },
    { name: "Ink", hex: "#1B1A17", role: "Primary text" },
    { name: "Terracotta", hex: "#B4552D", role: "Accent and action" },
    { name: "Muted", hex: "#6F6A60", role: "Secondary text" },
    { name: "Cream", hex: "#FBF7F0", role: "Button label" },
    { name: "Line", hex: "#D9D1C4", role: "Hairline border" },
  ] satisfies readonly DesignColorSpec[],
  spacing: [
    { label: "Container", value: "1280px" },
    { label: "Hero gap", value: "48px" },
    { label: "Section padding", value: "72 / 80px" },
    { label: "Gallery gap", value: "24 / 20px" },
    { label: "Image radius", value: "2px" },
    { label: "Button radius", value: "999px" },
  ],
  button: {
    label: "Read the latest stories",
    fill: "#B4552D",
    text: "#FBF7F0",
    font: "Inter",
    size: "14px",
    lineHeight: "20px",
    weight: "500",
    padding: "12px 22px",
    radius: "999px",
    border: "1px solid #B4552D",
  },
} as const;

/**
 * Rendered DOM excerpt of `#featured-story` on the Northlight home page,
 * whitespace-normalized for display. Lines are 1-based in `lineRanges`.
 */
const HTML_EXCERPT = `<article class="feature" id="featured-story">
  <figure class="feature__media">
    <img
      src="/photos/quiet-architecture.jpg"
      alt="White concrete building with a shaded courtyard"
      width="1400" height="933"
    >
  </figure>
  <div class="feature__body">
    <p class="kicker">Story · Issue 04</p>
    <h2 class="feature__title">
      <a href="/stories/quiet-architecture">
        Quiet architecture in the high country
      </a>
    </h2>
    <p class="feature__excerpt">
      On white walls, long shadows, and the rooms that ask you to lower
      your voice. A conversation with three architects who build slowly.
    </p>
    <a
      class="button button--ghost"
      href="/stories/quiet-architecture"
    >
      Read the story <span aria-hidden="true">→</span>
    </a>
  </div>
</article>`;

export const HTML_SHOWCASE = {
  sourceLabel: "Rendered DOM · northlight.press",
  screenshot: {
    src: "/showcase/northlight-feature.webp",
    width: 1440,
    height: 900,
    alt: "Northlight featured story section with an architectural photograph, headline and outlined button",
  },
  probes: {
    image: { x: 8.9, y: 24, w: 45.7, h: 54.8 },
    title: { x: 58.5, y: 38.4, w: 32.6, h: 9.8 },
    button: { x: 58.5, y: 62.8, w: 11.6, h: 5.1 },
  },
  excerpt: HTML_EXCERPT,
  /** 1-based inclusive line ranges inside the excerpt. */
  lineRanges: {
    image: [3, 7],
    title: [11, 15],
    button: [20, 25],
  },
} as const;

export interface ShowcaseImageAsset {
  /** Optimized local copy used by the landing showcase. */
  src: string;
  /** Actual URL discovered on the rendered demo page. */
  sourceUrl: string;
  filename: string;
  format: string;
  width: number;
  height: number;
  alt: string;
  /** Source image rectangle inside the 1440×900 gallery screenshot, in percent. */
  anchor: ShowcaseBox;
  /** Page path where image discovery found the asset. */
  sourcePath: string;
}

export const IMAGES_SHOWCASE = {
  sourceLabel: "northlight.press",
  screenshot: {
    src: "/showcase/northlight-gallery.webp",
    width: 1440,
    height: 900,
    alt: "Northlight Selected frames gallery showing six landscape and architecture photographs",
  },
  images: [
    {
      src: "/showcase/photos/highlands-light.webp",
      sourceUrl: "https://northlight.press/photos/highlands-light.jpg",
      filename: "highlands-light.jpg",
      format: "JPEG",
      width: 1400,
      height: 834,
      alt: "Low sun breaking through cloud over a green highland ridge",
      anchor: { x: 8.9, y: 24, w: 26.5, h: 31.8 },
      sourcePath: "/",
    },
    {
      src: "/showcase/photos/still-water.webp",
      sourceUrl: "https://northlight.press/photos/still-water.jpg",
      filename: "still-water.jpg",
      format: "JPEG",
      width: 1400,
      height: 933,
      alt: "A wooden boat on clear turquoise water below pale mountains",
      anchor: { x: 36.8, y: 24, w: 26.5, h: 31.8 },
      sourcePath: "/",
    },
    {
      src: "/showcase/photos/desert-forms.webp",
      sourceUrl: "https://northlight.press/photos/desert-forms.jpg",
      filename: "desert-forms.jpg",
      format: "JPEG",
      width: 1400,
      height: 927,
      alt: "Red sandstone buttes under a pale blue desert sky",
      anchor: { x: 64.6, y: 24, w: 26.5, h: 31.8 },
      sourcePath: "/",
    },
    {
      src: "/showcase/photos/quiet-architecture.webp",
      sourceUrl: "https://northlight.press/photos/quiet-architecture.jpg",
      filename: "quiet-architecture.jpg",
      format: "JPEG",
      width: 1400,
      height: 933,
      alt: "White concrete building with a shaded courtyard",
      anchor: { x: 8.9, y: 61.3, w: 26.5, h: 31.8 },
      sourcePath: "/",
    },
    {
      src: "/showcase/photos/north-atlantic.webp",
      sourceUrl: "https://northlight.press/photos/north-atlantic.jpg",
      filename: "north-atlantic.jpg",
      format: "JPEG",
      width: 1400,
      height: 933,
      alt: "A wave folding over itself in dark teal water",
      anchor: { x: 36.8, y: 61.3, w: 26.5, h: 31.8 },
      sourcePath: "/",
    },
    {
      src: "/showcase/photos/cabin-lake.webp",
      sourceUrl: "https://northlight.press/photos/cabin-lake.jpg",
      filename: "cabin-lake.jpg",
      format: "JPEG",
      width: 1400,
      height: 933,
      alt: "A timber cabin on stilts beside a still mountain lake",
      anchor: { x: 64.6, y: 61.3, w: 26.5, h: 31.8 },
      sourcePath: "/",
    },
  ] satisfies readonly ShowcaseImageAsset[],
} as const;
