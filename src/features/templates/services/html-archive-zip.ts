import { inflateRawSync, crc32 as zlibCrc32 } from "node:zlib";
import { TEMPLATE_ARTIFACT_RULES } from "~/features/templates/services/artifact-rules";
import { TemplateError } from "~/features/templates/services/errors";
import { TEMPLATE_LIMITS } from "~/features/templates/types/template";

export const HTML_ARCHIVE_LIMITS = {
  maxArchiveBytes: TEMPLATE_ARTIFACT_RULES.html_package.maxBytes,
  maxRawEntries: 200,
  maxFiles: TEMPLATE_LIMITS.assetsPerTemplate + 20,
  maxHtmlEntries: 20,
  maxAssets: TEMPLATE_LIMITS.assetsPerTemplate,
  maxHtmlEntryBytes: TEMPLATE_ARTIFACT_RULES.html_source.maxBytes,
  maxAssetEntryBytes: TEMPLATE_ARTIFACT_RULES.asset.maxBytes,
  maxTotalUncompressedBytes: 50_000_000,
  maxCompressionRatio: 100,
  ratioGuardThresholdBytes: 1_000_000,
} as const;

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_HEADER = 0x06054b50;
const ZIP64_END_LOCATOR = 0x07064b50;
const UNIX_FILE_TYPE_MASK = 0o170000;
const UNIX_SYMLINK = 0o120000;
const UNIX_REGULAR_FILE = 0o100000;

export const ALLOWED_EXTENSION_MIME: Readonly<
  Record<string, { kind: "html" | "asset"; mime: string }>
> = {
  ".html": { kind: "html", mime: "text/html" },
  ".htm": { kind: "html", mime: "text/html" },
  ".css": { kind: "asset", mime: "text/css" },
  ".png": { kind: "asset", mime: "image/png" },
  ".jpg": { kind: "asset", mime: "image/jpeg" },
  ".jpeg": { kind: "asset", mime: "image/jpeg" },
  ".webp": { kind: "asset", mime: "image/webp" },
  ".avif": { kind: "asset", mime: "image/avif" },
  ".gif": { kind: "asset", mime: "image/gif" },
  ".svg": { kind: "asset", mime: "image/svg+xml" },
  ".ico": { kind: "asset", mime: "image/x-icon" },
  ".woff": { kind: "asset", mime: "font/woff" },
  ".woff2": { kind: "asset", mime: "font/woff2" },
};

const utf8Fatal = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export interface RawCentralRecord {
  normalizedPath: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  spec: { kind: "html" | "asset"; mime: string };
}

export function rejectArchive(message: string): never {
  throw new TemplateError("ARTIFACT_INVALID", message);
}

