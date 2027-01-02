import type {
  AdminTemplate,
  TemplateDraftInput,
  TemplateUpdateInput,
} from "~/features/templates/types/admin";
import {
  TEMPLATE_SLUG_PATTERN,
  type TemplateCategory,
  type TemplateRedistribution,
  type TemplateType,
} from "~/features/templates/types/template";
import { safeHttpUrl } from "~/lib/safe-url";

export interface TemplateEditorFormState {
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: TemplateCategory | "";
  tags: string[];
  originalUrl: string;
  authorName: string;
  authorUrl: string;
  licenseId: string;
  licenseNotes: string;
  redistribution: TemplateRedistribution;
  redistributionNote: string;
  thumbnailAlt: string;
}

export function emptyTemplateForm(): TemplateEditorFormState {
  return {
    name: "",
    slug: "",
    shortDescription: "",
    description: "",
    category: "",
    tags: [],
    originalUrl: "",
    authorName: "",
    authorUrl: "",
    licenseId: "",
    licenseNotes: "",
    redistribution: "unverified",
    redistributionNote: "",
    thumbnailAlt: "",
  };
}

export function templateToFormState(template: AdminTemplate): TemplateEditorFormState {
  return {
    name: template.name,
    slug: template.slug,
    shortDescription: template.shortDescription ?? "",
    description: template.description ?? "",
    category: template.category ?? "",
    tags: [...template.tags],
    originalUrl: template.originalUrl ?? "",
    authorName: template.authorName ?? "",
    authorUrl: template.authorUrl ?? "",
    licenseId: template.licenseId ?? "",
    licenseNotes: template.licenseNotes ?? "",
    redistribution: template.redistribution,
    redistributionNote: template.redistributionNote ?? "",
    thumbnailAlt: template.thumbnailAlt ?? "",
  };
}

export function areFormsEqual(a: TemplateEditorFormState, b: TemplateEditorFormState): boolean {
  return (
    a.name === b.name &&
    a.slug === b.slug &&
    a.shortDescription === b.shortDescription &&
    a.description === b.description &&
    a.category === b.category &&
    a.originalUrl === b.originalUrl &&
    a.authorName === b.authorName &&
    a.authorUrl === b.authorUrl &&
    a.licenseId === b.licenseId &&
    a.licenseNotes === b.licenseNotes &&
    a.redistribution === b.redistribution &&
    a.redistributionNote === b.redistributionNote &&
    a.thumbnailAlt === b.thumbnailAlt &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, idx) => tag === b.tags[idx])
  );
}

const LICENSE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.+\-() ]*$/;

export function validateEditorForm(
  form: TemplateEditorFormState,
): Partial<Record<keyof TemplateEditorFormState, string>> {
  const errors: Partial<Record<keyof TemplateEditorFormState, string>> = {};
  if (!form.name.trim()) errors.name = "Enter a template name.";
  if (!form.slug.trim()) {
    errors.slug = "Enter a URL slug.";
  } else if (!TEMPLATE_SLUG_PATTERN.test(form.slug.trim())) {
    errors.slug = "Use lowercase letters, numbers, and hyphens only.";
  }
  if (form.originalUrl.trim() && !safeHttpUrl(form.originalUrl.trim())) {
    errors.originalUrl = "Use a valid http:// or https:// URL.";
  }
  if (form.authorUrl.trim() && !safeHttpUrl(form.authorUrl.trim())) {
    errors.authorUrl = "Use a valid http:// or https:// URL.";
  }
  if (form.licenseId.trim() && !LICENSE_ID_PATTERN.test(form.licenseId.trim())) {
    errors.licenseId = "Enter a valid SPDX identifier or LicenseRef- name.";
  }
  return errors;
}

const nullable = (value: string) => (value.trim() ? value.trim() : null);

export function toDraftPayload(
  type: TemplateType,
  form: TemplateEditorFormState,
): TemplateDraftInput {
  return {
    type,
    name: form.name.trim(),
    slug: form.slug.trim(),
    shortDescription: nullable(form.shortDescription),
    description: nullable(form.description),
    category: form.category || null,
    tags: form.tags,
    originalUrl: nullable(form.originalUrl),
    authorName: nullable(form.authorName),
    authorUrl: nullable(form.authorUrl),
    licenseId: nullable(form.licenseId),
    licenseNotes: nullable(form.licenseNotes),
    redistribution: form.redistribution,
    redistributionNote: nullable(form.redistributionNote),
    thumbnailAlt: nullable(form.thumbnailAlt),
  };
}

export function toUpdatePayload(
  template: AdminTemplate,
  form: TemplateEditorFormState,
): TemplateUpdateInput {
  return {
    name: form.name.trim(),
    ...(template.status === "draft" ? { slug: form.slug.trim() } : {}),
    expectedUpdatedAt: new Date(template.updatedAt).toISOString(),
    shortDescription: nullable(form.shortDescription),
    description: nullable(form.description),
    category: form.category || null,
    tags: form.tags,
    originalUrl: nullable(form.originalUrl),
    authorName: nullable(form.authorName),
    authorUrl: nullable(form.authorUrl),
    licenseId: nullable(form.licenseId),
    licenseNotes: nullable(form.licenseNotes),
    redistribution: form.redistribution,
    redistributionNote: nullable(form.redistributionNote),
    thumbnailAlt: nullable(form.thumbnailAlt),
  };
}
