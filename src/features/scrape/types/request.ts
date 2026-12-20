import { z } from "zod";
import { ExtractionError } from "~/lib/errors";
import { SCRAPE_LIMITS } from "./limits";

function isPrivateIpv4Literal(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }
  const [a, b, c] = parts as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isPrivateIpv6Literal(host: string): boolean {
  const normalized = host.toLowerCase();
  if (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/.test(normalized) ||
    normalized.startsWith("ff") ||
    normalized.startsWith("64:ff9b:") ||
    normalized.startsWith("2001:db8:") ||
    normalized.startsWith("2002:")
  ) {
    return true;
  }
  const mapped = normalized.match(/^::ffff:(.+)$/);
  if (mapped) {
    const tail = mapped[1] ?? "";
    if (/^\d+\.\d+\.\d+\.\d+$/.test(tail)) {
      return isPrivateIpv4Literal(tail);
    }
    return true;
  }
  return false;
}

function isAllowedHost(host: string): boolean {
  if (!host) return false;
  if (host.startsWith("[") && host.endsWith("]")) {
    const literal = host.slice(1, -1);
    return literal.includes(":") && !isPrivateIpv6Literal(literal);
  }
  if (host.includes(":")) {
    return !isPrivateIpv6Literal(host);
  }
  if (!host.includes(".")) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    return !isPrivateIpv4Literal(host);
  }
  return true;
}

export function normalizeScrapeInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > SCRAPE_LIMITS.urlChars) {
    throw new ExtractionError("INVALID_URL");
  }
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed) && !/^[^/]+:\d+(?:\/|$)/.test(trimmed);
  const value = hasScheme ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ExtractionError("INVALID_URL");
  }
  const host = url.hostname.toLowerCase();
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    !isAllowedHost(host) ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^\/(?:https?|ftp):/i.test(url.pathname)
  ) {
    throw new ExtractionError("PRIVATE_URL_BLOCKED");
  }
  url.hash = "";
  return url.href;
}

const sourceUrl = z.string().transform((value, context) => {
  try {
    return normalizeScrapeInput(value);
  } catch {
    context.addIssue({ code: "custom", message: "Invalid website URL" });
    return z.NEVER;
  }
});

const waitMs = z.number().int().min(0).max(SCRAPE_LIMITS.waitMs).default(0);
const urlRegex = z
  .string()
  .max(SCRAPE_LIMITS.regexChars)
  .refine((value) => {
    try {
      new RegExp(value);
      return true;
    } catch {
      return false;
    }
  }, "Invalid URL regex")
  .default("");

export const crawlSettingsSchema = z.strictObject({
  maxPages: z.number().int().min(1).max(SCRAPE_LIMITS.maxPages).default(10),
  maxDepth: z.number().int().min(0).max(SCRAPE_LIMITS.maxDepth).default(2),
  urlRegex,
  mainContentOnly: z.boolean().default(true),
  followSubdomains: z.boolean().default(false),
  includeLinks: z.boolean().default(true),
  includeImages: z.boolean().default(true),
});

export const htmlSettingsSchema = z.strictObject({
  waitMs,
  includeIframes: z.boolean().default(false),
});

export const imagesSettingsSchema = z.strictObject({
  waitMs,
  measureResolution: z.boolean().default(true),
  classifyType: z.boolean().default(true),
});

export const designSettingsSchema = z.strictObject({
  viewport: z.enum(["desktop", "mobile", "both"]).default("desktop"),
  theme: z.enum(["auto", "light", "dark", "both"]).default("auto"),
  depth: z.enum(["standard", "detailed"]).default("standard"),
  focus: z.enum(["complete", "visual-tokens", "components"]).default("complete"),
  codeReference: z.enum(["css", "tailwind-v4", "both"]).default("both"),
});

export type DesignSettings = z.infer<typeof designSettingsSchema>;

export const scrapeRequestSchema = z.preprocess(
  (value) => {
    if (typeof value === "object" && value !== null && !("mode" in value)) {
      return { ...value, mode: "design" };
    }
    return value;
  },
  z.discriminatedUnion("mode", [
    z.strictObject({
      url: sourceUrl,
      mode: z.literal("design"),
      settings: designSettingsSchema.prefault({}),
    }),
    z.strictObject({
      url: sourceUrl,
      mode: z.literal("html"),
      settings: htmlSettingsSchema.prefault({}),
    }),
    z.strictObject({
      url: sourceUrl,
      mode: z.literal("crawl"),
      settings: crawlSettingsSchema.prefault({}),
    }),
    z.strictObject({
      url: sourceUrl,
      mode: z.literal("images"),
      settings: imagesSettingsSchema.prefault({}),
    }),
  ]),
);

export type ScrapeRequest = z.infer<typeof scrapeRequestSchema>;

export function parseScrapeRequest(raw: unknown): ScrapeRequest {
  const parsed = scrapeRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? issue.path.join(".") : "request";
    throw new ExtractionError("INVALID_REQUEST", `${path}: ${issue?.message ?? "Invalid request"}`);
  }
  return parsed.data;
}
