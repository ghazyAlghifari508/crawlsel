/**
 * UI-17 curated catalogue for the public Inspiration gallery.
 *
 * Every entry is a real desktop capture of a publicly accessible page. The
 * thumbnails and previews are local WebP files under `public/inspiration/`;
 * nothing is fetched or hotlinked at runtime, and the gallery never runs an
 * extraction. Capture method, dimensions and permission status are recorded in
 * `docs/showcase/manifest.md`.
 */
import type { InspirationCategory, InspirationWebsite } from "./types";

/** Thumbnail box shown in the gallery grid. */
export const INSPIRATION_THUMBNAIL = { width: 880, height: 550 } as const;

/** Larger preview shown on a website detail page. */
export const INSPIRATION_PREVIEW = { width: 2640, height: 1650 } as const;

const CAPTURED_AT = "2026-12-26";
const VIEWPORT = "1440×900 (device scale factor 2)";
const PERMISSION =
  "Captured from a publicly accessible page for design reference only. No written reproduction licence was obtained; trademarks and design rights remain with the site owner, and no affiliation, partnership or endorsement is implied.";

interface CatalogEntry {
  slug: string;
  name: string;
  url: string;
  category: InspirationCategory;
  alt: string;
}

const ENTRIES: readonly CatalogEntry[] = [
  {
    slug: "linear",
    name: "Linear",
    url: "https://linear.app/",
    category: "saas",
    alt: "Linear homepage: dark page with a white product headline above the Linear issue-planning interface.",
  },
  {
    slug: "resend",
    name: "Resend",
    url: "https://resend.com/",
    category: "saas",
    alt: "Resend homepage: dark page with the serif headline Email for developers beside a tiled cube of dark cards.",
  },
  {
    slug: "stripe",
    name: "Stripe",
    url: "https://stripe.com/",
    category: "saas",
    alt: "Stripe homepage: light page with a multicolour gradient beside the financial infrastructure headline and customer logos.",
  },
  {
    slug: "vercel",
    name: "Vercel",
    url: "https://vercel.com/",
    category: "saas",
    alt: "Vercel homepage: white page with the large Agentic Infrastructure headline beside a black triangle mark and customer logos.",
  },
  {
    slug: "raycast",
    name: "Raycast",
    url: "https://www.raycast.com/",
    category: "saas",
    alt: "Raycast homepage: dark page with the centred Your shortcut to everything. headline over diagonal light streaks.",
  },
  {
    slug: "rauno",
    name: "Rauno Freiberg",
    url: "https://rauno.me/",
    category: "portfolio",
    alt: "Rauno Freiberg homepage: white page with a large black headline beside an oversized yellow circle and adjacent panels.",
  },
  {
    slug: "paco",
    name: "Paco Coursey",
    url: "https://paco.me/",
    category: "portfolio",
    alt: "Paco Coursey homepage: white page with a short biography above three narrow columns of project and writing links.",
  },
  {
    slug: "lynn-fisher",
    name: "Lynn Fisher",
    url: "https://lynnandtonic.com/",
    category: "portfolio",
    alt: "Lynn Fisher homepage: cream page with a centred serif wordmark above a dotted-rule table of contents.",
  },
  {
    slug: "maggie-appleton",
    name: "Maggie Appleton",
    url: "https://maggieappleton.com/",
    category: "portfolio",
    alt: "Maggie Appleton homepage: cream page with a large serif headline about visual essays beside a short bio and The Garden section.",
  },
  {
    slug: "aesop",
    name: "Aesop",
    url: "https://www.aesop.com/",
    category: "ecommerce",
    alt: "Aesop homepage: cream storefront with a full-width photograph of a person holding an Aesop product and a seasonal caption.",
  },
  {
    slug: "bellroy",
    name: "Bellroy",
    url: "https://bellroy.com/",
    category: "ecommerce",
    alt: "Bellroy homepage: a person stepping in an orange jacket against blue sky beside the large white Carry Smart. Move Free. Go Far. headline.",
  },
  {
    slug: "our-legacy",
    name: "Our Legacy",
    url: "https://www.ourlegacy.com/",
    category: "ecommerce",
    alt: "Our Legacy online shop: a three-panel portrait photograph of models in shirts and ties beneath the Our Legacy wordmark.",
  },
  {
    slug: "studio-nicholson",
    name: "Studio Nicholson",
    url: "https://www.studionicholson.com/",
    category: "ecommerce",
    alt: "Studio Nicholson online shop: two side-by-side editorial photographs of a model in tailored clothing beneath the store navigation.",
  },
  {
    slug: "kinfolk",
    name: "Kinfolk",
    url: "https://www.kinfolk.com/",
    category: "editorial",
    alt: "Kinfolk homepage: white page with the centred Issue 62 headline above a magazine cover photograph.",
  },
  {
    slug: "monocle",
    name: "Monocle",
    url: "https://monocle.com/",
    category: "editorial",
    alt: "Monocle homepage: newspaper-style masthead beneath a grey feature banner, with serif headlines in ruled columns.",
  },
  {
    slug: "the-gentlewoman",
    name: "The Gentlewoman",
    url: "https://thegentlewoman.co.uk/",
    category: "editorial",
    alt: "The Gentlewoman homepage: white page centred on the current magazine cover, with a thin masthead above and issue caption below.",
  },
  {
    slug: "cereal",
    name: "Cereal",
    url: "https://www.readcereal.com/",
    category: "editorial",
    alt: "Cereal homepage: a titled grid of travel and still-life photographs beneath a minimal index of category links.",
  },
  {
    slug: "instrument",
    name: "Instrument",
    url: "https://www.instrument.com/",
    category: "agency",
    alt: "Instrument homepage: full-width black INSTRUMENT wordmark on white with a centred play button.",
  },
  {
    slug: "pentagram",
    name: "Pentagram",
    url: "https://www.pentagram.com/",
    category: "agency",
    alt: "Pentagram homepage: orange project banner with bold cut-out lettering for the Doha Design Biennial above a dark story headline.",
  },
  {
    slug: "basic-dept",
    name: "BASIC/DEPT",
    url: "https://www.basicagency.com/",
    category: "agency",
    alt: "BASIC/DEPT homepage: dark page with a close-up bicycle handlebar photograph beneath the agency navigation.",
  },
  {
    slug: "studio-freight",
    name: "Studio Freight",
    url: "https://studiofreight.com/",
    category: "agency",
    alt: "Studio Freight homepage: scattered project stills around a centred serif Moving Missions Forward headline on a white grid.",
  },
];

