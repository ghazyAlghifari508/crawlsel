import { describe, expect, it } from "vitest";
import { DEV_DESIGN_DATA } from "~/features/templates/tests/template-fixtures";
import { templateDesignDataSchema } from "~/features/templates/types/design-data";

const accepts = (value: unknown) => templateDesignDataSchema.safeParse(value).success;
const minimal = {
  schemaVersion: 1,
  provenance: { origin: "authored" },
  parsing: { parserVersion: null, validatedAt: null, warnings: [] },
};

describe("structured design data contract", () => {
  it("accepts the development fixture and a payload that claims no design values", () => {
    expect(accepts(DEV_DESIGN_DATA)).toBe(true);
    expect(accepts(minimal)).toBe(true);
  });

  it("requires provenance, parsing metadata and a known schema version", () => {
    expect(accepts({ ...minimal, schemaVersion: 2 })).toBe(false);
    expect(accepts({ ...minimal, provenance: undefined })).toBe(false);
    expect(accepts({ ...minimal, parsing: undefined })).toBe(false);
  });

  it("rejects unknown keys, unbounded lists and non-http sources", () => {
    expect(accepts({ ...minimal, pricing: 1 })).toBe(false);
    expect(
      accepts({
        ...minimal,
        colors: Array.from({ length: 201 }, () => ({ name: "a", value: "b" })),
      }),
    ).toBe(false);
    expect(
      accepts({ ...minimal, provenance: { origin: "authored", sourceUrl: "javascript:alert(1)" } }),
    ).toBe(false);
  });
});
