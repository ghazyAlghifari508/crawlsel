import { deflateRawSync, crc32 as zlibCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  buildHtmlArchiveSummary,
  inspectHtmlArchive,
} from "~/features/templates/services/html-archive";
import { DEV_HTML_ZIP, DEV_THUMBNAIL_PNG } from "~/features/templates/tests/template-fixtures";

interface ZipEntrySpec {
  name: string;
  body: Uint8Array;
  deflate?: boolean;
  gpbf?: number;
  externalAttrs?: number;
  crcOverride?: number;
}

function buildZip(entries: readonly ZipEntrySpec[]): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = Buffer.from(entry.body);
    const compressed = entry.deflate ? deflateRawSync(raw) : raw;
    const method = entry.deflate ? 8 : 0;
    const gpbf = entry.gpbf ?? 0x0800;
    const crc = entry.crcOverride ?? zlibCrc32(raw) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(gpbf, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(gpbf, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(entry.externalAttrs ?? (0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cdBuf, end]));
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const HTML_A = "<!doctype html><html><body><h1>Home</h1></body></html>";
const HTML_B = "<!doctype html><html><body><h1>About</h1></body></html>";

describe("html archive inspection and security", () => {
  it("accepts the existing DEV_HTML_ZIP fixture", () => {
    const result = inspectHtmlArchive(DEV_HTML_ZIP);
    expect(result.entryCandidates).toEqual(["example.html"]);
    expect(result.entries).toHaveLength(1);
  });

  it("extracts valid deflated multi-file archives and strips one common wrapper folder", () => {
    const zip = buildZip([
      { name: "site/about.html", body: utf8(HTML_B), deflate: true },
      { name: "site/index.html", body: utf8(HTML_A), deflate: true },
      { name: "site/assets/style.css", body: utf8("body { margin: 0; }"), deflate: true },
      { name: "site/assets/hero.png", body: DEV_THUMBNAIL_PNG, deflate: false },
    ]);
    const inspected = inspectHtmlArchive(zip);
    expect(inspected.entryCandidates).toEqual(["index.html", "about.html"]);
    expect(inspected.entries.map((e) => e.path).sort()).toEqual([
      "about.html",
      "assets/hero.png",
      "assets/style.css",
      "index.html",
    ]);

    const indexEntry = inspected.entries.find((e) => e.path === "index.html");
    const summary = buildHtmlArchiveSummary(zip, indexEntry?.sha256 ?? null);
    expect(summary.activeEntry).toBe("index.html");
    expect(summary.totalFiles).toBe(4);
  });

  it("rejects traversal, absolute paths, backslashes, drive letters, and symlinks", () => {
    const badNames = ["../evil.html", "/etc/index.html", "dir\\index.html", "C:/index.html"];
    for (const name of badNames) {
      expect(() => inspectHtmlArchive(buildZip([{ name, body: utf8(HTML_A) }])), name).toThrow(
        expect.objectContaining({ code: "ARTIFACT_INVALID" }),
      );
    }
    const symlinkZip = buildZip([
      { name: "index.html", body: utf8(HTML_A), externalAttrs: (0o120777 << 16) >>> 0 },
    ]);
    expect(() => inspectHtmlArchive(symlinkZip)).toThrow(
      expect.objectContaining({ code: "ARTIFACT_INVALID" }),
    );
  });

  it("rejects duplicates, executables, nested archives, encrypted entries, and bad CRC", () => {
    expect(() =>
      inspectHtmlArchive(
        buildZip([
          { name: "index.html", body: utf8(HTML_A) },
          { name: "INDEX.HTML", body: utf8(HTML_B) },
        ]),
      ),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));

    expect(() =>
      inspectHtmlArchive(
        buildZip([
          { name: "index.html", body: utf8(HTML_A) },
          { name: "app.js", body: utf8("alert(1)") },
        ]),
      ),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));

    expect(() =>
      inspectHtmlArchive(
        buildZip([
          { name: "index.html", body: utf8(HTML_A) },
          { name: "nested.zip", body: DEV_HTML_ZIP },
        ]),
      ),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));

    expect(() =>
      inspectHtmlArchive(buildZip([{ name: "index.html", body: utf8(HTML_A), gpbf: 0x0801 }])),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));

    expect(() =>
      inspectHtmlArchive(buildZip([{ name: "index.html", body: utf8(HTML_A), crcOverride: 123 }])),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));
  });

  it("rejects archives without HTML entries or with file-directory conflicts", () => {
    expect(() =>
      inspectHtmlArchive(buildZip([{ name: "style.css", body: utf8("body{}") }])),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));

    expect(() =>
      inspectHtmlArchive(
        buildZip([
          { name: "assets", body: utf8("body{}") },
          { name: "assets/index.html", body: utf8(HTML_A) },
        ]),
      ),
    ).toThrow(expect.objectContaining({ code: "ARTIFACT_INVALID" }));
  });

  it("rejects excessive compression ratios (decompression bomb guard)", () => {
    const bombPayload = new Uint8Array(1_200_000).fill(0x61);
    const bombZip = buildZip([{ name: "index.html", body: bombPayload, deflate: true }]);
    expect(() => inspectHtmlArchive(bombZip)).toThrow(
      expect.objectContaining({ code: "ARTIFACT_INVALID" }),
    );
  });
});
