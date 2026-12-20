import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { createLogger } from "~/lib/logger";
import { installShutdownHandlers } from "~/worker/shutdown";

function fakeProcess() {
  const emitter = new EventEmitter();
  return {
    once: emitter.once.bind(emitter),
    off: emitter.off.bind(emitter),
    emit: emitter.emit.bind(emitter),
  };
}

describe("worker shutdown signals", () => {
  it("aborts once on the first signal and ignores later ones", () => {
    const controller = new AbortController();
    const target = fakeProcess();
    const lines: string[] = [];
    const logger = createLogger({ sink: (line) => lines.push(line) });
    const dispose = installShutdownHandlers({
      controller,
      logger,
      process: target as unknown as Pick<NodeJS.Process, "once" | "off">,
    });
    expect(controller.signal.aborted).toBe(false);
    target.emit("SIGTERM");
    expect(controller.signal.aborted).toBe(true);
    const first = lines.length;
    target.emit("SIGINT");
    expect(lines.length).toBe(first);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
      message: "shutdown requested",
      signal: "SIGTERM",
    });
    dispose();
    target.emit("SIGTERM");
    expect(lines.length).toBe(first);
  });
});
