import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AdminDialog, AdminPage } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { AdminTemplateEditorData } from "~/features/templates/services/admin-workspace";
import type { TemplateType } from "~/features/templates/types/template";
import { TemplateDesignResourceSection } from "./template-design-resource-section";
import { TemplateGeneralSection } from "./template-general-section";
import { TemplateHtmlResourceSection } from "./template-html-resource-section";
import { TemplateLicensingSection } from "./template-licensing-section";
import {
  DeleteTemplateDialog,
  PublishTemplateDialog,
  UnpublishTemplateDialog,
} from "./template-lifecycle-dialogs";
import { TemplateMediaSection } from "./template-media-section";
import { TemplatePublicationPanel } from "./template-publication-panel";
import { useTemplateEditor } from "./use-template-editor";

export function TemplateEditor({
  mode,
  type,
  initialData,
}: {
  mode: "create" | "edit";
  type: TemplateType;
  initialData?: AdminTemplateEditorData;
}) {
  const editor = useTemplateEditor({ mode, type, initialData });
  const { template, data, isPublished, dirty, saving, busyKind } = editor;
  const findArtifact = (kind: string) =>
    template?.artifacts.find((artifact) => artifact.kind === kind) ?? null;

  const pageTitle = template
    ? template.name
    : type === "design_md"
      ? "New DESIGN.md template"
      : "New HTML template";
  const canPublish =
    Boolean(template) && !isPublished && !dirty && (data?.publicationIssues.length ?? 1) === 0;

  return (
    <AdminPage>
      <div className="admin-tpl-editor-bar">
        <div className="admin-tpl-editor-bar__title-group">
          <Link to="/admin/templates" className="admin-back-link">
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Templates
          </Link>
          <h1 className="admin-page-header__title">{pageTitle}</h1>
        </div>

        <div className="admin-tpl-editor-bar__actions">
          {!isPublished ? (
            <button
              type="button"
              className="button-secondary"
              disabled={saving || Boolean(busyKind)}
              onClick={() => void editor.saveDraft()}
            >
              {saving ? "Saving…" : "Save draft"}
            </button>
          ) : null}
          {template ? (
            <Link
              to="/admin/templates/$templateId/preview"
              params={{ templateId: template.id }}
              className="button-secondary"
            >
              Preview
            </Link>
          ) : null}
          {!isPublished ? (
            <button
              type="button"
              className="button-primary"
              disabled={!canPublish || saving || Boolean(busyKind)}
              title={
                !template
                  ? "Save the draft before publishing."
                  : dirty
                    ? "Save your changes before publishing."
                    : !canPublish
                      ? "Resolve remaining publication requirements first."
                      : undefined
              }
              onClick={() => editor.openDialog("publish")}
            >
              {canPublish ? "Publish" : "Publish — unavailable"}
            </button>
          ) : null}
        </div>
      </div>

      {editor.notice ? (
        <Notice tone={editor.notice.tone} title={editor.notice.title}>
          {editor.notice.detail}
        </Notice>
      ) : null}

      {template?.sourceScrapeId && template.status === "draft" ? (
        <Notice tone="info">
          Created from an authorized extraction. Review the imported resources, metadata, and
          licensing rights before publishing.
        </Notice>
      ) : null}

      <div className="admin-tpl-editor-grid">
        <div className="admin-tpl-editor-main">
          <TemplateGeneralSection
            form={editor.form}
            disabled={isPublished}
            slugLocked={isPublished || (template !== null && template.status !== "draft")}
            showSlugHelper={Boolean(template && template.status !== "draft")}
            fieldErrors={editor.fieldErrors}
            onChange={editor.updateField}
          />

          <section className="admin-tpl-form-section" aria-labelledby="tpl-resources-heading">
            <h2 id="tpl-resources-heading" className="admin-tpl-form-section__title">
              Resources
            </h2>

            {type === "design_md" ? (
              <TemplateDesignResourceSection
                templateId={template?.id ?? null}
                slug={template?.slug ?? null}
                sourceArtifact={findArtifact("design_md")}
                pendingFile={editor.pendingFiles.primary ?? null}
                designReview={data?.designReview ?? null}
                disabled={isPublished}
                busyKind={busyKind}
                onUpload={(file) => void editor.uploadArtifact("design_md", file)}
                onRemove={() => void editor.removeArtifact("design_md")}
                onReprocess={() => void editor.reprocessDesign()}
              />
            ) : (
              <TemplateHtmlResourceSection
                templateId={template?.id ?? null}
                slug={template?.slug ?? null}
                sourceArtifact={findArtifact("html_source")}
                previewArtifact={findArtifact("html_preview")}
                packageArtifact={findArtifact("html_package")}
                archiveInfo={data?.archiveInfo ?? null}
                pendingFile={editor.pendingFiles.primary ?? null}
                disabled={isPublished}
                busyKind={busyKind}
                onUploadHtml={(file) => {
                  const isZip = file.name.toLowerCase().endsWith(".zip");
                  void editor.uploadArtifact(isZip ? "html_package" : "html_source", file);
                }}
                onRemove={(kind) => void editor.removeArtifact(kind)}
                onSelectEntry={(entryPath) => void editor.selectHtmlEntry(entryPath)}
              />
            )}

            <TemplateMediaSection
              slug={template?.slug ?? null}
              thumbnail={findArtifact("thumbnail")}
              favicon={findArtifact("favicon")}
              pendingThumbnail={editor.pendingFiles.thumbnail ?? null}
              pendingFavicon={editor.pendingFiles.favicon ?? null}
              thumbnailAlt={editor.form.thumbnailAlt}
              disabled={isPublished}
              busyKind={busyKind}
              onUpload={(kind, file) => void editor.uploadArtifact(kind, file)}
              onRemove={(kind) => void editor.removeArtifact(kind)}
              onAltChange={(alt) => editor.updateField("thumbnailAlt", alt)}
            />
          </section>

          <TemplateLicensingSection
            form={editor.form}
            disabled={isPublished}
            fieldErrors={editor.fieldErrors}
            onChange={editor.updateField}
          />
        </div>

        <TemplatePublicationPanel
          type={type}
          template={template}
          issues={data?.publicationIssues ?? []}
          dirty={dirty}
          busy={saving || Boolean(busyKind) || editor.dialogBusy}
          onUnpublish={() => editor.openDialog("unpublish")}
          onDelete={() => editor.openDialog("delete")}
        />
      </div>

      <PublishTemplateDialog
        open={editor.dialog === "publish"}
        templateName={template?.name ?? editor.form.name}
        busy={editor.dialogBusy}
        error={editor.dialogError}
        issues={editor.dialogIssues}
        onClose={editor.closeDialog}
        onConfirm={() => void editor.confirmLifecycle()}
      />
      <UnpublishTemplateDialog
        open={editor.dialog === "unpublish"}
        templateName={template?.name ?? ""}
        busy={editor.dialogBusy}
        error={editor.dialogError}
        onClose={editor.closeDialog}
        onConfirm={() => void editor.confirmLifecycle()}
      />
      <DeleteTemplateDialog
        open={editor.dialog === "delete"}
        templateName={template?.name ?? ""}
        busy={editor.dialogBusy}
        error={editor.dialogError}
        onClose={editor.closeDialog}
        onConfirm={() => void editor.confirmLifecycle()}
      />
      <AdminDialog
        open={editor.blocker.status === "blocked"}
        title="Unsaved changes"
        description="You have unsaved changes. Leave this editor without saving?"
        onClose={() => editor.blocker.reset?.()}
        footer={
          <>
            <button
              type="button"
              className="button-secondary"
              onClick={() => editor.blocker.reset?.()}
            >
              Stay
            </button>
            <button
              type="button"
              className="button-destructive"
              onClick={() => editor.blocker.proceed?.()}
            >
              Discard changes
            </button>
          </>
        }
      >
        <p className="admin-tpl-dialog-text">
          Any unpersisted field changes or pending uploads will be lost.
        </p>
      </AdminDialog>
    </AdminPage>
  );
}
