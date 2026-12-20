import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type AdvancedParameterGroup,
  createAdvancedParameterGroups,
} from "~/features/scrape/types/parameter-spec";
import {
  crawlSettingsSchema,
  htmlSettingsSchema,
  imagesSettingsSchema,
} from "~/features/scrape/types/request";
import { defaultSettingsForMode } from "~/features/scrape/types/settings";
import type { ScrapeMode } from "~/features/scrape/types/status";

// Both capture modes share the wait control, so it may only offer values that
// every mode using it accepts.
const sharedWaitMsSchema = {
  safeParse(value: unknown) {
    return {
      success:
        htmlSettingsSchema.shape.waitMs.safeParse(value).success &&
        imagesSettingsSchema.shape.waitMs.safeParse(value).success,
    };
  },
};

/**
 * Wires the parameter presentation to the authoritative request schemas. Each
 * numeric bound is probed from the settings schema that owns it, so changing a
 * limit in request.ts automatically changes the workspace controls.
 */
export const ADVANCED_PARAMETER_GROUPS: Record<ScrapeMode, AdvancedParameterGroup[]> =
  createAdvancedParameterGroups(
    {
      maxPages: crawlSettingsSchema.shape.maxPages,
      maxDepth: crawlSettingsSchema.shape.maxDepth,
      waitMs: sharedWaitMsSchema,
    },
    {
      maxDesignViews: SCRAPE_LIMITS.designViews,
      crawlDefaults: {
        maxPages: defaultSettingsForMode("crawl").maxPages,
        maxDepth: defaultSettingsForMode("crawl").maxDepth,
      },
    },
  );
