import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DownloadSimpleIcon,
  EyeIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { Tooltip, TooltipGroup } from "~/components/ui/knowns/tooltip";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { copy } from "~/config/copy";
import { copyText, downloadTextFile } from "~/features/scrape/utils/design/file-actions";
import { DesignMarkdownSource } from "./design-markdown-source";
import { DesignMarkdownView } from "./design-markdown-view";

export interface DesignMdPanelProps {
  designMd: string;
  onImplementAgent: () => void;
  className?: string;
}

type DocumentMode = "rendered" | "source";
const DOCUMENT_MODES: readonly DocumentMode[] = ["rendered", "source"];

function designFilename(): string {
  return "DESIGN.md";
}

/**
 * Unified DESIGN.md document surface with a single integrated toolbar:
 * icon-only Rendered/Source segmented toggle on the left, Copy, Download, and
 * Use with AI agent actions on the right. Copy and Download always operate on
 * the complete stored artifact.
 */
export function DesignMdPanel({ designMd, onImplementAgent, className }: DesignMdPanelProps) {
  const [mode, setMode] = useState<DocumentMode>("rendered");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderedTabRef = useRef<HTMLButtonElement>(null);
  const sourceTabRef = useRef<HTMLButtonElement>(null);
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const renderedTabId = `${instanceId}-rendered-tab`;
  const sourceTabId = `${instanceId}-source-tab`;
  const renderedPanelId = `${instanceId}-rendered-panel`;
  const sourcePanelId = `${instanceId}-source-panel`;
  const labels = copy.designResult;

  useEffect(() => () => clearTimeout(copiedTimer.current ?? undefined), []);

  function selectMode(next: DocumentMode, moveFocus = false) {
    setMode(next);
    if (!moveFocus) return;
    if (next === "rendered") renderedTabRef.current?.focus();
    else sourceTabRef.current?.focus();
  }

  function handleModeKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, DOCUMENT_MODES, mode);
    if (!next) return;
    event.preventDefault();
    selectMode(next, true);
  }

  async function handleCopy() {
    if (busy) return;
    setBusy(true);
    setErrorNotice(null);
    setStatusAnnouncement(null);
    const ok = await copyText(designMd);
    setBusy(false);
    if (!ok) {
      setCopied(false);
      setErrorNotice(labels.copyFailed);
      return;
    }
    setCopied(true);
    setStatusAnnouncement(labels.copied);
    clearTimeout(copiedTimer.current ?? undefined);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    if (busy) return;
    setBusy(true);
    setErrorNotice(null);
    setStatusAnnouncement(null);
    try {
      downloadTextFile(designFilename(), designMd, "text/markdown;charset=utf-8");
      setStatusAnnouncement(labels.downloadStarted);
    } catch {
      setErrorNotice(labels.downloadFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`design-md-surface${className ? ` ${className}` : ""}`}
      data-testid="design-md-panel"
    >
      <TooltipGroup delay={250}>
        <div className="design-md-toolbar" role="toolbar" aria-label={labels.toolbarLabel}>
          <div
            role="tablist"
            aria-label={labels.viewModeLabel}
            className="design-md-toolbar__segmented"
          >
            <Tooltip content={labels.renderedMode} side="bottom">
              <button
                ref={renderedTabRef}
                id={renderedTabId}
                type="button"
                role="tab"
                aria-selected={mode === "rendered"}
                aria-controls={renderedPanelId}
                aria-label={labels.renderedMode}
                tabIndex={mode === "rendered" ? 0 : -1}
                onClick={() => selectMode("rendered")}
                onKeyDown={handleModeKeyDown}
                className="design-md-toolbar__segment"
              >
                <EyeIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
            <Tooltip content={labels.sourceMode} side="bottom">
              <button
                ref={sourceTabRef}
                id={sourceTabId}
                type="button"
                role="tab"
                aria-selected={mode === "source"}
                aria-controls={sourcePanelId}
                aria-label={labels.sourceMode}
                tabIndex={mode === "source" ? 0 : -1}
                onClick={() => selectMode("source")}
                onKeyDown={handleModeKeyDown}
                className="design-md-toolbar__segment"
              >
                <CodeIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
          <div className="design-md-toolbar__actions">
            <Tooltip content={copied ? labels.copied : labels.copy} side="bottom">
              <button
                type="button"
                className="result-icon-button"
                onClick={() => void handleCopy()}
                disabled={busy}
                aria-label={copied ? labels.copied : labels.copy}
              >
                {copied ? (
                  <CheckIcon size={16} weight="bold" aria-hidden="true" />
                ) : (
                  <CopyIcon size={16} weight="regular" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
            <Tooltip content={labels.download} side="bottom">
              <button
                type="button"
                className="result-icon-button"
                onClick={handleDownload}
                disabled={busy}
                aria-label={labels.download}
              >
                <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </Tooltip>
            <button
              type="button"
              className="button-secondary button--small design-md-toolbar__agent"
              onClick={onImplementAgent}
            >
              <TerminalWindowIcon size={15} weight="regular" aria-hidden="true" />
              <span>{labels.implementAgent}</span>
            </button>
          </div>
        </div>
      </TooltipGroup>

      {errorNotice ? (
        <p className="design-md-surface__error" role="alert">
          {errorNotice}
        </p>
      ) : null}
      <output className="visually-hidden">{statusAnnouncement ?? ""}</output>

      <div
        id={renderedPanelId}
        role="tabpanel"
        aria-labelledby={renderedTabId}
        hidden={mode !== "rendered"}
        className="design-md-surface__rendered"
      >
        <div className="design-md-surface__column">
          <DesignMarkdownView markdown={designMd} />
        </div>
      </div>
      <div
        id={sourcePanelId}
        role="tabpanel"
        aria-labelledby={sourceTabId}
        hidden={mode !== "source"}
        className="design-md-surface__source"
      >
        <DesignMarkdownSource markdown={designMd} />
      </div>
    </div>
  );
}