export const INSPIRATION_WEBSITES: readonly InspirationWebsite[] = ENTRIES.map((entry) => ({
  slug: entry.slug,
  name: entry.name,
  url: entry.url,
  domain: new URL(entry.url).hostname.replace(/^www\./, ""),
  category: entry.category,
  thumbnail: {
    // Shared with the landing showcase; never hotlinked.
    src: `/showcase/inspiration/${entry.slug}.webp`,
    width: INSPIRATION_THUMBNAIL.width,
    height: INSPIRATION_THUMBNAIL.height,
    alt: entry.alt,
  },
  preview: {
    src: `/inspiration/preview/${entry.slug}.webp`,
    width: INSPIRATION_PREVIEW.width,
    height: INSPIRATION_PREVIEW.height,
    alt: entry.alt,
  },
  provenance: {
    sourceUrl: entry.url,
    capturedAt: CAPTURED_AT,
    viewport: VIEWPORT,
    permission: PERMISSION,
  },
}));

const BY_SLUG = new Map(INSPIRATION_WEBSITES.map((entry) => [entry.slug, entry]));

export function getInspirationWebsite(slug: string): InspirationWebsite | undefined {
  return BY_SLUG.get(slug);
}

export function filterInspirationWebsites(
  category: "all" | InspirationCategory,
): readonly InspirationWebsite[] {
  if (category === "all") return INSPIRATION_WEBSITES;
  return INSPIRATION_WEBSITES.filter((entry) => entry.category === category);
}

/**
 * Related references for a detail page: same category first, then other
 * categories in catalogue order. Never includes the current website.
 */
export function getRelatedInspirationWebsites(
  current: InspirationWebsite,
  limit = 3,
): readonly InspirationWebsite[] {
  const sameCategory: InspirationWebsite[] = [];
  const others: InspirationWebsite[] = [];
  for (const entry of INSPIRATION_WEBSITES) {
    if (entry.slug === current.slug) continue;
    if (entry.category === current.category) sameCategory.push(entry);
    else others.push(entry);
  }
  return [...sameCategory, ...others].slice(0, limit);
}
