import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { AdminTemplateEditorData } from "~/features/templates/services/admin-workspace";
import type { PublicationIssue } from "~/features/templates/services/errors";
import type { TemplateType } from "~/features/templates/types/template";
import {
  apiChangeTemplateStatus,
  apiCreateTemplateDraft,
  apiFetchAdminTemplate,
  apiRemoveTemplateArtifact,
  apiReprocessDesign,
  apiSelectHtmlEntry,
  apiUpdateTemplate,
  apiUploadTemplateArtifact,
  TemplateAdminApiError,
} from "./admin-template-api";
import { inferUploadContentType, slugifyTemplateName } from "./admin-template-utils";
import {
  areFormsEqual,
  emptyTemplateForm,
  type TemplateEditorFormState,
  templateToFormState,
  toDraftPayload,
  toUpdatePayload,
  validateEditorForm,
} from "./template-editor-form";

export type UploadSlotKind = "design_md" | "html_source" | "html_package" | "thumbnail" | "favicon";

interface PendingFiles {
  primary?: File;
  thumbnail?: File;
  favicon?: File;
}

export function useTemplateEditor({
  mode,
  type,
  initialData,
}: {
  mode: "create" | "edit";
  type: TemplateType;
  initialData?: AdminTemplateEditorData;
}) {
  const navigate = useNavigate();
  const [data, setData] = useState<AdminTemplateEditorData | null>(initialData ?? null);
  const [form, setForm] = useState<TemplateEditorFormState>(() =>
    initialData ? templateToFormState(initialData.template) : emptyTemplateForm(),
  );
  const [savedSnapshot, setSavedSnapshot] = useState<TemplateEditorFormState>(() =>
    initialData ? templateToFormState(initialData.template) : emptyTemplateForm(),
  );
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [pendingFiles, setPendingFiles] = useState<PendingFiles>({});
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof TemplateEditorFormState, string>>
  >({});
  const [notice, setNotice] = useState<{
    tone: "info" | "error";
    title: string;
    detail?: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyKind, setBusyKind] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"publish" | "unpublish" | "delete" | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogIssues, setDialogIssues] = useState<PublicationIssue[]>([]);
  const allowNavRef = useRef(false);
  const busyRef = useRef(false);

  const template = data?.template ?? null;
  const isPublished = template?.status === "published";
  const dirty =
    !areFormsEqual(form, savedSnapshot) ||
    Boolean(pendingFiles.primary || pendingFiles.thumbnail || pendingFiles.favicon);

  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !allowNavRef.current,
    enableBeforeUnload: () => dirty && !allowNavRef.current,
    withResolver: true,
  });

  useEffect(() => {
    if (!initialData) return;
    setData(initialData);
    const snap = templateToFormState(initialData.template);
    setForm(snap);
    setSavedSnapshot(snap);
  }, [initialData]);

  function updateField<K extends keyof TemplateEditorFormState>(
    key: K,
    value: TemplateEditorFormState[K],
  ) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "name" && !slugTouched && typeof value === "string") {
        next.slug = slugifyTemplateName(value);
      }
      return next;
    });
    if (key === "slug") setSlugTouched(true);
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function refreshTemplate(templateId: string) {
    const fresh = await apiFetchAdminTemplate(templateId);
    setData(fresh);
    setSavedSnapshot(templateToFormState(fresh.template));
    return fresh;
  }

  async function uploadToServer(templateId: string, file: File, kind: UploadSlotKind) {
    await apiUploadTemplateArtifact(templateId, {
      kind,
      body: file,
      contentType: inferUploadContentType(file, kind),
    });
  }

  async function saveDraft() {
    if (busyRef.current || isPublished) return;
    const errors = validateEditorForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setNotice({ tone: "error", title: "Please fix the highlighted fields before saving." });
      return;
    }

    busyRef.current = true;
    setSaving(true);
    setNotice(null);
    try {
      if (!template) {
        const created = await apiCreateTemplateDraft(toDraftPayload(type, form));
        const uploadErrors: string[] = [];
        const queued: Array<{ kind: UploadSlotKind; file: File }> = [];
        if (pendingFiles.primary) {
          const isZip = type === "html" && pendingFiles.primary.name.toLowerCase().endsWith(".zip");
          queued.push({
            kind: type === "design_md" ? "design_md" : isZip ? "html_package" : "html_source",
            file: pendingFiles.primary,
          });
        }
        if (pendingFiles.thumbnail)
          queued.push({ kind: "thumbnail", file: pendingFiles.thumbnail });
        if (pendingFiles.favicon) queued.push({ kind: "favicon", file: pendingFiles.favicon });

        for (const item of queued) {
          try {
            await uploadToServer(created.id, item.file, item.kind);
          } catch (error) {
            uploadErrors.push(error instanceof Error ? error.message : `${item.file.name} failed.`);
          }
        }
        setPendingFiles({});
        allowNavRef.current = true;
        if (uploadErrors.length > 0) {
          setNotice({
            tone: "error",
            title: "Draft saved, but some uploads failed.",
            detail: uploadErrors.join(" "),
          });
        }
        await navigate({
          to: "/admin/templates/$templateId/edit",
          params: { templateId: created.id },
        });
        allowNavRef.current = false;
        return;
      }

      await apiUpdateTemplate(template.id, toUpdatePayload(template, form));
      const fresh = await refreshTemplate(template.id);
      setForm(templateToFormState(fresh.template));
      setNotice({ tone: "info", title: "Draft saved." });
    } catch (error) {
      if (error instanceof TemplateAdminApiError && error.code === "SLUG_TAKEN") {
        setFieldErrors((current) => ({ ...current, slug: error.message }));
      }
      setNotice({
        tone: "error",
        title: error instanceof Error ? error.message : "Could not save draft.",
      });
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }

  async function uploadArtifact(kind: UploadSlotKind, file: File) {
    if (!template) {
      setPendingFiles((current) => ({
        ...current,
        ...(kind === "thumbnail"
          ? { thumbnail: file }
          : kind === "favicon"
            ? { favicon: file }
            : { primary: file }),
      }));
      return;
    }
    if (busyRef.current || isPublished) return;
    busyRef.current = true;
    setBusyKind(kind);
    setNotice(null);
    try {
      await uploadToServer(template.id, file, kind);
      await refreshTemplate(template.id);
      const titles: Record<UploadSlotKind, string> = {
        design_md: "DESIGN.md uploaded and design documentation prepared.",
        html_package: "Archive validated and preview prepared.",
        html_source: "HTML validated and preview prepared.",
        thumbnail: "Screenshot uploaded.",
        favicon: "Favicon uploaded.",
      };
      setNotice({ tone: "info", title: titles[kind] });
    } catch (error) {
      setNotice({
        tone: "error",
        title: error instanceof Error ? error.message : "Upload failed.",
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  }

  async function removeArtifact(kind: UploadSlotKind) {
    if (!template) {
      setPendingFiles((current) => ({
        ...current,
        ...(kind === "thumbnail"
          ? { thumbnail: undefined }
          : kind === "favicon"
            ? { favicon: undefined }
            : { primary: undefined }),
      }));
      return;
    }
    if (busyRef.current || isPublished) return;
    busyRef.current = true;
    setBusyKind(kind);
    setNotice(null);
    try {
      await apiRemoveTemplateArtifact(template.id, {
        kind,
        expectedUpdatedAt: new Date(template.updatedAt).toISOString(),
      });
      await refreshTemplate(template.id);
      setNotice({ tone: "info", title: "Resource removed from draft." });
    } catch (error) {
      setNotice({
        tone: "error",
        title: error instanceof Error ? error.message : "Could not remove resource.",
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  }

  async function reprocessDesign() {
    if (!template || busyRef.current || isPublished) return;
    busyRef.current = true;
    setBusyKind("reprocess");
    setNotice(null);
    try {
      await apiReprocessDesign(template.id);
      await refreshTemplate(template.id);
      setNotice({ tone: "info", title: "DESIGN.md reprocessed." });
    } catch (error) {
      setNotice({
        tone: "error",
        title: error instanceof Error ? error.message : "Could not reprocess document.",
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  }

  async function selectHtmlEntry(entryPath: string) {
    if (!template || busyRef.current || isPublished) return;
    busyRef.current = true;
    setBusyKind("html_entry");
    setNotice(null);
    try {
      await apiSelectHtmlEntry(template.id, entryPath, new Date(template.updatedAt).toISOString());
      await refreshTemplate(template.id);
      setNotice({ tone: "info", title: `Entry document changed to ${entryPath}.` });
    } catch (error) {
      setNotice({
        tone: "error",
        title: error instanceof Error ? error.message : "Could not switch entry document.",
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  }

  async function confirmLifecycle() {
    if (!template || !dialog || busyRef.current) return;
    busyRef.current = true;
    setDialogBusy(true);
    setDialogError(null);
    setDialogIssues([]);
    try {
      await apiChangeTemplateStatus(template.id, {
        action: dialog,
        expectedUpdatedAt: new Date(template.updatedAt).toISOString(),
      });
      if (dialog === "delete") {
        allowNavRef.current = true;
        setDialog(null);
        await navigate({ to: "/admin/templates", search: {} });
        return;
      }
      const past = dialog === "publish" ? "published" : "unpublished";
      await refreshTemplate(template.id);
      setDialog(null);
      setNotice({ tone: "info", title: `Template ${past}.` });
    } catch (error) {
      if (error instanceof TemplateAdminApiError) {
        setDialogError(error.message);
        setDialogIssues(error.issues);
      } else {
        setDialogError("The action could not be completed.");
      }
    } finally {
      busyRef.current = false;
      setDialogBusy(false);
    }
  }

  return {
    data,
    template,
    form,
    isPublished,
    dirty,
    pendingFiles,
    fieldErrors,
    notice,
    saving,
    busyKind,
    dialog,
    dialogBusy,
    dialogError,
    dialogIssues,
    blocker,
    updateField,
    saveDraft,
    uploadArtifact,
    removeArtifact,
    reprocessDesign,
    selectHtmlEntry,
    openDialog: (next: "publish" | "unpublish" | "delete") => {
      setDialogError(null);
      setDialogIssues([]);
      setDialog(next);
    },
    closeDialog: () => {
      if (!dialogBusy) setDialog(null);
    },
    confirmLifecycle,
  };
}
