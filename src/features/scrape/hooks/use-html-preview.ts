import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { fetchPreviewDocument } from "~/features/scrape/services/html/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";

export type PreviewLoadState = "idle" | "loading" | "ready" | "error";

export interface HtmlPreview {
  state: PreviewLoadState;
  html: string | null;
  error: string | null;
  refreshing: boolean;
  /** Increments on each successful load; key the frame on it to reinitialize. */
  revision: number;
  /** Re-reads the stored preview artifact. Never re-captures or charges. */
  refresh: () => void;
}

/** User-facing message for a failed artifact read. */
export function artifactLoadError(error: unknown, fallback: string): string {
  if (error instanceof ScrapeApiError && error.code === "UNAUTHENTICATED") {
    return copy.auth.notice.expiredBody;
  }
  return error instanceof Error ? error.message : fallback;
}

type PreviewSnapshot = Omit<HtmlPreview, "refresh">;

const IDLE: PreviewSnapshot = {
  state: "idle",
  html: null,
  error: null,
  refreshing: false,
  revision: 0,
};

/** Loads one scrape's stored, sanitized preview document. */
export function useHtmlPreview(
  scrapeId: string,
  previewArtifactId: string | null,
  onUnauthenticated?: () => Promise<void> | void,
): HtmlPreview {
  const [preview, setPreview] = useState<PreviewSnapshot>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const requestId = useRef(0);
  const onUnauthenticatedRef = useRef(onUnauthenticated);
  onUnauthenticatedRef.current = onUnauthenticated;

  const load = useCallback(
    (allowInterrupt: boolean) => {
      if (!previewArtifactId) {
        controller.current?.abort();
        inFlight.current = false;
        requestId.current += 1;
        setPreview(IDLE);
        return;
      }
      if (!allowInterrupt && inFlight.current) return;
      controller.current?.abort();
      const current = new AbortController();
      const id = requestId.current + 1;
      requestId.current = id;
      controller.current = current;
      inFlight.current = true;

      setPreview((previous) =>
        previous.state === "ready" && previous.html !== null
          ? { ...previous, error: null, refreshing: true }
          : { ...previous, state: "loading", html: null, error: null, refreshing: true },
      );

      fetchPreviewDocument(scrapeId, current.signal)
        .then((html) => {
          if (current.signal.aborted || id !== requestId.current) return;
          inFlight.current = false;
          setPreview((previous) => ({
            state: "ready",
            html,
            error: null,
            refreshing: false,
            revision: previous.revision + 1,
          }));
        })
        .catch((error: unknown) => {
          if (current.signal.aborted || id !== requestId.current) return;
          inFlight.current = false;
          if (error instanceof ScrapeApiError && error.code === "UNAUTHENTICATED") {
            void onUnauthenticatedRef.current?.();
          }
          const message = artifactLoadError(error, "The safe preview could not be loaded.");
          setPreview((previous) =>
            previous.state === "ready" && previous.html !== null
              ? { ...previous, error: message, refreshing: false }
              : { ...previous, state: "error", html: null, error: message, refreshing: false },
          );
        });
    },
    [scrapeId, previewArtifactId],
  );

  const refresh = useCallback(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    load(true);
    return () => {
      controller.current?.abort();
      inFlight.current = false;
      requestId.current += 1;
    };
  }, [load]);

  return { ...preview, refresh };
}
