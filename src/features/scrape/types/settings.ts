import { parseScrapeRequest, type ScrapeRequest } from "~/features/scrape/types/request";

type ScrapeRequestOfMode<M extends ScrapeRequest["mode"]> = Extract<ScrapeRequest, { mode: M }>;

export type ScrapeSettingsForMode<M extends ScrapeRequest["mode"]> =
  ScrapeRequestOfMode<M>["settings"];

const DEFAULT_REQUEST: Record<ScrapeRequest["mode"], ScrapeRequest> = {
  design: parseScrapeRequest({ url: "https://example.com/", mode: "design" }),
  html: parseScrapeRequest({ url: "https://example.com/", mode: "html" }),
  crawl: parseScrapeRequest({ url: "https://example.com/", mode: "crawl" }),
  images: parseScrapeRequest({ url: "https://example.com/", mode: "images" }),
};

/**
 * Verified schema defaults for one mode, resolved from the request contract
 * itself. Overloads keep each mode's settings precisely typed without a cast.
 */
export function defaultSettingsForMode(mode: "design"): ScrapeSettingsForMode<"design">;
export function defaultSettingsForMode(mode: "html"): ScrapeSettingsForMode<"html">;
export function defaultSettingsForMode(mode: "crawl"): ScrapeSettingsForMode<"crawl">;
export function defaultSettingsForMode(mode: "images"): ScrapeSettingsForMode<"images">;
export function defaultSettingsForMode(mode: ScrapeRequest["mode"]): ScrapeRequest["settings"];
export function defaultSettingsForMode(mode: ScrapeRequest["mode"]): ScrapeRequest["settings"] {
  return DEFAULT_REQUEST[mode].settings;
}
