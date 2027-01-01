import { useEffect, useState } from "react";

/**
 * The URL search is the source of truth; the input keeps a local draft and
 * commits after a debounce so typing does not rewrite the route per keystroke.
 * Callers commit an unchanged value as a no-op to avoid re-arming the timer.
 */
export function useSearchDraft(
  committed: string,
  onCommit: (next: string) => void,
  delayMs = 300,
): readonly [string, (next: string) => void] {
  const [draft, setDraft] = useState(committed);

  useEffect(() => {
    setDraft(committed);
  }, [committed]);

  useEffect(() => {
    if (draft === committed) return;
    const timer = setTimeout(() => onCommit(draft), delayMs);
    return () => clearTimeout(timer);
  }, [draft, committed, onCommit, delayMs]);

  return [draft, setDraft] as const;
}
