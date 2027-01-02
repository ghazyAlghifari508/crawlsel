import { readImageDimensions } from "~/features/scrape/services/images/image-dimensions";
import { validateStoredImage } from "~/features/scrape/services/images/validate-image";
import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";
import { TemplateError } from "~/features/templates/services/errors";
import { templateDesignDataSchema } from "~/features/templates/types/design-data";
import {
  TEMPLATE_LIMITS,
  type TemplateArtifactKind,
  type TemplateType,
} from "~/features/templates/types/template";
import { assertSafeArtifactKey } from "~/lib/storage/artifact-store";

/** Accepted content types, the extension each is stored under, and the size cap. */
interface ArtifactRule {
  types: readonly TemplateType[];
  contentTypes: Readonly<Record<string, string>>;
  maxBytes: number;
}

const BOTH_TYPES: readonly TemplateType[] = ["design_md", "html"];
const RASTER = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
} as const;

export const TEMPLATE_ARTIFACT_RULES: Record<TemplateArtifactKind, ArtifactRule> = {
  design_md: { types: ["design_md"], contentTypes: { "text/markdown": "md" }, maxBytes: 1_000_000 },
  design_data: {
    types: ["design_md"],
    contentTypes: { "application/json": "json" },
    maxBytes: 2_000_000,
  },
  html_source: { types: ["html"], contentTypes: { "text/html": "html" }, maxBytes: 5_000_000 },
  html_preview: {
    types: ["html"],
    contentTypes: { "text/html": "html" },
    maxBytes: SCRAPE_ARTIFACT_LIMITS.preview_html,
  },
  html_package: {
    types: ["html"],
    contentTypes: { "application/zip": "zip" },
    maxBytes: 25_000_000,
  },
  asset: {
    types: BOTH_TYPES,
    contentTypes: {
      ...RASTER,
      "image/gif": "gif",
      "image/svg+xml": "svg",
      "image/x-icon": "ico",
      "text/css": "css",
      "font/woff2": "woff2",
      "font/woff": "woff",
    },
    maxBytes: 10_000_000,
  },
  // Public media is raster only: it is served inline to guests.
  thumbnail: { types: BOTH_TYPES, contentTypes: RASTER, maxBytes: 2_000_000 },
  favicon: {
    types: BOTH_TYPES,
    contentTypes: { "image/png": "png", "image/x-icon": "ico", "image/webp": "webp" },
    maxBytes: 262_144,
  },
};

const BINARY_SIGNATURES: Readonly<Record<string, readonly number[]>> = {
  "font/woff2": [0x77, 0x4f, 0x46, 0x32],
  "font/woff": [0x77, 0x4f, 0x46, 0x46],
};

/** Checks an ordinary ZIP container without expanding or executing any entry. */
export function isZipArchive(body: Uint8Array): boolean {
  const data = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const localHeader = 0x04034b50;
  const centralHeader = 0x02014b50;
  const endHeader = 0x06054b50;
  if (data.length < 22 || data.readUInt32LE(0) !== localHeader) return false;
  const earliestEnd = Math.max(0, data.length - 22 - 65535);
  for (let end = data.length - 22; end >= earliestEnd; end -= 1) {
    if (
      data.readUInt32LE(end) !== endHeader ||
      end + 22 + data.readUInt16LE(end + 20) !== data.length
    )
      continue;
    const entries = data.readUInt16LE(end + 10);
    const size = data.readUInt32LE(end + 12);
    const start = data.readUInt32LE(end + 16);
    if (
      data.readUInt16LE(end + 4) !== 0 ||
      data.readUInt16LE(end + 6) !== 0 ||
      data.readUInt16LE(end + 8) !== entries ||
      entries === 0 ||
      start + size !== end
    )
      return false;
    let cursor = start;
    for (let entry = 0; entry < entries; entry += 1) {
      if (cursor + 46 > end || data.readUInt32LE(cursor) !== centralHeader) return false;
      const offset = data.readUInt32LE(cursor + 42);
      const compressedSize = data.readUInt32LE(cursor + 20);
      if (offset + 30 > start || data.readUInt32LE(offset) !== localHeader) return false;
      const contentStart =
        offset + 30 + data.readUInt16LE(offset + 26) + data.readUInt16LE(offset + 28);
      if (contentStart + compressedSize > start) return false;
      cursor +=
        46 +
        data.readUInt16LE(cursor + 28) +
        data.readUInt16LE(cursor + 30) +
        data.readUInt16LE(cursor + 32);
    }
    return cursor === end;
  }
  return false;
}

