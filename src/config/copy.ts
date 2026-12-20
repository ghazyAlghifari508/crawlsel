import { publicConfig } from "~/config/public";

export const copy = {
  skipToContent: "Skip to content",
  navigation: {
    label: "Primary",
    home: "Home",
    workspace: "Workspace",
  },
  home: {
    metaTitle: `${publicConfig.appName} — ${publicConfig.appTagline}`,
    metaDescription: publicConfig.productDescription,
    eyebrow: "Website extraction workspace",
    headlineLead: "Turn websites into",
    headlineEmphasis: "inspectable",
    headlineTail: "artifacts.",
    subhead: publicConfig.productDescription,
    cta: "Open workspace",
  },
  workspace: {
    metaTitle: `Workspace — ${publicConfig.appName}`,
    metaDescription: "The Crawlsel extraction workspace.",
    eyebrow: "Workspace",
    headingLead: "The extraction",
    headingEmphasis: "workspace",
    headingTail: "is being prepared.",
    lead: "Crawlsel's extraction workspace is not available in this build yet.",
    placeholderTitle: "Not available yet",
    placeholderBody:
      "Extraction workflows will appear here once the extraction engine is enabled. No jobs can be started from this build.",
  },
} as const;
