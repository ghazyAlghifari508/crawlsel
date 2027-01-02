import { useEffect, useRef, useState } from "react";
import {
  SCRAPE_HTML_FORMAT_MAX_BYTES,
  SCRAPE_HTML_FORMAT_TIMEOUT_MS,
  SCRAPE_HTML_VIRTUALIZE_CHAR_THRESHOLD,
} from "~/features/scrape/types/limits";
import type {
  HtmlFormatFailureReason,
  HtmlFormatResult,
  HtmlFormatSkipReason,
} from "~/features/scrape/utils/html-format";

type FormattedHtmlStatus = "idle" | "formatting" | "formatted" | "skipped" | "failed";

export interface FormattedHtmlState {
  status: FormattedHtmlStatus;
  html: string | null;
  reason: HtmlFormatFailureReason | HtmlFormatSkipReason | null;
  durationMs: number | null;
  originalBytes: number;
  formattedBytes: number | null;
}

const utf8Encoder = new TextEncoder();

function initialState(originalBytes: number): FormattedHtmlState {
  return {
    status: "idle",
    html: null,
    reason: null,
    durationMs: null,
    originalBytes,
    formattedBytes: null,
  };
}

function toState(result: HtmlFormatResult): FormattedHtmlState {
  if (result.status === "formatted") {
    return {
      status: "formatted",
      html: result.html,
      reason: null,
      durationMs: result.durationMs,
      originalBytes: result.originalBytes,
      formattedBytes: result.formattedBytes,
    };
  }
  return {
    status: result.status,
    html: null,
    reason: result.reason,
    durationMs: null,
    originalBytes: result.originalBytes,
    formattedBytes: null,
  };
}

function isFormatResponse(value: unknown): value is { id: number; result: HtmlFormatResult } {
  if (typeof value !== "object" || value === null) return false;
  const id = Reflect.get(value, "id");
  const result = Reflect.get(value, "result");
  if (typeof id !== "number" || typeof result !== "object" || result === null) return false;
  const status = Reflect.get(result, "status");
  const originalBytes = Reflect.get(result, "originalBytes");
  if (typeof originalBytes !== "number") return false;
  if (status === "formatted") {
    return typeof Reflect.get(result, "html") === "string";
  }
  return status === "skipped" || status === "failed";
}

function createFormatterWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  try {
    return new Worker(new URL("../workers/html-format.worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return null;
  }
}

/**
 * Formats extracted HTML source off the main thread when Web Workers are
 * available (same-origin module worker), falling back to a lazy dynamic import
 * for smaller sources when workers are unavailable. Results stay cached per `sourceHtml` value so
 * sidebar toggles, window resizes, and tab switches never reformat.
 */
export function useFormattedHtmlSource(
  sourceHtml: string | null,
  enabled: boolean,
): FormattedHtmlState {
  const cachedSourceRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const [state, setState] = useState<FormattedHtmlState>(() => initialState(0));

  useEffect(() => {
    if (sourceHtml === null) {
      cachedSourceRef.current = null;
      setState(initialState(0));
      return;
    }
    const originalBytes = utf8Encoder.encode(sourceHtml).byteLength;
    if (!enabled) {
      if (cachedSourceRef.current !== sourceHtml) {
        setState(initialState(originalBytes));
      }
      return;
    }
    if (cachedSourceRef.current === sourceHtml) {
      return;
    }
    if (originalBytes > SCRAPE_HTML_FORMAT_MAX_BYTES) {
      cachedSourceRef.current = sourceHtml;
      setState({
        status: "skipped",
        html: null,
        reason: "too-large",
        durationMs: null,
        originalBytes,
        formattedBytes: null,
      });
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    let cancelled = false;
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (worker !== null) {
        worker.terminate();
        worker = null;
      }
    };

    const finish = (result: HtmlFormatResult) => {
      if (cancelled || requestIdRef.current !== requestId) return;
      cleanup();
      cachedSourceRef.current = sourceHtml;
      setState(toState(result));
    };

    setState({
      status: "formatting",
      html: null,
      reason: null,
      durationMs: null,
      originalBytes,
      formattedBytes: null,
    });

    const fallbackToMainThread = () => {
      // Large synchronous beautification cannot be interrupted by the worker
      // timeout. Keep the original readable when a worker is unavailable.
      if (sourceHtml.length > SCRAPE_HTML_VIRTUALIZE_CHAR_THRESHOLD) {
        finish({ status: "failed", reason: "unavailable", originalBytes });
        return;
      }
      void import("~/features/scrape/utils/html-format")
        .then(({ formatHtmlSource }) => {
          if (cancelled || requestIdRef.current !== requestId) return;
          finish(formatHtmlSource(sourceHtml));
        })
        .catch(() => {
          finish({ status: "failed", reason: "unavailable", originalBytes });
        });
    };

    worker = createFormatterWorker();
    if (worker === null) {
      fallbackToMainThread();
      return () => {
        cancelled = true;
        cleanup();
      };
    }

    timer = setTimeout(() => {
      finish({ status: "failed", reason: "timeout", originalBytes });
    }, SCRAPE_HTML_FORMAT_TIMEOUT_MS);

    worker.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (!isFormatResponse(event.data) || event.data.id !== requestId) return;
      finish(event.data.result);
    });
    worker.addEventListener("error", () => {
      cleanup();
      fallbackToMainThread();
    });

    try {
      worker.postMessage({ id: requestId, html: sourceHtml });
    } catch {
      cleanup();
      fallbackToMainThread();
    }

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [sourceHtml, enabled]);

  return state;
}
