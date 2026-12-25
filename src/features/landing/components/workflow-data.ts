/**
 * Presentation data for the UI-10 manual workflow comparison.
 *
 * Every value comes from the existing Northlight demonstration capture in
 * `showcase-data.ts`: the hero screenshot and measured probes, the featured
 * story markup, the gallery photographs and the bounded crawl result. Nothing
 * is fetched or extracted at runtime.
 */

import {
  CRAWL_SITE,
  DESIGN_SHOWCASE,
  HTML_SHOWCASE,
  IMAGES_SHOWCASE,
  type ShowcaseBox,
} from "./showcase-data";

export type WorkflowScenarioId = "design" | "html" | "images" | "crawl";

export const WORKFLOW_SCENARIO_ORDER = [
  "design",
  "html",
  "images",
  "crawl",
] as const satisfies readonly WorkflowScenarioId[];

/** One synchronized scenario beat for both sides of the comparison. */
export const WORKFLOW_SCENARIO_MS = 6400;

/**
 * The comparison previews crop each 1440x900 capture to its top 720px so the
 * hero copy, feature title and first gallery row stay readable. Probe boxes
 * are stored against the full capture and divided by this ratio.
 */
export const WORKFLOW_PREVIEW_VISIBLE_RATIO = 0.8;

export const WORKFLOW_REFERENCE = {
  name: "Northlight",
  domain: "northlight.press",
  url: "https://northlight.press",
} as const;

export interface WorkflowProperty {
  label: string;
  value: string;
}

export interface WorkflowInspection {
  selector: string;
  name: string;
  box: ShowcaseBox;
  properties: readonly WorkflowProperty[];
}

export const WORKFLOW_DESIGN_INSPECTIONS: readonly WorkflowInspection[] = [
  {
    selector: "h1",
    name: "Hero heading",
    box: DESIGN_SHOWCASE.probes.heading,
    properties: [
      { label: "Font", value: "Fraunces" },
      { label: "Size", value: "64px / 67.2px" },
      { label: "Weight", value: "500" },
      { label: "Color", value: "#1B1A17" },
      { label: "Tracking", value: "-1.2px" },
    ],
  },
  {
    selector: "a.button",
    name: "Primary CTA",
    box: DESIGN_SHOWCASE.probes.accent,
    properties: [
      { label: "Font", value: "Inter" },
      { label: "Size", value: "14px / 20px" },
      { label: "Weight", value: "500" },
      { label: "Fill", value: "#B4552D" },
      { label: "Label", value: "#FBF7F0" },
      { label: "Radius", value: "999px" },
    ],
  },
];

/** Maps a probe measured on the 1440x900 capture into the cropped preview. */
export function cropBoxTop(
  box: ShowcaseBox,
  visibleRatio = WORKFLOW_PREVIEW_VISIBLE_RATIO,
): ShowcaseBox {
  const y = Math.min(100, box.y / visibleRatio);
  return {
    x: box.x,
    y,
    w: box.w,
    h: Math.max(0, Math.min(box.h / visibleRatio, 100 - y)),
  };
}

export function boxCenter(box: ShowcaseBox): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

export interface WorkflowImageSave {
  image: (typeof IMAGES_SHOWCASE.images)[number];
  box: ShowcaseBox;
  menu: { x: number; y: number };
}

function imageSave(index: number, menu: { x: number; y: number }): WorkflowImageSave {
  const image = IMAGES_SHOWCASE.images[index];
  return { image, box: cropBoxTop(image.anchor), menu };
}

/** The two gallery images the manual side saves one at a time. */
export const WORKFLOW_MANUAL_IMAGES: readonly WorkflowImageSave[] = [
  imageSave(0, { x: 27, y: 58 }),
  imageSave(1, { x: 55, y: 58 }),
];

/** Four corresponding photographs shown in the Crawlsel image result. */
export const WORKFLOW_CRAWLSEL_IMAGES = IMAGES_SHOWCASE.images.slice(0, 4);

/** Actual h2 markup selected and copied on the manual side. */
export const WORKFLOW_MANUAL_HTML = {
  excerpt: `<h2 class="feature__title">
  <a href="/stories/quiet-architecture">
    Quiet architecture in the high country
  </a>
</h2>`,
  highlightLines: [1, 5] as const,
};

/** Rendered article excerpt shown by the Crawlsel HTML result. */
export const WORKFLOW_CRAWL_HTML = {
  excerpt: `<article class="feature" id="featured-story">
  <img src="/photos/quiet-architecture.jpg"
       alt="White concrete building with a shaded courtyard">
  <h2 class="feature__title">
    <a href="/stories/quiet-architecture">Quiet architecture in the high country</a>
  </h2>
</article>`,
  highlightLines: [4, 6] as const,
};

export const WORKFLOW_HTML_PROBE = cropBoxTop(HTML_SHOWCASE.probes.title);

/** The Northlight primary navigation, as authored in the demo site. */
export const WORKFLOW_SITE_LINKS = [
  { id: "stories", label: "Stories", path: "/stories" },
  { id: "collections", label: "Collections", path: "/collections" },
  { id: "field-notes", label: "Field Notes", path: "/field-notes" },
  { id: "about", label: "About", path: "/about" },
] as const;

/** Routes recorded one by one on the manual side. */
export const WORKFLOW_MANUAL_ROUTES = [
  { path: "/", name: "Home" },
  { path: "/stories", name: "Stories" },
  { path: "/collections", name: "Collections" },
  { path: "/about", name: "About" },
] as const;

export interface WorkflowTreeRow {
  path: string;
  name: string;
  depth: 0 | 1 | 2;
  parentPath: string | null;
  delay: number;
}

const pageTitle = (path: string): string => {
  const page = CRAWL_SITE.pages.find((entry) => entry.path === path);
  return page?.title ?? path;
};

/** Representative parent-child routes from the bounded Northlight crawl. */
export const WORKFLOW_CRAWL_TREE: readonly WorkflowTreeRow[] = [
  { path: "/", name: pageTitle("/"), depth: 0, parentPath: null, delay: 3.2 },
  { path: "/stories", name: pageTitle("/stories"), depth: 1, parentPath: "/", delay: 3.45 },
  {
    path: "/stories/quiet-architecture",
    name: pageTitle("/stories/quiet-architecture"),
    depth: 2,
    parentPath: "/stories",
    delay: 3.7,
  },
  {
    path: "/collections",
    name: pageTitle("/collections"),
    depth: 1,
    parentPath: "/",
    delay: 3.95,
  },
  {
    path: "/field-notes",
    name: pageTitle("/field-notes"),
    depth: 1,
    parentPath: "/",
    delay: 4.2,
  },
  { path: "/about", name: pageTitle("/about"), depth: 1, parentPath: "/", delay: 4.45 },
];

/** Corresponding measured values shown in the Crawlsel DESIGN.md result. */
export const WORKFLOW_DESIGN_RESULT = {
  typography: DESIGN_SHOWCASE.typography,
  palette: DESIGN_SHOWCASE.palette.slice(0, 4),
  button: DESIGN_SHOWCASE.button,
} as const;

/** Shared screenshot frames reused by both sides of the comparison. */
export const WORKFLOW_SCREENSHOTS = {
  hero: DESIGN_SHOWCASE.screenshot,
  feature: HTML_SHOWCASE.screenshot,
  gallery: IMAGES_SHOWCASE.screenshot,
} as const;
