import { CheckIcon, CodeIcon, CopyIcon, DownloadSimpleIcon, EyeIcon } from "@phosphor-icons/react";
import { Component, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription } from "~/components/ui/empty-state";
import { Tooltip, TooltipGroup } from "~/components/ui/knowns/tooltip";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { copy } from "~/config/copy";
import { copyText, downloadTextFile } from "~/features/scrape/utils/design/file-actions";
import { MarkdownDocumentView } from "./markdown-document-view";
import { MarkdownSourceView } from "./markdown-source-view";
import { Notice } from "./notice";

export interface DocumentSurfaceProps {
  /** The complete stored document. Copy and Download always use this value. */
  markdown: string;
  filename: string;
  /** Toolbar label, e.g. "Document actions". */
  toolbarLabel: string;
  /** Accessible names for the two display modes. */
  renderedLabel: string;
  sourceLabel: string;
  copyLabel: string;
  copiedLabel: string;
  downloadLabel: string;
  downloadStartedLabel: string;
  copyFailedLabel: string;
  downloadFailedLabel: string;
  /** Extra toolbar action rendered after Copy and Download. */
  action?: ReactNode;
  className?: string;
}

type DocumentMode = "rendered" | "source";
const DOCUMENT_MODES: readonly DocumentMode[] = ["rendered", "source"];

class DocumentRenderBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * One stored document surface shared by DESIGN.md and the crawl website
 * blueprint: an icon-only Rendered/Source toggle on the left of a single
 * toolbar, Copy and Download on the right, a safe rendered view that never
 * executes raw HTML, and a read-only source view of the complete artifact.
 */
export function DocumentSurface({
  markdown,
  filename,
  toolbarLabel,
  renderedLabel,
  sourceLabel,
  copyLabel,
  copiedLabel,
  downloadLabel,
  downloadStartedLabel,
  copyFailedLabel,
  downloadFailedLabel,
  action,
  className,
}: DocumentSurfaceProps) {
  const [mode, setMode] = useState<DocumentMode>("rendered");
  const [sourceMounted, setSourceMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const renderedPanelId = `${instanceId}-rendered-panel`;
  const sourcePanelId = `${instanceId}-source-panel`;
  const renderedTabId = `${instanceId}-rendered-tab`;
  const sourceTabId = `${instanceId}-source-tab`;
  const isEmpty = markdown.trim().length === 0;

  useEffect(() => () => clearTimeout(copiedTimer.current ?? undefined), []);

  function selectMode(next: DocumentMode, moveFocus = false) {
    setMode(next);
    if (next === "source") setSourceMounted(true);
    if (!moveFocus) return;
    document.getElementById(next === "rendered" ? renderedTabId : sourceTabId)?.focus();
  }

  function handleModeKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, DOCUMENT_MODES, mode);
    if (!next) return;
    event.preventDefault();
    selectMode(next, true);
  }

  async function handleCopy() {
    if (busy || isEmpty) return;
    setBusy(true);
    setErrorNotice(null);
    setStatusAnnouncement(null);
    const ok = await copyText(markdown);
    setBusy(false);
    if (!ok) {
      setCopied(false);
      setErrorNotice(copyFailedLabel);
      return;
    }
    setCopied(true);
    setStatusAnnouncement(copiedLabel);
    clearTimeout(copiedTimer.current ?? undefined);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    if (busy || isEmpty) return;
    setBusy(true);
    setErrorNotice(null);
    setStatusAnnouncement(null);
    try {
      downloadTextFile(filename, markdown, "text/markdown;charset=utf-8");
      setStatusAnnouncement(downloadStartedLabel);
    } catch {
      setErrorNotice(downloadFailedLabel);
    } finally {
      setBusy(false);
    }
  }

  const emptyState = (
    <EmptyState variant="compact">
      <EmptyStateDescription>{copy.documentViewer.empty}</EmptyStateDescription>
    </EmptyState>
  );

  return (
    <div
      className={className ? `document-surface ${className}` : "document-surface"}
      data-testid="document-surface"
    >
      <TooltipGroup delay={250}>
        <div className="document-surface__toolbar" role="toolbar" aria-label={toolbarLabel}>
          <div
            role="tablist"
            aria-label={copy.documentViewer.viewModeLabel}
            className="document-surface__segmented"
          >
            <Tooltip content={renderedLabel} side="bottom">
              <button
                id={renderedTabId}
                type="button"
                role="tab"
                aria-selected={mode === "rendered"}
                aria-controls={renderedPanelId}
                aria-label={renderedLabel}
                tabIndex={mode === "rendered" ? 0 : -1}
                onClick={() => selectMode("rendered")}
                onKeyDown={handleModeKeyDown}
                className="document-surface__segment"
              >
                <EyeIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
            <Tooltip content={sourceLabel} side="bottom">
              <button
                id={sourceTabId}
                type="button"
                role="tab"
                aria-selected={mode === "source"}
                aria-controls={sourcePanelId}
                aria-label={sourceLabel}
                tabIndex={mode === "source" ? 0 : -1}
                onClick={() => selectMode("source")}
                onKeyDown={handleModeKeyDown}
                className="document-surface__segment"
              >
                <CodeIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
          <div className="document-surface__actions">
            <Tooltip content={copied ? copiedLabel : copyLabel} side="bottom">
              <button
                type="button"
                className="result-icon-button"
                onClick={() => void handleCopy()}
                disabled={busy || isEmpty}
                aria-label={copied ? copiedLabel : copyLabel}
              >
                {copied ? (
                  <CheckIcon size={16} weight="bold" aria-hidden="true" />
                ) : (
                  <CopyIcon size={16} weight="regular" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
            <Tooltip content={downloadLabel} side="bottom">
              <button
                type="button"
                className="result-icon-button"
                onClick={handleDownload}
                disabled={busy || isEmpty}
                aria-label={downloadLabel}
              >
                <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
            {action}
          </div>
        </div>
      </TooltipGroup>

      {errorNotice ? (
        <p className="document-surface__error" role="alert">
          {errorNotice}
        </p>
      ) : null}
      <output className="visually-hidden">{statusAnnouncement ?? ""}</output>

      <div
        id={renderedPanelId}
        role="tabpanel"
        aria-labelledby={renderedTabId}
        hidden={mode !== "rendered"}
        className="document-surface__rendered"
      >
        <div className="document-surface__column">
          {isEmpty ? (
            mode === "rendered" ? (
              emptyState
            ) : null
          ) : (
            <DocumentRenderBoundary
              key={`rendered:${markdown}`}
              fallback={<Notice tone="error">{copy.documentViewer.renderFailed}</Notice>}
            >
              <MarkdownDocumentView markdown={markdown} />
            </DocumentRenderBoundary>
          )}
        </div>
      </div>
      <div
        id={sourcePanelId}
        role="tabpanel"
        aria-labelledby={sourceTabId}
        hidden={mode !== "source"}
        className="document-surface__source"
      >
        {isEmpty ? (
          mode === "source" ? (
            <div className="document-surface__state">{emptyState}</div>
          ) : null
        ) : sourceMounted ? (
          <DocumentRenderBoundary
            key={`source:${markdown}`}
            fallback={
              <div className="document-surface__state">
                <Notice tone="error">{copy.documentViewer.sourceRenderFailed}</Notice>
              </div>
            }
          >
            <MarkdownSourceView markdown={markdown} />
          </DocumentRenderBoundary>
        ) : null}
      </div>
    </div>
  );
}
