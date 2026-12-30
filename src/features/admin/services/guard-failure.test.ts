import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toClientSafeFailure } from "~/features/admin/services/guard-failure";
import { AuthenticationError, ForbiddenError } from "~/lib/errors";

describe("admin server function failures", () => {
  it("keeps the unauthenticated and forbidden outcomes distinct", () => {
    const signedOut = new AuthenticationError();
    const notAdmin = new ForbiddenError("Administrator access is required for this area.");

    expect(toClientSafeFailure(signedOut)).toEqual({ status: 401, error: signedOut });
    expect(toClientSafeFailure(notAdmin)).toEqual({ status: 403, error: notAdmin });
  });

  it("reports invalid input without echoing the schema", () => {
    const invalid = z.object({ mode: z.enum(["html", "images"]) }).safeParse({ mode: "x" });
    if (invalid.success) throw new Error("Expected a validation error");

    const failure = toClientSafeFailure(invalid.error);

    expect(failure.status).toBe(400);
    expect(failure.error.message).not.toContain("images");
  });

  it("replaces unexpected failures with a generic error that carries no internals", () => {
    const internal = new Error('Failed query: select "email" from "users" params: u1');

    const failure = toClientSafeFailure(internal);

    expect(failure.status).toBe(500);
    expect(failure.error).not.toBe(internal);
    expect(failure.error.message).not.toMatch(/query|select|users|params|u1/i);
    expect(failure.error.cause).toBeUndefined();
  });
});
