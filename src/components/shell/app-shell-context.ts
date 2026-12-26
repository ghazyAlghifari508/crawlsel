import { createContext, useContext } from "react";

/** Incremented by the shell's New extraction action so a mounted composer resets. */
export const AppShellResetContext = createContext(0);

export function useAppShellResetVersion(): number {
  return useContext(AppShellResetContext);
}
