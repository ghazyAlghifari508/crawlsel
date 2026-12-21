import { describe, expect, it } from "vitest";
import { checkReadiness } from "~/lib/health";

describe("service readiness", () => {
  it("reports ok when the database probe succeeds", async () => {
    const result = await checkReadiness(async () => [{ ok: 1 }]);
    expect(result).toEqual({
      ready: true,
      report: { status: "ok", checks: { database: "ok" } },
    });
  });

  it("reports degraded instead of healthy when the database probe fails", async () => {
    const result = await checkReadiness(async () => {
      throw new Error("connection refused");
    });
    expect(result).toEqual({
      ready: false,
      report: { status: "degraded", checks: { database: "unavailable" } },
    });
  });
});
