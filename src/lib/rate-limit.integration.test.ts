import { describe, expect, it } from "vitest";
import { createQueueTestFixture } from "~/features/scrape/tests/queue-fixture";
import { checkRateLimit, resetRateLimit } from "~/lib/rate-limit";

const { connection, owner } = createQueueTestFixture();

describe("database-backed rate limiting", () => {
  it("enforces a bounded DB-backed rate limit and fails closed", async () => {
    const userId = await owner();
    for (let i = 0; i < 60; i += 1) {
      const result = await checkRateLimit(
        connection.db,
        userId,
        "api_call",
        new Date("2026-01-01T00:00:00Z"),
      );
      expect(result.allowed).toBe(true);
    }
    const blocked = await checkRateLimit(
      connection.db,
      userId,
      "api_call",
      new Date("2026-01-01T00:00:30Z"),
    );
    expect(blocked).toEqual({ allowed: false, remaining: 0 });
    await resetRateLimit(connection.db, userId, "api_call", new Date("2026-01-01T00:00:00Z"));
    const nextWindow = await checkRateLimit(
      connection.db,
      userId,
      "api_call",
      new Date("2026-01-01T00:01:00Z"),
    );
    expect(nextWindow.allowed).toBe(true);
  });
});
