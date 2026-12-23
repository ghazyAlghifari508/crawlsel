import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import type { ScrapeMode } from "~/features/scrape/types/status";
import {
  getRememberedScrapeMode,
  parseScrapeWorkspaceSearch,
  resolveScrapeWorkspaceMode,
  type ScrapeWorkspaceSearch,
  saveRememberedScrapeMode,
} from "~/features/scrape/types/workspace";

/**
 * Resolves the active mode in the reference priority order: explicit valid URL
 * mode, then the remembered session mode, then the default. The URL search is
 * the source of truth once mounted.
 */
export function useWorkspaceMode(): { mode: ScrapeMode; setMode: (mode: ScrapeMode) => void } {
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const parsed = parseScrapeWorkspaceSearch(search);
  const mode = resolveScrapeWorkspaceMode(parsed);

  useEffect(() => {
    if (parsed.mode) {
      saveRememberedScrapeMode(parsed.mode);
      return;
    }
    const remembered = getRememberedScrapeMode();
    if (remembered && remembered !== mode) {
      void navigate({
        to: "/scrape",
        search: (previous: ScrapeWorkspaceSearch) => ({ ...previous, mode: remembered }),
        replace: true,
      });
    }
  }, [parsed.mode, mode, navigate]);

  function setMode(next: ScrapeMode) {
    saveRememberedScrapeMode(next);
    void navigate({
      to: "/scrape",
      search: (previous: ScrapeWorkspaceSearch) => ({ ...previous, mode: next }),
    });
  }

  return { mode, setMode };
}
