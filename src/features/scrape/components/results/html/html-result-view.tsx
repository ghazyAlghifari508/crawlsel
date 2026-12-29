import {
  ArrowClockwiseIcon,
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DownloadSimpleIcon,
  EyeIcon,
  ImageIcon,
  InfoIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateMedia } from "~/components/ui/empty-state";
import { Popover } from "~/components/ui/knowns/popover";
import { Tooltip, TooltipGroup } from "~/components/ui/knowns/tooltip";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { copy } from "~/config/copy";
import {
  artifactLoadError,
  type PreviewLoadState,
  useHtmlPreview,
} from "~/features/scrape/hooks/use-html-preview";
import { fetchSourceDocument } from "~/features/scrape/services/html/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { artifactUrl } from "~/features/scrape/utils/artifact-url";
import { safeScrapeFilename } from "~/features/scrape/utils/filename";
import { Notice } from "../../shared/notice";
import { HtmlPreviewPanel } from "./html-preview-panel";
import { HtmlSourcePanel } from "./html-source-panel";

type HtmlViewTab = "preview" | "source";
const HTML_VIEW_TABS: readonly HtmlViewTab[] = ["preview", "source"];

function extensionFor(contentType: string, fallback: string): string {
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (normalized === "image/png") return "png";
  if (normalized === "image/webp") return "webp";
  if (normalized === "image/gif") return "gif";
  return fallback;
}

/**
 * Scrape HTML result interface: Preview (isolated stored preview artifact) and
 * HTML (bounded source viewer) tabs over the owner-scoped stored artifacts.
 */
