import { ArrowClockwiseIcon, CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { HtmlPreview } from "~/features/scrape/hooks/use-html-preview";
import type { PreviewReport } from "~/features/scrape/types/results";
import { Notice } from "../../shared/notice";
import { HtmlPreviewFrame } from "./html-preview-frame";

export type HtmlVisualMode = "dom" | "screenshot";

export interface HtmlPreviewPanelProps {
  domain: string;
  hasPreviewArtifact: boolean;
  preview: HtmlPreview;
  viewport: { width: number; height: number };
  /** Reconstruction outcome; absent for extractions made before it existed. */
  report?: PreviewReport;
  screenshotUrl: string | null;
  visualMode: HtmlVisualMode;
  onVisualMode: (mode: HtmlVisualMode) => void;
}

/** States what the stored preview could not reconstruct, when known. */
function fidelityNote(report: PreviewReport | undefined): string | null {
  if (!report) return null;
  if (report.source === "source-fallback") return copy.htmlResult.fallbackNote;
  if (report.omittedResources) return copy.htmlResult.omittedNote(report.omittedResources);
  return report.missingStylesheets ? copy.htmlResult.missingStylesNote : null;
}

function Screenshot({ url, domain }: { url: string; domain: string }) {
  return (
    <div className="html-preview__screenshot-scroll" data-testid="html-visual-screenshot-view">
      <img
        src={url}
        alt={`Screenshot of ${domain}`}
        className="html-preview__screenshot"
        data-testid="html-result-screenshot"
      />
    </div>
  );
}

/**
 * Visual tab content with honest availability:
 * - only renders a DOM preview when the safe preview document loaded;
 * - only renders a screenshot when its artifact exists;
 * - offers DOM/screenshot selection only when both are genuinely available.
 */
export function HtmlPreviewPanel({
  domain,
  hasPreviewArtifact,
  preview,
  viewport,
  report,
  screenshotUrl,
  visualMode,
  onVisualMode,
}: HtmlPreviewPanelProps) {
  const { state: previewState, html: previewHtml, error: previewError } = preview;
  const hasScreenshot = screenshotUrl !== null;
  const domReady = hasPreviewArtifact && previewState === "ready" && previewHtml !== null;
  const showSelector = domReady && hasScreenshot;
  const note = fidelityNote(report);

  if (hasPreviewArtifact && (previewState === "idle" || previewState === "loading")) {
    return (
      <div className="html-preview__state" role="status">
        <CircleNotchIcon size={18} weight="bold" aria-hidden="true" className="spin" />
        <span>{copy.htmlResult.preparingPreview}</span>
      </div>
    );
  }

  if (hasPreviewArtifact && previewState === "error") {
    const message = previewError ?? copy.htmlResult.previewFailureBody;
    return (
      <div className="html-preview" data-testid="html-preview-fallback">
        <Notice tone="error">
          <span className="html-preview__notice-title">
            {hasScreenshot ? copy.htmlResult.previewFailedWithScreenshot : message}
          </span>
          {hasScreenshot ? <span className="html-preview__notice-detail">{message}</span> : null}
        </Notice>
        <div className="html-preview__actions">
          <button type="button" className="button-secondary" onClick={preview.refresh}>
            <ArrowClockwiseIcon size={15} weight="bold" aria-hidden="true" />
            {copy.htmlResult.retry}
          </button>
        </div>
        {hasScreenshot && screenshotUrl ? (
          <Screenshot url={screenshotUrl} domain={domain} />
        ) : (
          <p className="html-preview__note">{copy.htmlResult.previewUnavailableBody}</p>
        )}
      </div>
    );
  }

  if (domReady && previewHtml !== null) {
    const showDom = visualMode === "dom" || !hasScreenshot;
    return (
      <div className="html-preview">
        {showSelector && screenshotUrl ? (
          <fieldset className="html-preview__modes">
            <legend className="visually-hidden">{copy.htmlResult.visualModeLabel}</legend>
            <button
              type="button"
              className="html-preview__mode"
              aria-pressed={visualMode === "dom"}
              onClick={() => onVisualMode("dom")}
            >
              {copy.htmlResult.domMode}
            </button>
            <button
              type="button"
              className="html-preview__mode"
              aria-pressed={visualMode === "screenshot"}
              onClick={() => onVisualMode("screenshot")}
            >
              {copy.htmlResult.screenshotMode}
            </button>
          </fieldset>
        ) : null}
        <div hidden={!showDom}>
          <HtmlPreviewFrame
            key={preview.revision}
            title={`Preview of ${domain}`}
            html={previewHtml}
            viewport={viewport}
          />
        </div>
        {showDom || !screenshotUrl ? null : <Screenshot url={screenshotUrl} domain={domain} />}
        <p className="html-preview__note">{copy.htmlResult.previewNote}</p>
        {note ? <p className="html-preview__note">{note}</p> : null}
      </div>
    );
  }

  if (hasScreenshot && screenshotUrl) {
    return (
      <div className="html-preview">
        <Screenshot url={screenshotUrl} domain={domain} />
        <p className="html-preview__note">{copy.htmlResult.screenshotOnlyNote}</p>
      </div>
    );
  }

  return (
    <div className="html-preview">
      <Notice tone="info">
        <span className="html-preview__notice-title">{copy.htmlResult.previewUnavailable}</span>
        <span className="html-preview__notice-detail">
          {copy.htmlResult.previewUnavailableBody}
        </span>
      </Notice>
      {previewError ? (
        <p className="html-preview__error">
          <WarningCircleIcon size={14} weight="bold" aria-hidden="true" />
          {previewError}
        </p>
      ) : null}
    </div>
  );
}
