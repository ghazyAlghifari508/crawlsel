import { Link } from "@tanstack/react-router";
import { CheckCircle2, FileText, LoaderCircle, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import { AdminDialog } from "~/features/admin/components/admin-page";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import type { AdminDesignReviewSummary } from "~/features/templates/types/design-review";
import { formatByteSize } from "./admin-template-utils";
import { TemplateUploadDropzone } from "./template-upload-dropzone";

export function TemplateDesignResourceSection({
  templateId,
  slug,
  sourceArtifact,
  pendingFile,
  designReview,
  disabled,
  busyKind,
  onUpload,
  onRemove,
  onReprocess,
}: {
  templateId: string | null;
  slug: string | null;
  sourceArtifact: AdminTemplateArtifact | null;
  pendingFile: File | null;
  designReview: AdminDesignReviewSummary | null;
  disabled: boolean;
  busyKind: string | null;
  onUpload: (file: File) => void;
  onRemove: () => void;
  onReprocess: () => void;
}) {
  const replaceRef = useRef<HTMLInputElement>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [rawMarkdown, setRawMarkdown] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const [loadingRaw, setLoadingRaw] = useState(false);

  async function openSourceViewer() {
    setViewerOpen(true);
    setRawError(null);
    if (pendingFile) {
      setRawMarkdown(await pendingFile.text());
      return;
    }
    if (!slug || !sourceArtifact) return;
    setLoadingRaw(true);
    try {
      const response = await fetch(
        `/api/templates/${encodeURIComponent(slug)}/artifacts/${encodeURIComponent(sourceArtifact.id)}`,
        { credentials: "same-origin" },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setRawMarkdown(await response.text());
    } catch {
      setRawError("Could not load the original DESIGN.md file.");
    } finally {
      setLoadingRaw(false);
    }
  }

  const isBusy = busyKind === "design_md" || busyKind === "reprocess";
  const unresolvedConflicts =
    designReview?.conflicts.filter((c) => c.resolutionStatus !== "admin_resolved") ?? [];
  const diagnosticItems: string[] = [];
  if (designReview && sourceArtifact) {
    if (designReview.isStale) {
      diagnosticItems.push("Structured design data is out of date with the uploaded Markdown.");
    }
    if (designReview.validationState === "failed") {
      diagnosticItems.push("No usable design specifications could be extracted from this file.");
    }
    if (unresolvedConflicts.length > 0) {
      diagnosticItems.push(
        `${unresolvedConflicts.length} conflicting design ${unresolvedConflicts.length === 1 ? "definition needs" : "definitions need"} review.`,
      );
    }
    if (designReview.circularReferences.length > 0) {
      diagnosticItems.push(
        `${designReview.circularReferences.length} circular token ${designReview.circularReferences.length === 1 ? "reference was" : "references were"} detected.`,
      );
    }
    if (designReview.unresolvedReferences.length > 0) {
      diagnosticItems.push(
        `${designReview.unresolvedReferences.length} token ${designReview.unresolvedReferences.length === 1 ? "reference could" : "references could"} not be resolved.`,
      );
    }
    for (const warning of designReview.warnings.slice(0, 5)) {
      diagnosticItems.push(warning);
    }
  }

  const summaryParts: string[] = [];
  if (designReview && sourceArtifact && !designReview.isStale) {
    if (designReview.counts.colors > 0) summaryParts.push(`${designReview.counts.colors} colors`);
    if (designReview.counts.fonts > 0) summaryParts.push(`${designReview.counts.fonts} fonts`);
    if (designReview.counts.typeScale > 0) {
      summaryParts.push(`${designReview.counts.typeScale} type styles`);
    }
    if (designReview.counts.components > 0) {
      summaryParts.push(`${designReview.counts.components} components`);
    }
  }

  return (
    <>
      <div className="field-group">
        <span className="field-label">DESIGN.md</span>
        <input
          ref={replaceRef}
          type="file"
          accept=".md,.markdown,text/markdown,text/plain"
          disabled={disabled}
          className="visually-hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) onUpload(file);
            event.currentTarget.value = "";
          }}
        />
        {isBusy ? (
          <div className="admin-tpl-resource-card" role="status">
            <div className="admin-tpl-resource-card__head">
              <FileText
                size={16}
                strokeWidth={1.75}
                className="admin-tpl-resource-card__icon"
                aria-hidden="true"
              />
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">
                  {pendingFile?.name ?? (slug ? `${slug}-DESIGN.md` : "DESIGN.md")}
                </span>
              </div>
            </div>
            <p className="admin-tpl-resource-card__state">
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              Preparing design documentation…
            </p>
          </div>
        ) : pendingFile ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-resource-card__head">
              <FileText
                size={16}
                strokeWidth={1.75}
                className="admin-tpl-resource-card__icon"
                aria-hidden="true"
              />
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">{pendingFile.name}</span>
                <span className="admin-tpl-resource-card__meta">
                  {formatByteSize(pendingFile.size)} · Pending upload (saves with draft)
                </span>
              </div>
            </div>
            <div className="admin-tpl-resource-card__actions">
              <button
                type="button"
                className="button-ghost button--small"
                onClick={() => void openSourceViewer()}
              >
                View
              </button>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={() => replaceRef.current?.click()}
              >
                Replace
              </button>
              <button type="button" className="button-ghost button--small" onClick={onRemove}>
                Remove
              </button>
            </div>
          </div>
        ) : sourceArtifact ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-resource-card__head">
              <FileText
                size={16}
                strokeWidth={1.75}
                className="admin-tpl-resource-card__icon"
                aria-hidden="true"
              />
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">
                  {slug ? `${slug}-DESIGN.md` : "DESIGN.md"}
                </span>
                <span className="admin-tpl-resource-card__meta">
                  {formatByteSize(sourceArtifact.byteLength)} · Version {sourceArtifact.version}
                </span>
              </div>
            </div>

            {designReview?.validationState === "valid" ||
            designReview?.validationState === "partial" ? (
              <p className="admin-tpl-resource-card__state">
                <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Design documentation prepared
                  {summaryParts.length > 0 ? ` · ${summaryParts.join(", ")}` : ""}
                </span>
              </p>
            ) : null}

            <div className="admin-tpl-resource-card__actions">
              <button
                type="button"
                className="button-ghost button--small"
                onClick={() => void openSourceViewer()}
              >
                View
              </button>
              {templateId ? (
                <Link
                  to="/admin/templates/$templateId/review"
                  params={{ templateId }}
                  className="button-secondary button--small"
                >
                  Review design
                </Link>
              ) : null}
              {!disabled ? (
                <>
                  <button
                    type="button"
                    className="button-secondary button--small"
                    onClick={() => replaceRef.current?.click()}
                  >
                    Replace
                  </button>
                  <button type="button" className="button-ghost button--small" onClick={onRemove}>
                    Remove
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ) : (
          <TemplateUploadDropzone
            label="Drop DESIGN.md here or browse"
            hint="UTF-8 Markdown (.md) · max 1 MB · original bytes preserved"
            accept=".md,.markdown,text/markdown,text/plain"
            disabled={disabled}
            onSelectFile={onUpload}
          />
        )}
      </div>

      {sourceArtifact && diagnosticItems.length > 0 ? (
        <section className="admin-tpl-diagnostics" aria-label="Parser diagnostics">
          <p className="admin-tpl-diagnostics__title">Review required</p>
          <ul className="admin-tpl-diagnostics__list">
            {diagnosticItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="admin-tpl-resource-card__actions">
            {!disabled ? (
              <button
                type="button"
                className="button-ghost button--small"
                disabled={isBusy}
                onClick={onReprocess}
              >
                <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
                Reprocess
              </button>
            ) : null}
            {templateId ? (
              <Link
                to="/admin/templates/$templateId/review"
                params={{ templateId }}
                className="button-secondary button--small"
              >
                Review documentation
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <AdminDialog
        open={viewerOpen}
        wide
        title={pendingFile?.name ?? (slug ? `${slug}-DESIGN.md` : "Original DESIGN.md")}
        description="Read-only original Markdown bytes."
        onClose={() => setViewerOpen(false)}
        footer={
          <button type="button" className="button-secondary" onClick={() => setViewerOpen(false)}>
            Close
          </button>
        }
      >
        {loadingRaw ? (
          <p className="admin-tpl-dialog-text" role="status">
            Loading original document…
          </p>
        ) : rawError ? (
          <p className="field-error" role="alert">
            {rawError}
          </p>
        ) : (
          <pre className="admin-tpl-raw-viewer">{rawMarkdown ?? ""}</pre>
        )}
      </AdminDialog>
    </>
  );
}
