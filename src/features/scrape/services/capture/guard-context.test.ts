import type { BrowserContext, Route, WebSocketRoute } from "playwright";
import { describe, expect, it } from "vitest";
import { guardBrowserContext } from "~/features/scrape/services/capture/guard-context";

function fakeContext() {
  let routeHandler: ((route: Route) => Promise<void>) | null = null;
  let wsHandler: ((route: WebSocketRoute) => Promise<void>) | null = null;
  const closed: string[] = [];
  const registrations: string[] = [];
  const initScripts: Array<() => void> = [];
  const context = {
    addInitScript: async (script: () => void) => {
      initScripts.push(script);
    },
    routeWebSocket: async (_pattern: RegExp, handler: (route: WebSocketRoute) => Promise<void>) => {
      registrations.push("ws");
      wsHandler = handler;
    },
    route: async (pattern: string, handler: (route: Route) => Promise<void>) => {
      registrations.push(`route:${pattern}`);
      routeHandler = handler;
    },
    unrouteAll: async () => {
      closed.push("unroute");
    },
    close: async () => {
      closed.push("close");
    },
  } as unknown as BrowserContext;
  return {
    context,
    registrations,
    closed,
    initScripts,
    runRoute: async (opts: {
      url: string;
      method?: string;
      resourceType?: string;
      headers?: Record<string, string>;
    }) => {
      if (!routeHandler) throw new Error("route handler not registered");
      const result = { aborted: null as string | null, fulfilled: null as unknown };
      const route = {
        request: () => ({
          url: () => opts.url,
          method: () => opts.method ?? "GET",
          resourceType: () => opts.resourceType ?? "document",
          headers: () => opts.headers ?? {},
        }),
        abort: async (error?: string) => {
          result.aborted = error ?? "failed";
        },
        fulfill: async (options: unknown) => {
          result.fulfilled = options;
        },
      } as unknown as Route;
      await routeHandler(route);
      return result;
    },
    runWebSocket: async () => {
      if (!wsHandler) throw new Error("ws handler not registered");
      const result = { closed: false };
      const ws = {
        close: async () => {
          result.closed = true;
        },
      } as unknown as WebSocketRoute;
      await wsHandler(ws);
      return result;
    },
  };
}

describe("guarded browser context", () => {
  it("negotiates images like the browser and nothing else", async () => {
    const fake = fakeContext();
    const accepts: Array<string | undefined> = [];
    await guardBrowserContext(fake.context, {
      isBlocked: async () => false,
      fetcher: async (url, _redirects, options) => {
        accepts.push(options?.accept);
        return { body: Buffer.from("x"), status: 200, contentType: "image/avif", finalUrl: url };
      },
    });
    const headers = { accept: "image/avif,image/webp,*/*" };
    await fake.runRoute({ url: "https://sample.example/a.png", resourceType: "image", headers });
    await fake.runRoute({ url: "https://sample.example/", resourceType: "document", headers });
    expect(accepts).toEqual([headers.accept, undefined]);
  });

  it("routes every request through the injected transport and fulfills responses", async () => {
    const fake = fakeContext();
    const seen: string[] = [];
    const guarded = await guardBrowserContext(fake.context, {
      maxRequests: 10,
      maxBytes: 1000,
      fetcher: async (url) => {
        seen.push(url);
        return {
          body: Buffer.from(`body:${url}`),
          status: 200,
          contentType: "text/html",
          finalUrl: url,
        };
      },
      isBlocked: async () => false,
    });
    const result = await fake.runRoute({ url: "https://sample.example/page" });
    expect(seen).toEqual(["https://sample.example/page"]);
    expect(result.aborted).toBeNull();
    expect(result.fulfilled).toMatchObject({
      status: 200,
      headers: { "content-type": "text/html", "cache-control": "no-store" },
      body: Buffer.from("body:https://sample.example/page"),
    });
    expect(guarded.stats).toMatchObject({ requests: 1, bytes: 32, assetFailures: 0 });
    expect(fake.registrations).toContain("route:**/*");
  });

  it("blocks non-GET methods, non-http schemes, private destinations and media resources", async () => {
    const fake = fakeContext();
    let fetchCount = 0;
    let blockedCount = 0;
    const guarded = await guardBrowserContext(fake.context, {
      fetcher: async (url) => {
        fetchCount += 1;
        return { body: Buffer.from("x"), status: 200, contentType: "text/plain", finalUrl: url };
      },
      isBlocked: async (url) => {
        blockedCount += 1;
        return url.includes("private");
      },
    });
    expect((await fake.runRoute({ url: "https://sample.example/", method: "POST" })).aborted).toBe(
      "blockedbyclient",
    );
    expect((await fake.runRoute({ url: "file:///etc/passwd" })).aborted).toBe("blockedbyclient");
    expect(
      (await fake.runRoute({ url: "wss://socket.example/", resourceType: "websocket" })).aborted,
    ).toBe("blockedbyclient");
    expect(
      (await fake.runRoute({ url: "https://sample.example/bg.mp4", resourceType: "media" }))
        .aborted,
    ).toBe("blockedbyclient");
    expect((await fake.runRoute({ url: "https://private.example/x" })).aborted).toBe(
      "blockedbyclient",
    );
    expect(fetchCount).toBe(0);
    expect(blockedCount).toBe(1);
    expect(guarded.stats.blockedRequests).toBe(5);
  });

  it("enforces request and byte caps and counts failed asset fetches", async () => {
    const fake = fakeContext();
    const guarded = await guardBrowserContext(fake.context, {
      maxRequests: 2,
      maxBytes: 10,
      fetcher: async (url) => {
        if (url.endsWith("missing")) throw new Error("not found");
        return { body: Buffer.from("123456"), status: 200, contentType: "text/css", finalUrl: url };
      },
      isBlocked: async () => false,
    });
    expect(
      (await fake.runRoute({ url: "https://sample.example/a.css", resourceType: "stylesheet" }))
        .fulfilled,
    ).not.toBeNull();
    expect(
      (await fake.runRoute({ url: "https://sample.example/b.css", resourceType: "stylesheet" }))
        .fulfilled,
    ).not.toBeNull();
    expect(
      (await fake.runRoute({ url: "https://sample.example/c.css", resourceType: "stylesheet" }))
        .aborted,
    ).toBe("blockedbyclient");
    const third = await guardBrowserContext(fake.context, {
      maxBytes: 4,
      fetcher: async () => {
        throw new Error("byte budget exhausted");
      },
      isBlocked: async () => false,
    });
    expect(
      (await fake.runRoute({ url: "https://sample.example/d.css", resourceType: "stylesheet" }))
        .aborted,
    ).toBe("failed");
    expect(third.stats.assetFailures).toBe(1);
    expect(guarded.stats.blockedRequests).toBe(1);
  });

  it("blocks websockets and disables worker globals, aborts when cancelled, and cleans up", async () => {
    const fake = fakeContext();
    const controller = new AbortController();
    const guarded = await guardBrowserContext(fake.context, {
      signal: controller.signal,
      fetcher: async (url) => ({
        body: Buffer.from("x"),
        status: 200,
        contentType: "text/plain",
        finalUrl: url,
      }),
      isBlocked: async () => false,
    });
    expect(await fake.runWebSocket()).toEqual({ closed: true });
    expect((await fake.runRoute({ url: "https://sample.example/a" })).fulfilled).not.toBeNull();
    controller.abort();
    expect((await fake.runRoute({ url: "https://sample.example/b" })).aborted).toBe("aborted");
    await guarded.dispose();
    expect(fake.closed).toEqual(["unroute", "close"]);
  });
});
