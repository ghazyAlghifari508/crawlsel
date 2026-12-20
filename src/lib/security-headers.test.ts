import { describe, expect, it } from "vitest";
import { buildSecurityHeaders, resolveSecurityPolicy } from "~/lib/security-headers";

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
});