function hasControlChar(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function normalizeRawEntryName(raw: string): { isDir: boolean; path: string } {
  if (!raw || hasControlChar(raw) || raw.includes("\\") || raw.startsWith("/")) {
    rejectArchive(`Unsafe archive entry path: ${raw.slice(0, 80)}`);
  }
  if (/^[A-Za-z]:/.test(raw)) rejectArchive("Archive entries cannot use absolute drive paths.");
  const isDir = raw.endsWith("/");
  const trimmed = isDir ? raw.slice(0, -1) : raw;
  if (!trimmed) rejectArchive("Archive contains an empty entry path.");
  if (trimmed.split("/").some((seg) => !seg || seg === "." || seg === "..")) {
    rejectArchive("Archive contains path traversal or empty segments.");
  }
  return { isDir, path: trimmed };
}

function findEndOffset(data: Buffer): number {
  if (data.length < 22 || data.readUInt32LE(0) !== LOCAL_HEADER) {
    rejectArchive("The ZIP archive header is invalid.");
  }
  const earliest = Math.max(0, data.length - 22 - 65_535);
  for (let end = data.length - 22; end >= earliest; end -= 1) {
    if (
      data.readUInt32LE(end) === END_HEADER &&
      end + 22 + data.readUInt16LE(end + 20) === data.length
    ) {
      if (end >= 20 && data.readUInt32LE(end - 20) === ZIP64_END_LOCATOR) {
        rejectArchive("ZIP64 archives are not supported.");
      }
      return end;
    }
  }
  return rejectArchive("The ZIP archive directory is missing or corrupted.");
}

function extensionOf(filePath: string): string {
  const dot = filePath.lastIndexOf(".");
  return dot >= 0 ? filePath.slice(dot).toLowerCase() : "";
}

export function readCentralRecords(data: Buffer): {
  records: RawCentralRecord[];
  totalSize: number;
} {
  const end = findEndOffset(data);
  const totalEntries = data.readUInt16LE(end + 10);
  const cdSize = data.readUInt32LE(end + 12);
  const cdOffset = data.readUInt32LE(end + 16);

  if (
    data.readUInt16LE(end + 4) !== 0 ||
    data.readUInt16LE(end + 6) !== 0 ||
    data.readUInt16LE(end + 8) !== totalEntries
  ) {
    rejectArchive("Multi-disk ZIP archives are not supported.");
  }
  if (totalEntries === 0 || cdOffset + cdSize !== end) {
    rejectArchive("The ZIP archive directory is empty or malformed.");
  }
  if (totalEntries > HTML_ARCHIVE_LIMITS.maxRawEntries) {
    rejectArchive(`The archive exceeds the limit of ${HTML_ARCHIVE_LIMITS.maxRawEntries} entries.`);
  }

  const records: RawCentralRecord[] = [];
  let totalUncompressed = 0;
  let cursor = cdOffset;
  const seenDirs = new Set<string>();
  const seenFilesLower = new Set<string>();

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > end || data.readUInt32LE(cursor) !== CENTRAL_HEADER) {
      rejectArchive("The ZIP archive central directory is invalid.");
    }
    const gpbf = data.readUInt16LE(cursor + 8);
    const method = data.readUInt16LE(cursor + 10);
    const crc = data.readUInt32LE(cursor + 16);
    const compressedSize = data.readUInt32LE(cursor + 20);
    const uncompressedSize = data.readUInt32LE(cursor + 24);
    const nameLen = data.readUInt16LE(cursor + 28);
    const extraLen = data.readUInt16LE(cursor + 30);
    const commentLen = data.readUInt16LE(cursor + 32);
    const externalAttrs = data.readUInt32LE(cursor + 38);
    const localOffset = data.readUInt32LE(cursor + 42);
    const recordEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (recordEnd > end) rejectArchive("A ZIP directory entry is truncated.");
    if ((gpbf & 0x01) !== 0 || (gpbf & 0x40) !== 0) {
      rejectArchive("Encrypted ZIP archives are not supported.");
    }
    const unixMode = (externalAttrs >>> 16) & UNIX_FILE_TYPE_MASK;
    if (unixMode === UNIX_SYMLINK)
      rejectArchive("Symbolic links inside ZIP archives are not allowed.");
    if (unixMode !== 0 && unixMode !== UNIX_REGULAR_FILE && unixMode !== 0o040000) {
      rejectArchive("Special filesystem entries inside ZIP archives are not allowed.");
    }

    let rawName: string;
    try {
      rawName = utf8Fatal.decode(data.subarray(cursor + 46, cursor + 46 + nameLen));
    } catch {
      rejectArchive("Archive entry names must be valid UTF-8.");
    }
    const { isDir, path: cleanPath } = normalizeRawEntryName(rawName);
    cursor = recordEnd;
    if (isDir || unixMode === 0o040000) {
      seenDirs.add(cleanPath.toLowerCase());
      continue;
    }

    const lower = cleanPath.toLowerCase();
    if (seenFilesLower.has(lower) || seenDirs.has(lower)) {
      rejectArchive(`Duplicate or conflicting archive entry: ${cleanPath}`);
    }
    seenFilesLower.add(lower);
    if (method !== 0 && method !== 8) {
      rejectArchive(`Unsupported compression method for ${cleanPath}.`);
    }
    const ext = extensionOf(cleanPath);
    const spec = Object.hasOwn(ALLOWED_EXTENSION_MIME, ext)
      ? ALLOWED_EXTENSION_MIME[ext]
      : undefined;
    if (!spec) rejectArchive(`Unsupported file type inside archive: ${cleanPath}`);

    const entryCap =
      spec.kind === "html"
        ? HTML_ARCHIVE_LIMITS.maxHtmlEntryBytes
        : HTML_ARCHIVE_LIMITS.maxAssetEntryBytes;
    if (uncompressedSize === 0) rejectArchive(`Archive entry is empty: ${cleanPath}`);
    if (uncompressedSize > entryCap)
      rejectArchive(`Archive entry exceeds its size limit: ${cleanPath}`);
    if (
      uncompressedSize > HTML_ARCHIVE_LIMITS.ratioGuardThresholdBytes &&
      (compressedSize === 0 ||
        uncompressedSize > compressedSize * HTML_ARCHIVE_LIMITS.maxCompressionRatio)
    ) {
      rejectArchive(`Archive compression ratio is unsafe for ${cleanPath}.`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > HTML_ARCHIVE_LIMITS.maxTotalUncompressedBytes) {
      rejectArchive("The uncompressed archive exceeds the 50 MB limit.");
    }
    if (localOffset + 30 > cdOffset || data.readUInt32LE(localOffset) !== LOCAL_HEADER) {
      rejectArchive("A ZIP local file header is invalid.");
    }
    const localDataStart =
      localOffset + 30 + data.readUInt16LE(localOffset + 26) + data.readUInt16LE(localOffset + 28);
    if (localDataStart + compressedSize > cdOffset) {
      rejectArchive("A ZIP file entry extends past the central directory.");
    }
    records.push({
      normalizedPath: cleanPath,
      method,
      crc32: crc,
      compressedSize,
      uncompressedSize,
      localOffset,
      spec,
    });
  }

  if (cursor !== end) rejectArchive("The ZIP central directory contains trailing data.");
  for (const record of records) {
    const parts = record.normalizedPath.toLowerCase().split("/");
    for (let i = 1; i < parts.length; i += 1) {
      if (seenFilesLower.has(parts.slice(0, i).join("/"))) {
        rejectArchive(`Archive path conflicts with a file: ${record.normalizedPath}`);
      }
    }
  }
  return { records, totalSize: totalUncompressed };
}

export function decompressRecord(data: Buffer, record: RawCentralRecord): Uint8Array {
  const dataStart =
    record.localOffset +
    30 +
    data.readUInt16LE(record.localOffset + 26) +
    data.readUInt16LE(record.localOffset + 28);
  const compressed = data.subarray(dataStart, dataStart + record.compressedSize);
  let output: Uint8Array;
  if (record.method === 0) {
    if (record.compressedSize !== record.uncompressedSize) {
      rejectArchive(`Stored entry size mismatch for ${record.normalizedPath}.`);
    }
    output = new Uint8Array(compressed);
  } else {
    try {
      output = new Uint8Array(
        inflateRawSync(compressed, { maxOutputLength: record.uncompressedSize }),
      );
    } catch {
      rejectArchive(`Failed to decompress ${record.normalizedPath} safely.`);
    }
  }
  if (output.byteLength !== record.uncompressedSize) {
    rejectArchive(`Uncompressed size mismatch for ${record.normalizedPath}.`);
  }
  if (zlibCrc32(output) >>> 0 !== record.crc32 >>> 0) {
    rejectArchive(`Checksum mismatch for ${record.normalizedPath}.`);
  }
  return output;
}
