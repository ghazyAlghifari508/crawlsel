import { describe, expect, it } from "vitest";
import {
  buildSecurityHeaders,
  paymentRouteSecurityPolicies,
  resolveDefaultCacheControl,
  resolveSecurityPolicy,
  scrapeRouteSecurityPolicies,
  templateRouteSecurityPolicies,
} from "~/lib/security-headers";

describe("security headers", () => {
  it("sets baseline protection headers for production responses", () => {
    const headers = buildSecurityHeaders("/", {
      isProduction: true,
      requestUrl: "https://crawlsel.example/",
    });

    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");

    const csp = headers.get("Content-Security-Policy");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp?.match(/frame-ancestors/g)).toHaveLength(1);
  });

  it("keeps development compatible with the Vite dev server", () => {
    const headers = buildSecurityHeaders("/", {
      isProduction: false,
      requestUrl: "http://localhost:3000/",
    });

    expect(headers.get("Strict-Transport-Security")).toBeNull();
    const csp = headers.get("Content-Security-Policy");
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("supports route-scoped policies without leaking them to other paths", () => {
    const routePolicies = [
      {
        pathPrefix: "/preview",
        contentSecurityPolicy: "default-src 'none'; style-src 'self' 'unsafe-inline'",
        frameAncestors: "self" as const,
        xFrameOptions: "SAMEORIGIN" as const,
      },
    ];

    const previewPolicy = resolveSecurityPolicy("/preview/document", {
      isProduction: true,
      routePolicies,
    });
    expect(previewPolicy.contentSecurityPolicy).toBe(
      "default-src 'none'; style-src 'self' 'unsafe-inline'",
    );
    expect(previewPolicy.frameAncestors).toBe("self");
    expect(previewPolicy.xFrameOptions).toBe("SAMEORIGIN");

    const previewHeaders = buildSecurityHeaders("/preview/document", {
      isProduction: true,
      routePolicies,
    });
    expect(previewHeaders.get("Content-Security-Policy")).toBe(
      "default-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
    );
    expect(previewHeaders.get("X-Frame-Options")).toBe("SAMEORIGIN");

    const otherPolicy = resolveSecurityPolicy("/scrape", { isProduction: true, routePolicies });
    expect(otherPolicy.contentSecurityPolicy).toContain("default-src 'self'");
    expect(otherPolicy.frameAncestors).toBe("none");
  });

  it("scopes preview and artifact routes to sandboxed policies without weakening other paths", () => {
    const previewHeaders = buildSecurityHeaders("/api/scrape/scrape-1/preview", {
      isProduction: true,
      routePolicies: scrapeRouteSecurityPolicies("/api/scrape/scrape-1/preview"),
    });
    const previewCsp = previewHeaders.get("Content-Security-Policy") ?? "";
    expect(previewCsp).toContain("sandbox;");
    expect(previewCsp).toContain("default-src 'none'");
    expect(previewCsp).toContain("connect-src 'none'");
    expect(previewCsp).toContain("form-action 'none'");
    expect(previewCsp).toContain("frame-ancestors 'self'");
    expect(previewCsp).not.toContain("default-src 'self'");
    expect(previewHeaders.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(previewHeaders.get("Referrer-Policy")).toBe("no-referrer");

    const artifactHeaders = buildSecurityHeaders("/api/scrape/scrape-1/artifact/artifact-1", {
      isProduction: true,
      routePolicies: scrapeRouteSecurityPolicies("/api/scrape/scrape-1/artifact/artifact-1"),
    });
    expect(artifactHeaders.get("Content-Security-Policy")).toContain("sandbox; default-src 'none'");
    expect(artifactHeaders.get("Frame-Ancestors")).toBeNull();
    expect(artifactHeaders.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(artifactHeaders.get("X-Frame-Options")).toBe("DENY");

    expect(scrapeRouteSecurityPolicies("/api/scrape/scrape-1")).toEqual([]);
    expect(scrapeRouteSecurityPolicies("/scrape/abc")).toEqual([]);
    const normalHeaders = buildSecurityHeaders("/api/scrape", {
      isProduction: true,
      routePolicies: scrapeRouteSecurityPolicies("/api/scrape"),
    });
    expect(normalHeaders.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(normalHeaders.get("X-Frame-Options")).toBe("DENY");
    expect(resolveDefaultCacheControl("/api/auth/get-session")).toBe("private, no-store");
    expect(resolveDefaultCacheControl("/scrape/history")).toBe("private, no-store");
    expect(resolveDefaultCacheControl("/assets/main.js")).toBeNull();
  });

  it("allows configured Snap origins only on pricing and billing routes", () => {
    const pricingHeaders = buildSecurityHeaders("/pricing", {
      isProduction: true,
      routePolicies: paymentRouteSecurityPolicies("/pricing", {
        isProduction: true,
        snapOrigin: "https://app.sandbox.midtrans.com",
        coreApiOrigin: "https://api.sandbox.midtrans.com",
      }),
    });
    const pricingCsp = pricingHeaders.get("Content-Security-Policy") ?? "";
    expect(pricingCsp).toContain("https://app.sandbox.midtrans.com");
    expect(pricingCsp).toContain("frame-src 'self' https://app.sandbox.midtrans.com");

    const billingHeaders = buildSecurityHeaders("/billing", {
      isProduction: true,
      routePolicies: paymentRouteSecurityPolicies("/billing", {
        isProduction: true,
        snapOrigin: "https://app.sandbox.midtrans.com",
        coreApiOrigin: "https://api.sandbox.midtrans.com",
      }),
    });
    expect(billingHeaders.get("Content-Security-Policy")).toContain(
      "https://app.sandbox.midtrans.com",
    );
    const scrapeHeaders = buildSecurityHeaders("/scrape", {
      isProduction: true,
      routePolicies: paymentRouteSecurityPolicies("/scrape", {
        isProduction: true,
        snapOrigin: "https://app.sandbox.midtrans.com",
        coreApiOrigin: "https://api.sandbox.midtrans.com",
      }),
    });
    expect(scrapeHeaders.get("Content-Security-Policy")).not.toContain("midtrans.com");
  });

  it("serves template downloads as sandboxed files in any path casing", () => {
    for (const path of [
      "/api/templates/dev-slug/artifacts/artifact-1",
      "/API/Templates/dev-slug/Artifacts/artifact-1/",
    ]) {
      const headers = buildSecurityHeaders(path, {
        isProduction: true,
        routePolicies: templateRouteSecurityPolicies(path),
      });
      expect(headers.get("Content-Security-Policy")).toBe(
        "sandbox; default-src 'none'; frame-ancestors 'none'",
      );
      expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    }
    expect(templateRouteSecurityPolicies("/api/templates/dev-slug")).toEqual([]);
    expect(templateRouteSecurityPolicies("/templates/dev-slug")).toEqual([]);
  });
});
