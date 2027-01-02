import { CheckCircle2, Code2, FileArchive, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { AdminDialog } from "~/features/admin/components/admin-page";
import type { HtmlArchiveSummary } from "~/features/templates/services/html-archive";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import { formatByteSize } from "./admin-template-utils";
import { TemplateArchiveFilesDialog } from "./template-archive-files-dialog";
import { TemplateHtmlInlinePreview } from "./template-html-inline-preview";
import { TemplateUploadDropzone } from "./template-upload-dropzone";

export function TemplateHtmlResourceSection({
  templateId,
  slug,
  sourceArtifact,
  previewArtifact,
  packageArtifact,
  archiveInfo,
  pendingFile,
  disabled,
  busyKind,
  onUploadHtml,
  onRemove,
  onSelectEntry,
}: {
  templateId: string | null;
  slug: string | null;
  sourceArtifact: AdminTemplateArtifact | null;
  previewArtifact: AdminTemplateArtifact | null;
  packageArtifact: AdminTemplateArtifact | null;
  archiveInfo: HtmlArchiveSummary | null;
  pendingFile: File | null;
  disabled: boolean;
  busyKind: string | null;
  onUploadHtml: (file: File) => void;
  onRemove: (kind: "html_source" | "html_package") => void;
  onSelectEntry: (entryPath: string) => void;
}) {
  const replaceRef = useRef<HTMLInputElement>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [rawHtml, setRawHtml] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const [loadingRaw, setLoadingRaw] = useState(false);

  const isBusy =
    busyKind === "html_source" || busyKind === "html_package" || busyKind === "html_entry";
  const isZipPending = Boolean(pendingFile?.name.toLowerCase().endsWith(".zip"));

  async function openHtmlViewer() {
    setViewerOpen(true);
    setRawError(null);
    if (pendingFile && !isZipPending) {
      setRawHtml(await pendingFile.text());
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
      setRawHtml(await response.text());
    } catch {
      setRawError("Could not load the HTML source.");
    } finally {
      setLoadingRaw(false);
    }
  }

  return (
    <>
      <div className="field-group">
        <span className="field-label">HTML template</span>
        <input
          ref={replaceRef}
          type="file"
          accept=".html,.htm,.zip,text/html,application/zip"
          disabled={disabled}
          className="visually-hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) onUploadHtml(file);
            event.currentTarget.value = "";
          }}
        />
        {isBusy ? (
          <div className="admin-tpl-resource-card" role="status">
            <p className="admin-tpl-resource-card__state">
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              {busyKind === "html_package"
                ? "Validating archive and preparing preview…"
                : busyKind === "html_entry"
                  ? "Updating entry document and preview…"
                  : "Validating HTML and preparing preview…"}
            </p>
          </div>
        ) : pendingFile ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-resource-card__head">
              {isZipPending ? (
                <FileArchive
                  size={16}
                  strokeWidth={1.75}
                  className="admin-tpl-resource-card__icon"
                  aria-hidden="true"
                />
              ) : (
                <Code2
                  size={16}
                  strokeWidth={1.75}
                  className="admin-tpl-resource-card__icon"
                  aria-hidden="true"
                />
              )}
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">{pendingFile.name}</span>
                <span className="admin-tpl-resource-card__meta">
                  {formatByteSize(pendingFile.size)} · Pending upload (saves with draft)
                </span>
              </div>
            </div>
            <div className="admin-tpl-resource-card__actions">
              {!isZipPending ? (
                <button
                  type="button"
                  className="button-ghost button--small"
                  onClick={() => void openHtmlViewer()}
                >
                  View
                </button>
              ) : null}
              <button
                type="button"
                className="button-secondary button--small"
                onClick={() => replaceRef.current?.click()}
              >
                Replace
              </button>
              <button
                type="button"
                className="button-ghost button--small"
                onClick={() => onRemove(isZipPending ? "html_package" : "html_source")}
              >
                Remove
              </button>
            </div>
          </div>
        ) : packageArtifact ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-resource-card__head">
              <FileArchive
                size={16}
                strokeWidth={1.75}
                className="admin-tpl-resource-card__icon"
                aria-hidden="true"
              />
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">
                  {slug ? `${slug}.zip` : "template.zip"}
                </span>
                <span className="admin-tpl-resource-card__meta">
                  {formatByteSize(packageArtifact.byteLength)}
                  {archiveInfo
                    ? ` · ${archiveInfo.totalFiles} ${archiveInfo.totalFiles === 1 ? "file" : "files"} (${formatByteSize(archiveInfo.totalUncompressedBytes)} extracted)`
                    : ""}
                </span>
              </div>
            </div>
            {archiveInfo && archiveInfo.entryCandidates.length > 0 ? (
              <div className="field-group">
                <label htmlFor="tpl-html-entry-select" className="field-label">
                  Entry document
                </label>
                <select
                  id="tpl-html-entry-select"
                  className="field"
                  disabled={disabled || archiveInfo.entryCandidates.length < 2}
                  value={archiveInfo.activeEntry ?? archiveInfo.entryCandidates[0] ?? ""}
                  onChange={(event) => onSelectEntry(event.currentTarget.value)}
                >
                  {archiveInfo.entryCandidates.map((entry) => (
                    <option key={entry} value={entry}>
                      {entry}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="admin-tpl-resource-card__actions">
              {archiveInfo ? (
                <button
                  type="button"
                  className="button-ghost button--small"
                  onClick={() => setFilesOpen(true)}
                >
                  View files
                </button>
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
                  <button
                    type="button"
                    className="button-ghost button--small"
                    onClick={() => onRemove("html_package")}
                  >
                    Remove
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ) : sourceArtifact ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-resource-card__head">
              <Code2
                size={16}
                strokeWidth={1.75}
                className="admin-tpl-resource-card__icon"
                aria-hidden="true"
              />
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">
                  {slug ? `${slug}.html` : "template.html"}
                </span>
                <span className="admin-tpl-resource-card__meta">
                  {formatByteSize(sourceArtifact.byteLength)} · Version {sourceArtifact.version}
                </span>
              </div>
            </div>
            {previewArtifact ? (
              <p className="admin-tpl-resource-card__state">
                <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>Resource validated</span>
              </p>
            ) : null}
            <div className="admin-tpl-resource-card__actions">
              <button
                type="button"
                className="button-ghost button--small"
                onClick={() => void openHtmlViewer()}
              >
                View
              </button>
              {!disabled ? (
                <>
                  <button
                    type="button"
                    className="button-secondary button--small"
                    onClick={() => replaceRef.current?.click()}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    className="button-ghost button--small"
                    onClick={() => onRemove("html_source")}
                  >
                    Remove
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ) : (
          <TemplateUploadDropzone
            label="Drop HTML or supported ZIP archive"
            hint="Self-contained .html (max 5 MB) or single-disk .zip (max 25 MB, HTML/CSS/image/font assets only)"
            accept=".html,.htm,.zip,text/html,application/zip"
            disabled={disabled}
            onSelectFile={onUploadHtml}
          />
        )}
      </div>

      {previewArtifact ? (
        <TemplateHtmlInlinePreview
          templateId={templateId}
          slug={slug}
          previewArtifact={previewArtifact}
        />
      ) : null}

      <AdminDialog
        open={viewerOpen}
        wide
        title={pendingFile?.name ?? (slug ? `${slug}.html` : "Original HTML source")}
        description="Read-only original HTML source bytes."
        onClose={() => setViewerOpen(false)}
        footer={
          <button type="button" className="button-secondary" onClick={() => setViewerOpen(false)}>
            Close
          </button>
        }
      >
        {loadingRaw ? (
          <p className="admin-tpl-dialog-text" role="status">
            Loading HTML source…
          </p>
        ) : rawError ? (
          <p className="field-error" role="alert">
            {rawError}
          </p>
        ) : (
          <pre className="admin-tpl-raw-viewer">{rawHtml ?? ""}</pre>
        )}
      </AdminDialog>

      <TemplateArchiveFilesDialog
        open={filesOpen}
        archiveInfo={archiveInfo}
        onClose={() => setFilesOpen(false)}
      />
    </>
  );
}
