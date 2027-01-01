import { PARSER_LIMITS, sha256Hex } from "./constants";

export type MarkdownInputErrorCode =
  | "EMPTY_DOCUMENT"
  | "DOCUMENT_TOO_LARGE"
  | "UNSUPPORTED_CONTENT_TYPE"
  | "UNSUPPORTED_ENCODING"
  | "BINARY_CONTENT"
  | "INVALID_UTF8"
  | "TOO_MANY_LINES";

export class MarkdownInputError extends Error {
  constructor(
    readonly code: MarkdownInputErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "MarkdownInputError";
  }
}

export interface ValidatedMarkdownInput {
  text: string;
  sha256: string;
  byteLength: number;
  encoding: "utf-8";
  lineCount: number;
  hadBom: boolean;
}

const ALLOWED_CONTENT_TYPES = new Set(["text/markdown", "text/x-markdown"]);

const BINARY_SIGNATURES: readonly (readonly number[])[] = [
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x47, 0x49, 0x46, 0x38], // GIF
  [0x25, 0x50, 0x44, 0x46], // PDF
  [0x50, 0x4b, 0x03, 0x04], // ZIP
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0x4d, 0x5a], // PE/MZ
  [0x77, 0x4f, 0x46, 0x32], // WOFF2
  [0x77, 0x4f, 0x46, 0x46], // WOFF
];

function startsWithBytes(body: Uint8Array, signature: readonly number[]): boolean {
  if (body.byteLength < signature.length) return false;
  return signature.every((byte, index) => body[index] === byte);
}

function hasUnsupportedBom(body: Uint8Array): boolean {
  return (
    startsWithBytes(body, [0xff, 0xfe]) || // UTF-16 LE or UTF-32 LE
    startsWithBytes(body, [0xfe, 0xff]) || // UTF-16 BE
    startsWithBytes(body, [0x00, 0x00, 0xfe, 0xff]) // UTF-32 BE
  );
}

function hasBinaryBytes(body: Uint8Array): boolean {
  if (BINARY_SIGNATURES.some((signature) => startsWithBytes(body, signature))) return true;
  let suspicious = 0;
  const sampleLength = Math.min(body.byteLength, 8_192);
  for (let i = 0; i < sampleLength; i += 1) {
    const byte = body[i] ?? 0;
    if (byte === 0) return true;
    const isControl =
      (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d && byte !== 0x0c) ||
      byte === 0x7f;
    if (isControl) suspicious += 1;
  }
  return sampleLength > 0 && suspicious / sampleLength > 0.05;
}

function validateContentType(contentType: string | undefined): void {
  if (contentType === undefined) return;
  const mime = (contentType.split(";")[0] ?? "").trim().toLowerCase();
  if (!mime || !ALLOWED_CONTENT_TYPES.has(mime)) {
    throw new MarkdownInputError(
      "UNSUPPORTED_CONTENT_TYPE",
      "Only text/markdown documents are accepted.",
    );
  }
}

/**
 * Validates raw DESIGN.md bytes before any AST parsing runs.
 * Preserves the caller's original bytes untouched for artifact storage and hashing.
 */
export function validateMarkdownInput(input: {
  body: Uint8Array;
  contentType?: string;
}): ValidatedMarkdownInput {
  validateContentType(input.contentType);
  const { body } = input;
  if (body.byteLength === 0) {
    throw new MarkdownInputError("EMPTY_DOCUMENT", "The DESIGN.md document is empty.");
  }
  if (body.byteLength > PARSER_LIMITS.maxBytes) {
    throw new MarkdownInputError(
      "DOCUMENT_TOO_LARGE",
      "The DESIGN.md document exceeds the 1 MB size limit.",
    );
  }
  if (hasUnsupportedBom(body)) {
    throw new MarkdownInputError(
      "UNSUPPORTED_ENCODING",
      "Only UTF-8 encoded Markdown documents are supported.",
    );
  }
  if (hasBinaryBytes(body)) {
    throw new MarkdownInputError(
      "BINARY_CONTENT",
      "Binary or control-heavy content cannot be parsed as Markdown.",
    );
  }

  const hadBom = startsWithBytes(body, [0xef, 0xbb, 0xbf]);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
  } catch {
    throw new MarkdownInputError("INVALID_UTF8", "The DESIGN.md document is not valid UTF-8.");
  }

  if (text.includes("\u0000")) {
    throw new MarkdownInputError("BINARY_CONTENT", "NUL bytes are not allowed in Markdown.");
  }
  if (text.trim().length === 0) {
    throw new MarkdownInputError(
      "EMPTY_DOCUMENT",
      "The DESIGN.md document contains only whitespace.",
    );
  }

  const lineCount = text.split(/\r\n|\r|\n/).length;
  if (lineCount > PARSER_LIMITS.maxLines) {
    throw new MarkdownInputError(
      "TOO_MANY_LINES",
      "The DESIGN.md document exceeds the maximum supported line count.",
    );
  }

  return {
    text,
    sha256: sha256Hex(body),
    byteLength: body.byteLength,
    encoding: "utf-8",
    lineCount,
    hadBom,
  };
}
