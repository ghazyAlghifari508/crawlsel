import { describe, expect, it } from "vitest";
import { createLogger, redactContext } from "~/lib/logger";

function collectingLogger(level: "debug" | "info" | "warn" | "error" = "debug") {
  const lines: string[] = [];
  const logger = createLogger({
    level,
    sink: (line) => lines.push(line),
    now: () => new Date("2026-01-01T00:00:00Z"),
    bindings: { service: "worker" },
  });
  return {
    logger,
    lines,
    records: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe("structured logger", () => {
  it("emits JSON records with timestamp, level, message and bindings", () => {
    const { logger, records } = collectingLogger();
    logger.info("job started", { jobId: "job-1", attempt: 2 });
    expect(records()).toEqual([
      {
        timestamp: "2026-01-01T00:00:00.000Z",
        level: "info",
        message: "job started",
        service: "worker",
        jobId: "job-1",
        attempt: 2,
      },
    ]);
  });

  it("filters by level and supports child bindings", () => {
    const { logger, records } = collectingLogger("warn");
    logger.debug("hidden");
    logger.info("hidden");
    const child = logger.child({ scrapeId: "scrape-1" });
    child.warn("visible", { stage: "capturing" });
    child.error("also visible");
    expect(records()).toMatchObject([
      {
        level: "warn",
        message: "visible",
        service: "worker",
        scrapeId: "scrape-1",
        stage: "capturing",
      },
      { level: "error", message: "also visible", service: "worker", scrapeId: "scrape-1" },
    ]);
  });

  it("redacts sensitive keys and credential-shaped values", () => {
    const { logger, records } = collectingLogger();
    logger.info("auth", {
      authorization: "Bearer abcdefghijklmnop",
      apiKey: "key-value",
      nested: { databaseUrl: "postgresql://user:pass@host:5432/db" },
      safe: "ok",
      header: "bearer abcdefghijklmnopqrstuvwxyz",
      opaque: `Ab1${"xY9".repeat(15)}`,
    });
    const record = records()[0];
    expect(record?.authorization).toBe("[REDACTED]");
    expect(record?.apiKey).toBe("[REDACTED]");
    expect(record?.nested).toEqual({ databaseUrl: "[REDACTED]" });
    expect(record?.safe).toBe("ok");
    expect(record?.message).toBe("auth");
    expect(record?.header).toBe("bearer [REDACTED]");
    expect(record?.opaque).toBe("[REDACTED]");
  });

  it("bounds depth, arrays, long strings, and handles circular and error values", () => {
    const circular: Record<string, unknown> = { level: 1 };
    circular.self = circular;
    const deep = { a: { b: { c: { d: { e: { f: { g: "too deep" } } } } } } };
    const redacted = redactContext({
      circular,
      deep,
      long: "x".repeat(5_000),
      list: Array.from({ length: 40 }, (_, index) => index),
      error: new Error(`boom ${"Ab1xY9".repeat(8)}`),
      when: new Date("2026-01-01T00:00:00Z"),
      big: 10n,
    }) as Record<string, unknown>;
    expect((redacted.circular as Record<string, unknown>).self).toBe("[Circular]");
    expect(JSON.stringify(redacted.deep)).toContain("[Truncated]");
    expect((redacted.long as string).endsWith("…")).toBe(true);
    expect((redacted.list as unknown[]).length).toBe(25);
    expect(redacted.error).toMatchObject({ name: "Error", message: "boom [REDACTED]" });
    expect(redacted.when).toBe("2026-01-01T00:00:00.000Z");
    expect(redacted.big).toBe("10");
  });

  it("survives unserializable context", () => {
    const lines: string[] = [];
    const logger = createLogger({
      sink: (line) => lines.push(line),
      now: () => new Date("2026-01-01T00:00:00Z"),
    });
    logger.info("x", { fn: () => undefined });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ level: "info", message: "x" });
  });
});
