import http from "node:http";
import { FETCH_MAX_HTML_BYTES } from "~/lib/constants";

export const CRAWL_FIXTURE_HOST = "crawl.fixture.crawlsel.test";
export const CRAWL_FIXTURE_SUBDOMAIN = "sub.crawl.fixture.crawlsel.test";
export const CRAWL_DELAY_HOST = "delay.fixture.crawlsel.test";
export const CRAWL_ROBOTS_FAIL_HOST = "robotsfail.fixture.crawlsel.test";

function htmlPage(title: string, body: string, head = ""): string {
  return `<!doctype html><html><head><title>${title}</title>${head}</head><body>${body}</body></html>`;
}

function basicPage(title: string, links: string[] = [], extraBody = "", head = ""): string {
  const anchors = links.map((href) => `<a href="${href}">${href}</a>`).join(" ");
  return htmlPage(
    title,
    `<nav>Navigation menu</nav><main><h1>${title}</h1><p>${title} body text with enough readable content.</p>${extraBody}${anchors}</main><footer>Footer text</footer>`,
    head,
  );
}

function send(
  response: http.ServerResponse,
  status: number,
  contentType: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, { "Content-Type": contentType, ...headers });
  response.end(body);
}

function handleMainHost(pathname: string, response: http.ServerResponse): boolean {
  if (pathname === "/basic/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      htmlPage(
        "Crawl Fixture Home",
        '<nav>Navigation menu</nav><main><h1>Home</h1><h2>Overview</h2><p>Fixture home body text.</p><a href="/basic/about">About</a><a href="/basic/about#team">About team</a><a href="/basic/blog">Blog</a><a href="https://outside.example/">Outside</a><img src="/basic/logo.png" alt="Logo"></main><footer>Footer text</footer>',
        '<meta name="description" content="Fixture home description">',
      ),
    );
    return true;
  }
  if (pathname === "/basic/about") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("About", ["/basic/"], "<h2>Team</h2><p>Team details.</p>"),
    );
    return true;
  }
  if (pathname === "/basic/blog") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Blog", ["/basic/about", "/basic/soon"], "<p>Blog post list.</p>"),
    );
    return true;
  }
  if (pathname === "/basic/soon") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Soon"));
    return true;
  }
  if (pathname === "/basic/logo.png") {
    send(response, 200, "image/png", "not-fetched-during-crawl");
    return true;
  }
  if (pathname === "/scope/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Scope Home", [
        "/scope/a",
        `https://${CRAWL_FIXTURE_SUBDOMAIN}/scope-child`,
        "https://other.example/",
      ]),
    );
    return true;
  }
  if (pathname === "/scope/a") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Scope A"));
    return true;
  }
  if (pathname === "/limits/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Limits Home", ["/limits/a", "/limits/b", "/limits/c"]),
    );
    return true;
  }
  if (pathname === "/limits/a") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Limits A", ["/limits/deep"]));
    return true;
  }
  if (["/limits/b", "/limits/c", "/limits/deep"].includes(pathname)) {
    send(response, 200, "text/html; charset=utf-8", basicPage("Limits Page"));
    return true;
  }
  if (pathname === "/regex/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Regex Home", ["/regex/keep/one", "/regex/skip/two", "/regex/keep/three"]),
    );
    return true;
  }
  if (pathname.startsWith("/regex/")) {
    send(response, 200, "text/html; charset=utf-8", basicPage("Regex Page"));
    return true;
  }
  if (pathname === "/flags/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      htmlPage(
        "Flags Page",
        '<nav>Navigation text</nav><main><h1>Flags page</h1><p>Main body text.</p><a href="/flags/child">Child</a><img src="/flags/image.png" alt="Flag image"></main>',
      ),
    );
    return true;
  }
  if (pathname === "/flags/child") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Flags Child"));
    return true;
  }
  if (pathname === "/robots/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Robots Home", ["/private/blocked", "/private/public/ok"]),
    );
    return true;
  }
  if (pathname === "/private/public/ok") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Allowed Public"));
    return true;
  }
  if (pathname === "/redirect/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Redirect Home", ["/redirect/in", "/redirect/out"]),
    );
    return true;
  }
  if (pathname === "/redirect/in") {
    send(response, 302, "text/plain", "", { Location: "/redirect/target" });
    return true;
  }
  if (pathname === "/redirect/out") {
    send(response, 302, "text/plain", "", { Location: "https://outside.example/" });
    return true;
  }
  if (pathname === "/redirect/target") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Redirect Target"));
    return true;
  }
  if (pathname === "/failures/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Failures Home", [
        "/failures/missing",
        "/failures/not-html",
        "/failures/oversized",
        "/failures/empty",
      ]),
    );
    return true;
  }
  if (pathname === "/failures/missing") {
    send(response, 404, "text/plain; charset=utf-8", "missing");
    return true;
  }
  if (pathname === "/failures/not-html") {
    send(response, 200, "application/octet-stream", "binary");
    return true;
  }
  if (pathname === "/failures/oversized") {
    send(response, 200, "text/html; charset=utf-8", Buffer.alloc(FETCH_MAX_HTML_BYTES + 1, 97));
    return true;
  }
  if (pathname === "/failures/empty") {
    send(response, 200, "text/html; charset=utf-8", "<html><body></body></html>");
    return true;
  }
  if (pathname === "/partial/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Partial Home", ["/redirect/target", "/failures/missing"]),
    );
    return true;
  }
  if (pathname === "/retry/") {
    send(
      response,
      200,
      "text/html; charset=utf-8",
      basicPage("Retry Home", ["/retry/next", "/retry/third"]),
    );
    return true;
  }
  if (pathname === "/retry/next") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Retry Next"));
    return true;
  }
  if (pathname === "/retry/third") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Retry Third"));
    return true;
  }
  if (pathname === "/empty/") {
    send(response, 200, "text/html; charset=utf-8", "<html><body></body></html>");
    return true;
  }
  if (pathname === "/all-failed/") {
    send(response, 404, "text/plain; charset=utf-8", "missing");
    return true;
  }
  if (pathname === "/slow/") {
    const timer = setTimeout(
      () => send(response, 200, "text/html; charset=utf-8", basicPage("Slow")),
      5_000,
    );
    response.on("close", () => clearTimeout(timer));
    return true;
  }
  return false;
}

