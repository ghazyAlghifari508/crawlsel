import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DownloadSimpleIcon,
  EyeIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { DESIGN_ENRICHMENT_MAX_ATTEMPTS } from "~/features/scrape/types/limits";
import { copyText, downloadTextFile } from "~/features/scrape/utils/design/file-actions";
import type {
  DesignThemeKey,
  DesignThemeNotice,
  DesignViewportOption,
} from "~/features/scrape/utils/design/view-contexts";
import { DesignMarkdownView } from "./design-markdown-view";
import { DesignMdThemeNotice, DesignMdViewControls } from "./design-md-view-controls";

export interface DesignMdPanelProps {
  designMd: string;
  previewMd?: string;
  enrichment?: "applied" | "unavailable";
  enrichmentDetail?: string;
  enrichmentAttempts?: number;
  canRetryEnrichment?: boolean;
  isRetryingEnrichment?: boolean;
  retryNotice?: string | null;
  onRetryEnrichment?: () => void | Promise<void>;
  onImplementAgent: () => void;
  inspectorSource?: "observed" | "unverified";
  viewports?: DesignViewportOption[];
  viewport?: string | null;
  onViewportChange?: (key: string) => void;
  themes?: DesignThemeKey[];
  theme?: DesignThemeKey | null;
  onThemeChange?: (theme: DesignThemeKey) => void;
  themeNotice?: DesignThemeNotice | null;
  className?: string;
}

type SourceViewTab = "rendered" | "source";

function designFilename(): string {
  return "DESIGN.md";
}

