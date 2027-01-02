import { createHash } from "node:crypto";
import { validateTemplateArtifact } from "~/features/templates/services/artifact-rules";
import { TemplateError } from "~/features/templates/services/errors";
import { assertSafeArtifactKey } from "~/lib/storage/artifact-store";
import {
  decompressRecord,
  HTML_ARCHIVE_LIMITS,
  readCentralRecords,
  rejectArchive,
} from "./html-archive-zip";

export { HTML_ARCHIVE_LIMITS };

const utf8Fatal = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export interface HtmlArchiveEntry {
  /** Normalized relative archive path (with a single common wrapper folder stripped). */
  path: string;
  kind: "html" | "asset";
  contentType: string;
  byteLength: number;
  sha256: string;
  body: Uint8Array;
}

export interface HtmlArchiveFileInfo {
  path: string;
  kind: "html" | "asset";
  contentType: string;
  byteLength: number;
}

export interface HtmlArchiveSummary {
  entryCandidates: string[];
  activeEntry: string | null;
  files: HtmlArchiveFileInfo[];
  totalFiles: number;
  totalUncompressedBytes: number;
}

export interface InspectedHtmlArchive {
  entries: HtmlArchiveEntry[];
  entryCandidates: string[];
  totalUncompressedBytes: number;
}

function commonWrapperPrefix(paths: readonly string[]): string {
  if (paths.length === 0) return "";
  const firstSlash = paths[0]?.indexOf("/") ?? -1;
  if (firstSlash <= 0) return "";
  const prefix = `${paths[0]?.slice(0, firstSlash)}/`;
  return paths.every((p) => p.startsWith(prefix)) ? prefix : "";
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function sortEntryCandidates(paths: string[]): string[] {
  return [...paths].sort((a, b) => {
    const aRoot = a.toLowerCase() === "index.html" || a.toLowerCase() === "index.htm" ? 0 : 1;
    const bRoot = b.toLowerCase() === "index.html" || b.toLowerCase() === "index.htm" ? 0 : 1;
    if (aRoot !== bRoot) return aRoot - bRoot;
    return a.localeCompare(b);
  });
}

/**
 * Inspects and validates an untrusted ZIP archive purely in memory (zero disk
 * extraction) using Node's bounded `inflateRawSync` and CRC-32 verification.
 */
export function inspectHtmlArchive(body: Uint8Array): InspectedHtmlArchive {
  if (body.byteLength === 0) rejectArchive("The ZIP archive is empty.");
  if (body.byteLength > HTML_ARCHIVE_LIMITS.maxArchiveBytes) {
    throw new TemplateError("ARTIFACT_TOO_LARGE", "The ZIP archive exceeds the 25 MB limit.");
  }
  const data = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const { records, totalSize } = readCentralRecords(data);
  if (records.length > HTML_ARCHIVE_LIMITS.maxFiles) {
    rejectArchive(`The archive exceeds the limit of ${HTML_ARCHIVE_LIMITS.maxFiles} files.`);
  }

  const wrapper = commonWrapperPrefix(records.map((r) => r.normalizedPath));
  const strippedSet = new Set<string>();
  const entries: HtmlArchiveEntry[] = [];
  let htmlCount = 0;
  let assetCount = 0;

  for (const record of records) {
    const relativePath = wrapper
      ? record.normalizedPath.slice(wrapper.length)
      : record.normalizedPath;
    try {
      assertSafeArtifactKey(relativePath);
    } catch {
      rejectArchive(`Unsafe filename in archive: ${relativePath}`);
    }
    const lower = relativePath.toLowerCase();
    if (strippedSet.has(lower)) rejectArchive(`Duplicate archive path: ${relativePath}`);
    strippedSet.add(lower);

    const fileBytes = decompressRecord(data, record);
    if (record.spec.kind === "html") {
      htmlCount += 1;
      if (htmlCount > HTML_ARCHIVE_LIMITS.maxHtmlEntries) {
        rejectArchive(`The archive exceeds ${HTML_ARCHIVE_LIMITS.maxHtmlEntries} HTML documents.`);
      }
      let htmlText: string;
      try {
        htmlText = utf8Fatal.decode(fileBytes);
      } catch {
        rejectArchive(`HTML entry must be valid UTF-8: ${relativePath}`);
      }
      if (htmlText.includes("\u0000") || !/<(?:!doctype\s+html|html\b|body\b)/i.test(htmlText)) {
        rejectArchive(`HTML entry is not a complete document: ${relativePath}`);
      }
      entries.push({
        path: relativePath,
        kind: "html",
        contentType: "text/html",
        byteLength: fileBytes.byteLength,
        sha256: sha256Hex(fileBytes),
        body: fileBytes,
      });
    } else {
      assetCount += 1;
      if (assetCount > HTML_ARCHIVE_LIMITS.maxAssets) {
        rejectArchive(`The archive exceeds ${HTML_ARCHIVE_LIMITS.maxAssets} supporting assets.`);
      }
      const validated = validateTemplateArtifact("html", {
        kind: "asset",
        contentType: record.spec.mime,
        body: fileBytes,
        path: relativePath,
      });
      entries.push({
        path: validated.path,
        kind: "asset",
        contentType: validated.contentType,
        byteLength: fileBytes.byteLength,
        sha256: sha256Hex(fileBytes),
        body: fileBytes,
      });
    }
  }

  const entryCandidates = sortEntryCandidates(
    entries.filter((e) => e.kind === "html").map((e) => e.path),
  );
  if (entryCandidates.length === 0) {
    rejectArchive("The ZIP archive must contain at least one HTML document.");
  }

  return { entries, entryCandidates, totalUncompressedBytes: totalSize };
}

export function buildHtmlArchiveSummary(
  body: Uint8Array,
  activeHtmlSha256: string | null,
): HtmlArchiveSummary {
  const inspected = inspectHtmlArchive(body);
  const active =
    activeHtmlSha256 === null
      ? null
      : (inspected.entries.find((e) => e.kind === "html" && e.sha256 === activeHtmlSha256)?.path ??
        null);
  return {
    entryCandidates: inspected.entryCandidates,
    activeEntry: active,
    files: inspected.entries.map(({ path, kind, contentType, byteLength }) => ({
      path,
      kind,
      contentType,
      byteLength,
    })),
    totalFiles: inspected.entries.length,
    totalUncompressedBytes: inspected.totalUncompressedBytes,
  };
}
