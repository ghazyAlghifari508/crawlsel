import { publicConfig } from "./public";

export const templatesCopy = {
  meta: {
    title: `Templates — ${publicConfig.appName}`,
    description:
      "Browse ready-to-use DESIGN.md design systems and HTML website templates for your next project.",
  },
  intro: {
    heading: "Templates",
    lead: "Start with a design system or a ready-to-use website.",
  },
  toolbar: {
    label: "Template catalog filters",
  },
  types: {
    label: "Template type",
    design_md: "DESIGN.md",
    html: "HTML",
  },
  categories: {
    label: "Category",
    all: "All categories",
    saas: "SaaS",
    portfolio: "Portfolio",
    ecommerce: "E-commerce",
    editorial: "Editorial",
    agency: "Agency",
  },
  search: {
    label: "Search templates",
    placeholder: "Search",
    clear: "Clear search",
  },
  empty: {
    title: "No templates yet",
    description: "Templates will appear here when they are published.",
  },
  noResults: {
    title: "No matching templates",
    description: "Try a different search or change your filters.",
    action: "Clear filters",
  },
  error: {
    title: "Could not load templates",
    description: "The template catalog could not be loaded.",
    retry: "Retry",
  },
  loading: "Loading templates",
  pagination: {
    label: "Template catalog pages",
    previous: "Previous page",
    next: "Next page",
    page: (page: number) => `Page ${page}`,
  },
  detail: {
    metaTitle: (name: string) => `${name} — Templates — ${publicConfig.appName}`,
    metaDescription: (name: string) => `${name} in the Crawlsel template library.`,
    back: "Back to Templates",
    unavailableTitle: "The template detail view is not available yet",
    unavailableBody: "Copying and downloading template files is not available yet.",
  },
} as const;
