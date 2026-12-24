/**
 * Asset manifest for the UI-08 website inspiration showcase.
 *
 * Every entry is a real desktop capture of a publicly accessible page, stored
 * locally as an optimized WebP under `public/showcase/inspiration/`. Nothing
 * is fetched or hotlinked at runtime. Capture method, dimensions and
 * permission notes are recorded in docs/showcase/manifest.md.
 */

type InspirationCategory = "saas" | "portfolio" | "ecommerce" | "editorial";

type InspirationWidth = "wide" | "regular" | "compact";

type InspirationDirection = "left" | "right";

export interface InspirationReference {
  id: string;
  name: string;
  category: InspirationCategory;
  sourceUrl: string;
  asset: string;
  /** Pixel dimensions of the local WebP asset, used for its intrinsic ratio. */
  assetWidth: number;
  assetHeight: number;
  capturedAt: string;
  capturedViewport: string;
  /** Set when the capture was cropped to a meaningful section. */
  crop?: string;
  /** Display width token; the image keeps its natural proportions. */
  width: InspirationWidth;
  attribution: string;
  permission: string;
  alt: string;
}

export interface InspirationRow {
  id: InspirationDirection;
  references: readonly InspirationReference[];
}

const PERMISSION_NOTE =
  "Captured from a publicly accessible page for design reference only. No written reproduction licence was obtained; trademarks and design rights remain with the site owner, and no affiliation, partnership or endorsement is implied.";

const CAPTURED_AT = "2026-12-25";
const VIEWPORT = "1440×900";
const ASSET_WIDTH = 880;
const ASSET_HEIGHT = 550;

interface ReferenceInput
  extends Omit<
    InspirationReference,
    "asset" | "assetWidth" | "assetHeight" | "capturedAt" | "capturedViewport" | "permission"
  > {
  assetWidth?: number;
  assetHeight?: number;
}

function reference(entry: ReferenceInput): InspirationReference {
  return {
    ...entry,
    asset: `/showcase/inspiration/${entry.id}.webp`,
    assetWidth: entry.assetWidth ?? ASSET_WIDTH,
    assetHeight: entry.assetHeight ?? ASSET_HEIGHT,
    capturedAt: CAPTURED_AT,
    capturedViewport: VIEWPORT,
    permission: PERMISSION_NOTE,
  };
}

const LINEAR = reference({
  id: "linear",
  name: "Linear",
  category: "saas",
  sourceUrl: "https://linear.app/",
  width: "wide",
  attribution: "Linear (linear.app)",
  alt: "Linear homepage: dark product page with a white headline above the Linear planning interface.",
});

const KINFOLK = reference({
  id: "kinfolk",
  name: "Kinfolk",
  category: "editorial",
  sourceUrl: "https://www.kinfolk.com/",
  width: "regular",
  attribution: "Kinfolk (kinfolk.com)",
  alt: "Kinfolk homepage: white page with a serif issue headline above a magazine cover photograph.",
});

const AESOP = reference({
  id: "aesop",
  name: "Aesop",
  category: "ecommerce",
  sourceUrl: "https://www.aesop.com/",
  width: "wide",
  attribution: "Aesop (aesop.com)",
  alt: "Aesop homepage: cream storefront with a full-width photograph of a person holding an Aesop product.",
});

const INSTRUMENT = reference({
  id: "instrument",
  name: "Instrument",
  category: "portfolio",
  sourceUrl: "https://www.instrument.com/",
  width: "compact",
  attribution: "Instrument (instrument.com)",
  alt: "Instrument homepage: oversized black wordmark on white with a centred play button.",
});

const BELLROY = reference({
  id: "bellroy",
  name: "Bellroy",
  category: "ecommerce",
  sourceUrl: "https://bellroy.com/",
  width: "wide",
  attribution: "Bellroy (bellroy.com)",
  alt: "Bellroy homepage: a person jumping in an orange jacket against blue sky beside large white type.",
});

const MONOCLE = reference({
  id: "monocle",
  name: "Monocle",
  category: "editorial",
  sourceUrl: "https://monocle.com/",
  width: "regular",
  attribution: "Monocle (monocle.com)",
  alt: "Monocle homepage: newspaper-style masthead above serif headlines and columns.",
});

const RESEND = reference({
  id: "resend",
  name: "Resend",
  category: "saas",
  sourceUrl: "https://resend.com/",
  width: "regular",
  attribution: "Resend (resend.com)",
  alt: "Resend homepage: dark page with a large serif headline and a tiled cube.",
});

const GENTLEWOMAN = reference({
  id: "gentlewoman",
  name: "The Gentlewoman",
  category: "editorial",
  sourceUrl: "https://thegentlewoman.co.uk/",
  width: "compact",
  attribution: "The Gentlewoman (thegentlewoman.co.uk)",
  alt: "The Gentlewoman homepage: white page centred on the current magazine cover.",
});

const OUR_LEGACY = reference({
  id: "our-legacy",
  name: "Our Legacy",
  category: "ecommerce",
  sourceUrl: "https://www.ourlegacy.com/",
  width: "wide",
  attribution: "Our Legacy (ourlegacy.com)",
  alt: "Our Legacy online shop: three-panel fashion photograph with the Our Legacy wordmark.",
});

const PENTAGRAM = reference({
  id: "pentagram",
  name: "Pentagram",
  category: "portfolio",
  sourceUrl: "https://www.pentagram.com/",
  width: "regular",
  attribution: "Pentagram (pentagram.com)",
  alt: "Pentagram homepage: editorial hero with a motion-blurred photograph, a project caption and the Pentagram wordmark.",
});

const STRIPE = reference({
  id: "stripe",
  name: "Stripe",
  category: "saas",
  sourceUrl: "https://stripe.com/",
  width: "wide",
  attribution: "Stripe (stripe.com)",
  alt: "Stripe homepage: light page with a colourful gradient and a financial infrastructure headline.",
  assetWidth: 880,
  assetHeight: 488,
  crop: "Top 1440×800 of the 1440×900 viewport, excluding the chat widget.",
});

const BASIC_DEPT = reference({
  id: "basic-dept",
  name: "BASIC/DEPT",
  category: "portfolio",
  sourceUrl: "https://basicagency.com/",
  width: "regular",
  attribution: "BASIC/DEPT (basicagency.com)",
  alt: "BASIC/DEPT homepage: navy page showing a Patagonia project image.",
});

/** Two editorial sequences; row two reverses direction and starts offset. */
export const INSPIRATION_ROWS: readonly InspirationRow[] = [
  {
    id: "left",
    references: [LINEAR, KINFOLK, AESOP, INSTRUMENT, BELLROY, MONOCLE],
  },
  {
    id: "right",
    references: [RESEND, GENTLEWOMAN, OUR_LEGACY, PENTAGRAM, STRIPE, BASIC_DEPT],
  },
];