export interface TemplateArtifactUpload {
  kind: TemplateArtifactKind;
  contentType: string;
  body: Uint8Array;
  path?: string;
}

export interface ValidatedTemplateArtifact {
  contentType: string;
  extension: string;
  path: string;
  width: number | null;
  height: number | null;
}

function invalid(message: string): TemplateError {
  return new TemplateError("ARTIFACT_INVALID", message);
}

function assetPath(kind: TemplateArtifactKind, path: string): string {
  if (kind !== "asset") {
    if (path) throw invalid("Only supporting assets take a path.");
    return "";
  }
  if (path.length > TEMPLATE_LIMITS.assetPathChars) throw invalid("The asset path is too long.");
  try {
    assertSafeArtifactKey(path);
  } catch {
    throw invalid("The asset path must be a relative path of safe segments.");
  }
  return path;
}

/** UTF-8 without NUL, so the stored source can be shown and copied unchanged. */
function decodeText(body: Uint8Array): string {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
    if (!text.includes("\u0000")) return text;
  } catch {
    // Reported below.
  }
  throw invalid("The file must be UTF-8 text.");
}

function assertImage(contentType: string, body: Buffer): void {
  let verified: string;
  try {
    verified = validateStoredImage(body, contentType).mimeType;
  } catch {
    throw invalid("The image is not valid or is not safe.");
  }
  if (verified !== contentType) throw invalid("The image does not match its declared type.");
}

function assertDesignData(text: string): void {
  try {
    const parsed: unknown = JSON.parse(text);
    if (templateDesignDataSchema.safeParse(parsed).success) return;
  } catch {
    // Reported below.
  }
  throw invalid("Structured design data does not match its contract.");
}

/** Validates one upload against its kind before anything reaches storage. */
export function validateTemplateArtifact(
  templateType: TemplateType,
  upload: TemplateArtifactUpload,
): ValidatedTemplateArtifact {
  const rule = TEMPLATE_ARTIFACT_RULES[upload.kind];
  if (!rule.types.includes(templateType)) {
    throw invalid("This artifact does not belong to this template type.");
  }
  const contentType = (upload.contentType.split(";")[0] ?? "").trim().toLowerCase();
  const extension = Object.hasOwn(rule.contentTypes, contentType)
    ? rule.contentTypes[contentType]
    : undefined;
  if (!extension) throw invalid("This content type is not accepted for the artifact.");
  if (upload.body.byteLength === 0) throw invalid("The file is empty.");
  if (upload.body.byteLength > rule.maxBytes) {
    throw new TemplateError("ARTIFACT_TOO_LARGE", "The file exceeds its size limit.");
  }
  const path = assetPath(upload.kind, upload.path ?? "");

  let width: number | null = null;
  let height: number | null = null;
  const signature = BINARY_SIGNATURES[contentType];
  if (contentType.startsWith("image/")) {
    const body = Buffer.from(upload.body);
    assertImage(contentType, body);
    const dimensions = readImageDimensions(body, contentType);
    width = dimensions?.width ?? null;
    height = dimensions?.height ?? null;
  } else if (contentType === "application/zip") {
    if (!isZipArchive(upload.body)) throw invalid("The ZIP archive is invalid.");
  } else if (signature) {
    if (!signature.every((byte, index) => upload.body[index] === byte)) {
      throw invalid("The file does not match its declared type.");
    }
  } else {
    const text = decodeText(upload.body);
    if (upload.kind === "design_data") assertDesignData(text);
  }

  return { contentType, extension, path, width, height };
}
