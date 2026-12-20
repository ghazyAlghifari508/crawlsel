import { describe, expect, it } from "vitest";
import { resolveAuthGuard, sanitizeNextPath } from "~/features/auth/guards";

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

  it("rejects external and malformed next paths", () => {
    expect(sanitizeNextPath(undefined)).toBe("/");
    expect(sanitizeNextPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("//evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/");
    expect(sanitizeNextPath("/scrape?mode=design#result")).toBe("/scrape?mode=design#result");
  });
});
