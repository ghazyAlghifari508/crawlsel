import { findPngEnd } from "./image-signature";

const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;
const ICON_TYPE = 1;
const DIB_HEADER_BYTES = 40;
const DIB_MAX_HEADER_BYTES = 124;
const DIB_BIT_DEPTHS: ReadonlySet<number> = new Set([1, 4, 8, 16, 24, 32]);
const DIB_COMPRESSION_RGB = 0;
const DIB_COMPRESSION_BITFIELDS = 3;

export interface IcoRepresentation {
  width: number;
  height: number;
}

function readPngRepresentation(payload: Buffer): IcoRepresentation | null {
  if (findPngEnd(payload) === null) return null;
  return { width: payload.readUInt32BE(16), height: payload.readUInt32BE(20) };
}

/**
 * Reads a headerless bitmap. Its declared height covers the colour rows plus
 * the transparency mask, and the payload must hold every colour row, so a tiny
 * file cannot claim a huge size.
 */
function readBitmapRepresentation(payload: Buffer): IcoRepresentation | null {
  if (payload.length < DIB_HEADER_BYTES) return null;
  const headerBytes = payload.readUInt32LE(0);
  if (headerBytes < DIB_HEADER_BYTES || headerBytes > DIB_MAX_HEADER_BYTES) return null;
  const width = payload.readInt32LE(4);
  const height = payload.readInt32LE(8) / 2;
  const bitDepth = payload.readUInt16LE(14);
  const compression = payload.readUInt32LE(16);
  if (width <= 0 || height <= 0 || !Number.isInteger(height)) return null;
  if (!DIB_BIT_DEPTHS.has(bitDepth)) return null;
  if (compression !== DIB_COMPRESSION_RGB && compression !== DIB_COMPRESSION_BITFIELDS) return null;
  const rowBytes = Math.ceil((width * bitDepth) / 32) * 4;
  return headerBytes + rowBytes * height <= payload.length ? { width, height } : null;
}

/**
 * Lists the representations of an ICO file whose payload lies inside the file
 * and is structurally sound. Only headers are read and nothing is decoded or
 * copied. Payloads never overlap in a real icon, so inspection stops once the
 * entries claim more bytes than the file has. An empty list means the file
 * holds no usable icon.
 */
export function readIcoRepresentations(body: Buffer): IcoRepresentation[] {
  if (
    body.length < HEADER_BYTES ||
    body.readUInt16LE(0) !== 0 ||
    body.readUInt16LE(2) !== ICON_TYPE
  ) {
    return [];
  }
  const count = body.readUInt16LE(4);
  const directoryEnd = HEADER_BYTES + count * ENTRY_BYTES;
  if (count === 0 || directoryEnd > body.length) return [];
  const representations: IcoRepresentation[] = [];
  let inspectedBytes = 0;
  for (let index = 0; index < count; index += 1) {
    const entry = HEADER_BYTES + index * ENTRY_BYTES;
    const size = body.readUInt32LE(entry + 8);
    const offset = body.readUInt32LE(entry + 12);
    if (size === 0 || offset < directoryEnd || offset + size > body.length) continue;
    inspectedBytes += size;
    if (inspectedBytes > body.length) break;
    const payload = body.subarray(offset, offset + size);
    const representation = readPngRepresentation(payload) ?? readBitmapRepresentation(payload);
    if (representation) representations.push(representation);
  }
  return representations;
}
