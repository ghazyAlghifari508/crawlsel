import { execFile } from "node:child_process";
import http from "node:http";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ResourceFetcher } from "~/features/scrape/services/capture/guard-context";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import { capturePage } from "~/features/scrape/services/capture/session";

let server: http.Server;
let origin = "";

function fetcher(): ResourceFetcher {
  return async (url, _redirects, options) =>
    await new Promise((resolve, reject) => {
      const request = http.get(url, { headers: { "accept-encoding": "identity" } }, (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (options?.reserveBytes && !options.reserveBytes(chunk.length)) {
            request.destroy();
            reject(new Error("budget"));
            return;
          }
          if (size > (options?.maxBytes ?? 15_000_000)) {
            request.destroy();
            reject(new Error("too large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () =>
          resolve({
            body: Buffer.concat(chunks),
            status: response.statusCode ?? 0,
            contentType: String(response.headers["content-type"] ?? "application/octet-stream"),
            finalUrl: url,
          }),
        );
        response.on("error", reject);
      });
      request.on("error", reject);
      options?.signal?.addEventListener(
        "abort",
        () => {
          request.destroy();
          reject(new Error("aborted"));
        },
        { once: true },
      );
    });
}

function allowOrigin(): { fetcher: ResourceFetcher; isBlocked: (url: string) => Promise<boolean> } {
  return {
    fetcher: fetcher(),
    isBlocked: async (url: string) => !url.startsWith(origin),
  };
}

const STYLED_PAGE = `<!doctype html>
<html>
<head>
  <title>Design Evidence Fixture</title>
  <style>
    :root { --brand-accent: #123456; --heading-color: #155eef; --spacing-card: 24px; }
    body { margin: 0; background: #ffffff; color: #111111; font-family: Inter, sans-serif; }
    h1 { font-size: 48px; line-height: 1.1; color: var(--heading-color); }
    p { font-size: 16px; line-height: 1.5; }
    .card { background: #f8fafc; border: 1px solid #e5e5e5; border-radius: 24px; padding: 24px; }
    .motion { background: oklab(0.755256 0.1233 0.0960409); transition: opacity 120ms ease; }
    button.cta { background: #155eef; color: #ffffff; border: 0; border-radius: 8px; padding: 12px 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.2); }
    @media (max-width: 600px) { button.cta { border-radius: 16px; } h1 { font-size: 32px; } }
    @media (prefers-color-scheme: dark) {
      body { background: #000000; color: #ffffff; }
      .card { background: #111111; }
    }
  </style>
</head>
<body>
  <header><nav>Fixture navigation</nav></header>
  <main>
    <h1>Measured Design Heading</h1>
    <p>This fixture page contains enough visible text to be considered analyzable content by capture assessment.</p>
    <section class="card"><p>Card surface copy for measured spacing and radii.</p></section>
    <button class="cta" id="action">Primary Action</button>
    <div role="dialog" class="motion">Observed dialog surface</div>
    <div style="display:none">Hidden-Display</div>
    <div hidden>Hidden-Attribute</div>
    <div aria-hidden="true">Hidden-Aria</div>
    <div style="opacity:0">Hidden-Opacity</div>
  </main>
</body>
</html>`;

const ISOLATED_PAGE = `<!doctype html>
<html><head><title>Isolated Context</title></head>
<body>
  <h1>Isolation Fixture</h1>
  <p>Enough visible text for capture assessment in this fixture page.</p>
  <script>
    const next = Number(localStorage.getItem("seen") ?? "0") + 1;
    localStorage.setItem("seen", String(next));
    document.body.dataset.seen = String(next);
  </script>
</body></html>`;

function densePage(): string {
  const items = Array.from({ length: 320 }, () => '<div class="item"></div>').join("");
  return `<!doctype html><html><head><title>Dense Fixture</title><style>
    body { margin: 0; font-family: Inter, sans-serif; background: #ffffff; }
    .item { display: inline-block; width: 24px; height: 24px; background: #eeeeee; font-size: 10px; }
  </style></head><body>
    <h1>Dense fixture heading</h1>
    <p>Enough readable page text to satisfy the analyzable content check for the dense fixture.</p>
    ${items}
  </body></html>`;
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(STYLED_PAGE);
      return;
    }
    if (request.url === "/isolated") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(ISOLATED_PAGE);
      return;
    }
    if (request.url === "/dense") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(densePage());
      return;
    }
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("rendered design evidence collection", () => {
  it("serializes contextual CSS and DOM evaluation in the actual tsx worker runtime", async () => {
    const script = `
      import { LocalChromiumProvider } from './src/features/scrape/services/capture/local-provider.ts';
      import { collectVisualEvidence } from './src/features/scrape/services/capture/evidence.ts';
      import { DESIGN_EVIDENCE_LIMITS } from './src/features/scrape/types/design-evidence.ts';
      import { settleVisualResources } from './src/features/scrape/services/capture/visual-readiness.ts';
      const provider = new LocalChromiumProvider();
      try {
        const { browser } = await provider.acquire();
        const context = await browser.newContext();
        try {
          const page = await context.newPage();
          await page.setContent('<style>button:hover{color:blue}</style><button><span>Action</span></button>');
          await settleVisualResources(page, 500, 20);
          const { visualEvidence } = await collectVisualEvidence(page, DESIGN_EVIDENCE_LIMITS);
          const button = visualEvidence.elements.find(element => element.role === 'cta');
          console.log(JSON.stringify({ contextual: !!button?.context, hover: button?.context?.declarations?.some(declaration => declaration.state === 'hover') ?? false }));
        } finally { await context.close(); }
      } finally { await provider.close(); }
    `;
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", script],
      { timeout: 45_000 },
    );
    expect(JSON.parse(stdout.trim())).toEqual({ contextual: true, hover: true });
  }, 60_000);

  it("measures computed styles, variables and skips hidden elements", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const result = await capturePage(lease.browser, {
        url: `${origin}/`,
        evidence: "standard",
        viewport: { width: 1440, height: 900 },
        colorScheme: "light",
        guard: allowOrigin(),
      });
      const evidence = result.evidence;
      expect(evidence).toBeDefined();
      if (!evidence) throw new Error("Expected visual evidence");
      expect(evidence.version).toBe(2);
      expect(evidence.sourceUrl).toBe(`${origin}/`);
      expect(evidence.viewport).toEqual({ width: 1440, height: 900 });
      expect(evidence.colorScheme).toBe("light");
      expect(evidence.elements.length).toBeGreaterThan(0);

      const dialog = evidence.elements.find((element) => element.role === "dialog");
      expect(dialog?.properties["background-color"]).toContain("oklab(");
      expect(dialog?.properties["transition-duration"]).toBe("0.12s");
      const heading = evidence.elements.find((element) => element.role === "h1");
      expect(heading?.properties["font-size"]).toBe("48px");
      expect(heading?.properties["line-height"]).toBe("52.8px");
      expect(heading?.properties.color).toBe("rgb(21, 94, 239)");
      expect(heading?.properties["font-family"]).toContain("Inter");
      expect(heading?.selector).toContain("h1:nth-child");

      const button = evidence.elements.find((element) => element.role === "cta");
      expect(button?.properties["background-color"]).toBe("rgb(21, 94, 239)");
      expect(button?.properties["border-radius"]).toBe("8px");
      expect(button?.properties.padding).toBe("12px 16px");
      expect(button?.properties["box-shadow"]).toContain("rgba");

      const canvas = evidence.elements.find((element) => element.role === "canvas");
      expect(canvas?.properties["background-color"]).toBe("rgb(255, 255, 255)");
      // Only custom properties naming a colour the element paints are kept.
      expect(heading?.variables).toEqual({ "--heading-color": "#155eef" });
      expect(canvas?.variables?.["--brand-accent"]).toBeUndefined();
      expect(JSON.stringify(evidence.elements)).not.toContain("--spacing-card");
      expect(evidence.elements.every((element) => !element.text.includes("Hidden-"))).toBe(true);
      expect(evidence.limitations).toContain(
        "Computed font-family is a declared stack; available platform glyph evidence is collected separately for representative elements.",
      );
      expect(
        evidence.elements.some((element) =>
          element.context?.platformFonts?.some((font) => font.glyphCount > 0),
        ),
      ).toBe(true);
      expect(evidence.limitations.some((note) => /sampled portion/i.test(note))).toBe(false);
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("keeps desktop/mobile and light/dark capture contexts independent", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const guard = allowOrigin();
      const desktopLight = await capturePage(lease.browser, {
        url: `${origin}/`,
        evidence: "standard",
        viewport: { width: 1440, height: 900 },
        colorScheme: "light",
        guard,
      });
      const mobileLight = await capturePage(lease.browser, {
        url: `${origin}/`,
        evidence: "standard",
        viewport: { width: 390, height: 844 },
        colorScheme: "light",
        guard,
      });
      const desktopDark = await capturePage(lease.browser, {
        url: `${origin}/`,
        evidence: "standard",
        viewport: { width: 1440, height: 900 },
        colorScheme: "dark",
        guard,
      });
      const desktopButton = desktopLight.evidence?.elements.find(
        (element) => element.role === "cta",
      );
      const mobileButton = mobileLight.evidence?.elements.find((element) => element.role === "cta");
      const desktopHeading = desktopLight.evidence?.elements.find(
        (element) => element.role === "h1",
      );
      const mobileHeading = mobileLight.evidence?.elements.find((element) => element.role === "h1");
      expect(desktopButton?.properties["border-radius"]).toBe("8px");
      expect(mobileButton?.properties["border-radius"]).toBe("16px");
      expect(desktopHeading?.properties["font-size"]).toBe("48px");
      expect(mobileHeading?.properties["font-size"]).toBe("32px");
      expect(mobileLight.evidence?.viewport).toEqual({ width: 390, height: 844 });
      expect(desktopLight.evidence?.colorScheme).toBe("light");
      expect(desktopDark.evidence?.colorScheme).toBe("dark");
      const darkCanvas = desktopDark.evidence?.elements.find(
        (element) => element.role === "canvas",
      );
      expect(darkCanvas?.properties["background-color"]).toBe("rgb(0, 0, 0)");
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("enforces standard and detailed element sampling limits", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const guard = allowOrigin();
      const standard = await capturePage(lease.browser, {
        url: `${origin}/dense`,
        evidence: "standard",
        guard,
      });
      const detailed = await capturePage(lease.browser, {
        url: `${origin}/dense`,
        evidence: "detailed",
        guard,
      });
      expect(standard.evidence?.elements).toHaveLength(250);
      expect(standard.evidence?.limitations.some((note) => /sampled portion/i.test(note))).toBe(
        true,
      );
      expect(detailed.evidence?.elements.length ?? 0).toBeGreaterThan(250);
      expect(detailed.evidence?.elements.length ?? 999).toBeLessThanOrEqual(500);
      expect(detailed.evidence?.limitations.some((note) => /sampled portion/i.test(note))).toBe(
        false,
      );
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);

  it("isolates browser storage between captures and cleans up contexts", async () => {
    const provider = new LocalChromiumProvider();
    try {
      const lease = await provider.acquire();
      const guard = allowOrigin();
      const first = await capturePage(lease.browser, { url: `${origin}/isolated`, guard });
      const second = await capturePage(lease.browser, { url: `${origin}/isolated`, guard });
      expect(first.html).toContain('data-seen="1"');
      expect(second.html).toContain('data-seen="1"');
      await lease.release();
    } finally {
      await provider.close();
    }
  }, 90_000);
});
