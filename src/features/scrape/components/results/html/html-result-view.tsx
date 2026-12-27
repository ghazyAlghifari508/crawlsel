import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DownloadSimpleIcon,
  EyeIcon,
  ImageIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateMedia } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import {
  fetchPreviewDocument,
  fetchSourceDocument,
} from "~/features/scrape/services/html/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { artifactUrl } from "~/features/scrape/utils/artifact-url";
import { safeScrapeFilename } from "~/features/scrape/utils/filename";
import { HtmlPreviewPanel, type HtmlVisualMode, type PreviewLoadState } from "./html-preview-panel";
import { HtmlSourcePanel } from "./html-source-panel";

type HtmlViewTab = "visual" | "source";

function extensionFor(contentType: string, fallback: string): string {
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (normalized === "image/png") return "png";
  if (normalized === "image/webp") return "webp";
  if (normalized === "image/gif") return "gif";
  return fallback;
}

/**
 * Verified Scrape HTML result interface: Visual (safe DOM preview and/or real
 * screenshot) and HTML Source tabs over the owner-scoped stored artifacts.
 */
export function HtmlResultView({ detail }: { detail: ScrapeDetail }) {
  const htmlArtifact = detail.artifacts.find((artifact) => artifact.kind === "html") ?? null;
  const previewArtifact =
    detail.artifacts.find((artifact) => artifact.kind === "preview_html") ?? null;
  const screenshotArtifact =
    detail.artifacts.find((artifact) => artifact.kind === "screenshot") ?? null;
  const htmlArtifactId = htmlArtifact?.id ?? null;

  const [activeTab, setActiveTab] = useState<HtmlViewTab>("visual");
  const [visualMode, setVisualMode] = useState<HtmlVisualMode>("dom");
  const [previewState, setPreviewState] = useState<PreviewLoadState>("idle");
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [sourceState, setSourceState] = useState<PreviewLoadState>("idle");
  const [sourceHtml, setSourceHtml] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const sourceController = useRef<AbortController | null>(null);
  const sourceHtmlRef = useRef<string | null>(null);
  const sourceLoadedFor = useRef<string | null>(null);
  const previewController = useRef<AbortController | null>(null);
  const copyTimer = useRef<number | null>(null);

  const previewArtifactId = previewArtifact?.id ?? null;
  const loadPreview = useCallback(() => {
    if (!previewArtifactId) {
      setPreviewState("idle");
      setPreviewHtml(null);
      setPreviewError(null);
      return;
    }
    previewController.current?.abort();
    const controller = new AbortController();
    previewController.current = controller;
    setPreviewState("loading");
    setPreviewError(null);
    fetchPreviewDocument(detail.id, controller.signal)
      .then((html) => {
        if (controller.signal.aborted) return;
        setPreviewHtml(html);
        setPreviewState("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPreviewHtml(null);
        setPreviewError(
          error instanceof ScrapeApiError && error.code === "UNAUTHENTICATED"
            ? copy.auth.notice.expiredBody
            : error instanceof Error
              ? error.message
              : "The safe preview could not be loaded.",
        );
        setPreviewState("error");
      });
  }, [detail.id, previewArtifactId]);

  useEffect(() => {
    loadPreview();
    return () => previewController.current?.abort();
  }, [loadPreview]);

  useEffect(
    () => () => {
      sourceController.current?.abort();
      clearTimeout(copyTimer.current ?? undefined);
    },
    [],
  );

  const loadSource = useCallback(async (): Promise<string | null> => {
    if (!htmlArtifactId) return null;
    if (sourceLoadedFor.current === htmlArtifactId && sourceHtmlRef.current !== null) {
      return sourceHtmlRef.current;
    }
    sourceController.current?.abort();
    const controller = new AbortController();
    sourceController.current = controller;
    setSourceState("loading");
    setSourceError(null);
    try {
      const text = await fetchSourceDocument(detail.id, htmlArtifactId, controller.signal);
      if (controller.signal.aborted) return null;
      sourceHtmlRef.current = text;
      sourceLoadedFor.current = htmlArtifactId;
      setSourceHtml(text);
      setSourceState("ready");
      return text;
    } catch (error) {
      if (controller.signal.aborted) return null;
      setSourceError(
        error instanceof ScrapeApiError && error.code === "UNAUTHENTICATED"
          ? copy.auth.notice.expiredBody
          : error instanceof Error
            ? error.message
            : "The extracted HTML source could not be loaded.",
      );
      setSourceState("error");
      return null;
    }
  }, [detail.id, htmlArtifactId]);

  function selectTab(tab: HtmlViewTab) {
    setActiveTab(tab);
    if (tab === "source" && htmlArtifactId && sourceState === "idle") {
      void loadSource();
    }
  }

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, current: HtmlViewTab) {
    let next: HtmlViewTab | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      next = current === "visual" ? "source" : "visual";
    } else if (event.key === "Home") {
      next = "visual";
    } else if (event.key === "End") {
      next = "source";
    }
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    document.getElementById(next === "visual" ? "html-visual-tab" : "html-source-tab")?.focus();
  }

  async function handleCopy() {
    if (copyBusy || !htmlArtifactId) return;
    setCopyBusy(true);
    setCopyNotice(null);
    try {
      const content =
        sourceLoadedFor.current === htmlArtifactId && sourceHtmlRef.current !== null
          ? sourceHtmlRef.current
          : await loadSource();
      if (content === null) {
        setCopyNotice(copy.htmlResult.sourceUnavailable);
        return;
      }
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard is unavailable.");
      await navigator.clipboard.writeText(content);
      setCopied(true);
      clearTimeout(copyTimer.current ?? undefined);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyNotice(copy.htmlResult.copyFailed);
    } finally {
      setCopyBusy(false);
    }
  }

  if (!htmlArtifact) {
    return (
      <section className="result html-result" aria-labelledby="result-title">
        <h2 id="result-title" className="result__title">
          HTML result
        </h2>
        <EmptyState variant="compact">
          <EmptyStateMedia>
            <span className="empty-state__icon">
              <CodeIcon size={18} aria-hidden="true" />
            </span>
          </EmptyStateMedia>
          <EmptyStateDescription>{copy.htmlResult.sourceEmpty}</EmptyStateDescription>
        </EmptyState>
      </section>
    );
  }

  const htmlFilename = safeScrapeFilename(detail.domain, "html", detail.sourceUrl);
  const screenshotFilename = screenshotArtifact
    ? safeScrapeFilename(
        detail.domain,
        extensionFor(screenshotArtifact.contentType, "jpg"),
        detail.sourceUrl,
        "screenshot",
      )
    : null;
  const screenshotUrl = screenshotArtifact ? artifactUrl(detail.id, screenshotArtifact.id) : null;
  const finalUrl = detail.metadata.finalUrl;

  return (
    <section className="result html-result" aria-labelledby="result-title">
      <h2 id="result-title" className="result__title">
        HTML result
      </h2>
      {finalUrl && finalUrl !== detail.sourceUrl ? (
        <p className="html-result__meta">
          Final URL: <span>{finalUrl}</span>
        </p>
      ) : null}
      <div className="html-result__toolbar">
        <div role="tablist" aria-label={copy.htmlResult.tabListLabel} className="html-result__tabs">
          <button
            id="html-visual-tab"
            type="button"
            role="tab"
            aria-selected={activeTab === "visual"}
            aria-controls="html-visual-panel"
            tabIndex={activeTab === "visual" ? 0 : -1}
            className="html-result__tab"
            onClick={() => selectTab("visual")}
            onKeyDown={(event) => onTabKeyDown(event, "visual")}
          >
            <EyeIcon size={16} weight="regular" aria-hidden="true" />
            {copy.htmlResult.visualTab}
          </button>
          <button
            id="html-source-tab"
            type="button"
            role="tab"
            aria-selected={activeTab === "source"}
            aria-controls="html-source-panel"
            tabIndex={activeTab === "source" ? 0 : -1}
            className="html-result__tab"
            onClick={() => selectTab("source")}
            onKeyDown={(event) => onTabKeyDown(event, "source")}
          >
            <CodeIcon size={16} weight="regular" aria-hidden="true" />
            {copy.htmlResult.sourceTab}
          </button>
        </div>
        <div className="html-result__actions">
          {screenshotArtifact && screenshotFilename ? (
            <a
              className="result-icon-button"
              href={artifactUrl(detail.id, screenshotArtifact.id, { download: true })}
              download={screenshotFilename}
              aria-label={`${copy.htmlResult.downloadScreenshot} ${screenshotFilename}`}
              title={`${copy.htmlResult.downloadScreenshot} ${screenshotFilename}`}
            >
              <ImageIcon size={17} weight="regular" aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            className="result-icon-button"
            onClick={() => void handleCopy()}
            disabled={copyBusy}
            aria-label={copied ? copy.htmlResult.copied : copy.htmlResult.copy}
            title={copied ? copy.htmlResult.copied : copy.htmlResult.copy}
          >
            {copied ? (
              <CheckIcon size={17} weight="bold" aria-hidden="true" />
            ) : (
              <CopyIcon size={17} weight="regular" aria-hidden="true" />
            )}
          </button>
          <a
            className="result-icon-button"
            href={artifactUrl(detail.id, htmlArtifact.id, { download: true })}
            download={htmlFilename}
            aria-label={`${copy.htmlResult.downloadHtml} ${htmlFilename}`}
            title={`${copy.htmlResult.downloadHtml} ${htmlFilename}`}
          >
            <DownloadSimpleIcon size={17} weight="regular" aria-hidden="true" />
          </a>
        </div>
      </div>
      {copyNotice ? (
        <p className="html-result__notice" role="alert">
          {copyNotice}
        </p>
      ) : null}
      <div
        id="html-visual-panel"
        role="tabpanel"
        aria-labelledby="html-visual-tab"
        hidden={activeTab !== "visual"}
      >
        <HtmlPreviewPanel
          domain={detail.domain}
          hasPreviewArtifact={previewArtifact !== null}
          previewState={previewState}
          previewHtml={previewHtml}
          previewError={previewError}
          screenshotUrl={screenshotUrl}
          visualMode={visualMode}
          onVisualMode={setVisualMode}
          onRetryPreview={loadPreview}
        />
      </div>
      <div
        id="html-source-panel"
        role="tabpanel"
        aria-labelledby="html-source-tab"
        hidden={activeTab !== "source"}
      >
        <HtmlSourcePanel
          sourceState={sourceState}
          sourceHtml={sourceHtml}
          sourceError={sourceError}
          onRetry={() => void loadSource()}
        />
      </div>
    </section>
  );
}