export function HtmlResultView({
  detail,
  onUnauthenticated,
}: {
  detail: ScrapeDetail;
  onUnauthenticated?: () => Promise<void> | void;
}) {
  const htmlArtifact = detail.artifacts.find((artifact) => artifact.kind === "html") ?? null;
  const previewArtifact =
    detail.artifacts.find((artifact) => artifact.kind === "preview_html") ?? null;
  const screenshotArtifact =
    detail.artifacts.find((artifact) => artifact.kind === "screenshot") ?? null;
  const htmlArtifactId = htmlArtifact?.id ?? null;

  const [activeTab, setActiveTab] = useState<HtmlViewTab>("preview");
  const [sourceOpened, setSourceOpened] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const preview = useHtmlPreview(detail.id, previewArtifact?.id ?? null, onUnauthenticated);
  const [sourceState, setSourceState] = useState<PreviewLoadState>("idle");
  const [sourceHtml, setSourceHtml] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const sourceController = useRef<AbortController | null>(null);
  const sourceHtmlRef = useRef<string | null>(null);
  const sourceLoadedFor = useRef<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUnauthenticatedRef = useRef(onUnauthenticated);
  onUnauthenticatedRef.current = onUnauthenticated;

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
      if (error instanceof ScrapeApiError && error.code === "UNAUTHENTICATED") {
        void onUnauthenticatedRef.current?.();
      }
      setSourceError(artifactLoadError(error, "The extracted HTML source could not be loaded."));
      setSourceState("error");
      return null;
    }
  }, [detail.id, htmlArtifactId]);

  function selectTab(tab: HtmlViewTab) {
    setActiveTab(tab);
    if (tab !== "preview") setInfoOpen(false);
    if (tab === "source") {
      setSourceOpened(true);
      if (htmlArtifactId && sourceState === "idle") {
        void loadSource();
      }
    }
  }

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, HTML_VIEW_TABS, activeTab);
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    document.getElementById(next === "preview" ? "html-preview-tab" : "html-source-tab")?.focus();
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
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyNotice(copy.htmlResult.copyFailed);
    } finally {
      setCopyBusy(false);
    }
  }

  if (!htmlArtifact && !previewArtifact && !screenshotArtifact) {
    return (
      <section className="result html-result" aria-label={copy.htmlResult.sectionLabel}>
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
  const refreshDisabled = activeTab !== "preview" || !previewArtifact || preview.refreshing;
  const refreshTooltip = !previewArtifact
    ? copy.htmlResult.refreshUnavailable
    : activeTab !== "preview"
      ? copy.htmlResult.refreshSwitchToPreview
      : preview.refreshing
        ? copy.htmlResult.refreshingPreview
        : copy.htmlResult.refreshPreview;
  const copyDisabled = copyBusy || !htmlArtifactId;
  const copyLabel = !htmlArtifactId
    ? copy.htmlResult.sourceArtifactUnavailable
    : copied
      ? copy.htmlResult.copied
      : copy.htmlResult.copy;
  const downloadHtmlLabel = htmlArtifact
    ? `${copy.htmlResult.downloadHtml} ${htmlFilename}`
    : copy.htmlResult.sourceArtifactUnavailable;
  const downloadScreenshotLabel = screenshotFilename
    ? `${copy.htmlResult.downloadScreenshot} ${screenshotFilename}`
    : copy.htmlResult.downloadScreenshotUnavailable;
  const previewReport = detail.metadata.preview;
  const omittedCount = previewReport?.omittedResources ?? 0;
  const fallbackNote =
    previewReport?.source === "source-fallback"
      ? copy.htmlResult.fallbackNote
      : previewReport?.missingStylesheets
        ? copy.htmlResult.missingStylesNote
        : null;
  const showPreviewInfo = activeTab === "preview" && previewArtifact !== null;
  const infoTriggerLabel =
    omittedCount > 0
      ? `${copy.htmlResult.previewInfoTitle}: ${copy.htmlResult.omittedCompact(omittedCount)}`
      : copy.htmlResult.previewInfoTitle;

  return (
    <section className="result html-result" aria-label={copy.htmlResult.sectionLabel}>
      <div className="html-result__shell">
        <TooltipGroup delay={250}>
          <div
            className="html-result__toolbar"
            role="toolbar"
            aria-label={copy.htmlResult.toolbarLabel}
          >
            <div
              role="tablist"
              aria-label={copy.htmlResult.tabListLabel}
              className="html-result__tabs"
            >
              <button
                id="html-preview-tab"
                type="button"
                role="tab"
                aria-selected={activeTab === "preview"}
                aria-controls="html-preview-panel"
                tabIndex={activeTab === "preview" ? 0 : -1}
                className="html-result__tab"
                onClick={() => selectTab("preview")}
                onKeyDown={onTabKeyDown}
              >
                <EyeIcon size={16} weight="regular" aria-hidden="true" />
                {copy.htmlResult.previewTab}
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
                onKeyDown={onTabKeyDown}
              >
                <CodeIcon size={16} weight="regular" aria-hidden="true" />
                {copy.htmlResult.sourceTab}
              </button>
            </div>
            <div className="html-result__toolbar-end">
              {showPreviewInfo ? (
                <>
                  <Tooltip
                    content={copy.htmlResult.previewInfoTitle}
                    side="bottom"
                    disabled={infoOpen}
                  >
                    <Popover
                      open={infoOpen}
                      onOpenChange={setInfoOpen}
                      side="bottom"
                      align="end"
                      aria-label={copy.htmlResult.previewInfoTitle}
                      className="html-preview-info__popover"
                      trigger={
                        <button
                          type="button"
                          className={omittedCount > 0 ? "result-info-button" : "result-icon-button"}
                          aria-label={infoTriggerLabel}
                        >
                          <InfoIcon size={16} weight="regular" aria-hidden="true" />
                          {omittedCount > 0 ? (
                            <span>{copy.htmlResult.omittedCompact(omittedCount)}</span>
                          ) : null}
                        </button>
                      }
                    >
                      <div className="html-preview-info">
                        <p className="html-preview-info__title">
                          {copy.htmlResult.previewInfoTitle}
                        </p>
                        <p className="html-preview-info__body">{copy.htmlResult.previewInfoBody}</p>
                        {omittedCount > 0 ? (
                          <p className="html-preview-info__note">
                            {copy.htmlResult.omittedNote(omittedCount)}
                          </p>
                        ) : null}
                        {fallbackNote ? (
                          <p className="html-preview-info__note">{fallbackNote}</p>
                        ) : null}
                      </div>
                    </Popover>
                  </Tooltip>
                  <span className="html-result__divider" aria-hidden="true" />
                </>
              ) : null}
              <div className="html-result__actions">
                <Tooltip content={refreshTooltip} side="bottom">
                  <button
                    type="button"
                    className="result-icon-button"
                    onClick={() => {
                      if (!refreshDisabled) preview.refresh();
                    }}
                    aria-disabled={refreshDisabled || undefined}
                    aria-label={refreshTooltip}
                  >
                    <ArrowClockwiseIcon
                      size={16}
                      weight="regular"
                      aria-hidden="true"
                      className={preview.refreshing ? "spin" : undefined}
                    />
                  </button>
                </Tooltip>
                {screenshotArtifact && screenshotFilename ? (
                  <Tooltip content={downloadScreenshotLabel} side="bottom">
                    <a
                      className="result-icon-button"
                      href={artifactUrl(detail.id, screenshotArtifact.id, { download: true })}
                      download={screenshotFilename}
                      aria-label={downloadScreenshotLabel}
                    >
                      <ImageIcon size={16} weight="regular" aria-hidden="true" />
                    </a>
                  </Tooltip>
                ) : (
                  <Tooltip content={downloadScreenshotLabel} side="bottom">
                    <button
                      type="button"
                      className="result-icon-button"
                      aria-disabled="true"
                      aria-label={downloadScreenshotLabel}
                    >
                      <ImageIcon size={16} weight="regular" aria-hidden="true" />
                    </button>
                  </Tooltip>
                )}
                <Tooltip content={copyLabel} side="bottom">
                  <button
                    type="button"
                    className="result-icon-button"
                    onClick={() => {
                      if (!copyDisabled) void handleCopy();
                    }}
                    aria-disabled={copyDisabled || undefined}
                    aria-label={copyLabel}
                  >
                    {copied ? (
                      <CheckIcon size={16} weight="bold" aria-hidden="true" />
                    ) : (
                      <CopyIcon size={16} weight="regular" aria-hidden="true" />
                    )}
                  </button>
                </Tooltip>
                {htmlArtifact ? (
                  <Tooltip content={downloadHtmlLabel} side="bottom">
                    <a
                      className="result-icon-button"
                      href={artifactUrl(detail.id, htmlArtifact.id, { download: true })}
                      download={htmlFilename}
                      aria-label={downloadHtmlLabel}
                    >
                      <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
                    </a>
                  </Tooltip>
                ) : (
                  <Tooltip content={downloadHtmlLabel} side="bottom">
                    <button
                      type="button"
                      className="result-icon-button"
                      aria-disabled="true"
                      aria-label={downloadHtmlLabel}
                    >
                      <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
                    </button>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>
        </TooltipGroup>
        {copyNotice ? (
          <div className="html-result__notice">
            <Notice tone="error">{copyNotice}</Notice>
          </div>
        ) : null}
        <div
          id="html-preview-panel"
          role="tabpanel"
          aria-labelledby="html-preview-tab"
          hidden={activeTab !== "preview"}
          className="html-result__panel"
        >
          <HtmlPreviewPanel
            domain={detail.domain}
            hasPreviewArtifact={previewArtifact !== null}
            preview={preview}
            viewport={detail.metadata.viewport}
          />
        </div>
        <div
          id="html-source-panel"
          role="tabpanel"
          aria-labelledby="html-source-tab"
          hidden={activeTab !== "source"}
          className="html-result__panel"
        >
          <HtmlSourcePanel
            hasSourceArtifact={htmlArtifact !== null}
            active={sourceOpened}
            sourceState={sourceState}
            sourceHtml={sourceHtml}
            sourceError={sourceError}
            onRetry={() => void loadSource()}
          />
        </div>
      </div>
    </section>
  );
}
