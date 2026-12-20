import { useCallback, useEffect, useRef, useState } from "react";
import { fetchScrapeStatus, ScrapeApiError } from "~/features/scrape/services/http/client";
import {
  parseScrapeStatusResponse,
  SCRAPE_POLL_INTERVAL_MS,
  type ScrapeStatusSnapshot,
  shouldContinuePolling,
} from "~/features/scrape/types/detail";

export interface UseScrapeStatusOptions {
  initial?: ScrapeStatusSnapshot | null;
  intervalMs?: number;
}

/**
 * Polls the owner-scoped detail route until the job reaches a terminal status,
 * then stops. A sequence number prevents a slow earlier response from
 * overwriting a newer one, and the timer is cleared on unmount.
 */
export function useScrapeStatus(scrapeId: string, options: UseScrapeStatusOptions = {}) {
  const { initial = null, intervalMs = SCRAPE_POLL_INTERVAL_MS } = options;
  const [snapshot, setSnapshot] = useState<ScrapeStatusSnapshot | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    try {
      const raw = await fetchScrapeStatus(scrapeId);
      if (requestId !== sequence.current) return null;
      const parsed = parseScrapeStatusResponse(raw);
      if (!parsed) {
        setError("The server returned an unexpected status payload.");
        return null;
      }
      setSnapshot(parsed);
      setError(null);
      return parsed;
    } catch (cause) {
      if (requestId !== sequence.current) return null;
      setError(cause instanceof ScrapeApiError ? cause.message : "The network request failed.");
      return null;
    }
  }, [scrapeId]);

  useEffect(() => {
    let active = true;

    async function poll() {
      if (!active) return;
      const latest = await refresh();
      if (!active) return;
      const status = latest?.status ?? snapshot?.status;
      if (status && shouldContinuePolling(status)) {
        timer.current = setTimeout(() => void poll(), intervalMs);
      }
    }

    if (!snapshot?.status || shouldContinuePolling(snapshot.status)) {
      void poll();
    }

    return () => {
      active = false;
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [refresh, intervalMs, snapshot?.status]);

  return { snapshot, error, refresh };
}
