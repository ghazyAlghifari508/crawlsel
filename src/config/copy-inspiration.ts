import { publicConfig } from "./public";

export const inspirationCopy = {
  meta: {
    title: `Inspiration — ${publicConfig.appName}`,
    description:
      "Explore a curated collection of website references across SaaS, portfolios, e-commerce, editorial, and creative agencies.",
  },
  intro: {
    heading: "Find your next reference.",
    lead: "A curated collection of websites worth exploring.",
  },
  categories: {
    label: "Browse by category",
    all: "All",
    saas: "SaaS",
    portfolio: "Portfolio",
    ecommerce: "E-commerce",
    editorial: "Editorial",
    agency: "Agency",
  },
  back: "Back to Inspiration",
  backToWorkspace: "Back to extraction",
  visit: "Visit website",
  more: "More to explore",
  extractionLabel: "Start an extraction",
  detail: {
    metaTitle: (name: string) => `${name} — Inspiration — ${publicConfig.appName}`,
    metaDescription: (name: string, domain: string) =>
      `${name} (${domain}) in the Crawlsel website reference collection.`,
  },
} as const;
