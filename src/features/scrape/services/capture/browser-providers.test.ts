import type { Browser } from "playwright";
import { describe, expect, it } from "vitest";
import { CloudflareBrowserProvider } from "~/features/scrape/services/capture/cloudflare-provider";
import {
  createBrowserProvider,
  resolveBrowserProviderConfig,
} from "~/features/scrape/services/capture/provider-factory";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("browser provider configuration", () => {
  it("defaults to local without requiring Cloudflare credentials", () => {
    expect(resolveBrowserProviderConfig({ mode: "local", accountId: "", apiToken: "" })).toEqual({
      mode: "local",
    });
    expect(createBrowserProvider({ mode: "local" }).name).toBe("local");
  });

  it("requires both Cloudflare credentials only when selected and rejects unknown modes", () => {
    expect(() =>
      resolveBrowserProviderConfig({ mode: "cloudflare", accountId: "acct", apiToken: "" }),
    ).toThrow(/CF_ACCOUNT_ID/);
    expect(
      resolveBrowserProviderConfig({ mode: "cloudflare", accountId: "acct", apiToken: "tok" }),
    ).toEqual({
      mode: "cloudflare",
      cloudflare: { accountId: "acct", apiToken: "tok" },
    });
    expect(() =>
      resolveBrowserProviderConfig({ mode: "remote-magic", accountId: "", apiToken: "" }),
    ).toThrow(/Unsupported browser provider/);
    expect(() => createBrowserProvider({ mode: "cloudflare" })).toThrow(
      /Cloudflare browser provider configuration is missing/,
    );
    const configured = createBrowserProvider({
      mode: "cloudflare",
      cloudflare: {
        accountId: "acct",
        apiToken: "tok",
        fetchImpl: async () => jsonResponse({ success: true, result: {} }),
      },
    });
    expect(configured.name).toBe("cloudflare");
  });
});

