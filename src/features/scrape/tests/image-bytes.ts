/** Structurally valid PNG with opaque chunk payloads; pixels are never decoded. */
export function pngFile(width = 1, height = 1): Buffer {
  const chunk = (type: string, data = Buffer.alloc(0)): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", Buffer.from([1, 2, 3, 4])),
    chunk("IEND"),
  ]);
}

export function gifFile(width = 1, height = 1): Buffer {
  const body = Buffer.alloc(43);
  body.write("GIF89a", 0, "ascii");
  body.writeUInt16LE(width, 6);
  body.writeUInt16LE(height, 8);
  body[42] = 0x3b;
  return body;
}

export function webpFile(width: number, height: number): Buffer {
  const body = Buffer.alloc(30);
  body.write("RIFF", 0, "ascii");
  body.writeUInt32LE(22, 4);
  body.write("WEBPVP8X", 8, "ascii");
  body.writeUInt32LE(10, 16);
  body.writeUIntLE(width - 1, 24, 3);
  body.writeUIntLE(height - 1, 27, 3);
  return body;
}

/** Uncompressed 32-bit icon bitmap: header, colour rows and transparency mask. */
export function iconBitmap(width: number, height: number): Buffer {
  const maskRowBytes = Math.ceil(width / 32) * 4;
  const body = Buffer.alloc(40 + width * 4 * height + maskRowBytes * height);
  body.writeUInt32LE(40, 0);
  body.writeInt32LE(width, 4);
  body.writeInt32LE(height * 2, 8);
  body.writeUInt16LE(1, 12);
  body.writeUInt16LE(32, 14);
  return body;
}

/** ICO container around the given PNG or bitmap payloads. */
export function icoFile(payloads: readonly Buffer[]): Buffer {
  const directory = Buffer.alloc(6 + payloads.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(payloads.length, 4);
  let offset = directory.length;
  payloads.forEach((payload, index) => {
    const entry = 6 + index * 16;
    directory.writeUInt32LE(payload.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += payload.length;
  });
  return Buffer.concat([directory, ...payloads]);
}