function serverHandler(request: http.IncomingMessage, response: http.ServerResponse): void {
  const hostname = (request.headers.host ?? "").split(":")[0];
  const pathname = (request.url ?? "/").split("?")[0] ?? "/";
  if (pathname === "/robots.txt") {
    if (hostname === CRAWL_ROBOTS_FAIL_HOST) {
      send(response, 500, "text/plain; charset=utf-8", "robots failure");
      return;
    }
    if (hostname === CRAWL_DELAY_HOST) {
      send(response, 200, "text/plain; charset=utf-8", "User-agent: *\nCrawl-delay: 2\nAllow: /\n");
      return;
    }
    send(
      response,
      200,
      "text/plain; charset=utf-8",
      "User-agent: *\nAllow: /\nDisallow: /private/\nAllow: /private/public/\n",
    );
    return;
  }
  if (hostname === CRAWL_FIXTURE_SUBDOMAIN && pathname === "/scope-child") {
    send(response, 200, "text/html; charset=utf-8", basicPage("Subdomain Child"));
    return;
  }
  if (hostname === CRAWL_DELAY_HOST) {
    if (pathname === "/") {
      send(response, 200, "text/html; charset=utf-8", basicPage("Delay Home", ["/next"]));
      return;
    }
    if (pathname === "/next") {
      send(response, 200, "text/html; charset=utf-8", basicPage("Delay Next"));
      return;
    }
  }
  if (hostname === CRAWL_ROBOTS_FAIL_HOST) {
    send(response, 200, "text/html; charset=utf-8", basicPage("Robots Fail"));
    return;
  }
  if (hostname === CRAWL_FIXTURE_HOST && handleMainHost(pathname, response)) return;
  send(response, 404, "text/plain; charset=utf-8", "missing");
}

export function isCrawlFixtureHost(hostname: string): boolean {
  return hostname === CRAWL_FIXTURE_HOST || hostname.endsWith(".fixture.crawlsel.test");
}

export interface CrawlFixtureServer {
  origin: string;
  close: () => Promise<void>;
}

export async function startCrawlFixtureServer(): Promise<CrawlFixtureServer> {
  const server = http.createServer(serverHandler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}
