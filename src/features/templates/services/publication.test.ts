import { describe, expect, it, vi } from "vitest";
import type { TemplateRow } from "~/db/schema";
import {
  evaluatePublication,
  nextTemplateState,
  PUBLICATION_VALIDATORS,
  type PublicationValidators,
} from "~/features/templates/services/publication";
import { DEV_DESIGN_DATA } from "~/features/templates/tests/template-fixtures";
import type { TemplateArtifactKind } from "~/features/templates/types/template";

function template(overrides: Partial<TemplateRow> = {}): TemplateRow {
  return {
    id: "template-1",
    slug: "dev-fixture",
    type: "design_md",
    name: "Development fixture",
    shortDescription: "Development fixture.",
    description: null,
    category: "saas",
    tags: [],
    originalUrl: null,
    authorName: null,
    authorUrl: null,
    licenseId: "LicenseRef-Test-Fixture",
    licenseNotes: null,
    redistribution: "permitted",
    redistributionNote: "Original test fixture.",
    thumbnailAlt: null,
    status: "draft",
    sourceScrapeId: null,
    createdBy: null,
    updatedBy: null,
    createdAt: new Date("2027-01-01T00:00:00Z"),
    updatedAt: new Date("2027-01-01T00:00:00Z"),
    publishedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

const DESIGN_KINDS: TemplateArtifactKind[] = ["design_md", "design_data", "thumbnail"];
const HTML_KINDS: TemplateArtifactKind[] = ["html_source", "html_preview", "thumbnail"];
const passing: PublicationValidators = { design_md: async () => [], html: async () => [] };

const encode = (value: string) => new TextEncoder().encode(value);

async function codes(input: {
  template?: TemplateRow;
  present?: TemplateArtifactKind[];
  validators?: PublicationValidators;
  designData?: string;
  read?: (kind: TemplateArtifactKind) => Promise<Uint8Array>;
}): Promise<string[]> {
  const issues = await evaluatePublication({
    template: input.template ?? template(),
    files: (input.present ?? DESIGN_KINDS).map((kind) => ({ kind })),
    read: async ({ kind }) =>
      input.read
        ? input.read(kind)
        : encode(
            kind === "design_data"
              ? (input.designData ?? JSON.stringify(DEV_DESIGN_DATA))
              : "content",
          ),
    validators: input.validators ?? passing,
  });
  return issues.map((issue) => issue.code);
}

describe("publication lifecycle", () => {
  it("allows only the documented transitions", () => {
    expect(nextTemplateState("draft", "publish")).toBe("published");
    expect(nextTemplateState("published", "unpublish")).toBe("unpublished");
    expect(nextTemplateState("unpublished", "publish")).toBe("published");
    expect(nextTemplateState("draft", "delete")).toBe("deleted");
    expect(nextTemplateState("unpublished", "delete")).toBe("deleted");

    expect(nextTemplateState("published", "publish")).toBeNull();
    expect(nextTemplateState("draft", "unpublish")).toBeNull();
    expect(nextTemplateState("unpublished", "unpublish")).toBeNull();
    expect(nextTemplateState("published", "delete")).toBeNull();
  });
});

describe("publication requirements", () => {
  it("accepts a complete template only when its validator approves", async () => {
    await expect(codes({})).resolves.toEqual([]);
    await expect(
      codes({ template: template({ type: "html" }), present: HTML_KINDS }),
    ).resolves.toEqual([]);
  });

  it("fails closed without a validator and rejects invalid HTML with the registered validator", async () => {
    await expect(codes({ validators: {} })).resolves.toEqual(["VALIDATOR_UNAVAILABLE"]);
    await expect(
      codes({
        template: template({ type: "html" }),
        present: HTML_KINDS,
        validators: PUBLICATION_VALIDATORS,
      }),
    ).resolves.toEqual(["HTML_SOURCE_INVALID"]);
    await expect(codes({ validators: PUBLICATION_VALIDATORS })).resolves.toEqual([
      "DESIGN_DATA_UNPARSED",
    ]);
  });

  it("requires metadata, license and permission evidence", async () => {
    const missing: Array<[Partial<TemplateRow>, string]> = [
      [{ shortDescription: "  " }, "MISSING_SHORT_DESCRIPTION"],
      [{ category: null }, "MISSING_CATEGORY"],
      [{ licenseId: null }, "MISSING_LICENSE"],
      [{ redistribution: "unverified" }, "REDISTRIBUTION_NOT_PERMITTED"],
      [{ redistribution: "prohibited" }, "REDISTRIBUTION_NOT_PERMITTED"],
      [{ redistributionNote: null }, "MISSING_REDISTRIBUTION_EVIDENCE"],
    ];
    for (const [override, code] of missing) {
      await expect(codes({ template: template(override) })).resolves.toEqual([code]);
    }
  });

  it("requires the artifacts of the template type and skips the validator without them", async () => {
    const validator = vi.fn(async () => []);

    await expect(
      codes({ present: ["thumbnail"], validators: { design_md: validator } }),
    ).resolves.toEqual(["MISSING_DESIGN_MD", "MISSING_DESIGN_DATA"]);
    await expect(
      codes({ template: template({ type: "html" }), present: DESIGN_KINDS }),
    ).resolves.toEqual(["MISSING_HTML_SOURCE", "MISSING_HTML_PREVIEW"]);
    expect(validator).not.toHaveBeenCalled();
  });

  it("rejects structured design data that does not match the contract", async () => {
    for (const designData of ["not json", "{}", JSON.stringify({ ...DEV_DESIGN_DATA, extra: 1 })]) {
      await expect(codes({ designData })).resolves.toEqual(["DESIGN_DATA_INVALID"]);
    }
  });

  it("blocks publication when an artifact cannot be read from storage", async () => {
    await expect(
      codes({
        read: async () => {
          throw new Error("storage offline");
        },
      }),
    ).resolves.toEqual(["ARTIFACT_UNREADABLE"]);
  });

  it("blocks publication when the validator reports or throws", async () => {
    await expect(
      codes({
        validators: { design_md: async () => [{ code: "BAD_SOURCE", message: "Bad source." }] },
      }),
    ).resolves.toEqual(["BAD_SOURCE"]);
    await expect(
      codes({
        validators: {
          design_md: async () => {
            throw new Error("parser crashed");
          },
        },
      }),
    ).resolves.toEqual(["VALIDATOR_FAILED"]);
  });
});