export function DesignMdPanel({
  designMd,
  previewMd,
  enrichment,
  enrichmentDetail,
  enrichmentAttempts = 0,
  canRetryEnrichment = false,
  isRetryingEnrichment = false,
  retryNotice,
  onRetryEnrichment,
  onImplementAgent,
  inspectorSource = "observed",
  viewports = [],
  viewport = null,
  onViewportChange,
  themes = [],
  theme = null,
  onThemeChange,
  themeNotice,
  className,
}: DesignMdPanelProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [viewTab, setViewTab] = useState<SourceViewTab>("rendered");
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderedTabRef = useRef<HTMLButtonElement>(null);
  const sourceTabRef = useRef<HTMLButtonElement>(null);
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const renderedTabId = `${instanceId}-rendered-tab`;
  const sourceTabId = `${instanceId}-source-tab`;
  const renderedPanelId = `${instanceId}-rendered-panel`;
  const sourcePanelId = `${instanceId}-source-panel`;
  const activeDocument = previewMd ?? designMd;
  const labels = copy.designResult;
  const activeViewport = viewports.find((option) => option.key === viewport);
  const contextSummary = [
    activeViewport?.label ?? null,
    theme ? (theme === "light" ? labels.lightTheme : labels.darkTheme) : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(labels.contextSeparator);

  useEffect(() => () => clearTimeout(copiedTimer.current ?? undefined), []);

  async function handleCopy() {
    setBusy(true);
    setNotice(null);
    const ok = await copyText(designMd);
    setBusy(false);
    if (!ok) {
      setCopied(false);
      setNotice(labels.copyFailed);
      return;
    }
    setCopied(true);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    setNotice(labels.copied);
  }

  function handleDownload() {
    setBusy(true);
    setNotice(null);
    try {
      downloadTextFile(designFilename(), designMd, "text/markdown;charset=utf-8");
      setNotice(labels.downloadStarted);
    } catch {
      setNotice(labels.downloadFailed);
    } finally {
      setBusy(false);
    }
  }

  function selectTab(next: SourceViewTab) {
    setViewTab(next);
    if (next === "rendered") renderedTabRef.current?.focus();
    else sourceTabRef.current?.focus();
  }

  const retryExhausted =
    enrichment === "unavailable" && enrichmentAttempts >= DESIGN_ENRICHMENT_MAX_ATTEMPTS;
  const enrichmentStatus =
    enrichment === "applied"
      ? labels.enrichmentApplied
      : enrichment === "unavailable"
        ? labels.enrichmentUnavailable
        : labels.enrichmentNotRecorded;

  return (
    <section
      aria-label={labels.sectionLabel}
      className={`design-md-panel${className ? ` ${className}` : ""}`}
    >
      <div className="design-md-panel__header">
        <span className="design-md-panel__title-group">
          <span className="design-md-panel__title">DESIGN.md</span>
          {inspectorSource === "unverified" ? (
            <span className="design-md-panel__archived">{labels.archivedLabel}</span>
          ) : null}
        </span>
        <div className="design-md-panel__actions">
          <button
            type="button"
            className="result-icon-button"
            onClick={() => void handleCopy()}
            disabled={busy}
            aria-label={copied ? labels.copied : labels.copy}
            title={copied ? labels.copied : labels.copy}
          >
            {copied ? (
              <CheckIcon size={16} weight="bold" aria-hidden="true" />
            ) : (
              <CopyIcon size={16} weight="regular" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="result-icon-button"
            onClick={handleDownload}
            disabled={busy}
            aria-label={labels.download}
            title={labels.download}
          >
            <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
          </button>
          <button type="button" className="button-secondary" onClick={onImplementAgent}>
            <TerminalWindowIcon size={15} weight="regular" aria-hidden="true" />
            {labels.implementAgent}
          </button>
        </div>
      </div>
      <div className="design-md-panel__toolbar">
        <div role="tablist" aria-label={labels.tabListLabel} className="design-md-panel__tabs">
          <button
            ref={renderedTabRef}
            id={renderedTabId}
            type="button"
            role="tab"
            aria-selected={viewTab === "rendered"}
            aria-controls={renderedPanelId}
            tabIndex={viewTab === "rendered" ? 0 : -1}
            onClick={() => setViewTab("rendered")}
            onKeyDown={(event) => {
              if (["ArrowRight", "ArrowLeft", "End"].includes(event.key)) {
                event.preventDefault();
                selectTab("source");
              }
            }}
            className={`design-md-panel__tab${viewTab === "rendered" ? " design-md-panel__tab--selected" : ""}`}
          >
            <EyeIcon size={15} weight="regular" aria-hidden="true" />
            <span>{labels.renderedTab}</span>
          </button>
          <button
            ref={sourceTabRef}
            id={sourceTabId}
            type="button"
            role="tab"
            aria-selected={viewTab === "source"}
            aria-controls={sourcePanelId}
            tabIndex={viewTab === "source" ? 0 : -1}
            onClick={() => setViewTab("source")}
            onKeyDown={(event) => {
              if (["ArrowRight", "ArrowLeft", "Home"].includes(event.key)) {
                event.preventDefault();
                selectTab("rendered");
              }
            }}
            className={`design-md-panel__tab${viewTab === "source" ? " design-md-panel__tab--selected" : ""}`}
          >
            <CodeIcon size={15} weight="regular" aria-hidden="true" />
            <span>{labels.sourceTab}</span>
          </button>
        </div>
        <DesignMdViewControls
          idPrefix={instanceId}
          controls={viewTab === "rendered" ? renderedPanelId : sourcePanelId}
          viewports={viewports}
          viewport={viewport}
          onViewportChange={onViewportChange}
          themes={themes}
          theme={theme}
          onThemeChange={onThemeChange}
        />
      </div>
      <DesignMdThemeNotice notice={themeNotice} />
      {previewMd && contextSummary ? (
        <p className="design-md-panel__filtered">
          {labels.previewFilteredPrefix}
          {contextSummary}
          {labels.previewFilteredSuffix}
        </p>
      ) : null}
      <div className="design-md-panel__status">
        <div className="design-md-panel__status-text">
          <p className="design-md-panel__status-title">{enrichmentStatus}</p>
          {enrichment === "unavailable" && enrichmentDetail ? (
            <p className="design-md-panel__status-detail">{enrichmentDetail}</p>
          ) : null}
          {retryNotice ? (
            <p className="design-md-panel__status-notice" role="status">
              {retryNotice}
            </p>
          ) : null}
          {retryExhausted ? (
            <p className="design-md-panel__status-detail">{labels.enrichmentRetryLimit}</p>
          ) : null}
        </div>
        {canRetryEnrichment && !retryExhausted && onRetryEnrichment ? (
          <button
            type="button"
            className="button-secondary"
            onClick={() => void onRetryEnrichment()}
            disabled={isRetryingEnrichment}
          >
            {isRetryingEnrichment ? labels.retryingEnrichment : labels.retryEnrichment}
          </button>
        ) : null}
      </div>
      <div
        id={renderedPanelId}
        role="tabpanel"
        aria-labelledby={renderedTabId}
        hidden={viewTab !== "rendered"}
        className="design-md-panel__body"
      >
        <DesignMarkdownView markdown={activeDocument} />
      </div>
      <pre
        id={sourcePanelId}
        role="tabpanel"
        aria-labelledby={sourceTabId}
        hidden={viewTab !== "source"}
        className="design-md-panel__source"
      >
        {activeDocument}
      </pre>
      {notice ? <output className="design-md-panel__notice">{notice}</output> : null}
    </section>
  );
}
