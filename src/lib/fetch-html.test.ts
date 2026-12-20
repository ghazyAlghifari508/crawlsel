import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAsset, fetchHtml } from "~/lib/fetch-html";

const validator = vi.hoisted(() => ({ validateUrl: vi.fn() }));
vi.mock("~/lib/url-validator", () => ({ validateUrl: validator.validateUrl }));

let server: http.Server;
let port = 0;
let lastHost = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    lastHost = req.headers.host ?? "";
    if (req.url === "/ok") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<html><body>Fixture content</body></html>");
      return;
    }
    if (req.url === "/css") {
      res.writeHead(200, { "Content-Type": "text/css" });
      res.end("body { color: red; }");
      return;
    }
    if (req.url === "/json") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "/ok" });
      res.end();
      return;
    }
    if (req.url === "/redirect-private") {
      res.writeHead(302, { Location: "http://private.example/secret" });
      res.end();
      return;
    }
    if (req.url === "/loop") {
      res.writeHead(302, { Location: "/loop" });
      res.end();
      return;
    }
    if (req.url === "/big") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("x".repeat(2_000));
      return;
    }
    if (req.url === "/slow") {
      setTimeout(() => {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("late");
      }, 60);
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No server address");
  port = address.port;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

beforeEach(() => {
  validator.validateUrl.mockReset();
  validator.validateUrl.mockImplementation(async (raw: string) => {
    const url = new URL(raw);
    if (url.hostname === "private.example") {
      throw Object.assign(new Error("private"), { code: "PRIVATE_URL_BLOCKED" });
    }
    return { url, normalized: url.href, ip: "127.0.0.1" };
  });
  lastHost = "";
});

function target(path: string, host = "public.example"): string {
  return `http://${host}:${port}${path}`;
}

describe("guarded fetch transport", () => {
  it("pins the connection to the validated IP and sends the original Host header", async () => {
    const result = await fetchAsset(target("/ok"));
    expect(result.status).toBe(200);
    expect(result.body.toString("utf8")).toContain("Fixture content");
    expect(lastHost).toBe(`public.example:${port}`);
    expect(validator.validateUrl).toHaveBeenCalledWith(`http://public.example:${port}/ok`);
  });

  it("re-validates redirects and enforces the redirect cap", async () => {
    const redirected = await fetchAsset(target("/redirect"));
    expect(redirected.finalUrl).toBe(`http://public.example:${port}/ok`);

    await expect(fetchAsset(target("/redirect-private"))).rejects.toMatchObject({
      code: "PRIVATE_URL_BLOCKED",
    });
    await expect(fetchAsset(target("/loop"))).rejects.toMatchObject({
      code: "WEBSITE_BLOCKED",
    });
  });

  it("enforces byte caps and reserve callbacks", async () => {
    await expect(fetchAsset(target("/big"), 0, { maxBytes: 100 })).rejects.toMatchObject({
      code: "NO_ANALYZABLE_CONTENT",
      failureReason: "asset-too-large",
    });
    await expect(
      fetchAsset(target("/big"), 0, { reserveBytes: () => false }),
    ).rejects.toMatchObject({ code: "NO_ANALYZABLE_CONTENT" });
  });

  it("honors abort signals and bounded timeouts", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(fetchAsset(target("/ok"), 0, { signal: controller.signal })).rejects.toMatchObject(
      { code: "JOB_TIMEOUT" },
    );

    await expect(fetchAsset(target("/slow"), 0, { timeoutMs: 10 })).rejects.toMatchObject({
      code: "FETCH_TIMEOUT",
    });
  });

  it("validates content type for HTML fetches", async () => {
    await expect(fetchHtml(target("/ok"))).resolves.toMatchObject({ status: 200 });
    await expect(fetchHtml(target("/css"))).resolves.toMatchObject({ status: 200 });
    await expect(fetchHtml(target("/json"))).rejects.toMatchObject({
      code: "NO_ANALYZABLE_CONTENT",
    });
  });
});
