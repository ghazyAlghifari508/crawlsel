import type { PublicationIssue } from "~/features/templates/services/errors";
import {
  TEMPLATE_LIMITS,
  type TemplateArtifactKind,
  type TemplateStatus,
  type TemplateType,
} from "~/features/templates/types/template";

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  draft: "Draft",
  published: "Published",
  unpublished: "Unpublished",
};

export const COMMON_SPDX_LICENSES = [
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "CC-BY-4.0",
  "CC0-1.0",
  "MPL-2.0",
  "GPL-3.0-only",
  "LicenseRef-Proprietary",
  "LicenseRef-Custom-Permission",
] as const;

/** Derives a safe initial slug from a template name without exceeding schema limits. */
export function slugifyTemplateName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, TEMPLATE_LIMITS.slugChars)
    .replace(/-+$/g, "");
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, "")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, "")} MB`;
}

export function inferUploadContentType(
  file: Pick<File, "name" | "type">,
  kind: TemplateArtifactKind,
): string {
  const raw = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const lower = file.name.toLowerCase();
  if (kind === "design_md") return "text/markdown";
  if (kind === "html_source" || kind === "html_preview") return "text/html";
  if (kind === "html_package") return "application/zip";
  if (kind === "thumbnail") {
    if (["image/png", "image/jpeg", "image/webp", "image/avif"].includes(raw)) return raw;
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".avif")) return "image/avif";
    return "image/png";
  }
  if (kind === "favicon") {
    if (["image/png", "image/x-icon", "image/webp"].includes(raw)) return raw;
    if (lower.endsWith(".ico")) return "image/x-icon";
    if (lower.endsWith(".webp")) return "image/webp";
    return "image/png";
  }
  if (raw && raw !== "application/octet-stream") return raw;
  if (lower.endsWith(".css")) return "text/css";
  if (lower.endsWith(".woff2")) return "font/woff2";
  if (lower.endsWith(".woff")) return "font/woff";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return raw;
}

export interface PublicationChecklistItem {
  key: "general" | "resource" | "screenshot" | "review" | "license";
  label: string;
  complete: boolean;
  messages: string[];
}

/**
 * Maps real server-side `evaluatePublication` issues into the five checklist
 * rows shown in the editor publication panel. Never computes validity purely
 * from frontend input values.
 */
export function buildPublicationChecklist(
  type: TemplateType,
  issues: readonly PublicationIssue[],
  persisted: boolean,
): PublicationChecklistItem[] {
  const pick = (codes: readonly string[]) =>
    issues.filter((item) => codes.includes(item.code)).map((item) => item.message);

  if (!persisted) {
    return [
      {
        key: "general",
        label: "General information",
        complete: false,
        messages: ["Save draft first."],
      },
      {
        key: "resource",
        label: type === "design_md" ? "DESIGN.md resource" : "HTML resource",
        complete: false,
        messages: [],
      },
      { key: "screenshot", label: "Screenshot", complete: false, messages: [] },
      {
        key: "review",
        label: type === "design_md" ? "Design review" : "Valid preview",
        complete: false,
        messages: [],
      },
      { key: "license", label: "License information", complete: false, messages: [] },
    ];
  }

  const generalMsgs = pick(["MISSING_SHORT_DESCRIPTION", "MISSING_CATEGORY"]);
  const resourceCodes =
    type === "design_md"
      ? ["MISSING_DESIGN_MD", "MISSING_DESIGN_DATA", "ARTIFACT_UNREADABLE"]
      : [
          "MISSING_HTML_SOURCE",
          "MISSING_HTML_PREVIEW",
          "ARTIFACT_UNREADABLE",
          "HTML_PACKAGE_INVALID",
        ];
  const resourceMsgs = pick(resourceCodes);
  const screenshotMsgs = pick(["MISSING_THUMBNAIL"]);
  const reviewCodes =
    type === "design_md"
      ? [
          "DESIGN_DATA_INVALID",
          "DESIGN_DATA_UNPARSED",
          "DESIGN_DATA_STALE",
          "DESIGN_DATA_PARSE_FAILED",
          "DESIGN_DATA_CONFLICTS",
          "DESIGN_DATA_CIRCULAR_REFS",
          "DESIGN_MD_INVALID",
          "VALIDATOR_UNAVAILABLE",
          "VALIDATOR_FAILED",
        ]
      : [
          "HTML_SOURCE_INVALID",
          "HTML_PREVIEW_INVALID",
          "VALIDATOR_UNAVAILABLE",
          "VALIDATOR_FAILED",
        ];
  const reviewMsgs = [
    ...pick(reviewCodes),
    ...issues
      .filter((item) => item.code.startsWith("DESIGN_MD_") && item.code !== "DESIGN_MD_INVALID")
      .map((item) => item.message),
  ];
  const licenseMsgs = pick([
    "MISSING_LICENSE",
    "REDISTRIBUTION_NOT_PERMITTED",
    "MISSING_REDISTRIBUTION_EVIDENCE",
  ]);

  return [
    {
      key: "general",
      label: "General information",
      complete: generalMsgs.length === 0,
      messages: generalMsgs,
    },
    {
      key: "resource",
      label: type === "design_md" ? "DESIGN.md resource" : "HTML resource",
      complete: resourceMsgs.length === 0,
      messages: resourceMsgs,
    },
    {
      key: "screenshot",
      label: "Screenshot",
      complete: screenshotMsgs.length === 0,
      messages: screenshotMsgs,
    },
    {
      key: "review",
      label: type === "design_md" ? "Design review" : "Valid preview",
      complete: resourceMsgs.length === 0 && reviewMsgs.length === 0,
      messages: reviewMsgs,
    },
    {
      key: "license",
      label: "License information",
      complete: licenseMsgs.length === 0,
      messages: licenseMsgs,
    },
  ];
}
