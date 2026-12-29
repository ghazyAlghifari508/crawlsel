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
 * fails authorization, or disappears, then stops. A sequence number prevents
 * a slow earlier response from overwriting a newer one, and the timer is
 * cleared on unmount.
 */
export function useScrapeStatus(scrapeId: string, options: UseScrapeStatusOptions = {}) {
  const { initial = null, intervalMs = SCRAPE_POLL_INTERVAL_MS } = options;
  const [snapshot, setSnapshot] = useState<ScrapeStatusSnapshot | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const sequence = useRef(0);
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopPollingRef = useRef(false);

  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const raw = await fetchScrapeStatus(scrapeId, controller.signal);
      if (controller.signal.aborted || requestId !== sequence.current) return null;
      const parsed = parseScrapeStatusResponse(raw);
      if (!parsed) {
        setError("The server returned an unexpected status payload.");
        return null;
      }
      stopPollingRef.current = false;
      setUnauthenticated(false);
      setNotFound(false);
      setSnapshot(parsed);
      setError(null);
      return parsed;
    } catch (cause) {
      if (controller.signal.aborted || requestId !== sequence.current) return null;
      if (cause instanceof ScrapeApiError) {
        if (cause.code === "UNAUTHENTICATED" || cause.status === 401) {
          stopPollingRef.current = true;
          setUnauthenticated(true);
          setError(cause.message);
          return null;
        }
        if (cause.code === "INVALID_REQUEST" || cause.status === 404) {
          stopPollingRef.current = true;
          setNotFound(true);
          setError(cause.message);
          return null;
        }
        setError(cause.message);
        return null;
      }
      setError("The network request failed.");
      return null;
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [scrapeId]);

  useEffect(() => {
    stopPollingRef.current = false;
    setUnauthenticated(false);
    setNotFound(false);
    setSnapshot(initial);
    setError(null);
  }, [initial]);

  useEffect(() => {
    let active = true;

    async function poll() {
      if (!active || stopPollingRef.current) return;
      const latest = await refresh();
      if (!active || stopPollingRef.current) return;
      const status = latest?.status ?? snapshot?.status;
      if (status && shouldContinuePolling(status)) {
        timer.current = setTimeout(() => void poll(), intervalMs);
      }
    }

    if (!stopPollingRef.current && (!snapshot?.status || shouldContinuePolling(snapshot.status))) {
      void poll();
    }

    return () => {
      active = false;
      sequence.current += 1;
      request.current?.abort();
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [refresh, intervalMs, snapshot?.status]);

  return { snapshot, error, unauthenticated, notFound, refresh };
}
