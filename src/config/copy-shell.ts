import { publicConfig } from "./public";

export const shellCopy = {
  shell: {
    sidebarLabel: "Application sidebar",
    workspaceLabel: `${publicConfig.appName} workspace`,
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    openNavigation: "Open navigation",
    newExtraction: "New extraction",
    navigationLabel: "Application navigation",
    extract: "Extract",
    recent: "Recent",
    planAndCredits: "Plan and credit balance",
    availableCreditsLabel: "Available credits",
    creditsRemaining: (available: number, total: number) =>
      `${available.toLocaleString("en-US")} / ${total.toLocaleString("en-US")} credits remaining`,
    creditsUnavailable: "Credits unavailable",
    upgradePlan: "Upgrade plan",
    upgradeToMax: "Upgrade to Max",
    managePlan: "Manage plan",
    loading: "Loading workspace…",
    loadErrorTitle: "Could not load your workspace",
    loadErrorBody: "The application shell could not be loaded. Try again.",
    retry: "Retry",
  },
} as const;