describe("Cloudflare Browser Run provider (CDP adapter with doubles)", () => {
  const okResponse = () =>
    jsonResponse({
      success: true,
      result: {
        sessionId: "session-123",
        webSocketDebuggerUrl: "wss://browser-run.example/cdp/session-123",
      },
    });

  it("creates a session, connects over CDP, and releases the session on lease release", async () => {
    const calls: Array<{ url: string; method: string; auth: string | null }> = [];
    const closedBrowsers: number[] = [];
    let connectedEndpoint = "";
    const provider = new CloudflareBrowserProvider({
      accountId: "acct-1",
      apiToken: "secret-token",
      keepAliveMs: 120_000,
      fetchImpl: async (input, init) => {
        const url = String(input);
        calls.push({
          url,
          method: init?.method ?? "GET",
          auth: new Headers(init?.headers).get("authorization"),
        });
        if ((init?.method ?? "GET") === "DELETE") return new Response(null, { status: 204 });
        return okResponse();
      },
      connect: async (endpoint) => {
        connectedEndpoint = endpoint;
        return {
          close: async () => {
            closedBrowsers.push(1);
          },
        } as unknown as Browser;
      },
    });
    const lease = await provider.acquire();
    expect(lease.provider).toBe("cloudflare");
    expect(connectedEndpoint).toBe("wss://browser-run.example/cdp/session-123");
    expect(calls[0]).toEqual({
      url: "https://api.cloudflare.com/client/v4/accounts/acct-1/browser-run/devtools/browser?keep_alive=120000",
      method: "POST",
      auth: "Bearer secret-token",
    });
    await lease.release();
    expect(closedBrowsers).toHaveLength(1);
    expect(calls[1]).toMatchObject({
      url: "https://api.cloudflare.com/client/v4/accounts/acct-1/browser-run/devtools/browser/session-123",
      method: "DELETE",
    });
  });

  it("sends the API token as an Authorization header on the CDP handshake", async () => {
    let handshakeHeaders: Record<string, string> | undefined;
    const provider = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "secret-token",
      fetchImpl: async (_input, init) =>
        init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : jsonResponse({
              sessionId: "handshake-1",
              webSocketDebuggerUrl: "wss://browser-run.example/cdp/handshake-1",
            }),
      connect: async (_endpoint, options) => {
        handshakeHeaders = options.headers;
        return { close: async () => undefined } as unknown as Browser;
      },
    });
    const lease = await provider.acquire();
    expect(handshakeHeaders).toEqual({ Authorization: "Bearer secret-token" });
    await lease.release();
  });

  it("accepts the live flat session payload shape", async () => {
    const provider = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async (_input, init) =>
        init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : jsonResponse({
              sessionId: "flat-session-1",
              webSocketDebuggerUrl: "wss://browser-run.example/cdp/flat-session-1",
            }),
      connect: async () => ({ close: async () => undefined }) as unknown as Browser,
    });
    const lease = await provider.acquire();
    expect(lease.provider).toBe("cloudflare");
    await lease.release();
  });

  it("classifies 429 as BROWSER_CAPACITY with Retry-After and never falls back", async () => {
    const provider = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async () => jsonResponse({ success: false }, 429, { "retry-after": "7" }),
    });
    await expect(provider.acquire()).rejects.toMatchObject({
      code: "BROWSER_CAPACITY",
      failureReason: "browser-capacity",
      retryAfterSeconds: 7,
    });
  });

  it("releases the session when CDP connection fails and rejects insecure endpoints", async () => {
    const deletes: string[] = [];
    const provider = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async (input, init) => {
        if (init?.method === "DELETE") {
          deletes.push(String(input));
          return new Response(null, { status: 204 });
        }
        return okResponse();
      },
      connect: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    await expect(provider.acquire()).rejects.toMatchObject({ code: "CAPTURE_FAILED" });
    expect(deletes).toEqual([
      "https://api.cloudflare.com/client/v4/accounts/acct/browser-run/devtools/browser/session-123",
    ]);

    const insecure = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async () =>
        jsonResponse({
          success: true,
          result: { sessionId: "s", webSocketDebuggerUrl: "ws://insecure.example/cdp" },
        }),
      connect: async () => {
        throw new Error("must not connect");
      },
    });
    await expect(insecure.acquire()).rejects.toMatchObject({ code: "CAPTURE_FAILED" });
  });

  it("classifies API failures and malformed session payloads as system capture errors", async () => {
    const serverError = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async () => jsonResponse({ success: false }, 500),
    });
    await expect(serverError.acquire()).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
      httpStatus: 500,
    });

    const malformed = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async () => jsonResponse({ success: true, result: {} }),
    });
    await expect(malformed.acquire()).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
      failureReason: "browser-init",
    });

    const networkError = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      fetchImpl: async () => {
        throw new TypeError("fetch failed");
      },
    });
    await expect(networkError.acquire()).rejects.toMatchObject({ code: "CAPTURE_FAILED" });
  });

  it("caps keep_alive at 20 minutes", async () => {
    const requested: string[] = [];
    const provider = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      keepAliveMs: 60 * 60_000,
      fetchImpl: async (input, init) => {
        requested.push(`${init?.method ?? "GET"} ${String(input)}`);
        return init?.method === "DELETE" ? new Response(null, { status: 204 }) : okResponse();
      },
      connect: async () => ({ close: async () => undefined }) as unknown as Browser,
    });
    const lease = await provider.acquire();
    await lease.release();
    expect(requested[0]).toContain("keep_alive=1200000");
  });

  it("times out hung CDP connections and releases the remote session", async () => {
    const deletes: string[] = [];
    let lateClosed = false;
    let resolveLate: ((browser: Browser) => void) | undefined;
    const provider = new CloudflareBrowserProvider({
      accountId: "acct",
      apiToken: "tok",
      connectTimeoutMs: 25,
      fetchImpl: async (input, init) => {
        if (init?.method === "DELETE") {
          deletes.push(String(input));
          return new Response(null, { status: 204 });
        }
        return okResponse();
      },
      connect: () =>
        new Promise<Browser>((resolve) => {
          resolveLate = resolve;
        }),
    });
    await expect(provider.acquire()).rejects.toMatchObject({
      code: "CAPTURE_FAILED",
      failureReason: "browser-init",
    });
    expect(deletes).toEqual([
      "https://api.cloudflare.com/client/v4/accounts/acct/browser-run/devtools/browser/session-123",
    ]);
    resolveLate?.({
      close: async () => {
        lateClosed = true;
      },
    } as unknown as Browser);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(lateClosed).toBe(true);
  });
});
