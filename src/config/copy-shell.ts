import { publicConfig } from "./public";

export const shellCopy = {
  shell: {
    sidebarLabel: "Application sidebar",
    workspaceLabel: `${publicConfig.appName} workspace`,
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    openNavigation: "Open navigation",
    closeNavigation: "Close navigation",
    newExtraction: "New extraction",
    navigationLabel: "Application navigation",
    extract: "Extract",
    recent: "Recent",
    planAndCredits: "Plan and credit balance",
    availableCreditsLabel: "Available credits",
    creditsOfTotal: (available: number, total: number) =>
      `${available.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} credits`,
    creditsShort: (available: number) =>
      `${available.toLocaleString("en-US")} ${available === 1 ? "credit" : "credits"}`,
    upgradePlan: "Upgrade plan",
    upgradeToMax: "Upgrade to Max",
    managePlan: "Manage plan",
    loading: "Loading workspace…",
    loadErrorTitle: "Could not load your workspace",
    loadErrorBody: "The application shell could not be loaded. Try again.",
    retry: "Retry",
    titles: {
      extract: "Extract",
      history: "History",
      extraction: "Extraction",
      account: "Account",
      workspace: "Workspace",
    },
  },
} as const;
