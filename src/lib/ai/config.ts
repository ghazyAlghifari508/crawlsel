/**
 * Server-only AI provider configuration. The deterministic DESIGN.md workflow
 * never reads these values unless it actually invokes live enrichment.
 */

type AiConfigurationProblem = "missing-model" | "invalid-url";

export type AiConfig =
  | {
      configured: true;
      /** Normalized OpenAI-compatible base URL ending in `/v1`. */
      baseUrl: string;
      apiKey: string;
      model: string;
      visionEnabled?: true;
    }
  | {
      configured: false;
      reason: AiConfigurationProblem;
      /** Normalized base URL when the configured URL was valid, else null. */
      baseUrl: string | null;
      model: string;
    };

export const DEFAULT_NINE_ROUTER_URL = "http://localhost:20128";
export const FALLBACK_NINE_ROUTER_KEY = "nine-router-local";

function readRaw(env: Record<string, string | undefined>, key: string): string {
  const value = env[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Normalizes the 9Router base URL: http(s) only, no credentials, no query or
 * hash, trailing slashes trimmed, and exactly one `/v1` provider suffix.
 */
export function normalizeNineRouterBaseUrl(raw: string): string | null {
  const trimmed = raw.trim() || DEFAULT_NINE_ROUTER_URL;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    return null;
  }
  const pathname = parsed.pathname.replace(/\/+$/, "");
  const basePath = pathname.endsWith("/v1") ? pathname : `${pathname}/v1`;
  return `${parsed.origin}${basePath}`;
}

/**
 * Resolves AI configuration. A model ID must be explicitly configured; no
 * default model or automatic provider fallback is invented.
 */
export function resolveAiConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const model = readRaw(env, "SCRAPE_AI_MODEL");
  const rawUrl = readRaw(env, "NINE_ROUTER_URL");
  const baseUrl = normalizeNineRouterBaseUrl(rawUrl);
  if (!model) {
    return { configured: false, reason: "missing-model", baseUrl, model };
  }
  if (!baseUrl) {
    return { configured: false, reason: "invalid-url", baseUrl: null, model };
  }
  const apiKey = readRaw(env, "NINE_ROUTER_API_KEY") || FALLBACK_NINE_ROUTER_KEY;
  return {
    configured: true,
    baseUrl,
    apiKey,
    model,
    ...(readRaw(env, "SCRAPE_AI_VISION_ENABLED") === "true" ? { visionEnabled: true } : {}),
  };
}
