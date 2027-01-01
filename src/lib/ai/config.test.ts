import { describe, expect, it } from "vitest";
import {
  DEFAULT_NINE_ROUTER_URL,
  FALLBACK_NINE_ROUTER_KEY,
  normalizeNineRouterBaseUrl,
  resolveAiConfig,
} from "./config";

describe("9Router AI configuration", () => {
  it("requires an explicit model and never invents a default", () => {
    const config = resolveAiConfig({
      NINE_ROUTER_URL: "http://localhost:20128",
      NINE_ROUTER_API_KEY: "secret",
      SCRAPE_AI_MODEL: "",
    });
    expect(config).toMatchObject({
      configured: false,
      reason: "missing-model",
      baseUrl: "http://localhost:20128/v1",
      model: "",
    });
  });

  it("defaults the router URL but still requires a model", () => {
    const config = resolveAiConfig({});
    expect(config).toMatchObject({
      configured: false,
      reason: "missing-model",
      baseUrl: `${DEFAULT_NINE_ROUTER_URL}/v1`,
    });
  });

  it("normalizes trailing slashes, paths and an existing /v1 suffix", () => {
    expect(normalizeNineRouterBaseUrl("http://localhost:20128/")).toBe("http://localhost:20128/v1");
    expect(normalizeNineRouterBaseUrl("https://router.example/proxy/")).toBe(
      "https://router.example/proxy/v1",
    );
    expect(normalizeNineRouterBaseUrl("https://router.example/proxy/v1/")).toBe(
      "https://router.example/proxy/v1",
    );
  });

  it("rejects unsafe or malformed provider base URLs", () => {
    for (const raw of [
      "ftp://router.example",
      "http://user:pass@router.example",
      "https://router.example/?key=1",
      "https://router.example/#hash",
      "not a url",
    ]) {
      expect(normalizeNineRouterBaseUrl(raw)).toBeNull();
    }
    expect(
      resolveAiConfig({
        NINE_ROUTER_URL: "http://user:pass@router.example",
        SCRAPE_AI_MODEL: "approved-model",
      }),
    ).toMatchObject({ configured: false, reason: "invalid-url", baseUrl: null });
  });

  it("enables visual input only with an explicit verified-provider setting", () => {
    expect(
      resolveAiConfig({ SCRAPE_AI_MODEL: "approved-model", SCRAPE_AI_VISION_ENABLED: "true" }),
    ).toMatchObject({ configured: true, visionEnabled: true });
    expect(resolveAiConfig({ SCRAPE_AI_MODEL: "approved-model" })).not.toHaveProperty(
      "visionEnabled",
    );
  });

  it("configures an explicit model with a server-side key fallback", () => {
    expect(
      resolveAiConfig({
        NINE_ROUTER_URL: "http://localhost:20128",
        NINE_ROUTER_API_KEY: "real-key",
        SCRAPE_AI_MODEL: "approved-model",
      }),
    ).toEqual({
      configured: true,
      baseUrl: "http://localhost:20128/v1",
      apiKey: "real-key",
      model: "approved-model",
    });
    expect(
      resolveAiConfig({
        NINE_ROUTER_URL: "http://localhost:20128",
        NINE_ROUTER_API_KEY: "",
        SCRAPE_AI_MODEL: "approved-model",
      }),
    ).toMatchObject({ configured: true, apiKey: FALLBACK_NINE_ROUTER_KEY });
  });
});
