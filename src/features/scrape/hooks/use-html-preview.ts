import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { fetchPreviewDocument } from "~/features/scrape/services/html/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";

export type PreviewLoadState = "idle" | "loading" | "ready" | "error";

export interface HtmlPreview {
  state: PreviewLoadState;
  html: string | null;
  error: string | null;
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

const IDLE: PreviewSnapshot = { state: "idle", html: null, error: null, revision: 0 };

/** Loads one scrape's stored, sanitized preview document. */
export function useHtmlPreview(scrapeId: string, previewArtifactId: string | null): HtmlPreview {
  const [preview, setPreview] = useState<PreviewSnapshot>(IDLE);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    controller.current?.abort();
    if (!previewArtifactId) {
      setPreview(IDLE);
      return;
    }
    const current = new AbortController();
    controller.current = current;
    setPreview(({ revision }) => ({ state: "loading", html: null, error: null, revision }));
    fetchPreviewDocument(scrapeId, current.signal)
      .then((html) => {
        if (current.signal.aborted) return;
        setPreview(({ revision }) => ({
          state: "ready",
          html,
          error: null,
          revision: revision + 1,
        }));
      })
      .catch((error: unknown) => {
        if (current.signal.aborted) return;
        const message = artifactLoadError(error, "The safe preview could not be loaded.");
        setPreview(({ revision }) => ({ state: "error", html: null, error: message, revision }));
      });
  }, [scrapeId, previewArtifactId]);

  useEffect(() => {
    refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  return { ...preview, refresh };
}
