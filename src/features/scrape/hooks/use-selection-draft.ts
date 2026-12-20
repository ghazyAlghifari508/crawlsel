import { useEffect, useState } from "react";
import { SCRAPE_HISTORY_SEARCH_DEBOUNCE_MS } from "~/features/scrape/types/history";

/**
 * The URL search is the source of truth; the input keeps a local draft and
 * commits after a debounce so typing does not rewrite the route per keystroke.
 */
export function useSearchDraft(
  committed: string,
  onCommit: (next: string) => void,
): readonly [string, (next: string) => void] {
  const [draft, setDraft] = useState(committed);

  useEffect(() => {
    setDraft(committed);
  }, [committed]);

  useEffect(() => {
    if (draft === committed) return;
    const timer = setTimeout(() => onCommit(draft), SCRAPE_HISTORY_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, committed, onCommit]);

  return [draft, setDraft] as const;
}
