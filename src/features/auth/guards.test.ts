import { describe, expect, it } from "vitest";
import {
  buildSignInSearch,
  resolveAuthGuard,
  resolvePostAuthDestination,
  sanitizeNextPath,
} from "~/features/auth/guards";

describe("authentication guards", () => {
  it("authorizes an active session", () => {
    const user = { id: "user-1", email: "user@example.test" };
    expect(resolveAuthGuard(user, { signInPath: "/sign-in" })).toEqual({
      status: "authorized",
      user,
    });
  });

  it("redirects signed-out users with a safe encoded next path", () => {
    const result = resolveAuthGuard(null, {
      nextPath: "/scrape?mode=html",
      signInPath: "/sign-in",
    });

    expect(result).toEqual({
      status: "redirect",
      to: `/sign-in?next=${encodeURIComponent("/scrape?mode=html")}`,
    });
  });

  it("rejects external, encoded, control-char, and looping next paths", () => {
    expect(sanitizeNextPath(undefined)).toBe("/");
    expect(sanitizeNextPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("//evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/");
    expect(sanitizeNextPath("/%2Fevil.example")).toBe("/");
    expect(sanitizeNextPath("/%5Cevil.example")).toBe("/");
    expect(sanitizeNextPath("/scrape\t?mode=html")).toBe("/");
    expect(sanitizeNextPath("/sign-in")).toBe("/");
    expect(sanitizeNextPath("/sign-in?next=/scrape")).toBe("/");
    expect(sanitizeNextPath("/scrape/../sign-in")).toBe("/");
    expect(sanitizeNextPath("/api/auth/callback/google")).toBe("/");
    expect(sanitizeNextPath("/scrape?mode=design#result")).toBe("/scrape?mode=design#result");
  });

  it("resolves safe post-auth destinations with workspace fallback", () => {
    expect(resolvePostAuthDestination(undefined)).toBe("/scrape");
    expect(resolvePostAuthDestination("https://evil.example")).toBe("/scrape");
    expect(resolvePostAuthDestination("/sign-in")).toBe("/scrape");
    expect(resolvePostAuthDestination("/")).toBe("/");
    expect(resolvePostAuthDestination("/scrape/history?mode=crawl")).toBe(
      "/scrape/history?mode=crawl",
    );
    expect(buildSignInSearch("/")).toEqual({});
    expect(buildSignInSearch("//evil.example")).toEqual({});
    expect(buildSignInSearch("/scrape?mode=html")).toEqual({ next: "/scrape?mode=html" });
  });
});
