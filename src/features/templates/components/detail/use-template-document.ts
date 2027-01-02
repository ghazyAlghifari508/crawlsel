import { useCallback, useEffect, useRef, useState } from "react";
import type { PreviewLoadState } from "~/features/scrape/hooks/use-html-preview";

interface DocumentState {
  state: PreviewLoadState;
  html: string | null;
  error: string | null;
}

export function useTemplateDocument(url: string | null, initial: string | null, active: boolean) {
  const [value, setValue] = useState<DocumentState>({
    state: initial !== null ? "ready" : "idle",
    html: initial,
    error: null,
  });
  const cache = useRef(initial);
  const pending = useRef<Promise<string | null> | null>(null);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback((): Promise<string | null> => {
    if (cache.current !== null) return Promise.resolve(cache.current);
    if (pending.current) return pending.current;
    if (!url) return Promise.resolve(null);
    const request = new AbortController();
    controller.current = request;
    setValue({ state: "loading", html: null, error: null });
    const operation = fetch(url, { credentials: "same-origin", signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("File unavailable");
        // Preserve a UTF-8 BOM in the original source.
        return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
          await response.arrayBuffer(),
        );
      })
      .then((html) => {
        if (request.signal.aborted) return null;
        cache.current = html;
        setValue({ state: "ready", html, error: null });
        return html;
      })
      .catch(() => {
        if (!request.signal.aborted)
          setValue({ state: "error", html: null, error: "The stored file could not be loaded." });
        return null;
      })
      .finally(() => {
        if (controller.current === request) pending.current = null;
      });
    pending.current = operation;
    return operation;
  }, [url]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  useEffect(
    () => () => {
      controller.current?.abort();
      pending.current = null;
    },
    [],
  );

  return { ...value, load };
}
