import { describe, expect, it } from "vitest";
import { requiresCsrfValidation } from "~/lib/csrf-policy";

const httpPost = (pathname: string) =>
  requiresCsrfValidation({ handlerType: "router", method: "POST", pathname });

describe("CSRF validation policy", () => {
  // The router matches paths case-insensitively, so every spelling reaches the handler.
  it.each([
    "/api/admin/users/u1/credits",
    "/API/admin/users/u1/credits",
    "/api/ADMIN/users/u1/credits",
    "/Api/Admin/payments/o1/reconcile",
    "/api/payments/checkout",
    "/API/Payments/checkout",
    "/api/scrape",
    "/API/SCRAPE",
    "/api/Scrape/s1/retry",
  ])("validates the cookie-authenticated mutation %s", (pathname) => {
    expect(httpPost(pathname)).toBe(true);
  });

  it.each([
    "/api/payments/midtrans/webhook",
    "/api/payments/midtrans/webhook/",
    "/API/payments/midtrans/webhook",
    "/api/auth/sign-in/social",
  ])("leaves %s to its own request verification", (pathname) => {
    expect(httpPost(pathname)).toBe(false);
  });

  it("validates every server function call whatever its method", () => {
    for (const method of ["GET", "POST"]) {
      expect(
        requiresCsrfValidation({ handlerType: "serverFn", method, pathname: "/_serverFn/abc" }),
      ).toBe(true);
    }
  });

  it("does not require request-integrity headers for reads over HTTP routes", () => {
    for (const method of ["GET", "HEAD"]) {
      expect(
        requiresCsrfValidation({ handlerType: "router", method, pathname: "/api/scrape/s1" }),
      ).toBe(false);
    }
  });
});
