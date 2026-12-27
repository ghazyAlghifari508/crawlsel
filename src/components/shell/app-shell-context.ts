import { createContext, useContext } from "react";

/** Knowns Sidebar remembers the rail under `<key>:collapsed`. */
export const WORKSPACE_SIDEBAR_STORAGE_KEY = "app-sidebar";

/** Below this width the workspace sidebar becomes a modal sheet, keeping tablet content usable. */
export const WORKSPACE_SIDEBAR_MOBILE_BELOW = 1024;

/** Incremented by the shell's New extraction action so a mounted composer resets. */
export const AppShellResetContext = createContext(0);

export function useAppShellResetVersion(): number {
  return useContext(AppShellResetContext);
}
