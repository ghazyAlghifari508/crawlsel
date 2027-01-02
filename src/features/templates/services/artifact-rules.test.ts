import { describe, expect, it } from "vitest";
import { validateTemplateArtifact } from "~/features/templates/services/artifact-rules";
import {
  DEV_DESIGN_DATA,
  DEV_DESIGN_MD,
  DEV_HTML_SOURCE,
  DEV_HTML_ZIP,
  DEV_THUMBNAIL_PNG,
} from "~/features/templates/tests/template-fixtures";
import type { TemplateArtifactKind, TemplateType } from "~/features/templates/types/template";

const bytes = (value: string) => new TextEncoder().encode(value);

function validate(
  type: TemplateType,
  kind: TemplateArtifactKind,
  contentType: string,
  body: Uint8Array,
  path?: string,
) {
  return validateTemplateArtifact(type, {
    kind,
    contentType,
    body,
    ...(path === undefined ? {} : { path }),
  });
}

const refusal = (code: string) => expect.objectContaining({ code });

describe("template artifact rules", () => {
  it("accepts the fixtures under their real content types", () => {
    expect(
      validate("design_md", "design_md", "text/markdown; charset=utf-8", bytes(DEV_DESIGN_MD)),
    ).toMatchObject({ contentType: "text/markdown", extension: "md", path: "" });
    expect(
      validate(
        "design_md",
        "design_data",
        "application/json",
        bytes(JSON.stringify(DEV_DESIGN_DATA)),
      ),
    ).toMatchObject({ extension: "json" });
    expect(validate("html", "html_source", "text/html", bytes(DEV_HTML_SOURCE))).toMatchObject({
      extension: "html",
    });
    expect(validate("html", "html_package", "application/zip", DEV_HTML_ZIP)).toMatchObject({
      extension: "zip",
    });
    expect(validate("html", "thumbnail", "image/png", DEV_THUMBNAIL_PNG)).toMatchObject({
      extension: "png",
      width: 1,
      height: 1,
    });
    expect(
      validate("html", "asset", "text/css", bytes("body{margin:0}"), "assets/site.css"),
    ).toMatchObject({ path: "assets/site.css", extension: "css" });
  });

  it("keeps each artifact kind inside its template type", () => {
    expect(() => validate("html", "design_md", "text/markdown", bytes(DEV_DESIGN_MD))).toThrow(
      refusal("ARTIFACT_INVALID"),
    );
    expect(() => validate("design_md", "html_source", "text/html", bytes("<p>x</p>"))).toThrow(
      refusal("ARTIFACT_INVALID"),
    );
  });

  it("rejects bytes that do not match the declared type", () => {
    const cases: Array<[TemplateType, TemplateArtifactKind, string, Uint8Array]> = [
      ["html", "html_source", "application/javascript", bytes("alert(1)")],
      ["html", "html_source", "text/html", new Uint8Array([0xff, 0xfe, 0x00])],
      ["html", "html_package", "application/zip", bytes("not a zip")],
      [
        "html",
        "html_package",
        "application/zip",
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      ],
      ["html", "thumbnail", "image/jpeg", DEV_THUMBNAIL_PNG],
      [
        "html",
        "thumbnail",
        "image/svg+xml",
        bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      ],
      ["design_md", "design_data", "application/json", bytes('{"schemaVersion":99}')],
      ["design_md", "design_md", "text/markdown", new Uint8Array()],
    ];
    for (const [type, kind, contentType, body] of cases) {
      expect(() => validate(type, kind, contentType, body), `${kind} ${contentType}`).toThrow(
        refusal("ARTIFACT_INVALID"),
      );
    }
    expect(() =>
      validate(
        "html",
        "asset",
        "image/svg+xml",
        bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'),
        "a.svg",
      ),
    ).toThrow(refusal("ARTIFACT_INVALID"));
  });

  it("enforces the size limit of each kind", () => {
    expect(() =>
      validate("design_md", "design_md", "text/markdown", bytes("a".repeat(1_000_001))),
    ).toThrow(refusal("ARTIFACT_TOO_LARGE"));
  });

  it("requires a safe relative path for assets and none elsewhere", () => {
    const css = bytes("a{}");
    for (const path of [
      undefined,
      "",
      "/etc/passwd",
      "../x.css",
      "a//b.css",
      "a\\b.css",
      "a b.css",
    ]) {
      expect(() => validate("html", "asset", "text/css", css, path), String(path)).toThrow(
        refusal("ARTIFACT_INVALID"),
      );
    }
    expect(() =>
      validate("html", "html_source", "text/html", bytes("<p>x</p>"), "source.html"),
    ).toThrow(refusal("ARTIFACT_INVALID"));
  });
});
