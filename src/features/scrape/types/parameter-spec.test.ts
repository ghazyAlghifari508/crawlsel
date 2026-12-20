import { describe, expect, it } from "vitest";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  createAdvancedParameterGroups,
  designViewIssue,
  validateParameterGroup,
} from "~/features/scrape/types/parameter-spec";
import {
  crawlSettingsSchema,
  designSettingsSchema,
  htmlSettingsSchema,
  imagesSettingsSchema,
} from "~/features/scrape/types/request";
import { defaultSettingsForMode } from "~/features/scrape/types/settings";
import { SCRAPE_MODES } from "~/features/scrape/types/status";

const schemas = {
  maxPages: crawlSettingsSchema.shape.maxPages,
  maxDepth: crawlSettingsSchema.shape.maxDepth,
  waitMs: {
    safeParse(value: unknown) {
      return {
        success:
          htmlSettingsSchema.shape.waitMs.safeParse(value).success &&
          imagesSettingsSchema.shape.waitMs.safeParse(value).success,
      };
    },
  },
};

describe("workspace parameter contract", () => {
  it("probes numeric bounds from the owning request schemas", () => {
    const groups = createAdvancedParameterGroups(schemas, {
      maxDesignViews: SCRAPE_LIMITS.designViews,
      crawlDefaults: { maxPages: 10, maxDepth: 2 },
    });
    const crawl = groups.crawl[0];
    expect(crawl?.numbers.map((spec) => [spec.key, spec.min, spec.max])).toEqual([
      ["maxPages", 1, SCRAPE_LIMITS.maxPages],
      ["maxDepth", 0, SCRAPE_LIMITS.maxDepth],
    ]);
    const htmlWait = groups.html[0]?.numbers[0];
    // Wait is stated in seconds in the UI (scale 1000) over a millisecond schema.
    expect(htmlWait).toMatchObject({
      key: "waitMs",
      min: 0,
      max: SCRAPE_LIMITS.waitMs / 1000,
      scale: 1000,
    });
  });

  it("falls back to a zero minimum when even the fallback is rejected", () => {
    const rejectAll = { safeParse: () => ({ success: false }) };
    const groups = createAdvancedParameterGroups(
      { maxPages: rejectAll, maxDepth: rejectAll, waitMs: rejectAll },
      { maxDesignViews: 4, crawlDefaults: { maxPages: 10, maxDepth: 2 } },
    );
    expect(groups.crawl[0]?.numbers[0]).toMatchObject({ min: 0, max: 50 });
  });

  it("rejects out-of-range, fractional and non-numeric values", () => {
    const pages = ADVANCED_PARAMETER_GROUPS.crawl[0]?.numbers[0];
    if (!pages) throw new Error("expected max pages spec");
    const group = {
      ...ADVANCED_PARAMETER_GROUPS.crawl[0],
      numbers: [pages],
      toggles: [],
      selects: [],
    };
    expect(validateParameterGroup(group, { maxPages: 1 })).toEqual([]);
    expect(validateParameterGroup(group, { maxPages: SCRAPE_LIMITS.maxPages })).toEqual([]);
    expect(validateParameterGroup(group, { maxPages: 0 })[0]?.key).toBe("maxPages");
    expect(validateParameterGroup(group, { maxPages: SCRAPE_LIMITS.maxPages + 1 })[0]?.key).toBe(
      "maxPages",
    );
    expect(validateParameterGroup(group, { maxPages: 2.5 })[0]?.key).toBe("maxPages");
    expect(validateParameterGroup(group, { maxPages: Number.NaN })[0]?.key).toBe("maxPages");
  });

  it("gives each mode only its own parameters, from its own defaults", () => {
    for (const mode of SCRAPE_MODES) {
      const settings = defaultSettingsForMode(mode);
      const groups = ADVANCED_PARAMETER_GROUPS[mode];
      expect(validateParameterGroup(groups[0], settings)).toEqual([]);
      for (const issue of groups.flatMap((group) =>
        [...group.numbers, ...group.toggles, ...group.selects].map((spec) => spec.key),
      )) {
        expect(Object.keys(settings)).toContain(issue);
      }
    }
    const keys = (mode: (typeof SCRAPE_MODES)[number]) =>
      ADVANCED_PARAMETER_GROUPS[mode].flatMap((group) => [
        ...group.numbers.map((spec) => spec.key),
        ...group.toggles.map((spec) => spec.key),
        ...group.selects.map((spec) => spec.key),
      ]);
    expect(keys("crawl")).not.toEqual(expect.arrayContaining(["waitMs", "viewport"]));
    expect(keys("html")).toEqual(expect.arrayContaining(["waitMs", "includeIframes"]));
    expect(keys("design")).toEqual(
      expect.arrayContaining(["viewport", "theme", "depth", "focus", "codeReference"]),
    );
    expect(keys("images")).toEqual(
      expect.arrayContaining(["waitMs", "measureResolution", "classifyType"]),
    );
  });

  it("caps the design view matrix at the capture limit", () => {
    expect(designViewIssue("desktop", "auto", SCRAPE_LIMITS.designViews)).toBeNull();
    expect(designViewIssue("both", "both", SCRAPE_LIMITS.designViews)).toBeNull();
    expect(designViewIssue("both", "both", 2)?.key).toBe("viewport");
  });

  it("keeps every mode default acceptable to its settings schema", () => {
    expect(designSettingsSchema.safeParse(defaultSettingsForMode("design")).success).toBe(true);
    expect(htmlSettingsSchema.safeParse(defaultSettingsForMode("html")).success).toBe(true);
    expect(crawlSettingsSchema.safeParse(defaultSettingsForMode("crawl")).success).toBe(true);
    expect(imagesSettingsSchema.safeParse(defaultSettingsForMode("images")).success).toBe(true);
  });
});
