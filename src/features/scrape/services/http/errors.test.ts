import { describe, expect, it } from "vitest";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
} from "~/features/scrape/services/http/errors";
import { AuthenticationError, ExtractionError } from "~/lib/errors";

describe("extraction HTTP responses", () => {
  it("returns 405 with Allow and no-store for unsupported methods", async () => {
    const response = methodNotAllowedResponse("GET, HEAD");
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Method not allowed.",
      code: "METHOD_NOT_ALLOWED",
    });
  });

  it("maps authentication and typed extraction errors without leaking stacks", async () => {
    const unauthenticated = apiErrorResponse(new AuthenticationError());
    expect(unauthenticated.status).toBe(401);
    await expect(unauthenticated.json()).resolves.toMatchObject({ code: "UNAUTHENTICATED" });

    const blocked = apiErrorResponse(new ExtractionError("PRIVATE_URL_BLOCKED"));
    expect(blocked.status).toBe(400);
    await expect(blocked.json()).resolves.toMatchObject({ code: "PRIVATE_URL_BLOCKED" });

    const unexpected = apiErrorResponse(new Error("stack detail /secret/path.ts:1:1"));
    expect(unexpected.status).toBe(500);
    const text = await unexpected.text();
    expect(text).not.toContain("/secret/path");
    expect(text).not.toContain("stack detail");

    const json = apiJsonResponse({ ok: true }, 201);
    expect(json.status).toBe(201);
    expect(json.headers.get("Cache-Control")).toBe("no-store");
  });
});
