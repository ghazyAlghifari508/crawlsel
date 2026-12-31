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

  it("omits next for invalid or root paths while keeping safe encoded destinations", () => {
    expect(
      resolveAuthGuard(null, { nextPath: "https://evil.example", signInPath: "/sign-in" }),
    ).toEqual({
      status: "redirect",
      to: "/sign-in",
    });
    expect(resolveAuthGuard(null, { nextPath: "/", signInPath: "/sign-in" })).toEqual({
      status: "redirect",
      to: "/sign-in",
    });
    expect(
      resolveAuthGuard(null, {
        nextPath: "/account?order=CSL-20261228-ABCD",
        signInPath: "/sign-in",
      }),
    ).toEqual({
      status: "redirect",
      to: `/sign-in?next=${encodeURIComponent("/account?order=CSL-20261228-ABCD")}`,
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
    expect(sanitizeNextPath("/%73ign-in")).toBe("/");
    expect(sanitizeNextPath("/%61pi/auth/callback/google")).toBe("/");
    expect(sanitizeNextPath("/scrape/..%2fsign-in")).toBe("/");
    expect(sanitizeNextPath("/scrape/../sign-in")).toBe("/");
    expect(sanitizeNextPath("/api/auth/callback/google")).toBe("/");
    expect(sanitizeNextPath("/scrape?mode=design#result")).toBe("/scrape?mode=design#result");
    expect(sanitizeNextPath("/scrape?mode=html&url=https%3A%2F%2Fexample.com%2F")).toBe(
      "/scrape?mode=html&url=https%3A%2F%2Fexample.com%2F",
    );
  });

  it("preserves a template destination through sign-in", () => {
    const destination = "/templates/paper-lantern?tab=code";

    expect(resolveAuthGuard(null, { nextPath: destination, signInPath: "/sign-in" })).toEqual({
      status: "redirect",
      to: `/sign-in?next=${encodeURIComponent(destination)}`,
    });
    expect(resolvePostAuthDestination(destination)).toBe(destination);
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
